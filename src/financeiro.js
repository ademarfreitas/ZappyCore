/**
 * Financeiro: o dinheiro mês a mês, do jeito que um ERP mostra.
 *
 *   Contas        tudo do mês (entrou e saiu, pago ou não), com os três totais
 *   A pagar       o que vence no mês, mais o vencido de antes
 *   A receber     idem, do outro lado
 *   Fluxo de caixa  realizado do mês + previsto das próximas 12 semanas
 *   Extrato       o que MEXEU no dinheiro (baixado), em ordem, com saldo
 *   Livro caixa   o extrato fechado do mês, no formato de prestação de contas
 *
 * Só leitura. Quem formata é html-financeiro.js — os números daqui são os
 * mesmos do painel e dos relatórios, porque saem das mesmas colunas.
 */
import { consulta } from './banco.js';
import { decifra } from './cifra.js';
import { CATEGORIA } from './relatorios.js';
import { projecaoDeCaixa, diasDeCaixa } from './analise.js';
import { BAIXAS, MEXE_NO_CAIXA, SOMA_DO_CAIXA } from './caixa.js';

const n = (v) => Number(v ?? 0);
const cent = (v) => Math.round(n(v) * 100) / 100;
const dois = (x) => String(x).padStart(2, '0');

export const ABAS = [
  ['contas', 'Contas'], ['pagar', 'A pagar'], ['receber', 'A receber'],
  ['fluxo', 'Fluxo de caixa'], ['extrato', 'Extrato'], ['livro', 'Livro caixa'],
];

const NOME_MES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** 'AAAA-MM' → { de, ate, rotulo, anterior, proximo }. Mês inválido cai no de hoje. */
export function mesDe(texto, hoje) {
  const pedido = String(texto ?? '');
  const valido = /^(\d{4})-(0[1-9]|1[0-2])$/.test(pedido) && Number(pedido.slice(0, 4)) >= 2000 && Number(pedido.slice(0, 4)) <= 2999;
  const m = valido ? pedido : hoje.slice(0, 7);
  const [ano, mes] = m.split('-').map(Number);
  const ultimo = new Date(Date.UTC(ano, mes, 0)).getUTCDate();
  const passo = (k) => {
    const d = new Date(Date.UTC(ano, mes - 1 + k, 1));
    return `${d.getUTCFullYear()}-${dois(d.getUTCMonth() + 1)}`;
  };
  return {
    chave: m,
    de: `${m}-01`,
    ate: `${m}-${dois(ultimo)}`,
    rotulo: `${NOME_MES[mes - 1]} de ${ano}`,
    curto: `${NOME_MES[mes - 1].slice(0, 3).toUpperCase()}. DE ${ano}`,
    anterior: passo(-1),
    proximo: passo(1),
    ehFuturo: m > hoje.slice(0, 7),
  };
}

const LINHA = `
  m.id, m.tipo, m.valor, m.valor_baixado, m.situacao, m.categoria,
  m.data_fato::text AS data_fato, m.data_caixa::text AS data_caixa, m.baixado_em::text AS baixado_em,
  m.parcela_n, m.parcela_total, m.descricao_cifrada, m.descricao_chave,
  cl.nome AS cliente, f.nome AS fornecedor, v.numero AS venda, m.recorrente_id IS NOT NULL AS fixa,
  m.cliente_id, m.fornecedor_id`;

const JUNCOES = `
  FROM movimento m
  LEFT JOIN cliente cl ON cl.id = m.cliente_id
  LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
  LEFT JOIN venda v ON v.id = m.venda_id`;

/**
 * O mesmo, uma linha por PAGAMENTO (livro, migração 058): o extrato e o "entrou
 * hoje" mostram cada pagamento na data dele, com o valor dele — não o total
 * pago da conta na data do último.
 */
const LINHA_BAIXA = `${LINHA}, b.id AS baixa_id, b.valor AS pago_aqui, b.data::text AS pago_em`;
const JUNCOES_BAIXA = `
  FROM ${BAIXAS}
  LEFT JOIN cliente cl ON cl.id = m.cliente_id
  LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
  LEFT JOIN venda v ON v.id = m.venda_id`;

