/**
 * Auditoria: os números do sistema contra os números recalculados do zero.
 *
 *   node --env-file=.env.local scripts/auditoria.mjs [--telefone 5500000000001]
 *
 * A tese: toda suíte de testes verifica que a função devolve o que a função
 * devolveu da última vez. Isso não pega erro de CONTABILIDADE — pega regressão.
 * Aqui é o contrário: o SQL recalcula cada número por um caminho diferente do
 * que o sistema usa, e os dois têm que fechar. Se fecharem por caminhos
 * diferentes, o número está certo. Se divergirem, um dos dois mente.
 *
 * Três famílias de conferência, na ordem em que um auditor faria:
 *
 *   A. INVARIANTE — leis que valem sempre, independentes de dado.
 *      "entradas − saídas = resultado" tem que valer com qualquer base.
 *
 *   B. AMARRAÇÃO ENTRE TELAS — o mesmo número em lugares diferentes.
 *      É o modo de falhar clássico de ERP: o painel diz R$ 8.000 a receber,
 *      o relatório diz R$ 7.400, e o dono perde a confiança nos dois.
 *
 *   C. VOLUME — tamanho de página e tempo de resposta com base cheia.
 *      Consulta sem LIMIT e tela sem paginação só aparecem aqui.
 */
import { consulta, fecha } from '../src/banco.js';
import { painel, paraCobrar, contas as contasDoPainel, analitico } from '../src/consultas.js';
import { saldoAtual } from '../src/perguntas-dados.js';
import { relatorio } from '../src/relatorios.js';
import { mesDe, contasDoMes, extratoDoMes, livroCaixa, fluxoDeCaixa, contasEmAbertoDoMes } from '../src/financeiro.js';
import { hoje } from '../src/data.js';

const TELi = process.argv.indexOf('--telefone');
const TEL = TELi > 0 ? process.argv[TELi + 1] : '5500000000001';
const HOJE = hoje();
const MES = mesDe(HOJE.slice(0, 7), HOJE);

let ok = 0; const problemas = [];
const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const perto = (a, b, tol = 0.02) => Math.abs(cent(a) - cent(b)) <= tol;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

function confere(familia, nome, condicao, detalhe = '') {
  if (condicao) { ok++; return; }
  problemas.push({ familia, nome, detalhe });
  console.log(`  ✗ [${familia}] ${nome}\n      ${detalhe}`);
}
const bate = (familia, nome, a, b, tol) =>
  confere(familia, nome, perto(a, b, tol), `sistema=${reais(a)}  recalculado=${reais(b)}  diferença=${reais(cent(a) - cent(b))}`);

const casa = (await consulta('SELECT casa_id FROM pessoa WHERE telefone = $1', [TEL])).rows[0]?.casa_id;
if (!casa) { console.log(`sem casa para ${TEL}`); await fecha(); process.exit(1); }

const um = async (sql, p = []) => Number((await consulta(sql, p)).rows[0]?.v ?? 0);
const NEG = `casa_id = '${casa}' AND bolso = 'negocio' AND cancelado_em IS NULL AND tipo <> 'transferencia'`;

console.log(`\naudit oria da casa ${casa}\n`);
const volume = {};
for (const t of ['cliente', 'fornecedor', 'produto', 'venda', 'movimento']) {
  volume[t] = await um(`SELECT count(*) v FROM ${t} WHERE casa_id = $1`, [casa]);
}
console.log(`volume: ${Object.entries(volume).map(([k, v]) => `${k} ${v}`).join(' · ')}\n`);

// ==================================================== A. invariantes contábeis
console.log('A. invariantes contábeis');

const p = await painel(casa, HOJE);
const c = await contasDoPainel(casa, HOJE);

// 1. o saldo de caixa é abertura + tudo que baixou
const baixado = await um(
  `SELECT COALESCE(SUM(CASE WHEN tipo='entrada' THEN valor_baixado ELSE -valor_baixado END),0) v
     FROM movimento WHERE ${NEG} AND baixado_em IS NOT NULL`);
const ajuste = await um(`SELECT COALESCE(caixa_ajuste,0) v FROM casa WHERE id = $1`, [casa]);
const fx = await fluxoDeCaixa(casa, MES, HOJE, '30');
bate('A', 'saldo de caixa = movimentado + ajuste informado', fx.saldo, baixado + ajuste);

