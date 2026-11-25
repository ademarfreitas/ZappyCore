/**
 * O login do parceiro (o contador e os outros parceiros do programa): e-mail e
 * senha. O código no WhatsApp que vinha depois (29/10/2026) foi desligado em
 * 25/11/2026 — o Zappy não vai depender do WhatsApp por enquanto; o envio
 * (novoDesafio, resolveDesafioDoParceiro) fica para quando voltar.
 *
 *   · a primeira senha se cria a partir do link secreto do painel (que o
 *     console gera); a partir daí o link secreto para de abrir o painel;
 *   · senha só como hash scrypt; e-mail que não existe gasta o mesmo scrypt e
 *     recebe a mesma resposta; 5 erros travam por 15 minutos;
 *   · o código: 6 dígitos, 5 minutos, 5 tentativas, até 3 envios
 *     (codigo-telefone.js); só o hash fica no banco;
 *   · a sessão: 12 horas, cookie só do /parceiro, SameSite=Strict.
 */
import { createHash, randomBytes } from 'node:crypto';
import { consulta, transacao } from './banco.js';
import { hashDeSenha, confereSenha, validaSenha, normalizaEmail } from './admin-acesso.js';
import { emailValido, MAX_ERROS, MINUTOS_TRAVADO } from './senha.js';
import { novoCodigo, hashDoCodigo, codigoConfere, finalDoTelefone, podeReenviar, mandaCodigo, MINUTOS_DO_CODIGO } from './codigo-telefone.js';

const HORAS_DA_SESSAO = 12;
const MAX_TENTATIVAS = 5;
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');

export const COOKIE_PARCEIRO = 'parceiro';
export const cookieDoParceiro = (token) =>
  `${COOKIE_PARCEIRO}=${encodeURIComponent(token)}; Path=/parceiro; Max-Age=${HORAS_DA_SESSAO * 3600}; HttpOnly; Secure; SameSite=Strict`;
