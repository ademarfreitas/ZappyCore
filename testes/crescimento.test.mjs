/**
 * Crescimento de clientes sem banco: reconstrução do estado numa data, baldes
 * do período, movimentos do MRR (novo, reativação, expansão, contração,
 * cancelamento), churn, ativação, conversão, NRR, coortes e os gráficos SVG.
 */
import { estadoEm, periodo, baldes, crescimento, periodoAnterior, coortes, somaDias } from '../src/admin-crescimento.js';
import { graficoArea, graficoBarras, graficoFunil, mapaDeCoortes } from '../src/graficos.js';
import { blocoCrescimento } from '../src/html-admin.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = '2026-09-30';
const ev = (dia, para, ate = null, ciclo = 'mensal') => ({ dia, para, ate, ciclo });
const casa = (x) => ({ id: x.id, criada: x.criada, teste_ate: x.teste ?? null, plano: x.plano ?? 'nenhum', plano_ate: x.plano_ate ?? null,
  plano_ciclo: x.ciclo ?? null, desde: x.desde ?? null, eventos: x.eventos ?? [], dias: x.dias ?? [] });

// A: cadastra 01/07, testa até 08/07, paga Essencial mensal em 05/07, sobe para Empresa+ em 01/09
const A = casa({ id: 'A', criada: '2026-07-01', teste: '2026-07-08', dias: ['2026-07-02', '2026-08-10', '2026-09-15'],
  eventos: [ev('2026-07-05', 'essencial', '2026-12-01'), ev('2026-09-01', 'empresa', '2026-12-01')] });
// B: paga Empresa+ anual desde 01/06, vence 10/09 e não renova
const B = casa({ id: 'B', criada: '2026-06-01', dias: ['2026-06-02', '2026-07-03'], eventos: [ev('2026-06-01', 'empresa', '2026-09-10', 'anual')] });
// C: cadastra 20/09, em teste, nunca usou
const C = casa({ id: 'C', criada: '2026-09-20', teste: '2026-09-27' });
// D: pagou em junho (até 30/06), sumiu, voltou a pagar Essencial em 15/09
const D = casa({ id: 'D', criada: '2026-05-01', dias: ['2026-05-02', '2026-09-16'],
  eventos: [ev('2026-05-10', 'essencial', '2026-06-30'), ev('2026-09-15', 'essencial', '2026-10-15')] });
// E: plano contratado antes do histórico existir (sem eventos)
const E = casa({ id: 'E', criada: '2026-04-01', plano: 'essencial', ciclo: 'mensal', desde: '2026-04-01', dias: ['2026-09-29'] });
const casas = [A, B, C, D, E];

console.log('\nestado numa data');
confere('antes de existir: null', estadoEm(A, '2026-06-30') === null);
confere('A no teste (03/07): teste', estadoEm(A, '2026-07-03').status === 'pagante' ? false : estadoEm(A, '2026-07-03').status === 'teste');
confere('A pagou em 05/07: Essencial mensal, 89,90', estadoEm(A, '2026-07-06').plano === 'essencial' && estadoEm(A, '2026-07-06').mrr === 89.9);
confere('A em setembro: Empresa+, 199,00', estadoEm(A, '2026-09-10').mrr === 199);
confere('B anual: 1/12 de 1.990 = 165,83', estadoEm(B, '2026-08-01').mrr === 165.83);
confere('B depois de vencer (11/09): sem plano', estadoEm(B, '2026-09-11').status === 'sem_plano');
confere('E sem histórico: pagante pelo plano atual', estadoEm(E, '2026-08-01').status === 'pagante' && estadoEm(E, '2026-08-01').mrr === 89.9);

