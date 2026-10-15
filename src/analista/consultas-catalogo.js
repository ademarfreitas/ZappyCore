/**
 * As consultas do catálogo do "Pergunte-me" que não cabiam nas ferramentas
 * originais: falta e cobertura de estoque, curva ABC, venda no prejuízo,
 * custo que subiu, grade (tamanho e cor), trocas, promoções, lojas e canais,
 * pontualidade e crédito dos clientes, quem paga à vista, frequência,
 * campanhas, contas atrasadas e fixas, aprovações, conciliação, DRE,
 * orçado × realizado, projeção do ano, turnos e operadores do PDV, serviços
 * e o lado fiscal (limite do MEI, imposto do mês, pendências do contador).
 *
 * SÓ LEITURA e sempre pela casa de quem pergunta. Cada função recebe o mesmo
 * `ctx` das ferramentas ({ casaId, hoje, plano, acesso }) e devolve dados
 * (JSON): o analista com IA usa direto (ferramentas.js) e as respostas sem IA
 * (respostas-catalogo.js) põem em texto. Uma conta só, dois jeitos de
 * responder.
 */
import { consulta, semAcentoSql } from '../banco.js';
import { relEstoque } from '../relatorios.js';
import { relatorioPdv } from '../pdv/relatorio.js';
import { anomaliasDoCaixa } from '../pdv/anomalias.js';
import { promocoesAtivas } from '../pdv/promocoes.js';
import { clientesComMedidas, rotuloForma, diasEntre, somaDias } from '../crm/metricas.js';
import { campanhasComRetorno } from '../crm/campanhas.js';
import { creditoDoCliente, score } from '../credito.js';
import { listaFixas } from '../fixas.js';
import { aprovacoesDaCasa } from '../aprovacoes.js';
import { pendentesComSugestao } from '../conciliacao.js';
import { dreGerencial } from '../gerencial.js';
import { orcadoRealizado } from '../orcamento-gerencial.js';
import { projecao12 } from '../projecao12.js';
import { relServicos } from '../servicos.js';
import { resumoDoAno, fechamentoDoMes } from '../contabil/apuracao.js';
import { MEI } from '../contabil/regras.js';
import { empresasDoGrupo } from '../empresas.js';
import { decifra } from '../cifra.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const pct = (parte, todo) => (Number(todo) ? Math.round((Number(parte) / Number(todo)) * 1000) / 10 : null);
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const SEM_VENDEDOR = '00000000-0000-0000-0000-000000000000';

/** Só as vendas que esta pessoa pode ver (perfil "só as próprias"). */
const filtroDeVendedor = (ctx, i) => (ctx.acesso.pode('vendas.ver') ? ['', []]
  : [` AND v.vendedor_id = $${i}`, [ctx.acesso.funcionarioId ?? SEM_VENDEDOR]]);

/** O período pedido, ou os últimos `dias` até hoje. */
const periodo = (ctx, a, dias = 30) => ({ de: a?.de ?? somaDias(ctx.hoje, -(dias - 1)), ate: a?.ate ?? ctx.hoje });

// ------------------------------------------------------------ estoque

/**
 * O que está ZERADO ou negativo agora: desde quando parou de mexer, quanto
 * vendia por dia antes e, por esse ritmo, quanto deixou de vender (estimativa,
 * marcada como tal). Mais quantos estão só abaixo do mínimo.
 */
export async function emFalta(ctx) {
  const r = await relEstoque(ctx.casaId, ctx.hoje);
  const falta = r.linhas.filter((l) => l.situacao === 'zerado' || l.situacao === 'negativo');
  const ritmo = falta.length ? (await consulta(
    `SELECT p.nome, COALESCE(sum(-e.quantidade) FILTER (WHERE e.tipo = 'saida' AND e.criado_em >= $2::date - 90), 0)::float AS saiu90,
            max(e.criado_em) FILTER (WHERE e.tipo = 'saida')::date::text AS ultima_saida
       FROM produto p LEFT JOIN estoque_movimento e ON e.produto_id = p.id
      WHERE p.casa_id = $1 AND p.ativo AND p.tipo = 'produto' AND p.estoque <= 0
      GROUP BY p.nome`, [ctx.casaId, ctx.hoje])).rows : [];
  const porNome = new Map(ritmo.map((x) => [x.nome, x]));
  const linhas = falta.map((l) => {
    const x = porNome.get(l.nome) ?? {};
    const desde = x.ultima_saida ?? l.mexido ?? null;
    const porDia = Number(x.saiu90 ?? 0) / 90;
    const dias = desde ? Math.max(0, diasEntre(desde, ctx.hoje)) : null;
    return {
      nome: l.nome, estoque: l.estoque, situacao: l.situacao, desde, dias_sem_estoque: dias,
      vendia_por_dia: Math.round(porDia * 100) / 100,
      deixou_de_vender_estimado: dias !== null && porDia > 0 && l.preco > 0 ? cent(dias * porDia * l.preco) : null,
    };
  }).sort((a, b) => (b.deixou_de_vender_estimado ?? 0) - (a.deixou_de_vender_estimado ?? 0) || a.nome.localeCompare(b.nome, 'pt-BR'));
  return {
    em_falta: linhas, total_em_falta: linhas.length,
    abaixo_do_minimo: r.linhas.filter((l) => l.situacao === 'baixo').length,
    deixou_de_vender_estimado: cent(linhas.reduce((s, l) => s + (l.deixou_de_vender_estimado ?? 0), 0)),
    observacao: 'deixou_de_vender_estimado = dias sem estoque × média vendida por dia nos últimos 90 dias × preço. É estimativa.',
  };
}

