/**
 * A segunda etapa (TOTP) do usuário do escritório: OBRIGATÓRIA. Sem ela
 * ativa, a conta só enxerga a tela de ativação.
 *
 * Igual em espírito ao src/mfa.js da empresa (segredo CIFRADO, QR para o app,
 * o mesmo código não vale duas vezes), mas amarrado a escritorio_usuario:
 *   · ativar: segredo novo (inativo) → QR → o primeiro código certo liga e
 *     mostra UMA vez 10 códigos de recuperação (só o hash fica no banco);
 *   · entrar: código do app ou um código de recuperação (uso único);
 *   · 5 erros trancam a segunda etapa por 15 minutos.
 */
import { createHash, randomInt } from 'node:crypto';
import { consulta, transacao } from '../banco.js';
import { cifra, decifra } from '../cifra.js';
import { novoSegredo, confere, urlDoApp } from '../totp.js';
import { qrSvg } from '../pix.js';

export const MAX_ERROS_MFA = 5;
export const MINUTOS_TRAVADO_MFA = 15;
export const QUANTOS_CODIGOS = 10;
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');

/** "abcde-fghjk" → "ABCDEFGHJK": o que se digita, sem traço nem espaço. */
export const normalizaCodigo = (c) => String(c ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
/** O hash de um código de recuperação, amarrado ao usuário. */
export const hashDoCodigo = (usuarioId, codigo) => hash(`esc-rec:${usuarioId}:${normalizaCodigo(codigo)}`);
/** 10 códigos "XXXXX-XXXXX" (50 bits cada). */
export const sorteiaCodigos = (n = QUANTOS_CODIGOS) =>
  Array.from({ length: n }, () => {
    const s = Array.from({ length: 10 }, () => LETRAS[randomInt(LETRAS.length)]).join('');
    return `${s.slice(0, 5)}-${s.slice(5)}`;
  });

export async function estadoMfa(usuarioId) {
  const r = (await consulta(
    `SELECT mfa_ativo_em, mfa_segredo IS NOT NULL AS tem, mfa_travada_ate > now() AS travada,
            (SELECT count(*)::int FROM escritorio_recuperacao WHERE usuario_id = $1 AND usado_em IS NULL) AS codigos
       FROM escritorio_usuario WHERE id = $1`, [usuarioId])).rows[0];
  return { ativo: !!r?.mfa_ativo_em, desde: r?.mfa_ativo_em ?? null, pendente: !!r?.tem && !r?.mfa_ativo_em, travada: !!r?.travada, codigosRestantes: r?.codigos ?? 0 };
}

async function segredoDe(usuarioId) {
  const r = (await consulta('SELECT mfa_segredo, mfa_chave, mfa_ultimo_passo FROM escritorio_usuario WHERE id = $1', [usuarioId])).rows[0];
  if (!r?.mfa_segredo) return null;
  return { segredo: decifra(r.mfa_segredo, r.mfa_chave), ultimo: r.mfa_ultimo_passo === null ? null : Number(r.mfa_ultimo_passo) };
}

/**
 * Começa a ativação: o segredo (inativo) e o QR. Se já existe um segredo
 * ainda não confirmado, mostra o mesmo (atualizar a página não troca o QR).
 */
export async function preparaMfa(usuarioId, conta) {
  const est = await estadoMfa(usuarioId);
  if (est.ativo) return { erro: 'A verificação em duas etapas já está ligada.' };
  let segredo = est.pendente ? (await segredoDe(usuarioId))?.segredo : null;
  if (!segredo) {
    segredo = novoSegredo();
    const c = cifra(segredo, 64);
    if (!c) return { erro: 'O servidor está sem a chave de cifra.' };
    await consulta('UPDATE escritorio_usuario SET mfa_segredo = $2, mfa_chave = $3, mfa_ativo_em = NULL, mfa_ultimo_passo = NULL WHERE id = $1 AND mfa_ativo_em IS NULL',
      [usuarioId, c.dado, c.versao]);
  }
  return { ok: true, segredo, qr: qrSvg(urlDoApp(segredo, { conta: conta || 'conta', emissor: 'Zappy Core Escritório' }), { tamanho: 200 }) };
}

/** Grava 10 códigos novos (os antigos caem). Devolve os códigos em claro, uma vez. */
async function gravaCodigos(c, usuarioId) {
  const codigos = sorteiaCodigos();
  await c.query('DELETE FROM escritorio_recuperacao WHERE usuario_id = $1', [usuarioId]);
  for (const x of codigos) await c.query('INSERT INTO escritorio_recuperacao (usuario_id, codigo_hash) VALUES ($1, $2)', [usuarioId, hashDoCodigo(usuarioId, x)]);
  return codigos;
}

/** Conta o erro da segunda etapa; no quinto, tranca. Devolve { travada }. */
async function contaErro(usuarioId) {
  const r = (await consulta(
    `UPDATE escritorio_usuario SET mfa_erros = CASE WHEN mfa_erros + 1 >= $2 THEN 0 ELSE mfa_erros + 1 END,
            mfa_travada_ate = CASE WHEN mfa_erros + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE mfa_travada_ate END
      WHERE id = $1 RETURNING mfa_travada_ate > now() AS travou, mfa_erros`, [usuarioId, MAX_ERROS_MFA, MINUTOS_TRAVADO_MFA])).rows[0];
  return { travada: !!r?.travou, restam: Math.max(0, MAX_ERROS_MFA - (r?.mfa_erros ?? 0)) };
}

/** Marca o passo do TOTP como usado; false se alguém (a mesma janela) já o usou. */
async function usaPasso(usuarioId, passo) {
  const r = await consulta(
    `UPDATE escritorio_usuario SET mfa_ultimo_passo = $2, mfa_erros = 0
      WHERE id = $1 AND (mfa_ultimo_passo IS NULL OR mfa_ultimo_passo < $2)`, [usuarioId, passo]);
  return r.rowCount > 0;
}

/**
 * Liga a verificação com o primeiro código certo e entrega os códigos de
 * recuperação (uma vez). { ok, codigos } ou { erro }.
 */
export async function confirmaMfa(usuarioId, codigo) {
  const est = await estadoMfa(usuarioId);
  if (est.ativo) return { erro: 'A verificação em duas etapas já está ligada.' };
  if (est.travada) return { erro: 'Muitos códigos errados. Espere alguns minutos.', travada: true };
  const s = await segredoDe(usuarioId);
  if (!s?.segredo) return { erro: 'Comece a ativação de novo.' };
  const passo = confere(s.segredo, codigo, { ultimoPasso: s.ultimo });
  if (passo === null) {
    const e = await contaErro(usuarioId);
    return { erro: e.travada ? 'Muitos códigos errados. Espere alguns minutos.' : 'Código errado. Confira o horário do celular e digite o código que aparece agora no app.', travada: e.travada };
  }
  const codigos = await transacao(async (c) => {
    const l = await c.query(
      `UPDATE escritorio_usuario SET mfa_ativo_em = now(), mfa_ultimo_passo = $2, mfa_erros = 0, mfa_travada_ate = NULL
        WHERE id = $1 AND mfa_ativo_em IS NULL AND mfa_segredo IS NOT NULL`, [usuarioId, passo]);
    if (!l.rowCount) return null;
    return gravaCodigos(c, usuarioId);
  });
  return codigos ? { ok: true, codigos } : { erro: 'A verificação em duas etapas já está ligada.' };
}

/**
 * O segundo fator para entrar: o código do app (6 dígitos) ou um código de
 * recuperação. { ok, via: 'app' | 'recuperacao' } ou { motivo: 'errado' | 'travada', restam }.
 */
export async function verificaMfa(usuarioId, digitado) {
  const est = await estadoMfa(usuarioId);
  if (!est.ativo) return { motivo: 'sem_mfa' };
  if (est.travada) return { motivo: 'travada' };
  const limpo = normalizaCodigo(digitado);
  if (/^[0-9]{6}$/.test(limpo)) {
    const s = await segredoDe(usuarioId);
    const passo = s?.segredo ? confere(s.segredo, limpo, { ultimoPasso: s.ultimo }) : null;
    if (passo !== null && await usaPasso(usuarioId, passo)) return { ok: true, via: 'app' };
  } else if (limpo.length === 10) {
    const r = await consulta(
      'UPDATE escritorio_recuperacao SET usado_em = now() WHERE usuario_id = $1 AND codigo_hash = $2 AND usado_em IS NULL',
      [usuarioId, hashDoCodigo(usuarioId, limpo)]);
    if (r.rowCount) {
      await consulta('UPDATE escritorio_usuario SET mfa_erros = 0 WHERE id = $1', [usuarioId]);
      return { ok: true, via: 'recuperacao' };
    }
  }
  const e = await contaErro(usuarioId);
  return { motivo: e.travada ? 'travada' : 'errado', restam: e.restam };
}

/** Códigos de recuperação novos (os antigos caem); pede um código do app. */
export async function novosCodigos(usuarioId, digitado) {
  const v = await verificaMfa(usuarioId, digitado);
  if (!v.ok) return { erro: v.motivo === 'travada' ? 'Muitos códigos errados. Espere alguns minutos.' : 'Código errado.' };
  const codigos = await transacao((c) => gravaCodigos(c, usuarioId));
  return { ok: true, codigos };
}
