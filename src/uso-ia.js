/**
 * Cota de leitura por mês (fotos e áudios) e o custo real de cada conta.
 * A cota é conferida ANTES de chamar o modelo; a contagem, depois de chamar
 * (chamada feita é custo, mesmo que a foto não fosse nota).
 */
import { consulta } from './banco.js';

const mesDe = (hoje) => `${hoje.slice(0, 7)}-01`;

export async function usoDoMes(casaId, hoje) {
  const r = await consulta('SELECT fotos, audios, perguntas FROM uso_ia WHERE casa_id = $1 AND mes = $2', [casaId, mesDe(hoje)]);
  return { fotos: r.rows[0]?.fotos ?? 0, audios: r.rows[0]?.audios ?? 0, perguntas: r.rows[0]?.perguntas ?? 0 };
}

export async function contaUso(casaId, hoje, { fotos = 0, audios = 0, segundos = 0, entrada = 0, saida = 0, perguntas = 0 }) {
  await consulta(
    `INSERT INTO uso_ia (casa_id, mes, fotos, audios, segundos_audio, tokens_entrada, tokens_saida, perguntas)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     ON CONFLICT (casa_id, mes) DO UPDATE SET
       perguntas = uso_ia.perguntas + EXCLUDED.perguntas,
       fotos = uso_ia.fotos + EXCLUDED.fotos,
       audios = uso_ia.audios + EXCLUDED.audios,
       segundos_audio = uso_ia.segundos_audio + EXCLUDED.segundos_audio,
       tokens_entrada = uso_ia.tokens_entrada + EXCLUDED.tokens_entrada,
       tokens_saida = uso_ia.tokens_saida + EXCLUDED.tokens_saida`,
    [casaId, mesDe(hoje), fotos, audios, Math.round(segundos), entrada, saida, perguntas]);
}

/**
 * Tokens de uma resposta da API, somando as tentativas cobradas (fallback de
 * recusa incluído — `usage.iterations` é a fonte da verdade quando existe).
 */
export function tokensDe(uso) {
  if (!uso) return { entrada: 0, saida: 0 };
  const it = Array.isArray(uso.iterations) && uso.iterations.length ? uso.iterations : [uso];
  return it.reduce((s, u) => ({
    entrada: s.entrada + (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0),
    saida: s.saida + (u.output_tokens ?? 0),
  }), { entrada: 0, saida: 0 });
}