/** Para quantos dias dá o estoque de cada produto, no ritmo dos últimos 30 dias (os que acabam primeiro antes). */
export async function cobertura(ctx, a = {}) {
  const r = await relEstoque(ctx.casaId, ctx.hoje);
  const busca = semAcento(a.busca ?? '').replace(/s$/, '');
  let linhas = r.linhas.filter((l) => l.estoque > 0);
  if (busca) linhas = linhas.filter((l) => semAcento(l.nome).includes(busca));
  const comRitmo = linhas.filter((l) => l.diasDeEstoque !== null).sort((x, y) => x.diasDeEstoque - y.diasDeEstoque);
  return {
    busca: a.busca ?? null,
    produtos: comRitmo.slice(0, 30).map((l) => ({ nome: l.nome, estoque: l.estoque, vendeu_30_dias: l.saiu30, dias_de_estoque: l.diasDeEstoque, acaba_em: somaDias(ctx.hoje, l.diasDeEstoque) })),
    sem_venda_em_30_dias: linhas.filter((l) => l.diasDeEstoque === null).length,
    acabam_em_7_dias: comRitmo.filter((l) => l.diasDeEstoque <= 7).length,
    cobertura_mediana_dias: comRitmo.length ? comRitmo[Math.floor(comRitmo.length / 2)].diasDeEstoque : null,
  };
}

/** O custo médio de compra (o custo gravado na venda) que mais subiu: últimos 30 dias contra os 90 antes. */
export async function custoSubiu(ctx) {
  const r = (await consulta(
    `SELECT COALESCE(p.nome, i.descricao) AS nome,
            (sum(i.custo_unitario * i.quantidade) FILTER (WHERE v.data > $2::date - 30) / NULLIF(sum(i.quantidade) FILTER (WHERE v.data > $2::date - 30), 0))::float AS agora,
            (sum(i.custo_unitario * i.quantidade) FILTER (WHERE v.data <= $2::date - 30) / NULLIF(sum(i.quantidade) FILTER (WHERE v.data <= $2::date - 30), 0))::float AS antes
       FROM venda_item i JOIN venda v ON v.id = i.venda_id LEFT JOIN produto p ON p.id = i.produto_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data > $2::date - 120 AND i.custo_unitario > 0
      GROUP BY 1`, [ctx.casaId, ctx.hoje])).rows
    .filter((x) => x.agora && x.antes)
    .map((x) => ({ nome: x.nome, custo_antes: cent(x.antes), custo_agora: cent(x.agora), variacao_pct: pct(x.agora - x.antes, x.antes) }));
  return {
    subiram: r.filter((x) => x.variacao_pct > 0.5).sort((a, b) => b.variacao_pct - a.variacao_pct).slice(0, 15),
    cairam: r.filter((x) => x.variacao_pct < -0.5).sort((a, b) => a.variacao_pct - b.variacao_pct).slice(0, 5),
    produtos_comparados: r.length,
    observacao: 'Custo unitário gravado nas vendas: média dos últimos 30 dias contra os 90 dias anteriores.',
  };
}

// ------------------------------------------------------------ produtos e vendas

/** Curva ABC dos produtos pelo faturamento do período: A = 80% da venda, B = os próximos 15%, C = o resto. */
export async function curvaAbc(ctx, a = {}) {
  const { de, ate } = periodo(ctx, a, 90);
  const [fv, pv] = filtroDeVendedor(ctx, 4);
  const r = (await consulta(
    `SELECT COALESCE(p.nome, i.descricao) AS nome, sum(i.quantidade)::float AS quantidade, sum(i.total)::float AS faturamento
       FROM venda_item i JOIN venda v ON v.id = i.venda_id LEFT JOIN produto p ON p.id = i.produto_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3${fv}
      GROUP BY 1 HAVING sum(i.total) > 0 ORDER BY 3 DESC`, [ctx.casaId, de, ate, ...pv])).rows;
  const total = r.reduce((s, x) => s + x.faturamento, 0);
  let acum = 0;
  const linhas = r.map((x) => {
    const antes = acum;
    acum += x.faturamento;
    const classe = total && antes / total < 0.8 ? 'A' : total && antes / total < 0.95 ? 'B' : 'C';
    return { nome: x.nome, quantidade: x.quantidade, faturamento: cent(x.faturamento), participacao_pct: pct(x.faturamento, total), acumulado_pct: pct(acum, total), classe };
  });
  const da = (c) => linhas.filter((l) => l.classe === c);
  return {
    de, ate, faturamento: cent(total), produtos: linhas.length,
    classes: ['A', 'B', 'C'].map((c) => ({ classe: c, produtos: da(c).length, faturamento: cent(da(c).reduce((s, l) => s + l.faturamento, 0)) })),
    classe_a: da('A').slice(0, 20), classe_c_exemplos: da('C').slice(-10),
  };
}