const monta = (x, hoje) => ({
  id: x.id,
  tipo: x.tipo,
  valor: cent(x.valor),
  pago: cent(x.pago_aqui ?? x.valor_baixado),
  aberto: cent(n(x.valor) - n(x.valor_baixado)),
  situacao: x.situacao,
  vencimento: x.data_caixa,
  data: x.data_fato,
  baixadoEm: x.pago_em ?? x.baixado_em,
  vencida: x.situacao === 'pendente' && x.data_caixa < hoje,
  parcela: x.parcela_total ? `${x.parcela_n}/${x.parcela_total}` : null,
  categoria: CATEGORIA[x.categoria] ?? x.categoria,
  categoriaId: x.categoria,
  descricao: x.descricao_cifrada ? decifra(x.descricao_cifrada, x.descricao_chave) : null,
  quem: x.cliente ?? x.fornecedor ?? null,
  cliente: x.cliente,
  clienteId: x.cliente_id,
  fornecedor: x.fornecedor,
  fornecedorId: x.fornecedor_id,
  venda: x.venda,
  fixa: x.fixa,
});

const somaSe = (l, f, k = 'valor') => cent(l.filter(f).reduce((s, x) => s + x[k], 0));

/**
 * Contas do mês: tudo que tem data no mês, dos dois lados. A data que manda é
 * a de caixa (vencimento) — é assim que o dono procura ("o que tem em
 * setembro").
 */
export async function contasDoMes(casaId, mes, hoje, filtro = {}) {
  const r = await consulta(
    `SELECT ${LINHA} ${JUNCOES}
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo <> 'transferencia'
        AND m.data_caixa BETWEEN $2::date AND $3::date
        AND ($4::text IS NULL OR m.tipo = $4)
        AND ($5::text IS NULL OR m.categoria = $5)
        AND ($6::text IS NULL OR m.situacao = $6)
      ORDER BY m.data_caixa, m.criado_em`,
    [casaId, mes.de, mes.ate, filtro.tipo ?? null, filtro.categoria ?? null, filtro.situacao ?? null]);
  const linhas = r.rows.map((x) => monta(x, hoje));
  return {
    linhas,
    total: {
      entradas: somaSe(linhas, (l) => l.tipo === 'entrada'),
      saidas: somaSe(linhas, (l) => l.tipo === 'saida'),
      resultado: cent(somaSe(linhas, (l) => l.tipo === 'entrada') - somaSe(linhas, (l) => l.tipo === 'saida')),
      quantasEntradas: linhas.filter((l) => l.tipo === 'entrada').length,
      quantasSaidas: linhas.filter((l) => l.tipo === 'saida').length,
      recebido: somaSe(linhas, (l) => l.tipo === 'entrada', 'pago'),
      pago: somaSe(linhas, (l) => l.tipo === 'saida', 'pago'),
      aReceber: somaSe(linhas, (l) => l.tipo === 'entrada' && l.aberto > 0, 'aberto'),
      aPagar: somaSe(linhas, (l) => l.tipo === 'saida' && l.aberto > 0, 'aberto'),
      vencidas: somaSe(linhas, (l) => l.vencida, 'aberto'),
    },
    categorias: [...new Set(linhas.map((l) => l.categoriaId))],
  };
}

/** A pagar (ou a receber) do mês: o que vence no mês + o vencido de antes. */
export async function contasEmAbertoDoMes(casaId, mes, hoje, tipo) {
  const r = await consulta(
    `SELECT ${LINHA} ${JUNCOES}
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = $3
        AND m.situacao = 'pendente' AND m.valor > m.valor_baixado
        AND m.data_caixa <= $2::date
      ORDER BY m.data_caixa`,
    [casaId, mes.ate, tipo]);
  const todas = r.rows.map((x) => monta(x, hoje));
  const doMes = todas.filter((l) => l.vencimento >= mes.de);
  const atrasadasDeAntes = todas.filter((l) => l.vencimento < mes.de);
  return {
    linhas: doMes,
    atrasadasDeAntes,
    total: {
      doMes: somaSe(doMes, () => true, 'aberto'),
      atrasado: somaSe(atrasadasDeAntes, () => true, 'aberto'),
      vencidoNoMes: somaSe(doMes, (l) => l.vencida, 'aberto'),
      contas: doMes.length,
    },
  };
}

