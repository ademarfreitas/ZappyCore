/**
 * As consultas que alimentam o painel.
 *
 * Todas devolvem estrutura completa com zeros quando não há dado — o painel
 * nasce funcionando com o banco vazio e vai enchendo sozinho.
 */
import { consulta } from './banco.js';
import { analisa } from './analise.js';
import { decifra } from './cifra.js';
import { LIVRO_DO_CAIXA } from './caixa.js';
import { ajustesDoPeriodo, ajustaResultado } from './cmv.js';

const num = (v) => Number(v ?? 0);
const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** Primeiro e último dia do mês de uma data 'AAAA-MM-DD'. */
export function mes(data) {
  const [a, m] = data.split('-').map(Number);
  const ultimo = new Date(Date.UTC(a, m, 0)).getUTCDate();
  const dois = (n) => String(n).padStart(2, '0');
  return { de: `${a}-${dois(m)}-01`, ate: `${a}-${dois(m)}-${dois(ultimo)}` };
}

export function mesAnterior(data) {
  const [a, m] = data.split('-').map(Number);
  return mes(m === 1 ? `${a - 1}-12-01` : `${a}-${String(m - 1).padStart(2, '0')}-01`);
}

/**
 * O mês a que um lançamento pertence no RESULTADO. Gasto parcelado (IPTU em
 * 10x, compra em 3x) conta no mês de cada parcela — como o dono sente no
 * bolso; antes as 10 parcelas caíam todas no mês da compra e o lucro do mês
 * despencava. Venda parcelada continua no mês da venda (é quando se vendeu).
 */
export const competencia = (m = 'm') =>
  `(CASE WHEN ${m}.tipo = 'saida' AND ${m}.parcela_total IS NOT NULL THEN ${m}.data_caixa ELSE ${m}.data_fato END)`;

/**
 * Faturamento, custos, despesas e resultado de um período.
 * A classificação vem da categoria — o usuário nunca separa custo de despesa.
 */
export async function resultado(casaId, de, ate, bolso = 'negocio') {
  const r = await consulta(
    `SELECT c.tipo_dre, COALESCE(SUM(m.valor), 0) AS total
       FROM movimento m
       JOIN categoria c ON c.id = m.categoria
      WHERE m.casa_id = $1 AND m.bolso = $2
        AND m.tipo <> 'transferencia'
        AND m.cancelado_em IS NULL
        AND ${competencia()} BETWEEN $3 AND $4
      GROUP BY c.tipo_dre`,
    [casaId, bolso, de, ate],
  );

  const por = Object.fromEntries(r.rows.map((x) => [x.tipo_dre, num(x.total)]));
  // negócio: CMV no lugar da compra de mercadoria e devolução deduzindo a receita (cmv.js)
  const aj = bolso === 'negocio'
    ? ajustaResultado({ faturamento: por.receita ?? 0, custos: por.custo ?? 0 }, (await ajustesDoPeriodo([casaId], de, ate)).porCasa[casaId])
    : { receitaBruta: por.receita ?? 0, receitaLiquida: por.receita ?? 0, devolucoes: 0, custos: por.custo ?? 0 };
  const faturamento = aj.receitaLiquida;
  const custos = aj.custos;
  const despesas = por.despesa ?? 0;
  const lucroBruto = faturamento - custos;
  const resultado = lucroBruto - despesas;

  return {
    // faturamento = receita líquida (já sem as devoluções do período)
    faturamento,
    receitaBruta: aj.receitaBruta,
    devolucoes: aj.devolucoes,
    custos,
    despesas,
    lucroBruto,
    resultado,
    // "de cada R$ 100 vendidos, sobraram R$ X" — mais claro que percentual
    sobraPorCem: faturamento > 0 ? Math.round((resultado / faturamento) * 100) : null,
  };
}

