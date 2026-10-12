/**
 * Vários depósitos na mesma empresa (a loja, o depósito dos fundos, o galpão).
 *
 * A regra que deixa o resto do sistema intacto: produto.estoque continua
 * sendo o TOTAL da empresa, e estoque_deposito guarda só o saldo dos
 * depósitos que não são o principal. O principal é o que sobra:
 *
 *     principal = produto.estoque − soma dos outros depósitos
 *
 * Então tudo o que já mexe em produto.estoque sem saber de depósito (venda
 * pelo WhatsApp, contagem, importação, desfazer) mexe no principal, que é
 * onde a mercadoria sempre esteve. Quem sabe o depósito (o caixa do PDV, a
 * entrada com lote, a transferência entre depósitos) mexe também no saldo
 * dele aqui. Empresa sem depósito extra não muda nada.
 *
 * O depósito principal é guardado como VAZIO (null) nos movimentos e nos
 * lotes: o id da linha "principal" e o null são a mesma coisa.
 */
import { consulta, transacao } from './banco.js';
import { consomeLotes, entraNoLote, desfazLotes, controlaLote } from './lote.js';

const q3 = (v) => Math.round((Number(v) || 0) * 1000) / 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const exec = (c) => (c ? (sql, p) => c.query(sql, p) : consulta);
export const NOME_DO_PRINCIPAL = 'Loja';

/** Os depósitos da empresa, o principal primeiro. Sem nenhum criado: só o principal (virtual). */
export async function depositosDaCasa(casaId, c = null) {
  const r = (await exec(c)(`SELECT id, nome, principal, ativo FROM deposito WHERE casa_id = $1 ORDER BY principal DESC, nome`, [casaId])).rows;
  if (!r.some((d) => d.principal)) r.unshift({ id: null, nome: NOME_DO_PRINCIPAL, principal: true, ativo: true, virtual: true });
  return r;
}

/**
 * O depósito como ele é guardado: null para o principal (ou nenhum), o id
 * para os outros. Id que não é desta empresa, ou desativado, é erro.
 */
export async function normalizaDeposito(c, casaId, depositoId) {
  if (!depositoId) return { id: null, principal: true };
  if (!UUID.test(String(depositoId))) return { erro: 'Depósito inválido.' };
  const d = (await exec(c)('SELECT id, nome, principal, ativo FROM deposito WHERE id = $1 AND casa_id = $2', [depositoId, casaId])).rows[0];
  if (!d) return { erro: 'Depósito não encontrado.' };
  if (d.principal) return { id: null, principal: true, nome: d.nome };
  if (!d.ativo) return { erro: `O depósito ${d.nome} está desativado.` };
  return { id: d.id, principal: false, nome: d.nome };
}

/** Cria um depósito (o principal nasce junto, na primeira vez). */
export async function criaDeposito(casaId, nome, { nomePrincipal = NOME_DO_PRINCIPAL } = {}) {
  const n = String(nome ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!n) return { erro: 'Dê um nome ao depósito (ex.: Depósito dos fundos).' };
  return transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtextextended($1::text, 66))', [casaId]);
    if (!(await c.query('SELECT 1 FROM deposito WHERE casa_id = $1 AND principal', [casaId])).rowCount) {
      const np = String(nomePrincipal ?? '').trim().slice(0, 60) || NOME_DO_PRINCIPAL;
      if (np.toLowerCase() === n.toLowerCase()) return { erro: `"${n}" já é o nome do depósito principal.` };
      await c.query('INSERT INTO deposito (casa_id, nome, principal) VALUES ($1, $2, true)', [casaId, np]);
    }
    if ((await c.query('SELECT 1 FROM deposito WHERE casa_id = $1 AND lower(nome) = lower($2)', [casaId, n])).rowCount) return { erro: `Já existe o depósito "${n}".` };
    const d = (await c.query('INSERT INTO deposito (casa_id, nome) VALUES ($1, $2) RETURNING id', [casaId, n])).rows[0];
    return { ok: true, id: d.id, nome: n };
  });
}

/** Desativa um depósito vazio (com saldo, não: transfira antes). */
export async function desativaDeposito(casaId, depositoId) {
  return transacao(async (c) => {
    const d = (await c.query('SELECT id, nome, principal FROM deposito WHERE id = $1 AND casa_id = $2 FOR UPDATE', [depositoId, casaId])).rows[0];
    if (!d) return { erro: 'Depósito não encontrado.' };
    if (d.principal) return { erro: 'O depósito principal não se desativa.' };
    const tem = Number((await c.query('SELECT COALESCE(sum(quantidade), 0) AS q FROM estoque_deposito WHERE deposito_id = $1 AND quantidade <> 0', [d.id])).rows[0].q);
    if (tem) return { erro: `${d.nome} ainda tem mercadoria. Transfira para outro depósito antes.` };
    if ((await c.query('SELECT 1 FROM caixa_sessao WHERE deposito_id = $1 AND fechado_em IS NULL', [d.id])).rowCount) return { erro: `Há caixa aberto vendendo de ${d.nome}.` };
    await c.query('UPDATE deposito SET ativo = false WHERE id = $1', [d.id]);
    return { ok: true, nome: d.nome };
  });
}

/**
 * O saldo do produto no depósito. `total` = produto.estoque (já travado por
 * quem chama). Dentro de uma transação.
 */
export async function saldoNoDeposito(c, casaId, produtoId, depositoId, total) {
  if (depositoId) return Number((await c.query('SELECT quantidade FROM estoque_deposito WHERE produto_id = $1 AND deposito_id = $2', [produtoId, depositoId])).rows[0]?.quantidade ?? 0);
  const outros = Number((await c.query('SELECT COALESCE(sum(quantidade), 0) AS q FROM estoque_deposito WHERE produto_id = $1 AND casa_id = $2', [produtoId, casaId])).rows[0].q);
  return q3(Number(total) - outros);
}