/** Itens vendidos abaixo do custo no período (preço líquido de desconto menor que o custo gravado). */
export async function vendidosNoPrejuizo(ctx, a = {}) {
  const { de, ate } = periodo(ctx, a, 30);
  const [fv, pv] = filtroDeVendedor(ctx, 4);
  const r = (await consulta(
    `SELECT COALESCE(p.nome, i.descricao) AS nome, count(DISTINCT v.id)::int AS vendas, sum(i.quantidade)::float AS quantidade,
            sum(i.total)::float AS vendido, sum(i.custo)::float AS custo, (sum(i.total) / NULLIF(sum(i.quantidade), 0))::float AS preco_medio,
            (sum(i.custo) / NULLIF(sum(i.quantidade), 0))::float AS custo_medio
       FROM venda_item i JOIN venda v ON v.id = i.venda_id LEFT JOIN produto p ON p.id = i.produto_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3${fv}
        AND i.custo_unitario > 0 AND i.total < i.custo
      GROUP BY 1 ORDER BY sum(i.custo) - sum(i.total) DESC LIMIT 20`, [ctx.casaId, de, ate, ...pv])).rows
    .map((x) => ({ nome: x.nome, vendas: x.vendas, quantidade: x.quantidade, vendido: cent(x.vendido), custo: cent(x.custo), prejuizo: cent(x.custo - x.vendido), preco_medio: cent(x.preco_medio), custo_medio: cent(x.custo_medio) }));
  const cadastro = (await consulta(
    `SELECT nome, preco::float AS preco, custo::float AS custo FROM produto
      WHERE casa_id = $1 AND ativo AND custo > 0 AND preco > 0 AND preco < custo ORDER BY custo - preco DESC LIMIT 10`, [ctx.casaId])).rows;
  return { de, ate, itens: r, prejuizo_total: cent(r.reduce((s, x) => s + x.prejuizo, 0)),
    cadastrados_com_preco_abaixo_do_custo: cadastro.map((x) => ({ nome: x.nome, preco: cent(x.preco), custo: cent(x.custo) })) };
}

/** Vendas por variação da grade (Tamanho, Cor…): o que mais sai em cada eixo e o que está zerado. */
export async function vendasPorGrade(ctx, a = {}) {
  const { de, ate } = periodo(ctx, a, 30);
  const [fv, pv] = filtroDeVendedor(ctx, 4);
  const r = (await consulta(
    `SELECT g.nome AS modelo, at.key AS eixo, at.value AS valor, sum(i.quantidade)::float AS quantidade, sum(i.total)::float AS faturamento
       FROM venda_item i JOIN venda v ON v.id = i.venda_id JOIN produto p ON p.id = i.produto_id
       JOIN produto_grade g ON g.id = p.grade_id, jsonb_each_text(p.atributos) at
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3${fv}
      GROUP BY 1, 2, 3 ORDER BY 2, 4 DESC`, [ctx.casaId, de, ate, ...pv])).rows;
  const zerados = (await consulta(
    `SELECT g.nome AS modelo, p.atributos, p.estoque::float AS estoque FROM produto p JOIN produto_grade g ON g.id = p.grade_id
      WHERE p.casa_id = $1 AND p.ativo AND p.estoque <= 0 ORDER BY g.nome LIMIT 30`, [ctx.casaId])).rows;
  const grades = Number((await consulta('SELECT count(*)::int AS n FROM produto_grade WHERE casa_id = $1', [ctx.casaId])).rows[0].n);
  const eixos = {};
  for (const x of r) {
    const e = (eixos[x.eixo] ??= {});
    const k = (e[x.valor] ??= { valor: x.valor, quantidade: 0, faturamento: 0 });
    k.quantidade += x.quantidade; k.faturamento = cent(k.faturamento + x.faturamento);
  }
  return {
    de, ate, grades_cadastradas: grades,
    por_eixo: Object.entries(eixos).map(([eixo, v]) => ({ eixo, valores: Object.values(v).sort((x, y) => y.quantidade - x.quantidade) })),
    por_modelo: r.slice(0, 40).map((x) => ({ modelo: x.modelo, eixo: x.eixo, valor: x.valor, quantidade: x.quantidade, faturamento: cent(x.faturamento) })),
    variacoes_zeradas: zerados.map((x) => ({ modelo: x.modelo, variacao: Object.values(x.atributos ?? {}).join(' / '), estoque: x.estoque })),
  };
}

