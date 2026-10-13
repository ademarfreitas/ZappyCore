/**
 * As medidas do CRM, calculadas das vendas na hora (nada é digitado).
 *
 * RITMO: o intervalo médio entre os dias de compra de um cliente. Quem compra
 * gás a cada 30 dias e quem compra móvel a cada 2 anos não "somem" no mesmo
 * prazo — o segmento usa o ritmo DELE, e para quem comprou uma vez só, o ritmo
 * típico da loja (a mediana dos clientes que voltaram).
 *
 * SEGMENTO (um por cliente, na ordem de prioridade):
 *   perdido  — passou de 3× o ritmo (e de 60 dias) sem comprar
 *   sumindo  — passou de 1,5× o ritmo
 *   novo     — 1ª compra nos últimos 30 dias
 *   fiel     — 3+ compras e dentro do ritmo
 *   ativo    — o resto de quem compra
 *   nunca    — cadastrado, nunca comprou
 * MARCAS (somam ao segmento): maior (20% que mais compram), deve, aniversário.
 */
import { consulta } from '../banco.js';

const DIA = 86400000;
const t = (iso) => Date.parse(`${String(iso).slice(0, 10)}T12:00:00Z`);
export const diasEntre = (a, b) => Math.round((t(b) - t(a)) / DIA);
export const somaDias = (iso, n) => new Date(t(iso) + n * DIA).toISOString().slice(0, 10);
const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

export const SEGMENTOS = {
  fiel: { rotulo: 'Fiéis', um: 'Fiel', ic: '⭐', acao: 'Agradeça e peça uma indicação.' },
  novo: { rotulo: 'Novos', um: 'Novo', ic: '🌱', acao: 'Pós-venda: pergunte se gostou e ofereça a 2ª compra.' },
  ativo: { rotulo: 'Ativos', um: 'Ativo', ic: '🙂', acao: 'Mantenha o contato com novidades.' },
  sumindo: { rotulo: 'Sumindo', um: 'Sumindo', ic: '⏰', acao: 'Passou do ritmo normal: mande um "sentimos sua falta".' },
  perdido: { rotulo: 'Perdidos', um: 'Perdido', ic: '🧊', acao: 'Reative com uma oferta especial.' },
  nunca: { rotulo: 'Nunca compraram', um: 'Sem compras', ic: '📇', acao: 'Cadastrado e sem compra: convide para conhecer.' },
};
export const ORDEM_SEGMENTOS = ['sumindo', 'perdido', 'novo', 'fiel', 'ativo', 'nunca'];

export const ORIGENS = {
  indicacao: 'Indicação', instagram: 'Instagram', facebook: 'Facebook', google: 'Google', whatsapp: 'WhatsApp',
  balcao: 'Balcão / passou na porta', site: 'Site', evento: 'Evento / feira', outro: 'Outro',
};

const FORMAS = { dinheiro: 'Dinheiro', pix: 'Pix', debito: 'Débito', credito: 'Crédito', cartao: 'Cartão', caderneta: 'Caderneta',
  vale: 'Vale-troca', boleto: 'Boleto', transferencia: 'Transferência', vista: 'À vista', prazo: 'A prazo', parcelado: 'Parcelado' };
export const rotuloForma = (f) => (f ? FORMAS[String(f).toLowerCase()] ?? String(f).charAt(0).toUpperCase() + String(f).slice(1) : null);
export const DIAS_SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];

/** Intervalo médio (dias) entre os dias de compra; null com menos de 2 dias distintos. */
export function ritmoDe({ primeira, ultima, dias }) {
  if (!primeira || !ultima || !(dias >= 2)) return null;
  const r = diasEntre(primeira, ultima) / (dias - 1);
  return r > 0 ? Math.max(1, Math.round(r)) : null;
}

/** O ritmo típico da loja: a mediana dos ritmos (30 se ninguém voltou ainda). */
export function ritmoDaLoja(ritmos) {
  const v = ritmos.filter((x) => x > 0).sort((a, b) => a - b);
  if (v.length < 3) return 30;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : Math.round((v[m - 1] + v[m]) / 2);
}

/** O segmento de um cliente. `m` = { compras, primeira, ultima, ritmo }. */
export function classifica(m, hoje, ritmoLoja = 30) {
  if (!m.compras || !m.ultima) return 'nunca';
  const parado = diasEntre(m.ultima, hoje);
  const ritmo = m.ritmo ?? ritmoLoja;
  if (parado > Math.max(3 * ritmo, 60)) return 'perdido';
  if (parado > Math.max(1.5 * ritmo, 21)) return 'sumindo';
  if (m.compras === 1 && diasEntre(m.primeira, hoje) <= 30) return 'novo';
  if (m.compras >= 3 && parado <= ritmo * 1.2) return 'fiel';
  return 'ativo';
}