/** Os últimos N meses de resultado, para as barrinhas de tendência. */
export async function resultadoPorMes(casaId, ate, meses = 6, bolso = 'negocio') {
  const r = await consulta(
    `SELECT to_char(date_trunc('month', ${competencia()}), 'YYYY-MM') AS competencia,
            COALESCE(SUM(CASE WHEN c.tipo_dre = 'receita' THEN m.valor ELSE -m.valor END), 0) AS total
       FROM movimento m
       JOIN categoria c ON c.id = m.categoria
      WHERE m.casa_id = $1 AND m.bolso = $2
        AND m.tipo <> 'transferencia' AND m.cancelado_em IS NULL
        AND ${competencia()} >= (date_trunc('month', $3::date) - interval '${meses - 1} months')
        AND ${competencia()} < (date_trunc('month', $3::date) + interval '1 month')
      GROUP BY 1 ORDER BY 1`,
    [casaId, bolso, ate],
  );

  const achado = Object.fromEntries(r.rows.map((x) => [x.competencia, num(x.total)]));
  // negócio: os mesmos ajustes do resultado do mês (cmv.js), mês a mês
  if (bolso === 'negocio') {
    const [a0, m0] = ate.split('-').map(Number);
    const ini = new Date(Date.UTC(a0, m0 - meses, 1)).toISOString().slice(0, 10);
    const fim = new Date(Date.UTC(a0, m0, 0)).toISOString().slice(0, 10);
    const aj = (await ajustesDoPeriodo([casaId], ini, fim)).porCasa[casaId];
    for (const [k, x] of Object.entries(aj?.meses ?? {})) {
      const delta = x.valeTroca + x.abatimentos - x.devolucoes + (aj.controlaEstoque ? x.compraMercadoria - x.cmv : 0);
      achado[k] = cent((achado[k] ?? 0) + delta);
    }
  }
  const saida = [];
  const [a, m] = ate.split('-').map(Number);
  for (let i = meses - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(a, m - 1 - i, 1));
    const chave = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
    saida.push({ competencia: chave, total: achado[chave] ?? 0 });
  }
  return saida;
}

/** Contas em aberto: vencidas e a vencer, por sentido. */
export async function contas(casaId, ate, bolso = 'negocio') {
  const r = await consulta(
    `SELECT tipo, situacao_conta, COALESCE(SUM(saldo), 0) AS total, COUNT(*)::int AS quantas
       FROM conta
      WHERE casa_id = $1 AND bolso = $2 AND situacao <> 'baixado'
        AND cancelado_em IS NULL AND saldo > 0
        AND (situacao_conta = 'em_atraso' OR data_caixa <= $3)
      GROUP BY tipo, situacao_conta`,
    [casaId, bolso, ate],
  );

  const pega = (tipo, ...situacoes) =>
    r.rows
      .filter((x) => x.tipo === tipo && situacoes.includes(x.situacao_conta))
      .reduce((s, x) => s + num(x.total), 0);

  const vencidoReceber = pega('entrada', 'em_atraso');
  const aReceber = pega('entrada', 'a_vencer', 'vence_hoje');
  const vencidoPagar = pega('saida', 'em_atraso');
  const aPagar = pega('saida', 'a_vencer', 'vence_hoje');

  // Sem isto, quem vende em 3x só enxerga a primeira parcela: as outras duas
  // vencem depois da janela e sumiam de todas as telas.
  const tudo = await consulta(
    `SELECT tipo, COALESCE(SUM(saldo), 0) AS total
       FROM conta
      WHERE casa_id = $1 AND bolso = $2 AND situacao = 'pendente'
        AND cancelado_em IS NULL AND saldo > 0
      GROUP BY tipo`,
    [casaId, bolso],
  );
  const todo = (t) => Number(tudo.rows.find((x) => x.tipo === t)?.total ?? 0);

  return {
    vencidoReceber,
    aReceber,
    vencidoPagar,
    aPagar,
    sobraPrevista: aReceber + vencidoReceber - aPagar - vencidoPagar,
    // tudo o que existe em aberto, sem janela de data
    totalAReceber: todo('entrada'),
    totalAPagar: todo('saida'),
    // o que fica de fora dos 30 dias
    aReceberDepois: Math.max(0, todo('entrada') - (aReceber + vencidoReceber)),
  };
}

