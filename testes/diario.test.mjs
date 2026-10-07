/**
 * Zappy Diário e IA proativa, sem banco: os detectores (alertas.js), o caixa
 * fora do padrão (pdv/anomalias.js) e o texto do resumo (diario.js).
 */
import { quedaDeVendas, clientesGrandesSumindo, inadimplenciaSubindo, margemCaindo, estoqueParado, semanaDe } from '../src/alertas.js';
import { julgaTurnos, mediana } from '../src/pdv/anomalias.js';
import { configDoResumo, textoDoDia, linhaDoDia, naHora, horaEmBrasilia } from '../src/diario.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = '2026-10-07'; // quarta

console.log('\nqueda de vendas');
const sem = (receita, vendas) => ({ receita, vendas });
let a = quedaDeVendas({ semana: sem(600, 6), anteriores: [sem(1000, 10), sem(1100, 11), sem(900, 9), sem(1000, 10)], hoje: HOJE });
confere('40% abaixo da média das 4 semanas: alerta vermelho', a?.nivel === 'vermelho' && /caíram 40%/.test(a.titulo), JSON.stringify(a));
confere('menos clientes comprando: sugere campanha', /Menos clientes/.test(a.detalhe));
a = quedaDeVendas({ semana: sem(750, 10), anteriores: [sem(1000, 10), sem(1000, 10), sem(1000, 10), sem(1000, 10)], hoje: HOJE });
confere('mesma quantidade, ticket menor: aponta o ticket', a?.nivel === 'ambar' && /ticket caiu/.test(a.detalhe), JSON.stringify(a));
confere('queda de 10%: nada', quedaDeVendas({ semana: sem(900, 9), anteriores: [sem(1000, 10), sem(1000, 10), sem(1000, 10), sem(1000, 10)], hoje: HOJE }) === null);
confere('base pequena (R$ 300/semana): nada', quedaDeVendas({ semana: sem(0, 0), anteriores: [sem(300, 3), sem(300, 3), sem(300, 3), sem(300, 3)], hoje: HOJE }) === null);
confere('uma semana só de histórico: nada', quedaDeVendas({ semana: sem(0, 0), anteriores: [sem(5000, 50), sem(0, 0), sem(0, 0), sem(0, 0)], hoje: HOJE }) === null);
confere('a chave é da semana (segunda-feira): não repete na mesma semana', semanaDe('2026-10-07') === '2026-10-05' && semanaDe('2026-10-11') === '2026-10-05' && semanaDe('2026-10-12') === '2026-10-12');

console.log('\ncliente grande sumindo');
const cl = [
  { id: 'a', nome: 'Ana', maior: true, segmento: 'sumindo', compras: 8, total: 5000, ticket: 625, ritmo: 15, parado: 40, ultima: '2026-08-28' },
  { id: 'b', nome: 'Beto', maior: true, segmento: 'perdido', compras: 5, total: 9000, ticket: 1800, ritmo: 20, parado: 90, ultima: '2026-07-09' },
  { id: 'c', nome: 'Caio', maior: false, segmento: 'sumindo', compras: 4, total: 300, ticket: 75, ritmo: 10, parado: 30, ultima: '2026-09-07' },
  { id: 'd', nome: 'Duda', maior: true, segmento: 'fiel', compras: 12, total: 12000, ticket: 1000, ritmo: 7, parado: 2, ultima: '2026-10-05' },
];
const cs = clientesGrandesSumindo(cl, HOJE);
confere('só os grandes fora do ritmo, do maior para o menor', cs.length === 2 && cs[0].titulo.startsWith('Beto') && cs[1].titulo.startsWith('Ana'), cs.map((x) => x.titulo).join(' | '));
confere('perdido é vermelho, sumindo é âmbar; link para a ficha', cs[0].nivel === 'vermelho' && cs[1].nivel === 'ambar' && cs[0].link === '/clientes/b');
confere('a chave muda quando o cliente volta e some de novo', cs[1].chave === 'ia:cliente:a:2026-08-28');

