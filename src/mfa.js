/**
 * Verificação em duas etapas para entrar no site (PROPOSTA-ESTRATEGICA, 3.3).
 *
 * Ativar: gera o segredo (guardado CIFRADO, ainda inativo), mostra o QR Code
 * para o app autenticador e só liga quando a pessoa digita um código certo.
 * Entrar: senha certa + duas etapas ativa = desafio de 5 minutos (só o hash
 * fica no banco); com o código certo, abre a sessão. O mesmo código não vale
 * duas vezes (mfa_ultimo_passo). Desligar pede um código válido.
 */
import { createHash, randomBytes } from 'node:crypto';
import { consulta } from './banco.js';
import { cifra, decifra } from './cifra.js';
import { abreSessao } from './acesso.js';
import { novoSegredo, confere, urlDoApp } from './totp.js';
import { qrSvg } from './pix.js';
import { novoCodigo, hashDoCodigo, codigoConfere, finalDoTelefone, podeReenviar, mandaCodigo, MINUTOS_DO_CODIGO as MINUTOS_DO_TELEFONE } from './codigo-telefone.js';

/**
 * Segunda etapa só para quem ligou o app autenticador. O código no WhatsApp
 * para todo login (29/10/2026) foi desligado em 25/11/2026: o Zappy não vai
 * depender do WhatsApp por enquanto, e sem o modelo de autenticação aprovado
 * na Meta o código não chegava para quem estava fora da janela de 24 h.
 * O envio (mandaCodigoDoDesafio, codigo-telefone.js) fica para quando voltar.
 */
export const SEGUNDA_ETAPA_SEMPRE = false;

const MINUTOS_DO_DESAFIO = 5;
const MAX_TENTATIVAS = 5;
const hash = (t) => createHash('sha256').update(String(t)).digest('hex');

export async function estadoMfa(pessoaId) {
  const r = (await consulta('SELECT mfa_ativo_em, mfa_segredo IS NOT NULL AS tem FROM pessoa WHERE id = $1', [pessoaId])).rows[0];
  return { ativo: !!r?.mfa_ativo_em, desde: r?.mfa_ativo_em ?? null, pendente: !!r?.tem && !r?.mfa_ativo_em };
}

async function segredoDe(pessoaId) {
  const r = (await consulta('SELECT mfa_segredo, mfa_chave, mfa_ultimo_passo FROM pessoa WHERE id = $1', [pessoaId])).rows[0];
  if (!r?.mfa_segredo) return null;
  return { segredo: decifra(r.mfa_segredo, r.mfa_chave), ultimo: r.mfa_ultimo_passo === null ? null : Number(r.mfa_ultimo_passo) };
}

/** Começa a ativação: segredo novo (inativo) e o QR Code para o app. */
export async function preparaMfa(pessoaId, conta) {
  // já ligada: preparar de novo desligaria sem código (AUDITORIA, achado 2) — desligue antes, com o código
  if ((await estadoMfa(pessoaId)).ativo) return { erro: 'A verificação em duas etapas já está ligada. Para trocar de celular, desligue com o código do app e ligue de novo.' };
  const segredo = novoSegredo();
  const c = cifra(segredo, 64);
  if (!c) return { erro: 'O servidor está sem a chave de cifra.' };
  await consulta('UPDATE pessoa SET mfa_segredo = $2, mfa_chave = $3, mfa_ativo_em = NULL, mfa_ultimo_passo = NULL WHERE id = $1', [pessoaId, c.dado, c.versao]);
  const url = urlDoApp(segredo, { conta: conta || 'conta' });
  return { ok: true, segredo, qr: qrSvg(url, { tamanho: 200 }) };
}

/** Liga a verificação depois do primeiro código certo. */
export async function confirmaMfa(pessoaId, codigo) {
  const s = await segredoDe(pessoaId);
  if (!s?.segredo) return { erro: 'Comece a ativação de novo.' };
  const passo = confere(s.segredo, codigo, { ultimoPasso: s.ultimo });
  if (passo === null) return { erro: 'Código errado. Confira o horário do celular e digite o código que aparece agora no app.' };
  await consulta('UPDATE pessoa SET mfa_ativo_em = now(), mfa_ultimo_passo = $2 WHERE id = $1', [pessoaId, passo]);
  return { ok: true };
}

export async function desativaMfa(pessoaId, codigo) {
  const s = await segredoDe(pessoaId);
  if (!s?.segredo) return { ok: true };
  if (confere(s.segredo, codigo, { ultimoPasso: s.ultimo }) === null) return { erro: 'Código errado: para desligar, digite o código do app.' };
  await consulta('UPDATE pessoa SET mfa_segredo = NULL, mfa_chave = NULL, mfa_ativo_em = NULL, mfa_ultimo_passo = NULL WHERE id = $1', [pessoaId]);
  return { ok: true };
}

