/**
 * As medidas do painel.
 *
 * A diferença entre este painel e os concorrentes está aqui: eles somam o que
 * já aconteceu, isto aqui responde o que vai acontecer e o que fazer. Todo
 * concorrente mostra faturamento do mês. Nenhum diz "na semana de 12/10 vai
 * faltar R$ 1.200" — e essa é a conta que decide se o microempresário atrasa o
 * aluguel ou não.
 *
 * Tudo aqui é função pura: entra número, sai número. Sem banco, sem data de
 * hoje escondida, sem ler ambiente. Assim dá para testar por propriedade.
 *
 * Duas regras que valem para o arquivo inteiro:
 *   1. amostra pequena é a regra, não a exceção — quem tem 12 vendas não pode
 *      receber média e desvio padrão, que um único valor estranho entorta;
 *      por isso mediana e MAD.
 *   2. quando não dá para afirmar, devolve null e o painel cala a boca. É
 *      melhor não dizer nada do que dizer errado sobre o dinheiro de alguém.
 */

const cent = (v) => Math.round(v * 100) / 100;
export const reais = (v) =>
  `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const dia = 86400000;
const iso = (t) => new Date(t).toISOString().slice(0, 10);
const emDias = (data, n) => iso(Date.parse(`${data}T12:00:00Z`) + n * dia);
export const diasEntre = (de, ate) =>
  Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / dia);

export function mediana(xs) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Desvio absoluto mediano. Com 8 semanas de faturamento, uma semana de festa
 * junina estoura o desvio padrão e some com qualquer alerta pelo resto do ano.
 * A MAD ignora o ponto fora da curva em vez de ser dominada por ele.
 */
export function mad(xs) {
  const m = mediana(xs);
  if (m === null) return null;
  return mediana(xs.map((x) => Math.abs(x - m)));
}

// ---------------------------------------------------------- fluxo de caixa

/**
 * Projeção semanal do caixa.
 *
 * Só entra aqui o que já está contratado: conta a receber com vencimento e
 * conta a pagar com vencimento. Não inventa venda futura — a hora de chutar
 * faturamento é a hora que o painel perde a confiança do dono.
 *
 * `saldoInicial` é o que sobrou do que foi registrado como pago/recebido. Não é
 * extrato bancário, e o painel diz isso com todas as letras.
 */
export function projecaoDeCaixa({ saldoInicial = 0, aReceber = [], aPagar = [], hoje, semanas = 13 }) {
  // A semana começa na segunda: "vai faltar na semana de 12/10" é como a pessoa
  // pensa, não "nos próximos 7 dias corridos".
  const diaDaSemana = new Date(Date.parse(`${hoje}T12:00:00Z`)).getUTCDay(); // 0=dom
  const inicioDaPrimeira = emDias(hoje, -((diaDaSemana + 6) % 7));

  const faixas = [];
  let saldo = cent(saldoInicial);
  for (let i = 0; i < semanas; i++) {
    const inicio = emDias(inicioDaPrimeira, i * 7);
    const fim = emDias(inicio, 6);
    const soma = (lista) => cent(lista
      .filter((x) => x.data >= inicio && x.data <= fim)
      .reduce((s, x) => s + Number(x.valor), 0));

    // Conta A PAGAR vencida cai na semana corrente: a dívida continua lá.
    // Conta A RECEBER vencida fica FORA — quem já atrasou 38 dias não paga na
    // segunda, e contar com esse dinheiro é o erro clássico de quem quebra
    // com a carteira cheia. Ela aparece separada, como `vencidoFora`.
    const pagarAtrasado = i === 0
      ? cent(aPagar.filter((x) => x.data < inicio).reduce((s, x) => s + Number(x.valor), 0))
      : 0;

    // a receber que venceu entre segunda e ontem também já é atraso (fica fora, como no Fluxo de caixa)
    const entradas = soma(aReceber.filter((x) => x.data >= hoje));
    const saidas = cent(soma(aPagar) + pagarAtrasado);
    saldo = cent(saldo + entradas - saidas);
    faixas.push({ inicio, fim, entradas, saidas, saldo, negativo: saldo < 0, atual: i === 0 });
  }

  const primeiroAperto = faixas.find((f) => f.negativo) ?? null;
  return {
    saldoInicial: cent(saldoInicial),
    vencidoFora: cent(aReceber.filter((x) => x.data < hoje).reduce((s, x) => s + Number(x.valor), 0)),
    entraTotal: cent(faixas.reduce((s, f) => s + f.entradas, 0)),
    saiTotal: cent(faixas.reduce((s, f) => s + f.saidas, 0)),
    semanas: faixas,
    primeiroAperto,
    menorSaldo: faixas.reduce((m, f) => (f.saldo < m.saldo ? f : m), faixas[0] ?? null),
  };
}

/**
 * Quantos dias o caixa aguenta se parar de entrar dinheiro.
 * Mediana da saída SEMANAL, não média diária: o DAS de uma vez por ano não pode
 * encurtar o fôlego declarado o ano inteiro, e dia tem zero demais para mediana.
 * Menos de 3 semanas de histórico não é régua — devolve null.
 */
export function diasDeCaixa({ saldo, saidasSemanais = [] }) {
  const semanas = saidasSemanais.filter((v) => v > 0);
  if (semanas.length < 3 || !(saldo > 0)) return null;
  const tipica = mediana(semanas);
  if (!tipica || tipica <= 0) return null;
  return Math.floor(saldo / (tipica / 7));
}

// ------------------------------------------------------- ponto de equilíbrio

/**
 * Quanto precisa vender no mês para não sair no prejuízo.
 *
 * ponto = despesa fixa ÷ margem de contribuição
 *
 * A margem vem do próprio histórico (faturamento − custo de mercadoria). Sem
 * custo registrado a margem sai 100% — verdade para quem vende serviço, mentira
 * para quem revende. Por isso volta `semCusto`, e o painel diz em que se baseou.
 */
export function pontoDeEquilibrio({ faturamento, custos, despesasFixas }) {
  if (!faturamento || faturamento <= 0) return null;
  if (!despesasFixas || despesasFixas <= 0) return null;
  const margem = (faturamento - custos) / faturamento;
  if (!(margem > 0)) return null;
  const precisa = cent(despesasFixas / margem);
  return {
    precisa,
    margem: Math.round(margem * 1000) / 10,
    falta: cent(Math.max(0, precisa - faturamento)),
    passou: faturamento >= precisa,
    sobra: cent(Math.max(0, faturamento - precisa)),
    semCusto: !(custos > 0),
  };
}

// ---------------------------------------------------------------- risco

/**
 * Concentração de receita.
 *
 * O microempresário sabe quem é o cliente grande, mas não sabe que ele é 62%
 * do faturamento — e é exatamente isso que transforma "perdi um cliente" em
 * "fechei as portas". O HHI é a medida que órgão antitruste usa para o mesmo
 * problema; aqui ela vira uma frase.
 */
export function concentracao(porCliente = []) {
  // Venda sem cliente entra no total (é faturamento de verdade) mas não
  // disputa o posto de maior cliente: balcão não é uma pessoa que pode sumir.
  const todos = porCliente.filter((c) => Number(c.valor) > 0);
  const total = todos.reduce((s, c) => s + Number(c.valor), 0);
  const lista = todos.filter((c) => !c.anonimo);
  if (total <= 0 || lista.length === 0) return null;

  const ordenada = [...lista].sort((a, b) => Number(b.valor) - Number(a.valor));
  const fatia = (c) => Number(c.valor) / total;
  const top = ordenada[0];
  const hhi = Math.round(ordenada.reduce((s, c) => s + fatia(c) ** 2, 0) * 10000);

  // Quantos clientes fazem 80% do faturamento (Pareto).
  let acumulado = 0, quantosPara80 = 0;
  for (const c of ordenada) {
    acumulado += fatia(c);
    quantosPara80++;
    if (acumulado >= 0.8) break;
  }

  const topFatia = Math.round(fatia(top) * 1000) / 10;
  const nivel = topFatia >= 50 ? 'alto' : topFatia >= 30 ? 'medio' : 'baixo';
  return { topNome: top.nome, topValor: cent(Number(top.valor)), topFatia, hhi, quantosPara80, clientes: ordenada.length, nivel };
}

/**
 * Como este cliente costuma pagar.
 *
 * Não é score de crédito e não pretende ser: é a memória que o dono não tem.
 * `atrasos` são os dias de atraso dos pagamentos que já aconteceram.
 */
export function riscoDoCliente({ atrasos = [], vencidoAgora = 0, diasDoMaisVelho = 0 }) {
  const tipico = atrasos.length ? Math.round(mediana(atrasos)) : null;

  let nivel = 'novo', frase = 'Ainda não tem histórico com você.';
  if (vencidoAgora > 0 && diasDoMaisVelho >= 60) {
    nivel = 'parado'; frase = `Parou de pagar — ${diasDoMaisVelho} dias sem quitar.`;
  } else if (tipico !== null && tipico >= 15) {
    nivel = 'atrasa'; frase = `Costuma pagar ${tipico} dias depois do combinado.`;
  } else if (tipico !== null && tipico >= 5) {
    nivel = 'folgado'; frase = `Costuma atrasar uns ${tipico} dias.`;
  } else if (tipico !== null) {
    nivel = 'emdia'; frase = 'Paga em dia.';
  }
  return { nivel, atrasoTipico: tipico, frase, pagamentos: atrasos.length };
}

// ------------------------------------------------------------- ritmo

/**
 * Esta semana fugiu do normal?
 *
 * z robusto = 0,6745 × (valor − mediana) ÷ MAD. O 0,6745 põe a escala de volta
 * em "desvios padrão" para quem conhece a régua; para quem não conhece, o que
 * sai é uma frase.
 *
 * Abaixo de 6 semanas não dá para falar em "normal", então devolve null.
 */
export function anomalia(serie = []) {
  const valores = serie.map((s) => Number(s.valor));
  if (valores.length < 6) return null;

  const anteriores = valores.slice(0, -1);
  const atual = valores[valores.length - 1];
  const med = mediana(anteriores);
  const desvio = mad(anteriores);
  if (med === null || med <= 0) return null;

  const variacao = Math.round(((atual - med) / med) * 1000) / 10;
  // MAD zero = semanas idênticas; qualquer diferença é notável, mas sem régua.
  const z = desvio > 0 ? Math.round((0.6745 * (atual - med)) / desvio * 10) / 10 : null;
  const forte = z === null ? Math.abs(variacao) >= 30 : Math.abs(z) >= 2;

  return {
    atual: cent(atual), tipico: cent(med), variacao, z,
    fora: forte,
    direcao: atual >= med ? 'cima' : 'baixo',
    semanas: valores.length,
  };
}

/** Qual dia da semana rende mais — e qual não paga o dia aberto. */
export function porDiaDaSemana(vendas = []) {
  const NOMES = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
  const balde = NOMES.map((nome, i) => ({ i, nome, valores: [] }));
  for (const v of vendas) {
    const d = new Date(Date.parse(`${v.data}T12:00:00Z`)).getUTCDay();
    balde[d].valores.push(Number(v.valor));
  }
  // "Quinta é seu melhor dia" com 12 vendas no total é chute com cara de
  // estatística. Só fala com 4+ vendas em cada dia comparado, 4+ dias e 30+
  // vendas no período.
  if (vendas.length < 30) return null;
  const comDados = balde.filter((b) => b.valores.length >= 4);
  if (comDados.length < 4) return null;

  const dias = comDados.map((b) => ({
    nome: b.nome, i: b.i,
    tipico: cent(mediana(b.valores)),
    quantos: b.valores.length,
  }));
  const geral = mediana(dias.map((d) => d.tipico));
  if (!geral || geral <= 0) return null;

  const ordenados = [...dias].sort((a, b) => b.tipico - a.tipico);
  const melhor = ordenados[0], pior = ordenados[ordenados.length - 1];
  return {
    dias,
    melhor: { ...melhor, acima: Math.round(((melhor.tipico - geral) / geral) * 100) },
    pior: { ...pior, abaixo: Math.round(((geral - pior.tipico) / geral) * 100) },
    vale: melhor.tipico >= geral * 1.3 || pior.tipico <= geral * 0.7,
  };
}

// --------------------------------------------------------------- teto MEI

/**
 * Em que mês o faturamento cruza o teto do MEI, no ritmo atual.
 * Estourar o teto sem saber custa desenquadramento e imposto retroativo — é o
 * tipo de coisa que o contador avisa em março do ano seguinte.
 */
export function projecaoDoTeto({ acumulado, hoje, teto = 81000 }) {
  const ano = Number(hoje.slice(0, 4));
  const diaDoAno = diasEntre(`${ano}-01-01`, hoje) + 1;
  if (diaDoAno < 30 || acumulado <= 0) return null;

  const porDia = acumulado / diaDoAno;
  const projetado = cent(porDia * (365 + (ano % 4 === 0 ? 1 : 0)));
  if (porDia <= 0) return null;

  const diasAteEstourar = Math.ceil((teto - acumulado) / porDia);
  const dataEstouro = diasAteEstourar > 0 ? emDias(hoje, diasAteEstourar) : hoje;
  const noAno = dataEstouro.slice(0, 4) === String(ano);
  return {
    projetado,
    fatiaDoTeto: Math.round((projetado / teto) * 1000) / 10,
    estoura: noAno,
    dataEstouro: noAno ? dataEstouro : null,
    jaEstourou: acumulado >= teto,
  };
}

// ----------------------------------------------------------- o que fazer

/**
 * A lista do topo do painel.
 *
 * Um painel que mostra doze números e nenhuma conclusão transfere o trabalho
 * para o dono. Aqui as conclusões são ordenadas por dinheiro em jogo, e só as
 * três primeiras aparecem — a quarta prioridade de um microempresário não
 * existe, ele tem o dia inteiro pela frente.
 */
export function acoes(d) {
  const lista = [];
  const r = reais;

  if (d.fluxo?.primeiroAperto) {
    const f = d.fluxo.primeiroAperto;
    const quando = `${f.inicio.slice(8, 10)}/${f.inicio.slice(5, 7)}`;
    lista.push(d.semSaldo
      ? {
        // Sem saldo informado não dá para dizer "vai faltar" — dá para dizer
        // que sai mais do que entra, que é verdade com qualquer saldo.
        peso: Math.abs(f.saldo) + 900_000,
        nivel: 'ambar',
        titulo: f.atual
          ? `Esta semana vai sair ${r(Math.abs(f.saldo))} a mais do que entra`
          : `Até a semana de ${quando} vai sair ${r(Math.abs(f.saldo))} a mais do que entra`,
        texto: 'Contando só as contas já marcadas. Me diga quanto tem no caixa (ex.: "meu caixa tem 5000") e eu digo se vai faltar.',
      }
      : {
        peso: Math.abs(f.saldo) + 1_000_000, // aperto de caixa vem sempre antes
        nivel: 'vermelho',
        titulo: f.atual ? 'Vai faltar dinheiro esta semana' : `Vai faltar dinheiro na semana de ${quando}`,
        texto: `Pelo que está marcado para entrar e sair, o caixa fecha essa semana em ${r(f.saldo)}. Dá para antecipar uma cobrança ou empurrar uma conta.`,
      });
  }

  for (const c of (d.quemDeve ?? []).slice(0, 2)) {
    if (!(Number(c.vencido) > 0)) continue;
    lista.push({
      peso: Number(c.vencido) * (1 + Number(c.dias ?? 0) / 30),
      nivel: Number(c.dias) >= 30 ? 'vermelho' : 'ambar',
      titulo: `Cobrar ${c.cliente} — ${r(c.vencido)}`,
      texto: [`Venceu há ${c.dias} dias.`, c.risco && c.risco.nivel !== 'novo' ? c.risco.frase : '',
        'A mensagem de cobrança está pronta no painel.'].filter(Boolean).join(' '),
    });
  }

  if (d.concentracao?.nivel === 'alto') {
    lista.push({
      peso: d.concentracao.topValor * 0.5,
      nivel: 'ambar',
      titulo: `${d.concentracao.topFatia}% do seu faturamento vem de ${d.concentracao.topNome}`,
      texto: 'Se esse cliente parar, é isso que some de uma vez. Vale procurar mais dois ou três do mesmo tamanho.',
    });
  }

  if (d.anomalia?.fora && d.anomalia.direcao === 'baixo') {
    lista.push({
      peso: Math.abs(d.anomalia.tipico - d.anomalia.atual),
      nivel: 'ambar',
      titulo: `Esta semana entrou ${Math.abs(d.anomalia.variacao)}% menos que o normal`,
      texto: `Costuma entrar ${r(d.anomalia.tipico)} por semana; esta veio ${r(d.anomalia.atual)}. Não é a variação de sempre.`,
    });
  }

  if (d.teto?.estoura && !d.teto.jaEstourou) {
    lista.push({
      peso: 500_000,
      nivel: 'ambar',
      titulo: `No ritmo de hoje você estoura o teto do MEI em ${d.teto.dataEstouro.slice(5, 7)}/${d.teto.dataEstouro.slice(0, 4)}`,
      texto: 'Passar do teto sem avisar o contador vira imposto retroativo. Melhor tratar antes.',
    });
  }

  if (d.equilibrio && !d.equilibrio.passou && d.equilibrio.falta > 0) {
    lista.push({
      peso: d.equilibrio.falta,
      nivel: 'ambar',
      titulo: `Falta vender ${r(d.equilibrio.falta)} para empatar o mês`,
      texto: `Suas contas fixas deste mês só se pagam com ${r(d.equilibrio.precisa)} de venda.`,
    });
  }

  const ordem = { vermelho: 0, ambar: 1 };
  return lista.sort((a, b) => (ordem[a.nivel] - ordem[b.nivel]) || (b.peso - a.peso)).slice(0, 3);
}

// ------------------------------------------------------------- tudo junto

/**
 * Do bruto de `consultas.analitico` para o que o painel mostra.
 * `mes` é o resultado do mês corrente; `quemDeve` a lista de devedores.
 */
export function analisa({ bruto, mes, quemDeve = [], hoje, teto = 81000 }) {
  const fluxo = projecaoDeCaixa({ saldoInicial: bruto.saldo, aReceber: bruto.aReceber, aPagar: bruto.aPagar, hoje });
  const semSaldo = !bruto.saldoConhecido;
  const devedores = quemDeve.map((c) => ({
    ...c,
    vencido: c.deve,
    risco: riscoDoCliente({
      atrasos: bruto.atrasoPorCliente.get(c.clienteId) ?? [],
      vencidoAgora: c.deve,
      diasDoMaisVelho: c.dias,
    }),
  }));

  // margem dos 90 dias aplicada à despesa mensal típica
  const m = bruto.margem90;
  const eq = m.faturamento > 0
    ? pontoDeEquilibrio({ faturamento: m.faturamento, custos: m.custos, despesasFixas: m.despesaMensal })
    : null;
  // mas o "falta" é contra o que foi vendido NESTE mês
  const equilibrio = eq && {
    ...eq,
    vendidoNoMes: cent(mes.faturamento),
    falta: cent(Math.max(0, eq.precisa - mes.faturamento)),
    passou: mes.faturamento >= eq.precisa,
    fatia: Math.min(100, Math.round((mes.faturamento / eq.precisa) * 100)),
  };

  const d = {
    fluxo,
    semSaldo,
    saldoInformadoEm: bruto.saldoInformadoEm,
    // fôlego só existe com saldo de verdade
    diasDeCaixa: semSaldo ? null : diasDeCaixa({ saldo: bruto.saldo, saidasSemanais: bruto.saidasSemanais }),
    concentracao: concentracao(bruto.porCliente),
    anomalia: anomalia(bruto.semanal),
    ritmo: porDiaDaSemana(bruto.vendasPorDia),
    teto: projecaoDoTeto({ acumulado: bruto.acumuladoAno, hoje, teto }),
    equilibrio,
    quemDeve: devedores,
    semanal: bruto.semanal,
  };
  d.acoes = acoes(d);
  return d;
}
