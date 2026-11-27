/**
 * A equipe do escritório: o administrador convida colaboradores (contador ou
 * auxiliar), muda o perfil, desativa e ZERA o acesso de quem perdeu o celular
 * ou a senha — sem depender do suporte do Zappy e sem e-mail (o Zappy ainda não
 * envia): o link de uso único aparece na tela, e o administrador o entrega.
 *
 *   convite      link de 7 dias, uso único, só o hash no banco (escritorio_convite,
 *                finalidade 'colaborador'); quem abre cria nome e senha, e a
 *                segunda etapa (TOTP) é obrigatória em seguida, como no cadastro;
 *   zerar        apaga senha, app e códigos de recuperação, derruba as sessões e
 *                gera o link (usuario_alvo, migração 079) para a pessoa recomeçar;
 *   regras       só o admin mexe na equipe; ninguém zera nem desativa a si mesmo;
 *                o último admin ativo não perde o perfil nem é desativado.
 *
 * Nada aqui toca dado de empresa. A trilha registra "acesso_zerado".
 */
import { createHash, randomBytes } from 'node:crypto';
import { consulta, transacao } from '../banco.js';
import { hashDeSenha, validaSenha, normalizaEmail } from '../admin-acesso.js';
import { emailValido } from '../senha.js';
import { abreSessao, encerraTodas } from './sessao.js';
import { registraTrilha } from './trilha.js';

export const DIAS_DO_LINK = 7;
export const PERFIS = Object.freeze({ admin: 'Administrador', contador: 'Contador', auxiliar: 'Auxiliar (só as empresas atribuídas)' });
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const TOKEN = /^[A-Za-z0-9_-]{30,64}$/;
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');
const ehAdmin = (u) => u?.perfil === 'admin';

/** As pessoas do escritório (o admin vê todas; quem não é admin não chega aqui). */
export async function equipeDoEscritorio(escritorioId) {
  return (await consulta(
    `SELECT u.id, u.nome, u.email, u.perfil, u.ativo, u.mfa_ativo_em IS NOT NULL AS mfa, u.senha_hash IS NOT NULL AS tem_senha, u.ultimo_acesso_em, u.criado_em,
            (SELECT count(*)::int FROM escritorio_atribuicao a WHERE a.usuario_id = u.id) AS empresas
       FROM escritorio_usuario u WHERE u.escritorio_id = $1 ORDER BY u.ativo DESC, u.perfil, u.nome`, [escritorioId])).rows;
}

/** Os convites abertos (sem o token, que só aparece na criação). */
export async function convitesAbertos(escritorioId) {
  return (await consulta(
    `SELECT c.email_destino AS email, c.perfil, c.expira_em, c.usuario_alvo, u.nome AS alvo
       FROM escritorio_convite c LEFT JOIN escritorio_usuario u ON u.id = c.usuario_alvo
      WHERE c.escritorio_id = $1 AND c.finalidade = 'colaborador' AND c.usado_em IS NULL AND c.expira_em > now() ORDER BY c.criado_em DESC`, [escritorioId])).rows;
}

/** O admin convida alguém. { ok, token } ou { erros }. */
export async function convidaColaborador(admin, { email, perfil } = {}) {
  if (!ehAdmin(admin)) return { erros: { _: 'Só o administrador do escritório convida.' } };
  const e = normalizaEmail(email);
  const erros = {};
  if (!emailValido(e)) erros.email = 'Escreva o e-mail da pessoa (ele vira o login dela).';
  const p = Object.hasOwn(PERFIS, perfil) ? perfil : null;
  if (!p) erros.perfil = 'Escolha o perfil.';
  if (Object.keys(erros).length) return { erros };
  if ((await consulta('SELECT 1 FROM escritorio_usuario WHERE lower(email) = $1', [e])).rowCount) return { erros: { email: 'Este e-mail já é o login de alguém.' } };
  const token = randomBytes(32).toString('base64url');
  await transacao(async (c) => {
    // um convite aberto por e-mail: o novo substitui o anterior
    await c.query(`DELETE FROM escritorio_convite WHERE escritorio_id = $1 AND finalidade = 'colaborador' AND usado_em IS NULL AND lower(email_destino) = $2 AND usuario_alvo IS NULL`, [admin.escritorioId, e]);
    await c.query(
      `INSERT INTO escritorio_convite (token_hash, finalidade, email_destino, escritorio_id, perfil, convidado_por_usuario, expira_em)
       VALUES ($1, 'colaborador', $2, $3, $4, $5, now() + make_interval(days => $6))`, [hash(token), e, admin.escritorioId, p, admin.id, DIAS_DO_LINK]);
  });
  return { ok: true, token, email: e, perfil: p };
}

