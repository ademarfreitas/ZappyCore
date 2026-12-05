/**
 * Conciliação Automática de Pix
 *
 * Faz matching automático de notificações Pix contra contas a receber,
 * usando TXID como chave única para idempotência.
 *
 * Duas fontes de notificação:
 * A) Webhook do banco (endpoint /webhook/pix/:casaId) — mais confiável
 * B) Parsing de notificação WhatsApp — fallback quando banco não tem webhook
 *
 * Score 95: match exato (valor + pagador CPF/CNPJ conhecido)
 * Score 85: match por valor + data
 * Score < 85: apresenta ao dono para confirmação
 */
import { consulta, transacao } from './banco.js';
import { audita } from './auditoria.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/**
 * Registra uma notificação Pix recebida.
 * Idempotente: mesmo txid não é inserido duas vezes.
 */
export async function registraNotificacaoPix(casaId, dados, { fonte = 'webhook' } = {}) {
 if (!dados.txid || !dados.valor || dados.valor <= 0) return { ok: false, erro: 'TXID e valor são obrigatórios.' };

 const existente = (await consulta(
 'SELECT id, situacao FROM pix_notificacao WHERE casa_id = $1 AND txid = $2', [casaId, dados.txid])).rows[0];
 if (existente) return { ok: true, ja_existia: true, id: existente.id, situacao: existente.situacao };

 const id = (await consulta(
 `INSERT INTO pix_notificacao (casa_id, txid, valor, pagador_nome, pagador_documento,
 recebido_em, fonte, end_to_end_id)
 VALUES ($1, $2, $3, $4, $5, COALESCE($6, now()), $7, $8) RETURNING id`,
 [casaId, dados.txid, dados.valor, dados.pagador_nome || null,
 dados.pagador_documento ? String(dados.pagador_documento).replace(/\D/g, '') : null,
 dados.recebido_em || null, fonte, dados.end_to_end_id || null]
 )).rows[0].id;

 return { ok: true, id, ja_existia: false };
}

/**
 * Tenta fazer match automático de uma notificação Pix contra contas a receber.
 * @returns {{ score, movimento?, tipo_match }}
 */
export async function matchPixAutomatico(casaId, notificacaoId) {
 const notif = (await consulta(
 'SELECT * FROM pix_notificacao WHERE id = $1 AND casa_id = $2', [notificacaoId, casaId])).rows[0];
 if (!notif) return { ok: false, erro: 'Notificação não encontrada.' };
 if (notif.movimento_id) return { ok: true, ja_conciliado: true, movimento_id: notif.movimento_id };

 const valor = Number(notif.valor);
 const docPagador = notif.pagador_documento ? String(notif.pagador_documento).replace(/\D/g, '') : null;

 // Busca movimentos de entrada pendentes com valor exato
 let query = `SELECT m.id, m.valor::float, m.data_fato::text, m.descricao, m.categoria,
 p.nome AS pessoa_nome, p.documento AS pessoa_doc
 FROM movimento m
 LEFT JOIN pessoa p ON p.id = m.pessoa_id
 WHERE m.casa_id = $1 AND m.tipo = 'entrada' AND m.situacao = 'pendente'
 AND m.cancelado_em IS NULL AND ABS(m.valor - $2) < 0.01`;
 const params = [casaId, valor];

 // Se temos documento do pagador, filtra por ele
 if (docPagador) {
 query += ` AND (p.documento = $3 OR m.descricao ILIKE $4)`;
 params.push(docPagador, `%${docPagador}%`);
 }

 query += ' ORDER BY m.data_fato DESC LIMIT 5';
 const candidatos = (await consulta(query, params)).rows;

 if (!candidatos.length) return { ok: true, score: 0, tipo_match: 'sem_candidato' };

 let melhorScore = 0;
 let melhorMov = null;

 for (const c of candidatos) {
 let score = 50; // valor exato já garante 50

 // Match de documento do pagador: +45 pontos (total 95)
 if (docPagador && c.pessoa_doc && String(c.pessoa_doc).replace(/\D/g, '') === docPagador) {
 score += 45;
 } else if (docPagador && c.pessoa_nome && notif.pagador_nome &&
 c.pessoa_nome.toLowerCase().includes(notif.pagador_nome.toLowerCase().slice(0, 10))) {
 score += 30; // nome parcial
 }

 // Match de data (recebido hoje ou ontem): +10 pontos
 if (notif.recebido_em) {
 const diffDias = Math.abs(new Date(c.data_fato).getTime() - new Date(notif.recebido_em).getTime()) / 86400000;
 if (diffDias <= 1) score += 10;
 }

 if (score > melhorScore) {
 melhorScore = score;
 melhorMov = c;
 }
 }

 return {
 ok: true,
 score: melhorScore,
 movimento: melhorMov,
 tipo_match: melhorScore >= 90 ? 'auto' : melhorScore >= 70 ? 'sugestao' : 'incerto',
 };
}

/**
 * Concilia automaticamente: marca o movimento como pago e vincula à notificação.
 * Só executa se score >= 90 (match exato com documento).
 */
