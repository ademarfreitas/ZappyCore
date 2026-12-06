/**
 * Audit logging for all privileged/admin actions.
 *
 * Every write to sensitive resources should call `audita()` with the action,
 * target, and outcome. Logs are stored in the `audit_log` table (migration 090).
 *
 * Usage:
 *   import { audita } from './auditoria.js';
 *   await audita({
 *     usuarioId: sessao.pessoa_id,
 *     usuarioNome: sessao.nome,
 *     casaId: dono.casaId,
 *     acao: 'plano_alterado',
 *     alvoTipo: 'casa',
 *     alvoId: dono.casaId,
 *     detalhes: { de: 'crm', para: 'enterprise' },
 *     ip: req.headers['x-forwarded-for'],
 *     userAgent: req.headers['user-agent'],
 *     resultado: 'sucesso',
 *   });
 *
 * Security notes:
 * - Never log passwords, tokens, or PII in `detalhes`
 * - Fire-and-forget: failures are caught and logged to console, never throw
 * - High-volume actions should batch or sample to avoid perf impact
 */

import { consulta } from './banco.js';

/**
 * Records an audit log entry. Non-blocking: errors are caught and logged
 * to stderr but never propagate to the caller.
 *
 * @param {Object} params
 * @param {string|null} params.usuarioId - UUID of the acting user
 * @param {string|null} params.usuarioNome - Display name for reports
 * @param {string|null} params.casaId - UUID of the affected company
 * @param {string} params.acao - Action identifier (e.g., 'plano_alterado')
 * @param {string|null} params.alvoTipo - Resource type (e.g., 'casa', 'pessoa')
 * @param {string|null} params.alvoId - Resource identifier
 * @param {Object|null} params.detalhes - Additional context (JSON-safe only)
 * @param {string|null} params.ip - Source IP address
 * @param {string|null} params.userAgent - Client user agent
 * @param {'sucesso'|'falha'|'negado'} params.resultado - Outcome
 * @param {string|null} [params.erro] - Error message if resultado !== 'sucesso'
 */
export async function audita({
  usuarioId = null,
  usuarioNome = null,
  casaId = null,
  acao,
  alvoTipo = null,
  alvoId = null,
  detalhes = null,
  ip = null,
  userAgent = null,
  resultado,
  erro = null,
} = {}) {
  if (!acao || !resultado) {
    console.error('[auditoria] chamada sem acao ou resultado — ignorada');
    return;
  }
  try {
    await consulta(
      `INSERT INTO audit_log (usuario_id, usuario_nome, casa_id, acao, alvo_tipo, alvo_id, detalhes, ip, user_agent, resultado, erro)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)`,
      [usuarioId, usuarioNome, casaId, acao, alvoTipo, String(alvoId ?? ''), detalhes ? JSON.stringify(detalhes) : null,
        ip, userAgent, resultado, erro]
    );
  } catch (e) {
    // Audit logging must never break the calling flow
    console.error(`[auditoria] falha ao registrar ${acao}:`, e.message);
  }
}

/**
 * Convenience wrapper for denied access attempts.
 */
export async function auditaNegado({ usuarioId, usuarioNome, casaId, acao, alvoTipo, alvoId, ip, userAgent, motivo }) {
  return audita({
    usuarioId, usuarioNome, casaId, acao, alvoTipo, alvoId,
    detalhes: { motivo },
    ip, userAgent,
    resultado: 'negado',
    erro: motivo,
  });
}

/**
 * Extracts the client IP from request headers, respecting X-Forwarded-For.
 * @param {import('node:http').IncomingMessage} req
 * @returns {string|null}
 */
export function ipDoReq(req) {
  const xff = req?.headers?.['x-forwarded-for'];
  if (xff) return String(xff).split(',')[0].trim();
  return req?.socket?.remoteAddress ?? null;
}