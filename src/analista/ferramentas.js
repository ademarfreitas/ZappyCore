/**
 * As ferramentas do analista: consultas SÓ DE LEITURA, sempre filtradas pela
 * empresa de quem pergunta. O modelo nunca escreve SQL — escolhe uma destas,
 * com parâmetros validados aqui, e recebe JSON.
 *
 * Cada ferramenta diz o que exige: permissão do perfil (perfis.js) e recurso
 * do plano (planos.js). A lista que vai para o modelo já vem filtrada — o que
 * a pessoa não pode ver, o analista nem sabe que existe.
 *
 * Dinheiro sai em reais com 2 casas; percentuais já calculados aqui (o modelo
 * não faz conta de cabeça: o que faltar, ele pede à `calcular`).
 */
import { consulta, semAcentoSql } from '../banco.js';
import { decifra } from '../cifra.js';
import { saldoAtual } from '../perguntas-dados.js';
import { resultado, resultadoPorMes } from '../consultas.js';
import { relEstoque, CATEGORIA } from '../relatorios.js';
import { detecta } from '../alertas.js';
import { tarefasDaCasa } from '../tarefas.js';
import { relatorioPdv } from '../pdv/relatorio.js';
import { anomaliasDoCaixa } from '../pdv/anomalias.js';
import { clientesComMedidas, SEGMENTOS, DIAS_SEMANA, rotuloForma, diasEntre, somaDias } from '../crm/metricas.js';
import { resumoDoCashback, cashbackDaCasa, cashbackDoCliente } from '../crm/cashback.js';
import { aReceberPorDia, repassesRecentes } from '../pdv/repasse.js';
import { pode as planoPode } from '../planos.js';
import { calcula } from './confere.js';
import { sugestoes, pedidosDaCasa } from '../reposicao.js';
import { comissoesDoMes } from '../comissoes.js';
import { listaPropostas } from '../propostas.js';
import { linhasDoFunil, resumoDoFunil } from '../crm/funil.js';
import { JANELA_RETORNO } from '../crm/campanhas.js';
import { receitaRecorrente, contratosDaCasa } from '../contratos.js';
import { relFornecedores } from '../relatorios.js';
import { estoqueDasLojas } from '../transferencia.js';
import { achaAjuda, ARTIGOS } from '../ajuda.js';
import * as K from './consultas-catalogo.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;
const pct = (parte, todo) => (Number(todo) ? Math.round((Number(parte) / Number(todo)) * 1000) / 10 : null);
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();

/** Período validado: ISO, de ≤ ate, no máximo 3 anos, nada depois de hoje+1 ano. */
export function periodoValido({ de, ate } = {}, hoje) {
  const fim = ISO.test(ate ?? '') ? ate : hoje;
  const ini = ISO.test(de ?? '') ? de : `${hoje.slice(0, 7)}-01`;
  if (Number.isNaN(Date.parse(ini)) || Number.isNaN(Date.parse(fim))) return { erro: 'Data inválida: use AAAA-MM-DD.' };
  if (ini > fim) return { erro: '"de" depois de "ate".' };
  if (diasEntre(ini, fim) > 3 * 366) return { erro: 'Período longo demais (máximo 3 anos).' };
  return { de: ini, ate: fim, dias: diasEntre(ini, fim) + 1 };
}

/** O período anterior de mesmo tamanho (para comparar). */
export const periodoAnterior = ({ de, dias }) => ({ de: somaDias(de, -dias), ate: somaDias(de, -1), dias });

const PERIODO = {
  de: { type: 'string', description: 'início, AAAA-MM-DD (padrão: dia 1 do mês atual)' },
  ate: { type: 'string', description: 'fim, AAAA-MM-DD, inclusivo (padrão: hoje)' },
};

/** Só as vendas que esta pessoa pode ver (perfil "só as próprias"). */
const filtroDeVendedor = (ctx, i) => (ctx.acesso.pode('vendas.ver') ? ['', []]
  : [` AND v.vendedor_id = $${i}`, [ctx.acesso.funcionarioId ?? '00000000-0000-0000-0000-000000000000']]);

// ------------------------------------------------------------ vendas

async function numerosDeVendas(ctx, de, ate) {
  const [fv, pv] = filtroDeVendedor(ctx, 4);
  const p = [ctx.casaId, de, ate, ...pv];
  const base = `v.casa_id = $1 AND v.data BETWEEN $2 AND $3${fv}`;
  const [v, i, c, vl] = await Promise.all([
    consulta(`SELECT count(*)::int AS vendas, COALESCE(sum(total), 0)::float AS faturamento, COALESCE(sum(desconto), 0)::float AS desc_venda,
                     count(DISTINCT cliente_id)::int AS clientes, count(DISTINCT data)::int AS dias_com_venda
                FROM venda v WHERE ${base} AND v.status = 'confirmada'`, p),
    consulta(`SELECT COALESCE(sum(vi.quantidade), 0)::float AS itens, COALESCE(sum(vi.desconto), 0)::float AS desc_itens,
                     COALESCE(sum(vi.total) FILTER (WHERE vi.custo_unitario > 0), 0)::float AS com_custo,
                     COALESCE(sum(vi.total - vi.custo) FILTER (WHERE vi.custo_unitario > 0), 0)::float AS lucro
                FROM venda_item vi JOIN venda v ON v.id = vi.venda_id WHERE ${base} AND v.status = 'confirmada'`, p),
    consulta(`SELECT count(*)::int AS n, COALESCE(sum(total), 0)::float AS valor FROM venda v WHERE ${base} AND v.status = 'cancelada'`, p),
    // pago com vale-troca ou cashback: não é dinheiro novo e o painel não conta
    // como faturamento (venda de 200 com 10 de cashback = 190 no painel). Sem
    // isto a IA dizia 200 e o painel 190. O crédito de quem pagou a mais
    // (origem 'credito') já entrou como receita na venda (credito-cliente.js).
    consulta(`SELECT COALESCE(sum(pg.valor), 0)::float AS valor FROM venda_pagamento pg JOIN venda v ON v.id = pg.venda_id JOIN vale vl ON vl.id = pg.vale_id
               WHERE ${base} AND v.status = 'confirmada' AND pg.forma = 'vale' AND vl.origem <> 'credito'`, p),
  ]);
  const x = v.rows[0], y = i.rows[0];
  const comVale = cent(vl.rows[0].valor);
  const fat = cent(x.faturamento - comVale);
  const r = {
    de, ate, vendas: x.vendas, faturamento: fat,
    ...(comVale > 0 ? { vendido_bruto: cent(x.faturamento), pago_com_vale_ou_cashback: comVale } : {}),
    ticket_medio: x.vendas ? cent(fat / x.vendas) : 0,
    media_por_dia: cent(fat / (diasEntre(de, ate) + 1)),
    dias_com_venda: x.dias_com_venda, clientes_identificados: x.clientes,
    itens_vendidos: cent(y.itens), descontos: cent(x.desc_venda + y.desc_itens),
    canceladas: { vendas: c.rows[0].n, valor: cent(c.rows[0].valor) },
  };
  if (ctx.acesso.pode('produtos.custo')) {
    r.lucro_bruto_dos_itens_com_custo = cent(y.lucro);
    r.faturamento_dos_itens_com_custo = cent(y.com_custo);
    r.margem_bruta_pct = pct(y.lucro, y.com_custo);
    r.pct_do_faturamento_com_custo_cadastrado = pct(y.com_custo, x.faturamento + x.desc_venda);
  }
  return r;
}

const variacao = (agora, antes) => (antes ? Math.round(((agora - antes) / Math.abs(antes)) * 1000) / 10 : null);