// 2. a receber em aberto = valor − baixado das pendentes de entrada
const aReceberSql = await um(
  `SELECT COALESCE(SUM(valor - valor_baixado),0) v FROM movimento
    WHERE ${NEG} AND tipo='entrada' AND situacao='pendente' AND valor > valor_baixado`);
bate('A', 'total a receber = soma dos saldos em aberto', c.totalAReceber, aReceberSql);

const aPagarSql = await um(
  `SELECT COALESCE(SUM(valor - valor_baixado),0) v FROM movimento
    WHERE ${NEG} AND tipo='saida' AND situacao='pendente' AND valor > valor_baixado`);
bate('A', 'total a pagar = soma dos saldos em aberto', c.totalAPagar, aPagarSql);

// 3. nenhuma conta pode ter baixado mais que o valor (dinheiro do nada)
const excedido = await um(
  `SELECT count(*) v FROM movimento WHERE casa_id=$1 AND valor_baixado > valor + 0.005`, [casa]);
confere('A', 'nenhuma conta recebeu mais que o próprio valor', excedido === 0, `${excedido} contas com valor_baixado > valor`);

// 4. baixado sem data, ou data sem baixado: o extrato perde dinheiro nos dois casos
const semData = await um(
  `SELECT count(*) v FROM movimento WHERE ${NEG} AND valor_baixado > 0 AND baixado_em IS NULL`);
confere('A', 'todo valor baixado tem data de baixa', semData === 0, `${semData} contas com dinheiro entrado e sem data`);
const dataSemValor = await um(
  `SELECT count(*) v FROM movimento WHERE ${NEG} AND valor_baixado = 0 AND baixado_em IS NOT NULL`);
confere('A', 'data de baixa só existe com valor baixado', dataSemValor === 0, `${dataSemValor} contas com data e sem valor`);

// 5. parcelas: a soma das partes é o total da venda
const parcelaErrada = await um(
  `SELECT count(*) v FROM (
     SELECT m.venda_id, v.total, SUM(m.valor) soma FROM movimento m JOIN venda v ON v.id = m.venda_id
      WHERE m.casa_id=$1 AND m.tipo='entrada' AND m.cancelado_em IS NULL
      GROUP BY m.venda_id, v.total HAVING ABS(SUM(m.valor) - v.total) > 0.02) x`, [casa]);
confere('A', 'soma das parcelas fecha com o total da venda', parcelaErrada === 0, `${parcelaErrada} vendas com parcelas que não fecham`);

// 6. DRE fecha
const dre = await relatorio('dre', casa, HOJE, 'mes');
if (dre?.mes) {
  bate('A', 'DRE: faturamento − custos − despesas = resultado',
    dre.mes.resultado, dre.mes.faturamento - dre.mes.custos - dre.mes.despesas);
}

// 7. extrato: abertura + entradas − saídas = fechamento
const ex = await extratoDoMes(casa, MES, HOJE);
bate('A', 'extrato: abertura + entrou − saiu = fechamento',
  ex.total.fechamento, ex.abertura + ex.total.entrou - ex.total.saiu);

// 8. livro caixa é o extrato somado por dia
const lc = await livroCaixa(casa, MES, HOJE);
bate('A', 'livro caixa soma o mesmo que o extrato (entradas)',
  lc.dias.reduce((s, d) => s + d.entradas, 0), ex.total.entrou);
bate('A', 'livro caixa soma o mesmo que o extrato (saídas)',
  lc.dias.reduce((s, d) => s + d.saidas, 0), ex.total.saiu);
bate('A', 'livro caixa fecha no mesmo saldo que o extrato', lc.total.fechamento, ex.total.fechamento);

// 8b. O MESMO saldo em todas as telas. Cada uma soma com a própria consulta;
// se uma delas filtrar diferente (ex.: esquecer a data de baixa), o dono vê
// um número no painel e outro no extrato. O extrato do mês corrente fecha
// com tudo baixado até o fim do mês; baixas com data depois disso (não
// deveria haver) entram à parte para a conta fechar.
const depoisDoMesCorrente = await um(
  `SELECT COALESCE(SUM(CASE WHEN tipo='entrada' THEN valor_baixado ELSE -valor_baixado END),0) v
     FROM movimento WHERE ${NEG} AND baixado_em > $1::date`, [MES.ate]);