console.log('\ninadimplência subindo');
a = inadimplenciaSubindo({ atual: { venceu: 10000, atrasou: 2500 }, anterior: { venceu: 10000, atrasou: 800 }, hoje: HOJE });
confere('25% atrasou contra 8%: alerta âmbar', a?.nivel === 'ambar' && /25%/.test(a.titulo) && /eram 8%/.test(a.detalhe), JSON.stringify(a));
confere('estável (20% e 18%): nada', inadimplenciaSubindo({ atual: { venceu: 10000, atrasou: 2000 }, anterior: { venceu: 10000, atrasou: 1800 }, hoje: HOJE }) === null);
confere('valor pequeno (R$ 200): nada', inadimplenciaSubindo({ atual: { venceu: 500, atrasou: 200 }, anterior: { venceu: 0, atrasou: 0 }, hoje: HOJE }) === null);

console.log('\nmargem caindo');
a = margemCaindo({ atual: { receita: 10000, custo: 7000 }, anterior: { receita: 10000, custo: 6000 }, custos: [{ nome: 'Ração', subiu: 0.18 }, { nome: 'Areia', subiu: 0.02 }], hoje: HOJE });
confere('40% → 30%: vermelho, com o produto cujo custo subiu', a?.nivel === 'vermelho' && /40%.*30%/.test(a.titulo) && /Ração \(\+18%\)/.test(a.detalhe) && !/Areia/.test(a.detalhe), JSON.stringify(a));
confere('queda de 1 ponto: nada', margemCaindo({ atual: { receita: 10000, custo: 6100 }, anterior: { receita: 10000, custo: 6000 }, hoje: HOJE }) === null);

console.log('\nestoque parado');
confere('R$ 3.000 parados: alerta azul do mês', estoqueParado({ valor: 3000, produtos: 4, hoje: HOJE })?.chave === 'ia:parado:2026-10');
confere('R$ 500: nada', estoqueParado({ valor: 500, produtos: 2, hoje: HOJE }) === null);

console.log('\ncaixa fora do padrão');
confere('mediana', mediana([3, 1, 2]) === 2 && mediana([1, 2, 3, 4]) === 2.5 && mediana([]) === 0);
const normal = (i) => ({ id: `n${i}`, numero: 100 + i, operador: 'Bia', dia: '2026-09-20', vendas: 40, total: 4000, cancelados: 0, cancelado: 0, descontos: 40, gavetas: 1, diferenca: 0 });
const base = Array.from({ length: 8 }, (_, i) => normal(i));
const ruim = { id: 'x', numero: 200, operador: 'Caio', dia: '2026-10-06', vendas: 30, total: 3000, cancelados: 5, cancelado: 600, descontos: 450, gavetas: 8, diferenca: -50 };
let al = julgaTurnos([ruim, ...base], ['x'], HOJE);
confere('cancelamentos, descontos e gaveta acima do normal: três alertas', ['pdv:cancel:x', 'pdv:desconto:x', 'pdv:gaveta:x'].every((k) => al.some((x) => x.chave === k)), al.map((x) => x.chave).join(','));
confere('o texto diz o normal da loja', al.find((x) => x.chave === 'pdv:desconto:x').detalhe.includes('o normal da loja é 1%'), al.find((x) => x.chave === 'pdv:desconto:x').detalhe);
al = julgaTurnos([{ ...normal(9), id: 'y', dia: '2026-10-06' }, ...base], ['y'], HOJE);
confere('turno normal: nada', al.length === 0, al.map((x) => x.titulo).join(' | '));
const quebras = [
  { ...normal(20), id: 'q1', operador: 'Rui', diferenca: -30, dia: '2026-10-06' },
  { ...normal(21), id: 'q2', operador: 'Rui', diferenca: 0 },
  { ...normal(22), id: 'q3', operador: 'Rui', diferenca: -25 },
  { ...normal(23), id: 'q4', operador: 'Rui', diferenca: -40 },
];
al = julgaTurnos([...quebras, ...base], ['q1'], HOJE);
confere('falta em 3 dos últimos turnos do mesmo operador: vermelho', al.some((x) => x.chave === 'pdv:quebra:Rui:q1' && x.nivel === 'vermelho' && /R\$ 95,00/.test(x.detalhe)), al.map((x) => x.titulo).join(' | '));
al = julgaTurnos([{ ...quebras[0], diferenca: 10 }, ...quebras.slice(1), ...base], ['q1'], HOJE);
confere('o último turno bateu: não alerta a quebra antiga', !al.some((x) => x.chave.startsWith('pdv:quebra')));