/** Senha certa com duas etapas ativa: o desafio (o token vai no formulário, só o hash fica aqui). */
export async function criaDesafio(pessoaId, casaId) {
  const token = randomBytes(24).toString('base64url');
  await consulta(`INSERT INTO mfa_desafio (token_hash, pessoa_id, casa_id, expira_em) VALUES ($1, $2, $3, now() + make_interval(mins => $4))`,
    [hash(token), pessoaId, casaId, MINUTOS_DO_DESAFIO]);
  return token;
}

/**
 * Manda (ou manda de novo) o código do desafio no telefone da pessoa. Também
 * serve para quem tem o app e está sem ele: o desafio passa a esperar o
 * código da mensagem. Devolve { ok, final } ou { erro: 'limite'|'espere'|'falhou'|'expirado' }.
 */
export async function mandaCodigoDoDesafio(token, { canal = 'whatsapp', envia = null, agora = Date.now() } = {}) {
  const d = (await consulta(
    `SELECT d.pessoa_id, d.casa_id, d.envios, d.enviado_em, p.telefone FROM mfa_desafio d JOIN pessoa p ON p.id = d.pessoa_id
      WHERE d.token_hash = $1 AND d.expira_em > now() AND d.usado_em IS NULL AND d.tentativas < $2`, [hash(token), MAX_TENTATIVAS])).rows[0];
  if (!d) return { erro: 'expirado' };
  const pode = podeReenviar(d, agora);
  if (pode.erro) return pode;
  const codigo = novoCodigo();
  // o código novo substitui o anterior, e o desafio ganha o prazo do código
  const r = await consulta(
    `UPDATE mfa_desafio SET metodo = $2, codigo_hash = $3, enviado_em = now(), envios = envios + 1,
            expira_em = GREATEST(expira_em, now() + make_interval(mins => $4))
      WHERE token_hash = $1 AND envios = $5 AND usado_em IS NULL`, [hash(token), canal, hashDoCodigo(token, codigo), MINUTOS_DO_TELEFONE, d.envios]);
  if (!r.rowCount) return { erro: 'espere' };
  const saiu = await mandaCodigo(canal, d.telefone, codigo, { casaId: d.casa_id, envia }).catch(() => false);
  if (!saiu) return { erro: 'falhou' };
  return { ok: true, final: finalDoTelefone(d.telefone) };
}

/** Senha certa sem app: o desafio com o código no WhatsApp, já mandado. */
export async function desafioPeloTelefone(pessoaId, casaId, { envia = null } = {}) {
  const desafio = await criaDesafio(pessoaId, casaId);
  const r = await mandaCodigoDoDesafio(desafio, { envia });
  return { desafio, metodo: 'whatsapp', final: r.final ?? null, erroDoEnvio: r.erro ?? null };
}

/** O código (do app ou da mensagem) para o desafio: abre a sessão, ou diz o motivo. */
export async function resolveDesafio(token, codigo, aparelho) {
  const d = (await consulta(
    `UPDATE mfa_desafio SET tentativas = tentativas + 1 WHERE token_hash = $1 AND expira_em > now() AND usado_em IS NULL
     RETURNING pessoa_id, casa_id, tentativas, metodo, codigo_hash`, [hash(token)])).rows[0];
  if (!d) return { motivo: 'expirado' };
  if (d.tentativas > MAX_TENTATIVAS) return { motivo: 'expirado' };
  let passo = null;
  if (d.metodo === 'app') {
    const s = await segredoDe(d.pessoa_id);
    passo = s?.segredo ? confere(s.segredo, codigo, { ultimoPasso: s.ultimo }) : null;
    if (passo === null) return { motivo: 'errado', restam: MAX_TENTATIVAS - d.tentativas, metodo: d.metodo };
  } else if (!codigoConfere(token, codigo, d.codigo_hash)) return { motivo: 'errado', restam: MAX_TENTATIVAS - d.tentativas, metodo: d.metodo };
  const usou = await consulta('UPDATE mfa_desafio SET usado_em = now() WHERE token_hash = $1 AND usado_em IS NULL', [hash(token)]);
  if (!usou.rowCount) return { motivo: 'expirado' };
  if (passo !== null) await consulta('UPDATE pessoa SET mfa_ultimo_passo = $2 WHERE id = $1', [d.pessoa_id, passo]);
  return { ok: true, ...(await abreSessao(d.casa_id, d.pessoa_id, aparelho, 'senha')) };
}

/** Para a tela: o método do desafio e o final do telefone. */
export async function infoDoDesafio(token) {
  const d = (await consulta(
    `SELECT d.metodo, p.telefone FROM mfa_desafio d JOIN pessoa p ON p.id = d.pessoa_id
      WHERE d.token_hash = $1 AND d.expira_em > now() AND d.usado_em IS NULL`, [hash(String(token ?? ''))])).rows[0];
  return d ? { metodo: d.metodo, final: finalDoTelefone(d.telefone) } : null;
}