/** A pessoa alvo, se for do mesmo escritório e não for o próprio admin. */
async function alvoDoAdmin(admin, alvoId) {
  if (!ehAdmin(admin) || !UUID.test(String(alvoId ?? '')) || String(alvoId).toLowerCase() === String(admin.id).toLowerCase()) return null;
  return (await consulta('SELECT id, nome, email, perfil, ativo FROM escritorio_usuario WHERE id = $1 AND escritorio_id = $2', [alvoId, admin.escritorioId])).rows[0] ?? null;
}

const outrosAdminsAtivos = async (c, escritorioId, alvoId) =>
  (await c.query(`SELECT count(*)::int AS n FROM escritorio_usuario WHERE escritorio_id = $1 AND perfil = 'admin' AND ativo AND id <> $2`, [escritorioId, alvoId])).rows[0].n;

/**
 * Zera o acesso de um colaborador: sem senha, sem app, sem códigos e sem sessões;
 * devolve o link para ele recomeçar. { ok, token, nome } ou { naoAchou }.
 */
export async function zeraAcesso(admin, alvoId, contexto = {}) {
  const alvo = await alvoDoAdmin(admin, alvoId);
  if (!alvo || !alvo.ativo) return { naoAchou: true };
  const token = randomBytes(32).toString('base64url');
  await transacao(async (c) => {
    await c.query(
      `UPDATE escritorio_usuario SET senha_hash = NULL, senha_em = NULL, senha_erros = 0, senha_travada_ate = NULL,
              mfa_segredo = NULL, mfa_chave = NULL, mfa_ativo_em = NULL, mfa_ultimo_passo = NULL, mfa_erros = 0, mfa_travada_ate = NULL
        WHERE id = $1`, [alvo.id]);
    await c.query('DELETE FROM escritorio_recuperacao WHERE usuario_id = $1', [alvo.id]);
    await c.query(`DELETE FROM escritorio_convite WHERE finalidade = 'colaborador' AND usado_em IS NULL AND usuario_alvo = $1`, [alvo.id]);
    await c.query(
      `INSERT INTO escritorio_convite (token_hash, finalidade, email_destino, escritorio_id, perfil, convidado_por_usuario, usuario_alvo, expira_em)
       VALUES ($1, 'colaborador', $2, $3, $4, $5, $6, now() + make_interval(days => $7))`, [hash(token), alvo.email, admin.escritorioId, alvo.perfil, admin.id, alvo.id, DIAS_DO_LINK]);
    await registraTrilha({ escritorioId: admin.escritorioId, usuarioId: admin.id, usuarioNome: admin.nome, acao: 'acesso_zerado', ipHash: contexto.ipHash, aparelho: contexto.aparelho }, c);
  });
  await encerraTodas(alvo.id);
  return { ok: true, token, nome: alvo.nome };
}

/** Muda o perfil ou desativa/reativa. O último admin ativo fica. { ok } ou { naoAchou } ou { erro }. */
export async function mudaColaborador(admin, alvoId, { perfil = null, ativo = null } = {}) {
  const alvo = await alvoDoAdmin(admin, alvoId);
  if (!alvo) return { naoAchou: true };
  const novoPerfil = perfil && Object.hasOwn(PERFIS, perfil) ? perfil : alvo.perfil;
  const novoAtivo = ativo === null ? alvo.ativo : !!ativo;
  return transacao(async (c) => {
    if (alvo.perfil === 'admin' && (novoPerfil !== 'admin' || !novoAtivo) && !(await outrosAdminsAtivos(c, admin.escritorioId, alvo.id))) {
      return { erro: 'O escritório precisa de pelo menos um administrador ativo.' };
    }
    await c.query('UPDATE escritorio_usuario SET perfil = $2, ativo = $3 WHERE id = $1', [alvo.id, novoPerfil, novoAtivo]);
    if (!novoAtivo) await c.query('UPDATE escritorio_sessao SET encerrada_em = now() WHERE usuario_id = $1 AND encerrada_em IS NULL', [alvo.id]);
    return { ok: true };
  });
}

