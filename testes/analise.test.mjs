/**
 * As medidas do painel. Exemplos para o comportamento, propriedades para as
 * leis que têm que valer com qualquer número.
 */
import {
  mediana, mad, projecaoDeCaixa, diasDeCaixa, pontoDeEquilibrio, concentracao,
  riscoDoCliente, anomalia, porDiaDaSemana, projecaoDoTeto, acoes,
} from '../src/analise.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

function aleatorio(semente) {
  let s = semente >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
function propriedade(nome, gera, lei, n = 300) {
  const r = aleatorio(7);
  for (let i = 0; i < n; i++) {
    const x = gera(r);
    let bom; try { bom = lei(x); } catch (e) { bom = false; }
    if (!bom) { confere(nome, false, `quebra com ${JSON.stringify(x).slice(0, 200)}`); return; }
  }
  confere(`${nome} · ${n} casos`, true);
}
const cent = (v) => Math.round(v * 100) / 100;

console.log('\nestatística robusta');
confere('mediana ímpar', mediana([3, 1, 2]) === 2);
confere('mediana par', mediana([1, 2, 3, 4]) === 2.5);
confere('mediana vazia é null', mediana([]) === null);
confere('MAD ignora o ponto fora da curva', mad([10, 10, 11, 9, 10, 1000]) <= 1);

console.log('\nfluxo de caixa projetado');
{
  // 20/09/2026 é domingo: a semana corrente começa na segunda 14/09
  const f = projecaoDeCaixa({
    saldoInicial: 1000, hoje: '2026-09-20',
    aReceber: [{ data: '2026-09-25', valor: 500 }, { data: '2026-09-01', valor: 200 }],
    aPagar: [{ data: '2026-10-05', valor: 2500 }],
  });
  confere('13 semanas', f.semanas.length === 13);
  confere('a semana começa na segunda', f.semanas[0].inicio === '2026-09-14', f.semanas[0].inicio);
  confere('o vencido A RECEBER fica fora da projeção', f.semanas[0].entradas === 0, String(f.semanas[0].entradas));
  confere('mas aparece separado', f.vencidoFora === 200, String(f.vencidoFora));
  confere('a entrada de 25/09 cai na semana dela', f.semanas[1].entradas === 500);
  confere('acha o aperto', f.primeiroAperto?.inicio === '2026-10-05', f.primeiroAperto?.inicio);
  confere('e o tamanho dele', f.primeiroAperto?.saldo === -1000, String(f.primeiroAperto?.saldo));
  const g = projecaoDeCaixa({ saldoInicial: 0, hoje: '2026-09-20', aPagar: [{ data: '2026-09-01', valor: 300 }] });
  confere('o vencido A PAGAR continua pesando na semana corrente', g.semanas[0].saidas === 300);
}
propriedade('saldo final = inicial + tudo que entra − tudo que sai',
  (r) => ({
    saldoInicial: cent(r() * 10000 - 3000),
    aReceber: Array.from({ length: Math.floor(r() * 20) }, () => ({ data: `2026-${10 + Math.floor(r() * 2)}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`, valor: cent(r() * 900 + 1) })),
    aPagar: Array.from({ length: Math.floor(r() * 20) }, () => ({ data: `2026-${10 + Math.floor(r() * 2)}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`, valor: cent(r() * 900 + 1) })),
  }),
  (x) => {
    const f = projecaoDeCaixa({ ...x, hoje: '2026-09-20', semanas: 20 });
    const esperado = cent(x.saldoInicial + x.aReceber.reduce((s, a) => s + a.valor, 0) - x.aPagar.reduce((s, a) => s + a.valor, 0));
    return Math.abs(f.semanas.at(-1).saldo - esperado) < 0.02;
  });
propriedade('nenhum dinheiro some entre as semanas',
  (r) => ({ aReceber: Array.from({ length: 15 }, () => ({ data: `2026-${9 + Math.floor(r() * 3)}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`, valor: cent(r() * 500 + 1) })) }),
  (x) => {
    const f = projecaoDeCaixa({ ...x, hoje: '2026-09-20', semanas: 20 });
    const soma = cent(f.semanas.reduce((s, w) => s + w.entradas, 0) + f.vencidoFora);
    return Math.abs(soma - cent(x.aReceber.reduce((s, a) => s + a.valor, 0))) < 0.02;
  });

console.log('\ndias de caixa');
confere('com pouca semana não afirma nada', diasDeCaixa({ saldo: 1000, saidasSemanais: [700, 700] }) === null);
confere('700 por semana, 1000 em caixa: 10 dias', diasDeCaixa({ saldo: 1000, saidasSemanais: [700, 700, 700] }) === 10);
confere('caixa negativo não tem fôlego a calcular', diasDeCaixa({ saldo: -5, saidasSemanais: [1, 2, 3] }) === null);
confere('um imposto anual não derruba o número',
  diasDeCaixa({ saldo: 7000, saidasSemanais: [700, 700, 700, 700, 9000] }) === 70);

console.log('\nponto de equilíbrio');
{
  const e = pontoDeEquilibrio({ faturamento: 10000, custos: 6000, despesasFixas: 2000 });
  confere('margem de 40%', e.margem === 40);
  confere('precisa vender 5.000', e.precisa === 5000);
  confere('já passou', e.passou === true);
  confere('sem custo registrado, avisa', pontoDeEquilibrio({ faturamento: 100, custos: 0, despesasFixas: 50 }).semCusto === true);
  confere('margem negativa não tem ponto', pontoDeEquilibrio({ faturamento: 100, custos: 150, despesasFixas: 10 }) === null);
}
propriedade('vender exatamente o ponto paga as contas',
  (r) => ({ faturamento: cent(r() * 50000 + 100), custos: cent(r() * 20000), despesasFixas: cent(r() * 10000 + 1) }),
  (x) => {
    const e = pontoDeEquilibrio(x);
    if (!e) return x.custos >= x.faturamento;
    const margem = (x.faturamento - x.custos) / x.faturamento;
    return Math.abs(e.precisa * margem - x.despesasFixas) < 0.05;
  });

console.log('\nconcentração');
{
  const c = concentracao([{ nome: 'Grande', valor: 620 }, { nome: 'B', valor: 200 }, { nome: 'C', valor: 180 }]);
  confere('acha o maior', c.topNome === 'Grande');
  confere('62% dele', c.topFatia === 62);
  confere('nível alto', c.nivel === 'alto');
  const b = concentracao([{ nome: '', anonimo: true, valor: 900 }, { nome: 'Ana', valor: 100 }]);
  confere('balcão não vira "maior cliente"', b.topNome === 'Ana');
  confere('mas pesa no total', b.topFatia === 10, String(b.topFatia));
  confere('só balcão, nada a dizer', concentracao([{ nome: '', anonimo: true, valor: 5 }]) === null);
}
propriedade('HHI entre 1/n e 10.000, e o maior nunca é menos que a média',
  (r) => Array.from({ length: 1 + Math.floor(r() * 12) }, (_, i) => ({ nome: `c${i}`, valor: cent(r() * 1000 + 1) })),
  (l) => {
    const c = concentracao(l);
    return c.hhi <= 10000 && c.hhi >= Math.floor(10000 / l.length) - 1 && c.topFatia >= Math.floor(100 / l.length) - 0.1;
  });

console.log('\nrisco do cliente');
confere('sem histórico é novo', riscoDoCliente({}).nivel === 'novo');
confere('paga em dia', riscoDoCliente({ atrasos: [0, 1, 0] }).nivel === 'emdia');
confere('costuma atrasar', riscoDoCliente({ atrasos: [20, 18, 25] }).nivel === 'atrasa');
confere('60 dias sem pagar é parado', riscoDoCliente({ vencidoAgora: 100, diasDoMaisVelho: 61 }).nivel === 'parado');
confere('um atraso isolado não condena', riscoDoCliente({ atrasos: [0, 0, 90, 0, 1] }).nivel === 'emdia');

console.log('\nanomalia');
confere('menos de 6 semanas não afirma', anomalia([1, 2, 3].map((v) => ({ valor: v }))) === null);
{
  const s = [1000, 1100, 950, 1050, 1000, 980, 400].map((valor) => ({ valor }));
  const a = anomalia(s);
  confere('queda forte é detectada', a.fora && a.direcao === 'baixo', JSON.stringify(a));
  const normal = anomalia([1000, 1100, 950, 1050, 1000, 980, 1020].map((valor) => ({ valor })));
  confere('semana normal não alarma', normal.fora === false, JSON.stringify(normal));
  const festa = anomalia([1000, 1100, 9000, 1050, 1000, 980, 1020].map((valor) => ({ valor })));
  confere('uma semana de festa no histórico não cega o alerta', festa.fora === false && festa.tipico <= 1100);
}
confere('sem vendas no histórico não divide por zero', anomalia(Array(8).fill({ valor: 0 })) === null);

console.log('\nritmo da semana');
{
  const vendas = [];
  for (let w = 0; w < 6; w++) {
    const seg = new Date(Date.UTC(2026, 6, 6 + w * 7));
    for (let d = 0; d < 6; d++) {
      const data = new Date(seg.getTime() + d * 86400000).toISOString().slice(0, 10);
      vendas.push({ data, valor: d === 1 ? 300 : d === 5 ? 1500 : 800 });
    }
  }
  const r = porDiaDaSemana(vendas);
  confere('pior dia é terça', r.pior.nome === 'terça', r.pior.nome);
  confere('melhor dia é sábado', r.melhor.nome === 'sábado', r.melhor.nome);
  confere('diferença vale mencionar', r.vale === true);
}

console.log('\nteto do MEI');
{
  const t = projecaoDoTeto({ acumulado: 60000, hoje: '2026-09-20', teto: 81000 });
  confere('projeta passar do teto', t.estoura === true);
  confere('com data dentro do ano', t.dataEstouro > '2026-09-20' && t.dataEstouro < '2027-01-01', t.dataEstouro);
  confere('ritmo tranquilo não estoura', projecaoDoTeto({ acumulado: 20000, hoje: '2026-09-20' }).estoura === false);
  confere('em janeiro é cedo para projetar', projecaoDoTeto({ acumulado: 5000, hoje: '2026-01-10' }) === null);
}

console.log('\no que fazer agora');
{
  const a = acoes({
    fluxo: { primeiroAperto: { inicio: '2026-10-05', saldo: -800 } },
    quemDeve: [{ cliente: 'Carlos', vencido: 1850, dias: 38, risco: { frase: 'Costuma atrasar.' } }],
    concentracao: { nivel: 'alto', topFatia: 62, topNome: 'Carlos', topValor: 6000 },
  });
  confere('no máximo três', a.length <= 3);
  confere('aperto de caixa vem primeiro', /faltar dinheiro/.test(a[0].titulo), a[0]?.titulo);
  confere('cobrança aparece com nome e valor', a.some((x) => /Cobrar Carlos/.test(x.titulo)));
  confere('nada a dizer, lista vazia', acoes({}).length === 0);
  confere('dinheiro sai formatado em reais', a.every((x) => !/— \d/.test(x.titulo)) && a.some((x) => x.titulo.includes('R$ 1.850')),
    a.map((x) => x.titulo).join(' | '));
  const sem = acoes({ semSaldo: true, fluxo: { primeiroAperto: { inicio: '2026-10-05', saldo: -800 } } });
  confere('sem saldo informado não afirma que vai faltar', !/faltar dinheiro/.test(sem[0].titulo), sem[0].titulo);
  confere('e ensina a informar o caixa', /meu caixa tem/.test(sem[0].texto));
}
propriedade('nenhuma ação sai com undefined ou NaN',
  (r) => ({
    fluxo: r() < 0.5 ? { primeiroAperto: { inicio: '2026-10-05', saldo: -cent(r() * 5000) } } : null,
    quemDeve: [{ cliente: 'X', vencido: cent(r() * 900), dias: Math.floor(r() * 90) }],
    anomalia: r() < 0.5 ? { fora: true, direcao: 'baixo', variacao: -40, tipico: 1000, atual: 600 } : null,
    equilibrio: r() < 0.5 ? { passou: false, falta: cent(r() * 2000), precisa: 5000 } : null,
    teto: r() < 0.3 ? { estoura: true, jaEstourou: false, dataEstouro: '2026-11-12' } : null,
  }),
  (d) => acoes(d).every((x) => !/undefined|NaN/.test(x.titulo + x.texto)));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