async function vendasResumo(ctx, a) {
  const per = periodoValido(a, ctx.hoje);
  if (per.erro) return per;
  const atual = await numerosDeVendas(ctx, per.de, per.ate);
  if (a.comparar === false) return { atual };
  const ant = periodoAnterior(per);
  const anterior = await numerosDeVendas(ctx, ant.de, ant.ate);
  return {
    atual, anterior,
    variacao_pct: {
      faturamento: variacao(atual.faturamento, anterior.faturamento),
      vendas: variacao(atual.vendas, anterior.vendas),
      ticket_medio: variacao(atual.ticket_medio, anterior.ticket_medio),
    },
    diferenca_faturamento: cent(atual.faturamento - anterior.faturamento),
  };
}

const DIMENSOES = ['produto', 'categoria', 'cliente', 'vendedor', 'forma_pagamento', 'dia_semana', 'hora', 'dia', 'mes'];
const SERIE = new Set(['dia_semana', 'hora', 'dia', 'mes']);

async function vendasPor(ctx, a) {
  const per = periodoValido(a, ctx.hoje);
  if (per.erro) return per;
  const por = DIMENSOES.includes(a.por) ? a.por : null;
  if (!por) return { erro: `"por" deve ser um de: ${DIMENSOES.join(', ')}.` };
  const limite = Math.min(Math.max(Number(a.limite) || 10, 1), SERIE.has(por) ? 60 : 30);
  const custo = ctx.acesso.pode('produtos.custo');
  const [fv, pv] = filtroDeVendedor(ctx, 4);
  const p = [ctx.casaId, per.de, per.ate, ...pv];
  const base = `v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3${fv}`;
  let sql;
  if (por === 'produto' || por === 'categoria') {
    const chave = por === 'produto' ? 'COALESCE(pr.nome, vi.descricao)' : "COALESCE(NULLIF(pr.categoria, ''), 'Sem categoria')";
    sql = `SELECT ${chave} AS nome, count(DISTINCT v.id)::int AS vendas, sum(vi.quantidade)::float AS quantidade, sum(vi.total)::float AS faturamento,
                  sum(vi.total - vi.custo) FILTER (WHERE vi.custo_unitario > 0)::float AS lucro,
                  sum(vi.total) FILTER (WHERE vi.custo_unitario > 0)::float AS com_custo
             FROM venda_item vi JOIN venda v ON v.id = vi.venda_id LEFT JOIN produto pr ON pr.id = vi.produto_id
            WHERE ${base} GROUP BY 1`;
  } else if (por === 'forma_pagamento') {
    sql = `SELECT nome, count(DISTINCT venda)::int AS vendas, sum(valor)::float AS faturamento FROM (
             SELECT pg.forma AS nome, v.id AS venda, pg.valor FROM venda_pagamento pg JOIN venda v ON v.id = pg.venda_id WHERE ${base}
             UNION ALL
             SELECT COALESCE(v.forma_pagamento, 'não informada'), v.id, v.total FROM venda v
              WHERE ${base} AND NOT EXISTS (SELECT 1 FROM venda_pagamento pg WHERE pg.venda_id = v.id)) x GROUP BY 1`;
  } else {
    const chave = {
      cliente: "COALESCE(c.nome, 'Sem cliente identificado')", vendedor: "COALESCE(f.nome, 'Sem vendedor')",
      dia_semana: 'extract(dow FROM v.data)::int', hora: "extract(hour FROM v.criado_em AT TIME ZONE 'America/Sao_Paulo')::int",
      dia: 'v.data::text', mes: "to_char(v.data, 'YYYY-MM')",
    }[por];
    sql = `SELECT ${chave} AS nome, count(*)::int AS vendas, sum(v.total)::float AS faturamento
             FROM venda v LEFT JOIN cliente c ON c.id = v.cliente_id LEFT JOIN funcionario f ON f.id = v.vendedor_id
            WHERE ${base} GROUP BY 1`;
  }
  const linhas = (await consulta(sql, p)).rows;
  const total = cent(linhas.reduce((s, x) => s + Number(x.faturamento || 0), 0));
  const ordem = ['quantidade', 'vendas', 'lucro'].includes(a.ordenar) && !(a.ordenar === 'lucro' && !custo) ? a.ordenar : 'faturamento';
  if (SERIE.has(por)) linhas.sort((x, y) => (x.nome < y.nome ? -1 : 1));
  else linhas.sort((x, y) => (Number(y[ordem]) || 0) - (Number(x[ordem]) || 0));
  if (a.crescente && !SERIE.has(por)) linhas.reverse();
  const rotulo = (n) => (por === 'dia_semana' ? DIAS_SEMANA[n] : por === 'hora' ? `${n}h` : por === 'forma_pagamento' ? rotuloForma(n) ?? n : n);
  const itens = linhas.slice(0, limite).map((x) => {
    const r = { nome: rotulo(x.nome), vendas: x.vendas, faturamento: cent(x.faturamento), participacao_pct: pct(x.faturamento, total) };
    if (x.quantidade !== undefined) r.quantidade = cent(x.quantidade);
    if (custo && x.lucro !== undefined && x.lucro !== null) { r.lucro_bruto = cent(x.lucro); r.margem_pct = pct(x.lucro, x.com_custo); }
    if (!SERIE.has(por)) r.ticket_medio = x.vendas ? cent(x.faturamento / x.vendas) : 0;
    return r;
  });
  return { de: per.de, ate: per.ate, por, ordenado_por: SERIE.has(por) ? 'ordem natural' : ordem, total_do_periodo: total, grupos: linhas.length, itens,
    ...(linhas.length > limite ? { outros: { grupos: linhas.length - limite, faturamento: cent(total - itens.reduce((s, x) => s + x.faturamento, 0)) } } : {}) };
}

// ------------------------------------------------------------ produto e cliente

/**
 * Jeitos de achar o produto pelo que a pessoa escreveu: como veio, no singular
 * ("camisetas" → "camiseta", "pães" → "pão") e só a primeira palavra.
 */
export function variantesDaBusca(busca) {
  const singular = (w) => (w.length > 4 && /oes$/.test(w) ? w.replace(/oes$/, 'ao') : w.length > 3 && /aes$/.test(w) ? w.replace(/aes$/, 'ao')
    : w.length > 4 && /res$|zes$/.test(w) ? w.slice(0, -2) : w.length > 3 && /s$/.test(w) && !/(ss|us|is)$/.test(w) ? w.slice(0, -1) : w);
  const palavras = busca.split(/\s+/).filter(Boolean);
  const v = [busca, palavras.map(singular).join(' '), palavras.length > 1 ? singular(palavras[0]) : null];
  return [...new Set(v.filter((x) => x && x.length >= 2))];
}

async function produto(ctx, a) {
  const pedida = semAcento(a.busca).slice(0, 60);
  if (pedida.length < 2) return { erro: 'Diga parte do nome do produto.' };
  for (const busca of variantesDaBusca(pedida)) {
    const r = await produtoPorBusca(ctx, busca);
    if (r.achados) return r;
  }
  return { achados: 0, aviso: `Nenhum produto com "${a.busca}" no nome.` };
}

