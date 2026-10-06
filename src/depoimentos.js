/**
 * Depoimentos do site: só de cliente de verdade, com o consentimento anotado
 * (como e quando a pessoa autorizou). Cadastrados no console; o site mostra os
 * publicados, e sem nenhum a seção não aparece — depoimento inventado é
 * propaganda enganosa (CDC, art. 37) e queima a confiança que ele deveria dar.
 */
import { consulta } from './banco.js';

const LIMITES = { nome: [2, 60], empresa: [0, 80], cidade: [0, 60], texto: [10, 400], consentimento: [3, 120] };

export function validaDepoimento(e) {
  const erros = {};
  const d = {};
  for (const [k, [min, max]] of Object.entries(LIMITES)) {
    const v = String(e[k] ?? '').replace(/\s+/g, ' ').trim();
    if (v.length < min) erros[k] = min ? (k === 'consentimento' ? 'Anote como a pessoa autorizou (ex.: "WhatsApp 27/09/2026").' : 'Obrigatório.') : null;
    else if (v.length > max) erros[k] = `Até ${max} caracteres.`;
    d[k] = v || null;
  }
  for (const k of Object.keys(erros)) if (!erros[k]) delete erros[k];
  d.publicado = e.publicado === '1';
  const ordem = Number(String(e.ordem ?? '0').trim() || 0);
  if (!Number.isInteger(ordem) || ordem < -999 || ordem > 999) erros.ordem = 'Número inteiro.';
  d.ordem = Number.isInteger(ordem) ? ordem : 0;
  return Object.keys(erros).length ? { erros } : { dados: d };
}

export async function listaDepoimentos() {
  return (await consulta('SELECT id, nome, empresa, cidade, texto, consentimento, publicado, ordem, criado_em FROM depoimento ORDER BY publicado DESC, ordem, criado_em DESC')).rows;
}

/** Para o site: os publicados, na ordem escolhida. */
export async function depoimentosPublicados(limite = 6) {
  return (await consulta('SELECT nome, empresa, cidade, texto FROM depoimento WHERE publicado ORDER BY ordem, criado_em DESC LIMIT $1', [limite])).rows;
}

export async function salvaDepoimento(e, id = null) {
  const v = validaDepoimento(e);
  if (v.erros) return v;
  const d = v.dados;
  const campos = [d.nome, d.empresa, d.cidade, d.texto, d.consentimento, d.publicado, d.ordem];
  if (id) {
    await consulta(`UPDATE depoimento SET nome = $2, empresa = $3, cidade = $4, texto = $5, consentimento = $6, publicado = $7, ordem = $8, atualizado_em = now()
                     WHERE id = $1`, [id, ...campos]);
  } else {
    await consulta('INSERT INTO depoimento (nome, empresa, cidade, texto, consentimento, publicado, ordem) VALUES ($1,$2,$3,$4,$5,$6,$7)', campos);
  }
  return { ok: true };
}

export const removeDepoimento = (id) => consulta('DELETE FROM depoimento WHERE id = $1', [id]);
