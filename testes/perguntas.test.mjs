/**
 * O motor que transforma frase em ação, sem banco: perguntas, simulação,
 * correção, desfazer e o "não pagou" que pergunta o vencimento em vez de supor.
 * As frases são as dos prompts do produto (ARQUITETURA.md).
 */
import { interpreta, completa, perguntaDoQueFalta, dataDita, referenciaDe } from '../src/parser.js';
import { qualPergunta, periodoDa, ehPergunta } from '../src/perguntas.js';
import { qualCenario, aplicaCenario, comparaCenario, textoDoCenario } from '../src/cenario.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = '2026-09-21'; // segunda-feira
const P = (t) => interpreta(t, HOJE);

console.log('\nperguntas dos prompts → tipo');
const casos = [
  ['Quem está inadimplente?', 'inadimplentes'],
  ['Quanto tenho para receber?', 'a_receber'],
  ['Quanto tenho para pagar esta semana?', 'a_pagar'],
  ['Quanto entrou este mês?', 'entrou'],
  ['Quanto saiu este mês?', 'saiu'],
  ['Qual foi meu lucro aproximado?', 'lucro'],
  ['Quais clientes mais atrasam pagamentos?', 'ranking_inadimplentes'],
  ['Como está meu caixa para os próximos 30 dias?', 'caixa_futuro'],
  ['Se eu pagar todas as contas previstas para outubro, quanto sobrará?', 'sobra_se_pagar'],
  ['Quanto gastei com fornecedores este mês?', 'fornecedores'],
  ['Qual foi minha maior despesa?', 'maior_despesa'],
  ['Quanto entrou nos últimos 3 meses?', 'entrou'],
  ['Quais contas vencem esta semana?', 'vencimentos'],
  ['Quanto tenho comprometido para o próximo mês?', 'a_pagar'],
  ['Quem está inadimplente há mais de 30 dias?', 'inadimplentes'],
  ['Quanto tenho para receber dos inadimplentes?', 'vencido_total'],
  ['Quais clientes estão atrasados?', 'inadimplentes'],
  ['Me mostre os clientes inadimplentes entre 1 e 30 de setembro.', 'inadimplentes'],
  ['Qual cliente está devendo há mais tempo?', 'mais_antigo'],
  ['Quanto está vencido por cliente?', 'inadimplentes'],
  ['Quais cobranças vencem nos próximos 7 dias?', 'vencimentos'],
  ['Quem está me devendo?', 'inadimplentes'],
  ['Quanto vendi este mês?', 'vendas'],
  ['Qual meu saldo?', 'saldo'],
  ['Quais são meus maiores clientes?', 'maiores_clientes'],
  ['Qual minha taxa de recebimento?', 'taxa_recebimento'],
];
for (const [f, tipo] of casos) {
  const r = P(f);
  confere(`"${f}" → ${tipo}`, r.intencao === 'pergunta' && r.pergunta?.tipo === tipo, JSON.stringify(r.pergunta ?? r.intencao));
}

console.log('\nfiltros e períodos');
confere('"há mais de 30 dias" vira filtro', P('Quem está inadimplente há mais de 30 dias?').pergunta.minDias === 30);
{
  const p = P('Me mostre os clientes inadimplentes entre 1 e 30 de setembro.').pergunta.periodo;
  confere('"entre 1 e 30 de setembro"', p?.de === '2026-09-01' && p?.ate === '2026-09-30', JSON.stringify(p));
}
confere('"esta semana" para pagar: de hoje ao domingo', JSON.stringify(P('Quanto tenho para pagar esta semana?').pergunta.periodo) === JSON.stringify({ de: '2026-09-21', ate: '2026-09-27', rotulo: 'esta semana' }));
confere('"este mês" para o que entrou: do dia 1 a hoje', P('Quanto entrou este mês?').pergunta.periodo.de === '2026-09-01' && P('Quanto entrou este mês?').pergunta.periodo.ate === HOJE);
confere('"últimos 3 meses": de julho a hoje', P('Quanto entrou nos últimos 3 meses?').pergunta.periodo.de === '2026-07-01');
confere('"outubro" em setembro, para pagar, é o próximo', P('Se eu pagar todas as contas previstas para outubro, quanto sobrará?').pergunta.periodo.ate === '2026-10-31');
confere('"novembro" em setembro, para o que entrou, é o do ano passado', periodoDa('quanto entrou em novembro', HOJE).de === '2025-11-01');
confere('"próximos 30 dias" no caixa', P('Como está meu caixa para os próximos 30 dias?').pergunta.dias === 30);
confere('caixa sem prazo: 30 dias', P('Como está meu caixa?').pergunta.dias === 30);
confere('"comprometido para o próximo mês" = outubro inteiro', P('Quanto tenho comprometido para o próximo mês?').pergunta.periodo.de === '2026-10-01');
confere('"mês passado"', periodoDa('lucro do mes passado', HOJE).de === '2026-08-01' && periodoDa('lucro do mes passado', HOJE).ate === '2026-08-31');
confere('"quanto gastei com transporte"', P('Quanto gastei com transporte este mês?').pergunta.com === 'transporte', JSON.stringify(P('Quanto gastei com transporte este mês?').pergunta));