async function produtoPorBusca(ctx, busca) {
  const r = (await consulta(
    `SELECT p.id, p.nome, p.categoria, p.tipo, p.preco::float AS preco, p.custo::float AS custo, p.estoque::float AS estoque,
            p.estoque_minimo::float AS minimo, p.ativo,
            COALESCE(x.q30, 0)::float AS q30, COALESCE(x.f30, 0)::float AS f30, COALESCE(x.q90, 0)::float AS q90, COALESCE(x.f90, 0)::float AS f90,
            x.ultima::text AS ultima
       FROM produto p
       LEFT JOIN LATERAL (
         SELECT sum(vi.quantidade) FILTER (WHERE v.data > $3::date - 30) AS q30, sum(vi.total) FILTER (WHERE v.data > $3::date - 30) AS f30,
                sum(vi.quantidade) AS q90, sum(vi.total) AS f90, max(v.data) AS ultima
           FROM venda_item vi JOIN venda v ON v.id = vi.venda_id
          WHERE vi.produto_id = p.id AND v.status = 'confirmada' AND v.data > $3::date - 90 AND v.data <= $3) x ON true
      WHERE p.casa_id = $1 AND ${semAcentoSql('p.nome')} LIKE '%' || $2 || '%'
      ORDER BY p.ativo DESC, COALESCE(x.f90, 0) DESC, p.nome LIMIT 8`, [ctx.casaId, busca, ctx.hoje])).rows;
  if (!r.length) return { achados: 0 };
  const custo = ctx.acesso.pode('produtos.custo');
  // o vendedor "só as próprias" vê preço e estoque, não quanto a loja inteira vendeu
  const vendas = !ctx.acesso.soProprias;
  return { achados: r.length, produtos: r.map((x) => {
    const o = { nome: x.nome, categoria: x.categoria, tipo: x.tipo, ativo: x.ativo, preco: cent(x.preco),
      ...(vendas ? { vendido_30_dias: { quantidade: cent(x.q30), faturamento: cent(x.f30) }, vendido_90_dias: { quantidade: cent(x.q90), faturamento: cent(x.f90) },
        ultima_venda: x.ultima, dias_sem_vender: x.ultima ? diasEntre(x.ultima, ctx.hoje) : null } : {}) };
    if (x.tipo === 'produto') {
      o.estoque = cent(x.estoque); o.estoque_minimo = x.minimo;
      o.dias_de_estoque_no_ritmo_atual = x.q30 > 0 && x.estoque > 0 ? Math.floor(x.estoque / (x.q30 / 30)) : null;
    }
    if (custo) { o.custo = cent(x.custo); o.margem_pct = x.preco > 0 && x.custo > 0 ? pct(x.preco - x.custo, x.preco) : null; o.lucro_por_unidade = x.custo > 0 ? cent(x.preco - x.custo) : null; }
    return o;
  }) };
}

async function cliente(ctx, a) {
  const busca = semAcento(a.busca).slice(0, 60);
  if (busca.length < 2) return { erro: 'Diga parte do nome do cliente.' };
  const { clientes } = await clientesComMedidas(ctx.casaId, ctx.hoje);
  const achados = clientes.filter((c) => semAcento(c.nome).includes(busca)).sort((x, y) => y.total - x.total).slice(0, 5);
  if (!achados.length) return { achados: 0, aviso: `Nenhum cliente com "${a.busca}" no nome.` };
  const crm = planoPode(ctx.plano, 'crm');
  const saida = [];
  for (const c of achados) {
    const [top, venc] = await Promise.all([
      consulta(`SELECT vi.descricao AS nome, sum(vi.quantidade)::float AS quantidade, sum(vi.total)::float AS total
                  FROM venda_item vi JOIN venda v ON v.id = vi.venda_id
                 WHERE v.casa_id = $1 AND v.cliente_id = $2 AND v.status = 'confirmada' GROUP BY 1 ORDER BY 3 DESC LIMIT 3`, [ctx.casaId, c.id]),
      consulta(`SELECT COALESCE(sum(valor - valor_baixado), 0)::float AS vencido, min(data_caixa)::text AS desde
                  FROM movimento WHERE casa_id = $1 AND cliente_id = $2 AND tipo = 'entrada' AND situacao = 'pendente'
                   AND cancelado_em IS NULL AND valor > valor_baixado AND data_caixa < $3`, [ctx.casaId, c.id, ctx.hoje]),
    ]);
    const o = {
      nome: c.nome, segmento: SEGMENTOS[c.segmento]?.um ?? c.segmento, compras: c.compras, total_comprado: c.total, ticket_medio: c.ticket,
      primeira_compra: c.primeira, ultima_compra: c.ultima, dias_sem_comprar: c.parado, compra_a_cada_dias: c.ritmo, proxima_compra_esperada: c.proxima,
      em_aberto: c.deve, vencido: cent(venc.rows[0].vencido), vencido_desde: venc.rows[0].desde, cidade: c.cidade,
      aniversario_em_dias: c.aniversarioEm, entre_os_20pct_que_mais_compram: c.maior,
      mais_comprados: top.rows.map((x) => ({ nome: x.nome, quantidade: cent(x.quantidade), total: cent(x.total) })),
    };
    if (crm) { const cb = await cashbackDoCliente(ctx.casaId, c.id, ctx.hoje).catch(() => null); if (cb) o.cashback = { saldo: cent(cb.saldo), validade: cb.validade ?? null }; }
    saida.push(o);
  }
  return { achados: saida.length, clientes: saida };
}

// ------------------------------------------------------------ dinheiro

async function contas(ctx, a) {
  const lado = a.lado === 'pagar' ? 'saida' : a.lado === 'receber' ? 'entrada' : null;
  if (!lado) return { erro: '"lado" deve ser receber ou pagar.' };
  const quais = ['vencidas', 'a_vencer', 'todas'].includes(a.quais) ? a.quais : 'todas';
  const dias = Math.min(Math.max(Number(a.dias) || 30, 1), 365);
  const filtro = quais === 'vencidas' ? 'AND m.data_caixa < $3 AND $4::int IS NOT NULL' : quais === 'a_vencer' ? 'AND m.data_caixa >= $3 AND m.data_caixa <= $3::date + $4::int' : 'AND ($4::int IS NOT NULL)';
  const r = (await consulta(
    `SELECT m.data_caixa::text AS data, (m.valor - m.valor_baixado)::float AS falta, m.descricao_cifrada, m.descricao_chave,
            COALESCE(cl.nome, f.nome) AS quem, m.categoria
       FROM movimento m LEFT JOIN cliente cl ON cl.id = m.cliente_id LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo = $2 AND m.situacao = 'pendente'
        AND m.valor > m.valor_baixado AND NOT COALESCE(m.auto_liquida, false) ${filtro}
      ORDER BY m.data_caixa, m.valor DESC`, [ctx.casaId, lado, ctx.hoje, dias])).rows;
  const total = cent(r.reduce((s, x) => s + x.falta, 0));
  const porQuem = new Map();
  for (const x of r) { const k = x.quem ?? '(sem nome)'; const q = porQuem.get(k) ?? { quem: k, valor: 0, contas: 0, mais_antiga: x.data }; q.valor = cent(q.valor + x.falta); q.contas++; porQuem.set(k, q); }
  return {
    lado: a.lado, quais, ...(quais === 'a_vencer' ? { proximos_dias: dias } : {}), total, contas: r.length,
    vencido: cent(r.filter((x) => x.data < ctx.hoje).reduce((s, x) => s + x.falta, 0)),
    por_pessoa: [...porQuem.values()].sort((x, y) => y.valor - x.valor).slice(0, 12),
    lista: r.slice(0, 20).map((x) => ({
      vencimento: x.data, valor: cent(x.falta), quem: x.quem, categoria: CATEGORIA[x.categoria] ?? x.categoria,
      descricao: x.descricao_cifrada ? decifra(x.descricao_cifrada, x.descricao_chave) : null,
      dias_de_atraso: x.data < ctx.hoje ? diasEntre(x.data, ctx.hoje) : 0,
    })),
  };
}

