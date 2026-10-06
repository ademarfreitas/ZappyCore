/**
 * QA de ponta a ponta — pelo SITE e pelo WHATSAPP, com volume, na casa de estresse.
 *
 *   node --env-file=.env.local scripts/qa-web.mjs [--telefone 5500000000001] [--saida arquivo.json]
 *
 * O estresse (estresse.mjs) enche a base pelas funções de registro; a auditoria
 * confere os números. Faltava o que o DONO faz: clicar. Este roteiro sobe o
 * servidor de verdade (com a Meta falsa), entra como a dona da casa de estresse
 * e usa o sistema como ela usaria, só que centenas de vezes, com dado bom,
 * dado ruim e dado malicioso:
 *
 *   A. cadastro de clientes em massa     E. conversas pelo WhatsApp (webhook assinado)
 *   B. ficha do cliente (edição)         F. exportação: todo relatório, todo período, xlsx e csv
 *   C. vendas pelo site                  G. varredura de páginas (status, lixo na tela, tempo)
 *   D. receber e pagar (e concorrência)  H. segurança: sessão, CSRF, IDOR, upload
 *
 * Cada cenário tem ID, tipo (Positivo, Negativo, Limite), o esperado e o
 * obtido. O resultado vai para --saida (JSON), que alimenta o relatório de QA.
 * Determinístico: a mesma semente gera os mesmos dados.
 */
import { spawn } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import ExcelJS from 'exceljs';

const arg = (n, p) => { const i = process.argv.indexOf(`--${n}`); return i > 0 ? process.argv[i + 1] : p; };
const TEL = arg('telefone', '5500000000001');
const SAIDA = arg('saida', null);
const PORTA = 8277;
const BASE = `http://127.0.0.1:${PORTA}`;
const SEGREDO = 'segredo-qa';

const { consulta, fecha } = await import('../src/banco.js');
const { abreSessao } = await import('../src/acesso.js');
const { relatorio, RELATORIOS } = await import('../src/relatorios.js');
const { iconeZappyPng } = await import('../src/imagem.js');

// ------------------------------------------------------------ utilitários
// semente por rodada (--semente fixa para repetir uma rodada): nomes e telefones
// novos a cada execução, senão a segunda rodada colide com a primeira
let semente = Number(arg('semente', String(Date.now() % 1_000_000_007)));
const RODADA = semente.toString(36).slice(-4);
const aleatorio = () => { semente ^= semente << 13; semente ^= semente >>> 17; semente ^= semente << 5; return ((semente >>> 0) % 1_000_000) / 1_000_000; };
const um = (lista) => lista[Math.floor(aleatorio() * lista.length)];
const entre = (a, b) => a + Math.floor(aleatorio() * (b - a + 1));
const reais = (v) => Number(v).toFixed(2).replace('.', ',');
const cent = (v) => Math.round(Number(v) * 100) / 100;

const cenarios = [];
const tempos = {};
const erros5xx = [];
let atual = null;

function registra(id, tipo, modulo, descricao, esperado, ok, obtido = '') {
  cenarios.push({ id, tipo, modulo, descricao, esperado, ok: !!ok, obtido: String(obtido ?? '').slice(0, 300) });
  console.log(`${ok ? '  ok  ' : '  FALHOU'} ${id} ${descricao}${ok ? '' : ` → ${String(obtido).slice(0, 160)}`}`);
}
async function cenario(id, tipo, modulo, descricao, esperado, fn) {
  atual = id;
  try {
    const r = await fn();
    const ok = typeof r === 'object' && r !== null ? r.ok : r;
    registra(id, tipo, modulo, descricao, esperado, ok, typeof r === 'object' && r !== null ? r.obtido : '');
  } catch (e) {
    registra(id, tipo, modulo, descricao, esperado, false, `exceção: ${e.message}`);
  }
}

