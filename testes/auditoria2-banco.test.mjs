/**
 * Auditoria de 07/10/2026 (AUDITORIA-2026-10-07.md): os achados corrigidos que
 * dependem do banco — desfazer venda do balcão pelo Histórico, desfazer fora de
 * ordem, RBT12 com meses parados e a nota de crédito sem as compras à vista.
 */
const { consulta, fecha } = await import('../src/banco.js');
const { abreCaixa } = await import('../src/pdv/caixa.js');
const { vendePdv, cancelaVendaPdv } = await import('../src/pdv/venda.js');
const { desfazOperacao, gravaOperacao, novaOperacao } = await import('../src/operacoes.js');
const { simplesDoMes } = await import('../src/contabil/apuracao.js');
const { creditoDoCliente } = await import('../src/credito.js');
const { registraVenda, registraRecebimento } = await import('../src/registro.js');
const { interpreta } = await import('../src/parser.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const HOJE = '2026-10-06';
const casas = [];
const novaCasa = async (nome) => {
  const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ($1,$1,'produto',false,false,'crm','2099-12-31') RETURNING id`, [nome])).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
  casas.push(c);
  return c;
};

try {
  console.log('\ndesfazer venda do balcão pelo Histórico');
  const loja = await novaCasa('Auditoria2 Loja');
  const cx = await abreCaixa(loja, { operador: 'Ana', fundo: 0 });
  const opId = novaOperacao();
  const v = await vendePdv(loja, { itens: [{ descricao: 'Item', quantidade: 1, preco: 40 }], pagamentos: [{ forma: 'dinheiro', valor: 40, recebido: 40 }] },
    { hoje: HOJE, sessaoId: cx.id, opId });
  const op = (await consulta('SELECT operacao_id FROM venda WHERE id = $1', [v.vendaId])).rows[0].operacao_id;
  confere('a venda do PDV tem operação (Histórico)', !!op);
  const d = await desfazOperacao(loja, op);
  confere('o Histórico não desfaz venda do balcão: manda cancelar no PDV', !d.ok && d.motivo === 'pdv', JSON.stringify(d));
  const c = await cancelaVendaPdv(loja, v.vendaId);
  confere('o cancelamento do PDV continua desfazendo', c.ok && !(await consulta('SELECT 1 FROM venda WHERE id = $1', [v.vendaId])).rowCount, JSON.stringify(c));

  console.log('\ndesfazer fora de ordem não apaga o pagamento seguinte');
  const zap = await novaCasa('Auditoria2 Zap');
  await registraVenda(zap, interpreta('vendi 1000 pro Caio'), HOJE);
  const ops = [];
  for (const valor of [300, 200]) {
    const id = novaOperacao();
    const r = await registraRecebimento(zap, { ...interpreta(`recebi ${valor} do Caio`), operacaoId: id }, HOJE);
    await gravaOperacao({ id, casaId: zap, acao: 'recebimento', interpretacao: { valor }, efeitos: { antes: r.antes } });
    ops.push(id);
    await new Promise((ok) => setTimeout(ok, 20));
  }
  const primeiro = await desfazOperacao(zap, ops[0]);
  confere('desfazer o 1º recebimento com um 2º em cima: recusa (depende)', !primeiro.ok && primeiro.motivo === 'depende', JSON.stringify(primeiro));
  const pago = Number((await consulta(`SELECT sum(valor_baixado) AS s FROM movimento WHERE casa_id = $1 AND tipo = 'entrada'`, [zap])).rows[0].s);
  confere('os 500 recebidos continuam lá', pago === 500, String(pago));
  confere('desfazer o último funciona', (await desfazOperacao(zap, ops[1])).ok);

  console.log('\nSimples: RBT12 com meses parados');
  const antiga = await novaCasa('Auditoria2 Simples');
  const venda = (data, total, numero) => consulta('INSERT INTO venda (casa_id, numero, data, total) VALUES ($1, $4, $2, $3)', [antiga, data, total, numero]);
  await venda('2024-01-10', 10, 1);
  for (let i = 0; i < 6; i++) await venda(`2026-0${4 + (i % 3)}-1${i}`, 50000, 2 + i);
  const s = await simplesDoMes(antiga, '2026-10', {}, { porNatureza: { comercio: 1000 }, total: 1000 });
  confere('empresa antiga com 6 meses de venda: RBT12 = soma dos 12 meses (300 mil), não média × 12', s.rbt12 === 300000 && !s.proporcional, JSON.stringify(s));
  await consulta('DELETE FROM venda WHERE casa_id = $1 AND numero = 1', [antiga]);
  const n = await simplesDoMes(antiga, '2026-10', {}, { porNatureza: { comercio: 1000 }, total: 1000 });
  confere('empresa nova (abril a setembro): proporcional aos 6 meses de atividade', n.rbt12 === 600000 && n.proporcional, JSON.stringify(n));

  console.log('\nnota de crédito: só o que foi a prazo');
  const cred = await novaCasa('Auditoria2 Credito');
  for (let i = 0; i < 10; i++) await registraVenda(cred, { ...interpreta('vendi 50 pro Davi no pix'), aVista: true, meio: 'pix' }, HOJE);
  await registraVenda(cred, { ...interpreta('vendi 300 pro Davi'), vencimentoEm: '2026-08-01' }, '2026-07-01');
  const davi = (await consulta(`SELECT id FROM cliente WHERE casa_id = $1 AND nome = 'Davi'`, [cred])).rows[0].id;
  await consulta(`UPDATE movimento SET situacao = 'baixado', valor_baixado = valor, baixado_em = '2026-09-15' WHERE casa_id = $1 AND valor = 300`, [cred]);
  const k = await creditoDoCliente(cred, davi, HOJE);
  confere('o fiado pago com 45 dias de atraso não some no meio das compras à vista', k.nota !== 'A', JSON.stringify(k));
} catch (e) {
  falhou++;
  console.log('  FALHOU a suíte quebrou', e.stack ?? e.message);
} finally {
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
