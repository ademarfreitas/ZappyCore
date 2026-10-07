/**
 * Promoções automáticas do PDV: o desconto entra sozinho no carrinho, sem
 * digitar e sem o PIN do gerente (a promoção foi decidida pelo dono antes).
 *
 * Tipos:
 *   · percentual — X% de desconto (num produto, numa categoria ou na loja);
 *   · preco      — preço promocional fixo de um produto;
 *   · leve_pague — leve N, pague M (a cada N unidades, N−M saem de graça);
 *   · atacado    — a partir de N unidades, X% de desconto (preço de atacado).
 * Cada uma com período (início e fim) e, se quiser, dias da semana ("terça da
 * ração"). Um item recebe UMA promoção: a que dá o maior desconto. Item com
 * preço mexido à mão não entra em promoção (o operador já decidiu o preço).
 *
 * O cálculo é UMA função pura (`aplicaPromocoes`), a mesma no servidor e no
 * navegador (vai como texto para a tela, e funciona sem internet). O servidor
 * recalcula com as promoções do banco: o que o navegador manda não vale.
 */
import { consulta } from '../banco.js';

export const TIPOS = {
  percentual: 'Desconto em %',
  preco: 'Preço promocional',
  leve_pague: 'Leve N, pague M',
  atacado: 'Atacado: a partir de N unidades, % de desconto',
};
export const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];

/**
 * Pura e autossuficiente (vai para o navegador como texto: nada de fora dela).
 * `itens`: [{ produtoId, categoria, quantidade, preco, precoTabela }];
 * `promos`: as ativas; `hoje`: AAAA-MM-DD. Devolve, por item, { promocaoId, nome, desconto }
 * (desconto 0 e promocaoId null quando nenhuma vale).
 */
export function aplicaPromocoes(itens, promos, hoje) {
  var c2 = function (v) { return Math.round((Number(v) || 0) * 100) / 100; };
  var dia = new Date(Date.parse(hoje + 'T12:00:00Z')).getUTCDay();
  var vale = (promos || []).filter(function (p) {
    return p && p.ativa !== false && (!p.inicio || p.inicio <= hoje) && (!p.fim || p.fim >= hoje)
      && (!p.dias || !p.dias.length || p.dias.indexOf(dia) >= 0);
  });
  return (itens || []).map(function (i) {
    var q = Number(i.quantidade) || 0, preco = Number(i.preco) || 0;
    var nada = { promocaoId: null, nome: null, desconto: 0 };
    if (!(q > 0) || !(preco > 0)) return nada;
    if (i.precoTabela !== null && i.precoTabela !== undefined && Math.abs(Number(i.precoTabela) - preco) > 0.004) return nada;
    var melhor = nada;
    vale.forEach(function (p) {
      var alvo = p.produtoId ? p.produtoId === i.produtoId : p.categoria ? !!i.categoria && String(p.categoria).toLowerCase() === String(i.categoria).toLowerCase() : !!i.produtoId;
      if (!alvo) return;
      var d = 0, inteiras = Math.floor(q + 1e-9);
      if (p.tipo === 'percentual') d = q * preco * (Number(p.percentual) || 0) / 100;
      else if (p.tipo === 'preco' && p.produtoId && Number(p.preco) >= 0 && Number(p.preco) < preco) d = q * (preco - Number(p.preco));
      else if (p.tipo === 'leve_pague' && p.leve > p.pague && p.pague >= 1) d = Math.floor(inteiras / p.leve) * (p.leve - p.pague) * preco;
      else if (p.tipo === 'atacado' && q + 1e-9 >= (Number(p.minimo) || Infinity)) d = q * preco * (Number(p.percentual) || 0) / 100;
      d = c2(Math.min(d, q * preco));
      if (d > melhor.desconto) melhor = { promocaoId: p.id, nome: p.nome, desconto: d };
    });
    return melhor;
  });
}

/** Confere o formulário (puro). Devolve { ok, dados } ou { erro }. */
export function validaPromocao(f) {
  const tipo = String(f.tipo ?? '');
  if (!TIPOS[tipo]) return { erro: 'Escolha o tipo da promoção.' };
  const nome = String(f.nome ?? '').trim().slice(0, 60);
  if (!nome) return { erro: 'Dê um nome à promoção (aparece no carrinho e no cupom).' };
  const num = (v) => { const n = Number(String(v ?? '').replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? n : null; };
  const inteiro = (v) => { const n = Number(v); return Number.isInteger(n) ? n : null; };
  const data = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v ?? '') ? v : null);
  const d = {
    nome, tipo,
    produtoId: /^[0-9a-f-]{36}$/i.test(f.produto ?? '') ? f.produto : null,
    categoria: !f.produto && String(f.categoria ?? '').trim() ? String(f.categoria).trim().slice(0, 60) : null,
    percentual: null, preco: null, leve: null, pague: null, minimo: null,
    inicio: data(f.inicio), fim: data(f.fim),
    dias: [].concat(f.dias ?? []).map(Number).filter((x) => Number.isInteger(x) && x >= 0 && x <= 6),
  };
  if (d.inicio && d.fim && d.fim < d.inicio) return { erro: 'O fim vem antes do início.' };
  if (tipo === 'percentual' || tipo === 'atacado') {
    d.percentual = num(f.percentual);
    if (!(d.percentual > 0 && d.percentual <= 90)) return { erro: 'O desconto vai de 0,01% a 90%.' };
  }
  if (tipo === 'atacado') {
    d.minimo = num(f.minimo);
    if (!(d.minimo >= 2)) return { erro: 'Atacado: a partir de quantas unidades (2 ou mais)?' };
  }
  if (tipo === 'preco') {
    if (!d.produtoId) return { erro: 'Preço promocional é de um produto: escolha qual.' };
    d.preco = num(f.preco);
    if (!(d.preco >= 0)) return { erro: 'Digite o preço promocional.' };
  }
  if (tipo === 'leve_pague') {
    d.leve = inteiro(f.leve); d.pague = inteiro(f.pague);
    if (!(d.leve >= 2 && d.pague >= 1 && d.pague < d.leve && d.leve <= 100)) return { erro: 'Leve N, pague M: N maior que M (ex.: leve 3, pague 2).' };
  }
  return { ok: true, dados: d };
}