console.log('\nresumo do dia');
confere('configuração: padrões e limites', JSON.stringify(configDoResumo({})) === JSON.stringify({ ligado: true, hora: 7, para: 'dono' }) &&
  configDoResumo({ ligado: false, hora: 3, para: 'x' }).hora === 7 && configDoResumo({ ligado: false }).ligado === false && configDoResumo({ hora: 9, para: 'gerentes' }).para === 'gerentes');
confere('na hora: da hora escolhida até 3 h depois, e só ligado', naHora({ ligado: true, hora: 7 }, 7) && naHora({ ligado: true, hora: 7 }, 9) && !naHora({ ligado: true, hora: 7 }, 10) && !naHora({ ligado: true, hora: 7 }, 6) && !naHora({ ligado: false, hora: 7 }, 7));
confere('hora de Brasília', horaEmBrasilia(new Date('2026-10-07T10:30:00Z')) === 7);
const r = {
  hoje: HOJE, ontem: '2026-10-06',
  dia: { vendas: 42, receita: 6384, ticket: 152, margem: 28.4, variacaoPct: 7.2, comparadoCom: 'terça' },
  mes: { receita: 84520, variacaoPct: -3.1, margem: 29 },
  receber: { aVencer: 126400, vencido: 18200 }, pagarHoje: { valor: 1200, quantas: 2 }, estoqueCritico: 17,
  caixa: { turnos: 2, diferenca: -12.5, abertos: 0 },
  pontos: [{ numero: 12, titulo: 'Vendas caíram 25% nos últimos 7 dias', nivel: 'vermelho' }, { numero: 13, titulo: 'Ana parou de comprar (40 dias)', nivel: 'ambar' }],
  totalDePontos: 3,
};
const t = textoDoDia(r, { nome: 'Ademar', empresa: 'Loja X' });
confere('o resumo tem tudo do documento', ['Bom dia, Ademar', 'terça, 06/10', 'R$ 6.384,00', '+7,2% contra terça passada', 'Ticket médio R$ 152,00', 'margem 28,4%', 'R$ 84.520,00', 'vencido: R$ 18.200,00', 'A pagar hoje: R$ 1.200,00', '17 produtos', 'diferença −R$ 12,50', '3 pontos de atenção', '🔴 #12', '🟡 #13', 'feito 12']
  .every((x) => t.includes(x)), t);
const semNada = textoDoDia({ ...r, dia: { ...r.dia, vendas: 0, receita: 0, ticket: 0, margem: null, variacaoPct: null }, pontos: [], totalDePontos: 0, caixa: null, estoqueCritico: 0, pagarHoje: { valor: 0, quantas: 0 }, receber: { aVencer: 0, vencido: 0 } });
confere('dia sem venda nem alerta: texto limpo', /Nenhuma venda registrada ontem/.test(semNada) && /Nenhum ponto de atenção/.test(semNada) && !/undefined|NaN|null/.test(semNada), semNada);
const l = linhaDoDia(r);
confere('a linha do modelo: sem quebra de linha, com os números', !/\n/.test(l) && /^Vendas R\$ 6\.384 \(\+7,2%\)/.test(l) && /vencido R\$ 18\.200/.test(l) && /17 produtos em estoque crítico/.test(l) && /3 pontos de atenção/.test(l), l);

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