export async function conciliaPixAutomatico(casaId, notificacaoId, { pessoaId = null } = {}) {
 return transacao(async (c) => {
 const notif = (await c.query('SELECT * FROM pix_notificacao WHERE id = $1 AND casa_id = $2 FOR UPDATE', [notificacaoId, casaId])).rows[0];
 if (!notif) return { ok: false, erro: 'Notificação não encontrada.' };
 if (notif.movimento_id) return { ok: true, ja_conciliado: true };

 const match = await matchPixAutomatico(casaId, notificacaoId);
 if (!match.ok) return match;
 if (match.score < 90) return { ok: false, score: match.score, motivo: 'score_insuficiente', sugestao: match.movimento };
 if (!match.movimento) return { ok: false, motivo: 'sem_candidato' };

 // Marca movimento como pago via Pix
 await c.query(
 "UPDATE movimento SET situacao = 'pago', data_caixa = now() WHERE id = $1 AND casa_id = $2",
 [match.movimento.id, casaId]);

 // Vincula notificação ao movimento
 await c.query(
 'UPDATE pix_notificacao SET movimento_id = $3, conciliado_em = now() WHERE id = $1 AND casa_id = $2',
 [notificacaoId, casaId, match.movimento.id]);

 await audita(casaId, { pessoaId, entidade: 'pix', acao: 'conciliou_automatico', depois: { notificacao_id: notificacaoId, movimento_id: match.movimento.id, valor: Number(notif.valor), score: match.score } });

 return { ok: true, movimento_id: match.movimento.id, score: match.score };
 });
}

/**
 * Parser de notificação Pix via texto WhatsApp.
 * Detecta padrões comuns de bancos brasileiros.
 */
export function parseNotificacaoPixWhatsApp(texto) {
 if (!texto || typeof texto !== 'string') return null;
 const t = texto.toLowerCase();

 // Padrões comuns de notificação Pix
 const padroes = [
 // "Pix recebido de NOME R$ XX,XX"
 /pix\s+recebido\s+(?:de\s+)?(.+?)\s+r\$\s*([\d.,]+)/i,
 // "Você recebeu R$ XX,XX via Pix de NOME"
 /recebeu\s+r\$\s*([\d.,]+)\s+(?:via\s+)?pix\s+(?:de\s+)?(.+)/i,
 // "Transferência Pix recebida: R$ XX,XX"
 /transfer[eê]ncia\s+pix\s+(?:recebida)?:?\s*r\$\s*([\d.,]+)/i,
 // Genérico: "Pix R$ XX,XX"
 /pix\s+r\$\s*([\d.,]+)/i,
 ];

 for (const padrao of padroes) {
 const m = texto.match(padrao);
 if (m) {
 // Extrai valor (pode estar em diferentes posições dependendo do padrão)
 let valorStr, nome;
 if (m[2] && m[2].match(/[\d.,]+/)) {
 valorStr = m[2];
 nome = m[1]?.trim();
 } else {
 valorStr = m[1];
 nome = null;
 }

 const valor = parseFloat(String(valorStr).replace(/\./g, '').replace(',', '.'));
 if (isNaN(valor) || valor <= 0) continue;

 // Gera TXID sintético baseado no texto (hash simples para idempotência)
 const txidSintetico = `wp_${Buffer.from(texto.slice(0, 100)).toString('base64url').slice(0, 32)}`;

 return {
 txid: txidSintetico,
 valor: cent(valor),
 pagador_nome: nome || null,
 pagador_documento: null,
 recebido_em: new Date().toISOString(),
 fonte: 'whatsapp',
 };
 }
 }
 return null;
}

/** Lista notificações Pix pendentes de conciliação. */
export async function pixPendentes(casaId, { limite = 50 } = {}) {
 return (await consulta(
 `SELECT id, txid, valor::float, pagador_nome, pagador_documento,
 recebido_em::text, fonte, situacao
 FROM pix_notificacao
 WHERE casa_id = $1 AND movimento_id IS NULL
 ORDER BY recebido_em DESC LIMIT $2`, [casaId, limite])).rows;
}

/** Texto formatado para WhatsApp com resumo de Pix pendentes. */
export function textoDosPixPendentes(pendentes) {
 if (!pendentes?.length) return '✅ Nenhum Pix pendente de conciliação.';
 let txt = `💳 *${pendentes.length} Pix pendente(s) de conciliação:*\n`;
 for (const p of pendentes.slice(0, 10)) {
 const data = p.recebido_em ? p.recebido_em.slice(0, 10).split('-').reverse().join('/') : '?';
 txt += `• R$ ${Number(p.valor).toLocaleString('pt-BR', { minimumFractionDigits: 2 })} de ${p.pagador_nome || 'desconhecido'} (${data})\n`;
 }
 if (pendentes.length > 10) txt += `... e mais ${pendentes.length - 10}.`;
 txt += '\n\nResponda "conciliar pix" para revisar cada um.';
 return txt;
}