console.log('\npergunta não é lançamento (e vice-versa)');
confere('"quanto entrou este mês?" não é recebimento', P('quanto entrou este mês?').intencao === 'pergunta');
confere('"entrou 300 do João" continua recebimento', P('entrou 300 do João').intencao === 'recebimento');
confere('"quem está me devendo?" não é "não pagou"', P('quem está me devendo?').intencao === 'pergunta');
confere('"o Zé me deve 200" continua "não pagou"', P('o Zé me deve 200').intencao === 'nao_pagou');
confere('"paguei 800 de aluguel" continua gasto', P('paguei 800 de aluguel').intencao === 'gasto');
confere('pergunta que não entendo: sem chute', P('qual a cor do céu?').intencao === 'pergunta' && P('qual a cor do céu?').pergunta === null);
confere('"inadimplentes" (sem pergunta) continua relatório', P('inadimplentes').intencao === 'relatorio');
confere('"relatório" continua o resumo', P('relatório').intencao === 'relatorio');
confere('"painel" continua painel', P('painel').intencao === 'painel');
confere('afirmação não é pergunta', !ehPergunta('vendi 500 pro João'));

console.log('\nexemplos do motor de interpretação (prompt 2)');
const lanc = [
  ['paguei 800 de aluguel', 'gasto', 800],
  ['recebi 2500 do Carlos', 'recebimento', 2500],
  ['Maria me deve 1200', 'nao_pagou', 1200],
  ['comprei material de escritório por 450', 'gasto', 450],
  // venda à vista: antes virava recebimento do "cliente uma venda", que não existe
  ['recebi 5 mil de uma venda', 'venda', 5000],
  ['paguei 300 de gasolina', 'gasto', 300],
];
for (const [f, i, v] of lanc) confere(`"${f}" → ${i} ${v}`, P(f).intencao === i && P(f).valor === v, JSON.stringify(P(f)));
confere('"paguei 300 de gasolina" vai para transporte', P('paguei 300 de gasolina').categoria === 'transporte_neg');

console.log('\n"não pagou": nunca supor o vencimento');
{
  const r = P('João ainda não pagou os 3500 da nota de agosto.');
  confere('cliente, valor e referência', r.intencao === 'nao_pagou' && r.cliente === 'João' && r.valor === 3500 && r.referencia === 'nota de agosto', JSON.stringify(r));
  confere('sem data: PERGUNTA o vencimento', r.faltando[0] === 'vencimento');
  confere('a pergunta cita valor e cliente', /R\$ 3\.500,00/.test(perguntaDoQueFalta(r)) && /João/.test(perguntaDoQueFalta(r)), perguntaDoQueFalta(r));
  const d10 = completa({ ...r, hoje: HOJE }, 'dia 10');
  confere('"dia 10" completa', d10.faltando.length === 0 && d10.diaVencimento === 10);
  const dt = completa({ ...r, hoje: HOJE }, '15/08');
  confere('"15/08" vira data', dt.faltando.length === 0 && dt.vencimentoEm === '2026-08-15', JSON.stringify(dt));
  const ns = completa({ ...r, hoje: HOJE }, 'não sei');
  confere('"não sei" é aceito e marcado (não inventa data)', ns.faltando.length === 0 && ns.semData === true && !ns.vencimentoEm && !ns.diaVencimento);
  const lixo = completa({ ...r, hoje: HOJE }, 'banana');
  confere('resposta sem data continua perguntando', lixo.faltando[0] === 'vencimento');
}
confere('"que venceram dia 10" não pergunta', P('João não pagou os 3500 que venceram dia 10.').faltando.length === 0);
confere('"venceu em 05/09" usa a data', P('Maria não pagou 800 que venceu em 05/09').vencimentoEm === '2026-09-05');
confere('a data não vira valor', P('Maria não pagou 800 que venceu em 05/09').valor === 800);
confere('"ainda não recebi do Carlos" (sem valor) não pergunta data', P('ainda não recebi do Carlos').faltando.length === 0);
confere('data por extenso', dataDita('venceu 10 de agosto', HOJE) === '2026-08-10');
confere('data sem ano muito no futuro é do ano passado', dataDita('20/12', HOJE) === '2025-12-20');
confere('31/02 não existe', dataDita('31/02', HOJE) === null);
confere('referência de parcela', referenciaDe('João pagou a parcela de setembro') === 'parcela de setembro');