export const cookieDoParceiroVazio = () => `${COOKIE_PARCEIRO}=; Path=/parceiro; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;

// ------------------------------------------------------------------ o desafio

async function novoDesafio(parceiro, finalidade, extra = {}, { envia = null } = {}) {
  if (!parceiro.telefone) return { erro: 'sem_telefone' };
  const token = randomBytes(24).toString('base64url');
  await consulta(
    `INSERT INTO parceiro_desafio (token_hash, parceiro_id, finalidade, email_novo, senha_nova, expira_em)
     VALUES ($1, $2, $3, $4, $5, now() + make_interval(mins => $6))`,
    [hash(token), parceiro.id, finalidade, extra.email ?? null, extra.senhaHash ?? null, MINUTOS_DO_CODIGO]);
  const r = await mandaCodigoDoParceiro(token, { envia });
  return { desafio: token, final: finalDoTelefone(parceiro.telefone), erroDoEnvio: r.erro ?? null };
}

/** Manda (ou manda de novo) o código do desafio no WhatsApp do parceiro. */
export async function mandaCodigoDoParceiro(token, { envia = null, agora = Date.now() } = {}) {
  const d = (await consulta(
    `SELECT d.envios, d.enviado_em, d.canal, p.telefone FROM parceiro_desafio d JOIN parceiro p ON p.id = d.parceiro_id AND p.ativo
      WHERE d.token_hash = $1 AND d.expira_em > now() AND d.usado_em IS NULL AND d.tentativas < $2`, [hash(token), MAX_TENTATIVAS])).rows[0];
  if (!d) return { erro: 'expirado' };
  const pode = podeReenviar(d, agora);
  if (pode.erro) return pode;
  const codigo = novoCodigo();
  const r = await consulta(
    `UPDATE parceiro_desafio SET codigo_hash = $2, enviado_em = now(), envios = envios + 1,
            expira_em = GREATEST(expira_em, now() + make_interval(mins => $3))
      WHERE token_hash = $1 AND envios = $4 AND usado_em IS NULL`, [hash(token), hashDoCodigo(token, codigo), MINUTOS_DO_CODIGO, d.envios]);
  if (!r.rowCount) return { erro: 'espere' };
  const saiu = await mandaCodigo(d.canal, d.telefone, codigo, { envia }).catch(() => false);
  return saiu ? { ok: true, final: finalDoTelefone(d.telefone) } : { erro: 'falhou' };
}

/** O final do telefone do desafio (para a tela), ou null se já não vale. */
export async function infoDoDesafioDoParceiro(token) {
  const d = (await consulta(
    `SELECT p.telefone, d.finalidade FROM parceiro_desafio d JOIN parceiro p ON p.id = d.parceiro_id
      WHERE d.token_hash = $1 AND d.expira_em > now() AND d.usado_em IS NULL`, [hash(String(token ?? ''))])).rows[0];
  return d ? { final: finalDoTelefone(d.telefone), finalidade: d.finalidade } : null;
}

async function abreSessaoDoParceiro(parceiroId, aparelho) {
  const token = randomBytes(32).toString('base64url');
  await consulta(`INSERT INTO parceiro_sessao (token_hash, parceiro_id, aparelho, expira_em) VALUES ($1, $2, $3, now() + make_interval(hours => $4))`,
    [hash(token), parceiroId, aparelho ? String(aparelho).slice(0, 300) : null, HORAS_DA_SESSAO]);
  return token;
}

/**
 * O código certo: abre a sessão. Na criação da senha, grava a senha (e o
 * e-mail) e desliga o link secreto do painel. { ok, sessao } ou { motivo }.
 */
export async function resolveDesafioDoParceiro(token, codigo, aparelho) {
  const d = (await consulta(
    `UPDATE parceiro_desafio SET tentativas = tentativas + 1 WHERE token_hash = $1 AND expira_em > now() AND usado_em IS NULL
     RETURNING parceiro_id, finalidade, email_novo, senha_nova, codigo_hash, tentativas`, [hash(String(token ?? ''))])).rows[0];
  if (!d || d.tentativas > MAX_TENTATIVAS) return { motivo: 'expirado' };
  if (!codigoConfere(token, codigo, d.codigo_hash)) return { motivo: 'errado', restam: MAX_TENTATIVAS - d.tentativas };
  const ok = await transacao(async (c) => {
    const usou = await c.query('UPDATE parceiro_desafio SET usado_em = now() WHERE token_hash = $1 AND usado_em IS NULL', [hash(token)]);
    if (!usou.rowCount) return false;
    const p = (await c.query('SELECT id FROM parceiro WHERE id = $1 AND ativo FOR UPDATE', [d.parceiro_id])).rows[0];
    if (!p) return false;
    if (d.finalidade === 'senha') {
      await c.query(
        `UPDATE parceiro SET email = $2, senha_hash = $3, senha_em = now(), senha_erros = 0, senha_travada_ate = NULL, painel_hash = NULL WHERE id = $1`,
        [d.parceiro_id, d.email_novo, d.senha_nova]);
      // senha nova: as outras sessões caem
      await c.query('UPDATE parceiro_sessao SET encerrada_em = now() WHERE parceiro_id = $1 AND encerrada_em IS NULL', [d.parceiro_id]);
    }
    return true;
  }).catch((e) => {
    if (e.code === '23505') return 'email';
    throw e;
  });
  if (ok === 'email') return { motivo: 'email' };
  if (!ok) return { motivo: 'expirado' };
  return { ok: true, sessao: await abreSessaoDoParceiro(d.parceiro_id, aparelho), senhaCriada: d.finalidade === 'senha' };
}

// ------------------------------------------------------------------ senha

/**
 * Grava a senha (e o e-mail), desliga o link secreto do painel e derruba as
 * outras sessões. { ok } ou { motivo: 'email' | 'expirado' }.
 */
async function gravaSenha(parceiroId, email, senhaHash) {
  const ok = await transacao(async (c) => {
    const p = (await c.query('SELECT id FROM parceiro WHERE id = $1 AND ativo FOR UPDATE', [parceiroId])).rows[0];
    if (!p) return false;
    await c.query(
      `UPDATE parceiro SET email = $2, senha_hash = $3, senha_em = now(), senha_erros = 0, senha_travada_ate = NULL, painel_hash = NULL WHERE id = $1`,
      [parceiroId, email, senhaHash]);
    await c.query('UPDATE parceiro_sessao SET encerrada_em = now() WHERE parceiro_id = $1 AND encerrada_em IS NULL', [parceiroId]);
    return true;
  }).catch((e) => {
    if (e.code === '23505') return 'email';
    throw e;
  });
  if (ok === 'email') return { motivo: 'email' };
  return ok ? { ok: true } : { motivo: 'expirado' };
}

/**
 * Cria (ou troca) a senha. Quem chega pelo link secreto do painel (que só o
 * console gera) não precisa da senha atual; quem está com sessão precisa.
 * Devolve { ok, sessao, senhaCriada } (já entra), { erros } ou { motivo }.
 */
export async function pedeSenhaNova(parceiro, { email, atual = null, senha, confirma }, { pelaSessao = false, aparelho = null } = {}) {
  const erros = {};
  const e = normalizaEmail(email);
  if (!emailValido(e)) erros.email = 'Escreva um e-mail válido (ele vira o seu login).';
  else if ((await consulta('SELECT 1 FROM parceiro WHERE lower(email) = $1 AND id <> $2', [e, parceiro.id])).rowCount) erros.email = 'Este e-mail já é o login de outro parceiro.';
  if (pelaSessao && parceiro.senha_hash && !(await confereSenha(String(atual ?? '').slice(0, 200), parceiro.senha_hash))) erros.atual = 'A senha atual não confere.';
  const ruim = validaSenha(senha, e);
  if (ruim) erros.senha = ruim;
  else if (String(senha) !== String(confirma ?? '')) erros.confirma = 'As duas senhas não são iguais.';
  if (Object.keys(erros).length) return { erros };
  const g = await gravaSenha(parceiro.id, e, await hashDeSenha(senha));
  if (!g.ok) return g;
  return { ok: true, sessao: await abreSessaoDoParceiro(parceiro.id, aparelho), senhaCriada: true };
}

/** E-mail e senha certos: abre a sessão. { ok, sessao } ou { motivo }. */
export async function entraParceiro(email, senha, { aparelho = null } = {}) {
  const e = normalizaEmail(email);
  const p = emailValido(e)
    ? (await consulta(`SELECT id, telefone, senha_hash, senha_travada_ate > now() AS travada FROM parceiro WHERE lower(email) = $1 AND ativo LIMIT 1`, [e])).rows[0]
    : null;
  // sempre o scrypt inteiro: a demora não diz se o e-mail existe
  const certa = await confereSenha(String(senha ?? '').slice(0, 200), p?.senha_hash ?? undefined);
  if (!p?.senha_hash) return { motivo: 'errado' };
  if (p.travada) return { motivo: 'travada' };
  if (!certa) {
    const r = (await consulta(
      `UPDATE parceiro SET senha_erros = CASE WHEN senha_erros + 1 >= $2 THEN 0 ELSE senha_erros + 1 END,
              senha_travada_ate = CASE WHEN senha_erros + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE senha_travada_ate END
        WHERE id = $1 RETURNING senha_travada_ate > now() AS travou`, [p.id, MAX_ERROS, MINUTOS_TRAVADO])).rows[0];
    return { motivo: r?.travou ? 'travada' : 'errado' };
  }
  await consulta('UPDATE parceiro SET senha_erros = 0, senha_travada_ate = NULL WHERE id = $1', [p.id]);
  return { ok: true, sessao: await abreSessaoDoParceiro(p.id, aparelho) };
}

// ------------------------------------------------------------------ sessão

/** O parceiro (ativo) da sessão, ou null. */
export async function leSessaoDoParceiro(token) {
  if (!/^[A-Za-z0-9_-]{30,64}$/.test(String(token ?? ''))) return null;
  return (await consulta(
    `SELECT p.* FROM parceiro_sessao s JOIN parceiro p ON p.id = s.parceiro_id AND p.ativo
      WHERE s.token_hash = $1 AND s.encerrada_em IS NULL AND s.expira_em > now()`, [hash(token)])).rows[0] ?? null;
}

export async function encerraSessaoDoParceiro(token) {
  if (!token) return;
  await consulta('UPDATE parceiro_sessao SET encerrada_em = now() WHERE token_hash = $1 AND encerrada_em IS NULL', [hash(String(token))]);
}