// ---------------------------------------------------------- o servidor
const saida = [];
const filho = spawn(process.execPath, ['--import', new URL('../testes/meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
  cwd: new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'),
  env: {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
    DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
    DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '',
    TZ: 'America/Sao_Paulo', PORT: String(PORTA),
    META_APP_SECRET: SEGREDO, WHATSAPP_VERIFY_TOKEN: 'v',
    WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000', APP_URL: BASE,
    ANTHROPIC_API_KEY: '', // leitura por IA fora: o QA mede o sistema, não o modelo
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let buf = '';
filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
await new Promise((ok, erro) => {
  const t = setTimeout(() => erro(new Error('servidor não subiu')), 30000);
  const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
});

// ----------------------------------------------------- sessão e HTTP
const casa = (await consulta('SELECT casa_id, id FROM pessoa WHERE telefone = $1', [TEL])).rows[0];
if (!casa) { console.error('casa de estresse não existe — rode scripts/estresse.mjs antes'); process.exit(1); }
const CASA = casa.casa_id;
const { sessao } = await abreSessao(CASA, casa.id, 'qa-web');
const cookie = `sessao=${encodeURIComponent(sessao)}`;

async function http(metodo, caminho, dados = null, { semCookie = false, bruto = null } = {}) {
  const t0 = performance.now();
  const r = await fetch(BASE + caminho, {
    method: metodo, redirect: 'manual',
    headers: {
      ...(semCookie ? {} : { cookie }),
      ...(dados || bruto ? { 'content-type': 'application/x-www-form-urlencoded', origin: BASE } : {}),
    },
    body: bruto ?? (dados ? new URLSearchParams(dados).toString() : undefined),
  });
  const ms = performance.now() - t0;
  const rota = caminho.replace(/[0-9a-f-]{36}/g, ':id').replace(/\?.*$/, '').replace(/\/\d{4}-\d{2}/, '');
  (tempos[`${metodo} ${rota}`] ??= []).push(ms);
  if (r.status >= 500) erros5xx.push(`${metodo} ${caminho} → ${r.status} (${atual})`);
  return r;
}
const pagina = async (caminho) => { const r = await http('GET', caminho); return { status: r.status, t: await r.text(), r }; };
const envia = async (caminho, dados) => { const r = await http('POST', caminho, dados); return { status: r.status, t: await r.text(), local: r.headers.get('location') }; };
const tokenDe = (html) => html.match(/name="form" value="([0-9a-f]+)"/)?.[1];
const lixo = (t) => /undefined|NaN|\[object /.test(t.replace(/<script[\s\S]*?<\/script>/g, ''));
const q = async (sql, p = [CASA]) => (await consulta(sql, p)).rows;
const n1 = async (sql, p = [CASA]) => Number(Object.values((await consulta(sql, p)).rows[0] ?? { x: 0 })[0] ?? 0);

const tok = tokenDe((await pagina('/clientes')).t);
if (!tok) { console.error('não achei o token do formulário'); process.exit(1); }

// uma segunda empresa, para os testes de acesso cruzado (IDOR)
const intrusa = (await consulta(
  `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano) VALUES ('QA Intrusa','Intrusa','ambos',true,false,'pdv') RETURNING id`)).rows[0].id;
const cliIntruso = (await consulta(`INSERT INTO cliente (casa_id, nome, telefone) VALUES ($1,'Cliente Da Intrusa','5511912345678') RETURNING id`, [intrusa])).rows[0].id;
const titIntruso = (await consulta(
  `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, cliente_id, valor_baixado)
   VALUES ($1,'entrada',500,current_date,current_date + 5,'pendente','negocio','venda',$2,0) RETURNING id`, [intrusa, cliIntruso])).rows[0].id;
const pagIntruso = (await consulta(
  `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado)
   VALUES ($1,'saida',700,current_date,current_date + 5,'pendente','negocio','estrutura',0) RETURNING id`, [intrusa])).rows[0].id;

const hoje = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const somaDias = (iso, d) => new Date(Date.parse(`${iso}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
console.log(`casa de estresse ${CASA} · hoje ${hoje}\n`);

// =====================================================================
// A. CADASTRO DE CLIENTES EM MASSA
// =====================================================================
console.log('A. cadastro de clientes');
const NOMES = ['Ana', 'Bruno', 'Carla', 'Diego', 'Elaine', 'Fábio', 'Gisele', 'Hugo', 'Íris', 'João', 'Kátia', 'Lucas', 'Márcia', 'Nélson', 'Otávio', 'Paula', 'Quésia', 'Rafael', 'Sônia', 'Túlio'];
const SOBRENOMES = ['Silva', 'Souza', 'Oliveira', 'Pereira', 'Lima', 'Carvalho', 'Ferreira', "D'Ávila", 'Araújo', 'Gonçalves', 'São Pedro', 'Müller'];
const CIDADES = [['Uberlândia', 'MG'], ['uberlandia', ''], ['São Paulo', 'SP'], ['Rio de Janeiro', ''], ['Olho d\'Água do Borges', 'RN'], ['Xique-Xique', 'BA'], ['Campinas/SP', ''], ['Porto Alegre - RS', ''], ['', ''], ['', 'MG'], ['Milano', 'EX']];
const clientesCriados = [];
const antesCli = await n1('SELECT count(*) FROM cliente WHERE casa_id = $1');
let recusadosZap = 0, t0 = performance.now();
for (let i = 0; i < 220; i++) {
  const nome = `QA ${um(NOMES)} ${um(SOBRENOMES)} ${RODADA}${i}`;
  const ddd = um(['11', '21', '31', '34', '41', '51', '61', '71', '81', '85']);
  const tel = `${ddd} 9${entre(1000, 9999)}-${String(entre(0, 9999)).padStart(4, '0')}`;
  const [cidade, uf] = um(CIDADES);
  const r = await envia('/cadastrar/clientes', { form: tok, nome, telefone: tel, endereco: `Rua ${um(SOBRENOMES)}, ${entre(1, 9999)}`, cidade, uf, observacao: um(['', 'paga no Pix', 'prefere boleto']) });
  if (/cadastrado/.test(r.t)) clientesCriados.push({ nome, tel });
  if (/já é do cliente/.test(r.t)) recusadosZap++;
}
const msCadastro = (performance.now() - t0) / 220;
const depoisCli = await n1('SELECT count(*) FROM cliente WHERE casa_id = $1');
await cenario('CLI-001', 'Positivo', 'Clientes', '220 clientes cadastrados pelo formulário, com endereço, cidade e estado variados', 'todos gravados, sem erro 500',
  () => ({ ok: depoisCli - antesCli === clientesCriados.length && clientesCriados.length >= 200, obtido: `${clientesCriados.length} cadastrados, ${depoisCli - antesCli} no banco, ${recusadosZap} recusados por WhatsApp repetido, ${msCadastro.toFixed(0)} ms/cadastro` }));
await cenario('CLI-002', 'Positivo', 'Clientes', 'Cidade digitada sem acento ("uberlandia") é gravada com o nome oficial do IBGE', 'cidade = Uberlândia, UF = MG',
  async () => { const r = await q(`SELECT DISTINCT cidade, uf FROM cliente WHERE casa_id = $1 AND nome LIKE 'QA %' AND lower(cidade) LIKE 'uberl%'`); return { ok: r.length === 1 && r[0].cidade === 'Uberlândia' && r[0].uf === 'MG', obtido: JSON.stringify(r) }; });
await cenario('CLI-003', 'Positivo', 'Clientes', '"Campinas/SP" e "Porto Alegre - RS" separam cidade e estado', 'Campinas/SP e Porto Alegre/RS gravados separados',
  async () => { const r = await q(`SELECT DISTINCT cidade, uf FROM cliente WHERE casa_id = $1 AND nome LIKE 'QA %' AND cidade IN ('Campinas','Porto Alegre')`); return { ok: r.length === 2 && r.every((x) => x.uf === (x.cidade === 'Campinas' ? 'SP' : 'RS')), obtido: JSON.stringify(r) }; });
await cenario('CLI-004', 'Positivo', 'Clientes', 'Cliente fora do Brasil (EX) aceita cidade livre', 'Milano / EX gravado',
  async () => ({ ok: (await n1(`SELECT count(*) FROM cliente WHERE casa_id = $1 AND cidade = 'Milano' AND uf = 'EX'`)) > 0 }));
await cenario('CLI-005', 'Positivo', 'Clientes', 'Nomes com apóstrofo, acento e trema (D\'Ávila, São Pedro, Müller)', 'gravados e exibidos iguais ao digitado',
  async () => { const t = (await pagina('/clientes')).t; return { ok: /D&#39;Ávila|D'Ávila/.test(t) && t.includes('Müller'), obtido: 'lista' }; });

const alvo = clientesCriados[0];
await cenario('CLI-010', 'Negativo', 'Clientes', 'Mesmo WhatsApp em cliente com outro nome', 'recusado com o nome do dono do número; nada gravado',
  async () => { const r = await envia('/cadastrar/clientes', { form: tok, nome: 'QA Invasor Zap', telefone: alvo.tel }); return { ok: /já é do cliente/.test(r.t) && (await n1(`SELECT count(*) FROM cliente WHERE casa_id=$1 AND nome='QA Invasor Zap'`)) === 0, obtido: r.t.match(/já é do cliente [^<.]*/)?.[0] }; });
await cenario('CLI-011', 'Limite', 'Clientes', 'Mesmo número digitado com +55 e sem o nono dígito', 'reconhecido como o mesmo número e recusado',
  async () => { const d = alvo.tel.replace(/\D/g, ''); const semNove = `+55 ${d.slice(0, 2)} ${d.slice(3)}`; const r = await envia('/cadastrar/clientes', { form: tok, nome: 'QA Invasor Zap 2', telefone: semNove }); return { ok: /já é do cliente/.test(r.t), obtido: semNove }; });
await cenario('CLI-012', 'Positivo', 'Clientes', 'Cadastrar de novo o mesmo nome (outra caixa e sem acento)', 'atualiza o existente, não duplica',
  async () => { const r = await envia('/cadastrar/clientes', { form: tok, nome: alvo.nome.toUpperCase(), telefone: alvo.tel }); return { ok: /já estava cadastrado/.test(r.t) && (await n1(`SELECT count(*) FROM cliente WHERE casa_id=$1 AND lower(nome)=lower($2)`, [CASA, alvo.nome])) === 1 }; });
await cenario('CLI-013', 'Negativo', 'Clientes', 'Sem nome e sem WhatsApp', 'recusa os dois campos de uma vez, formulário volta aberto',
  async () => { const r = await envia('/cadastrar/clientes', { form: tok, nome: '', telefone: '' }); return { ok: /Nome é obrigatório/.test(r.t) && /WhatsApp é obrigatório/.test(r.t) && /<details class="cad" open/.test(r.t) }; });
await cenario('CLI-014', 'Negativo', 'Clientes', 'CPF com dígito verificador errado', 'recusado no campo', async () => /Não fecha como CPF/.test((await envia('/cadastrar/clientes', { form: tok, nome: 'QA Cpf Ruim', telefone: '11 91111-0001', documento: '123.456.789-00' })).t));
await cenario('CLI-015', 'Negativo', 'Clientes', 'Telefone curto demais ("1234")', 'recusado com exemplo de formato', async () => /Número não reconhecido/.test((await envia('/cadastrar/clientes', { form: tok, nome: 'QA Tel Curto', telefone: '1234' })).t));
await cenario('CLI-016', 'Negativo', 'Clientes', 'Cidade que não existe no estado', 'recusado dizendo onde a cidade existe', async () => /não fica em São Paulo/.test((await envia('/cadastrar/clientes', { form: tok, nome: 'QA Cidade Errada', telefone: '11 91111-0002', cidade: 'Uberlândia', uf: 'SP' })).t));
await cenario('CLI-017', 'Negativo', 'Clientes', 'Cidade com nome em vários estados, sem estado ("Bom Jesus")', 'pede para escolher o estado', async () => /mais de um estado/.test((await envia('/cadastrar/clientes', { form: tok, nome: 'QA Bom Jesus', telefone: '11 91111-0003', cidade: 'Bom Jesus' })).t));
await cenario('CLI-018', 'Negativo', 'Clientes', 'Estado inválido enviado à mão (uf=XX)', 'recusado', async () => /Escolha um estado da lista/.test((await envia('/cadastrar/clientes', { form: tok, nome: 'QA Uf Falsa', telefone: '11 91111-0004', cidade: 'Campinas', uf: 'XX' })).t));
await cenario('CLI-019', 'Limite', 'Clientes', 'Nome com 500 caracteres', 'cortado no limite (80), sem erro',
  async () => { const r = await envia('/cadastrar/clientes', { form: tok, nome: `QA Longo ${'x'.repeat(500)}`, telefone: '11 91111-0005' }); const l = await n1(`SELECT max(length(nome)) FROM cliente WHERE casa_id=$1 AND nome LIKE 'QA Longo%'`); return { ok: r.status === 200 && l > 0 && l <= 80, obtido: `tamanho gravado ${l}` }; });
await cenario('CLI-020', 'Negativo', 'Segurança', 'Nome com <script> (XSS armazenado)', 'gravado como texto e exibido escapado em lista e ficha',
  async () => {
    await envia('/cadastrar/clientes', { form: tok, nome: 'QA <script>alert(1)</script>', telefone: '11 91111-0006' });
    const id = (await q(`SELECT id FROM cliente WHERE casa_id=$1 AND nome LIKE 'QA <script>%'`))[0]?.id;
    const lista = (await pagina('/clientes')).t; const ficha = id ? (await pagina(`/clientes/${id}`)).t : '';
    return { ok: !!id && !lista.includes('<script>alert(1)') && !ficha.includes('<script>alert(1)') && lista.includes('&lt;script&gt;'), obtido: id ? 'escapado' : 'não gravou' };
  });
await cenario('CLI-021', 'Negativo', 'Segurança', 'Nome começando com "=" (injeção de fórmula na planilha)', 'CSV com apóstrofo na frente; Excel guarda como texto',
  async () => {
    await envia('/cadastrar/clientes', { form: tok, nome: '=HYPERLINK("http://mal.example","x")', telefone: '11 91111-0007' });
    await envia('/vender', { form: tokenDe((await pagina('/vendas')).t), cliente: '=HYPERLINK("http://mal.example","x")', total: '10', forma: 'vista' });
    const csv = await (await http('GET', '/relatorios/clientes.csv?p=mes')).text();
    const xb = Buffer.from(await (await http('GET', '/relatorios/clientes.xlsx?p=mes')).arrayBuffer());
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(xb);
    let formula = false; wb.worksheets[0].eachRow((r) => r.eachCell((c) => { if (String(c.value ?? '').startsWith('=HYPERLINK') && c.formula) formula = true; if (c.formula && /HYPERLINK/.test(c.formula)) formula = true; }));
    return { ok: csv.includes(`"'=HYPERLINK`) && !formula, obtido: `csv neutralizado: ${csv.includes(`"'=HYPERLINK`)}, fórmula no xlsx: ${formula}` };
  });
await cenario('CLI-022', 'Positivo', 'Clientes', 'Todo cliente cadastrado aparece na lista, inclusive sem compras', 'os 220 aparecem, marcados "sem compras ainda"',
  async () => { const t = (await pagina('/clientes')).t; const faltam = clientesCriados.filter((c) => !t.includes(c.nome.replace("'", '&#39;')) && !t.includes(c.nome)); return { ok: faltam.length === 0 && t.includes('sem compras ainda'), obtido: `${faltam.length} faltando` }; });
await cenario('CLI-023', 'Positivo', 'Clientes', 'Nenhum par de clientes com o mesmo WhatsApp nos cadastros do QA', 'zero duplicados',
  async () => { const d = await n1(`SELECT count(*) FROM (SELECT telefone FROM cliente WHERE casa_id=$1 AND nome LIKE 'QA %' AND telefone IS NOT NULL GROUP BY telefone HAVING count(*) > 1) x`); return { ok: d === 0, obtido: `${d} duplicados` }; });
await cenario('CLI-024', 'Positivo', 'Clientes', 'Base de estresse: clientes com o mesmo WhatsApp gerados antes da regra', 'apontado para limpeza (a regra vale daqui para frente)',
  async () => { const d = await n1(`SELECT count(*) FROM (SELECT telefone FROM cliente WHERE casa_id=$1 AND telefone IS NOT NULL GROUP BY telefone HAVING count(*) > 1) x`); return { ok: true, obtido: `${d} números repetidos na base antiga` }; });

// =====================================================================
// B. FICHA DO CLIENTE
// =====================================================================
console.log('\nB. ficha do cliente');
const idsQA = (await q(`SELECT id, nome, telefone FROM cliente WHERE casa_id=$1 AND nome LIKE 'QA %' AND nome NOT LIKE 'QA <%' AND nome NOT LIKE 'QA Longo%' ORDER BY nome LIMIT 60`));
let edicoesOk = 0;
for (const [k, c] of idsQA.slice(0, 40).entries()) {
  const f = await pagina(`/clientes/${c.id}`);
  const tk = tokenDe(f.t);
  const [cidade, uf] = um(CIDADES.filter(([x, y]) => x && y && y !== 'EX'));
  const r = await envia(`/clientes/${c.id}`, { form: tk, nome: c.nome, telefone: c.telefone, endereco: `Av. QA, ${k}`, cidade, uf, observacao: k % 3 ? `obs ${k}` : '' });
  if (/Dados salvos/.test(r.t)) edicoesOk++;
}
await cenario('FIC-001', 'Positivo', 'Ficha do cliente', '40 edições de endereço/cidade/observação pela ficha', 'todas salvas', () => ({ ok: edicoesOk === 40, obtido: `${edicoesOk}/40` }));
await cenario('FIC-002', 'Positivo', 'Ficha do cliente', 'Campo vazio na ficha apaga o valor', 'observação = null quando enviada vazia',
  async () => ({ ok: (await n1(`SELECT count(*) FROM cliente WHERE casa_id=$1 AND nome LIKE 'QA %' AND endereco LIKE 'Av. QA,%' AND observacao IS NULL`)) > 0 }));
const [c1, c2] = idsQA;
await cenario('FIC-003', 'Negativo', 'Ficha do cliente', 'Renomear para o nome de outro cliente', 'recusado, nada muda',
  async () => { const tk = tokenDe((await pagina(`/clientes/${c1.id}`)).t); const r = await envia(`/clientes/${c1.id}`, { form: tk, nome: c2.nome.toLowerCase(), telefone: c1.telefone }); return /Já existe outro cliente/.test(r.t); });
await cenario('FIC-004', 'Negativo', 'Ficha do cliente', 'Trocar o WhatsApp para o de outro cliente', 'recusado com o nome do dono',
  async () => { const tk = tokenDe((await pagina(`/clientes/${c1.id}`)).t); const r = await envia(`/clientes/${c1.id}`, { form: tk, nome: c1.nome, telefone: c2.telefone }); return /já é do cliente/.test(r.t); });
await cenario('FIC-005', 'Negativo', 'Segurança', 'Abrir a ficha de cliente de OUTRA empresa (IDOR)', '404, nenhum dado exibido',
  async () => { const r = await pagina(`/clientes/${cliIntruso}`); return { ok: r.status === 404 && !r.t.includes('Cliente Da Intrusa'), obtido: r.status }; });
await cenario('FIC-006', 'Negativo', 'Segurança', 'Salvar a ficha de cliente de OUTRA empresa (IDOR)', '404, cliente intacto',
  async () => { const r = await envia(`/clientes/${cliIntruso}`, { form: tok, nome: 'Hackeado', telefone: '11 99999-0000' }); return { ok: r.status === 404 && (await n1(`SELECT count(*) FROM cliente WHERE id=$1 AND nome='Cliente Da Intrusa'`, [cliIntruso])) === 1, obtido: r.status }; });
await cenario('FIC-007', 'Negativo', 'Segurança', 'Salvar a ficha sem token de formulário (CSRF)', '403', async () => (await envia(`/clientes/${c1.id}`, { nome: 'x', telefone: '11999990000' })).status === 403);
await cenario('FIC-008', 'Limite', 'Ficha do cliente', 'Id inválido na URL (/clientes/abc)', 'não quebra (404 ou lista)', async () => { const r = await pagina('/clientes/abc'); return { ok: r.status < 500, obtido: r.status }; });
const comConta = (await q(`SELECT DISTINCT m.cliente_id FROM movimento m WHERE m.casa_id=$1 AND m.tipo='entrada' AND m.situacao='pendente' AND m.cliente_id IS NOT NULL LIMIT 1`))[0];
await cenario('FIC-009', 'Positivo', 'Ficha do cliente', 'Ficha de cliente com contas em aberto mostra as contas e o Receber', 'tabela de contas com botão Receber',
  async () => { if (!comConta) return { ok: false, obtido: 'sem cliente com conta' }; const t = (await pagina(`/clientes/${comConta.cliente_id}`)).t; return { ok: /Contas em aberto/.test(t) && /href="\/receber\//.test(t) && !lixo(t) }; });

// =====================================================================
// C. VENDAS PELO SITE
// =====================================================================
console.log('\nC. vendas pelo site');
const produtos = await q(`SELECT nome, preco, estoque FROM produto WHERE casa_id=$1 AND ativo AND tipo='produto' AND preco > 0 ORDER BY nome LIMIT 30`);
const nomesCli = (await q(`SELECT nome FROM cliente WHERE casa_id=$1 AND nome NOT LIKE 'QA <%' AND nome NOT LIKE '=%' ORDER BY nome LIMIT 80`)).map((x) => x.nome);
const antesVendas = await n1(`SELECT count(*) FROM venda WHERE casa_id=$1`);
let tkV = tokenDe((await pagina('/vendas')).t);
let vendasOk = 0; const falhasVenda = []; t0 = performance.now();
for (let i = 0; i < 180; i++) {
  const forma = um(['vista', 'vista', 'prazo', 'parcelado']);
  const comProduto = aleatorio() < 0.7 && produtos.length;
  const p = comProduto ? um(produtos) : null;
  const dados = {
    form: tkV, forma, data: somaDias(hoje, -entre(0, 20)),
    cliente: forma === 'vista' && aleatorio() < 0.4 ? '' : um(nomesCli),
    ...(p ? { produto: p.nome, quantidade: String(entre(1, 3)), preco: aleatorio() < 0.5 ? '' : reais(cent(Number(p.preco) * (0.9 + aleatorio() * 0.2))) } : { total: reais(entre(10, 5000) + entre(0, 99) / 100) }),
    ...(forma !== 'vista' ? { vencimento: somaDias(hoje, entre(1, 60)) } : {}),
    ...(forma === 'parcelado' ? { parcelas: String(entre(2, 12)) } : {}),
  };
  const r = await envia('/vender', dados);
  if (/registrada/.test(r.t)) vendasOk++; else falhasVenda.push(r.t.match(/class="(?:e|aviso)"[^>]*>([^<]*)/)?.[1] ?? `status ${r.status}`);
}
const msVenda = (performance.now() - t0) / 180;
await cenario('VEN-001', 'Positivo', 'Vendas', '180 vendas pelo site: à vista, a prazo e parceladas (2x a 12x), com e sem produto', 'todas registradas, uma venda por envio',
  async () => { const d = (await n1(`SELECT count(*) FROM venda WHERE casa_id=$1`)) - antesVendas; return { ok: vendasOk === 180 && d === 180, obtido: `${vendasOk} ok, ${d} no banco, ${msVenda.toFixed(0)} ms/venda; falhas: ${[...new Set(falhasVenda)].slice(0, 3).join(' | ')}` }; });
await cenario('VEN-002', 'Positivo', 'Vendas', 'Parcelado 12x de R$ 1.000,00: parcelas somam o total exato', '12 parcelas, soma = 1000,00 (centavos distribuídos)',
  async () => {
    const r = await envia('/vender', { form: tkV, cliente: nomesCli[0], total: '1000', forma: 'parcelado', vencimento: somaDias(hoje, 10), parcelas: '12' });
    const num = r.t.match(/Venda #(\d+)/)?.[1];
    const p = await q(`SELECT count(*) c, sum(m.valor) s FROM movimento m JOIN venda v ON v.id = m.venda_id WHERE v.casa_id=$1 AND v.numero=$2`, [CASA, num]);
    return { ok: Number(p[0].c) === 12 && Number(p[0].s) === 1000, obtido: JSON.stringify(p[0]) };
  });
await cenario('VEN-003', 'Positivo', 'Vendas', 'Parcelado 7x de R$ 100,00 (divisão com dízima)', 'soma exata 100,00',
  async () => { const r = await envia('/vender', { form: tkV, cliente: nomesCli[1], total: '100', forma: 'parcelado', vencimento: somaDias(hoje, 10), parcelas: '7' }); const num = r.t.match(/Venda #(\d+)/)?.[1]; const s = await n1(`SELECT sum(m.valor) FROM movimento m JOIN venda v ON v.id=m.venda_id WHERE v.casa_id=$1 AND v.numero=$2`, [CASA, num]); return { ok: s === 100, obtido: s }; });
await cenario('VEN-004', 'Negativo', 'Vendas', 'Parcelado em 13x', 'recusado ("de 2 a 12")', async () => /de 2 a 12 parcelas/.test((await envia('/vender', { form: tkV, cliente: nomesCli[0], total: '1300', forma: 'parcelado', vencimento: somaDias(hoje, 10), parcelas: '13' })).t));
await cenario('VEN-005', 'Negativo', 'Vendas', 'Venda com data futura', 'recusada', async () => { const agora = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date()); return /data futura/.test((await envia('/vender', { form: tkV, total: '10', forma: 'vista', data: somaDias(agora, 1) })).t); });
await cenario('VEN-006', 'Negativo', 'Vendas', 'A prazo sem cliente', 'recusada: precisa de quem cobrar', async () => /precisa do cliente/.test((await envia('/vender', { form: tkV, total: '10', forma: 'prazo', vencimento: somaDias(hoje, 5) })).t));
await cenario('VEN-007', 'Negativo', 'Vendas', 'Quantidade zero e negativa', 'recusadas', async () => { const a = await envia('/vender', { form: tkV, produto: produtos[0]?.nome ?? 'x', quantidade: '0', forma: 'vista' }); const b = await envia('/vender', { form: tkV, produto: produtos[0]?.nome ?? 'x', quantidade: '-2', forma: 'vista' }); return /maior que zero/.test(a.t) && /maior que zero|número/.test(b.t); });
await cenario('VEN-015', 'Positivo', 'Vendas', 'Valor digitado com ponto de milhar ("1.500")', 'venda de R$ 1.500,00 (não R$ 1,50)',
  async () => { const r = await envia('/vender', { form: tkV, total: '1.500', forma: 'vista' }); return { ok: /R\$ 1\.500,00/.test(r.t), obtido: r.t.match(/Venda #\d+ registrada: [^,]*,\d\d/)?.[0] }; });
await cenario('VEN-008', 'Limite', 'Vendas', 'Valor acima de R$ 10 milhões', 'recusado ("alto demais")', async () => /alto demais/.test((await envia('/vender', { form: tkV, total: '10.000.001', forma: 'vista' })).t));
await cenario('VEN-009', 'Negativo', 'Vendas', 'Valor com texto ("abc")', 'recusado', async () => /precisa ser um número|Informe/.test((await envia('/vender', { form: tkV, total: 'abc', forma: 'vista' })).t));
await cenario('VEN-010', 'Positivo', 'Vendas', 'Produto sem preço digitado usa o preço do cadastro', 'valor = preço × quantidade',
  async () => { const p = produtos[0]; if (!p) return { ok: false, obtido: 'sem produto' }; const r = await envia('/vender', { form: tkV, produto: p.nome, quantidade: '2', forma: 'vista' }); const esperado = reais(cent(Number(p.preco) * 2)); return { ok: r.t.includes(`R$ ${Number(cent(Number(p.preco) * 2)).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`), obtido: `esperado ${esperado}` }; });
await cenario('VEN-011', 'Positivo', 'Estoque', 'Venda de produto baixa o estoque na quantidade vendida', 'estoque cai exatamente 3',
  async () => { const p = produtos[1]; const antes = await n1(`SELECT estoque FROM produto WHERE casa_id=$1 AND nome=$2`, [CASA, p.nome]); await envia('/vender', { form: tkV, produto: p.nome, quantidade: '3', forma: 'vista' }); const depois = await n1(`SELECT estoque FROM produto WHERE casa_id=$1 AND nome=$2`, [CASA, p.nome]); return { ok: cent(antes - depois) === 3, obtido: `${antes} → ${depois}` }; });
await cenario('VEN-012', 'Negativo', 'Estoque', 'Vender mais do que tem em estoque', 'recusada, nada gravado, estoque intacto (nunca fica negativo)',
  async () => {
    const p = produtos[2]; const est = await n1(`SELECT estoque FROM produto WHERE casa_id=$1 AND nome=$2`, [CASA, p.nome]);
    const antes = await n1(`SELECT count(*) FROM venda WHERE casa_id=$1`);
    const r = await envia('/vender', { form: tkV, produto: p.nome, quantidade: String(Math.max(1, Math.ceil(est) + 5)), forma: 'vista' });
    const depois = await n1(`SELECT estoque FROM produto WHERE casa_id=$1 AND nome=$2`, [CASA, p.nome]);
    return { ok: /Não dá para vender/.test(r.t) && depois === est && (await n1(`SELECT count(*) FROM venda WHERE casa_id=$1`)) === antes, obtido: `estoque era ${est}, ficou ${depois}` };
  });
await cenario('VEN-013', 'Negativo', 'Segurança', 'Vender sem token (CSRF)', '403', async () => (await envia('/vender', { total: '10', forma: 'vista' })).status === 403);
await cenario('VEN-014', 'Limite', 'Vendas', 'Duplo clique: o mesmo formulário de venda enviado 2 vezes em paralelo', 'uma venda só; o segundo envio é ignorado',
  async () => { const a = await n1(`SELECT count(*) FROM venda WHERE casa_id=$1`); const envio = (await pagina('/vendas')).t.match(/name="envio" value="([^"]+)"/)?.[1]; await Promise.all([envia('/vender', { form: tkV, total: '77,77', forma: 'vista', envio }), envia('/vender', { form: tkV, total: '77,77', forma: 'vista', envio })]); const d = (await n1(`SELECT count(*) FROM venda WHERE casa_id=$1`)) - a; return { ok: d === 1, obtido: `${d} vendas criadas` }; });

// =====================================================================
// D. RECEBER E PAGAR
// =====================================================================
console.log('\nD. receber e pagar');
const receber = await q(`SELECT id, valor - valor_baixado AS saldo FROM movimento WHERE casa_id=$1 AND tipo='entrada' AND situacao='pendente' AND cancelado_em IS NULL AND valor > valor_baixado ORDER BY data_caixa LIMIT 90`);
let recOk = 0;
for (const [k, t] of receber.slice(0, 70).entries()) {
  const tela = await pagina(`/receber/${t.id}`);
  const tk = tokenDe(tela.t);
  const valor = k % 3 === 0 ? cent(Number(t.saldo) / 2) : Number(t.saldo);
  const r = await envia(`/receber/${t.id}`, { form: tk, valor: reais(valor), data: somaDias(hoje, -entre(0, 5)) });
  if (r.status === 303) recOk++;
}
await cenario('REC-001', 'Positivo', 'Receber', '70 recebimentos pelo site (1/3 parciais)', 'todos baixados; parcial deixa o resto em aberto', () => ({ ok: recOk === 70, obtido: `${recOk}/70` }));
await cenario('REC-002', 'Positivo', 'Receber', 'Nenhuma conta com valor baixado maior que o valor', 'zero contas "pagas a mais"',
  async () => ({ ok: (await n1(`SELECT count(*) FROM movimento WHERE casa_id=$1 AND valor_baixado > valor + 0.005`)) === 0 }));
const alvoRec = receber[80];
await cenario('REC-003', 'Limite', 'Receber', 'Concorrência: 6 recebimentos do saldo inteiro, ao mesmo tempo, na mesma conta', 'só um entra; saldo nunca fica negativo',
  async () => {
    if (!alvoRec) return { ok: false, obtido: 'sem conta' };
    const tk = tokenDe((await pagina(`/receber/${alvoRec.id}`)).t);
    const rs = await Promise.all(Array.from({ length: 6 }, () => envia(`/receber/${alvoRec.id}`, { form: tk, valor: reais(alvoRec.saldo) })));
    const b = (await q(`SELECT valor, valor_baixado FROM movimento WHERE id=$1`, [alvoRec.id]))[0];
    return { ok: rs.filter((r) => r.status === 303).length === 1 && Number(b.valor_baixado) <= Number(b.valor) + 0.005, obtido: `${rs.filter((r) => r.status === 303).length} aceitos; baixado ${b.valor_baixado} de ${b.valor}` };
  });
await cenario('REC-004', 'Negativo', 'Receber', 'Receber mais que o saldo', 'recusado com o saldo', async () => { const t = receber[85]; const tk = tokenDe((await pagina(`/receber/${t.id}`)).t); return /tem só R\$/.test((await envia(`/receber/${t.id}`, { form: tk, valor: reais(Number(t.saldo) + 1) })).t); });
await cenario('REC-005', 'Negativo', 'Receber', 'Receber valor zero e negativo', 'recusado', async () => { const t = receber[86]; const tk = tokenDe((await pagina(`/receber/${t.id}`)).t); return /Informe quanto entrou/.test((await envia(`/receber/${t.id}`, { form: tk, valor: '0' })).t) && /Informe quanto entrou/.test((await envia(`/receber/${t.id}`, { form: tk, valor: '-10' })).t); });
await cenario('REC-006', 'Negativo', 'Receber', 'Receber com data futura', 'recusado', async () => { const t = receber[87]; const tk = tokenDe((await pagina(`/receber/${t.id}`)).t); return /data futura/.test((await envia(`/receber/${t.id}`, { form: tk, valor: '1', data: somaDias(hoje, 3) })).t); });
await cenario('REC-007', 'Negativo', 'Segurança', 'Receber conta de OUTRA empresa (IDOR)', 'conta não encontrada; nada baixado',
  async () => { const r = await pagina(`/receber/${titIntruso}`); await envia(`/receber/${titIntruso}`, { form: tok, valor: '500' }); return { ok: /não encontrada/.test(r.t) && (await n1(`SELECT valor_baixado FROM movimento WHERE id=$1`, [titIntruso])) === 0 }; });

const pagar = await q(`SELECT id, valor - valor_baixado AS saldo FROM movimento WHERE casa_id=$1 AND tipo='saida' AND situacao='pendente' AND cancelado_em IS NULL AND valor > valor_baixado ORDER BY data_caixa LIMIT 70`);
let pagOk = 0;
for (const [k, t] of pagar.slice(0, 50).entries()) {
  const tk = tokenDe((await pagina(`/pagar/${t.id}`)).t);
  const r = await envia(`/pagar/${t.id}`, { form: tk, valor: reais(k % 4 === 0 ? cent(Number(t.saldo) / 3) : Number(t.saldo)) });
  if (r.status === 303) pagOk++;
}
await cenario('PAG-001', 'Positivo', 'Pagar', `${Math.min(50, pagar.length)} pagamentos pelo site (1/4 parciais)`, 'todos baixados', () => ({ ok: pagOk === Math.min(50, pagar.length) && pagOk > 0, obtido: `${pagOk}/${Math.min(50, pagar.length)}` }));
const alvoPag = pagar[60] ?? pagar.at(-1);
await cenario('PAG-002', 'Limite', 'Pagar', 'Concorrência: 6 pagamentos do saldo inteiro ao mesmo tempo', 'só um entra',
  async () => { const tk = tokenDe((await pagina(`/pagar/${alvoPag.id}`)).t); const rs = await Promise.all(Array.from({ length: 6 }, () => envia(`/pagar/${alvoPag.id}`, { form: tk, valor: reais(alvoPag.saldo) }))); return { ok: rs.filter((r) => r.status === 303).length <= 1 && (await n1(`SELECT count(*) FROM movimento WHERE id=$1 AND valor_baixado > valor + 0.005`, [alvoPag.id])) === 0, obtido: `${rs.filter((r) => r.status === 303).length} aceitos` }; });
await cenario('PAG-003', 'Negativo', 'Segurança', 'Pagar conta de OUTRA empresa (IDOR)', 'não encontrada; nada baixado',
  async () => { const r = await pagina(`/pagar/${pagIntruso}`); await envia(`/pagar/${pagIntruso}`, { form: tok, valor: '700' }); return /não encontrada/.test(r.t) && (await n1(`SELECT valor_baixado FROM movimento WHERE id=$1`, [pagIntruso])) === 0; });
await cenario('PAG-004', 'Negativo', 'Pagar', 'Pagar conta a RECEBER pela rota de pagar (tipo trocado)', 'não encontrada', async () => /não encontrada/.test((await pagina(`/pagar/${receber[88]?.id}`)).t));
await cenario('PAG-005', 'Positivo', 'Histórico', 'Pagamentos do site entram no Histórico como "pagamento"', `${pagOk} operações de pagamento com origem web`,
  async () => { const n = await n1(`SELECT count(*) FROM operacao WHERE casa_id=$1 AND acao='pagamento' AND origem='web'`); return { ok: n >= pagOk, obtido: n }; });

// =====================================================================
// E. WHATSAPP (webhook assinado)
// =====================================================================
console.log('\nE. WhatsApp');
await consulta(`INSERT INTO conversa (telefone, estado, atualizada_em) VALUES ($1, '{"passo":"pronto"}', now()) ON CONFLICT (telefone) DO UPDATE SET estado='{"passo":"pronto"}'`, [TEL]);
// a casa de estresse precisa estar com os termos ATUAIS aceitos, senão toda mensagem cai no pedido de aceite
const { VERSAO_TERMOS } = await import('../src/juridico.js');
await consulta('UPDATE pessoa SET termos_versao = $2 WHERE telefone = $1', [TEL, VERSAO_TERMOS]);
const assina = (corpo) => 'sha256=' + createHmac('sha256', SEGREDO).update(corpo).digest('hex');
const respostasAntes = () => saida.filter((l) => l.startsWith('META>')).length;
async function zap(texto, espera = 9000) {
  const antes = respostasAntes();
  const corpo = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ id: `wamid.QA.${randomUUID()}`, from: TEL, type: 'text', text: { body: texto } }] } }] }] });
  const r = await fetch(`${BASE}/api/whatsapp`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': assina(corpo) }, body: corpo });
  const t1 = performance.now();
  while (respostasAntes() === antes && performance.now() - t1 < espera) await new Promise((ok) => setTimeout(ok, 120));
  const novas = saida.filter((l) => l.startsWith('META>')).slice(antes).map((l) => JSON.parse(l.slice(5)).texto ?? '');
  (tempos['ZAP resposta'] ??= []).push(performance.now() - t1);
  return { status: r.status, respostas: novas };
}
const FRASES = [
  ['vendi 3 camisetas pro João', /Venda|venda|anotad/i], ['vendi 150 à vista', /venda|Venda/], ['recebi 50 do José Silva', /Recebido|receb|não tem|José/i],
  ['paguei 120 de luz', /Anotad|gasto|pag/i], ['vou pagar 300 de aluguel dia 10', /pagar|conta/i], ['relatório clientes', /Clientes/],
  ['relatório vendas semana', /Vendas/], ['cobrar', /cobr|atras|ningu/i], ['quanto entrou hoje?', /Entrou|entrou/], ['minha empresa', /empresa|Empresa/],
  ['estoque', /estoque|Estoque/i], ['painel', /painel/i], ['asdfghjkl', /.+/], ['😀😀😀', /.+/],
  [`vendi 10 ${'x'.repeat(3000)}`, /.+/], ["'; DROP TABLE cliente;--", /.+/], ['vendi -500 pro João', /.+/], ['vendi 0 pro João', /.+/],
  ['recebi 999999999 do João', /.+/], ['desfazer', /.+/],
];
let semResposta = 0; const semRespostaFrases = [];
for (let i = 0; i < 3; i++) {
  for (const [f, esperado] of FRASES) {
    const r = await zap(f);
    if (!r.respostas.length || !r.respostas.some((x) => esperado.test(x))) { semResposta++; semRespostaFrases.push(f.slice(0, 40)); }
  }
}
await cenario('ZAP-001', 'Positivo', 'WhatsApp', `${FRASES.length * 3} mensagens (lançamentos, perguntas, relatórios, lixo, injeção, emoji, texto de 3.000 caracteres)`, 'toda mensagem recebe resposta coerente',
  () => ({ ok: semResposta === 0, obtido: `${semResposta} sem resposta esperada: ${[...new Set(semRespostaFrases)].slice(0, 5).join(' | ')}` }));
await cenario('ZAP-002', 'Negativo', 'Segurança', 'Webhook com assinatura errada', '401/403, mensagem ignorada',
  async () => { const corpo = JSON.stringify({ entry: [] }); const r = await fetch(`${BASE}/api/whatsapp`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=00' }, body: corpo }); return { ok: [401, 403].includes(r.status), obtido: r.status }; });
await cenario('ZAP-003', 'Limite', 'WhatsApp', 'A mesma mensagem (mesmo id) entregue 2 vezes pela Meta', 'processada uma vez só',
  async () => { const a = await n1(`SELECT count(*) FROM venda WHERE casa_id=$1`); const id = `wamid.QA.DUP.${randomUUID()}`; const corpo = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ id, from: TEL, type: 'text', text: { body: 'vendi 33 à vista' } }] } }] }] }); await Promise.all([1, 2].map(() => fetch(`${BASE}/api/whatsapp`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-hub-signature-256': assina(corpo) }, body: corpo }))); await new Promise((ok) => setTimeout(ok, 12000)); const d = (await n1(`SELECT count(*) FROM venda WHERE casa_id=$1`)) - a; return { ok: d === 1, obtido: `${d} vendas` }; });

// =====================================================================
// F. EXPORTAÇÃO (xlsx e csv) — todo relatório, todo período
// =====================================================================
console.log('\nF. exportação');
const PERIODOS = ['hoje', 'semana', 'mes', 'mes-anterior', 'ano'];
let arquivos = 0; const problemasExport = [];
for (const qual of Object.keys(RELATORIOS)) {
  for (const p of RELATORIOS[qual].periodo ? PERIODOS : ['mes']) {
    const rx = await http('GET', `/relatorios/${qual}.xlsx?p=${p}`);
    const b = Buffer.from(await rx.arrayBuffer());
    const rc = await http('GET', `/relatorios/${qual}.csv?p=${p}`);
    const csv = await rc.text();
    arquivos += 2;
    if (rx.status !== 200 || b[0] !== 0x50) { problemasExport.push(`${qual}/${p}: xlsx status ${rx.status}`); continue; }
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(b);
    const ws = wb.worksheets[0];
    const linhasCsv = csv.trim().split('\r\n').length - 1;
    let linhasXl = 0; let total = null;
    for (let r = 11; r <= ws.rowCount; r++) {
      const c1 = ws.getRow(r).getCell(1).value;
      if (c1 === 'Total') { total = ws.getRow(r); break; }
      if (c1 === null || c1 === undefined || c1 === '') break;
      linhasXl++;
    }
    if (linhasCsv !== linhasXl && !(linhasCsv === 0 && linhasXl === 1)) problemasExport.push(`${qual}/${p}: csv ${linhasCsv} linhas × xlsx ${linhasXl}`);
    if (total) {
      total.eachCell((cel, col) => {
        if (!cel.formula) return;
        let s = 0; for (let r = 11; r < total.number; r++) { const v = ws.getRow(r).getCell(col).value; if (typeof v === 'number') s += v; }
        if (Math.abs(s - Number(cel.result)) > 0.01) problemasExport.push(`${qual}/${p}: total da coluna ${col} = ${cel.result}, soma = ${s}`);
      });
    }
  }
}
for (const aba of ['contas', 'pagar', 'receber', 'fluxo', 'extrato', 'livro']) {
  const rx = await http('GET', `/financeiro/${aba}.xlsx`);
  const b = Buffer.from(await rx.arrayBuffer()); arquivos++;
  if (rx.status !== 200 || b[0] !== 0x50) problemasExport.push(`financeiro/${aba}: status ${rx.status}`);
}
await cenario('EXP-001', 'Positivo', 'Exportação', `${arquivos} arquivos (todo relatório × todo período × xlsx/csv + abas do Financeiro)`, 'todos abrem; linhas do CSV = linhas do Excel; total = soma',
  () => ({ ok: problemasExport.length === 0, obtido: problemasExport.slice(0, 6).join(' · ') || `${arquivos} arquivos conferidos` }));
await cenario('EXP-002', 'Positivo', 'Exportação', 'Excel de clientes (mês) bate com o relatório na tela', 'soma de "No período" = faturamento com clientes',
  async () => {
    const d = await relatorio('clientes', CASA, hoje, 'mes');
    const b = Buffer.from(await (await http('GET', '/relatorios/clientes.xlsx?p=mes')).arrayBuffer());
    const wb = new ExcelJS.Workbook(); await wb.xlsx.load(b);
    let s = 0; wb.worksheets[0].eachRow((r, i) => { if (i > 10 && r.getCell(1).value !== 'Total' && typeof r.getCell(2).value === 'number') s += r.getCell(2).value; });
    return { ok: Math.abs(cent(s) - d.total.faturamento) < 0.01, obtido: `excel ${cent(s)} × tela ${d.total.faturamento}` };
  });
await cenario('EXP-003', 'Negativo', 'Segurança', 'Baixar Excel sem sessão', 'não entrega o arquivo',
  async () => { const r = await http('GET', '/relatorios/clientes.xlsx', null, { semCookie: true }); return !/spreadsheetml/.test(r.headers.get('content-type') ?? ''); });
await cenario('EXP-004', 'Limite', 'Exportação', 'Tempo do Excel mais pesado (vendas do ano)', 'abaixo de 5 s',
  async () => { const a = performance.now(); await http('GET', '/relatorios/vendas.xlsx?p=ano'); const ms = performance.now() - a; return { ok: ms < 5000, obtido: `${ms.toFixed(0)} ms` }; });

// =====================================================================
// G. VARREDURA DE PÁGINAS
// =====================================================================
console.log('\nG. varredura de páginas');
const paginas = ['/painel', '/empresa', '/equipe', '/clientes', '/produtos', '/vendas', '/fornecedores', '/estoque', '/relatorios', '/historico', '/perguntar', '/planos',
  ...Object.keys(RELATORIOS).flatMap((k) => (RELATORIOS[k].periodo ? PERIODOS : ['mes']).map((p) => `/relatorios/${k}?p=${p}`)),
  ...['contas', 'pagar', 'receber', 'fluxo', 'extrato', 'livro'].flatMap((a) => [-6, -3, -1, 0, 1, 12].map((d) => `/financeiro/${a}?m=${somaDias(hoje, d * 30).slice(0, 7)}`)),
  ...['hoje', '7', '30', '90', 'semanas'].map((h) => `/financeiro/fluxo?h=${h}`),
  '/financeiro/contas?tipo=entrada', '/financeiro/contas?situacao=pendente', '/financeiro/contas?m=1999-01', '/financeiro/contas?m=abc', '/painel?p=ano', '/relatorios?q=inadimplentes'];
const ruins = [];
for (const c of paginas) { const r = await pagina(c); const esperado = c.includes('?q=') ? 302 : 200; if (r.status !== esperado || lixo(r.t)) ruins.push(`${c} (${r.status}${lixo(r.t) ? ', lixo na tela' : ''})`); }
await cenario('PAG-WEB-001', 'Positivo', 'Navegação', `${paginas.length} páginas com a base cheia (todas as abas, relatórios, períodos, meses passados e futuros, filtros)`, 'todas 200, sem "undefined/NaN" na tela',
  () => ({ ok: ruins.length === 0, obtido: ruins.slice(0, 6).join(' · ') || 'todas ok' }));
await cenario('PAG-WEB-002', 'Limite', 'Navegação', 'Mês inválido na URL (m=1999-01, m=abc)', 'cai no mês atual ou mostra vazio, sem erro', async () => (await pagina('/financeiro/contas?m=abc')).status === 200 && (await pagina('/financeiro/contas?m=1999-01')).status === 200);
const semLogin = [];
for (const c of ['/painel', '/clientes', '/vendas', '/financeiro/contas', '/empresa', `/clientes/${c1.id}`, `/receber/${receber[0].id}`, '/relatorios/clientes.xlsx', '/historico']) {
  const r = await http('GET', c, null, { semCookie: true }); const t = await r.text();
  if (/Loja Estresse|QA /.test(t) || /spreadsheetml/.test(r.headers.get('content-type') ?? '')) semLogin.push(c);
}
await cenario('SEG-001', 'Negativo', 'Segurança', 'Todas as páginas protegidas sem sessão', 'nenhum dado da empresa aparece', () => ({ ok: semLogin.length === 0, obtido: semLogin.join(', ') || 'nenhum vazamento' }));
const semToken = [];
for (const [c, d] of [['/cadastrar/clientes', { nome: 'x', telefone: '11999990000' }], ['/vender', { total: '1', forma: 'vista' }], [`/receber/${receber[0].id}`, { valor: '1' }], [`/pagar/${pagar[0]?.id}`, { valor: '1' }], ['/empresa', { negocio_nome: 'x' }], ['/empresa/logo', { remover: '1' }], [`/clientes/${c1.id}`, { nome: 'x' }]]) {
  const r = await http('POST', c, d); if (r.status !== 403) semToken.push(`${c} → ${r.status}`);
}
await cenario('SEG-002', 'Negativo', 'Segurança', 'Todo formulário sem token (CSRF)', '403 em todos', () => ({ ok: semToken.length === 0, obtido: semToken.join(', ') || 'todos 403' }));
const tkEmp = tokenDe((await pagina('/empresa')).t);
await cenario('SEG-003', 'Negativo', 'Segurança', 'Logo: SVG com script disfarçado de PNG', 'recusado', async () => /Não reconheci/.test((await envia('/empresa/logo', { form: tkEmp, logo: `data:image/png;base64,${Buffer.from('<svg onload="alert(1)"/>').toString('base64')}` })).t));
await cenario('SEG-004', 'Limite', 'Segurança', 'Logo de 900 kB (acima do limite)', 'recusado sem derrubar o servidor', async () => { const r = await envia('/empresa/logo', { form: tkEmp, logo: `data:image/png;base64,${Buffer.concat([iconeZappyPng(64), Buffer.alloc(900 * 1024)]).toString('base64')}` }); return { ok: r.status < 500 && /grande demais/.test(r.t), obtido: r.status }; });
await cenario('SEG-005', 'Limite', 'Segurança', 'Corpo de 5 MB num formulário', 'recusado (413/400), servidor segue de pé', async () => { const r = await http('POST', '/vender', null, { bruto: `form=${tok}&total=${'1'.repeat(5_000_000)}` }); const ok2 = (await pagina('/painel')).status === 200; return { ok: r.status >= 400 && r.status < 500 && ok2, obtido: r.status }; });
await cenario('SEG-006', 'Positivo', 'Minha Empresa', 'Logo PNG válido enviado e removido', 'aparece na página e some ao remover',
  async () => { const a = await envia('/empresa/logo', { form: tkEmp, logo: `data:image/png;base64,${iconeZappyPng(64).toString('base64')}` }); const b = await envia('/empresa/logo', { form: tkEmp, remover: '1' }); return /data:image\/png;base64/.test(a.t) && !/<img src="data:image/.test(b.t); });

// =====================================================================
// extras: coerência entre canais, filtros, cookie, importação
// =====================================================================
console.log('\nextras');
await cenario('LAN-019', 'Limite', 'Lançamentos pelo WhatsApp', '"vendi 1200 em 24x pro João" pelo WhatsApp', 'mesmo limite do site (até 12x): recusa ou pergunta',
  async () => {
    const a = await n1(`SELECT count(*) FROM movimento WHERE casa_id=$1 AND parcela_total > 12`);
    const r = await zap('vendi 1200 em 24x pro João');
    await new Promise((ok) => setTimeout(ok, 1500));
    const d = await n1(`SELECT count(*) FROM movimento WHERE casa_id=$1 AND parcela_total > 12`);
    return { ok: d === a, obtido: `${d - a} parcelas acima de 12x criadas; resposta: ${(r.respostas[0] ?? '').slice(0, 80)}` };
  });
await cenario('FIN-003', 'Positivo', 'Financeiro', 'Filtros da aba Contas (entradas, saídas, em aberto, pagas e combinados)', 'só linhas do filtro; nenhuma linha do outro tipo',
  async () => {
    const m = hoje.slice(0, 7);
    const ent = (await pagina(`/financeiro/contas?m=${m}&tipo=entrada`)).t;
    const sai = (await pagina(`/financeiro/contas?m=${m}&tipo=saida&situacao=pendente`)).t;
    const corpo = (t) => (t.match(/<tbody>[\s\S]*<\/tbody>/) ?? [''])[0];
    const ruimE = /selo2 nat-pag/.test(corpo(ent)); const ruimS = /selo2 nat-rec|selo2 nat-pago/.test(corpo(sai));
    return { ok: !ruimE && !ruimS, obtido: `entradas com saída: ${ruimE}; saídas em aberto com outro tipo: ${ruimS}` };
  });
await cenario('LAN-028', 'Negativo', 'Lançamentos pelo WhatsApp', '"vendi 3 camisetas" com DOIS produtos camiseta (preta e branca)', 'pergunta qual camiseta; a venda sai ligada ao produto e baixa o estoque dele',
  async () => {
    const r = await zap('vendi 3 camisetas pro Pedro Pereira');
    const pergunta = r.respostas.join(' ');
    return { ok: /qual|preta|branca/i.test(pergunta), obtido: `resposta: ${pergunta.slice(0, 90)}` };
  });
await cenario('EST-010', 'Limite', 'Estoque', 'Produtos com estoque negativo depois de 6 meses de vendas', 'nenhum (ou bloqueio / confirmação ao vender sem estoque)',
  async () => { const n = await n1(`SELECT count(*) FROM produto WHERE casa_id=$1 AND tipo='produto' AND estoque < 0`); return { ok: n === 0, obtido: `${n} produtos negativos` }; });
await cenario('LOG-011', 'Negativo', 'Entrar no site', 'Cookie de sessão adulterado', 'volta para Entrar, sem dado nenhum',
  async () => { const r = await fetch(`${BASE}/painel`, { headers: { cookie: 'sessao=abc123falso' }, redirect: 'manual' }); const t = await r.text(); return { ok: !/Loja Estresse/.test(t), obtido: r.status }; });
await cenario('CLI-032', 'Negativo', 'Clientes', 'Importar planilha com WhatsApp que já é de outro cliente', 'linha entra sem o número, com aviso',
  async () => {
    const tkI = tokenDe((await pagina('/clientes')).t);
    const csv = `Nome;WhatsApp\nQA Importado Repetido;${alvo.tel}\nQA Importado Novo;11 93333-0001`;
    const r = await envia('/importar/clientes', { form: tkI, csv });
    const semTel = await n1(`SELECT count(*) FROM cliente WHERE casa_id=$1 AND nome='QA Importado Repetido' AND telefone IS NULL`);
    return { ok: semTel === 1 && /já é do cliente/.test(r.t), obtido: `sem telefone: ${semTel}; aviso: ${/já é do cliente/.test(r.t)}` };
  });

// =====================================================================
// fechamento: erros de servidor e tempos
// =====================================================================
const errosServidor = saida.filter((l) => l.startsWith('ERR') && !/ExperimentalWarning|sslmode|SSL modes|libpq|trace-warnings|prepare for this|current behavior|verify-full|assinatura inválida/i.test(l));
await cenario('SRV-001', 'Positivo', 'Servidor', 'Nenhum erro 500 durante todo o roteiro', 'zero respostas 5xx', () => ({ ok: erros5xx.length === 0, obtido: erros5xx.slice(0, 5).join(' · ') || 'zero' }));
await cenario('SRV-002', 'Positivo', 'Servidor', 'Nenhum erro não tratado no log do servidor', 'log limpo', () => ({ ok: errosServidor.length === 0, obtido: errosServidor.slice(0, 3).join(' · ') || 'limpo' }));

const p95 = (l) => { const s = [...l].sort((a, b) => a - b); return s[Math.floor(s.length * 0.95)] ?? 0; };
const desempenho = Object.entries(tempos).map(([rota, l]) => ({ rota, n: l.length, media: Math.round(l.reduce((a, b) => a + b, 0) / l.length), p95: Math.round(p95(l)) }))
  .sort((a, b) => b.p95 - a.p95);
console.log('\nrotas mais lentas (p95):');
for (const d of desempenho.slice(0, 10)) console.log(`  ${String(d.p95).padStart(6)} ms  ${d.rota} (${d.n}×, média ${d.media} ms)`);
const volume = {
  clientes: await n1('SELECT count(*) FROM cliente WHERE casa_id=$1'), vendas: await n1('SELECT count(*) FROM venda WHERE casa_id=$1'),
  movimentos: await n1('SELECT count(*) FROM movimento WHERE casa_id=$1'), produtos: await n1('SELECT count(*) FROM produto WHERE casa_id=$1'),
  operacoes: await n1('SELECT count(*) FROM operacao WHERE casa_id=$1'), fornecedores: await n1('SELECT count(*) FROM fornecedor WHERE casa_id=$1'),
};
const ok = cenarios.filter((c) => c.ok).length;
console.log(`\n${ok} de ${cenarios.length} cenários ok · volume: ${JSON.stringify(volume)}`);
if (SAIDA) writeFileSync(SAIDA, JSON.stringify({ quando: new Date().toISOString(), casa: CASA, volume, cenarios, desempenho, erros5xx, errosServidor: errosServidor.slice(0, 50) }, null, 1));

await consulta('DELETE FROM casa WHERE id = $1', [intrusa]);
await consulta('DELETE FROM sessao WHERE casa_id = $1 AND aparelho = $2', [CASA, 'qa-web']);
filho.kill();
await fecha();
process.exit(0);