console.log('\ncorrigir e desfazer');
for (const f of ['desfazer', 'Desfaz', 'cancela o último', 'apaga o último lançamento', 'desfazer o último']) confere(`"${f}" → desfazer`, P(f).intencao === 'desfazer', P(f).intencao);
confere('"apagar meus dados" NÃO é desfazer', P('apagar meus dados').intencao === 'apagar_dados');
{
  const a = P('errei, era 900');
  confere('"errei, era 900"', a.intencao === 'corrigir' && a.valor === 900 && !a.nome);
  const b = P('na verdade era pro Pedro');
  confere('"na verdade era pro Pedro"', b.intencao === 'corrigir' && b.nome === 'Pedro' && b.valor === null, JSON.stringify(b));
  const c = P('corrige: foi 450 do Zé Carlos');
  confere('"corrige: foi 450 do Zé Carlos"', c.valor === 450 && c.nome === 'Zé Carlos', JSON.stringify(c));
  const d = P('errei');
  confere('"errei" sozinho pergunta o quê', d.faltando[0] === 'correcao' && /era 900/.test(perguntaDoQueFalta(d)));
}

console.log('\nsimulador (prompt 3): cenário não toca o dado');
{
  const c1 = qualCenario('Se eu contratar uma pessoa por R$ 4.000 por mês, como fica meu caixa?');
  confere('contratar → despesa mensal de 4000', c1?.ajustes[0]?.tipo === 'despesa_mensal' && c1.ajustes[0].valor === 4000, JSON.stringify(c1));
  const c2 = qualCenario('Se eu receber todos os clientes atrasados, quanto terei disponível?');
  confere('receber atrasados', c2?.ajustes[0]?.tipo === 'receber_vencidos');
  const c3 = qualCenario('Se eu cortar R$ 2.000 de despesas mensais, como fica o caixa?');
  confere('cortar → despesa mensal negativa', c3?.ajustes[0]?.valor === -2000);
  const c4 = qualCenario('se eu contratar alguém por 4 mil e cortar 1000 de despesa por mês');
  confere('duas mudanças numa frase', c4?.ajustes.length === 2 && c4.ajustes[0].valor === 4000 && c4.ajustes[1].valor === -1000, JSON.stringify(c4));
  confere('sem valor, não simula (não supõe salário)', qualCenario('se eu contratar alguém') === null);
  confere('pelo parser vira simulação', P('Se eu contratar uma pessoa por R$ 4.000 por mês, como fica meu caixa?').intencao === 'simulacao');
  confere('"se eu pagar todas as contas" é pergunta, não simulação', P('se eu pagar todas as contas de outubro quanto sobra?').intencao === 'pergunta');

  const bruto = { saldo: 10000, saldoConhecido: true, aReceber: [{ data: '2026-09-01', valor: 3000 }, { data: '2026-10-05', valor: 2000 }], aPagar: [{ data: '2026-10-10', valor: 1500 }] };
  const antes = JSON.stringify(bruto);
  const r = comparaCenario(bruto, c1, HOJE);
  confere('o dado original não muda', JSON.stringify(bruto) === antes);
  confere('base em 13 semanas: 10000 + 2000 − 1500 = 10500 (atrasado fora)', r.marcos[2].base === 10500, JSON.stringify(r.marcos));
  confere('com a contratação: 2 salários cabem nas 13 semanas', r.marcos[1].cenario === 10500 - 4000 && r.marcos[2].cenario === 10500 - 8000, JSON.stringify(r.marcos));
  const r2 = comparaCenario(bruto, c2, HOJE);
  confere('receber atrasados soma os 3000 vencidos', r2.marcos[2].cenario === 13500 && r2.vencidoAReceber === 3000);
  const t = textoDoCenario(bruto, qualCenario('se eu contratar alguém por 9 mil por mês'), HOJE);
  confere('texto diz que nada foi gravado', /nada foi gravado/.test(t));
  confere('texto avisa quando o caixa fica negativo', /fica negativo/.test(t), t);
  const semSaldo = textoDoCenario({ ...bruto, saldoConhecido: false, saldo: 0 }, c1, HOJE);
  confere('sem saldo informado, diz que partiu de zero', /Não sei seu saldo/.test(semSaldo));
  const aj = aplicaCenario({ aReceber: [], aPagar: [] }, c3, HOJE);
  confere('corte cai nos próximos 3 meses', aj.aPagar.length === 3 && aj.aPagar[0].data === '2026-10-21' && aj.aPagar[0].valor === -2000);
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