/** Trocas e devoluções do período: quantas, valor, como devolveu, motivos e o que mais volta. */
export async function devolucoes(ctx, a = {}) {
  const { de, ate } = periodo(ctx, a, 30);
  const p = [ctx.casaId, de, ate];
  const quando = `(d.criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3`;
  const [tot, forma, motivo, itens, vendas] = await Promise.all([
    consulta(`SELECT count(*)::int AS n, COALESCE(sum(valor), 0)::float AS valor FROM devolucao d WHERE d.casa_id = $1 AND ${quando}`, p),
    consulta(`SELECT reembolso, count(*)::int AS n, sum(valor)::float AS valor FROM devolucao d WHERE d.casa_id = $1 AND ${quando} GROUP BY 1 ORDER BY 3 DESC`, p),
    consulta(`SELECT COALESCE(NULLIF(trim(motivo), ''), 'sem motivo') AS motivo, count(*)::int AS n FROM devolucao d WHERE d.casa_id = $1 AND ${quando} GROUP BY 1 ORDER BY 2 DESC LIMIT 5`, p),
    consulta(`SELECT COALESCE(pr.nome, i.descricao) AS nome, count(DISTINCT d.id)::int AS vezes FROM devolucao d
                JOIN venda_item i ON i.venda_id = d.venda_id LEFT JOIN produto pr ON pr.id = i.produto_id
               WHERE d.casa_id = $1 AND ${quando} GROUP BY 1 ORDER BY 2 DESC LIMIT 5`, p),
    consulta(`SELECT COALESCE(sum(total), 0)::float AS total FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data BETWEEN $2 AND $3`, p),
  ]);
  const t = tot.rows[0];
  return { de, ate, devolucoes: t.n, valor: cent(t.valor), pct_das_vendas: pct(t.valor, vendas.rows[0].total),
    por_reembolso: forma.rows.map((x) => ({ como: x.reembolso === 'vale' ? 'vale-troca' : rotuloForma(x.reembolso), n: x.n, valor: cent(x.valor) })),
    motivos: motivo.rows, produtos_das_vendas_devolvidas: itens.rows };
}

/** Promoções: as ativas hoje e quanto cada uma vendeu e descontou no período. */
export async function promocoes(ctx, a = {}) {
  const { de, ate } = periodo(ctx, a, 30);
  const [ativas, r] = await Promise.all([
    promocoesAtivas(ctx.casaId, ctx.hoje).catch(() => []),
    consulta(`SELECT pr.nome, count(DISTINCT v.id)::int AS vendas, sum(i.quantidade)::float AS quantidade,
                     sum(i.desconto_promocao)::float AS desconto, sum(i.total)::float AS vendido
                FROM venda_item i JOIN venda v ON v.id = i.venda_id JOIN promocao pr ON pr.id = i.promocao_id
               WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3
               GROUP BY pr.nome ORDER BY 5 DESC`, [ctx.casaId, de, ate]),
  ]);
  return { de, ate,
    ativas_hoje: ativas.map((x) => ({ nome: x.nome, tipo: x.tipo, percentual: x.percentual ? Number(x.percentual) : null, fim: x.fim ? String(x.fim).slice(0, 10) : null })),
    resultado: r.rows.map((x) => ({ nome: x.nome, vendas: x.vendas, quantidade: x.quantidade, vendido: cent(x.vendido), desconto_dado: cent(x.desconto) })) };
}

/** As lojas do grupo lado a lado no mês (a matriz e as filiais). */
export async function vendasPorLoja(ctx) {
  const raiz = (await consulta('SELECT COALESCE(matriz_id, id) AS raiz FROM casa WHERE id = $1', [ctx.casaId])).rows[0]?.raiz ?? ctx.casaId;
  const l = await empresasDoGrupo(raiz, ctx.hoje);
  const total = l.reduce((s, x) => s + x.vendas_mes, 0);
  return { mes: ctx.hoje.slice(0, 7), lojas: l.map((x) => ({ nome: x.nome, principal: x.principal, vendas_no_mes: cent(x.vendas_mes), quantidade_de_vendas: x.qtd_vendas,
    participacao_pct: pct(x.vendas_mes, total), ticket_medio: x.qtd_vendas ? cent(x.vendas_mes / x.qtd_vendas) : 0, a_receber: cent(x.a_receber) })).sort((a, b) => b.vendas_no_mes - a.vendas_no_mes),
  total: cent(total) };
}

/** De onde vieram as vendas: balcão (PDV), orçamento ou WhatsApp/painel. */
export async function vendasPorCanal(ctx, a = {}) {
  const { de, ate } = periodo(ctx, a, 30);
  const [fv, pv] = filtroDeVendedor(ctx, 4);
  const r = (await consulta(
    `SELECT CASE WHEN v.caixa_sessao_id IS NOT NULL THEN 'Balcão (PDV)' WHEN v.proposta_id IS NOT NULL THEN 'Orçamento aprovado' ELSE 'WhatsApp e painel' END AS canal,
            count(*)::int AS vendas, sum(v.total)::float AS faturamento
       FROM venda v WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3${fv}
      GROUP BY 1 ORDER BY 3 DESC`, [ctx.casaId, de, ate, ...pv])).rows;
  const total = r.reduce((s, x) => s + x.faturamento, 0);
  return { de, ate, canais: r.map((x) => ({ canal: x.canal, vendas: x.vendas, faturamento: cent(x.faturamento), participacao_pct: pct(x.faturamento, total), ticket_medio: x.vendas ? cent(x.faturamento / x.vendas) : 0 })) };
}

// ------------------------------------------------------------ clientes

/**
 * Pontualidade de cada cliente que já comprou a prazo (12 meses): contas
 * pagas, quantas em dia, atraso médio, vencido agora e a nota (A a D) do
 * crédito. Os bons pagadores e os piores numa consulta só.
 */
