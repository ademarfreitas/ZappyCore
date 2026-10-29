/**
 * Mensagens no WhatsApp por mês, por empresa — o limite do plano (o Essencial
 * tem 50; os Empresa+ não têm limite). Conta cada mensagem que a empresa manda
 * ao bot (texto, áudio, foto). Passou do limite: o bot avisa UMA vez por dia e
 * fica quieto (cada resposta é cobrada pela Meta); o site continua normal.
 *
 * Nunca trava o caminho de volta: "planos" (para mudar de plano), "senha"
 * (para entrar no site) e os direitos de dados (exportar, apagar) passam.
 */
import { consulta } from './banco.js';

export const SEMPRE_LIBERADO = /^\s*(planos?|meu plano|assinar|senha|minha senha|esqueci (a |minha )?senha|exportar( meus dados)?|apagar( meus dados| tudo| minha conta)?|privacidade|sair)\s*[.!?]*\s*$/i;

/** Conta a mensagem e diz se passou do limite (e se é a hora de avisar). */
export async function contaNoPlano(casaId, mes, limite, hoje) {
  if (!Number.isFinite(limite)) return { acima: false };
  const r = (await consulta(
    `INSERT INTO uso_whatsapp (casa_id, mes, mensagens) VALUES ($1, $2, 1)
     ON CONFLICT (casa_id, mes) DO UPDATE SET mensagens = uso_whatsapp.mensagens + 1
     RETURNING mensagens, avisado_em::text AS avisado_em`, [casaId, mes])).rows[0];
  if (r.mensagens <= limite) return { acima: false, usadas: r.mensagens, restam: limite - r.mensagens };
  const avisar = r.avisado_em !== hoje;
  if (avisar) await consulta('UPDATE uso_whatsapp SET avisado_em = $3 WHERE casa_id = $1 AND mes = $2', [casaId, mes, hoje]);
  return { acima: true, avisar, usadas: r.mensagens };
}

/**
 * Avisar hoje? Marca na linha do mês (cria se não existir): o aviso do uso
 * justo, como o do limite, sai uma vez por dia.
 */
export async function avisaHoje(casaId, mes, hoje) {
  const r = await consulta(
    `INSERT INTO uso_whatsapp (casa_id, mes, mensagens, avisado_em) VALUES ($1, $2, 0, $3)
     ON CONFLICT (casa_id, mes) DO UPDATE SET avisado_em = $3 WHERE uso_whatsapp.avisado_em IS DISTINCT FROM $3
     RETURNING casa_id`, [casaId, mes, hoje]);
  return r.rowCount > 0;
}

/** O aviso de quem passou do uso justo (envios.js → usoJusto). Pura. */
export function textoDoUsoJusto(appUrl = '') {
  return '📵 Este mês o WhatsApp da sua empresa passou do uso justo do plano.\n\n' +
    `O sistema continua completo no computador e no celular${appUrl ? ` (${appUrl})` : ''}, e o WhatsApp volta no dia 1º. ` +
    'Se o seu negócio precisa de mais, mande _pedido:_ e conte para a gente.';
}

export async function usoNoMes(casaId, mes) {
  return (await consulta('SELECT mensagens FROM uso_whatsapp WHERE casa_id = $1 AND mes = $2', [casaId, mes])).rows[0]?.mensagens ?? 0;
}

export function textoDoLimite(limite, plano, appUrl = '') {
  return `📵 Este mês a sua empresa já usou as *${limite} mensagens* do WhatsApp do plano ${plano.nome}.\n\n` +
    `O sistema continua completo no computador e no celular${appUrl ? ` (${appUrl})` : ''}. ` +
    'No Empresa+ o WhatsApp não tem limite — mande _planos_ para mudar. O contador zera no dia 1º.';
}