async function caixa(ctx) {
  const s = await saldoAtual(ctx.casaId);
  const r = (await consulta(
    `SELECT tipo,
            COALESCE(sum(valor - valor_baixado) FILTER (WHERE data_caixa < $2), 0)::float AS vencido,
            COALESCE(sum(valor - valor_baixado) FILTER (WHERE data_caixa BETWEEN $2 AND $2::date + 7), 0)::float AS d7,
            COALESCE(sum(valor - valor_baixado) FILTER (WHERE data_caixa BETWEEN $2 AND $2::date + 30), 0)::float AS d30
       FROM movimento WHERE casa_id = $1 AND bolso = 'negocio' AND cancelado_em IS NULL AND situacao = 'pendente'
        AND valor > valor_baixado AND tipo IN ('entrada', 'saida') AND NOT COALESCE(auto_liquida, false)
      GROUP BY tipo`, [ctx.casaId, ctx.hoje])).rows;
  const de = (t) => r.find((x) => x.tipo === t) ?? { vencido: 0, d7: 0, d30: 0 };
  const e = de('entrada'), sa = de('saida');
  const o = {
    saldo_hoje: s.conhecido ? s.valor : null, saldo_informado_em: s.em,
    ...(s.conhecido ? {} : { aviso: 'O saldo do caixa nunca foi informado ("meu caixa tem X"), então não dá para dizer quanto há hoje.' }),
    a_receber: { vencido: cent(e.vencido), proximos_7_dias: cent(e.d7), proximos_30_dias: cent(e.d30) },
    a_pagar: { vencido: cent(sa.vencido), proximos_7_dias: cent(sa.d7), proximos_30_dias: cent(sa.d30) },
  };
  if (s.conhecido) o.saldo_previsto_em_30_dias_se_tudo_for_pago_e_recebido = cent(s.valor + e.vencido + e.d30 - sa.vencido - sa.d30);
  if (planoPode(ctx.plano, 'pdv')) {
    const m = await aReceberPorDia(ctx.casaId, ctx.hoje).catch(() => null);
    if (m) o.maquininha_a_receber = cent(m.dias.reduce((t, d) => t + d.liquido, 0));
  }
  return o;
}

async function resultadoDoPeriodo(ctx, a) {
  const per = periodoValido(a, ctx.hoje);
  if (per.erro) return per;
  const [r, cats] = await Promise.all([
    resultado(ctx.casaId, per.de, per.ate),
    consulta(`SELECT m.categoria, c.rotulo, c.tipo_dre, sum(m.valor)::float AS total
                FROM movimento m JOIN categoria c ON c.id = m.categoria
               WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.tipo = 'saida' AND m.cancelado_em IS NULL
                 AND COALESCE(m.data_fato, m.data_caixa) BETWEEN $2 AND $3
               GROUP BY 1, 2, 3 ORDER BY 4 DESC LIMIT 15`, [ctx.casaId, per.de, per.ate]),
  ]);
  return {
    de: per.de, ate: per.ate, faturamento: cent(r.faturamento), custo_da_mercadoria: cent(r.custos), despesas: cent(r.despesas),
    lucro_bruto: cent(r.lucroBruto), resultado: cent(r.resultado), sobra_de_cada_100_reais: r.sobraPorCem,
    gastos_por_categoria: cats.rows.map((x) => ({ categoria: CATEGORIA[x.categoria] ?? x.rotulo, tipo: x.tipo_dre, total: cent(x.total) })),
    observacao: 'Regime de competência, pelo que foi lançado. Custo da mercadoria depende de custo cadastrado ou compra lançada.',
  };
}

async function resultadoMensal(ctx, a) {
  const meses = Math.min(Math.max(Number(a.meses) || 6, 2), 24);
  const linhas = await resultadoPorMes(ctx.casaId, ctx.hoje, meses);
  const fat = (await consulta(
    `SELECT to_char(data, 'YYYY-MM') AS mes, count(*)::int AS vendas, sum(total)::float AS faturamento
       FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data > (date_trunc('month', $2::date) - make_interval(months => $3 - 1))::date - 1 AND data <= $2
      GROUP BY 1`, [ctx.casaId, ctx.hoje, meses])).rows;
  const porMes = Object.fromEntries(fat.map((x) => [x.mes, x]));
  return { meses: linhas.map((l) => ({ mes: l.competencia, resultado: cent(l.total), vendas: porMes[l.competencia]?.vendas ?? 0, faturamento_das_vendas: cent(porMes[l.competencia]?.faturamento ?? 0) })),
    observacao: `O mês ${ctx.hoje.slice(0, 7)} ainda está em andamento (até ${ctx.hoje}).` };
}

// ------------------------------------------------------------ estoque, alertas, pdv, clientes, maquininha

async function estoque(ctx) {
  const e = await relEstoque(ctx.casaId, ctx.hoje);
  const custo = ctx.acesso.pode('produtos.custo');
  const linha = (l) => ({ nome: l.nome, estoque: l.estoque, minimo: l.minimo, vendido_30_dias: l.saiu30, dias_de_estoque: l.diasDeEstoque, situacao: l.situacao,
    ...(custo ? { valor_em_estoque: l.valorEmEstoque } : {}) });
  const parados = e.linhas.filter((l) => l.estoque > 0 && l.saiu30 === 0).sort((a, b) => b.valorEmEstoque - a.valorEmEstoque);
  return {
    produtos: e.total.produtos, para_repor: e.total.repor, sem_custo_cadastrado: e.total.semCusto,
    ...(custo ? { valor_total_em_estoque: e.total.valor, valor_parado_sem_venda_30_dias: cent(parados.reduce((s, l) => s + l.valorEmEstoque, 0)) } : {}),
    repor: e.linhas.filter((l) => l.situacao !== 'ok').slice(0, 20).map(linha),
    acabando_em_ate_7_dias: e.linhas.filter((l) => l.diasDeEstoque !== null && l.diasDeEstoque <= 7 && l.situacao === 'ok').slice(0, 15).map(linha),
    parados_sem_venda_30_dias: parados.slice(0, 12).map(linha),
    mais_vendidos_30_dias: [...e.linhas].sort((a, b) => b.saiu30 - a.saiu30).filter((l) => l.saiu30 > 0).slice(0, 10).map(linha),
  };
}

async function alertas(ctx) {
  const [as, ts] = await Promise.all([
    detecta(ctx.casaId, ctx.hoje, { crm: planoPode(ctx.plano, 'crm'), pdv: planoPode(ctx.plano, 'pdv') }).catch(() => []),
    planoPode(ctx.plano, 'tarefas') ? tarefasDaCasa(ctx.casaId, { situacao: 'aberta', limite: 15 }).catch(() => []) : [],
  ]);
  return {
    alertas: as.map(({ chave, id, ...x }) => x),
    tarefas_abertas: ts.map((t) => ({ numero: t.numero, titulo: t.titulo, nivel: t.nivel, prazo: t.prazo ? String(t.prazo).slice(0, 10) : null })),
  };
}

async function pdv(ctx, a) {
  const per = periodoValido(a, ctx.hoje);
  if (per.erro) return per;
  const [r, an] = await Promise.all([relatorioPdv(ctx.casaId, per.de, per.ate), anomaliasDoCaixa(ctx.casaId, ctx.hoje).catch(() => [])]);
  r.caixas.comDiferenca = r.caixas.comDiferenca.map(({ id, ...x }) => x);
  r.formas = r.formas.map((x) => ({ ...x, forma: rotuloForma(x.forma) ?? x.forma }));
  if (!ctx.acesso.pode('produtos.custo')) delete r.vendas.margem;
  return { ...r, turnos_fora_do_padrao_ultimos_2_dias: an };
}

