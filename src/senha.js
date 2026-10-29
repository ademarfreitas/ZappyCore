/**
 * Entrar no painel com e-mail e senha.
 *
 * Regras (todas em teste):
 *   · senha só como hash scrypt (admin-acesso.js), comparada em tempo constante;
 *   · e-mail que não existe, ou pessoa sem senha, gasta o mesmo scrypt e recebe
 *     a MESMA resposta — a tela não diz se o e-mail está cadastrado;
 *   · 5 erros seguidos travam por 15 minutos (o servidor ainda limita por IP);
 *   · senha certa ainda não entra: falta a segunda etapa (o app autenticador,
 *     ou o código no WhatsApp — mfa.js);
 *   · quem entra tem a mesma sessão de sempre (7 dias, "sair de todos").
 *
 * A primeira senha (e a de quem esqueceu) se cria em /conta/senha, depois de
 * entrar pelo link de uso único que o bot manda ao receber "senha".
 */
import { createHash } from 'node:crypto';
import { consulta } from './banco.js';
import { abreSessao } from './acesso.js';
import { hashDeSenha, confereSenha, validaSenha, normalizaEmail } from './admin-acesso.js';
import { criaDesafio, desafioPeloTelefone, SEGUNDA_ETAPA_SEMPRE } from './mfa.js';

export const MAX_ERROS = 5;
export const MINUTOS_TRAVADO = 15;
const EMAIL = /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/;
export const emailValido = (e) => EMAIL.test(normalizaEmail(e)) && normalizaEmail(e).length <= 120;

/** { ok, sessao, casaId, pessoaId } ou { motivo: 'errado' | 'travada' }. */
export async function entraComSenha(email, senha, aparelho, opcoes = {}) {
  const e = normalizaEmail(email);
  const p = emailValido(e)
    ? (await consulta(`SELECT id, casa_id, senha_hash, senha_travada_ate > now() AS travada, mfa_ativo_em IS NOT NULL AS mfa FROM pessoa WHERE lower(email) = $1 LIMIT 1`, [e])).rows[0]
    : null;
  // sempre o scrypt inteiro: a demora não diz se o e-mail existe
  const certa = await confereSenha(String(senha ?? '').slice(0, 200), p?.senha_hash ?? undefined);
  if (!p?.senha_hash) return { motivo: 'errado' };
  if (p.travada) return { motivo: 'travada' };
  if (!certa) {
    const r = (await consulta(
      `UPDATE pessoa SET senha_erros = CASE WHEN senha_erros + 1 >= $2 THEN 0 ELSE senha_erros + 1 END,
              senha_travada_ate = CASE WHEN senha_erros + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE senha_travada_ate END
        WHERE id = $1 RETURNING senha_travada_ate > now() AS travou`, [p.id, MAX_ERROS, MINUTOS_TRAVADO])).rows[0];
    return { motivo: r?.travou ? 'travada' : 'errado' };
  }
  await consulta('UPDATE pessoa SET senha_erros = 0, senha_travada_ate = NULL WHERE id = $1', [p.id]);
  // segunda etapa (mfa.js): o app de quem o ligou; senão, o código no WhatsApp
  if (p.mfa) return { mfa: true, metodo: 'app', desafio: await criaDesafio(p.id, p.casa_id) };
  if (SEGUNDA_ETAPA_SEMPRE) return { mfa: true, ...(await desafioPeloTelefone(p.id, p.casa_id, { envia: opcoes.envia ?? null })) };
  return { ok: true, ...(await abreSessao(p.casa_id, p.id, aparelho, 'senha')) };
}

/** O e-mail e se já tem senha (para a tela de senha). */
export async function contaDe(pessoaId) {
  const r = (await consulta('SELECT email, senha_hash IS NOT NULL AS tem_senha, senha_em FROM pessoa WHERE id = $1', [pessoaId])).rows[0];
  return r ? { email: r.email ?? '', temSenha: r.tem_senha, senhaEm: r.senha_em } : null;
}

/**
 * Cria ou troca a senha (e o e-mail de entrada). Devolve { ok } ou { erros }.
 * Quem já tem senha precisa da atual — a não ser que tenha entrado agora pelo
 * link de "senha" do WhatsApp (`pelaRecuperacao`).
 */
export async function defineSenha(pessoaId, { email, atual = null, senha, confirma }, { pelaRecuperacao = false, manterSessao = null } = {}) {
  const erros = {};
  const e = normalizaEmail(email);
  const p = (await consulta('SELECT senha_hash FROM pessoa WHERE id = $1', [pessoaId])).rows[0];
  if (!p) return { erros: { _: 'Cadastro não encontrado.' } };
  if (!emailValido(e)) erros.email = 'Escreva um e-mail válido (ele vira o seu login).';
  else if ((await consulta('SELECT 1 FROM pessoa WHERE lower(email) = $1 AND id <> $2', [e, pessoaId])).rowCount) erros.email = 'Este e-mail já é o login de outra pessoa.';
  if (p.senha_hash && !pelaRecuperacao && !(await confereSenha(String(atual ?? '').slice(0, 200), p.senha_hash))) erros.atual = 'A senha atual não confere.';
  const ruim = validaSenha(senha, e);
  if (ruim) erros.senha = ruim;
  else if (String(senha) !== String(confirma ?? '')) erros.confirma = 'As duas senhas não são iguais.';
  if (Object.keys(erros).length) return { erros };
  await consulta(
    `UPDATE pessoa SET email = $2, senha_hash = $3, senha_em = now(), senha_erros = 0, senha_travada_ate = NULL WHERE id = $1`,
    [pessoaId, e, await hashDeSenha(senha)]);
  // senha nova: as outras sessões saem (quem tinha a senha antiga perde o acesso); a atual fica
  if (manterSessao) await consulta('UPDATE sessao SET encerrada_em = now() WHERE pessoa_id = $1 AND encerrada_em IS NULL AND token_hash <> $2', [pessoaId, createHash('sha256').update(String(manterSessao)).digest('hex')]);
  else await consulta('UPDATE sessao SET encerrada_em = now() WHERE pessoa_id = $1 AND encerrada_em IS NULL', [pessoaId]);
  return { ok: true };
}