console.log('\nperíodo e baldes');
let p = periodo({ preset: '30d' }, HOJE);
confere('30 dias: 01/09 a 30/09, visão diária', p.de === '2026-09-01' && p.ate === HOJE && p.grao === 'dia' && baldes(p).length === 30);
p = periodo({ preset: '90d' }, HOJE);
confere('90 dias: visão semanal, semanas de segunda a domingo', p.grao === 'semana' && baldes(p).every((b, i, bs) => i === 0 || somaDias(bs[i - 1].fim, 1) === b.ini));
p = periodo({ preset: '12m' }, HOJE);
const bm = baldes(p);
confere('12 meses: visão mensal, termina no fim do período', p.grao === 'mes' && bm.at(-1).fim === HOJE && bm.at(-1).rotulo === 'set/26');
confere('datas personalizadas e grão escolhido', periodo({ de: '2026-08-01', ate: '2026-08-31', grao: 'semana' }, HOJE).grao === 'semana');
confere('data futura vira hoje; invertida é corrigida', periodo({ de: '2026-09-20', ate: '2030-01-01' }, HOJE).ate === HOJE && periodo({ de: '2026-09-20', ate: '2026-09-01' }, HOJE).de === '2026-09-01');
confere('"desde o início" começa no primeiro cadastro', periodo({ preset: 'tudo' }, HOJE, '2026-04-01').de === '2026-04-01');
const ant = periodoAnterior(periodo({ preset: '30d' }, HOJE));
confere('período anterior: os 30 dias antes', ant.ate === '2026-08-31' && ant.de === '2026-08-02');

console.log('\nsetembro (30 dias)');
p = periodo({ preset: '30d' }, HOJE);
const r = crescimento(casas, p);
const i = r.ind;
confere('no início: 4 empresas, 3 pagantes (A Essencial, B anual, E Essencial)', i.clientesInicio === 4 && i.pagantesInicio === 3, JSON.stringify(i));
confere('MRR início 89,90 + 165,83 + 89,90 = 345,63', i.mrrInicio === 345.63);
confere('no fim: 5 empresas, 3 pagantes (A Empresa+, D, E)', i.clientesFim === 5 && i.pagantesFim === 3);
confere('MRR fim 199,00 + 89,90 + 89,90 = 378,80', i.mrrFim === 378.8);
confere('movimentos: expansão +109,10 (A), reativação +89,90 (D), cancelamento −165,83 (B)', i.mrrExpansao === 109.1 && i.mrrReativacao === 89.9 && i.mrrChurn === -165.83 && i.mrrNovo === 0, JSON.stringify(i));
confere('a conta fecha: início + movimentos = fim', Math.round((i.mrrInicio + i.mrrNovo + i.mrrReativacao + i.mrrExpansao + i.mrrContracao + i.mrrChurn) * 100) / 100 === i.mrrFim);
confere('1 cancelamento, churn 33,3%', i.cancelamentos === 1 && i.churn === 33.3);
confere('1 novo pagante, e ele é reativação', i.novosPagantes === 1 && i.reativacoes === 1);
confere('NRR: (345,63 + 109,10 − 165,83) ÷ 345,63 = 83,6%', i.nrr === 83.6, i.nrr);
confere('cadastros: 1 (C), que não ativou nem pagou', i.cadastros === 1 && i.ativados === 0 && i.cadastrosPagantes === 0 && i.ativacao === 0);
confere('conversão: o teste de C acabou em 27/09 sem pagar = 0%', i.testesEncerrados === 1 && i.conversao === 0);
const dia10 = r.serie.find((s) => s.ini === '2026-09-10'), dia11 = r.serie.find((s) => s.ini === '2026-09-11');
confere('série diária: B é pagante em 10/09 e sai em 11/09', dia10.pagante === 3 && dia11.pagante === 2 && dia11.cancelamentos === 1 && dia11.churn === -165.83);
confere('C aparece em teste no dia 20 e em "sem plano" no dia 28', r.serie.find((s) => s.ini === '2026-09-20').teste === 1 && r.serie.find((s) => s.ini === '2026-09-28').sem_plano >= 1);
confere('por plano no fim: Empresa+ 1, Essencial 2', r.porPlano.empresa.clientes === 1 && r.porPlano.essencial.clientes === 2);