/** O que mexeu no dinheiro, em ordem, com saldo acumulado no mês. */
export async function extratoDoMes(casaId, mes, hoje) {
  const [antes, dentro] = await Promise.all([
    consulta(
      `SELECT ${SOMA_DO_CAIXA} AS s FROM ${BAIXAS} WHERE ${MEXE_NO_CAIXA} AND b.data < $2::date`,
      [casaId, mes.de]),
    consulta(
      `SELECT ${LINHA_BAIXA} ${JUNCOES_BAIXA}
        WHERE ${MEXE_NO_CAIXA}
          AND b.data BETWEEN $2::date AND $3::date
        ORDER BY b.data, b.criado_em, m.criado_em`,
      [casaId, mes.de, mes.ate]),
  ]);
  const ajuste = n((await consulta('SELECT caixa_ajuste FROM casa WHERE id = $1', [casaId])).rows[0]?.caixa_ajuste);
  let saldo = cent(n(antes.rows[0].s) + ajuste);
  const abertura = saldo;
  const linhas = dentro.rows.map((x) => {
    const l = monta(x, hoje);
    saldo = cent(saldo + (l.tipo === 'entrada' ? l.pago : -l.pago));
    return { ...l, quando: l.baixadoEm, saldo };
  });
  return {
    abertura,
    linhas,
    total: {
      entrou: somaSe(linhas, (l) => l.tipo === 'entrada', 'pago'),
      saiu: somaSe(linhas, (l) => l.tipo === 'saida', 'pago'),
      fechamento: saldo,
      movimentos: linhas.length,
    },
  };
}

/** Livro caixa: o extrato do mês somado por dia — o que o contador pede. */
export async function livroCaixa(casaId, mes, hoje) {
  const e = await extratoDoMes(casaId, mes, hoje);
  const dias = new Map();
  for (const l of e.linhas) {
    const d = dias.get(l.quando) ?? { dia: l.quando, entradas: 0, saidas: 0, movimentos: 0, saldo: 0 };
    if (l.tipo === 'entrada') d.entradas = cent(d.entradas + l.pago); else d.saidas = cent(d.saidas + l.pago);
    d.movimentos++;
    d.saldo = l.saldo;
    dias.set(l.quando, d);
  }
  return { abertura: e.abertura, dias: [...dias.values()], total: e.total, linhas: e.linhas };
}

/**
 * Os horizontes do fluxo de caixa.
 *
 * "Hoje" existe porque é a pergunta que o dono faz de manhã — posso pagar
 * isto agora? — e nenhum relatório mensal responde. 30 dias é o padrão: é o
 * ciclo em que ele consegue agir (cobrar, adiar, negociar). 90 dias e as 13
 * semanas são planejamento.
 */
export const HORIZONTES = [
  ['hoje', 'Hoje', 1],
  ['7', '7 dias', 7],
  ['30', '30 dias', 30],
  ['90', '90 dias', 90],
  ['semanas', '12 semanas', 84],
];

const DIAS_DO_HORIZONTE = Object.fromEntries(HORIZONTES.map(([k, , d]) => [k, d]));
export const horizonteDe = (h) => (DIAS_DO_HORIZONTE[h] ? String(h) : '30');

const emDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/**
 * O caixa de hoje, do jeito que o dono pensa: com quanto o dia abriu, o que
 * já entrou e saiu, e com quanto ele fecha se todo mundo cumprir o combinado.
 *
 * `saldoAgora` é o dinheiro que existe neste momento — é o número que decide
 * se dá para pagar o fornecedor que está no telefone.
 */
function posicaoDoDia(saldoAgora, movimentosDeHoje, venceHoje, hoje) {
  const soma = (l, t, k) => cent(l.filter((x) => x.tipo === t).reduce((s, x) => s + x[k], 0));
  const entrou = soma(movimentosDeHoje, 'entrada', 'pago');
  const saiu = soma(movimentosDeHoje, 'saida', 'pago');
  const aindaEntra = soma(venceHoje, 'entrada', 'aberto');
  const aindaSai = soma(venceHoje, 'saida', 'aberto');
  const atrasadoSai = soma(venceHoje.filter((x) => x.vencimento < hoje), 'saida', 'aberto');
  return {
    hoje,
    abertura: cent(saldoAgora - entrou + saiu),
    entrou,
    saiu,
    saldoAgora,
    aindaEntra,
    aindaSai,
    atrasadoSai,
    fechamento: cent(saldoAgora + aindaEntra - aindaSai),
    movimentos: movimentosDeHoje,
    venceHoje,
  };
}

/**
 * Projeção dia a dia com saldo corrente.
 *
 * Duas regras que separam projeção de fantasia, as mesmas do painel:
 *   · conta A PAGAR vencida entra no primeiro dia — a dívida não sumiu;
 *   · conta A RECEBER vencida fica FORA — quem atrasou 40 dias não paga
 *     amanhã. Ela vai à parte, como o dinheiro que dá para ir buscar.
 */
