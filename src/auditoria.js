/**
 * Trilha de auditoria (PROPOSTA-ESTRATEGICA, 3.2): quem, quando, por qual
 * canal, o que era ANTES e o que ficou DEPOIS — para o que pesa: preço e
 * custo, limite de crédito, permissões, alçadas, aprovações, plano, dados da
 * empresa, cancelamentos e baixas. Só acrescenta; nunca apaga nem altera.
 *
 * Nunca guarda segredo (senha, token, certificado): `limpa` tira os campos.
 */
import { consulta } from './banco.js';

const PROIBIDOS = /senha|token|segredo|certificado|csc|hash|chave_api/i;

export function limpa(obj) {
  if (obj === null || obj === undefined || typeof obj !== 'object') return obj ?? null;
  if (Array.isArray(obj)) return obj.slice(0, 200).map(limpa);
  return Object.fromEntries(Object.entries(obj).filter(([k]) => !PROIBIDOS.test(k)).map(([k, v]) => [k, limpa(v)]));
}

/** Só o que mudou, dos dois lados (pura). */
export function diferenca(antes = {}, depois = {}) {
  const a = {}, d = {};
  for (const k of new Set([...Object.keys(antes ?? {}), ...Object.keys(depois ?? {})])) {
    if (JSON.stringify(antes?.[k] ?? null) !== JSON.stringify(depois?.[k] ?? null)) { a[k] = antes?.[k] ?? null; d[k] = depois?.[k] ?? null; }
  }
  return { antes: a, depois: d, mudou: Object.keys(d).length > 0 };
}

export async function audita(casaId, { pessoaId = null, entidade, entidadeId = null, acao, antes = null, depois = null, canal = 'site' }) {
  const a = limpa(antes), d = limpa(depois);
  const dif = a && d ? diferenca(a, d) : { antes: a, depois: d, mudou: true };
  if (!dif.mudou) return;
  await consulta(`INSERT INTO auditoria (casa_id, pessoa_id, entidade, entidade_id, acao, antes, depois, canal) VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
    [casaId, pessoaId, String(entidade).slice(0, 40), entidadeId ? String(entidadeId).slice(0, 60) : null, String(acao).slice(0, 40),
      dif.antes ? JSON.stringify(dif.antes) : null, dif.depois ? JSON.stringify(dif.depois) : null, canal]).catch((e) => console.error('auditoria:', e.message));
}

export async function trilha(casaId, { entidade = null, de = null, ate = null, limite = 200 } = {}) {
  return (await consulta(
    `SELECT a.*, a.criado_em AS quando, p.nome AS pessoa FROM auditoria a LEFT JOIN pessoa p ON p.id = a.pessoa_id
      WHERE a.casa_id = $1 AND ($2::text IS NULL OR a.entidade = $2) AND ($3::date IS NULL OR a.criado_em >= $3::date) AND ($4::date IS NULL OR a.criado_em < $4::date + 1)
      ORDER BY a.criado_em DESC LIMIT $5`, [casaId, entidade, de, ate, limite])).rows;
}