console.log('\njulho (conversão e cliente novo)');
const jul = crescimento(casas, periodo({ de: '2026-07-01', ate: '2026-07-31' }, HOJE));
confere('A: cadastro, ativou (usou em 02/07), converteu (teste até 08/07)', jul.ind.cadastros === 1 && jul.ind.ativados === 1 && jul.ind.cadastrosPagantes === 1 && jul.ind.conversao === 100);
confere('receita nova: +89,90', jul.ind.mrrNovo === 89.9 && jul.ind.reativacoes === 0);

console.log('\ncoortes');
const cs = coortes(casas, HOJE, 6);
const set = cs.find((c) => c.mes === '2026-09'), jl = cs.find((c) => c.mes === '2026-07');
confere('coortes do mais novo ao mais velho', cs[0].mes === '2026-09');
confere('julho (A): usou em jul (100%), ago (100%), set (100%)', jl.tamanho === 1 && jl.retencao[0] === 100 && jl.retencao[1] === 100 && jl.retencao[2] === 100);
confere('setembro (C): 0% no mês 0 e meses futuros vazios', set.retencao[0] === 0 && set.retencao[1] === null);

console.log('\ngráficos');
const ga = graficoArea({ titulo: 'Base', rotulos: ['a', 'b', 'c'], series: [{ nome: 'X', cor: '#000', valores: [1, 2, 3] }], empilhado: true, linhaTotal: 'Total' });
confere('área: SVG com título acessível, legenda e valor no <title>', /<svg viewBox/.test(ga) && /aria-label="Base"/.test(ga) && /<title>c · X: 3<\/title>/.test(ga) && /Total/.test(ga));
const gb = graficoBarras({ titulo: 'Mov', rotulos: ['a', 'b'], series: [{ nome: 'Entra', cor: '#0a0', valores: [10, 0] }, { nome: 'Sai', cor: '#a00', valores: [0, -4] }], liquido: 'Saldo' });
confere('barras: negativo desenhado abaixo do zero e o losango do saldo', /Sai: -4/.test(gb) && /Saldo: 6|Saldo: 10/.test(gb) && /<path d="M/.test(gb));
confere('sem dados: mensagem, não SVG vazio', /Sem dados/.test(graficoArea({ titulo: 'x', rotulos: [], series: [] })));
confere('nome escapado no gráfico', !/<b>/.test(graficoArea({ titulo: '<b>', rotulos: ['<b>'], series: [{ nome: '<b>', cor: '#000', valores: [1] }] })));
confere('funil: taxa entre etapas', /50% da etapa anterior/.test(graficoFunil([{ nome: 'a', valor: 10, cor: '#000' }, { nome: 'b', valor: 5, cor: '#000' }])));
confere('coortes: célula colorida com o %', /100%/.test(mapaDeCoortes(cs, 6)));

console.log('\no painel');
p = periodo({ preset: '30d' }, HOJE);
const bloco = blocoCrescimento({ periodo: p, atual: crescimento(casas, p), anterior: crescimento(casas, periodoAnterior(p)), coortes: cs, incluiTeste: false });
confere('painel: indicadores, 6 gráficos e comparação', ['Novos cadastros', 'Ativação', 'Conversão do teste', 'Cancelamentos', 'Retenção de receita (NRR)',
  'Base de clientes', 'Receita recorrente (MRR)', 'Por que a receita mudou', 'Entradas e saídas', 'Funil do período', 'Pagantes por plano', 'Coortes'].every((t) => bloco.includes(t))
  && /vs anterior/.test(bloco));
confere('sem "undefined" nem "NaN"', !/undefined|NaN/.test(bloco), bloco.match(/.{100}(undefined|NaN).{30}/s)?.[0]);

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
