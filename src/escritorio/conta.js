/**
 * A conta do escritório de contabilidade (ambiente do contador, /escritorio).
 *
 *   · o contador se cadastra sozinho: escritório (nome, CNPJ/CPF, CRC) + o
 *     primeiro usuário (perfil admin), tudo numa transação;
 *   · cada pessoa tem o seu login (e-mail e senha scrypt, mínimo de
 *     admin-acesso.js); e-mail que não existe, usuário desativado e conta
 *     travada recebem a MESMA resposta e gastam o mesmo scrypt;
 *   · 5 senhas erradas travam a conta por 15 minutos;
 *   · o escritório nasce "não conferido" (verificado_em NULL): o Zappy confere
 *     CRC e CNPJ no console antes de a empresa ver "conferido";
 *   · nada aqui dá acesso a dado de empresa.
 */
import { randomInt } from 'node:crypto';
import { consulta, transacao } from '../banco.js';
import { hashDeSenha, confereSenha, validaSenha, normalizaEmail } from '../admin-acesso.js';
import { emailValido, MAX_ERROS, MINUTOS_TRAVADO } from '../senha.js';
import { documentoValido } from '../empresa.js';
import { VERSAO_TERMOS } from '../juridico.js';
import { abreSessao, encerraTodas } from './sessao.js';