async function clientesCrm(ctx) {
  const { clientes, ritmoLoja } = await clientesComMedidas(ctx.casaId, ctx.hoje);
  const conta = {};
  for (const c of clientes) conta[c.segmento] = (conta[c.segmento] ?? 0) + 1;
  const curto = (c) => ({ nome: c.nome, compras: c.compras, total_comprado: c.total, ticket_medio: c.ticket, ultima_compra: c.ultima, dias_sem_comprar: c.parado, em_aberto: c.deve });
  const compradores = clientes.filter((c) => c.total > 0);
  const totalGeral = compradores.reduce((s, c) => s + c.total, 0);
  const top10 = [...compradores].sort((a, b) => b.total - a.total).slice(0, 10);
  const o = {
    clientes: clientes.length, ritmo_tipico_de_volta_dias: ritmoLoja,
    por_segmento: Object.fromEntries(Object.entries(conta).map(([k, v]) => [SEGMENTOS[k]?.rotulo ?? k, v])),
    sumindo_que_mais_compravam: clientes.filter((c) => c.segmento === 'sumindo').sort((a, b) => b.total - a.total).slice(0, 10).map(curto),
    perdidos_que_mais_compravam: clientes.filter((c) => c.segmento === 'perdido').sort((a, b) => b.total - a.total).slice(0, 5).map(curto),
    maiores_clientes: top10.map(curto),
    pct_do_faturamento_nos_10_maiores: pct(top10.reduce((s, c) => s + c.total, 0), totalGeral),
    aniversariantes_proximos_7_dias: clientes.filter((c) => c.aniversarioEm !== null && c.aniversarioEm <= 7).slice(0, 10).map((c) => ({ nome: c.nome, em_dias: c.aniversarioEm })),
  };
  const cfg = await cashbackDaCasa(ctx.casaId).catch(() => null);
  if (cfg?.ligado) {
    const r = await resumoDoCashback(ctx.casaId, ctx.hoje).catch(() => null);
    if (r) o.cashback_ultimos_90_dias = { configuracao: { pct: cfg.pct, validade_dias: cfg.validade, bonus_de_volta: cfg.bonus }, creditado: cent(r.creditado), bonus: cent(r.bonus), bonus_enviados: r.bonus_n, usado_em_compras: cent(r.usado), vendas_com_cashback: r.vendas, vendido_nessas_vendas: cent(r.vendido), saldo_em_aberto: cent(r.aberto?.saldo), vencendo_em_7_dias: cent(r.aberto?.vencendo), bonus_que_voltaram_em_30_dias: r.volta };
  } else o.cashback = 'desligado';
  return o;
}

async function maquininha(ctx) {
  const [a, r] = await Promise.all([aReceberPorDia(ctx.casaId, ctx.hoje), repassesRecentes(ctx.casaId, 10)]);
  return {
    a_receber_total: cent(a.dias.reduce((s, d) => s + d.liquido, 0)),
    atrasado: a.atrasado,
    proximos_dias: a.dias.filter((d) => d.dia >= somaDias(ctx.hoje, -3)).slice(0, 15),
    dias_atrasados: a.dias.filter((d) => d.dia < somaDias(ctx.hoje, -3)).slice(-10),
    repasses_recentes: r.map(({ id, criado_em, ...x }) => x),
  };
}


// ------------------------------------------------------------ compras, equipe, orçamentos, funil, fiscal, contratos, ajuda

async function compras(ctx) {
  const [s, ps] = await Promise.all([sugestoes(ctx.casaId, ctx.hoje), pedidosDaCasa(ctx.casaId, 30)]);
  const custo = ctx.acesso.pode('produtos.custo');
  return {
    regra: 'quantidade sugerida = venda por dia (60 dias) × (prazo de entrega do fornecedor + 30 dias) + estoque mínimo − estoque atual',
    sugestao_por_produto: s.linhas.slice(0, 30).map((x) => ({ nome: x.nome, estoque: x.estoque, minimo: x.minimo, vendido_60_dias: x.vendido60, venda_por_dia: x.porDia,
      dias_de_estoque: x.diasDeEstoque, comprar: x.quantidade, fornecedor: x.fornecedor ?? null, prazo_entrega_dias: x.prazo, ...(custo ? { custo_unitario: cent(x.custo) } : {}) })),
    pedido_sugerido_por_fornecedor: s.porFornecedor.map((g) => ({ fornecedor: g.fornecedor, itens: g.itens.length, ...(custo ? { total_pelo_ultimo_custo: g.total } : {}) })),
    pedidos_de_compra_em_aberto: ps.filter((x) => ['rascunho', 'enviado'].includes(x.situacao)).map((x) => ({ numero: x.numero, fornecedor: x.fornecedor, situacao: x.situacao,
      itens: (x.itens ?? []).length, ...(custo ? { total: cent(x.total) } : {}), enviado_em: x.enviado_em ? new Date(x.enviado_em).toISOString().slice(0, 10) : null })),
  };
}

async function equipeVendas(ctx, a) {
  const mes = /^\d{4}-\d{2}$/.test(a.mes ?? '') ? a.mes : ctx.hoje.slice(0, 7);
  const c = await comissoesDoMes(ctx.casaId, mes);
  let linhas = c.linhas;
  if (!ctx.acesso.pode('equipe.ver')) linhas = linhas.filter((x) => x.id === ctx.acesso.funcionarioId);
  const meta = (await consulta('SELECT tipo, valor::float AS valor FROM meta WHERE casa_id = $1 AND competencia = $2::date', [ctx.casaId, `${mes}-01`])).rows;
  return {
    mes, observacao: 'Comissão calculada sobre o que já foi RECEBIDO das vendas de cada vendedor no mês (ou sobre a margem recebida, conforme a regra).',
    metas_da_empresa: meta.map((m) => ({ tipo: m.tipo, valor: cent(m.valor) })),
    vendedores: linhas.map((x) => ({ nome: x.nome, posicao: x.posicao, vendas: x.vendas, vendido: cent(x.vendido), recebido: cent(x.recebido), comissao_pct: x.pct, base: x.base,
      comissao: cent(x.comissao), meta: x.meta ? cent(x.meta) : null, meta_pct: x.metaPct, falta_para_meta: x.faltaMeta, comissao_ja_lancada: x.lancada ? cent(x.lancada) : null })),
    total_comissoes: cent(linhas.reduce((t, x) => t + x.comissao, 0)),
  };
}

async function orcamentos(ctx) {
  const vendedorId = ctx.acesso.soPropriosOrcamentos ? ctx.acesso.funcionarioId ?? '00000000-0000-0000-0000-000000000000' : null;
  const r = await listaPropostas(ctx.casaId, ctx.hoje, { vendedorId });
  return {
    resumo: r.total,
    em_aberto: r.linhas.filter((x) => ['enviado', 'rascunho'].includes(x.situacao)).slice(0, 20)
      .map((x) => ({ numero: x.numero, cliente: x.cliente, vendedor: x.vendedor, total: cent(x.total), situacao: x.situacao, criado: x.criado, validade: x.validade })),
    ultimos_decididos: r.linhas.filter((x) => ['aprovado', 'recusado', 'expirado'].includes(x.situacao)).slice(0, 10)
      .map((x) => ({ numero: x.numero, cliente: x.cliente, total: cent(x.total), situacao: x.situacao, respondido: x.respondido })),
  };
}

async function funil(ctx, a) {
  const per = periodoValido(a, ctx.hoje);
  if (per.erro) return per;
  const linhas = await linhasDoFunil(ctx.casaId, per.de);
  return { de: per.de, ate: per.ate, ...resumoDoFunil(linhas, { de: per.de, ate: per.ate, hoje: ctx.hoje }) };
}

async function notasFiscais(ctx, a) {
  const per = periodoValido(a, ctx.hoje);
  if (per.erro) return per;
  const r = (await consulta(
    `SELECT modelo, status, count(*)::int AS notas, COALESCE(sum(valor_total), 0)::float AS valor
       FROM nota_fiscal WHERE casa_id = $1 AND ambiente = 'producao' AND (criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3
      GROUP BY 1, 2 ORDER BY 1, 2`, [ctx.casaId, per.de, per.ate])).rows;
  const semNota = (await consulta(
    `SELECT count(*)::int AS vendas, COALESCE(sum(v.total), 0)::float AS valor FROM venda v
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3
        AND NOT EXISTS (SELECT 1 FROM nota_fiscal n WHERE n.venda_id = v.id AND n.status = 'autorizada')`, [ctx.casaId, per.de, per.ate])).rows[0];
  return { de: per.de, ate: per.ate, por_modelo_e_situacao: r.map((x) => ({ ...x, valor: cent(x.valor) })),
    vendas_sem_nota_autorizada: { vendas: semNota.vendas, valor: cent(semNota.valor) } };
}

