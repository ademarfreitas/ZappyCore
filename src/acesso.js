/**
 * Entrada no painel sem senha: link mágico pelo WhatsApp.
 *
 * Regras, todas verificadas em teste:
 *   uso único · validade de 10 minutos · preso ao telefone que pediu ·
 *   token guardado só como hash · sessão de 7 dias com "sair de todos".
 */
import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import { consulta } from './banco.js';

const MINUTOS_DO_LINK = 10;
const DIAS_DA_SESSAO = 7;

const hash = (t) => createHash('sha256').update(t).digest('hex');
const novoToken = () => randomBytes(32).toString('base64url');

export function igualSeguro(a, b) {
  const x = Buffer.from(String(a ?? ''), 'utf8');
  const y = Buffer.from(String(b ?? ''), 'utf8');
  if (x.length !== y.length) return false;
  return timingSafeEqual(x, y);
}

/** Cria o link e devolve o token cru — que só deve viajar na mensagem. */
export async function criaLink({ casaId, pessoaId, telefone }) {
  const token = novoToken();
  await consulta(
    `INSERT INTO link_magico (casa_id, pessoa_id, token_hash, telefone, expira_em)
     VALUES ($1, $2, $3, $4, now() + interval '${MINUTOS_DO_LINK} minutes')`,
    [casaId, pessoaId, hash(token), telefone],
  );
  return { token, minutos: MINUTOS_DO_LINK };
}

/**
 * Consome o link e abre a sessão. Devolve null para qualquer recusa — sem dizer
 * qual foi o motivo, para não virar oráculo de token válido.
 *
 * O UPDATE ... WHERE usado_em IS NULL é o que garante uso único mesmo com dois
 * cliques ao mesmo tempo: o segundo não encontra linha.
 */
export async function entraComLink(token, aparelho) {
  if (!token) return null;

  const r = await consulta(
    `UPDATE link_magico SET usado_em = now()
      WHERE token_hash = $1 AND usado_em IS NULL AND expira_em > now()
      RETURNING casa_id, pessoa_id`,
    [hash(token)],
  );
  if (r.rowCount === 0) return null;

  const { casa_id, pessoa_id } = r.rows[0];
  return abreSessao(casa_id, pessoa_id, aparelho);
}

/** Abre a sessão de 7 dias. Usada pelo link mágico e pelo código de acesso. */
export async function abreSessao(casaId, pessoaId, aparelho, origem = 'link', donoPessoaId = null) {
  const sessao = novoToken();
  await consulta(
    `INSERT INTO sessao (casa_id, pessoa_id, token_hash, aparelho, origem, dono_pessoa_id, expira_em)
     VALUES ($1, $2, $3, $4, $5, $6, now() + interval '${DIAS_DA_SESSAO} days')`,
    [casaId, pessoaId, hash(sessao), (aparelho ?? '').slice(0, 120), origem === 'senha' ? 'senha' : 'link', donoPessoaId],
  );
  return { sessao, casaId, pessoaId };
}

/** Quem é o dono desta sessão, ou null. */
export async function leSessao(token) {
  if (!token) return null;
  const r = await consulta(
    `SELECT s.casa_id, s.pessoa_id, s.dono_pessoa_id, (s.origem = 'link' AND s.criada_em > now() - interval '15 minutes') AS recuperacao, p.nome, c.negocio_nome, c.mei, c.teto_anual, c.demo
       FROM sessao s
       JOIN pessoa p ON p.id = s.pessoa_id
       JOIN casa c   ON c.id = s.casa_id
      WHERE s.token_hash = $1 AND s.encerrada_em IS NULL AND s.expira_em > now()`,
    [hash(token)],
  );
  if (r.rowCount === 0) return null;
  const x = r.rows[0];
  return {
    casaId: x.casa_id,
    pessoaId: x.pessoa_id,
    // entrou agora pelo link do WhatsApp: pode criar/trocar a senha sem a atual
    recuperacao: !!x.recuperacao,
    // entrou nesta empresa trocando de empresa (multiempresa): quem é o dono que trocou
    donoPessoaId: x.dono_pessoa_id ?? null,
    nome: x.nome,
    negocio: x.negocio_nome,
    mei: x.mei,
    tetoAnual: Number(x.teto_anual ?? 81000),
    // a empresa de demonstração do site (demo.js): só para ver
    demo: !!x.demo,
  };
}

export async function encerraSessao(token) {
  if (!token) return;
  await consulta(
    'UPDATE sessao SET encerrada_em = now() WHERE token_hash = $1 AND encerrada_em IS NULL',
    [hash(token)],
  );
}

/** "Sair de todos os aparelhos" — depois de perder o celular, por exemplo. */
export async function encerraTodas(pessoaId) {
  const r = await consulta(
    'UPDATE sessao SET encerrada_em = now() WHERE pessoa_id = $1 AND encerrada_em IS NULL',
    [pessoaId],
  );
  return r.rowCount;
}

export async function limpaAcessos() {
  await consulta("DELETE FROM link_magico WHERE expira_em < now() - interval '1 day'");
  await consulta("DELETE FROM sessao WHERE expira_em < now() - interval '7 days'");
}

/** Lê um cookie do cabeçalho, sem depender de biblioteca. */
export function cookie(cabecalho, nome) {
  for (const parte of String(cabecalho ?? '').split(';')) {
    const i = parte.indexOf('=');
    if (i < 0) continue;
    if (parte.slice(0, i).trim() === nome) return decodeURIComponent(parte.slice(i + 1).trim());
  }
  return null;
}

export const COOKIE = 'sessao';

export function cookieDeSessao(valor, dias = DIAS_DA_SESSAO) {
  const idade = dias * 24 * 60 * 60;
  return `${COOKIE}=${encodeURIComponent(valor)}; Path=/; Max-Age=${idade}; HttpOnly; Secure; SameSite=Lax`;
}

export const cookieVazio = () =>
  `${COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`;