const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const UFS = ['AC', 'AL', 'AP', 'AM', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MT', 'MS', 'MG', 'PA', 'PB', 'PR', 'PE', 'PI', 'RJ', 'RN', 'RS', 'RO', 'RR', 'SC', 'SP', 'SE', 'TO'];
const novoCodigo = () => Array.from({ length: 6 }, () => LETRAS[randomInt(LETRAS.length)]).join('');
/** Uma só resposta para "não existe", "desativado", "travada" e "senha errada". */
export const ERRO_DE_ENTRADA = 'E-mail ou senha não conferem, ou o acesso está travado por alguns minutos.';

/** Valida o formulário de cadastro (pura). { erros } ou { dados }. */
export function validaCadastro(f = {}) {
  const t = (k, max) => String(f[k] ?? '').trim().slice(0, max);
  const erros = {};
  const nome = t('nome', 120);
  if (nome.length < 2) erros.nome = 'Escreva o nome do escritório.';
  const documento = String(f.documento ?? '').replace(/\D/g, '');
  if (!documentoValido(documento)) erros.documento = 'CNPJ (ou CPF) inválido. Confira os números.';
  const crcUf = t('crc_uf', 2).toUpperCase();
  if (!UFS.includes(crcUf)) erros.crc_uf = 'Escolha a UF do CRC.';
  const crcNumero = t('crc_numero', 20).toUpperCase().replace(/[^A-Z0-9/.-]/g, '');
  if (crcNumero.replace(/[^A-Z0-9]/g, '').length < 3) erros.crc_numero = 'Escreva o número do CRC (com a letra, se tiver: 1SP123456/O-1).';
  const telefone = t('telefone', 20).replace(/[^\d+() -]/g, '');
  const usuarioNome = t('usuario_nome', 120);
  if (usuarioNome.length < 2) erros.usuario_nome = 'Escreva o seu nome.';
  const email = normalizaEmail(f.email);
  if (!emailValido(email)) erros.email = 'Escreva um e-mail válido (ele vira o seu login).';
  const ruim = validaSenha(f.senha, email);
  if (ruim) erros.senha = ruim;
  else if (String(f.senha) !== String(f.confirma ?? '')) erros.confirma = 'As duas senhas não são iguais.';
  if (f.termos !== 'sim') erros.termos = 'Para continuar, aceite os termos de uso.';
  if (Object.keys(erros).length) return { erros };
  return { dados: { nome, documento, crcUf, crcNumero, telefone: telefone || null, usuarioNome, email, senha: String(f.senha) } };
}

/**
 * O contador se cadastra: o escritório e o primeiro usuário (admin) numa
 * transação, e a sessão SÓ DA SENHA (a segunda etapa vem a seguir).
 * { ok, sessao, usuario, escritorio } ou { erros }.
 */
export async function cadastraEscritorio(f, { aparelho = null } = {}) {
  const v = validaCadastro(f);
  if (v.erros) return v;
  const d = v.dados;
  const senhaHash = await hashDeSenha(d.senha);
  for (let i = 0; i < 8; i++) {
    try {
      const r = await transacao(async (c) => {
        const e = (await c.query(
          `INSERT INTO escritorio (nome, documento, crc_uf, crc_numero, telefone, email_contato, codigo, origem, termos_versao, termos_em)
           VALUES ($1, $2, $3, $4, $5, $6, $7, 'autocadastro', $8, now()) RETURNING id, nome, codigo`,
          [d.nome, d.documento, d.crcUf, d.crcNumero, d.telefone, d.email, novoCodigo(), VERSAO_TERMOS])).rows[0];
        const u = (await c.query(
          `INSERT INTO escritorio_usuario (escritorio_id, nome, email, perfil, senha_hash, senha_em)
           VALUES ($1, $2, $3, 'admin', $4, now()) RETURNING id, nome, email, perfil`, [e.id, d.usuarioNome, d.email, senhaHash])).rows[0];
        return { escritorio: e, usuario: u };
      });
      return { ok: true, ...r, sessao: await abreSessao(r.usuario.id, aparelho) };
    } catch (err) {
      if (err.code !== '23505') throw err;
      if (/documento/.test(err.constraint ?? '')) return { erros: { documento: 'Já existe um escritório com esse CNPJ/CPF.' } };
      if (/email/.test(err.constraint ?? '')) return { erros: { email: 'Este e-mail já é o login de outra conta.' } };
      // código repetido: sorteia outro
    }
  }
  throw new Error('não consegui gerar um código de escritório');
}

/**
 * E-mail e senha: abre a sessão SÓ DA SENHA (mfa_ok_em NULL). { ok, sessao,
 * usuario } ou { motivo: 'errado' } — a mesma resposta para tudo.
 */
export async function entraUsuario(email, senha, { aparelho = null } = {}) {
  const e = normalizaEmail(email);
  const u = emailValido(e)
    ? (await consulta(
      `SELECT u.id, u.nome, u.senha_hash, u.senha_travada_ate > now() AS travada, u.ativo, es.situacao
         FROM escritorio_usuario u JOIN escritorio es ON es.id = u.escritorio_id WHERE lower(u.email) = $1`, [e])).rows[0]
    : null;
  // sempre o scrypt inteiro: a demora não diz se o e-mail existe
  const certa = await confereSenha(String(senha ?? '').slice(0, 200), u?.senha_hash ?? undefined);
  if (!u?.senha_hash || !u.ativo || u.situacao !== 'ativo' || u.travada) return { motivo: 'errado' };
  if (!certa) {
    await consulta(
      `UPDATE escritorio_usuario SET senha_erros = CASE WHEN senha_erros + 1 >= $2 THEN 0 ELSE senha_erros + 1 END,
              senha_travada_ate = CASE WHEN senha_erros + 1 >= $2 THEN now() + make_interval(mins => $3) ELSE senha_travada_ate END
        WHERE id = $1`, [u.id, MAX_ERROS, MINUTOS_TRAVADO]);
    return { motivo: 'errado' };
  }
  await consulta('UPDATE escritorio_usuario SET senha_erros = 0, senha_travada_ate = NULL WHERE id = $1', [u.id]);
  return { ok: true, usuario: { id: u.id, nome: u.nome }, sessao: await abreSessao(u.id, aparelho) };
}

/** Troca a senha (pede a atual) e derruba as outras sessões. { ok, sessaoNova? } ou { erros }. */
export async function trocaSenha(usuarioId, { atual, senha, confirma }, tokenAtual = null) {
  const u = (await consulta('SELECT email, senha_hash FROM escritorio_usuario WHERE id = $1 AND ativo', [usuarioId])).rows[0];
  if (!u) return { erros: { _: 'Conta não encontrada.' } };
  const erros = {};
  if (!(await confereSenha(String(atual ?? '').slice(0, 200), u.senha_hash))) erros.atual = 'A senha atual não confere.';
  const ruim = validaSenha(senha, u.email);
  if (ruim) erros.senha = ruim;
  else if (String(senha) !== String(confirma ?? '')) erros.confirma = 'As duas senhas não são iguais.';
  if (Object.keys(erros).length) return { erros };
  await consulta('UPDATE escritorio_usuario SET senha_hash = $2, senha_em = now(), senha_erros = 0, senha_travada_ate = NULL WHERE id = $1', [usuarioId, await hashDeSenha(senha)]);
  await encerraTodas(usuarioId, tokenAtual);
  return { ok: true };
}

/** O escritório do usuário (para a tela da conta). */
export async function escritorioDoUsuario(usuarioId) {
  return (await consulta(
    `SELECT e.id, e.nome, e.documento, e.crc_uf, e.crc_numero, e.codigo, e.verificado_em, e.criado_em
       FROM escritorio e JOIN escritorio_usuario u ON u.escritorio_id = e.id WHERE u.id = $1`, [usuarioId])).rows[0] ?? null;
}

/**
 * Transição do login antigo (parceiro tipo contador, migração 074): cria o
 * usuário admin do escritório com o MESMO hash de senha e o mesmo e-mail. Sem
 * TOTP: o primeiro acesso cai na ativação obrigatória. Idempotente.
 * { ok, criado } ou { motivo }.
 */
export async function converteParceiroEmUsuario(parceiroId) {
  const p = (await consulta('SELECT id, nome, email, senha_hash, ativo FROM parceiro WHERE id = $1 AND tipo = \'contador\'', [parceiroId])).rows[0];
  if (!p) return { motivo: 'parceiro_inexistente' };
  if (!p.email || !p.senha_hash) return { motivo: 'sem_login' };
  const e = (await consulta('SELECT id FROM escritorio WHERE parceiro_id = $1', [parceiroId])).rows[0];
  if (!e) return { motivo: 'sem_escritorio' };
  const r = await consulta(
    `INSERT INTO escritorio_usuario (escritorio_id, nome, email, perfil, ativo, senha_hash, senha_em)
     VALUES ($1, $2, $3, 'admin', $4, $5, now()) ON CONFLICT DO NOTHING RETURNING id`, [e.id, p.nome, normalizaEmail(p.email), p.ativo, p.senha_hash]);
  return r.rowCount ? { ok: true, criado: true } : { ok: true, criado: false };
}

/** Converte todos os parceiros contadores com login. Devolve as contagens. */
export async function converteTodosOsParceiros() {
  const ids = (await consulta(`SELECT id FROM parceiro WHERE tipo = 'contador' AND email IS NOT NULL AND senha_hash IS NOT NULL`)).rows;
  const t = { criados: 0, jaExistiam: 0, falhas: 0 };
  for (const { id } of ids) {
    const r = await converteParceiroEmUsuario(id);
    if (r.ok && r.criado) t.criados++; else if (r.ok) t.jaExistiam++; else t.falhas++;
  }
  return t;
}