async function contratos(ctx) {
  const [mrr, lista] = await Promise.all([receitaRecorrente(ctx.casaId, ctx.hoje), contratosDaCasa(ctx.casaId)]);
  return { receita_recorrente_mensal: mrr.mrr, contratos_a_receber_vigentes: mrr.contratos,
    contratos: lista.slice(0, 30).map((c) => ({ rotulo: c.rotulo, tipo: c.tipo === 'entrada' ? 'a receber' : 'a pagar', valor: cent(c.valor), periodicidade: c.periodicidade,
      cliente: c.cliente, fornecedor: c.fornecedor, inicio: c.inicio, fim: c.fim, indice: c.indice, proximo_reajuste: c.proximo_reajuste,
      vigente: !c.fim || c.fim >= ctx.hoje })) };
}

async function fornecedores(ctx, a) {
  const codigo = ['mes', 'mes-anterior', 'ano', 'semana'].includes(a.periodo) ? a.periodo : 'mes';
  const r = await relFornecedores(ctx.casaId, ctx.hoje, codigo);
  return { periodo: r.periodo, total: r.total, sem_fornecedor_em_aberto: r.semFornecedor,
    fornecedores: r.linhas.filter((l) => l.aberto > 0 || l.comprado > 0 || l.pago > 0).slice(0, 25)
      .map((l) => ({ nome: l.nome, em_aberto: l.aberto, vencido: l.vencido, comprado_no_periodo: l.comprado, pago_no_periodo: l.pago, ultima_compra: l.ultimo, proximo_vencimento: l.primeiro })) };
}

async function estoqueLojas(ctx) {
  const r = await estoqueDasLojas(ctx.casaId);
  if ((r.lojas ?? []).length < 2) return { aviso: 'A conta tem uma loja só: não há estoque entre lojas.' };
  const nome = Object.fromEntries(r.lojas.map((l) => [l.id, l.nome]));
  return {
    lojas: r.lojas.map((l) => l.nome),
    produtos: r.produtos.slice(0, 30).map((p) => ({ nome: p.nome, total: p.total,
      por_loja: Object.entries(p.lojas).map(([id, x]) => ({ loja: nome[id], estoque: x.estoque, minimo: x.minimo, vendeu_30_dias: x.vendeu30 })) })),
    sugestoes_de_transferencia: r.sugestoes.slice(0, 15).map((x) => ({ produto: x.produto, de: nome[x.de], para: nome[x.para], quantidade: x.quantidade })),
  };
}

/** Como fazer as coisas no ZappyCore: os artigos da central de ajuda. */
async function ajudaDoSistema(ctx, a) {
  const achados = achaAjuda(String(a.assunto ?? ''), { limite: 3 });
  const lista = achados.length ? achados : [];
  return { artigos: lista.map((x) => ({ titulo: x.titulo, passos: x.passos, onde: x.link })),
    ...(lista.length ? {} : { aviso: 'Nenhum artigo sobre isso.', assuntos_com_artigo: ARTIGOS.map((x) => x.titulo) }) };
}

// ------------------------------------------------------------ o catálogo