/** Quem está devendo, agrupado por cliente, do maior atraso para o menor. */
export async function devedores(casaId, limite = 10, bolso = 'negocio') {
  const r = await consulta(
    `SELECT COALESCE(cl.nome, 'Sem cliente') AS cliente,
            c.cliente_id,
            COALESCE(SUM(c.saldo), 0) AS deve,
            MAX(c.dias_atraso)::int    AS dias,
            COUNT(*)::int              AS contas
       FROM conta c
       LEFT JOIN cliente cl ON cl.id = c.cliente_id
      WHERE c.casa_id = $1 AND c.bolso = $2 AND c.tipo = 'entrada'
        AND c.situacao_conta = 'em_atraso' AND c.saldo > 0
      GROUP BY cl.nome, c.cliente_id
      ORDER BY dias DESC, deve DESC
      LIMIT $3`,
    [casaId, bolso, limite],
  );
  return r.rows.map((x) => ({
    cliente: x.cliente,
    clienteId: x.cliente_id,
    deve: num(x.deve),
    dias: x.dias,
    contas: x.contas,
    // a decisão, não a data: quem atrasou muito recebe ligação
    acao: x.dias > 30 ? 'ligar' : 'lembrar',
  }));
}

/**
 * O que vale mais a pena vender: quanto sobra de cada R$ 100.
 *
 * Só entra item com CUSTO conhecido. Sem custo, o lucro pareceria ser a receita
 * inteira e o painel afirmaria margem de 100% em tudo — margem errada é pior
 * que margem nenhuma, pelo mesmo motivo que saldo errado.
 * 'Venda' é o rótulo de quem vendeu sem dizer o produto: não é produto.
 */
export async function produtos(casaId, de, ate, limite = 5) {
  const r = await consulta(
    `SELECT vi.descricao,
            SUM(vi.quantidade)      AS quantidade,
            SUM(vi.total)           AS receita,
            SUM(vi.total - vi.custo) AS lucro
       FROM venda_item vi
       JOIN venda v ON v.id = vi.venda_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada'
        AND v.data BETWEEN $2 AND $3
        AND vi.custo_unitario > 0
        AND lower(vi.descricao) <> 'venda'
      GROUP BY vi.descricao
      HAVING SUM(vi.total) > 0
      ORDER BY SUM(vi.total - vi.custo) DESC
      LIMIT $4`,
    [casaId, de, ate, limite],
  );
  return r.rows.map((x) => ({
    nome: x.descricao,
    quantidade: num(x.quantidade),
    receita: num(x.receita),
    lucro: num(x.lucro),
    porCem: num(x.receita) > 0 ? Math.round((num(x.lucro) / num(x.receita)) * 100) : 0,
  }));
}

/** Faturamento do ano contra o teto do MEI, com projeção pela média recente. */
export async function teto(casaId, hoje, tetoAnual = 81000) {
  const ano = hoje.slice(0, 4);
  const r = await consulta(
    `SELECT COALESCE(SUM(m.valor), 0) AS total
       FROM movimento m
       JOIN categoria c ON c.id = m.categoria
      WHERE m.casa_id = $1 AND m.bolso = 'negocio'
        AND c.tipo_dre = 'receita' AND m.tipo <> 'transferencia'
        AND m.cancelado_em IS NULL
        AND m.data_fato BETWEEN $2 AND $3`,
    [casaId, `${ano}-01-01`, hoje],
  );

  const faturado = num(r.rows[0]?.total);
  const meses = Number(hoje.slice(5, 7));
  const media = meses > 0 ? faturado / meses : 0;
  const restante = Math.max(0, tetoAnual - faturado);

  let mesEstouro = null;
  if (media > 0 && faturado < tetoAnual) {
    const faltam = Math.ceil(restante / media);
    if (meses + faltam <= 12) mesEstouro = meses + faltam;
  }

  return {
    faturado,
    teto: tetoAnual,
    restante,
    usado: tetoAnual > 0 ? Math.min(100, Math.round((faturado / tetoAnual) * 1000) / 10) : 0,
    media: Math.round(media),
    mesEstouro,
    estourou: faturado >= tetoAnual,
  };
}

/** Quantas vendas e de quanto, em média — seção 2 da especificação. */
export async function vendas(casaId, de, ate) {
  const r = await consulta(
    `SELECT COUNT(*)::int AS quantas, COALESCE(SUM(total), 0) AS soma
       FROM venda
      WHERE casa_id = $1 AND status = 'confirmada' AND data BETWEEN $2 AND $3`,
    [casaId, de, ate],
  );
  const quantas = r.rows[0].quantas;
  const soma = num(r.rows[0].soma);
  return { quantas, soma, ticketMedio: quantas > 0 ? Math.round(soma / quantas) : 0 };
}