/** O que o link mostra antes de a pessoa criar a senha (null = inválido ou vencido). */
export async function dadosDoLink(token) {
  if (!TOKEN.test(String(token ?? ''))) return null;
  return (await consulta(
    `SELECT c.email_destino AS email, c.perfil, c.expira_em, c.usuario_alvo IS NOT NULL AS recomeco, u.nome, e.nome AS escritorio
       FROM escritorio_convite c JOIN escritorio e ON e.id = c.escritorio_id AND e.situacao = 'ativo'
       LEFT JOIN escritorio_usuario u ON u.id = c.usuario_alvo
      WHERE c.token_hash = $1 AND c.finalidade = 'colaborador' AND c.usado_em IS NULL AND c.expira_em > now()`, [hash(token)])).rows[0] ?? null;
}

/**
 * A pessoa abre o link e cria a senha (e o nome, se for nova). Uso único. Abre a
 * sessão SÓ DA SENHA: a ativação do app vem a seguir, obrigatória.
 * { ok, sessao } ou { erros } ou { invalido }.
 */
export async function usaLink(token, { nome, senha, confirma } = {}, { aparelho = null } = {}) {
  const d = await dadosDoLink(token);
  if (!d) return { invalido: true };
  const erros = {};
  const n = String(nome ?? d.nome ?? '').trim().slice(0, 120);
  if (!d.recomeco && n.length < 2) erros.nome = 'Escreva o seu nome.';
  const ruim = validaSenha(senha, d.email);
  if (ruim) erros.senha = ruim;
  else if (String(senha) !== String(confirma ?? '')) erros.confirma = 'As duas senhas não são iguais.';
  if (Object.keys(erros).length) return { erros };
  const senhaHash = await hashDeSenha(String(senha));
  const r = await transacao(async (c) => {
    const cv = (await c.query(
      `SELECT token_hash, escritorio_id, perfil, email_destino, usuario_alvo, convidado_por_usuario FROM escritorio_convite
        WHERE token_hash = $1 AND finalidade = 'colaborador' AND usado_em IS NULL AND expira_em > now() FOR UPDATE`, [hash(token)])).rows[0];
    if (!cv) return { invalido: true };
    let usuarioId;
    if (cv.usuario_alvo) {
      const u = (await c.query(`UPDATE escritorio_usuario SET senha_hash = $2, senha_em = now() WHERE id = $1 AND ativo AND escritorio_id = $3 RETURNING id`,
        [cv.usuario_alvo, senhaHash, cv.escritorio_id])).rows[0];
      if (!u) return { invalido: true };
      usuarioId = u.id;
    } else {
      try {
        usuarioId = (await c.query(
          `INSERT INTO escritorio_usuario (escritorio_id, nome, email, perfil, senha_hash, senha_em, criado_por) VALUES ($1, $2, $3, $4, $5, now(), $6) RETURNING id`,
          [cv.escritorio_id, n, cv.email_destino, cv.perfil, senhaHash, cv.convidado_por_usuario])).rows[0].id;
      } catch (e) {
        if (e.code === '23505') return { erros: { _: 'Este e-mail já é o login de alguém. Peça ao administrador um convite novo.' } };
        throw e;
      }
    }
    await c.query('UPDATE escritorio_convite SET usado_em = now(), usado_por = $2 WHERE token_hash = $1', [cv.token_hash, usuarioId]);
    return { ok: true, usuarioId };
  });
  if (!r.ok) return r;
  return { ok: true, sessao: await abreSessao(r.usuarioId, aparelho) };
}