export const FERRAMENTAS = [
  { nome: 'vendas_resumo', exige: { perm: ['relatorios'] },
    descricao: 'Números de vendas de um período: quantidade, faturamento, ticket médio, média por dia, descontos, canceladas, lucro bruto e margem (dos itens com custo). Por padrão compara com o período anterior de mesmo tamanho e já traz a variação %.',
    esquema: { type: 'object', properties: { ...PERIODO, comparar: { type: 'boolean', description: 'comparar com o período anterior de mesmo tamanho (padrão true)' } } },
    roda: vendasResumo },
  { nome: 'vendas_por', exige: { perm: ['relatorios'] },
    descricao: 'Vendas de um período agrupadas por produto, categoria, cliente, vendedor, forma_pagamento, dia_semana, hora, dia ou mes — com faturamento, nº de vendas, participação % e (produto/categoria) quantidade, lucro e margem. Use para rankings ("o que mais vende", "melhor vendedor", "dia mais fraco", "piores produtos" com crescente=true).',
    esquema: { type: 'object', properties: { ...PERIODO, por: { type: 'string', enum: DIMENSOES }, ordenar: { type: 'string', enum: ['faturamento', 'quantidade', 'vendas', 'lucro'] }, crescente: { type: 'boolean', description: 'do menor para o maior' }, limite: { type: 'integer' } }, required: ['por'] },
    roda: vendasPor },
  { nome: 'produto', exige: { perm: ['produtos.ver'] },
    descricao: 'Ficha de produtos pelo nome (busca parcial): preço, custo e margem, estoque, mínimo, quanto vendeu em 30 e 90 dias, última venda, para quantos dias dá o estoque.',
    esquema: { type: 'object', properties: { busca: { type: 'string' } }, required: ['busca'] }, roda: produto },
  { nome: 'cliente', exige: { perm: ['clientes.ver'] },
    descricao: 'Ficha de clientes pelo nome (busca parcial): compras, total, ticket, primeira e última compra, dias sem comprar, ritmo, segmento (fiel, sumindo…), quanto deve e vencido, o que mais compra, cashback.',
    esquema: { type: 'object', properties: { busca: { type: 'string' } }, required: ['busca'] }, roda: cliente },
  { nome: 'contas', exige: { perm: ['financeiro.ver'] },
    descricao: 'Contas em aberto a receber (quem me deve) ou a pagar (o que eu devo): total, vencido, por pessoa e a lista com vencimento e atraso. quais: vencidas, a_vencer (nos próximos N dias) ou todas.',
    esquema: { type: 'object', properties: { lado: { type: 'string', enum: ['receber', 'pagar'] }, quais: { type: 'string', enum: ['vencidas', 'a_vencer', 'todas'] }, dias: { type: 'integer' } }, required: ['lado'] },
    roda: contas },
  { nome: 'caixa', exige: { perm: ['financeiro.ver'] },
    descricao: 'Saldo do caixa hoje e o que vence para receber e pagar (vencido, 7 e 30 dias), saldo previsto em 30 dias e o que a maquininha ainda vai depositar.',
    esquema: { type: 'object', properties: {} }, roda: caixa },
  { nome: 'resultado', exige: { perm: ['relatorios', 'financeiro.ver'] },
    descricao: 'Resultado (DRE simples) de um período: faturamento, custo da mercadoria, despesas, lucro bruto, resultado e os gastos por categoria.',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: resultadoDoPeriodo },
  { nome: 'resultado_mensal', exige: { perm: ['relatorios', 'financeiro.ver'] },
    descricao: 'Série mês a mês (até 24 meses): resultado, nº de vendas e faturamento das vendas — para tendência e sazonalidade.',
    esquema: { type: 'object', properties: { meses: { type: 'integer' } } }, roda: resultadoMensal },
  { nome: 'estoque', exige: { perm: ['estoque.ver'], recurso: ['estoque'] },
    descricao: 'Estoque: o que repor (zerado, negativo, abaixo do mínimo), o que acaba em até 7 dias, o que está parado sem venda há 30 dias, os que mais saem e o valor em estoque.',
    esquema: { type: 'object', properties: {} }, roda: estoque },
  { nome: 'alertas', exige: { perm: ['relatorios'] },
    descricao: 'O que precisa de atenção hoje: queda de vendas, clientes grandes sumindo, inadimplência subindo, margem caindo, estoque parado, caixa fora do padrão, e as tarefas em aberto.',
    esquema: { type: 'object', properties: {} }, roda: alertas },
  { nome: 'pdv', exige: { perm: ['relatorios'], recurso: ['pdv'] },
    descricao: 'Frente de caixa num período: vendas, formas de pagamento e taxas, operadores e vendedores, horas, mais vendidos, promoções, cancelamentos, devoluções, diferenças de caixa, vales — e os turnos fora do padrão (muito cancelamento, desconto, gaveta aberta sem venda).',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: pdv },
  { nome: 'clientes', exige: { perm: ['clientes.ver'], recurso: ['crm'] },
    descricao: 'Base de clientes: quantos por segmento (fiéis, sumindo, perdidos, novos), quem está sumindo e mais comprava, maiores clientes e concentração, aniversariantes, e o resultado do cashback.',
    esquema: { type: 'object', properties: {} }, roda: clientesCrm },
  { nome: 'maquininha', exige: { perm: ['financeiro.ver'], recurso: ['pdv'] },
    descricao: 'Cartão: quanto a operadora ainda vai depositar por dia, o que está atrasado e os últimos depósitos conciliados com a taxa real cobrada.',
    esquema: { type: 'object', properties: {} }, roda: maquininha },
  { nome: 'compras', exige: { perm: ['estoque.ver'], recurso: ['reposicao'] },
    descricao: 'Reposição: QUANTO comprar de cada produto (giro × prazo do fornecedor + 30 dias + mínimo − estoque), o pedido sugerido por fornecedor e os pedidos de compra em aberto. Use para "o que comprar", "o que pedir ao fornecedor", "lista de compras".',
    esquema: { type: 'object', properties: {} }, roda: compras },
  { nome: 'equipe_vendas', exige: { perm: ['relatorios'], recurso: ['comissoes'] },
    descricao: 'Vendedores no mês: vendido, recebido, comissão (% e base), meta e quanto falta, ranking; e as metas da empresa no mês. Use para comissão, meta, "quem bateu a meta", desempenho da equipe.',
    esquema: { type: 'object', properties: { mes: { type: 'string', description: 'AAAA-MM (padrão: mês atual)' } } }, roda: equipeVendas },
  { nome: 'orcamentos', exige: { perm: [['orcamentos.ver', 'orcamentos.proprios']], recurso: ['orcamentos'] },
    descricao: 'Orçamentos/propostas: em aberto (valor, cliente, validade), aprovados, conversão e expirados.',
    esquema: { type: 'object', properties: {} }, roda: orcamentos },
  { nome: 'funil', exige: { perm: ['clientes.ver'], recurso: ['crm'] },
    descricao: 'Funil de vendas do CRM: oportunidades abertas por etapa e valor, previsto, ganhas e perdidas no período, conversão, motivos de perda, dias até fechar, contatos atrasados.',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: funil },
  { nome: 'notas_fiscais', exige: { perm: ['fiscal.ver'], recurso: ['fiscal'] },
    descricao: 'Notas fiscais emitidas no período (NF-e, NFC-e, NFS-e) por situação (autorizada, rejeitada, cancelada, processando) e valor, e as vendas sem nota autorizada.',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: notasFiscais },
  { nome: 'contratos', exige: { perm: ['financeiro.ver'], recurso: ['contratos'] },
    descricao: 'Contratos e receita recorrente mensal: cada contrato com valor, cliente/fornecedor, vigência, índice e próximo reajuste.',
    esquema: { type: 'object', properties: {} }, roda: contratos },
  { nome: 'fornecedores', exige: { perm: ['fornecedores.ver'] },
    descricao: 'Fornecedores: quanto se deve a cada um (em aberto e vencido), quanto se comprou e pagou no período, última compra.',
    esquema: { type: 'object', properties: { periodo: { type: 'string', enum: ['semana', 'mes', 'mes-anterior', 'ano'] } } }, roda: fornecedores },
  { nome: 'estoque_lojas', exige: { perm: ['estoque.ver'], recurso: ['multiempresa'] },
    descricao: 'Estoque entre as lojas do grupo (várias empresas na conta): o mesmo produto em cada loja e as transferências sugeridas.',
    esquema: { type: 'object', properties: {} }, roda: estoqueLojas },
  { nome: 'ajuda', exige: {},
    descricao: 'Como fazer algo no ZappyCore (passo a passo e onde fica): maquininha, Pix, nota fiscal, código de barras, PDV, cashback, importar, equipe e perfis, etc. Use quando perguntarem "como faço", "onde vejo", "dá para…" sobre o sistema.',
    esquema: { type: 'object', properties: { assunto: { type: 'string' } }, required: ['assunto'] }, roda: ajudaDoSistema },
  // --- o catálogo do Pergunte-me (consultas-catalogo.js)
  { nome: 'em_falta', exige: { perm: ['estoque.ver'], recurso: ['estoque'] },
    descricao: 'Produtos ZERADOS ou negativos agora: desde quando, quanto vendiam por dia e quanto deixaram de vender (estimativa); e quantos estão só abaixo do mínimo. Use para "o que está em falta", "o que acabou", "ruptura".',
    esquema: { type: 'object', properties: {} }, roda: K.emFalta },
  { nome: 'cobertura_estoque', exige: { perm: ['estoque.ver'], recurso: ['estoque'] },
    descricao: 'Para quantos dias dá o estoque de cada produto (ritmo de 30 dias) e quando acaba; busca opcional por nome. Use para "dias de estoque", "a coca dá até quando".',
    esquema: { type: 'object', properties: { busca: { type: 'string' } } }, roda: K.cobertura },
  { nome: 'custo_subiu', exige: { perm: ['relatorios', 'produtos.custo'], recurso: ['comparativo'] },
    descricao: 'Produtos cujo custo de compra subiu (ou caiu): custo médio dos últimos 30 dias × os 90 anteriores.',
    esquema: { type: 'object', properties: {} }, roda: K.custoSubiu },
  { nome: 'curva_abc', exige: { perm: ['relatorios'], recurso: ['comparativo'] },
    descricao: 'Curva ABC dos produtos pelo faturamento do período (padrão 90 dias): classe A (80% da venda), B e C, com a lista da classe A.',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: K.curvaAbc },
  { nome: 'vendidos_no_prejuizo', exige: { perm: ['relatorios', 'produtos.custo'], recurso: ['comparativo'] },
    descricao: 'Itens vendidos abaixo do custo no período e produtos com preço cadastrado menor que o custo.',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: K.vendidosNoPrejuizo },
  { nome: 'vendas_por_grade', exige: { perm: ['relatorios'], recurso: ['estoque'] },
    descricao: 'Vendas por variação de grade (Tamanho, Cor…): o que mais sai em cada eixo e as variações zeradas.',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: K.vendasPorGrade },
  { nome: 'devolucoes', exige: { perm: ['relatorios'], recurso: ['pdv'] },
    descricao: 'Trocas e devoluções do período: quantas, valor, % das vendas, como foi devolvido, motivos e produtos.',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: K.devolucoes },
  { nome: 'promocoes', exige: { perm: ['relatorios'], recurso: ['pdv'] },
    descricao: 'Promoções ativas hoje e o resultado de cada uma no período (vendas, quantidade, vendido, desconto dado).',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: K.promocoes },
  { nome: 'vendas_por_loja', exige: { perm: ['relatorios'], recurso: ['multiempresa'] },
    descricao: 'As lojas do grupo (matriz e filiais) lado a lado no mês: vendas, participação, ticket, a receber.',
    esquema: { type: 'object', properties: {} }, roda: K.vendasPorLoja },
  { nome: 'vendas_por_canal', exige: { perm: ['relatorios'] },
    descricao: 'Vendas por canal no período: balcão (PDV), orçamento aprovado, WhatsApp e painel.',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: K.vendasPorCanal },
  { nome: 'pagadores', exige: { perm: ['financeiro.ver'], recurso: ['inadimplencia'] },
    descricao: 'Pontualidade de cada cliente que compra a prazo (12 meses): nota A-D, contas pagas em dia, atraso médio, vencido agora, limite. Traz os bons pagadores, o ranking dos mais inadimplentes e quem estourou o limite.',
    esquema: { type: 'object', properties: {} }, roda: K.pagadores },
  { nome: 'credito_cliente', exige: { perm: ['clientes.ver'] },
    descricao: 'Crédito de UM cliente pelo nome: limite, em aberto, disponível, vencidas, maior atraso e nota. Use para "posso vender fiado pro João?".',
    esquema: { type: 'object', properties: { busca: { type: 'string' } }, required: ['busca'] }, roda: K.creditoDe },
  { nome: 'clientes_a_vista', exige: { perm: ['clientes.ver', 'relatorios'], recurso: ['relatorio_clientes'] },
    descricao: 'Quem paga à vista (dinheiro, Pix, cartão) e quem compra a prazo/fiado, por cliente (padrão 12 meses).',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: K.clientesAVista },
  { nome: 'frequencia_clientes', exige: { perm: ['clientes.ver'], recurso: ['crm'] },
    descricao: 'Clientes que mais voltam: ritmo (dias entre compras), compras, última compra e a próxima esperada.',
    esquema: { type: 'object', properties: {} }, roda: K.frequencia },
  { nome: 'campanhas', exige: { perm: ['clientes.ver'], recurso: ['crm'] },
    descricao: `Campanhas pelo WhatsApp e o retorno: enviadas, quantos compraram em até ${JANELA_RETORNO} dias e quanto.`,
    esquema: { type: 'object', properties: {} }, roda: K.campanhas },
  { nome: 'contas_atrasadas', exige: { perm: ['financeiro.ver'] },
    descricao: 'Contas A PAGAR vencidas e ainda em aberto, com fornecedor e dias de atraso.',
    esquema: { type: 'object', properties: {} }, roda: K.contasAtrasadas },
  { nome: 'contas_fixas', exige: { perm: ['financeiro.ver'] },
    descricao: 'Contas fixas (aluguel, internet…) a pagar e a receber: valor, dia do mês, próxima, total por mês.',
    esquema: { type: 'object', properties: {} }, roda: K.contasFixas },
  { nome: 'aprovacoes', exige: { perm: ['financeiro.ver'], recurso: ['aprovacoes'] },
    descricao: 'Pedidos de aprovação esperando decisão (pagamento alto, desconto, cancelamento de nota).',
    esquema: { type: 'object', properties: {} }, roda: K.aprovacoes },
  { nome: 'conciliacao', exige: { perm: ['financeiro.ver'], recurso: ['conciliacao'] },
    descricao: 'Extrato bancário importado: linhas que faltam conciliar, valores e quantas já têm sugestão.',
    esquema: { type: 'object', properties: {} }, roda: K.conciliacao },
  { nome: 'dre', exige: { perm: ['relatorios', 'financeiro.ver'], recurso: ['comparativo'] },
    descricao: 'DRE gerencial: receita bruta, deduções, custos variáveis, margem de contribuição, despesas fixas, EBITDA, resultado e PONTO DE EQUILÍBRIO, com o período anterior.',
    esquema: { type: 'object', properties: { periodo: { type: 'string', enum: ['mes', 'mes-anterior', 'trimestre', 'ano'] } } }, roda: K.dre },
  { nome: 'orcado_realizado', exige: { perm: ['relatorios', 'financeiro.ver'], recurso: ['projecao'] },
    descricao: 'Orçamento × realizado do mês (ou acumulado do ano): por grupo e as categorias que estouraram.',
    esquema: { type: 'object', properties: { acumulado: { type: 'boolean' } } }, roda: K.orcado },
  { nome: 'projecao_ano', exige: { perm: ['relatorios', 'financeiro.ver'], recurso: ['projecao'] },
    descricao: 'Como o ano deve fechar: vendido até o mês passado + projeção (histórico e sazonalidade) até dezembro, mês a mês, com o resultado.',
    esquema: { type: 'object', properties: {} }, roda: K.projecaoDoAno },
  { nome: 'turnos_caixa', exige: { perm: ['relatorios'], recurso: ['pdv'] },
    descricao: 'Fechamentos de caixa do PDV no período (padrão 7 dias): sobra/falta na gaveta por turno e os turnos fora do padrão.',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: K.turnos },
  { nome: 'operadores_caixa', exige: { perm: ['relatorios'], recurso: ['pdv'] },
    descricao: 'Por operador de caixa: turnos, vendido, descontos e %, cancelamentos e diferenças de caixa.',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: K.operadores },
  { nome: 'servicos', exige: { perm: ['relatorios'], recurso: ['servicos'] },
    descricao: 'Serviços do catálogo e quanto cada um vendeu no período (quantidade, receita, margem).',
    esquema: { type: 'object', properties: { ...PERIODO } }, roda: K.servicos },
  { nome: 'fiscal_ano', exige: { perm: ['financeiro.ver'], recurso: ['contador'] },
    descricao: 'Faturamento fiscal do ano mês a mês e, se MEI, o limite: quanto já usou, excesso e se passa do limite no ritmo atual.',
    esquema: { type: 'object', properties: {} }, roda: K.fiscalDoAno },
  { nome: 'imposto_mes', exige: { perm: ['financeiro.ver'], recurso: ['contador'] },
    descricao: 'Imposto do mês: regime, receita, DAS estimado (Simples) ou regra do MEI, e as pendências para o contador.',
    esquema: { type: 'object', properties: { mes: { type: 'string', description: 'AAAA-MM (padrão: mês atual)' } } }, roda: K.impostoDoMes },
  { nome: 'calcular', exige: {},
    descricao: 'Calculadora. OBRIGATÓRIA para qualquer conta (diferença, soma, média, variação %, projeção, quanto falta). Ex.: "(12500 - 9800) / 9800 * 100". Aceita + - * / ( ) e %.',
    esquema: { type: 'object', properties: { expressao: { type: 'string' } }, required: ['expressao'] },
    roda: async (ctx, a) => calcula(a.expressao) },
];

