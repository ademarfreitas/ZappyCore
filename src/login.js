/**
 * Entrar pelo computador: número de WhatsApp ou e-mail, e um código de 6
 * dígitos que chega no WhatsApp e vale 5 minutos.
 *
 * Regras (todas em teste):
 *   · o código é guardado só como hash, amarrado à linha (id + código);
 *   · uso único, 5 minutos, 5 tentativas erradas queimam;
 *   · pedir código nunca diz se o número existe — a tela é a mesma;
 *   · no máximo 3 pedidos em 15 minutos por pessoa;
 *   · quem entra tem a MESMA sessão do link mágico (7 dias, "sair de todos").
 *
 * O link mágico do WhatsApp continua valendo: este é o caminho de quem já
 * está no computador.
 */
import { createHash, randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { consulta } from './banco.js';
import { abreSessao } from './acesso.js';
import { nacional, variacoes } from './telefone.js';

export const MINUTOS_DO_CODIGO = 5;
const MAX_TENTATIVAS = 5;
const MAX_PEDIDOS = 3;
const JANELA_PEDIDOS_MIN = 15;

const hash = (id, codigo) => createHash('sha256').update(`${id}:${codigo}`).digest('hex');
const so = (t) => String(t ?? '').replace(/\D/g, '');

/** Sorteia 6 dígitos, sem viés (randomInt é uniforme). */
export const novoCodigo = () => String(randomInt(0, 1_000_000)).padStart(6, '0');

/**
 * O que a pessoa digitou: e-mail ou telefone. Devolve `{ tipo, valor }` ou
 * null. Telefone aceita com ou sem +55, com ou sem o nono dígito, com
 * espaços, parênteses e traços.
 */
export function identificador(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return null;
  if (t.includes('@')) {
    const email = t.toLowerCase();
    // simples de propósito: quem valida de verdade é o código que chega
    return /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/.test(email) && email.length <= 120
      ? { tipo: 'email', valor: email } : null;
  }
  const n = nacional(t);
  return n ? { tipo: 'telefone', valor: n } : null;
}

// a regra do nono dígito mora em telefone.js — uma cópia só

/** A pessoa dona daquele telefone ou e-mail, ou null. */
export async function quemE(id) {
  if (!id) return null;
  if (id.tipo === 'email') {
    const r = await consulta(
      'SELECT p.id, p.casa_id, p.nome, p.telefone FROM pessoa p WHERE lower(p.email) = $1 LIMIT 1', [id.valor]);
    return r.rows[0] ?? null;
  }
  const r = await consulta(
    `SELECT p.id, p.casa_id, p.nome, p.telefone FROM pessoa p
      WHERE regexp_replace(p.telefone, '\\D', '', 'g') LIKE ANY ($1::text[]) LIMIT 1`,
    [variacoes(id.valor).map((v) => `%${v}`)]);
  return r.rows[0] ?? null;
}

/** "…4339" e "ana***@gmail.com": a tela confirma para onde foi, sem expor o dado. */
export function mascara(pessoa, id) {
  if (!pessoa) return null;
  const tel = so(pessoa.telefone);
  return { whatsapp: `…${tel.slice(-4)}`, porEmail: id?.tipo === 'email' };
}

/**
 * Pede o código. Devolve sempre o mesmo formato, ache ou não a pessoa — quem
 * está de fora não descobre se o número está cadastrado. `codigo` só vem
 * preenchido quando há mesmo para quem mandar (o servidor manda no WhatsApp).
 */
export async function pedeCodigo(texto) {
  const id = identificador(texto);
  if (!id) return { valido: false };
  const pessoa = await quemE(id);
  if (!pessoa) return { valido: true, id: null, pessoa: null, codigo: null };

  const recentes = Number((await consulta(
    `SELECT count(*) AS n FROM codigo_acesso
      WHERE pessoa_id = $1 AND criado_em > now() - make_interval(mins => $2)`,
    [pessoa.id, JANELA_PEDIDOS_MIN])).rows[0].n);
  if (recentes >= MAX_PEDIDOS) {
    console.warn('pedidos de código acima do limite');
    return { valido: true, id: null, pessoa, codigo: null, demais: true };
  }

  const linha = randomUUID();
  const codigo = novoCodigo();
  await consulta(
    `INSERT INTO codigo_acesso (id, casa_id, pessoa_id, codigo_hash, destino, expira_em)
     VALUES ($1, $2, $3, $4, $5, now() + make_interval(mins => $6))`,
    [linha, pessoa.casa_id, pessoa.id, hash(linha, codigo), id.tipo, MINUTOS_DO_CODIGO]);
  return { valido: true, id: linha, pessoa, codigo, minutos: MINUTOS_DO_CODIGO };
}

export async function marcaEnviado(id) {
  if (id) await consulta('UPDATE codigo_acesso SET enviado = true WHERE id = $1', [id]);
}

const igual = (a, b) => {
  const x = Buffer.from(String(a ?? ''), 'utf8');
  const y = Buffer.from(String(b ?? ''), 'utf8');
  return x.length === y.length && timingSafeEqual(x, y);
};

/**
 * Confere o código e abre a sessão. Motivos: `invalido` (errado, expirado,
 * já usado ou id inventado) e `queimado` (errou 5 vezes).
 *
 * A tentativa é contada ANTES de comparar: quem tenta na força bruta gasta as
 * cinco do mesmo jeito.
 */
export async function confereCodigo(id, codigo, aparelho) {
  const limpo = so(codigo);
  if (!/^[0-9a-f-]{36}$/i.test(String(id ?? '')) || limpo.length !== 6) return { ok: false, motivo: 'invalido' };
  const r = await consulta(
    `UPDATE codigo_acesso SET tentativas = tentativas + 1
      WHERE id = $1 AND usado_em IS NULL AND expira_em > now() AND tentativas < $2
      RETURNING casa_id, pessoa_id, codigo_hash, tentativas`,
    [id, MAX_TENTATIVAS]);
  if (r.rowCount === 0) return { ok: false, motivo: 'invalido' };
  const linha = r.rows[0];
  if (!igual(linha.codigo_hash, hash(id, limpo))) {
    const restam = MAX_TENTATIVAS - linha.tentativas;
    return { ok: false, motivo: restam > 0 ? 'errado' : 'queimado', restam: Math.max(0, restam) };
  }
  // uso único: quem chegar depois não acha a linha
  const usou = await consulta(
    'UPDATE codigo_acesso SET usado_em = now() WHERE id = $1 AND usado_em IS NULL RETURNING id', [id]);
  if (usou.rowCount === 0) return { ok: false, motivo: 'invalido' };
  const s = await abreSessao(linha.casa_id, linha.pessoa_id, aparelho);
  return { ok: true, ...s };
}

/** Guarda o e-mail de quem já tem conta ("meu email é ana@x.com" no WhatsApp). */
export async function guardaEmail(pessoaId, email) {
  const id = identificador(email);
  if (!id || id.tipo !== 'email') return { ok: false, motivo: 'invalido' };
  try {
    await consulta('UPDATE pessoa SET email = $2 WHERE id = $1', [pessoaId, id.valor]);
    return { ok: true, email: id.valor };
  } catch (erro) {
    if (erro?.code === '23505') return { ok: false, motivo: 'ja_usado' };
    throw erro;
  }
}

export async function limpaCodigos() {
  await consulta("DELETE FROM codigo_acesso WHERE expira_em < now() - interval '1 day'");
}
