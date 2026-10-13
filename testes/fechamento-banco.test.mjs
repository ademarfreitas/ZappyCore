/**
 * Fechamento do mês (migração 059, src/fechamento.js).
 *
 * Fechado o mês passado: lançar, pagar, editar, cancelar, apagar e desfazer
 * com data nele são recusados — pela função, pelo banco (PDV, scripts), no
 * site, no WhatsApp e pelo link do contador; receber em mês aberto uma conta
 * do mês fechado continua valendo. Só o dono reabre, e a reabertura fica na
 * auditoria. Reaberto, volta a lançar.
 */
import { spawn } from 'node:child_process';
import { createHmac, createHash, randomBytes } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { registraVenda, registraGasto, registraRecebimento, recebeTitulo } = await import('../src/registro.js');
const { desfazOperacao, gravaOperacao, novaOperacao, MOTIVO_NAO_DESFEZ } = await import('../src/operacoes.js');
const { fechaMes, reabreMes, checklistDoMes, mesEstaFechado, ehMesFechado } = await import('../src/fechamento.js');
const { interpreta } = await import('../src/parser.js');
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
// datas a partir de hoje: o servidor usa o relógio de verdade
const HOJE = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const mesAntes = (chave, n = 1) => { const [a, m] = chave.split('-').map(Number); const d = new Date(Date.UTC(a, m - 1 - n, 1)); return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`; };
const ATUAL = HOJE.slice(0, 7), PASSADO = mesAntes(ATUAL), RETRASADO = mesAntes(ATUAL, 2);
const dia = (chave, d) => `${chave}-${String(d).padStart(2, '0')}`;
const TEL = '5534900005901';
const casas = [];
let filho = null;

// espera a recusa do banco (ZPF01) e devolve a mensagem
const recusa = async (fn) => { try { await fn(); return null; } catch (e) { return ehMesFechado(e) ? e.message : `outro erro: ${e.message}`; } };
const novaCasa = async (nome) => {
  const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ($1,$1,'produto',false,false,'crm','2099-12-31') RETURNING id`, [nome])).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
  casas.push(c);
  return c;
};

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  console.log(`\nfechar ${PASSADO} (hoje ${HOJE})`);
  const casa = await novaCasa('Fecha Funções');
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dona','5534900005902','titular',$2,now()) RETURNING id`, [casa, VERSAO_TERMOS])).rows[0].id;
  const opVenda = novaOperacao();
  await registraVenda(casa, { ...interpreta('vendi 1000 pro Caio'), vencimentoEm: dia(PASSADO, 25), operacaoId: opVenda }, dia(PASSADO, 5));
  await gravaOperacao({ id: opVenda, casaId: casa, pessoaId: dona, acao: 'venda', interpretacao: { valor: 1000 }, efeitos: {} });
  const conta = (await consulta(`SELECT id FROM movimento WHERE casa_id = $1 AND tipo = 'entrada'`, [casa])).rows[0].id;
  const opGasto = novaOperacao();
  await registraGasto(casa, { ...interpreta('gastei 200 de material'), operacaoId: opGasto }, dia(PASSADO, 10));
  await gravaOperacao({ id: opGasto, casaId: casa, pessoaId: dona, acao: 'gasto', interpretacao: { valor: 200 }, efeitos: {} });
  const gasto = (await consulta(`SELECT id FROM movimento WHERE casa_id = $1 AND tipo = 'saida'`, [casa])).rows[0].id;
  await consulta(`INSERT INTO extrato_bancario (casa_id, conta, fitid, data, valor) VALUES ($1, 'banco', 'f1', $2, 55)`, [casa, dia(PASSADO, 12)]);
  await consulta(`INSERT INTO caixa_sessao (casa_id, numero, operador, aberto_em) VALUES ($1, 1, 'Ana', $2::date + time '09:00')`, [casa, dia(PASSADO, 28)]);

  const ck = await checklistDoMes(casa, PASSADO);
  const item = (k) => ck.itens.find((i) => i.chave === k);
  confere('checklist: 1 conta a receber vencida sem baixa, R$ 1.000', item('receber').n === 1 && item('receber').valor === 1000, JSON.stringify(ck));
  confere('checklist: 1 linha do extrato sem conciliar e 1 caixa do PDV aberto', item('extrato').n === 1 && item('caixas').n === 1 && item('pagar').n === 0);
  confere('checklist: 3 pontos pendentes (avisa, não impede)', ck.pendentes === 3);

  confere('o mês corrente não fecha', (await fechaMes(casa, ATUAL, HOJE, { pessoaId: dona })).erro?.includes('já terminou'));
  confere('fecha o mês passado', (await fechaMes(casa, PASSADO, HOJE, { pessoaId: dona })).ok && await mesEstaFechado(casa, PASSADO));
  confere('fechar de novo avisa que já estava', /já estava fechado/.test((await fechaMes(casa, PASSADO, HOJE, { pessoaId: dona })).erro ?? ''));

  console.log('\nrecusado no mês fechado');
  const antes = (await consulta('SELECT count(*)::int n FROM movimento WHERE casa_id = $1', [casa])).rows[0].n;
  let m = await recusa(() => registraGasto(casa, interpreta('gastei 50 de luz'), dia(PASSADO, 20)));
  const [a, mm] = PASSADO.split('-');
  confere('lançamento com data no mês: recusado, com o mês na frase', m && m.includes(`${mm}/${a}`) && /está fechado/.test(m) && /reabre/.test(m), m);
  confere('… e nada foi gravado', (await consulta('SELECT count(*)::int n FROM movimento WHERE casa_id = $1', [casa])).rows[0].n === antes);
  m = await recusa(() => recebeTitulo(casa, conta, 100, dia(PASSADO, 26)));
  confere('baixa (pagamento) com data no mês: recusada', m && /está fechado/.test(m), m);
  confere('… a conta segue sem pagamento', Number((await consulta('SELECT valor_baixado FROM movimento WHERE id = $1', [conta])).rows[0].valor_baixado) === 0);
  m = await recusa(() => consulta(`UPDATE movimento SET valor_baixado = 100, baixado_em = $2 WHERE id = $1`, [conta, dia(PASSADO, 27)]));
  confere('baixa por fora (PDV, script) com data no mês: o banco recusa', m && /está fechado/.test(m), m);
  m = await recusa(() => consulta('UPDATE movimento SET valor = 999 WHERE id = $1', [gasto]));
  confere('editar o valor: recusado', m && /está fechado/.test(m), m);
  m = await recusa(() => consulta(`UPDATE movimento SET data_fato = $2, data_caixa = $2 WHERE id = $1`, [gasto, dia(ATUAL, 1)]));
  confere('mudar a data para fora do mês fechado: recusado (olha a data de antes)', m && /está fechado/.test(m), m);
  m = await recusa(() => consulta('UPDATE movimento SET cancelado_em = now() WHERE id = $1', [gasto]));
  confere('cancelar: recusado', m && /está fechado/.test(m), m);
  m = await recusa(() => consulta('DELETE FROM movimento WHERE id = $1', [gasto]));
  confere('apagar: recusado', m && /está fechado/.test(m), m);
  const d = await desfazOperacao(casa, opGasto);
  confere('desfazer: recusado, com motivo próprio', !d.ok && d.motivo === 'mes_fechado' && /fechado/.test(MOTIVO_NAO_DESFEZ.mes_fechado), JSON.stringify(d));
  confere('… e o gasto continua lá', (await consulta('SELECT 1 FROM movimento WHERE id = $1 AND cancelado_em IS NULL', [gasto])).rowCount === 1);

  console.log('\no mês aberto continua livre');
  const opRec = novaOperacao();
  const r = await registraRecebimento(casa, { ...interpreta('recebi 300 do Caio'), operacaoId: opRec }, dia(ATUAL, 1));
  await gravaOperacao({ id: opRec, casaId: casa, pessoaId: dona, acao: 'recebimento', interpretacao: { valor: 300 }, efeitos: { antes: r.antes } });
  confere('receber hoje uma conta que venceu no mês fechado: vale (o pagamento é de hoje)',
    Number((await consulta('SELECT valor_baixado FROM movimento WHERE id = $1', [conta])).rows[0].valor_baixado) === 300);
  confere('desfazer esse recebimento (mês aberto): vale', (await desfazOperacao(casa, opRec)).ok);
  confere('lançar no mês corrente: vale', !(await recusa(() => registraGasto(casa, interpreta('gastei 30 de café'), dia(ATUAL, 1)))));

  console.log('\nreabrir');
  confere('quem não é o dono não reabre', /Só o dono/.test((await reabreMes(casa, PASSADO, { pessoaId: dona, titular: false })).erro ?? ''));
  confere('o dono reabre', (await reabreMes(casa, PASSADO, { pessoaId: dona, titular: true })).ok && !(await mesEstaFechado(casa, PASSADO)));
  const aud = (await consulta(`SELECT acao, pessoa_id, antes, depois FROM auditoria WHERE casa_id = $1 AND entidade = 'periodo' AND entidade_id = $2 ORDER BY id`, [casa, PASSADO])).rows;
  confere('auditoria: fechar e reabrir, com quem e o antes/depois', aud.length === 2 && aud[0].acao === 'fechar' && aud[1].acao === 'reabrir' && aud[1].pessoa_id === dona
    && aud[1].antes?.fechado === true && aud[1].depois?.fechado === false, JSON.stringify(aud));
  confere('reaberto: lançar com data no mês volta a valer', !(await recusa(() => registraGasto(casa, interpreta('gastei 50 de luz'), dia(PASSADO, 20)))));
  confere('reaberto: desfazer volta a valer', (await desfazOperacao(casa, opGasto)).ok);

  console.log('\napagar a empresa com mês fechado');
  const tchau = await novaCasa('Fecha Tchau');
  await registraGasto(tchau, interpreta('gastei 10 de café'), dia(PASSADO, 3));
  await fechaMes(tchau, PASSADO, HOJE);
  const apagou = await consulta('DELETE FROM casa WHERE id = $1', [tchau]).then(() => true, (e) => e.message);
  confere('a trava protege o mês, não impede excluir a conta', apagou === true && (await consulta('SELECT 1 FROM movimento WHERE casa_id = $1', [tchau])).rowCount === 0, apagou);

  // ------------------------------------------------------------ de ponta a ponta
  console.log('\nsite, WhatsApp e link do contador');
  const loja = await novaCasa('Fecha Loja');
  const dono = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Rita',$2,'titular',$3,now()) RETURNING id`, [loja, TEL, VERSAO_TERMOS])).rows[0].id;
  const opZap = novaOperacao();
  await registraGasto(loja, { ...interpreta('gastei 120 de material'), operacaoId: opZap }, dia(PASSADO, 10));
  await gravaOperacao({ id: opZap, casaId: loja, pessoaId: dono, origem: 'texto', acao: 'gasto', interpretacao: { valor: 120 }, efeitos: {} });

  const PORTA = 8209, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: new URL('..', import.meta.url),
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1, TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-fecha' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const s = (await abreSessao(loja, dono, 'teste')).sessao;
  const cookie = `sessao=${s}`;
  const form = createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32);
  const posta = (caminho, campos) => fetch(`${BASE}${caminho}`, { method: 'POST', redirect: 'manual',
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', origin: BASE }, body: new URLSearchParams({ form, ...campos }).toString() });

  let pg = await (await fetch(`${BASE}/contador?mes=${PASSADO}`, { headers: { cookie } })).text();
  confere('site: a tela do contador tem o checklist e o botão de fechar', pg.includes('id="fechamento"') && pg.includes('Contas a receber vencidas sem baixa') && pg.includes('action="/contador/fechar"'),
    pg.slice(pg.indexOf('id="fechamento"'), pg.indexOf('id="fechamento"') + 400));
  let resp = await posta('/contador/fechar', { mes: PASSADO });
  confere('site: fechar → volta para a tela', resp.status === 303 && /feito=fechado/.test(resp.headers.get('location') ?? ''), resp.status);
  pg = await (await fetch(`${BASE}/contador?mes=${PASSADO}`, { headers: { cookie } })).text();
  confere('site: mês aparece fechado, com o botão de reabrir (dono)', pg.includes('🔒 fechado') && pg.includes('action="/contador/reabrir"'));

  resp = await posta('/vender', { total: '150', forma: 'vista', data: dia(PASSADO, 20) });
  const txtVenda = await resp.text();
  confere('site: venda com data no mês fechado → 409 com a frase', resp.status === 409 && txtVenda.includes('está fechado') && txtVenda.includes('Nada foi gravado'), `${resp.status} ${txtVenda.slice(0, 300)}`);
  confere('site: … e a venda não entrou', (await consulta(`SELECT 1 FROM movimento WHERE casa_id = $1 AND tipo = 'entrada'`, [loja])).rowCount === 0);
  resp = await posta('/historico/desfazer', { id: opZap });
  const txtDesf = await resp.text();
  confere('site: desfazer no Histórico mostra o motivo', txtDesf.includes('mês que já foi fechado'), txtDesf.slice(0, 200));

  let seq = 0;
  const meta = () => saida.filter((x) => x.startsWith('META>')).map((x) => JSON.parse(x.slice(5)));
  const zap = async (texto) => {
    const n0 = meta().length;
    const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', metadata: { phone_number_id: 'numero-fecha', display_phone_number: '5534999990000' },
      contacts: [{ profile: { name: 'Rita' }, wa_id: TEL }],
      messages: [{ from: TEL, id: `wamid.fecha.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: texto } }] } }] }] });
    await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: ev, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(ev).digest('hex')}` } });
    for (let i = 0; i < 100 && meta().length === n0; i++) await new Promise((ok) => setTimeout(ok, 100));
    return meta().slice(n0).map((x) => x.texto).join('\n');
  };
  await zap('oi');
  resp = await zap('desfazer');
  confere('WhatsApp: "desfazer" pede confirmação do gasto', /Desfazer o último lançamento/.test(resp), resp);
  resp = await zap('sim');
  confere('WhatsApp: confirmado → recusa com o motivo do mês fechado', resp.includes('mês que já foi fechado'), resp);
  resp = await zap('errei, era 900');
  confere('WhatsApp: corrigir o lançamento do mês fechado também é recusado', resp.includes('mês que já foi fechado'), resp);
  confere('WhatsApp: o gasto continua com 120', Number((await consulta(`SELECT valor FROM movimento WHERE casa_id = $1 AND tipo = 'saida' AND cancelado_em IS NULL`, [loja])).rows[0]?.valor) === 120);

  // o contador, pelo link dele, fecha o retrasado (e não reabre)
  const token = randomBytes(32).toString('base64url');
  await consulta(`INSERT INTO acesso_contador (casa_id, token_hash, expira_em) VALUES ($1, $2, now() + interval '30 days')`,
    [loja, createHash('sha256').update(token).digest('hex')]);
  pg = await (await fetch(`${BASE}/c/${token}?mes=${RETRASADO}`)).text();
  confere('link do contador: botão de fechar, sem reabrir', pg.includes(`action="/c/${token}/fechar"`) && !pg.includes('/contador/reabrir'));
  resp = await fetch(`${BASE}/c/${token}/fechar`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://outro.site' }, body: `mes=${RETRASADO}` });
  confere('link do contador: formulário vindo de outro site é recusado', resp.status === 403 && !(await mesEstaFechado(loja, RETRASADO)));
  resp = await fetch(`${BASE}/c/${token}/fechar`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE }, body: `mes=${RETRASADO}` });
  const pf = (await consulta('SELECT por_contador FROM periodo_fechado WHERE casa_id = $1 AND mes = $2::date', [loja, `${RETRASADO}-01`])).rows[0];
  confere('link do contador: fecha o mês (marcado como do contador)', resp.status === 303 && pf?.por_contador === true, `${resp.status} ${JSON.stringify(pf)}`);
  pg = await (await fetch(`${BASE}/c/${token}?mes=${RETRASADO}`)).text();
  confere('link do contador: fechado, e só o dono reabre', pg.includes('🔒 fechado') && pg.includes('Só o dono reabre'));

  resp = await posta('/contador/reabrir', { mes: PASSADO });
  confere('site: o dono reabre', resp.status === 303 && /feito=reaberto/.test(resp.headers.get('location') ?? '') && !(await mesEstaFechado(loja, PASSADO)));
  resp = await posta('/vender', { total: '150', forma: 'vista', data: dia(PASSADO, 20) });
  confere('site: reaberto, a venda com data no mês entra', resp.status !== 409 && (await consulta(`SELECT 1 FROM movimento WHERE casa_id = $1 AND tipo = 'entrada'`, [loja])).rowCount === 1, resp.status);
  confere('nenhum erro não tratado no servidor', !saida.some((l) => l.includes('erro não tratado')), saida.filter((l) => l.startsWith('ERR')).slice(-5).join(' | '));
} catch (e) {
  falhou++;
  console.log('  FALHOU a suíte quebrou', e.stack ?? e.message);
} finally {
  if (filho) filho.kill();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
