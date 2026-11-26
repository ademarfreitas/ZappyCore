/**
 * A sessão do usuário do escritório (ambiente do contador, /escritorio).
 *
 *   · token aleatório de 32 bytes; só o hash fica no banco (escritorio_sessao);
 *   · 12 horas, cookie `escritorio` só do /escritorio: HttpOnly, Secure,
 *     SameSite=Strict (o token nunca vai em URL);
 *   · a sessão nasce SÓ com a senha (mfa_ok_em NULL) e só serve para a
 *     verificação e para a tela de segurança; a segunda etapa (TOTP) abre a
 *     sessão para o resto, com um token NOVO (sem fixação);
 *   · usuário desativado ou escritório suspenso perdem a sessão na requisição
 *     seguinte (o JOIN olha o banco toda vez).
 */
import { createHash, randomBytes } from 'node:crypto';
import { consulta } from '../banco.js';

export const HORAS_DA_SESSAO = 12;
export const COOKIE_ESCRITORIO = 'escritorio';
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
const FORMATO = /^[A-Za-z0-9_-]{30,64}$/;

export const cookieDoEscritorio = (token) =>
  `${COOKIE_ESCRITORIO}=${encodeURIComponent(token)}; Path=/escritorio; Max-Age=${HORAS_DA_SESSAO * 3600}; HttpOnly; Secure; SameSite=Strict`;
export const cookieDoEscritorioVazio = () => `${COOKIE_ESCRITORIO}=; Path=/escritorio; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

/** O token do formulário (amarrado à sessão): todo POST logado leva. */
export const tokenDoFormulario = (token) => hash(`esc-form:${token ?? ''}`).slice(0, 32);

/** POST só da origem do próprio site: sem Origin, ou de outro site, não passa. */
export function origemDoSite(req) {
  const origem = req.headers.origin;
  if (!origem || origem === 'null') return false;
  try { return new URL(origem).host === req.headers.host; } catch { return false; }
}

/**
 * O IP do cliente: a ÚLTIMA entrada do X-Forwarded-For (a que o proxy do
 * Google acrescenta); as anteriores o cliente escreve como quiser.
 */
export function ipDoCliente(req) {
  const partes = String(req.headers['x-forwarded-for'] ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  return partes.length ? partes[partes.length - 1] : (req.socket?.remoteAddress ?? '');
}
export const resumoDoIp = (ip) => (ip ? hash(`esc-ip:${ip}`).slice(0, 16) : null);

/** Cria a sessão. Devolve o token (só aparece aqui). */
export async function abreSessao(usuarioId, aparelho, { mfaOk = false } = {}) {
  const token = randomBytes(32).toString('base64url');
  await consulta(
    `INSERT INTO escritorio_sessao (token_hash, usuario_id, aparelho, expira_em, mfa_ok_em)
     VALUES ($1, $2, $3, now() + make_interval(hours => $4), CASE WHEN $5::boolean THEN now() END)`,
    [hash(token), usuarioId, aparelho ? String(aparelho).slice(0, 300) : null, HORAS_DA_SESSAO, mfaOk]);
  return token;
}

/**
 * Quem é, se a sessão vale: usuário ativo, escritório ativo, sessão aberta e
 * não vencida. { usuario, mfaOk, token } ou null.
 */
export async function leSessao(token) {
  if (!FORMATO.test(String(token ?? ''))) return null;
  const r = (await consulta(
    `SELECT u.id, u.nome, u.email, u.perfil, u.escritorio_id, u.mfa_ativo_em, e.nome AS escritorio_nome, e.verificado_em, e.codigo,
            s.mfa_ok_em, s.criado_em AS sessao_em
       FROM escritorio_sessao s
       JOIN escritorio_usuario u ON u.id = s.usuario_id AND u.ativo
       JOIN escritorio e ON e.id = u.escritorio_id AND e.situacao = 'ativo'
      WHERE s.token_hash = $1 AND s.encerrada_em IS NULL AND s.expira_em > now()`, [hash(token)])).rows[0];
  if (!r) return null;
  return {
    token,
    mfaOk: !!r.mfa_ok_em && !!r.mfa_ativo_em,
    usuario: {
      id: r.id, nome: r.nome, email: r.email, perfil: r.perfil, escritorioId: r.escritorio_id,
      escritorioNome: r.escritorio_nome, verificado: !!r.verificado_em, codigo: r.codigo, mfaAtivo: !!r.mfa_ativo_em,
    },
  };
}

/** A segunda etapa passou: encerra o token só-da-senha e abre outro, já com a segunda etapa. */
export async function elevaSessao(token, usuarioId, aparelho) {
  await consulta('UPDATE escritorio_sessao SET encerrada_em = now() WHERE token_hash = $1 AND encerrada_em IS NULL', [hash(String(token ?? ''))]);
  await consulta('UPDATE escritorio_usuario SET ultimo_acesso_em = now() WHERE id = $1', [usuarioId]);
  return abreSessao(usuarioId, aparelho, { mfaOk: true });
}

export async function encerraSessao(token) {
  if (!token) return;
  await consulta('UPDATE escritorio_sessao SET encerrada_em = now() WHERE token_hash = $1 AND encerrada_em IS NULL', [hash(String(token))]);
}

/** Encerra todas as sessões do usuário (menos a de `exceto`, se vier). */
export async function encerraTodas(usuarioId, exceto = null) {
  await consulta(
    `UPDATE escritorio_sessao SET encerrada_em = now() WHERE usuario_id = $1 AND encerrada_em IS NULL AND ($2::text IS NULL OR token_hash <> $2)`,
    [usuarioId, exceto ? hash(exceto) : null]);
}

/** As sessões abertas do usuário, para a tela "Meus acessos". */
export async function sessoesAbertas(usuarioId, tokenAtual = null) {
  const atual = tokenAtual ? hash(tokenAtual) : null;
  return (await consulta(
    `SELECT aparelho, criado_em, expira_em, mfa_ok_em IS NOT NULL AS com_mfa, token_hash = $2 AS atual
       FROM escritorio_sessao WHERE usuario_id = $1 AND encerrada_em IS NULL AND expira_em > now() ORDER BY criado_em DESC LIMIT 20`,
    [usuarioId, atual])).rows;
}

// ------------------------------------------------------------------ limites (por processo)

const janelas = new Map();
/** true se passou do limite: `max` pedidos em `minutos`, por chave. */
export function acimaDoLimite(chave, max, minutos) {
  const agora = Date.now();
  const antes = (janelas.get(chave) ?? []).filter((t) => agora - t < minutos * 60000);
  antes.push(agora);
  janelas.set(chave, antes);
  if (janelas.size > 5000) janelas.clear();
  return antes.length > max;
}