/** Soma (ou tira) do saldo do depósito. O principal não tem linha: é o que sobra. */
export async function mexeNoDeposito(c, casaId, produtoId, depositoId, delta) {
  if (!depositoId || !Number(delta)) return;
  await c.query(
    `INSERT INTO estoque_deposito (casa_id, produto_id, deposito_id, quantidade) VALUES ($1, $2, $3, $4)
     ON CONFLICT (produto_id, deposito_id) DO UPDATE SET quantidade = estoque_deposito.quantidade + EXCLUDED.quantidade`,
    [casaId, produtoId, depositoId, q3(delta)]);
}

/** A empresa tem mais de um depósito? (sem isso, nada muda: a venda confere só o total) */
export async function temDepositos(c, casaId) {
  return (await exec(c)('SELECT 1 FROM deposito WHERE casa_id = $1 AND NOT principal AND ativo LIMIT 1', [casaId])).rowCount > 0;
}

/**
 * Antes de apagar movimentos (o desfazer do Histórico): volta o que eles
 * fizeram nos depósitos e nos lotes. `movs` = [{ id, produto_id, deposito_id, quantidade }].
 */
export async function desfazNosDepositos(c, casaId, movs) {
  for (const m of movs) if (m.deposito_id) await mexeNoDeposito(c, casaId, m.produto_id, m.deposito_id, -Number(m.quantidade));
  await desfazLotes(c, casaId, movs.map((m) => m.id));
}

/**
 * O estoque de cada produto em cada depósito (a tela). O principal é
 * calculado: total − os outros.
 */
export async function estoquePorDeposito(casaId) {
  const deps = await depositosDaCasa(casaId);
  const [prods, saldos] = await Promise.all([
    consulta(`SELECT id, nome, estoque::float AS estoque, custo::float AS custo, grade_id FROM produto WHERE casa_id = $1 AND ativo AND tipo = 'produto' ORDER BY nome LIMIT 5000`, [casaId]),
    consulta('SELECT produto_id, deposito_id, quantidade::float AS quantidade FROM estoque_deposito WHERE casa_id = $1 AND quantidade <> 0', [casaId]),
  ]);
  const por = new Map();
  for (const s of saldos.rows) (por.get(s.produto_id) ?? por.set(s.produto_id, {}).get(s.produto_id))[s.deposito_id] = s.quantidade;
  const principal = deps.find((d) => d.principal);
  const linhas = prods.rows.map((p) => {
    const outros = por.get(p.id) ?? {};
    const somaOutros = Object.values(outros).reduce((s, x) => s + x, 0);
    const em = { [principal.id ?? 'principal']: q3(p.estoque - somaOutros), ...outros };
    return { ...p, em };
  });
  return { depositos: deps.map((d) => ({ ...d, chave: d.principal ? (d.id ?? 'principal') : d.id })), linhas };
}

/**
 * Transferência entre depósitos da MESMA empresa: imediata (não há trânsito
 * nem nota). O total não muda; o lote vai junto (FEFO na origem).
 */
export async function transfereEntreDepositos(casaId, { produtoId, de, para, quantidade, hoje = null }) {
  const q = q3(String(quantidade ?? '').replace(',', '.'));
  if (!(q > 0) || q > 1e6) return { erro: 'Digite a quantidade.' };
  return transacao(async (c) => {
    const o = await normalizaDeposito(c, casaId, de), d = await normalizaDeposito(c, casaId, para);
    if (o.erro) return o;
    if (d.erro) return d;
    if (o.id === d.id) return { erro: 'Escolha depósitos diferentes.' };
    const p = (await c.query(`SELECT id, nome, tipo, estoque::float AS estoque FROM produto WHERE id = $1 AND casa_id = $2 AND ativo FOR UPDATE`, [produtoId, casaId])).rows[0];
    if (!p || p.tipo !== 'produto') return { erro: 'Produto não encontrado.' };
    const tem = await saldoNoDeposito(c, casaId, p.id, o.id, p.estoque);
    if (tem + 0.0005 < q) return { erro: `${p.nome}: tem ${String(tem).replace('.', ',')} em ${o.nome ?? NOME_DO_PRINCIPAL}, a transferência pede ${String(q).replace('.', ',')}.` };
    const nomeO = o.nome ?? NOME_DO_PRINCIPAL, nomeD = d.nome ?? NOME_DO_PRINCIPAL;
    const sai = (await c.query(`INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, motivo, deposito_id) VALUES ($1, $2, 'ajuste', $3, $4, $5, $6) RETURNING id`,
      [casaId, p.id, -q, p.estoque, `para o depósito ${nomeD}`.slice(0, 80), o.id])).rows[0];
    const entra = (await c.query(`INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, saldo_depois, motivo, deposito_id) VALUES ($1, $2, 'ajuste', $3, $4, $5, $6) RETURNING id`,
      [casaId, p.id, q, p.estoque, `do depósito ${nomeO}`.slice(0, 80), d.id])).rows[0];
    await mexeNoDeposito(c, casaId, p.id, o.id, -q);
    await mexeNoDeposito(c, casaId, p.id, d.id, q);
    if (await controlaLote(c, casaId, p.id)) {
      const r = await consomeLotes(c, { casaId, produtoId: p.id, depositoId: o.id, quantidade: q, movimentoId: sai.id, hoje });
      for (const u of r.usados) await entraNoLote(c, { casaId, produtoId: p.id, depositoId: d.id, lote: u.lote, validade: u.validade, quantidade: u.quantidade, movimentoId: entra.id });
    }
    return { ok: true, produto: p.nome, quantidade: q, de: nomeO, para: nomeD };
  });
}
