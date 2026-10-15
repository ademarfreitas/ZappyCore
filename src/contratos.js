/**
 * Contratos (PROPOSTA-ESTRATEGICA, 3.4), sobre as contas fixas (recorrente):
 * mensalidade de cliente (a receber) ou de fornecedor (a pagar), com vigência,
 * reajuste anual por IPCA, IGP-M ou % fixo e o histórico de cada reajuste.
 * A geração das contas do mês continua sendo a das contas fixas (fixas.js);
 * aqui fica o que é de contrato: o reajuste e os avisos (tarefas.js).
 *
 * Índices: acumulado de 12 meses do Banco Central (SGS: IPCA 433, IGP-M 189).
 * Sem rede ou sem dado, NÃO reajusta sozinho — abre a tarefa para conferir.
 */
import { consulta, transacao } from './banco.js';
import { audita } from './auditoria.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const SERIE = { ipca: 433, igpm: 189 };
/**
 * O próximo aniversário do contrato depois de `apos` (pura): o dia do INÍCIO,
 * um ano depois, ajustado ao fim do mês só quando o mês não tem o dia (31/01 →
 * 31/01; 29/02 → 28/02 e volta a 29 no bissexto). Antes, prendia em 28 para sempre.
 */
export function proximoAniversario(inicio, apos) {
  const [, m, d] = String(inicio).split('-').map(Number);
  const ano = Number(String(apos).slice(0, 4)) + 1;
  const ultimo = new Date(Date.UTC(ano, m, 0)).getUTCDate();
  return `${ano}-${String(m).padStart(2, '0')}-${String(Math.min(d, ultimo)).padStart(2, '0')}`;
}

/** Acumulado de 12 meses de um índice (%), a partir das variações mensais. Pura. */
export function acumulado(variacoes) {
  if (!variacoes?.length) return null;
  const f = variacoes.slice(-12).reduce((p, v) => p * (1 + Number(v) / 100), 1);
  return Math.round((f - 1) * 100000) / 1000;
}

/** Busca o índice no Banco Central (com tempo curto). Devolve % de 12 meses ou null. */
export async function indice12m(indice, { buscar = fetch } = {}) {
  const s = SERIE[indice];
  if (!s) return null;
  try {
    const r = await buscar(`https://api.bcb.gov.br/dados/serie/bcdata.sgs.${s}/dados/ultimos/12?formato=json`, { signal: AbortSignal.timeout(8000) });
    if (!r.ok) return null;
    const j = await r.json();
    return acumulado(j.map((x) => String(x.valor).replace(',', '.')));
  } catch {
    return null;
  }
}