function projecaoDiaria({ saldo, aReceber, aPagar, hoje, dias }) {
  const linhas = [];
  let corrente = cent(saldo);
  const atrasadoAPagar = cent(aPagar.filter((x) => x.data < hoje).reduce((s, x) => s + x.valor, 0));
  for (let i = 0; i < dias; i++) {
    const d = emDias(hoje, i);
    const soma = (l) => cent(l.filter((x) => x.data === d).reduce((s, x) => s + x.valor, 0));
    const entradas = soma(aReceber);
    const saidas = cent(soma(aPagar) + (i === 0 ? atrasadoAPagar : 0));
    corrente = cent(corrente + entradas - saidas);
    if (entradas || saidas || i === 0 || i === dias - 1) {
      linhas.push({ dia: d, entradas, saidas, saldo: corrente, negativo: corrente < 0, hoje: i === 0, vazio: !entradas && !saidas });
    }
  }
  // hoje e o último dia ficam sempre visíveis: são as duas âncoras da leitura
  // ("de onde parto" e "onde chego"), mesmo sem nada marcado neles.
  const ultimo = linhas.length ? linhas[linhas.length - 1].dia : null;
  const comMovimento = linhas.filter((l) => !l.vazio || l.hoje || l.dia === ultimo);
  const pior = linhas.reduce((m, l) => (m === null || l.saldo < m.saldo ? l : m), null);
  return {
    linhas,
    comMovimento,
    entraTotal: cent(linhas.reduce((s, l) => s + l.entradas, 0)),
    saiTotal: cent(linhas.reduce((s, l) => s + l.saidas, 0)),
    pior,
    primeiroNegativo: linhas.find((l) => l.negativo) ?? null,
    fim: linhas.length ? linhas[linhas.length - 1].saldo : cent(saldo),
    atrasadoAPagar,
  };
}

/**
 * Fluxo de caixa: onde o dinheiro está hoje, para onde vai no horizonte
 * escolhido e como foi nos últimos meses.
 *
 * A projeção de 12 semanas é a MESMA do painel (projecaoDeCaixa), de
 * propósito: dois números diferentes para a mesma pergunta destroem a
 * confiança no sistema inteiro.
 */
