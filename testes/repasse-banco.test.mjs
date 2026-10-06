/**
 * Conciliação da maquininha de ponta a ponta (servidor e banco): vendas no
 * débito viram recebíveis; o depósito digitado acha as vendas, lança a taxa a
 * mais, passa o dinheiro para o banco e desfaz; o depósito do extrato OFX
 * aparece como "depósito da maquininha" e concilia no automático.
 */
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { criaProduto } = await import('../src/cadastro.js');
const { sugereRepasse, recebiveisAbertos } = await import('../src/pdv/repasse.js');
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TELS = ['5534900006901'];
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const amanha = new Date(Date.parse(`${hoje}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
const casas = [];
let filho = null;
const brl = (v) => v.toFixed(2).replace('.', ',');

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('REP','Loja Repasse','produto',false,false,'pdv','2099-12-31') RETURNING id`)).rows[0].id;
  casas.push(casa);
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Rita Dona',$2,'titular',$3,now()) RETURNING id`, [casa, TELS[0], VERSAO_TERMOS])).rows[0].id;
  const prod = (await criaProduto(casa, { nome: 'Item Rep', preco: 50, custo: 20, estoque: 100, estoque_minimo: 0 })).produto;

  const PORTA = 8199, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1, TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-rep' },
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
  const vende = (corpo) => fetch(`${BASE}/pdv/venda`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-form': L.form, origin: BASE, cookie: L.ck }, body: JSON.stringify({ envio: randomUUID(), ...corpo }) }).then((r) => r.json());
  const item = (q) => ({ produtoId: prod.id, descricao: prod.nome, quantidade: q, preco: 50, precoTabela: 50 });
  await posta('/pdv/abrir', { form: L.form, fundo: '100,00', operador: 'Rita' });

  // três vendas no débito (caem amanhã, 1,99% de taxa)
  for (const q of [2, 4, 1]) {
    const r = await vende({ itens: [item(q)], pagamentos: [{ forma: 'debito', valor: q * 50, bandeira: 'visa' }] });
    if (!r.ok) throw new Error(JSON.stringify(r));
  }
  let abertos = await recebiveisAbertos(casa);
  const liquido = Math.round(abertos.reduce((s, u) => s + u.liquido, 0) * 100) / 100;
  confere('três vendas no débito: três recebíveis para amanhã', abertos.length === 3 && abertos.every((u) => u.dia === amanha) && liquido > 340 && liquido < 350, JSON.stringify(abertos.map((u) => [u.dia, u.bruto, u.taxa])));

  console.log('\ndepósito digitado');
  let t = await (await posta('/conciliacao/maquininha', { form: L.form, acao: 'sugerir', valor: brl(liquido - 1), dia: amanha })).text();
  confere('acha as 3 vendas e avisa da taxa a mais', t.includes('pagam 3 vendas no cartão') && t.includes('cobrou R$ 1,00 a mais'), t.match(/<h2[^>]*>[^<]*pagam[\s\S]{0,300}/)?.[0] ?? t.match(/class="aviso">[^<]*/)?.[0]);
  const sug = await sugereRepasse(casa, liquido - 1, amanha);
  const corpo = new URLSearchParams({ form: L.form, acao: 'confirmar', valor: brl(liquido - 1), dia: amanha });
  for (const k of sug.chaves) corpo.append('chave', k);
  let r = await posta('/conciliacao/maquininha', corpo);
  confere('confirma', r.status === 303 && /feito=ok&n=3/.test(r.headers.get('location') ?? ''), r.headers.get('location'));
  const rep = (await consulta('SELECT * FROM repasse_cartao WHERE casa_id = $1', [casa])).rows[0];
  const movs = (await consulta(`SELECT m.tipo, m.categoria, m.situacao, m.valor::float AS valor, c.papel AS de, d.papel AS para FROM movimento m
      LEFT JOIN carteira c ON c.id = m.carteira_id LEFT JOIN carteira d ON d.id = m.carteira_destino_id WHERE m.repasse_id = $1 ORDER BY m.tipo, m.categoria`, [rep?.id])).rows;
  confere('as vendas e as taxas ficam pagas no dia do depósito', movs.filter((m) => m.tipo === 'entrada').length === 3 && movs.every((m) => m.situacao === 'baixado'), JSON.stringify(movs));
  confere('a taxa a mais vira lançamento de R$ 1,00', movs.some((m) => m.tipo === 'saida' && m.categoria === 'taxas_cartao' && m.valor === 1) && Number(rep.diferenca) === -1);
  confere('o dinheiro passa da maquininha para o banco', movs.some((m) => m.tipo === 'transferencia' && m.de === 'maquininha' && m.para === 'banco' && Math.abs(m.valor - (liquido - 1)) < 0.005));
  confere('nada mais a receber', (await recebiveisAbertos(casa)).length === 0);
  t = await (await pega('/conciliacao/maquininha')).text();
  confere('a tela mostra o repasse com a taxa cobrada', t.includes('Repasses conciliados') && t.includes('Desfazer') && t.includes('Taxa a mais cobrada'));
  r = await posta('/conciliacao/maquininha', { form: L.form, acao: 'desfazer', id: rep.id });
  abertos = await recebiveisAbertos(casa);
  confere('desfazer: tudo volta a receber, sem a taxa a mais e sem a transferência', r.status === 303 && abertos.length === 3 && abertos.every((u) => u.pendente)
    && (await consulta(`SELECT count(*)::int n FROM movimento WHERE casa_id = $1 AND tipo = 'transferencia'`, [casa])).rows[0].n === 0
    && (await consulta(`SELECT count(*)::int n FROM movimento WHERE casa_id = $1 AND categoria = 'taxas_cartao' AND cancelado_em IS NULL`, [casa])).rows[0].n === 3);

  console.log('\nextrato OFX');
  const d8 = amanha.replace(/-/g, '');
  const ofx = `OFXHEADER:100\n<OFX><BANKMSGSRSV1><STMTTRNRS><STMTRS><BANKACCTFROM><BANKID>341<ACCTID>99887</BANKACCTFROM><BANKTRANLIST>
<STMTTRN><TRNTYPE>CREDIT<DTPOSTED>${d8}<TRNAMT>${liquido.toFixed(2)}<FITID>DEP1<MEMO>REDE CARTOES</STMTTRN>
</BANKTRANLIST></STMTRS></STMTTRNRS></BANKMSGSRSV1></OFX>`;
  r = await posta('/conciliacao', { form: L.form, acao: 'importar', ofx });
  t = await (await pega('/conciliacao')).text();
  confere('a linha do extrato aparece como depósito da maquininha', r.status === 303 && t.includes('Depósito da maquininha') && t.includes('3 vendas no cartão') && t.includes('bate certinho'), t.match(/💳[\s\S]{0,300}/)?.[0]);
  r = await posta('/conciliacao', { form: L.form, acao: 'auto' });
  confere('"conciliar as exatas" concilia o depósito da maquininha', /feito=auto&n=1/.test(r.headers.get('location') ?? '')
    && (await consulta(`SELECT situacao FROM extrato_bancario WHERE casa_id = $1`, [casa])).rows[0].situacao === 'conciliado'
    && (await consulta(`SELECT count(*)::int n FROM repasse_cartao WHERE casa_id = $1 AND extrato_id IS NOT NULL AND diferenca = 0`, [casa])).rows[0].n === 1, r.headers.get('location'));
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