export function validaContrato(e) {
  const erros = {};
  const rotulo = String(e.rotulo ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
  if (rotulo.length < 2) erros.rotulo = 'Dê um nome ao contrato.';
  const tipo = e.tipo === 'saida' ? 'saida' : 'entrada';
  const valor = cent(String(e.valor ?? '').replace(/\./g, '').replace(',', '.'));
  if (!(valor > 0)) erros.valor = 'Valor da mensalidade.';
  const dia = Number(e.dia);
  if (!(dia >= 1 && dia <= 31)) erros.dia = 'Dia de 1 a 31.';
  const inicio = /^\d{4}-\d{2}-\d{2}$/.test(e.inicio ?? '') ? e.inicio : null;
  if (!inicio) erros.inicio = 'Data de início.';
  const fim = /^\d{4}-\d{2}-\d{2}$/.test(e.fim ?? '') ? e.fim : null;
  if (fim && inicio && fim < inicio) erros.fim = 'O fim vem depois do início.';
  const indice = ['ipca', 'igpm', 'fixo'].includes(e.indice) ? e.indice : null;
  const pct = indice === 'fixo' ? Number(String(e.pct ?? '').replace(',', '.')) : null;
  if (indice === 'fixo' && !(pct > 0 && pct <= 100)) erros.pct = 'Percentual do reajuste.';
  const periodicidade = e.periodicidade === 'anual' ? 'anual' : 'mensal';
  if (Object.keys(erros).length) return { erros };
  return { dados: { rotulo, tipo, valor, dia, inicio, fim, indice, pct, periodicidade,
    clienteId: /^[0-9a-f-]{36}$/i.test(e.cliente ?? '') ? e.cliente : null, fornecedorId: /^[0-9a-f-]{36}$/i.test(e.fornecedor ?? '') ? e.fornecedor : null,
    categoria: tipo === 'entrada' ? 'venda' : (e.categoria || 'estrutura'), observacao: String(e.observacao ?? '').trim().slice(0, 500) || null } };
}

export async function criaContrato(casaId, d, pessoaId = null) {
  // cliente, fornecedor e categoria têm de ser DESTA empresa (o id vem do formulário)
  if (d.clienteId && !(await consulta('SELECT 1 FROM cliente WHERE id = $1 AND casa_id = $2', [d.clienteId, casaId])).rowCount) return { erro: 'Cliente não encontrado.' };
  if (d.fornecedorId && !(await consulta('SELECT 1 FROM fornecedor WHERE id = $1 AND casa_id = $2', [d.fornecedorId, casaId])).rowCount) return { erro: 'Fornecedor não encontrado.' };
  if (!(await consulta(`SELECT 1 FROM categoria WHERE id = $1 AND escopo = 'negocio'`, [d.categoria])).rowCount) return { erro: 'Categoria inválida.' };
  const carteira = (await consulta(`SELECT id FROM carteira WHERE casa_id = $1 AND bolso = 'negocio' LIMIT 1`, [casaId]).catch(() => ({ rows: [] }))).rows[0]?.id ?? null;
  const r = (await consulta(
    `INSERT INTO recorrente (casa_id, rotulo, tipo, valor, periodicidade, dia, bolso, categoria, carteira_id, inicio, fim, cliente_id, fornecedor_id,
                             contrato, indice_reajuste, reajuste_pct, proximo_reajuste, observacao)
     VALUES ($1,$2,$3,$4,$5,$6,'negocio',$7,$8,$9,$10,$11,$12,true,$13,$14,$15,$16) RETURNING id`,
    [casaId, d.rotulo, d.tipo, d.valor, d.periodicidade, d.dia, d.categoria, carteira, d.inicio, d.fim, d.clienteId, d.fornecedorId,
      d.indice, d.pct, d.indice ? proximoAniversario(d.inicio, d.inicio) : null, d.observacao])).rows[0];
  await audita(casaId, { pessoaId, entidade: 'contrato', entidadeId: r.id, acao: 'criou', depois: d });
  return { ok: true, id: r.id };
}

export async function contratosDaCasa(casaId) {
  return (await consulta(
    `SELECT r.id, r.rotulo, r.tipo, r.valor::float AS valor, r.periodicidade, r.dia, r.inicio::text AS inicio, r.fim::text AS fim,
            r.indice_reajuste AS indice, r.reajuste_pct::float AS pct, r.proximo_reajuste::text AS proximo_reajuste, r.observacao,
            cl.nome AS cliente, fo.nome AS fornecedor,
            (SELECT json_agg(json_build_object('data', x.data, 'indice', x.indice, 'pct', x.pct, 'antes', x.valor_antes, 'depois', x.valor_depois) ORDER BY x.data DESC)
               FROM reajuste_contrato x WHERE x.recorrente_id = r.id) AS reajustes
       FROM recorrente r LEFT JOIN cliente cl ON cl.id = r.cliente_id AND cl.casa_id = r.casa_id LEFT JOIN fornecedor fo ON fo.id = r.fornecedor_id AND fo.casa_id = r.casa_id
      WHERE r.casa_id = $1 AND r.contrato ORDER BY (r.fim IS NULL OR r.fim >= current_date) DESC, r.rotulo`, [casaId])).rows;
}

/** Receita recorrente do mês (MRR dos contratos a receber vigentes). */
export async function receitaRecorrente(casaId, hoje) {
  const r = (await consulta(
    `SELECT COALESCE(SUM(CASE WHEN periodicidade = 'anual' THEN valor / 12 ELSE valor END), 0)::float AS mrr, COUNT(*)::int AS n
       FROM recorrente WHERE casa_id = $1 AND contrato AND tipo = 'entrada' AND inicio <= $2::date AND (fim IS NULL OR fim >= $2::date)`, [casaId, hoje])).rows[0];
  return { mrr: cent(r.mrr), contratos: r.n };
}

/**
 * Aplica os reajustes vencidos até hoje. `pctDe(indice)` dá o % (padrão:
 * Banco Central). Índice sem dado: não reajusta (fica para a tarefa).
 */
export async function aplicaReajustes(casaId, hoje, { pctDe = indice12m } = {}) {
  const vencidos = (await consulta(
    `SELECT id, rotulo, valor::float AS valor, indice_reajuste AS indice, reajuste_pct::float AS pct, proximo_reajuste::text AS data, inicio::text AS inicio
       FROM recorrente WHERE casa_id = $1 AND contrato AND indice_reajuste IS NOT NULL AND proximo_reajuste <= $2::date
        AND (fim IS NULL OR fim >= $2::date)`, [casaId, hoje])).rows;
  const feitos = [], pendentes = [];
  for (const c of vencidos) {
    const pct = c.indice === 'fixo' ? c.pct : await pctDe(c.indice);
    if (pct === null || pct === undefined || !Number.isFinite(pct)) { pendentes.push(c); continue; }
    const novo = cent(c.valor * (1 + Math.max(pct, 0) / 100));
    // só reajusta se ninguém reajustou antes (outra instância rodando o mesmo job): confere a data lida
    const fez = await transacao(async (t) => {
      const u = await t.query(`UPDATE recorrente SET valor = $3, proximo_reajuste = $4 WHERE id = $1 AND casa_id = $2 AND proximo_reajuste = $5::date`, [c.id, casaId, novo, proximoAniversario(c.inicio ?? c.data, c.data), c.data]);
      if (!u.rowCount) return false;
      // as parcelas já geradas (≈ 3 meses à frente) a partir da data do reajuste também sobem
      await t.query(`UPDATE movimento SET valor = $3 WHERE casa_id = $1 AND recorrente_id = $2 AND situacao = 'pendente'
                      AND valor_baixado = 0 AND cancelado_em IS NULL AND data_caixa >= $4::date`, [casaId, c.id, novo, c.data]);
      await t.query(`INSERT INTO reajuste_contrato (casa_id, recorrente_id, data, indice, pct, valor_antes, valor_depois) VALUES ($1,$2,$3,$4,$5,$6,$7)`,
        [casaId, c.id, c.data, c.indice, pct, c.valor, novo]);
      return true;
    });
    if (!fez) continue;
    await audita(casaId, { entidade: 'contrato', entidadeId: c.id, acao: 'reajustou', antes: { valor: c.valor }, depois: { valor: novo, indice: c.indice, pct }, canal: 'sistema' });
    feitos.push({ ...c, pct, novo });
  }
  return { feitos, pendentes };
}

export async function encerraContrato(casaId, id, fim, pessoaId = null) {
  const r = await consulta(`UPDATE recorrente SET fim = $3 WHERE id = $1 AND casa_id = $2 AND contrato RETURNING rotulo`, [id, casaId, fim]);
  if (r.rowCount) await audita(casaId, { pessoaId, entidade: 'contrato', entidadeId: id, acao: 'encerrou', depois: { fim } });
  return r.rowCount ? { ok: true } : { erro: 'Contrato não encontrado.' };
}
