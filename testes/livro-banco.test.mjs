/**
 * Livro de pagamentos (movimento_baixa, migração 058) — AUDITORIA-2026-10-07,
 * crítico 1: conta de 1000 paga 400 em setembro e 600 em outubro.
 *
 * Antes: valor_baixado acumulava e baixado_em era trocado a cada pagamento, e
 * o extrato de outubro mostrava 1000 (setembro, 0) e a comissão de outubro
 * saía 10% de 1000 = 100 (140 com os 40 de setembro já pagos).
 */
const { consulta, fecha } = await import('../src/banco.js');
const { registraVenda, registraRecebimento, recebeTitulo, pagaTitulo, registraGasto } = await import('../src/registro.js');
const { desfazOperacao, gravaOperacao, novaOperacao } = await import('../src/operacoes.js');
const { extratoDoMes, mesDe, fluxoDeCaixa } = await import('../src/financeiro.js');
const { comissoesDoMes } = await import('../src/comissoes.js');
const { caixaDoPeriodo } = await import('../src/contabil/apuracao.js');
const { interpreta } = await import('../src/parser.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const HOJE = '2026-10-12';
const casas = [];
const novaCasa = async (nome) => {
  const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ($1,$1,'produto',false,false,'crm','2099-12-31') RETURNING id`, [nome])).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
  casas.push(c);
  return c;
};
const livro = async (movId) => (await consulta(
  'SELECT valor::float AS valor, data::text AS data, operacao_id FROM movimento_baixa WHERE movimento_id = $1 ORDER BY data', [movId])).rows;

try {
  console.log('\nparcial em dois meses, pelo WhatsApp');
  const casa = await novaCasa('Livro Zap');
  const vend = (await consulta(`INSERT INTO funcionario (casa_id, nome, cargo, comissao_pct) VALUES ($1, 'Vera', 'vendedor', 10) RETURNING id`, [casa])).rows[0].id;
  await registraVenda(casa, { ...interpreta('vendi 1000 pro Caio'), vencimentoEm: '2026-09-30' }, '2026-09-01');
  await consulta('UPDATE venda SET vendedor_id = $2 WHERE casa_id = $1', [casa, vend]);
  const conta = (await consulta(`SELECT id FROM movimento WHERE casa_id = $1 AND tipo = 'entrada'`, [casa])).rows[0].id;

  const ops = [];
  for (const [valor, dia] of [[400, '2026-09-15'], [600, '2026-10-10']]) {
    const id = novaOperacao();
    const r = await registraRecebimento(casa, { ...interpreta(`recebi ${valor} do Caio`), operacaoId: id }, dia);
    await gravaOperacao({ id, casaId: casa, acao: 'recebimento', interpretacao: { valor }, efeitos: { antes: r.antes } });
    ops.push(id);
    await new Promise((ok) => setTimeout(ok, 20));
  }
  const l = await livro(conta);
  confere('o livro tem dois pagamentos, cada um na sua data', l.length === 2 && l[0].valor === 400 && l[0].data === '2026-09-15' && l[1].valor === 600 && l[1].data === '2026-10-10', JSON.stringify(l));
  confere('cada pagamento leva a operação do Histórico', l[0].operacao_id === ops[0] && l[1].operacao_id === ops[1]);
  const m = (await consulta('SELECT valor_baixado::float AS vb, baixado_em::text AS em, situacao FROM movimento WHERE id = $1', [conta])).rows[0];
  confere('valor_baixado e baixado_em seguem sincronizados (total e último pagamento)', m.vb === 1000 && m.em === '2026-10-10' && m.situacao === 'baixado', JSON.stringify(m));

  const set = await extratoDoMes(casa, mesDe('2026-09', HOJE), HOJE);
  const out = await extratoDoMes(casa, mesDe('2026-10', HOJE), HOJE);
  confere('extrato de setembro: entrou 400', set.total.entrou === 400 && set.linhas.length === 1 && set.linhas[0].quando === '2026-09-15', JSON.stringify(set.total));
  confere('extrato de outubro: entrou 600 (antes: 1000)', out.total.entrou === 600, JSON.stringify(out.total));
  confere('o saldo de abertura de outubro já tem os 400 de setembro', out.abertura === 400, String(out.abertura));
  const fluxo = await fluxoDeCaixa(casa, mesDe('2026-10', HOJE), HOJE);
  const real = Object.fromEntries(fluxo.realizado.map((x) => [x.mes, x.entrou]));
  confere('fluxo realizado: 400 em setembro e 600 em outubro', real['2026-09'] === 400 && real['2026-10'] === 600, JSON.stringify(fluxo.realizado));
  const cx = await caixaDoPeriodo(casa, '2026-09-01', '2026-09-30');
  confere('livro caixa do contador (setembro): 400', cx.entrou === 400, JSON.stringify(cx));

  const cs = await comissoesDoMes(casa, '2026-09');
  const co = await comissoesDoMes(casa, '2026-10');
  const vs = cs.linhas.find((x) => x.id === vend), vo = co.linhas.find((x) => x.id === vend);
  confere('comissão de setembro: 10% de 400 = 40', vs?.comissao === 40, JSON.stringify(vs));
  confere('comissão de outubro: 10% de 600 = 60 (antes 100, total 140)', vo?.comissao === 60, JSON.stringify(vo));
  confere('comissão somada dos dois meses: 100', cent(vs.comissao + vo.comissao) === 100);

  console.log('\ndesfazer o 2º pagamento');
  const d = await desfazOperacao(casa, ops[1]);
  confere('desfez', d.ok, JSON.stringify(d));
  const l2 = await livro(conta);
  confere('sai do livro só o pagamento de outubro', l2.length === 1 && l2[0].valor === 400 && l2[0].data === '2026-09-15', JSON.stringify(l2));
  const m2 = (await consulta('SELECT valor_baixado::float AS vb, baixado_em::text AS em, situacao FROM movimento WHERE id = $1', [conta])).rows[0];
  confere('a conta volta a 400 pagos em 15/09, em aberto', m2.vb === 400 && m2.em === '2026-09-15' && m2.situacao === 'pendente', JSON.stringify(m2));
  const out2 = await extratoDoMes(casa, mesDe('2026-10', HOJE), HOJE);
  const set2 = await extratoDoMes(casa, mesDe('2026-09', HOJE), HOJE);
  confere('outubro fica zerado e setembro continua com 400', out2.total.entrou === 0 && set2.total.entrou === 400, `${out2.total.entrou} ${set2.total.entrou}`);
  confere('comissão de outubro volta a zero', (await comissoesDoMes(casa, '2026-10')).linhas.find((x) => x.id === vend)?.comissao === 0);

  console.log('\nsite: receber e pagar título em partes');
  const site = await novaCasa('Livro Site');
  await registraVenda(site, { ...interpreta('vendi 300 pro Rui'), vencimentoEm: '2026-10-30' }, '2026-08-20');
  const t = (await consulta(`SELECT id FROM movimento WHERE casa_id = $1 AND tipo = 'entrada'`, [site])).rows[0].id;
  await recebeTitulo(site, t, 100, '2026-08-25', null, { meio: 'pix' });
  await recebeTitulo(site, t, 200, '2026-09-05');
  const lt = await livro(t);
  confere('recebeTitulo: um registro por pagamento, com o meio', lt.length === 2 && lt[0].valor === 100 && lt[1].valor === 200
    && (await consulta(`SELECT meio FROM movimento_baixa WHERE movimento_id = $1 AND data = '2026-08-25'`, [t])).rows[0].meio === 'pix', JSON.stringify(lt));
  await registraGasto(site, { ...interpreta('gastei 500 de aluguel'), aPagar: true, vencimentoEm: '2026-10-05' }, '2026-08-01').catch(() => null);
  const g = (await consulta(`SELECT id FROM movimento WHERE casa_id = $1 AND tipo = 'saida' AND situacao = 'pendente'`, [site])).rows[0]?.id;
  if (g) {
    await pagaTitulo(site, g, 200, '2026-08-10');
    await pagaTitulo(site, g, 300, '2026-09-10');
    const ago = await extratoDoMes(site, mesDe('2026-08', HOJE), HOJE);
    confere('pagaTitulo: agosto saiu 200 e entrou 100', ago.total.saiu === 200 && ago.total.entrou === 100, JSON.stringify(ago.total));
  } else confere('conta a pagar criada', false);

  console.log('\nrede de segurança: caminho que só mexe em valor_baixado');
  const pdv = await novaCasa('Livro Gatilho');
  const mv = (await consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria)
     VALUES ($1, 'entrada', 250, '2026-09-01', '2026-09-30', 'pendente', 'negocio', 'venda') RETURNING id`, [pdv])).rows[0].id;
  await consulta(`UPDATE movimento SET valor_baixado = 100, baixado_em = '2026-09-10' WHERE id = $1`, [mv]);
  await consulta(`UPDATE movimento SET valor_baixado = 250, baixado_em = '2026-10-02', situacao = 'baixado' WHERE id = $1`, [mv]);
  let lg = await livro(mv);
  confere('o gatilho grava a diferença na data da baixa', lg.length === 2 && lg[0].valor === 100 && lg[0].data === '2026-09-10' && lg[1].valor === 150 && lg[1].data === '2026-10-02', JSON.stringify(lg));
  await consulta(`UPDATE movimento SET valor_baixado = 80 WHERE id = $1`, [mv]);
  lg = await livro(mv);
  confere('baixa reduzida tira do pagamento mais recente primeiro', lg.length === 1 && lg[0].valor === 80 && lg[0].data === '2026-09-10', JSON.stringify(lg));
  const vista = (await consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em)
     VALUES ($1, 'saida', 70, '2026-10-01', '2026-10-01', 'baixado', 'negocio', 'outros_neg', 70, '2026-10-01') RETURNING id`, [pdv])).rows[0].id;
  confere('lançamento à vista nasce com o pagamento no livro', (await livro(vista)).length === 1);
} catch (e) {
  falhou++;
  console.log('  FALHOU a suíte quebrou', e.stack ?? e.message);
} finally {
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
function cent(v) { return Math.round(v * 100) / 100; }
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