export async function pagadores(ctx) {
  const r = (await consulta(
    `SELECT cl.nome, cl.limite_credito::float AS limite,
            COUNT(*) FILTER (WHERE m.situacao = 'baixado')::int AS pagas,
            COUNT(*) FILTER (WHERE m.situacao = 'baixado' AND COALESCE(m.baixado_em, m.data_caixa) <= m.data_caixa)::int AS em_dia,
            COALESCE(AVG(GREATEST(0, COALESCE(m.baixado_em, m.data_caixa) - m.data_caixa)) FILTER (WHERE m.situacao = 'baixado'), 0)::float AS atraso_medio,
            COUNT(*) FILTER (WHERE m.situacao = 'pendente' AND m.data_caixa < $2::date)::int AS vencidas,
            COALESCE(SUM(m.valor - COALESCE(m.valor_baixado, 0)) FILTER (WHERE m.situacao = 'pendente' AND m.data_caixa < $2::date), 0)::float AS vencido,
            COALESCE(SUM(m.valor - COALESCE(m.valor_baixado, 0)) FILTER (WHERE m.situacao = 'pendente'), 0)::float AS em_aberto,
            COALESCE(MAX($2::date - m.data_caixa) FILTER (WHERE m.situacao = 'pendente' AND m.data_caixa < $2::date), 0)::int AS maior_atraso,
            COALESCE(SUM(m.valor) FILTER (WHERE m.situacao = 'baixado'), 0)::float AS pago
       FROM movimento m JOIN cliente cl ON cl.id = m.cliente_id
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'entrada'
        AND m.data_caixa > m.data_fato AND m.data_caixa >= $2::date - 365
      GROUP BY cl.id, cl.nome, cl.limite_credito`, [ctx.casaId, ctx.hoje])).rows;
  const linhas = r.map((x) => {
    const s = score({ pagas: x.pagas, emDia: x.em_dia, diasMedioAtraso: x.atraso_medio, vencidasAbertas: x.vencidas, maiorAtrasoAberto: x.maior_atraso });
    return { nome: x.nome, nota: s.nota, leitura: s.texto, contas_pagas: x.pagas, pagas_em_dia: x.em_dia, pct_em_dia: pct(x.em_dia, x.pagas),
      atraso_medio_dias: Math.round(x.atraso_medio), vencidas_agora: x.vencidas, vencido: cent(x.vencido), maior_atraso_dias: x.maior_atraso,
      em_aberto: cent(x.em_aberto), pago_12_meses: cent(x.pago), limite: x.limite === null ? null : cent(x.limite),
      estourou_limite: x.limite !== null && x.em_aberto > x.limite };
  });
  const bons = linhas.filter((x) => x.nota === 'A' && x.contas_pagas >= 2).sort((a, b) => b.contas_pagas - a.contas_pagas || b.pago_12_meses - a.pago_12_meses);
  // o ranking de inadimplência: vencido agora primeiro; depois quem mais atrasa
  const piores = linhas.filter((x) => x.vencido > 0 || x.nota === 'C' || x.nota === 'D')
    .sort((a, b) => b.vencido - a.vencido || b.maior_atraso_dias - a.maior_atraso_dias || b.atraso_medio_dias - a.atraso_medio_dias);
  return { clientes_a_prazo: linhas.length, bons_pagadores: bons.slice(0, 15), mais_inadimplentes: piores.slice(0, 15),
    estouraram_o_limite: linhas.filter((x) => x.estourou_limite), observacao: 'Contas a prazo dos últimos 12 meses. Nota: A paga em dia; B atrasos pequenos; C atrasa com frequência; D risco alto.' };
}

/** A situação de crédito de UM cliente (limite, em aberto, disponível, nota), pelo nome. */
export async function creditoDe(ctx, a = {}) {
  const nome = String(a.busca ?? '').trim();
  if (!nome) return { erro: 'Diga o nome do cliente.' };
  const achados = (await consulta(
    `SELECT id, nome FROM cliente cl WHERE casa_id = $1 AND ${semAcentoSql('cl.nome')} LIKE '%' || ${semAcentoSql('$2')} || '%' ORDER BY length(nome) LIMIT 5`,
    [ctx.casaId, nome.replace(/[\\%_]/g, '\\$&')])).rows;
  const exato = achados.find((x) => semAcento(x.nome) === semAcento(nome)) ?? (achados.length === 1 ? achados[0] : null);
  if (!exato) return achados.length ? { parecidos: achados.map((x) => x.nome) } : { nao_achei: nome };
  const c = await creditoDoCliente(ctx.casaId, exato.id, ctx.hoje);
  return { cliente: exato.nome, ...c };
}

