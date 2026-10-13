/**
 * Lote e validade (só nos produtos com "controla lote").
 *
 * A entrada diz o lote e a validade; a saída consome o que VENCE PRIMEIRO
 * (FEFO). O vencido não sai numa venda enquanto houver lote bom: ele fica com
 * saldo e aparece no alerta "vencidos com saldo" para o dono descartar ou
 * devolver ao fornecedor. Só se não houver mais lote bom a venda consome o
 * vencido (a mercadoria saiu; o registro é que estava atrás) — e avisa.
 *
 * Cada movimento de estoque que mexe num lote deixa uma linha em
 * estoque_lote_mov: é por ela que o desfazer e a devolução do cliente
 * devolvem ao lote de onde saiu.
 *
 * O depósito principal é sempre guardado como vazio (deposito.js).
 */
import { consulta, transacao } from './banco.js';
import { aplicaEntradaDeCusto, custoDoMovimento } from './custo.js';
import { normalizaDeposito, mexeNoDeposito } from './deposito.js';

const q3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const ISO = /^\d{4}-\d{2}-\d{2}$/;
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
export const DIAS_DO_ALERTA = 30;

/** "L-2026/10", "lote 123": o texto do lote, limpo. Pura. */
export const limpaLote = (t) => String(t ?? '').replace(/^\s*lote\s*/i, '').replace(/\s+/g, ' ').trim().slice(0, 40);

