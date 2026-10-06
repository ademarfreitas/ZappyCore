/**
 * Acesso ao console (/admin): e-mail e senha, sem código por mensagem.
 *
 * Regras (todas em testes/admin-banco.test.mjs):
 *   · o e-mail precisa estar em admin_usuario E em ADMIN_EMAILS;
 *   · senha com scrypt (sal próprio), comparada em tempo constante; e-mail que
 *     não existe roda o mesmo scrypt — a demora não diz se o e-mail é admin;
 *   · a mesma mensagem para e-mail errado e senha errada;
 *   · 5 erros seguidos travam a conta por 15 minutos;
 *   · sessão de 12 horas, token só como hash, cookie só para /admin;
 *   · a senha nasce (e troca) por convite de uso único, 30 minutos, gerado
 *     pelo script (npm run admin), que só quem tem a conexão de dono roda;
 *   · trocar a senha encerra todas as sessões abertas.
 */
import { createHash, randomBytes, scrypt as scryptCb, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';
import { consulta, transacao } from './banco.js';

const scrypt = promisify(scryptCb);
export const HORAS_DA_SESSAO = 12;
export const MINUTOS_DO_CONVITE = 30;
const MAX_ERROS = 5;
const MINUTOS_TRAVADO = 15;
const COOKIE = 'zadmin';
// N = 2^15: ~100 ms por tentativa — caro para quem chuta, imperceptível para quem entra
const N = 32768, R = 8, P = 1, TAM = 64;

const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
export const normalizaEmail = (e) => String(e ?? '').trim().toLowerCase();
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/** Os e-mails autorizados na configuração (ADMIN_EMAILS, separados por vírgula). */
export function emailsAutorizados() {
  return String(process.env.ADMIN_EMAILS ?? '').split(/[\s,;]+/).map(normalizaEmail).filter((e) => EMAIL.test(e));
}
export const autorizado = (email) => emailsAutorizados().includes(normalizaEmail(email));

// ------------------------------------------------------------ senha

export async function hashDeSenha(senha) {
  const sal = randomBytes(16);
  const h = await scrypt(String(senha).normalize('NFKC'), sal, TAM, { N, r: R, p: P, maxmem: 128 * N * R * 2 });
  return `scrypt$${N}$${R}$${P}$${sal.toString('base64')}$${h.toString('base64')}`;
}

// hash de uma senha que ninguém tem: o e-mail que não existe gasta o mesmo tempo
const FALSO = 'scrypt$32768$8$1$AAAAAAAAAAAAAAAAAAAAAA==$' + Buffer.alloc(TAM).toString('base64');

export async function confereSenha(senha, guardado) {
  const partes = String(guardado ?? FALSO).split('$');
  if (partes.length !== 6 || partes[0] !== 'scrypt') return false;
  const [, n, r, p, sal, esperado] = partes;
  const alvo = Buffer.from(esperado, 'base64');
  const h = await scrypt(String(senha ?? '').normalize('NFKC'), Buffer.from(sal, 'base64'), alvo.length,
    { N: Number(n), r: Number(r), p: Number(p), maxmem: 128 * Number(n) * Number(r) * 2 });
  return guardado !== undefined && guardado !== null && timingSafeEqual(h, alvo);
}

/** A senha serve? 12+ caracteres, não é o e-mail, não é uma repetição boba. */
export function validaSenha(senha, email = '') {
  const s = String(senha ?? '');
  if (s.length < 12) return 'A senha precisa de pelo menos 12 caracteres. Uma frase curta funciona bem.';
  if (s.length > 200) return 'A senha pode ter no máximo 200 caracteres.';
  if (/^(.)\1+$/.test(s) || /^(0123456789|1234567890|123456789012|abcdefghijkl|qwertyuiop)/i.test(s)) return 'Essa senha é fácil demais de adivinhar.';
  const usuario = normalizaEmail(email).split('@')[0];
  if (usuario.length >= 4 && s.toLowerCase().includes(usuario)) return 'A senha não pode conter o seu e-mail.';
  if (/^(zappy|zappycore|senha|password|admin)/i.test(s) && s.length < 16) return 'Essa senha é fácil demais de adivinhar.';
  return null;
}

// ------------------------------------------------------------ administradores e convites

async function registra(adminId, evento, ip) {
  await consulta('INSERT INTO admin_acesso (admin_id, evento, ip_resumo) VALUES ($1, $2, $3)',
    [adminId, evento, ip ? hash(`ip:${ip}`).slice(0, 16) : null]).catch(() => {});
}

/** Cria (ou reaproveita) o administrador e devolve um convite para definir a senha. Uso: script. */
export async function convida(email) {
  const e = normalizaEmail(email);
  if (!EMAIL.test(e)) throw new Error('e-mail inválido');
  const token = randomBytes(32).toString('base64url');
  await transacao(async (c) => {
    const id = (await c.query(
      `INSERT INTO admin_usuario (email) VALUES ($1) ON CONFLICT (email) DO UPDATE SET email = EXCLUDED.email RETURNING id`, [e])).rows[0].id;
    // convite novo invalida os anteriores ainda não usados
    await c.query('UPDATE admin_convite SET usado_em = now() WHERE admin_id = $1 AND usado_em IS NULL', [id]);
    await c.query(`INSERT INTO admin_convite (token_hash, admin_id, expira_em) VALUES ($1, $2, now() + make_interval(mins => $3))`,
      [hash(token), id, MINUTOS_DO_CONVITE]);
  });
  return token;
}

/** O convite ainda vale? Devolve o e-mail (para a tela) ou null. */
export async function abreConvite(token) {
  if (!/^[A-Za-z0-9_-]{30,60}$/.test(String(token ?? ''))) return null;
  const r = (await consulta(
    `SELECT a.email FROM admin_convite c JOIN admin_usuario a ON a.id = c.admin_id
      WHERE c.token_hash = $1 AND c.usado_em IS NULL AND c.expira_em > now()`, [hash(token)])).rows[0];
  return r?.email ?? null;
}

/** Define a senha pelo convite. Encerra as sessões antigas e destrava a conta. */
export async function defineSenha(token, senha, { ip = null } = {}) {
  const email = await abreConvite(token);
  if (!email) return { erro: 'Este link não vale mais. Peça um novo.' };
  if (!autorizado(email)) return { erro: 'Este e-mail não está autorizado a administrar o Zappy Core.' };
  const ruim = validaSenha(senha, email);
  if (ruim) return { erro: ruim, email };
  const h = await hashDeSenha(senha);
  const id = await transacao(async (c) => {
    const x = (await c.query(
      `UPDATE admin_convite SET usado_em = now() WHERE token_hash = $1 AND usado_em IS NULL AND expira_em > now() RETURNING admin_id`, [hash(token)])).rows[0];
    if (!x) return null;
    await c.query('UPDATE admin_usuario SET senha_hash = $2, senha_em = now(), tentativas = 0, bloqueado_ate = NULL WHERE id = $1', [x.admin_id, h]);
    await c.query('UPDATE admin_sessao SET encerrada_em = now() WHERE admin_id = $1 AND encerrada_em IS NULL', [x.admin_id]);
    return x.admin_id;
  });
  if (!id) return { erro: 'Este link não vale mais. Peça um novo.' };
  await registra(id, 'senha_definida', ip);
  return { ok: true, email };
}

// ------------------------------------------------------------ entrar e sessão

const ERRO_GENERICO = 'E-mail ou senha incorretos.';

/**
 * E-mail e senha → { sessao } ou { erro }. A resposta de erro é a mesma para
 * e-mail desconhecido, fora da lista e senha errada; só a trava diz que travou
 * (quem já sabe a senha precisa saber por que não entra).
 */
export async function entra(email, senha, { ip = null, aparelho = null } = {}) {
  const e = normalizaEmail(email);
  const a = EMAIL.test(e) ? (await consulta('SELECT * FROM admin_usuario WHERE email = $1', [e])).rows[0] : null;
  const certa = await confereSenha(senha, a?.senha_hash ?? undefined);
  if (!a || !a.senha_hash) return { erro: ERRO_GENERICO };
  if (a.bloqueado_ate && new Date(a.bloqueado_ate) > new Date()) {
    await registra(a.id, 'bloqueado', ip);
    return { erro: `Muitas tentativas erradas. A conta está travada por ${MINUTOS_TRAVADO} minutos.` };
  }
  if (!certa) {
    const x = (await consulta(
      `UPDATE admin_usuario SET tentativas = tentativas + 1,
              bloqueado_ate = CASE WHEN tentativas + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE bloqueado_ate END
        WHERE id = $1 RETURNING tentativas`, [a.id, MAX_ERROS, MINUTOS_TRAVADO])).rows[0];
    await registra(a.id, 'senha_errada', ip);
    if (x.tentativas >= MAX_ERROS) {
      await consulta('UPDATE admin_usuario SET tentativas = 0 WHERE id = $1', [a.id]);
      return { erro: `Muitas tentativas erradas. A conta está travada por ${MINUTOS_TRAVADO} minutos.` };
    }
    return { erro: ERRO_GENERICO };
  }
  if (!autorizado(e)) {
    await registra(a.id, 'fora_da_lista', ip);
    return { erro: ERRO_GENERICO };
  }
  const sessao = randomBytes(32).toString('base64url');
  await consulta(
    `INSERT INTO admin_sessao (token_hash, admin_id, expira_em, aparelho) VALUES ($1, $2, now() + make_interval(hours => $3), $4)`,
    [hash(sessao), a.id, HORAS_DA_SESSAO, String(aparelho ?? '').slice(0, 120) || null]);
  await consulta('UPDATE admin_usuario SET tentativas = 0, bloqueado_ate = NULL, ultimo_acesso_em = now() WHERE id = $1', [a.id]);
  await registra(a.id, 'entrou', ip);
  return { sessao, email: e };
}

/** O administrador da sessão, ou null. Vale só com o e-mail AINDA na lista. */
export async function adminDaSessao(token) {
  if (!token || !/^[A-Za-z0-9_-]{30,60}$/.test(token)) return null;
  const r = (await consulta(
    `SELECT a.id, a.email, s.criada_em, s.expira_em FROM admin_sessao s JOIN admin_usuario a ON a.id = s.admin_id
      WHERE s.token_hash = $1 AND s.encerrada_em IS NULL AND s.expira_em > now()`, [hash(token)])).rows[0];
  if (!r || !autorizado(r.email)) return null;
  return { id: r.id, email: r.email, expiraEm: r.expira_em };
}

export async function sai(token, { ip = null } = {}) {
  if (!token) return;
  const r = (await consulta('UPDATE admin_sessao SET encerrada_em = now() WHERE token_hash = $1 AND encerrada_em IS NULL RETURNING admin_id', [hash(token)])).rows[0];
  if (r) await registra(r.admin_id, 'saiu', ip);
}

/** O token do formulário: amarrado à sessão, para nenhum site de fora postar em nome do admin. */
export const tokenDoFormAdmin = (sessao) => hash(`admin-form:${sessao ?? ''}`).slice(0, 32);

export const cookieAdmin = (valor) => `${COOKIE}=${encodeURIComponent(valor)}; Path=/admin; Max-Age=${HORAS_DA_SESSAO * 3600}; HttpOnly; Secure; SameSite=Strict`;
export const cookieAdminVazio = () => `${COOKIE}=; Path=/admin; Max-Age=0; HttpOnly; Secure; SameSite=Strict`;
export const NOME_DO_COOKIE = COOKIE;

/** Os últimos acessos (para a tela). */
export async function ultimosAcessos(limite = 15) {
  return (await consulta(
    `SELECT a.email, x.evento, x.ip_resumo, x.criado_em FROM admin_acesso x LEFT JOIN admin_usuario a ON a.id = x.admin_id
      ORDER BY x.criado_em DESC LIMIT $1`, [limite])).rows;
}