/** Contas que vencem nos próximos N dias — o alerta que dá tempo de agir. */
export async function proximasAVencer(casaId, hoje, dias = 7, bolso = 'negocio') {
  const ate = new Date(Date.parse(`${hoje}T12:00:00Z`) + dias * 86400000)
    .toISOString().slice(0, 10);
  const r = await consulta(
    `SELECT c.tipo, COALESCE(SUM(c.saldo), 0) AS total, COUNT(*)::int AS quantas
       FROM conta c
      WHERE c.casa_id = $1 AND c.bolso = $2 AND c.situacao = 'pendente'
        AND c.cancelado_em IS NULL AND c.saldo > 0
        AND c.data_caixa BETWEEN $3 AND $4
      GROUP BY c.tipo`,
    [casaId, bolso, hoje, ate],
  );
  const pega = (t) => r.rows.find((x) => x.tipo === t);
  return {
    dias,
    aPagar: num(pega('saida')?.total),
    contasAPagar: pega('saida')?.quantas ?? 0,
    aReceber: num(pega('entrada')?.total),
    contasAReceber: pega('entrada')?.quantas ?? 0,
  };
}

/**
 * A carteira de cobrança: por CLIENTE, não por título.
 *
 * Cobrança se manda para uma pessoa, não para uma nota. Quem deve três
 * parcelas recebe uma mensagem com o total, não três mensagens — e é por isso
 * que isto agrupa por cliente e soma.
 *
 * Dois grupos, com sentidos diferentes:
 *   · `vencidas`  — já passou do dia. Ordenadas por valor × tempo de atraso,
 *                   que é a ordem em que o dinheiro está mais em risco.
 *   · `aVencer`   — vence nos próximos `dias`. NÃO é alerta: é preparação.
 *                   Ordenadas pela data, porque a primeira a vencer é a
 *                   primeira a lembrar.
 *
 * Cliente sem nome fica de fora: não há para quem mandar mensagem.
 */