/** "31/12/2026", "2026-12-31", "12/2026" (fim do mês) → ISO, ou null. Pura. */
export function dataDeValidade(t) {
  const s = String(t ?? '').trim();
  if (!s) return null;
  if (ISO.test(s)) return s;
  let m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{2}|\d{4})$/);
  if (m) {
    const ano = m[3].length === 2 ? `20${m[3]}` : m[3];
    const iso = `${ano}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
    return new Date(`${iso}T12:00:00Z`).toISOString().slice(0, 10) === iso ? iso : null;
  }
  m = s.match(/^(\d{1,2})\/(\d{4})$/);
  if (m && Number(m[1]) >= 1 && Number(m[1]) <= 12) {
    const fim = new Date(Date.UTC(Number(m[2]), Number(m[1]), 0, 12));
    return fim.toISOString().slice(0, 10);
  }
  return null;
}

/**
 * A ordem de saída (pura): primeiro os lotes bons, do que vence antes ao que
 * vence depois (sem validade por último); só então os vencidos. Devolve
 * { usa: [{ id, quantidade, vencido }], falta } — `falta` é o que nenhum lote cobre.
 */
export function planoFefo(lotes, quantidade, hoje) {
  const bom = (l) => !l.validade || l.validade >= hoje;
  const ordem = [...lotes].filter((l) => Number(l.quantidade) > 0).sort((a, b) => {
    if (bom(a) !== bom(b)) return bom(a) ? -1 : 1;
    const va = a.validade ?? '9999-12-31', vb = b.validade ?? '9999-12-31';
    return va < vb ? -1 : va > vb ? 1 : String(a.criado_em ?? '').localeCompare(String(b.criado_em ?? ''));
  });
  let resta = q3(quantidade);
  const usa = [];
  for (const l of ordem) {
    if (resta <= 0) break;
    const q = q3(Math.min(resta, Number(l.quantidade)));
    usa.push({ id: l.id, lote: l.lote, validade: l.validade ?? null, quantidade: q, vencido: !bom(l) });
    resta = q3(resta - q);
  }
  return { usa, falta: Math.max(0, resta) };
}

/** O produto controla lote? (dentro da transação de quem chama) */
export async function controlaLote(c, casaId, produtoId) {
  return !!(await c.query('SELECT controla_lote FROM produto WHERE id = $1 AND casa_id = $2', [produtoId, casaId])).rows[0]?.controla_lote;
}

/** Entrada num lote (soma se o lote já existe no depósito). Dentro de uma transação. */
export async function entraNoLote(c, { casaId, produtoId, depositoId = null, lote, validade = null, quantidade, movimentoId = null, notaCompraId = null, vendaId = null }) {
  const nome = limpaLote(lote) || 'sem lote';
  const val = ISO.test(validade ?? '') ? validade : null;
  const l = (await c.query(
    `INSERT INTO estoque_lote (casa_id, produto_id, deposito_id, lote, validade, quantidade, entrou, nota_compra_id)
     VALUES ($1, $2, $3, $4, $5, $6, $6, $7)
     ON CONFLICT (produto_id, COALESCE(deposito_id, '00000000-0000-0000-0000-000000000000'::uuid), lote, COALESCE(validade, '2999-12-31'::date))
     DO UPDATE SET quantidade = estoque_lote.quantidade + EXCLUDED.quantidade, entrou = estoque_lote.entrou + EXCLUDED.entrou
     RETURNING id`, [casaId, produtoId, depositoId, nome, val, q3(quantidade), notaCompraId])).rows[0];
  await c.query('INSERT INTO estoque_lote_mov (casa_id, lote_id, movimento_id, venda_id, quantidade) VALUES ($1, $2, $3, $4, $5)',
    [casaId, l.id, movimentoId, vendaId, q3(quantidade)]);
  return { id: l.id, lote: nome, validade: val };
}

/**
 * Saída por FEFO no depósito. Dentro de uma transação. Devolve
 * { usados: [{ lote, validade, quantidade, vencido }], semLote, vencido }.
 */
export async function consomeLotes(c, { casaId, produtoId, depositoId = null, quantidade, movimentoId = null, vendaId = null, hoje = null }) {
  const dia = hoje ?? new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
  const lotes = (await c.query(
    `SELECT id, lote, validade::text AS validade, quantidade::float AS quantidade, criado_em FROM estoque_lote
      WHERE casa_id = $1 AND produto_id = $2 AND deposito_id IS NOT DISTINCT FROM $3 AND quantidade > 0 FOR UPDATE`,
    [casaId, produtoId, depositoId])).rows;
  const p = planoFefo(lotes, quantidade, dia);
  for (const u of p.usa) {
    await c.query('UPDATE estoque_lote SET quantidade = quantidade - $2 WHERE id = $1', [u.id, u.quantidade]);
    await c.query('INSERT INTO estoque_lote_mov (casa_id, lote_id, movimento_id, venda_id, quantidade) VALUES ($1, $2, $3, $4, $5)',
      [casaId, u.id, movimentoId, vendaId, -u.quantidade]);
  }
  return { usados: p.usa.map(({ lote, validade, quantidade: q, vencido }) => ({ lote, validade, quantidade: q, vencido })), semLote: p.falta, vencido: p.usa.some((u) => u.vencido) };
}

/**
 * Devolução do cliente: o que volta entra nos lotes de onde a venda tirou
 * (primeiro no que vence por último — o mais vendável). O que passar do que
 * saiu de lote fica sem lote.
 */
export async function devolveAosLotes(c, { casaId, produtoId, vendaId, quantidade, movimentoId = null }) {
  const saidos = (await c.query(
    `SELECT l.id, -sum(m.quantidade)::float AS saiu FROM estoque_lote_mov m JOIN estoque_lote l ON l.id = m.lote_id
      WHERE m.casa_id = $1 AND m.venda_id = $2 AND l.produto_id = $3
      GROUP BY l.id, l.validade HAVING -sum(m.quantidade) > 0 ORDER BY l.validade DESC NULLS FIRST`, [casaId, vendaId, produtoId])).rows;
  let resta = q3(quantidade);
  for (const s of saidos) {
    if (resta <= 0) break;
    const q = q3(Math.min(resta, s.saiu));
    await c.query('UPDATE estoque_lote SET quantidade = quantidade + $2 WHERE id = $1', [s.id, q]);
    await c.query('INSERT INTO estoque_lote_mov (casa_id, lote_id, movimento_id, venda_id, quantidade) VALUES ($1, $2, $3, $4, $5)', [casaId, s.id, movimentoId, vendaId, q]);
    resta = q3(resta - q);
  }
  return { semLote: resta };
}

/** Desfaz o que estes movimentos fizeram nos lotes (antes de apagá-los). Dentro de uma transação. */
export async function desfazLotes(c, casaId, movimentoIds) {
  if (!movimentoIds?.length) return;
  await c.query(
    `UPDATE estoque_lote l SET quantidade = GREATEST(0, l.quantidade - m.q)
       FROM (SELECT lote_id, sum(quantidade) AS q FROM estoque_lote_mov WHERE casa_id = $1 AND movimento_id = ANY($2::uuid[]) GROUP BY lote_id) m
      WHERE l.id = m.lote_id`, [casaId, movimentoIds]);
}

/** Liga ou desliga o "controla lote" do produto. */
export async function defineControlaLote(casaId, produtoId, sim) {
  const r = await consulta(`UPDATE produto SET controla_lote = $3, atualizado_em = now() WHERE id = $1 AND casa_id = $2 AND tipo = 'produto' RETURNING nome`, [produtoId, casaId, !!sim]);
  return r.rowCount ? { ok: true, nome: r.rows[0].nome } : { erro: 'Produto não encontrado.' };
}

/**
 * Os alertas: lotes VENCIDOS que ainda têm saldo e os que vencem nos
 * próximos `dias` (30). Com o valor parado pelo custo do produto.
 */
export async function alertasDeValidade(casaId, hoje, dias = DIAS_DO_ALERTA) {
  const r = (await consulta(
    `SELECT l.id, l.lote, l.validade::text AS validade, l.quantidade::float AS quantidade, p.id AS produto_id, p.nome AS produto,
            p.custo::float AS custo, COALESCE(d.nome, 'Principal') AS deposito, (l.validade - $2::date) AS dias
       FROM estoque_lote l JOIN produto p ON p.id = l.produto_id LEFT JOIN deposito d ON d.id = l.deposito_id
      WHERE l.casa_id = $1 AND l.quantidade > 0 AND l.validade IS NOT NULL AND l.validade <= $2::date + $3::int AND p.ativo
      ORDER BY l.validade, p.nome`, [casaId, hoje, dias])).rows.map((x) => ({ ...x, valor: Math.round(x.quantidade * x.custo * 100) / 100 }));
  const vencidos = r.filter((x) => x.validade < hoje), vencendo = r.filter((x) => x.validade >= hoje);
  const soma = (l) => Math.round(l.reduce((s, x) => s + x.valor, 0) * 100) / 100;
  return { vencidos, vencendo, total: { vencidos: vencidos.length, vencendo: vencendo.length, valorVencido: soma(vencidos), valorVencendo: soma(vencendo) }, ate: somaDias(hoje, dias) };
}

/** Os lotes com saldo e os produtos que controlam lote (a tela). */
export async function lotesDaCasa(casaId) {
  const [lotes, produtos] = await Promise.all([
    consulta(`SELECT l.id, l.lote, l.validade::text AS validade, l.quantidade::float AS quantidade, l.entrou::float AS entrou, p.nome AS produto, p.id AS produto_id,
                     COALESCE(d.nome, 'Principal') AS deposito
                FROM estoque_lote l JOIN produto p ON p.id = l.produto_id LEFT JOIN deposito d ON d.id = l.deposito_id
               WHERE l.casa_id = $1 AND l.quantidade > 0 ORDER BY l.validade NULLS LAST, p.nome LIMIT 1000`, [casaId]),
    consulta(`SELECT p.id, p.nome, p.controla_lote, p.estoque::float AS estoque,
                     COALESCE((SELECT sum(quantidade) FROM estoque_lote l WHERE l.produto_id = p.id), 0)::float AS em_lote
                FROM produto p WHERE p.casa_id = $1 AND p.ativo AND p.tipo = 'produto' ORDER BY p.controla_lote DESC, p.nome LIMIT 3000`, [casaId]),
  ]);
  return { lotes: lotes.rows, produtos: produtos.rows };
}

/**
 * Entrada de mercadoria com lote e validade (a tela de lotes): soma ao
 * estoque, ao lote e ao depósito, numa transação. O custo passa por
 * aplicaEntradaDeCusto (custo.js).
 */
export async function entradaComLote(casaId, { produtoId, quantidade, lote, validade, custo = null, depositoId = null, pessoaId = null }) {
  const q = q3(String(quantidade ?? '').replace(',', '.'));
  if (!(q > 0) || q > 1e6) return { erro: 'Digite a quantidade que chegou.' };
  const nome = limpaLote(lote);
  if (!nome) return { erro: 'Digite o lote (está na embalagem).' };
  const val = dataDeValidade(validade);
  if (String(validade ?? '').trim() && !val) return { erro: 'Validade inválida. Use dia/mês/ano (ou mês/ano).' };
  const cu = custo === null || custo === undefined || String(custo).trim() === '' ? null : Number(String(custo).replace(/\./g, '').replace(',', '.'));
  if (cu !== null && !(cu >= 0)) return { erro: 'Custo inválido.' };
  return transacao(async (c) => {
    const p = (await c.query(`SELECT id, nome, tipo FROM produto WHERE id = $1 AND casa_id = $2 AND ativo FOR UPDATE`, [produtoId, casaId])).rows[0];
    if (!p || p.tipo !== 'produto') return { erro: 'Produto não encontrado.' };
    const dep = await normalizaDeposito(c, casaId, depositoId);
    if (dep.erro) return dep;
    const e = await aplicaEntradaDeCusto(c, { casaId, produtoId: p.id, quantidade: q, custoUnitario: cu });
    const mov = (await c.query(`INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, motivo, deposito_id, custo_unitario, custo_anterior, custo_medio)
      VALUES ($1, $2, 'entrada', $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
      [casaId, p.id, q, e.estoque, `entrada do lote ${nome}`.slice(0, 80), dep.id, ...custoDoMovimento(e)])).rows[0];
    await mexeNoDeposito(c, casaId, p.id, dep.id, q);
    // dar entrada com lote liga o controle no produto (senão a venda não consumiria o lote)
    await c.query('UPDATE produto SET controla_lote = true WHERE id = $1 AND NOT controla_lote', [p.id]);
    await entraNoLote(c, { casaId, produtoId: p.id, depositoId: dep.id, lote: nome, validade: val, quantidade: q, movimentoId: mov.id });
    return { ok: true, produto: p.nome, quantidade: q, lote: nome, validade: val, estoque: e.estoque };
  });
}