// O que mostra as compras e o funil da empresa inteira (de todos os vendedores).
// O vendedor "só as próprias vendas" não vê isso pela IA, como não vê no site:
// antes, "quem mais compra?" ou "como está o funil?" passava pela ferramenta.
export const DA_EMPRESA_TODA = new Set(['cliente', 'clientes', 'funil', 'frequencia_clientes', 'campanhas', 'clientes_a_vista']);

/** As ferramentas que esta pessoa, neste plano, pode usar. */
export function ferramentasPara({ plano, acesso }) {
  // perm: todas da lista; um item que é lista vale qualquer um dela (acesso.pode aceita lista)
  return FERRAMENTAS.filter((f) => (f.exige.perm ?? []).every((p) => acesso.pode(p)) && (f.exige.recurso ?? []).every((r) => planoPode(plano, r))
    && !(acesso.soProprias && DA_EMPRESA_TODA.has(f.nome)));
}

/** Tira ids e corta listas: menos tokens, nada que não sirva para a resposta. */
export function enxuga(x, nivel = 0) {
  if (Array.isArray(x)) return x.slice(0, 40).map((y) => enxuga(y, nivel + 1));
  if (x && typeof x === 'object' && !(x instanceof Date)) {
    const o = {};
    for (const [k, v] of Object.entries(x)) {
      if (k === 'id' || k.endsWith('_id') || k === 'telefone' || (typeof v === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(v))) continue;
      o[k] = enxuga(v, nivel + 1);
    }
    return o;
  }
  if (x instanceof Date) return x.toISOString();
  return x;
}

/** Roda uma ferramenta pelo nome, protegida: erro vira {erro}, nunca derruba a conversa. */
export async function usa(lista, nome, ctx, entrada) {
  const f = lista.find((x) => x.nome === nome);
  if (!f) return { erro: `Ferramenta ${nome} não disponível para este perfil ou plano.` };
  try {
    return enxuga(await f.roda(ctx, entrada ?? {}));
  } catch (e) {
    console.error(`analista: ${nome} falhou:`, e.message);
    return { erro: 'Não consegui consultar isso agora.' };
  }
}

/**
 * As mesmas consultas, para as respostas prontas (respostas-gestao.js): sem
 * chave de IA, "qual produto mais vendo?" sai do mesmo número que o analista
 * veria — uma conta só, dois jeitos de responder.
 */
export const CONSULTAS = {
  vendasResumo, vendasPor, produto, cliente, contas, caixa, resultado: resultadoDoPeriodo,
  estoque, alertas, pdv, clientes: clientesCrm, maquininha, estoqueLojas,
};