/** Quem paga à vista (dinheiro, Pix, cartão) e quem compra a prazo ou fiado, por cliente. */
export async function clientesAVista(ctx, a = {}) {
  const { de, ate } = periodo(ctx, a, 365);
  const [fv, pv] = filtroDeVendedor(ctx, 4);
  const r = (await consulta(
    `SELECT nome, count(*)::int AS compras, count(*) FILTER (WHERE NOT prazo)::int AS a_vista, sum(total)::float AS total,
            COALESCE(sum(total) FILTER (WHERE NOT prazo), 0)::float AS total_a_vista
       FROM (
         SELECT cl.nome, v.total,
                COALESCE((SELECT bool_or(m.data_caixa > v.data OR m.situacao = 'pendente') FROM movimento m WHERE m.venda_id = v.id AND m.cancelado_em IS NULL AND m.tipo = 'entrada'), false)
                OR COALESCE(lower(v.forma_pagamento), '') ~ '(prazo|fiado|caderneta|crediario|boleto|parcel)'
                OR EXISTS (SELECT 1 FROM venda_pagamento vp WHERE vp.venda_id = v.id AND vp.forma IN ('caderneta', 'boleto')) AS prazo
           FROM venda v JOIN cliente cl ON cl.id = v.cliente_id
          WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3${fv}) x
      GROUP BY nome`, [ctx.casaId, de, ate, ...pv])).rows
    .map((x) => ({ nome: x.nome, compras: x.compras, compras_a_vista: x.a_vista, pct_a_vista: pct(x.a_vista, x.compras), total: cent(x.total), total_a_vista: cent(x.total_a_vista) }));
  const sempre = r.filter((x) => x.compras_a_vista === x.compras).sort((a, b) => b.total - a.total);
  const prazo = r.filter((x) => x.compras_a_vista < x.compras).sort((a, b) => (a.pct_a_vista ?? 0) - (b.pct_a_vista ?? 0) || b.total - a.total);
  const vendas = r.reduce((s, x) => s + x.total, 0), vista = r.reduce((s, x) => s + x.total_a_vista, 0);
  return { de, ate, clientes: r.length, so_a_vista: sempre.slice(0, 15), total_so_a_vista: sempre.length, compram_a_prazo: prazo.slice(0, 15),
    total_a_prazo: prazo.length, pct_do_faturamento_a_vista: pct(vista, vendas),
    observacao: 'À vista = pago na hora (dinheiro, Pix, débito ou cartão). A prazo = fiado, caderneta, boleto ou conta para depois.' };
}

/** Quem compra com mais frequência: o ritmo (dias entre compras) de cada cliente. */
export async function frequencia(ctx) {
  const { clientes, ritmoLoja } = await clientesComMedidas(ctx.casaId, ctx.hoje);
  const comRitmo = clientes.filter((c) => c.ritmo && c.compras >= 3).sort((a, b) => a.ritmo - b.ritmo || b.compras - a.compras);
  return {
    ritmo_tipico_da_loja_dias: ritmoLoja,
    mais_frequentes: comRitmo.slice(0, 15).map((c) => ({ nome: c.nome, compra_a_cada_dias: c.ritmo, compras: c.compras, ultima_compra: c.ultima, dias_sem_comprar: c.parado, proxima_esperada: c.proxima })),
    toda_semana: comRitmo.filter((c) => c.ritmo <= 7).length,
    todo_mes: comRitmo.filter((c) => c.ritmo <= 31).length,
  };
}

/** Campanhas pelo WhatsApp e o retorno: quantos receberam, quantos compraram depois e quanto. */
export async function campanhas(ctx) {
  const r = await campanhasComRetorno(ctx.casaId);
  return { campanhas: r.slice(0, 15).map((c) => ({ numero: c.numero, nome: c.nome, criada: String(c.criado_em ?? '').slice(0, 10), enviados: c.enviados,
    compraram: c.compraram, retorno_pct: pct(c.compraram, c.enviados), vendido: cent(c.vendido) })) };
}

// ------------------------------------------------------------ financeiro

/** Contas A PAGAR vencidas e ainda em aberto. */
export async function contasAtrasadas(ctx) {
  const r = (await consulta(
    `SELECT m.data_caixa::text AS vencimento, ($2::date - m.data_caixa)::int AS dias, (m.valor - m.valor_baixado)::float AS valor,
            f.nome AS fornecedor, m.descricao_cifrada, m.descricao_chave, m.categoria
       FROM movimento m LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = 'saida'
        AND m.situacao = 'pendente' AND m.valor > m.valor_baixado AND m.data_caixa < $2::date
        AND NOT COALESCE(m.auto_liquida, false)  -- taxa da maquininha baixa sozinha: não é conta atrasada
      ORDER BY m.data_caixa`, [ctx.casaId, ctx.hoje])).rows
    .map((x) => ({ vencimento: x.vencimento, dias_de_atraso: x.dias, valor: cent(x.valor), fornecedor: x.fornecedor,
      descricao: x.descricao_cifrada ? decifra(x.descricao_cifrada, x.descricao_chave) : x.categoria }));
  return { contas: r, total: cent(r.reduce((s, x) => s + x.valor, 0)) };
}

/** As contas fixas (aluguel, internet…): valor, dia e a próxima. */
export async function contasFixas(ctx) {
  const l = await listaFixas(ctx.casaId, ctx.hoje);
  const saida = l.filter((x) => x.tipo === 'saida'), entrada = l.filter((x) => x.tipo === 'entrada');
  const um = (x) => ({ descricao: x.descricao ?? x.rotulo, valor: cent(x.valor), dia: x.dia, proxima: x.proxima, fornecedor: x.fornecedor, cliente: x.cliente });
  return { a_pagar: saida.map(um), total_a_pagar_por_mes: cent(saida.reduce((s, x) => s + x.valor, 0)),
    a_receber: entrada.map(um), total_a_receber_por_mes: cent(entrada.reduce((s, x) => s + x.valor, 0)) };
}