const COLUNAS = `id, nome, tipo, produto_id AS "produtoId", categoria, percentual::float AS percentual, preco::float AS preco, leve, pague,
  minimo::float AS minimo, inicio::text AS inicio, fim::text AS fim, dias, ativa`;

/** As promoções que valem hoje (ou a partir de hoje), para a tela e para a venda. */
export async function promocoesAtivas(casaId, hoje) {
  return (await consulta(`SELECT ${COLUNAS} FROM promocao WHERE casa_id = $1 AND ativa AND (fim IS NULL OR fim >= $2::date) ORDER BY nome`, [casaId, hoje])).rows;
}

/** Todas, com o que cada uma já deu de desconto (para a tela de promoções). */
export async function promocoesDaCasa(casaId) {
  return (await consulta(
    `SELECT ${COLUNAS.split(',').map((x) => `p.${x.trim()}`).join(', ')}, pr.nome AS produto,
            COALESCE(u.vendas, 0)::int AS vendas, COALESCE(u.desconto, 0)::float AS desconto_dado
       FROM promocao p LEFT JOIN produto pr ON pr.id = p.produto_id
       LEFT JOIN LATERAL (SELECT count(DISTINCT vi.venda_id) AS vendas, sum(vi.desconto_promocao) AS desconto
                            FROM venda_item vi JOIN venda v ON v.id = vi.venda_id AND v.status = 'confirmada'
                           WHERE vi.promocao_id = p.id) u ON true
      WHERE p.casa_id = $1 ORDER BY p.ativa DESC, p.criada_em DESC LIMIT 200`, [casaId])).rows;
}

export async function criaPromocao(casaId, f) {
  const v = validaPromocao(f);
  if (v.erro) return v;
  const d = v.dados;
  if (d.produtoId && !(await consulta('SELECT 1 FROM produto WHERE id = $1 AND casa_id = $2', [d.produtoId, casaId])).rowCount) return { erro: 'Produto não encontrado.' };
  const r = await consulta(
    `INSERT INTO promocao (casa_id, nome, tipo, produto_id, categoria, percentual, preco, leve, pague, minimo, inicio, fim, dias)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING id`,
    [casaId, d.nome, d.tipo, d.produtoId, d.categoria, d.percentual, d.preco, d.leve, d.pague, d.minimo, d.inicio, d.fim, d.dias]);
  return { ok: true, id: r.rows[0].id };
}

export async function encerraPromocao(casaId, id) {
  const r = await consulta('UPDATE promocao SET ativa = false, encerrada_em = now() WHERE id = $1 AND casa_id = $2 AND ativa', [id, casaId]);
  return r.rowCount ? { ok: true } : { erro: 'Promoção não encontrada.' };
}

/** As categorias de produto da empresa (para escolher o alvo). */
export async function categoriasDeProduto(casaId) {
  return (await consulta(`SELECT DISTINCT categoria FROM produto WHERE casa_id = $1 AND categoria IS NOT NULL AND categoria <> '' ORDER BY 1 LIMIT 200`, [casaId])).rows.map((r) => r.categoria);
}

/**
 * As promoções de cada item da venda, pelo SERVIDOR. Uma venda que ficou na
 * fila sem internet pode chegar depois de a promoção acabar: o desconto que o
 * navegador declarou vale se for EXATAMENTE o que aquela promoção (desta
 * empresa, que valia até 3 dias atrás) dá naquele item. Qualquer outro valor
 * é ignorado e vale o cálculo com as promoções de hoje.
 */
export async function promocoesDaVenda(casaId, itens, hoje) {
  const base = itens.map((i) => ({ produtoId: i?.produtoId ?? null, categoria: i?.categoria ?? null, quantidade: Number(i?.quantidade), preco: Number(i?.preco), precoTabela: i?.precoTabela ?? null }));
  const ativas = await promocoesAtivas(casaId, hoje);
  const calc = aplicaPromocoes(base, ativas, hoje);
  const declaradas = [...new Set(itens.map((i) => i?.promocaoId).filter((x) => /^[0-9a-f-]{36}$/i.test(x ?? '')))];
  if (!declaradas.length) return calc;
  const tres = new Date(Date.parse(`${hoje}T12:00:00Z`) - 3 * 86400000).toISOString().slice(0, 10);
  const recentes = new Map((await consulta(
    `SELECT ${COLUNAS} FROM promocao WHERE casa_id = $1 AND id = ANY($2::uuid[]) AND (fim IS NULL OR fim >= $3::date)
        AND (ativa OR encerrada_em >= $3::date)`, [casaId, declaradas, tres])).rows.map((p) => [p.id, p]));
  return calc.map((c, k) => {
    const decl = itens[k]?.promocaoId, p = recentes.get(decl);
    if (!p || decl === c.promocaoId) return c;
    const so = aplicaPromocoes([base[k]], [{ ...p, ativa: true, inicio: null, fim: null, dias: [] }], hoje)[0];
    return Math.abs(so.desconto - Number(itens[k]?.promo ?? 0)) < 0.005 && so.desconto > 0 ? so : c;
  });
}
