/**
 * Avisos do sistema ao dono (nota autorizada ou rejeitada, caixa fechado,
 * orçamento respondido…): sempre no painel; no WhatsApp só conforme a
 * preferência da empresa (casa.avisos_whatsapp):
 *   · todos        — como era antes;
 *   · importantes  — padrão: só o que pede ação (nota rejeitada, nota que não
 *                    saiu sozinha, orçamento aprovado);
 *   · nenhum       — só no painel.
 * Cada mensagem do bot é cobrada pela Meta; um aviso por venda (NFC-e
 * autorizada) eram ~650 mensagens/mês numa loja normal.
 */
import { consulta } from './banco.js';

export const PREFERENCIAS = {
  importantes: 'Só o que pede ação (recomendado)',
  todos: 'Todos os avisos',
  nenhum: 'Nenhum — só no painel',
};

/** Vai ao WhatsApp? Pura (o teste chama direto). */
export const vaiProWhatsapp = (preferencia, importante) => preferencia === 'todos' || (preferencia !== 'nenhum' && !!importante);

/**
 * Registra o aviso e diz se ele deve ir ao WhatsApp. `a` = { tipo, texto, link, importante }.
 * Devolve { id, whatsapp }.
 */
export async function registraAviso(casaId, { tipo = 'geral', texto, link = null, importante = true }) {
  const pref = (await consulta('SELECT avisos_whatsapp FROM casa WHERE id = $1', [casaId])).rows[0]?.avisos_whatsapp ?? 'importantes';
  const whatsapp = vaiProWhatsapp(pref, importante);
  const r = await consulta(
    'INSERT INTO aviso (casa_id, tipo, texto, link, importante, whatsapp) VALUES ($1, $2, $3, $4, $5, $6) RETURNING id',
    [casaId, String(tipo).slice(0, 40), String(texto ?? '').slice(0, 2000), link ? String(link).slice(0, 300) : null, !!importante, whatsapp]);
  return { id: r.rows[0].id, whatsapp };
}

export async function avisosRecentes(casaId, limite = 10) {
  return (await consulta(
    `SELECT id, tipo, texto, link, importante, criado_em, lido_em FROM aviso WHERE casa_id = $1 ORDER BY criado_em DESC LIMIT $2`, [casaId, limite])).rows;
}
export async function naoLidos(casaId) {
  return (await consulta('SELECT count(*)::int AS n FROM aviso WHERE casa_id = $1 AND lido_em IS NULL', [casaId])).rows[0].n;
}
export async function marcaLidos(casaId) {
  await consulta('UPDATE aviso SET lido_em = now() WHERE casa_id = $1 AND lido_em IS NULL', [casaId]);
}
export async function preferenciaDeAvisos(casaId) {
  return (await consulta('SELECT avisos_whatsapp FROM casa WHERE id = $1', [casaId])).rows[0]?.avisos_whatsapp ?? 'importantes';
}
export async function salvaPreferenciaDeAvisos(casaId, valor) {
  if (!PREFERENCIAS[valor]) return { erro: 'Escolha uma opção.' };
  await consulta('UPDATE casa SET avisos_whatsapp = $2 WHERE id = $1', [casaId, valor]);
  return { ok: true };
}