/** Pedidos de aprovação esperando decisão (pagamento alto, desconto, cancelamento de nota…). */
export async function aprovacoes(ctx) {
  const l = await aprovacoesDaCasa(ctx.casaId, { pendentes: true, limite: 30 });
  const pend = l.filter((x) => x.situacao === 'pendente');
  return { pendentes: pend.map((x) => ({ numero: x.numero, tipo: x.tipo, descricao: x.descricao, valor: x.valor === null ? null : cent(x.valor),
    pedida_por: x.pedida_por_nome, pedida_em: String(x.criada_em ?? '').slice(0, 10) })) };
}

/** Extrato importado: o que falta conciliar e quantas linhas já têm sugestão. */
export async function conciliacao(ctx) {
  const r = await pendentesComSugestao(ctx.casaId, { limite: 200 });
  return { linhas_pendentes: r.linhas.length, com_sugestao: r.linhas.filter((x) => x.sugestao).length,
    valor_pendente_entradas: cent(r.linhas.filter((x) => x.valor > 0).reduce((s, x) => s + x.valor, 0)),
    valor_pendente_saidas: cent(r.linhas.filter((x) => x.valor < 0).reduce((s, x) => s - x.valor, 0)),
    por_situacao: r.resumo, mais_antigas: r.linhas.slice(0, 5).map((x) => ({ data: x.data, valor: cent(x.valor), memo: x.memo })) };
}

/** DRE gerencial do período (mes, mes-anterior, ano…) com o ponto de equilíbrio. */
export async function dre(ctx, a = {}) {
  const codigo = ['mes', 'mes-anterior', 'ano', 'trimestre'].includes(a.periodo) ? a.periodo : 'mes';
  const r = await dreGerencial(ctx.casaId, ctx.hoje, { codigo });
  const d = r.atual;
  const um = (x) => ({ receita_bruta: x.receitaBruta, deducoes: x.deducoes, receita_liquida: x.receitaLiquida, custos_variaveis: x.custosVariaveis,
    margem_contribuicao: x.margemContribuicao, margem_contribuicao_pct: x.margemContribuicaoPct, despesas_fixas: x.despesasFixas,
    ebitda: x.ebitda, financeiro: x.financeiro, resultado: x.resultado, resultado_pct: x.resultadoPct, ponto_de_equilibrio: x.pontoEquilibrio });
  return { periodo: r.periodo, atual: um(d), anterior: r.anterior ? um(r.anterior) : null };
}

/** Orçado × realizado do mês (ou do ano até agora): o que estourou. */
export async function orcado(ctx, a = {}) {
  const ano = Number(ctx.hoje.slice(0, 4)), mes = Number(ctx.hoje.slice(5, 7));
  const r = await orcadoRealizado(ctx.casaId, ano, { mes, acumulado: !!a.acumulado });
  return { ano, mes, acumulado: !!a.acumulado, tem_orcamento: r.temOrcamento, grupos: r.grupos, resultado: r.resultado,
    estouradas: r.estouradas.map((l) => ({ categoria: l.rotulo, orcado: l.orcado, realizado: l.realizado, desvio: l.desvio, desvio_pct: l.desvioPct })) };
}

/** Como o ano deve fechar: o realizado até o mês passado e a projeção (histórico + sazonalidade) até dezembro. */
export async function projecaoDoAno(ctx) {
  const ano = ctx.hoje.slice(0, 4), mesAtual = ctx.hoje.slice(0, 7);
  const fimMesPassado = somaDias(`${mesAtual}-01`, -1);
  const [p, real] = await Promise.all([
    projecao12(ctx.casaId, ctx.hoje),
    mesAtual === `${ano}-01` ? { rows: [{ total: 0 }] } : consulta(
      `SELECT COALESCE(sum(total), 0)::float AS total FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data BETWEEN $2 AND $3`,
      [ctx.casaId, `${ano}-01-01`, fimMesPassado]),
  ]);
  const ateDezembro = p.base.linhas.filter((l) => l.mes <= `${ano}-12`);
  const projetado = cent(ateDezembro.reduce((s, l) => s + l.receita, 0));
  const realizado = cent(real.rows[0].total);
  return { ano, tem_historico: p.temHistorico, meses_com_dado: p.drivers.mesesComDado,
    vendido_ate_o_mes_passado: realizado, projetado_do_mes_atual_a_dezembro: projetado, faturamento_previsto_no_ano: cent(realizado + projetado),
    resultado_projetado_ate_dezembro: cent(ateDezembro.reduce((s, l) => s + l.resultado, 0)),
    meses: ateDezembro.map((l) => ({ mes: l.mes, receita: l.receita, resultado: l.resultado })),
    observacao: 'Projeção pela média dos últimos meses com a sazonalidade do mesmo mês do ano anterior. Não é promessa.' };
}

// ------------------------------------------------------------ PDV