export async function fluxoDeCaixa(casaId, mes, hoje, horizonte = '30') {
  const h = horizonteDe(horizonte);
  const [meses, abertas, caixa] = await Promise.all([
    consulta(
      `SELECT to_char(b.data, 'YYYY-MM') AS mes,
              COALESCE(SUM(b.valor) FILTER (WHERE m.tipo = 'entrada'), 0) AS entrou,
              COALESCE(SUM(b.valor) FILTER (WHERE m.tipo = 'saida'), 0) AS saiu
         FROM ${BAIXAS}
        WHERE ${MEXE_NO_CAIXA} AND b.data > ($2::date - interval '12 months')
        GROUP BY 1 ORDER BY 1`, [casaId, mes.ate]),
    consulta(
      `SELECT tipo, data_caixa::text AS data, (valor - valor_baixado) AS valor
         FROM movimento
        WHERE casa_id = $1 AND bolso = 'negocio' AND cancelado_em IS NULL AND situacao = 'pendente'
          AND valor > valor_baixado`, [casaId]),
    consulta('SELECT caixa_ajuste, caixa_informado_em::date::text AS em FROM casa WHERE id = $1', [casaId]),
  ]);
  const [livroR, doDia, venceHojeR, semanaisR] = await Promise.all([
    consulta(
      `SELECT ${SOMA_DO_CAIXA} AS s FROM ${BAIXAS} WHERE ${MEXE_NO_CAIXA}`,
      [casaId]),
    // o que já bateu no caixa hoje — é o extrato do dia
    consulta(
      `SELECT ${LINHA_BAIXA} ${JUNCOES_BAIXA}
        WHERE ${MEXE_NO_CAIXA} AND b.data = $2::date
        ORDER BY b.criado_em`, [casaId, hoje]),
    // o que ainda vence hoje e continua em aberto — e a conta A PAGAR já vencida,
    // pela mesma regra da projeção (ela cai no primeiro dia): sem isso o "fecha o
    // dia com" e a linha de hoje da tabela davam dois números para o mesmo dia
    consulta(
      `SELECT ${LINHA} ${JUNCOES}
        WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo <> 'transferencia'
          AND m.situacao = 'pendente' AND m.valor > m.valor_baixado
          AND (m.data_caixa = $2::date OR (m.tipo = 'saida' AND m.data_caixa < $2::date))
        ORDER BY m.tipo DESC, m.valor DESC`, [casaId, hoje]),
    // saída semanal das últimas 12 semanas — a régua do fôlego de caixa
    consulta(
      `SELECT date_trunc('week', b.data) AS semana, COALESCE(SUM(b.valor), 0) AS saiu
         FROM ${BAIXAS}
        WHERE ${MEXE_NO_CAIXA} AND m.tipo = 'saida'
          AND b.data > ($2::date - interval '12 weeks') AND b.data <= $2::date
        GROUP BY 1 ORDER BY 1`, [casaId, hoje]),
  ]);
  const livro = n(livroR.rows[0].s);
  const ajuste = caixa.rows[0]?.caixa_ajuste;
  const saldoConhecido = ajuste !== null && ajuste !== undefined;
  const saldo = saldoConhecido ? cent(livro + n(ajuste)) : 0;
  const pend = abertas.rows.map((x) => ({ tipo: x.tipo, data: x.data, valor: cent(x.valor) }));
  const aReceber = pend.filter((x) => x.tipo === 'entrada' && x.data >= hoje).map((x) => ({ data: x.data, valor: x.valor }));
  const aPagar = pend.filter((x) => x.tipo === 'saida').map((x) => ({ data: x.data, valor: x.valor }));

  const projecao = projecaoDeCaixa({ saldoInicial: saldo, aReceber, aPagar, hoje });
  const diario = projecaoDiaria({ saldo, aReceber, aPagar, hoje, dias: DIAS_DO_HORIZONTE[h] });
  const posicao = posicaoDoDia(saldo, doDia.rows.map((x) => monta(x, hoje)), venceHojeR.rows.map((x) => monta(x, hoje)), hoje);
  const vencidoAReceber = cent(pend.filter((x) => x.tipo === 'entrada' && x.data < hoje).reduce((s, x) => s + x.valor, 0));

  // O pior dia do horizonte é o número que decide: é nele que falta dinheiro.
  // Junto vai o cenário de cobrança — se os atrasados entrarem, o buraco some?
  const pior = h === 'semanas' ? (projecao.menorSaldo ?? null) : diario.pior;
  const piorSaldo = pior ? pior.saldo : saldo;
  const folego = diasDeCaixa({ saldo, saidasSemanais: semanaisR.rows.map((x) => cent(x.saiu)) });

  return {
    horizonte: h,
    saldoConhecido,
    saldo,
    posicao,
    diario,
    projecao,
    realizado: meses.rows.map((x) => ({ mes: x.mes, entrou: cent(x.entrou), saiu: cent(x.saiu), resultado: cent(n(x.entrou) - n(x.saiu)) })),
    vencidoAReceber,
    indicadores: {
      folego,
      piorSaldo,
      piorQuando: pior ? (pior.dia ?? pior.inicio ?? null) : null,
      // quanto falta para o pior dia não furar: é a necessidade de caixa
      falta: piorSaldo < 0 ? cent(-piorSaldo) : 0,
      // o mesmo pior dia se a cobrança dos atrasados funcionar
      piorComCobranca: cent(piorSaldo + vencidoAReceber),
      cobrancaResolve: piorSaldo < 0 && cent(piorSaldo + vencidoAReceber) >= 0,
      entra: h === 'semanas' ? projecao.entraTotal : diario.entraTotal,
      sai: h === 'semanas' ? projecao.saiTotal : diario.saiTotal,
    },
  };
}

/** Um ponto de entrada para a aba pedida. */
export async function financeiro(aba, casaId, mes, hoje, filtro = {}) {
  switch (aba) {
    case 'pagar': return contasEmAbertoDoMes(casaId, mes, hoje, 'saida');
    case 'receber': return contasEmAbertoDoMes(casaId, mes, hoje, 'entrada');
    case 'fluxo': return fluxoDeCaixa(casaId, mes, hoje, filtro.horizonte);
    case 'extrato': return extratoDoMes(casaId, mes, hoje);
    case 'livro': return livroCaixa(casaId, mes, hoje);
    default: return contasDoMes(casaId, mes, hoje, filtro);
  }
}
