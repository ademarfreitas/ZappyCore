/**
 * Que dia é hoje — para o usuário, não para o servidor.
 *
 * O Cloud Run roda em UTC e quem usa está no Brasil. Entre 21h e meia-noite
 * as duas datas são diferentes, e uma venda da noite entraria com a data de
 * amanhã: sairia do relatório do mês certo e cairia no mês seguinte.
 */
export const FUSO = process.env.FUSO ?? 'America/Sao_Paulo';

/** 'AAAA-MM-DD' no fuso do usuário. */
export function hoje(quando = new Date()) {
  // en-CA formata como AAAA-MM-DD, que é o que o Postgres espera
  return quando.toLocaleDateString('en-CA', { timeZone: FUSO });
}

/** Hora do dia no fuso do usuário, para lembretes. */
export function hora(quando = new Date()) {
  return Number(quando.toLocaleString('en-GB', { timeZone: FUSO, hour: '2-digit', hour12: false }));
}