/** Fechamentos de caixa (sobra/falta na gaveta) do período e os turnos fora do padrão. */
export async function turnos(ctx, a = {}) {
  const { de, ate } = periodo(ctx, a, 7);
  const [r, an] = await Promise.all([relatorioPdv(ctx.casaId, de, ate), anomaliasDoCaixa(ctx.casaId, ctx.hoje).catch(() => [])]);
  return { de, ate, caixas_fechados: r.caixas.fechados,
    com_diferenca: r.caixas.comDiferenca.map((x) => ({ caixa: x.numero, operador: x.operador, fechado: String(x.fechado_em ?? '').slice(0, 10), diferenca: cent(x.diferenca) })),
    saldo_das_diferencas: r.caixas.saldoDiferencas, cancelamentos: r.cancelamentos,
    fora_do_padrao: an.map((x) => ({ nivel: x.nivel, titulo: x.titulo, detalhe: x.detalhe })) };
}

/** Por operador de caixa: vendas, cancelamentos, descontos, diferenças. */
export async function operadores(ctx, a = {}) {
  const { de, ate } = periodo(ctx, a, 30);
  const r = (await consulta(
    `SELECT s.operador, count(*)::int AS turnos, sum(v.n)::int AS vendas, sum(v.total)::float AS vendido, sum(v.descontos)::float AS descontos,
            sum(o.n)::int AS cancelamentos, sum(o.valor)::float AS cancelado, COALESCE(sum(s.diferenca), 0)::float AS diferencas
       FROM caixa_sessao s
       CROSS JOIN LATERAL (SELECT count(*) AS n, COALESCE(sum(total), 0) AS total, COALESCE(sum(desconto), 0) AS descontos
                             FROM venda WHERE caixa_sessao_id = s.id AND status = 'confirmada') v
       CROSS JOIN LATERAL (SELECT count(*) AS n, COALESCE(sum(valor), 0) AS valor
                             FROM caixa_operacao WHERE sessao_id = s.id AND tipo = 'cancelamento') o
      WHERE s.casa_id = $1 AND (s.aberto_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3
      GROUP BY s.operador ORDER BY 4 DESC`, [ctx.casaId, de, ate])).rows;
  return { de, ate, operadores: r.map((x) => ({ operador: x.operador, turnos: x.turnos, vendas: x.vendas, vendido: cent(x.vendido), descontos: cent(x.descontos),
    pct_desconto: pct(x.descontos, x.vendido + x.descontos), cancelamentos: x.cancelamentos, cancelado: cent(x.cancelado), diferencas_de_caixa: cent(x.diferencas) })) };
}

// ------------------------------------------------------------ serviços e fiscal

/** Serviços do catálogo e quanto cada um vendeu no período. */
export async function servicos(ctx, a = {}) {
  const per = periodo(ctx, a, 30);
  const r = await relServicos(ctx.casaId, per);
  return { de: per.de, ate: per.ate, servicos: r.linhas.slice(0, 20).map((l) => ({ nome: l.nome, preco: l.preco, vendidos: l.vendidos, receita: cent(l.receita), margem_pct: l.margem, ultima: l.ultima })),
    total: r.total };
}

/** O ano fiscal: faturamento no ano, limite do MEI (quanto já usou e se passa no ritmo de agora). */
export async function fiscalDoAno(ctx) {
  const ano = Number(ctx.hoje.slice(0, 4));
  const r = await resumoDoAno(ctx.casaId, ano);
  const mesesPassados = Number(ctx.hoje.slice(5, 7)) - 1 + Number(ctx.hoje.slice(8, 10)) / 30;
  const ritmo = mesesPassados > 0 ? cent((r.receitas.total / mesesPassados) * 12) : null;
  return { ano, regime: r.cfg.regime, faturamento_no_ano: r.receitas.total,
    mei: r.mei ? { limite: r.mei.limite, usado_pct: r.mei.usado, excesso: r.mei.excesso, situacao: r.mei.nivel,
      projecao_no_ritmo_atual: ritmo, passa_do_limite_no_ritmo_atual: ritmo !== null && ritmo > r.mei.limite,
      tolerancia: `até ${MEI.tolerancia * 100}% acima do limite paga a diferença na DASN; acima disso, desenquadra desde janeiro` } : null,
    meses: r.meses.map((m) => ({ mes: m.chave, receita: m.total })) };
}

/** O imposto do mês: DAS estimado (Simples), regra do MEI ou o que o contador calcula; e as pendências para o contador. */
export async function impostoDoMes(ctx, a = {}) {
  const chave = /^\d{4}-\d{2}$/.test(a.mes ?? '') ? a.mes : ctx.hoje.slice(0, 7);
  const f = await fechamentoDoMes(ctx.casaId, chave);
  return { mes: chave, regime: f.cfg.regime, receita_do_mes: f.receitas.total, despesas: f.totalDespesas, resultado: f.resultado,
    das_estimado: f.simples?.dasEstimado ?? null, aliquotas: f.simples?.linhas ?? null,
    mei: f.cfg.regime === 'mei' ? { das: 'valor fixo mensal do MEI (INSS + ICMS/ISS conforme a atividade), vence todo dia 20' } : null,
    carne_leao: f.carneLeao ?? null,
    pendencias_para_o_contador: (f.pendencias ?? []).map((p) => ({ nivel: p.nivel, titulo: p.titulo, texto: p.texto })),
    contador: f.cfg.contador_nome ?? null };
}
