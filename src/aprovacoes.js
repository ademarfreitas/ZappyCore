/**
 * Alçadas e aprovações (PROPOSTA-ESTRATEGICA, 3.1). A empresa define:
 *   · pagamento acima de R$ X precisa de aprovação;
 *   · cancelar nota fiscal precisa de aprovação;
 *   · desconto acima de Y% numa venda precisa de aprovação;
 *   · quem aprova: o proprietário (sempre) e, se quiser, o gerente.
 *
 * Quem pede não executa: a ação fica pendente (#5), quem aprova recebe no
 * WhatsApp e responde "aprovar 5" / "recusar 5" (ou decide no site). Aprovada,
 * a ação roda sozinha, com o que foi pedido (dados), e tudo fica na auditoria.
 * O PDV já tem o PIN do gerente para desconto e cancelamento no balcão.
 */
import { consulta, transacao } from './banco.js';
import { audita } from './auditoria.js';

export const PADRAO = { pagamento: null, desconto: null, cancelamento_nota: false, gerenteAprova: true };
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function alcadasDaCasa(casaId) {
  const r = (await consulta('SELECT alcadas FROM casa WHERE id = $1', [casaId])).rows[0];
  return { ...PADRAO, ...(r?.alcadas ?? {}) };
}

export function validaAlcadas(e) {
  const num = (v, max) => {
    const t = String(v ?? '').trim();
    if (!t) return null;
    const n = Number(t.replace(/\./g, '').replace(',', '.'));
    return Number.isFinite(n) && n > 0 && n <= max ? Math.round(n * 100) / 100 : undefined;
  };
  const pagamento = num(e.pagamento, 1e9), desconto = num(e.desconto, 100);
  if (pagamento === undefined || desconto === undefined) return { erro: 'Confira os valores das alçadas.' };
  return { ok: true, dados: { pagamento, desconto, cancelamento_nota: ['1', 'on', 'sim', 'true'].includes(String(e.cancelamento_nota ?? '')), gerenteAprova: ['1', 'on', 'sim', 'true'].includes(String(e.gerente_aprova ?? '')) } };
}

export async function salvaAlcadas(casaId, dados, pessoaId = null) {
  const antes = await alcadasDaCasa(casaId);
  // mescla: outras regras guardadas em alcadas (ex.: a de atraso, credito.js) ficam
  await consulta(`UPDATE casa SET alcadas = COALESCE(alcadas, '{}'::jsonb) || $2::jsonb WHERE id = $1`, [casaId, JSON.stringify(dados)]);
  await audita(casaId, { pessoaId, entidade: 'alcadas', acao: 'alterou', antes, depois: dados });
  return { ok: true };
}

/** Esta pessoa decide sozinha (é aprovadora)? */
export const aprova = (acesso, alc) => !!acesso && (acesso.perfil === 'proprietario' || (alc.gerenteAprova && acesso.perfil === 'gerente'));

/** Precisa de aprovação? (pura) */
export function precisa(alc, acesso, tipo, valor = null) {
  if (aprova(acesso, alc)) return false;
  if (tipo === 'pagamento') return alc.pagamento !== null && Number(valor) > alc.pagamento;
  if (tipo === 'desconto') return alc.desconto !== null && Number(valor) > alc.desconto;
  if (tipo === 'cancelamento_nota') return !!alc.cancelamento_nota;
  return false;
}

/** Cria o pedido. Quem avisa os aprovadores é quem chama (avisos.js / WhatsApp). */
export async function pede(casaId, { tipo, descricao, valor = null, dados = {} }, pessoaId = null) {
  return transacao(async (c) => {
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`aprovacao:${casaId}`]);
    const numero = (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM aprovacao WHERE casa_id = $1', [casaId])).rows[0].n;
    const r = (await c.query(`INSERT INTO aprovacao (casa_id, numero, tipo, descricao, valor, dados, pedida_por) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, numero`,
      [casaId, numero, tipo, String(descricao).slice(0, 300), valor, JSON.stringify(dados), pessoaId])).rows[0];
    return { ok: true, ...r };
  });
}

/** O que cada tipo faz quando aprovado (registrado por quem tem as funções: servidor.js). */
const EXECUTORES = new Map();
export const registraExecutor = (tipo, fn) => EXECUTORES.set(tipo, fn);

/** Aprovar ou recusar. Aprovada: executa e guarda o resultado. */
export async function decide(casaId, { numero = null, id = null }, aprovar, { pessoaId = null, acesso = null, motivo = null } = {}) {
  const alc = await alcadasDaCasa(casaId);
  if (!aprova(acesso, alc)) return { erro: 'Só o proprietário (ou o gerente, se a empresa permitir) aprova.' };
  const a = (await consulta(`UPDATE aprovacao SET situacao = $4, decidida_por = $5, decidida_em = now(), motivo = $6
      WHERE casa_id = $1 AND (id = $2 OR numero = $3) AND situacao = 'pendente' RETURNING *`,
  [casaId, id, numero, aprovar ? 'aprovada' : 'recusada', pessoaId, motivo ? String(motivo).slice(0, 300) : null])).rows[0];
  if (!a) return { erro: 'Pedido não encontrado ou já decidido.' };
  await audita(casaId, { pessoaId, entidade: 'aprovacao', entidadeId: String(a.numero), acao: aprovar ? 'aprovou' : 'recusou', depois: { tipo: a.tipo, valor: a.valor, descricao: a.descricao } });
  if (!aprovar) return { ok: true, recusada: true, aprovacao: a };
  const exec = EXECUTORES.get(a.tipo);
  let resultado = null;
  try {
    resultado = exec ? await exec(casaId, a.dados, { pessoaId: a.pedida_por, aprovadoPor: pessoaId }) : { erro: 'sem executor' };
  } catch (e) {
    resultado = { erro: e.message };
  }
  await consulta(`UPDATE aprovacao SET situacao = $3 WHERE casa_id = $1 AND id = $2`, [casaId, a.id, resultado?.erro ? 'falhou' : 'executada']);
  return { ok: !resultado?.erro, aprovacao: a, resultado, erro: resultado?.erro ? `Aprovado, mas não executou: ${resultado.erro}` : null };
}

export async function aprovacoesDaCasa(casaId, { pendentes = false, limite = 50 } = {}) {
  return (await consulta(
    `SELECT a.*, p.nome AS pedida_por_nome, d.nome AS decidida_por_nome FROM aprovacao a
       LEFT JOIN pessoa p ON p.id = a.pedida_por LEFT JOIN pessoa d ON d.id = a.decidida_por
      WHERE a.casa_id = $1 AND ($2::boolean IS FALSE OR a.situacao = 'pendente')
      ORDER BY (a.situacao = 'pendente') DESC, a.criada_em DESC LIMIT $3`, [casaId, pendentes, limite])).rows;
}

/** O texto que vai aos aprovadores no WhatsApp. */
export function textoDoPedido(a, quem = '') {
  return `✋ *Aprovação #${a.numero}*${quem ? ` — pedida por ${quem}` : ''}\n${a.descricao}${a.valor ? `\nValor: *${reais(a.valor)}*` : ''}\n\nResponda _aprovar ${a.numero}_ ou _recusar ${a.numero}_.`;
}