const saldoDoExtrato = ex.total.fechamento + depoisDoMesCorrente;
const an = await analitico(casa, HOJE);
const zap = await saldoAtual(casa);
if (fx.saldoConhecido !== false) {
  bate('A', 'saldo: extrato (fim do mês) = fluxo de caixa', saldoDoExtrato, fx.saldo);
  bate('A', 'saldo: extrato = painel', saldoDoExtrato, an.saldo);
  bate('A', 'saldo: extrato = "quanto tenho em caixa" no WhatsApp', saldoDoExtrato, zap.valor ?? 0);
}

// 9. estoque: o saldo do produto é o saldo_depois do ÚLTIMO movimento.
// Não é SUM(quantidade): numa CONTAGEM a quantidade é o saldo absoluto
// contado, não uma diferença — somar daria alarme falso na primeira contagem.
const estoqueErrado = await um(
  `SELECT count(*) v FROM produto p
     JOIN LATERAL (SELECT saldo_depois FROM estoque_movimento em
                    WHERE em.produto_id = p.id ORDER BY em.criado_em DESC, em.id DESC LIMIT 1) u ON true
    WHERE p.casa_id=$1 AND ABS(p.estoque - u.saldo_depois) > 0.001`, [casa]);
confere('A', 'estoque do produto = saldo do último movimento', estoqueErrado === 0,
  `${estoqueErrado} produtos com saldo diferente do histórico`);

// ================================================= B. amarração entre as telas
console.log('B. amarração entre as telas');

// o mesmo "a receber" em três lugares
const fin = await contasDoMes(casa, MES, HOJE);
const relReceber = await relatorio('receber', casa, HOJE, 'mes');
bate('B', 'a receber: painel = relatório', c.totalAReceber, relReceber.total.aberto);

// o mesmo "vencido" em quatro lugares
const relInad = await relatorio('inadimplentes', casa, HOJE, 'mes');
const cob = await paraCobrar(casa, HOJE);
const relCli = await relatorio('clientes', casa, HOJE, 'mes');
bate('B', 'vencido: inadimplentes = carteira de cobrança', relInad.total.vencido, cob.totalVencido);
bate('B', 'vencido: inadimplentes = relatório de clientes', relInad.total.vencido, relCli.total.vencido);
bate('B', 'vencido: inadimplentes = painel (contas)', relInad.total.vencido, c.vencidoReceber);

// aging: a soma das faixas é o total
bate('B', 'inadimplentes: soma das idades = total vencido',
  Object.values(relInad.idades).reduce((s, v) => s + v, 0), relInad.total.vencido);

// faturamento do mês em três lugares
const relVendas = await relatorio('vendas', casa, HOJE, 'mes');
if (dre?.mes) bate('B', 'faturamento do mês: DRE = relatório de vendas', dre.mes.faturamento, relVendas.total.faturamento);

// contas do mês: entradas − saídas = resultado
bate('B', 'financeiro: entradas − saídas = resultado do mês',
  fin.total.resultado, fin.total.entradas - fin.total.saidas);

// A pagar: as duas telas têm janelas DIFERENTES de propósito — o relatório é
// "tudo que ainda vai sair" e o financeiro é "o que vence neste mês". Então a
// lei não é igualdade: é que o mês seja um subconjunto exato do tudo, e que a
// diferença seja precisamente o que vence depois. Se não for, uma das duas
// está perdendo conta.
const relPagar = await relatorio('pagar', casa, HOJE, 'mes');
const finPagar = await contasEmAbertoDoMes(casa, MES, HOJE, 'saida');
const doMesMaisAtrasado = finPagar.total.doMes + finPagar.total.atrasado;
const depoisDoMes = await um(
  `SELECT COALESCE(SUM(valor - valor_baixado),0) v FROM movimento
    WHERE ${NEG} AND tipo='saida' AND situacao='pendente' AND valor > valor_baixado
      AND data_caixa > $1::date`, [MES.ate]);
confere('B', 'a pagar: o mês é subconjunto do total', cent(doMesMaisAtrasado) <= cent(relPagar.total.aberto) + 0.02,
  `mês=${reais(doMesMaisAtrasado)} total=${reais(relPagar.total.aberto)}`);
bate('B', 'a pagar: mês + o que vence depois = total do relatório',
  relPagar.total.aberto, doMesMaisAtrasado + depoisDoMes);

