/**
 * Conciliação da maquininha e bancária, de ponta a ponta (servidor e banco):
 *   · taxa contratada por bandeira e modalidade; 1 depósito (vindo de um CSV
 *     no formato da empresa) paga 3 vendas menos a taxa — as vendas ficam
 *     pagas e a taxa que fica lançada é a real;
 *   · depósito com a taxa acima da contratada: alerta na Control Tower;
 *   · venda no cartão que não caiu na data prevista: alerta e aparece na tela;
 *   · extrato com nota de confiança, regras do usuário e a da tarifa, aceitar
 *     em lote (≥ 90) e criar o lançamento da linha com um clique.
 */
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { criaProduto } = await import('../src/cadastro.js');
const { sugereRepasse } = await import('../src/pdv/repasse.js');
const { alertasDaMaquininha } = await import('../src/pdv/recebiveis.js');
const { detecta } = await import('../src/alertas.js');
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TELS = ['5534900006421'];
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const amanha = somaDias(hoje, 1);
const dmy = (iso) => iso.split('-').reverse().join('/');
const brl = (v) => v.toFixed(2).replace('.', ',');
const casas = [];
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('CONC2','Loja Conciliação','produto',false,false,'pdv','2099-12-31') RETURNING id`)).rows[0].id;
  casas.push(casa);
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  // a taxa que o PDV prevê na venda (débito 2%, crédito 3%), tudo caindo no dia seguinte
  await consulta(`UPDATE casa SET pdv_config = jsonb_set(COALESCE(pdv_config, '{}'), '{taxas}', $2::jsonb) WHERE id = $1`,
    [casa, JSON.stringify({ debito: { pct: 2, dias: 1 }, credito: { pct: 3, dias: 1 }, parcelado: { pct: 4, dias: 1 } })]);
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Cora Dona',$2,'titular',$3,now()) RETURNING id`, [casa, TELS[0], VERSAO_TERMOS])).rows[0].id;
  const prod = (await criaProduto(casa, { nome: 'Item Conc', preco: 10, custo: 4, estoque: 1000, estoque_minimo: 0 })).produto;

  const PORTA = 8200, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1, TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-conc2' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const s = (await abreSessao(casa, dona, 'teste')).sessao;
  const L = { ck: `sessao=${s}`, form: createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32) };
  const pega = (c) => fetch(BASE + c, { headers: { cookie: L.ck }, redirect: 'manual' });
  const posta = (c, dados) => fetch(BASE + c, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: L.ck }, body: (dados instanceof URLSearchParams ? dados : new URLSearchParams(dados)).toString() });
  const vende = async (valor, pag) => {
    const r = await fetch(`${BASE}/pdv/venda`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-form': L.form, origin: BASE, cookie: L.ck },
      body: JSON.stringify({ envio: randomUUID(), itens: [{ produtoId: prod.id, descricao: prod.nome, quantidade: valor / 10, preco: 10, precoTabela: 10 }], pagamentos: [{ valor, ...pag }] }) }).then((x) => x.json());
    if (!r.ok) throw new Error(JSON.stringify(r));
    return r.vendaId;
  };
  const taxasDe = async (vendas) => (await consulta(`SELECT COALESCE(sum(valor), 0)::float AS t FROM movimento WHERE casa_id = $1 AND categoria = 'taxas_cartao' AND cancelado_em IS NULL
      AND (venda_id = ANY($2::uuid[]) OR repasse_id IN (SELECT repasse_id FROM movimento WHERE venda_id = ANY($2::uuid[])))`, [casa, vendas])).rows[0].t;
  await posta('/pdv/abrir', { form: L.form, fundo: '0', operador: 'Cora' });

  console.log('\ntaxa contratada');
  let r = await posta('/conciliacao/maquininha', { form: L.form, acao: 'taxa', bandeira: '*', modalidade: 'debito', pct: 'abc' });
  confere('taxa que não é número: recusa', r.status === 200 && (await r.text()).includes('entre 0% e 30%'));
  for (const t of [{ bandeira: '*', modalidade: 'debito', pct: '1,5' }, { bandeira: 'elo', modalidade: 'credito', de: '1', ate: '1', pct: '2,5' }, { bandeira: '*', modalidade: 'credito', de: '1', ate: '1', pct: '2,8' }]) {
    r = await posta('/conciliacao/maquininha', { form: L.form, acao: 'taxa', ...t });
    if (r.status !== 303) throw new Error(`taxa não salvou: ${await r.text()}`);
  }
  r = await posta('/conciliacao/maquininha', { form: L.form, acao: 'taxa', bandeira: '*', modalidade: 'credito', de: '2', ate: '6', pct: '4,2' });
  r = await posta('/conciliacao/maquininha', { form: L.form, acao: 'taxa', bandeira: '*', modalidade: 'credito', de: '5', ate: '12', pct: '5' });
  confere('faixa que cruza com outra da mesma bandeira (5x–12x × 2x–6x): recusa', (await r.text()).includes('cruza com outra'));
  let t = await (await pega('/conciliacao/maquininha')).text();
  confere('a tela lista as 4 taxas contratadas', (await consulta('SELECT count(*)::int n FROM taxa_contratada WHERE casa_id = $1', [casa])).rows[0].n === 4 && t.includes('Taxa contratada') && t.includes('2,5%') && t.includes('2x a 6x'));

  console.log('\n1 depósito (CSV da operadora) paga 3 vendas menos a taxa');
  // previsto no PDV: 2,00 + 4,00 + 4,50 = 10,50; contratado: 1,50 + 3,00 + 3,75 = 8,25
  const lote1 = [await vende(100, { forma: 'debito', bandeira: 'visa' }), await vende(200, { forma: 'debito', bandeira: 'master' }), await vende(150, { forma: 'credito', parcelas: 1, bandeira: 'elo' })];
  const csv = `Data;Lançamento;Valor\n${dmy(amanha)};STONE PAGAMENTOS SA;441,75\n`;
  r = await posta('/conciliacao', { form: L.form, acao: 'csv', csv, separador: ';', data: 'Data', valor: 'Valor', descricao: 'Lançamento', formatoData: 'dmy', decimal: ',', cabecalho: '1', conta: 'Conta Stone' });
  confere('importa o CSV no formato da empresa', r.status === 303 && /feito=importou&n=1&rep=0/.test(r.headers.get('location') ?? ''), r.status === 200 ? (await r.text()).match(/class="aviso[^"]*">[^<]*/)?.[0] : r.headers.get('location'));
  r = await posta('/conciliacao', { form: L.form, acao: 'csv', csv, separador: ';', data: 'Data', valor: 'Valor', descricao: 'Lançamento', formatoData: 'dmy', decimal: ',', cabecalho: '1', conta: 'Conta Stone' });
  confere('o mesmo CSV de novo: nada repetido', /n=0&rep=1/.test(r.headers.get('location') ?? ''));
  t = await (await pega('/conciliacao')).text();
  confere('o formato fica lembrado e a linha aparece como depósito de 3 vendas', t.includes('value="Lançamento"') && t.includes('value="Conta Stone"') && t.includes('3 vendas no cartão'), t.match(/💳 Depósito[\s\S]{0,200}/)?.[0]);
  const ext1 = (await consulta(`SELECT id, origem FROM extrato_bancario WHERE casa_id = $1`, [casa])).rows[0];
  const sug1 = await sugereRepasse(casa, 441.75, amanha);
  const corpo1 = new URLSearchParams({ form: L.form, acao: 'cartao', id: ext1.id });
  for (const k of sug1.chaves) corpo1.append('chave', k);
  r = await posta('/conciliacao', corpo1);
  const rep1 = (await consulta(`SELECT * FROM repasse_cartao WHERE casa_id = $1 AND extrato_id = $2`, [casa, ext1.id])).rows[0];
  confere('confirma: o repasse pega as 3 vendas, R$ 450 bruto', r.status === 303 && ext1.origem === 'csv' && rep1?.vendas === 3 && Number(rep1.bruto) === 450, r.headers.get('location'));
  confere('taxa cobrada R$ 8,25 = a contratada R$ 8,25 (a prevista era R$ 10,50)', Number(rep1.taxa_cobrada) === 8.25 && Number(rep1.taxa_contratada) === 8.25 && Number(rep1.taxa_prevista) === 10.5);
  const liq1 = (await consulta(`SELECT count(*) FILTER (WHERE situacao = 'baixado')::int b, count(*)::int n FROM movimento WHERE venda_id = ANY($1::uuid[]) AND tipo = 'entrada'`, [lote1])).rows[0];
  confere('as 3 vendas ficam pagas', liq1.n === 3 && liq1.b === 3, JSON.stringify(liq1));
  confere('a taxa que fica lançada em "taxas_cartao" é a real: R$ 8,25', (await taxasDe(lote1)) === 8.25, await taxasDe(lote1));
  const livro1 = (await consulta(`SELECT count(*)::int n, COALESCE(sum(b.valor), 0)::float s, bool_and(b.data = $2::date) dia FROM movimento_baixa b JOIN movimento m ON m.id = b.movimento_id
      WHERE m.venda_id = ANY($1::uuid[]) AND m.tipo = 'entrada'`, [lote1, amanha])).rows[0];
  confere('o pagamento das 3 vendas entra no livro de pagamentos, R$ 450 no dia do depósito', livro1.n === 3 && livro1.s === 450 && livro1.dia, JSON.stringify(livro1));
  confere('o líquido passa para o banco e a linha fica conciliada', (await consulta(`SELECT count(*)::int n FROM movimento WHERE repasse_id = $1 AND tipo = 'transferencia' AND valor = 441.75`, [rep1.id])).rows[0].n === 1
    && (await consulta('SELECT situacao FROM extrato_bancario WHERE id = $1', [ext1.id])).rows[0].situacao === 'conciliado');
  let al = await alertasDaMaquininha(casa, hoje);
  confere('dentro do contrato: nenhum alerta de taxa', !al.some((a) => a.chave.startsWith('maq:taxa:')), JSON.stringify(al));

  console.log('\ntaxa acima do contratado');
  // contratado: 1,50 + 3,75 + 1,40 = 6,65; a operadora desconta 9,65 (R$ 3,00 a mais)
  const lote2 = [await vende(100, { forma: 'debito', bandeira: 'visa' }), await vende(150, { forma: 'credito', parcelas: 1, bandeira: 'elo' }), await vende(50, { forma: 'credito', parcelas: 1, bandeira: 'master' })];
  const dep2 = 290.35;
  t = await (await posta('/conciliacao/maquininha', { form: L.form, acao: 'sugerir', valor: brl(dep2), dia: amanha })).text();
  confere('o depósito acha as 3 vendas novas', t.includes('pagam 3 vendas no cartão'));
  const sug2 = await sugereRepasse(casa, dep2, amanha);
  const corpo2 = new URLSearchParams({ form: L.form, acao: 'confirmar', valor: brl(dep2), dia: amanha });
  for (const k of sug2.chaves) corpo2.append('chave', k);
  r = await posta('/conciliacao/maquininha', corpo2);
  const loc = r.headers.get('location') ?? '';
  confere('confirma e avisa: R$ 3,00 acima do contratado', r.status === 303 && /a=3(&|$)/.test(loc), loc);
  t = await (await pega(loc)).text();
  confere('o aviso e a tabela de repasses mostram o excesso', t.includes('R$ 3,00 acima da taxa contratada') && t.includes('R$ 3,00 acima do contratado'), t.match(/class="aviso[^"]*">[^<]*/)?.[0]);
  confere('a taxa lançada é a real cobrada: R$ 9,65', (await taxasDe(lote2)) === 9.65, await taxasDe(lote2));
  al = await alertasDaMaquininha(casa, hoje);
  const aTaxa = al.find((a) => a.chave.startsWith('maq:taxa:'));
  confere('alerta: "cobrou R$ 3,00 a mais que a taxa contratada", 3,22% contra 2,22%', aTaxa && aTaxa.valor === 3 && aTaxa.titulo.includes('R$ 3,00') && aTaxa.detalhe.includes('3,22%') && aTaxa.detalhe.includes('2,22%') && aTaxa.nivel === 'vermelho', JSON.stringify(aTaxa));
  const todos = await detecta(casa, hoje, { crm: false, pdv: true });
  confere('o alerta entra na Control Tower (alertas.js → detecta)', todos.some((a) => a.chave === aTaxa?.chave));

  console.log('\nvenda que não foi depositada');
  const atrasada = await vende(80, { forma: 'debito', bandeira: 'visa' });
  const previsto = somaDias(hoje, -6);
  await consulta(`UPDATE movimento SET data_caixa = $2 WHERE venda_id = $1`, [atrasada, previsto]);
  const num = (await consulta('SELECT numero FROM venda WHERE id = $1', [atrasada])).rows[0].numero;
  al = await alertasDaMaquininha(casa, hoje);
  const aAtraso = al.find((a) => a.chave === `maq:atraso:${previsto}`);
  confere('alerta: R$ 78,40 previstos que não caíram, com o número da venda', aAtraso && aAtraso.valor === 78.4 && aAtraso.titulo.includes('R$ 78,40') && aAtraso.detalhe.includes(`nº ${num}`), JSON.stringify(al));
  t = await (await pega('/conciliacao/maquininha')).text();
  confere('a tela mostra a venda em "já devia ter caído"', t.includes('já devia ter caído') && t.includes(`nº ${num}`) && t.includes('R$ 78,40'));
  confere('a venda que caiu no prazo não aparece como atrasada', !al.some((a) => a.chave === `maq:atraso:${amanha}`));

  console.log('\nnota de confiança e regras');
  const D = somaDias(hoje, -2);
  const cli = (await consulta(`INSERT INTO cliente (casa_id, nome, documento) VALUES ($1, 'Padaria Estrela', '11222333000181') RETURNING id`, [casa])).rows[0].id;
  const mov = async (tipo, valor, categoria, cliente = null) => (await consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, cliente_id, valor_baixado)
     VALUES ($1, $2, $3, $4, $4, 'pendente', 'negocio', $5, $6, 0) RETURNING id`, [casa, tipo, valor, D, categoria, cliente])).rows[0].id;
  const aReceber = await mov('entrada', 350, 'venda', cli);
  const b1 = await mov('saida', 80, 'outros_neg'), b2 = await mov('saida', 80, 'outros_neg');
  const d8 = D.replace(/-/g, '');
  const stmt = (id, v, memo) => `<STMTTRN><TRNTYPE>OTHER<DTPOSTED>${d8}<TRNAMT>${v}<FITID>${id}<MEMO>${memo}</STMTTRN>`;
  const ofx = `OFXHEADER:100\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>1<ACCTID>555</BANKACCTFROM><BANKTRANLIST>
${stmt('P1', '350.00', 'PIX RECEBIDO PADARIA ESTRELA 11.222.333/0001-81')}
${stmt('T1', '-39.90', 'TARIFA PACOTE SERVICOS')}
${stmt('A1', '-2000.00', 'PAGTO ALUGUEL LOJA')}
${stmt('B1', '-80.00', 'BOLETO PAGO')}
${stmt('C1', '-55.00', 'COMPRA DIVERSA')}
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  r = await posta('/conciliacao', { form: L.form, acao: 'importar', ofx });
  confere('importa o OFX: 5 linhas', /n=5/.test(r.headers.get('location') ?? ''));
  r = await posta('/conciliacao', { form: L.form, acao: 'regra', contem: 'a', sentido: 'saida', categoria: 'estrutura' });
  confere('regra com texto curto demais: recusa', (await r.text()).includes('pelo menos 2 letras'));
  r = await posta('/conciliacao', { form: L.form, acao: 'regra', contem: 'Aluguel', sentido: 'saida', categoria: 'estrutura' });
  confere('cria a regra "contém aluguel → Estrutura"', r.status === 303 && (await consulta(`SELECT contem FROM regra_conciliacao WHERE casa_id = $1`, [casa])).rows[0]?.contem === 'aluguel');
  t = await (await pega('/conciliacao')).text();
  const linhaDe = (memo) => t.slice(t.indexOf(memo), t.indexOf('</tr>', t.indexOf(memo)));
  confere('Padaria: nota 100 (valor, dia, CNPJ e único)', /class="nota alta"[^>]*>100</.test(linhaDe('PADARIA ESTRELA')) && linhaDe('PADARIA ESTRELA').includes('CPF/CNPJ de Padaria Estrela'), linhaDe('PADARIA ESTRELA').slice(0, 600));
  confere('tarifa: nota 90, criar em Juros e tarifas (já escolhida no botão)', /class="nota alta"[^>]*>90</.test(linhaDe('TARIFA PACOTE')) && /<option value="juros_tarifas" selected>/.test(linhaDe('TARIFA PACOTE')));
  confere('aluguel: nota 95 pela regra do usuário', /class="nota alta"[^>]*>95</.test(linhaDe('PAGTO ALUGUEL')) && linhaDe('PAGTO ALUGUEL').includes('contém “aluguel”'));
  confere('boleto com dois lançamentos iguais: 85, fica para o usuário escolher', /class="nota media"[^>]*>85</.test(linhaDe('BOLETO PAGO')) && linhaDe('BOLETO PAGO').includes('2 candidatos'));
  confere('compra sem par nem regra: "sem par", com o botão de criar', linhaDe('COMPRA DIVERSA').includes('sem par') && linhaDe('COMPRA DIVERSA').includes('Criar lançamento'));
  confere('o botão do lote conta as 3 com nota ≥ 90 e a regra aparece na lista', t.includes('Aceitar 3 com confiança ≥ 90') && t.includes('<b>aluguel</b>'));

  r = await posta('/conciliacao', { form: L.form, acao: 'lote' });
  confere('aceita em lote: 3 linhas, 2 com lançamento novo pelas regras', /feito=lote&n=3&c=2/.test(r.headers.get('location') ?? ''), r.headers.get('location'));
  const ext = Object.fromEntries((await consulta(`SELECT fitid, situacao, movimento_id FROM extrato_bancario WHERE casa_id = $1 AND conta = '1-555'`, [casa])).rows.map((x) => [x.fitid, x]));
  const movDe = async (id) => (await consulta('SELECT tipo, valor::float AS valor, categoria, situacao, baixado_em::text AS baixado FROM movimento WHERE id = $1', [id])).rows[0];
  confere('a conta a receber da Padaria dá baixa no dia do extrato', ext.P1.situacao === 'conciliado' && ext.P1.movimento_id === aReceber && (await movDe(aReceber)).situacao === 'baixado' && (await movDe(aReceber)).baixado === D);
  const mt = await movDe(ext.T1.movimento_id), ma = await movDe(ext.A1.movimento_id);
  confere('a tarifa vira despesa de R$ 39,90 em Juros e tarifas, já paga', mt?.tipo === 'saida' && mt.valor === 39.9 && mt.categoria === 'juros_tarifas' && mt.situacao === 'baixado', JSON.stringify(mt));
  confere('o aluguel vira despesa de R$ 2.000 em Estrutura', ma?.tipo === 'saida' && ma.valor === 2000 && ma.categoria === 'estrutura', JSON.stringify(ma));
  const livroDe = async (id) => (await consulta(`SELECT valor::float AS valor, data::text AS data, meio FROM movimento_baixa WHERE movimento_id = $1`, [id])).rows;
  const lp = await livroDe(aReceber), lt = await livroDe(ext.T1.movimento_id);
  confere('livro de pagamentos: uma linha cada, no dia do extrato, meio "extrato"', lp.length === 1 && lp[0].valor === 350 && lp[0].data === D && lp[0].meio === 'extrato'
    && lt.length === 1 && lt[0].valor === 39.9 && lt[0].data === D && lt[0].meio === 'extrato', JSON.stringify([lp, lt]));
  confere('o boleto (85) e a compra (sem par) continuam pendentes', ext.B1.situacao === 'pendente' && ext.C1.situacao === 'pendente');
  confere('o depósito da maquininha não foi tocado pelo lote', (await consulta(`SELECT count(*)::int n FROM extrato_bancario WHERE casa_id = $1 AND origem = 'csv' AND situacao = 'conciliado'`, [casa])).rows[0].n === 1);

  const idDe = async (fitid) => (await consulta(`SELECT id FROM extrato_bancario WHERE casa_id = $1 AND fitid = $2`, [casa, fitid])).rows[0].id;
  r = await posta('/conciliacao', { form: L.form, acao: 'criar', id: await idDe('C1'), categoria: 'outros_neg' });
  const mc = await movDe((await consulta(`SELECT movimento_id FROM extrato_bancario WHERE fitid = 'C1' AND casa_id = $1`, [casa])).rows[0].movimento_id);
  confere('criar o lançamento da linha com um clique: saída de R$ 55 paga', r.status === 303 && mc?.tipo === 'saida' && mc.valor === 55 && mc.categoria === 'outros_neg' && mc.situacao === 'baixado', JSON.stringify(mc));
  r = await posta('/conciliacao', { form: L.form, acao: 'confirmar', id: await idDe('B1'), movimento: b2 });
  confere('o boleto: o usuário escolhe um dos dois e ele dá baixa; o outro fica em aberto', r.status === 303 && (await movDe(b2)).situacao === 'baixado' && (await movDe(b1)).situacao === 'pendente');
  r = await posta('/conciliacao', { form: L.form, acao: 'apagar_regra', id: (await consulta(`SELECT id FROM regra_conciliacao WHERE casa_id = $1`, [casa])).rows[0].id });
  confere('apaga a regra', r.status === 303 && (await consulta(`SELECT count(*)::int n FROM regra_conciliacao WHERE casa_id = $1`, [casa])).rows[0].n === 0);
  confere('o servidor não reclamou de nada', !saida.some((l) => l.startsWith('ERR')), saida.filter((l) => l.startsWith('ERR')).slice(0, 3).join(' | '));
} catch (e) {
  confere('a suíte quebrou', false, e.stack);
} finally {
  if (filho) filho.kill();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