export async function paraCobrar(casaId, hoje, dias = 7, bolso = 'negocio') {
  const ate = new Date(Date.parse(`${hoje}T12:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);
  // Linha a linha, e não SUM por cliente: a mensagem de cobrança precisa dizer
  // DO QUE se trata. "Você me deve R$ 2.090" sem dizer de quê é o jeito mais
  // rápido de o cliente responder "que valor?" e a cobrança virar discussão.
  const r = await consulta(
    `SELECT cl.id AS cliente_id, cl.nome AS cliente, cl.telefone,
            m.data_caixa < $3::date        AS vencida,
            (m.valor - m.valor_baixado)    AS aberto,
            m.data_caixa::text             AS vencimento,
            m.parcela_n, m.parcela_total,
            m.categoria,
            m.descricao_cifrada, m.descricao_chave,
            v.numero      AS venda,
            v.data::text  AS data_venda,
            (SELECT string_agg(
                      CASE WHEN vi.descricao = 'Venda' THEN NULL
                           ELSE trim(to_char(vi.quantidade, 'FM999999990.###')) || ' ' || vi.descricao END,
                      ', ')
               FROM venda_item vi WHERE vi.venda_id = m.venda_id) AS itens
       FROM movimento m
       JOIN cliente cl ON cl.id = m.cliente_id
       LEFT JOIN venda v ON v.id = m.venda_id
      WHERE m.casa_id = $1 AND m.bolso = $2 AND m.tipo = 'entrada'
        AND m.situacao = 'pendente' AND m.cancelado_em IS NULL
        AND m.valor > m.valor_baixado AND m.data_caixa <= $4::date
      ORDER BY m.data_caixa, m.criado_em`,
    [casaId, bolso, hoje, ate],
  );
  const dia = (a, b) => Math.round((Date.parse(`${a}T12:00:00Z`) - Date.parse(`${b}T12:00:00Z`)) / 86400000);

  /** O que a conta é, em uma linha, para o CLIENTE entender — não para o dono. */
  const oQueE = (x) => {
    const desc = x.descricao_cifrada ? decifra(x.descricao_cifrada, x.descricao_chave) : null;
    const partes = [];
    if (x.venda) partes.push(`venda #${x.venda}${x.data_venda ? ` de ${x.data_venda.slice(8, 10)}/${x.data_venda.slice(5, 7)}` : ''}`);
    if (x.itens) partes.push(x.itens);
    else if (desc) partes.push(desc);
    if (x.parcela_total) partes.push(`parcela ${x.parcela_n}/${x.parcela_total}`);
    return partes.join(' · ') || null;
  };

  const porCliente = new Map();
  for (const x of r.rows) {
    const vencida = x.vencida;
    const chave = `${x.cliente_id}:${vencida ? 'v' : 'a'}`;
    const grupo = porCliente.get(chave) ?? {
      clienteId: x.cliente_id, cliente: x.cliente, telefone: x.telefone ?? null,
      vencida, total: 0, contas: 0, itens: [],
    };
    grupo.total = cent(grupo.total + num(x.aberto));
    grupo.contas += 1;
    grupo.itens.push({
      valor: cent(x.aberto),
      vencimento: x.vencimento,
      diasAtraso: vencida ? dia(hoje, x.vencimento) : 0,
      diasAteVencer: vencida ? 0 : dia(x.vencimento, hoje),
      venda: x.venda ?? null,
      oQueE: oQueE(x),
    });
    porCliente.set(chave, grupo);
  }
  // o primeiro item é o mais antigo (a consulta já vem ordenada por vencimento)
  const fecha = (g) => ({ ...g, vencimento: g.itens[0].vencimento, diasAtraso: g.itens[0].diasAtraso, diasAteVencer: g.itens[0].diasAteVencer });

  const todos = [...porCliente.values()].map(fecha);
  const vencidas = todos.filter((x) => x.vencida)
    .sort((a, b) => (b.total * (1 + b.diasAtraso / 30)) - (a.total * (1 + a.diasAtraso / 30)));
  const aVencer = todos.filter((x) => !x.vencida)
    .sort((a, b) => a.vencimento.localeCompare(b.vencimento) || b.total - a.total);
  return {
    dias,
    vencidas,
    aVencer,
    totalVencido: cent(vencidas.reduce((s, x) => s + x.total, 0)),
    totalAVencer: cent(aVencer.reduce((s, x) => s + x.total, 0)),
    // só conta quem pode ser cobrado: sem telefone importa para quem ATRASOU
    semTelefone: vencidas.filter((x) => !x.telefone).length,
  };
}

/** Períodos que o seletor oferece. */
export function periodo(codigo, hoje) {
  const [a, m] = hoje.split('-').map(Number);
  const dois = (n) => String(n).padStart(2, '0');
  const soma = (data, dias) =>
    new Date(Date.parse(`${data}T12:00:00Z`) + dias * 86400000).toISOString().slice(0, 10);

  switch (codigo) {
    case 'hoje':
      return { codigo, rotulo: 'hoje', de: hoje, ate: hoje, anterior: { de: soma(hoje, -1), ate: soma(hoje, -1) }, rotuloAnterior: 'ontem' };
    case 'semana':
      return { codigo, rotulo: 'últimos 7 dias', de: soma(hoje, -6), ate: hoje, anterior: { de: soma(hoje, -13), ate: soma(hoje, -7) }, rotuloAnterior: 'os 7 anteriores' };
    case 'mes-anterior': {
      const p = mesAnterior(hoje);
      const antes = mesAnterior(p.de);
      return { codigo, rotulo: 'mês passado', ...p, anterior: antes, rotuloAnterior: 'o mês antes dele' };
    }
    case 'ano':
      return { codigo, rotulo: `${a}`, de: `${a}-01-01`, ate: hoje, anterior: { de: `${a - 1}-01-01`, ate: `${a - 1}-12-31` }, rotuloAnterior: `${a - 1}` };
    default: {
      const p = mes(hoje);
      return { codigo: 'mes', rotulo: 'este mês', ...p, anterior: mesAnterior(hoje), rotuloAnterior: 'o mês passado', mesAtual: `${a}-${dois(m)}` };
    }
  }
}

/** Tudo que o painel precisa, numa ida só. */
export async function painel(casaId, hoje, tetoAnual = 81000, codigo = 'mes') {
  const p = periodo(codigo, hoje);
  const ate30 = new Date(Date.parse(`${hoje}T12:00:00Z`) + 30 * 86400000)
    .toISOString().slice(0, 10);

  const [agora, antes, tendencia, emAberto, quemDeve, maisVendidos, limite, quantidade, vencendo] =
    await Promise.all([
      resultado(casaId, p.de, p.ate),
      resultado(casaId, p.anterior.de, p.anterior.ate),
      resultadoPorMes(casaId, hoje),
      contas(casaId, ate30),
      devedores(casaId, 5),
      produtos(casaId, p.de, p.ate, 4),
      teto(casaId, hoje, tetoAnual),
      vendas(casaId, p.de, p.ate),
      proximasAVencer(casaId, hoje, 7),
    ]);

  // variação do faturamento contra o período anterior
  const variacao = antes.faturamento > 0
    ? Math.round(((agora.faturamento - antes.faturamento) / antes.faturamento) * 1000) / 10
    : null;

  // As medidas de análise olham sempre para o mês corrente e para frente,
  // qualquer que seja o período escolhido no seletor.
  const [bruto, doMes] = await Promise.all([
    analitico(casaId, hoje),
    codigo === 'mes' ? agora : resultado(casaId, mes(hoje).de, mes(hoje).ate),
  ]);
  const analise = analisa({ bruto, mes: doMes, quemDeve, hoje, teto: tetoAnual });

  return {
    hoje, periodo: p, atual: p, agora, antes, tendencia, emAberto,
    quemDeve, maisVendidos, limite, vendas: quantidade, vencendo, variacao,
    analise,
  };
}

// ------------------------------------------------------------- análise

const somaDias = (data, n) =>
  new Date(Date.parse(`${data}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/**
 * A matéria-prima das medidas de `analise.js`. Uma consulta por pergunta, em
 * paralelo; nenhuma conta é feita aqui — só leitura.
 */
export async function analitico(casaId, hoje, semanas = 13) {
  const ate = somaDias(hoje, semanas * 7);
  const de90 = somaDias(hoje, -90);

  const [saldo, agenda, queima, clientes, semanal, porDia, atrasos, margem, ano] = await Promise.all([
    // O que sobrou do que foi de fato pago e recebido. Usa valor_baixado, então
    // pagamento parcial conta pelo que entrou, não pelo valor da conta.
    consulta(
      `SELECT ${LIVRO_DO_CAIXA} AS livro, caixa_ajuste AS ajuste, caixa_informado_em::date::text AS informado_em
         FROM casa WHERE id = $1`,
      [casaId]),

    // Tudo em aberto até o fim da projeção — inclusive o vencido, que a
    // projeção joga na semana corrente.
    consulta(
      `SELECT tipo, data_caixa::text AS data, (valor - valor_baixado) AS valor
         FROM movimento
        WHERE casa_id = $1 AND bolso = 'negocio' AND situacao = 'pendente'
          AND cancelado_em IS NULL AND valor > valor_baixado AND data_caixa <= $2`,
      [casaId, ate]),

    // Saída por semana completa, últimas 12. Semana e não dia: dia tem zero
    // demais e a mediana de zeros não diz nada.
    consulta(
      `SELECT date_trunc('week', baixado_em)::date AS semana, SUM(valor) AS total
         FROM movimento
        WHERE casa_id = $1 AND bolso = 'negocio' AND tipo = 'saida' AND cancelado_em IS NULL
          AND baixado_em >= date_trunc('week', $2::date) - interval '12 weeks'
          AND baixado_em <  date_trunc('week', $2::date)
        GROUP BY 1`,
      [casaId, hoje]),

    // Receita por cliente em 90 dias. Venda sem cliente vem numa linha só,
    // marcada: entra no total, mas não disputa "maior cliente".
    consulta(
      `SELECT COALESCE(cl.nome, '') AS nome, cl.id IS NULL AS anonimo, SUM(v.total) AS valor
         FROM venda v LEFT JOIN cliente cl ON cl.id = v.cliente_id
        WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data > $2
        GROUP BY cl.nome, cl.id`,
      [casaId, de90]),

    // Faturamento das últimas 12 semanas COMPLETAS, com zero onde não vendeu.
    // A semana corrente fica de fora: comparar segunda-feira com semana cheia
    // dispararia "caiu 80%" toda segunda.
    consulta(
      `SELECT s::date::text AS semana, COALESCE(SUM(v.total), 0) AS valor
         FROM generate_series(date_trunc('week', $2::date) - interval '12 weeks',
                              date_trunc('week', $2::date) - interval '1 week',
                              interval '1 week') s
         LEFT JOIN venda v ON v.casa_id = $1 AND v.status = 'confirmada'
                          AND v.data >= s AND v.data < s + interval '1 week'
        GROUP BY s ORDER BY s`,
      [casaId, hoje]),

    consulta(
      `SELECT data::text AS data, SUM(total) AS valor FROM venda
        WHERE casa_id = $1 AND status = 'confirmada' AND data > $2
        GROUP BY data`,
      [casaId, de90]),

    // Atraso de cada pagamento a prazo já quitado. Só existe desde que
    // baixado_em passou a ser gravado (migração 006).
    consulta(
      `SELECT cliente_id, GREATEST(0, baixado_em - data_caixa)::int AS atraso
         FROM movimento
        WHERE casa_id = $1 AND tipo = 'entrada' AND cliente_id IS NOT NULL
          AND situacao = 'baixado' AND baixado_em IS NOT NULL AND data_caixa > data_fato`,
      [casaId]),

    // Margem e despesa fixa por mês, dos últimos 90 dias.
    consulta(
      `SELECT c.tipo_dre, SUM(m.valor) AS total,
              COUNT(DISTINCT date_trunc('month', m.data_fato)) AS meses
         FROM movimento m JOIN categoria c ON c.id = m.categoria
        WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.tipo <> 'transferencia'
          AND m.cancelado_em IS NULL AND m.data_fato > $2
        GROUP BY c.tipo_dre`,
      [casaId, de90]),

    consulta(
      `SELECT COALESCE(SUM(total), 0) AS s FROM venda
        WHERE casa_id = $1 AND status = 'confirmada' AND data >= date_trunc('year', $2::date)`,
      [casaId, hoje]),
  ]);

  const n = (v) => Number(v ?? 0);
  const porTipo = Object.fromEntries(margem.rows.map((x) => [x.tipo_dre, x]));
  const mesesDeDespesa = Math.max(1, n(porTipo.despesa?.meses));

  // histórico de atraso agrupado por cliente
  const atrasoPorCliente = new Map();
  for (const a of atrasos.rows) {
    if (!atrasoPorCliente.has(a.cliente_id)) atrasoPorCliente.set(a.cliente_id, []);
    atrasoPorCliente.get(a.cliente_id).push(a.atraso);
  }

  const s0 = saldo.rows[0];
  const conhecido = s0.ajuste !== null && s0.ajuste !== undefined;
  return {
    // Sem saldo informado, parte do zero e diz isso — nunca de um saldo inventado.
    saldo: conhecido ? n(s0.livro) + n(s0.ajuste) : 0,
    saldoConhecido: conhecido,
    saldoInformadoEm: s0.informado_em ?? null,
    aReceber: agenda.rows.filter((x) => x.tipo === 'entrada').map((x) => ({ data: x.data, valor: n(x.valor) })),
    aPagar: agenda.rows.filter((x) => x.tipo === 'saida').map((x) => ({ data: x.data, valor: n(x.valor) })),
    saidasSemanais: queima.rows.map((x) => n(x.total)),
    porCliente: clientes.rows.map((x) => ({ nome: x.nome, valor: n(x.valor), anonimo: x.anonimo })),
    semanal: semanal.rows.map((x) => ({ rotulo: x.semana, valor: n(x.valor) })),
    vendasPorDia: porDia.rows.map((x) => ({ data: x.data, valor: n(x.valor) })),
    atrasoPorCliente,
    margem90: {
      faturamento: n(porTipo.receita?.total),
      custos: n(porTipo.custo?.total),
      despesaMensal: n(porTipo.despesa?.total) / mesesDeDespesa,
    },
    acumuladoAno: n(ano.rows[0].s),
  };
}

/** "meu caixa tem 5.000": guarda o ajuste entre o que o dono diz e o livro. */
export async function informaCaixa(casaId, valor) {
  const r = await consulta(
    `UPDATE casa SET
        caixa_informado = $2,
        caixa_informado_em = now(),
        caixa_ajuste = $2 - ${LIVRO_DO_CAIXA}
      WHERE id = $1 RETURNING caixa_informado`,
    [casaId, valor]);
  return Number(r.rows[0]?.caixa_informado ?? valor);
}