// curva ABC: as fatias somam 100%
const abc = await relatorio('abc', casa, HOJE, 'mes');
if (abc?.linhas?.length) {
  bate('B', 'curva ABC: soma dos clientes = faturamento do período',
    abc.linhas.reduce((s, l) => s + l.total, 0), abc.total.faturamento, 0.5);
}

// clientes: a soma das fatias fecha em 100 (com folga de arredondamento)
if (relCli?.linhas?.length) {
  const fatias = relCli.linhas.reduce((s, l) => s + l.fatia, 0);
  confere('B', 'clientes: soma das fatias ≈ 100%', Math.abs(fatias - 100) < 1.5, `soma = ${fatias.toFixed(1)}%`);
}

// margem por produto: receita − custo = lucro
const margem = await relatorio('margem', casa, HOJE, 'mes');
if (margem?.linhas?.length) {
  const erradas = margem.linhas.filter((l) => !perto(l.lucro, l.receita - l.custo));
  confere('B', 'margem: receita − custo = lucro em todo produto', erradas.length === 0,
    `${erradas.length} produtos com lucro que não fecha`);
}

// cobrança: o total de cada cliente é a soma dos itens dele
const somaErrada = [...cob.vencidas, ...cob.aVencer].filter((x) => !perto(x.total, x.itens.reduce((s, i) => s + i.valor, 0)));
confere('B', 'cobrança: total do cliente = soma das contas dele', somaErrada.length === 0,
  `${somaErrada.length} clientes com total que não fecha`);
confere('B', 'cobrança: contas = quantidade de itens',
  [...cob.vencidas, ...cob.aVencer].every((x) => x.contas === x.itens.length), 'contagem diferente da lista');

// ============================================================= C. volume
console.log('C. volume e limites');

const cronometra = async (nome, f) => {
  const t = Date.now();
  const r = await f();
  return { nome, ms: Date.now() - t, r };
};
const tempos = [];
tempos.push(await cronometra('painel', () => painel(casa, HOJE)));
tempos.push(await cronometra('financeiro/contas', () => contasDoMes(casa, MES, HOJE)));
tempos.push(await cronometra('financeiro/extrato', () => extratoDoMes(casa, MES, HOJE)));
tempos.push(await cronometra('fluxo 90 dias', () => fluxoDeCaixa(casa, MES, HOJE, '90')));
tempos.push(await cronometra('relatório clientes', () => relatorio('clientes', casa, HOJE, 'ano')));
tempos.push(await cronometra('relatório vendas (ano)', () => relatorio('vendas', casa, HOJE, 'ano')));
tempos.push(await cronometra('inadimplentes', () => relatorio('inadimplentes', casa, HOJE, 'mes')));
tempos.push(await cronometra('carteira de cobrança', () => paraCobrar(casa, HOJE)));

for (const t of tempos) {
  const linhas = t.r?.linhas?.length ?? t.r?.clientes?.length ?? null;
  console.log(`  ${t.nome.padEnd(26)} ${String(t.ms).padStart(6)} ms${linhas !== null ? `   ${linhas} linhas` : ''}`);
  confere('C', `${t.nome} responde em menos de 3s`, t.ms < 3000, `${t.ms} ms`);
}

// quantas linhas uma tela renderiza sem paginação
const maior = await um(
  `SELECT count(*) v FROM movimento WHERE ${NEG} AND baixado_em BETWEEN $1::date AND $2::date`, [MES.de, MES.ate]);
confere('C', 'extrato do mês cabe numa tela (< 300 linhas)', maior < 300,
  `${maior} linhas no extrato do mês — sem paginação, tudo vai para o HTML`);
const vendasAno = relVendas?.linhas?.length ?? 0;
confere('C', 'relatório de vendas do mês cabe numa tela (< 300 linhas)', vendasAno < 300,
  `${vendasAno} vendas listadas de uma vez`);

// ============================================================= resultado
console.log(`\n${'='.repeat(60)}`);
console.log(`${ok} conferências passaram, ${problemas.length} falharam`);
if (problemas.length) {
  const por = {};
  for (const x of problemas) por[x.familia] = (por[x.familia] ?? 0) + 1;
  console.log(`por família: ${JSON.stringify(por)}`);
}
await fecha();
process.exitCode = problemas.length ? 1 : 0;