/** Quantos dias faltam para o aniversário (0 = hoje); null sem data. 29/02 vira 28/02 no ano comum. */
export function diasParaAniversario(aniversario, hoje) {
  if (!aniversario) return null;
  const [, mm, dd] = String(aniversario).slice(0, 10).split('-').map(Number);
  const ano = Number(hoje.slice(0, 4));
  const data = (a) => {
    const bissexto = (a % 4 === 0 && a % 100 !== 0) || a % 400 === 0;
    const d = mm === 2 && dd === 29 && !bissexto ? 28 : dd;
    return `${a}-${String(mm).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };
  let n = diasEntre(hoje, data(ano));
  if (n < 0) n = diasEntre(hoje, data(ano + 1));
  return n;
}

/**
 * Junta as medidas de todos os clientes: ritmo, próxima compra esperada,
 * atraso, segmento e as marcas. Pura: o teste chama direto.
 */
export function mede(linhas, hoje) {
  const base = linhas.map((l) => ({ ...l, compras: Number(l.compras ?? 0), total: cent(l.total), deve: cent(l.deve), dias: Number(l.dias ?? 0) }));
  for (const c of base) c.ritmo = ritmoDe(c);
  const loja = ritmoDaLoja(base.map((c) => c.ritmo).filter(Boolean));
  // "maiores": os 20% que mais compraram (só entre quem comprou; no mínimo 1)
  const compradores = base.filter((c) => c.total > 0).sort((a, b) => b.total - a.total);
  const corte = compradores.length ? compradores[Math.max(0, Math.ceil(compradores.length * 0.2) - 1)].total : Infinity;
  for (const c of base) {
    c.segmento = classifica(c, hoje, loja);
    c.parado = c.ultima ? diasEntre(c.ultima, hoje) : null;
    const r = c.ritmo ?? (c.compras ? loja : null);
    c.proxima = c.ultima && r ? somaDias(c.ultima, r) : null;
    c.atraso = c.proxima ? Math.max(0, diasEntre(c.proxima, hoje)) : 0;
    c.ticket = c.compras ? cent(c.total / c.compras) : 0;
    c.maior = c.total > 0 && c.total >= corte;
    c.aniversarioEm = diasParaAniversario(c.aniversario, hoje);
    c.ofertas = !!c.ofertas_aceite_em;
    // respondeu SAIR a uma cobrança do Zappy (cobranca/regua.js): não recebe campanha nenhuma
    c.descadastrado = !!c.descadastrado_em;
  }
  return { clientes: base, ritmoLoja: loja };
}

/** Os clientes da empresa com as medidas (a base de tudo do CRM). */
export async function clientesComMedidas(casaId, hoje) {
  const r = await consulta(
    `WITH a AS (
        SELECT cliente_id, count(*)::int AS compras, sum(total)::float AS total,
               min(data)::text AS primeira, max(data)::text AS ultima, count(DISTINCT data)::int AS dias
          FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND cliente_id IS NOT NULL GROUP BY cliente_id),
      d AS (
        SELECT cliente_id, sum(valor - valor_baixado)::float AS deve
          FROM movimento WHERE casa_id = $1 AND tipo = 'entrada' AND situacao = 'pendente' AND cancelado_em IS NULL AND cliente_id IS NOT NULL
         GROUP BY cliente_id),
      e AS (SELECT cliente_id, array_agg(etiqueta ORDER BY etiqueta) AS etiquetas FROM cliente_etiqueta WHERE casa_id = $1 GROUP BY cliente_id)
     SELECT c.id, c.nome, c.telefone, c.cidade, c.uf, c.aniversario::text AS aniversario, c.origem,
            c.ofertas_aceite_em, c.descadastrado_em, c.proximo_contato::text AS proximo_contato, c.proximo_passo, c.criado_em::date::text AS desde,
            COALESCE(a.compras, 0) AS compras, COALESCE(a.total, 0) AS total, a.primeira, a.ultima, COALESCE(a.dias, 0) AS dias,
            COALESCE(d.deve, 0) AS deve, COALESCE(e.etiquetas, '{}') AS etiquetas
       FROM cliente c LEFT JOIN a ON a.cliente_id = c.id LEFT JOIN d ON d.cliente_id = c.id LEFT JOIN e ON e.cliente_id = c.id
      WHERE c.casa_id = $1`, [casaId]);
  return mede(r.rows, hoje);
}

/** O que o cliente compra, como e quando — para a ficha. */
export async function perfilDeCompra(casaId, clienteId) {
  const [itens, formas, dias, canais, categorias, sugestoes] = await Promise.all([
    consulta(
      `SELECT COALESCE(p.nome, i.descricao) AS nome, i.produto_id, p.tipo, count(DISTINCT v.id)::int AS vezes,
              sum(i.quantidade)::float AS quantidade, sum(i.total)::float AS total, max(v.data)::text AS ultima
         FROM venda_item i JOIN venda v ON v.id = i.venda_id AND v.casa_id = i.casa_id LEFT JOIN produto p ON p.id = i.produto_id
        WHERE v.casa_id = $1 AND v.cliente_id = $2 AND v.status = 'confirmada'
        GROUP BY 1, 2, 3 ORDER BY vezes DESC, total DESC LIMIT 8`, [casaId, clienteId]),
    // a forma do PDV (venda_pagamento) ou a dita na venda; a venda do WhatsApp
    // não guarda "pix/dinheiro", então vale o que o caixa mostra: à vista, a prazo, parcelado
    consulta(
      `SELECT forma, count(DISTINCT id)::int AS n FROM (
         SELECT v.id, COALESCE(vp.forma, v.forma_pagamento,
                  (SELECT CASE WHEN max(m.parcela_total) > 1 THEN 'parcelado'
                               WHEN bool_and(m.situacao = 'baixado' AND m.baixado_em <= v.data) THEN 'vista' ELSE 'prazo' END
                     FROM movimento m WHERE m.venda_id = v.id AND m.cancelado_em IS NULL)) AS forma
           FROM venda v LEFT JOIN venda_pagamento vp ON vp.venda_id = v.id
          WHERE v.casa_id = $1 AND v.cliente_id = $2 AND v.status = 'confirmada') x
        WHERE forma IS NOT NULL GROUP BY 1 ORDER BY n DESC LIMIT 3`, [casaId, clienteId]),
    consulta(
      `SELECT extract(dow FROM data)::int AS dia, count(*)::int AS n FROM venda
        WHERE casa_id = $1 AND cliente_id = $2 AND status = 'confirmada' GROUP BY 1 ORDER BY n DESC LIMIT 1`, [casaId, clienteId]),
    consulta(
      `SELECT CASE WHEN caixa_sessao_id IS NOT NULL THEN 'balcão (PDV)' WHEN proposta_id IS NOT NULL THEN 'orçamento' ELSE 'WhatsApp / painel' END AS canal,
              count(*)::int AS n
         FROM venda WHERE casa_id = $1 AND cliente_id = $2 AND status = 'confirmada' GROUP BY 1 ORDER BY n DESC`, [casaId, clienteId]),
    consulta(
      `SELECT p.categoria, sum(i.total)::float AS total FROM venda_item i JOIN venda v ON v.id = i.venda_id AND v.casa_id = i.casa_id
         JOIN produto p ON p.id = i.produto_id
        WHERE v.casa_id = $1 AND v.cliente_id = $2 AND v.status = 'confirmada' AND p.categoria IS NOT NULL AND p.categoria <> ''
        GROUP BY 1 ORDER BY total DESC LIMIT 5`, [casaId, clienteId]),
    sugestoesPara(casaId, clienteId),
  ]);
  return {
    itens: itens.rows,
    formas: formas.rows.map((f) => ({ ...f, rotulo: rotuloForma(f.forma) })),
    diaPreferido: dias.rows[0] ? DIAS_SEMANA[dias.rows[0].dia] : null,
    canais: canais.rows,
    categorias: categorias.rows.map((c) => c.categoria),
    sugestoes,
  };
}

/**
 * "Quem leva o que ele leva costuma levar também…": produtos que pelo menos
 * dois clientes parecidos compraram e ele ainda não. Da própria loja — sem
 * modelo de fora, sem mandar dado para ninguém.
 */
export async function sugestoesPara(casaId, clienteId) {
  return (await consulta(
    `WITH meus AS (
        SELECT DISTINCT i.produto_id FROM venda_item i JOIN venda v ON v.id = i.venda_id AND v.casa_id = i.casa_id
         WHERE v.casa_id = $1 AND v.cliente_id = $2 AND v.status = 'confirmada' AND i.produto_id IS NOT NULL),
      parecidos AS (
        SELECT DISTINCT v.cliente_id FROM venda_item i JOIN venda v ON v.id = i.venda_id AND v.casa_id = i.casa_id
         WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.cliente_id IS NOT NULL AND v.cliente_id <> $2
           AND i.produto_id IN (SELECT produto_id FROM meus))
     SELECT p.id, p.nome, p.preco::float AS preco, count(DISTINCT v.cliente_id)::int AS clientes
       FROM venda_item i JOIN venda v ON v.id = i.venda_id AND v.casa_id = i.casa_id JOIN produto p ON p.id = i.produto_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.cliente_id IN (SELECT cliente_id FROM parecidos)
        AND i.produto_id NOT IN (SELECT produto_id FROM meus) AND p.ativo
      GROUP BY p.id, p.nome, p.preco HAVING count(DISTINCT v.cliente_id) >= 2
      ORDER BY clientes DESC, p.nome LIMIT 3`, [casaId, clienteId])).rows;
}

/** Os clientes que já compraram um produto (para "chegou mercadoria" e para o filtro). */
export async function compradoresDe(casaId, produtoIds) {
  if (!produtoIds.length) return [];
  return (await consulta(
    `SELECT v.cliente_id, i.produto_id, max(v.data)::text AS ultima, count(DISTINCT v.id)::int AS vezes
       FROM venda_item i JOIN venda v ON v.id = i.venda_id AND v.casa_id = i.casa_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.cliente_id IS NOT NULL AND i.produto_id = ANY($2::uuid[])
      GROUP BY 1, 2`, [casaId, produtoIds])).rows;
}
