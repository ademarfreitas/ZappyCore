/**
 * Os escopos do vínculo entre uma empresa e um escritório: a lista é FECHADA
 * (a migração 077 repete a regra num CHECK). O que o escritório pode fazer
 * nesta empresa:
 *
 *   ver     a carteira e a tela do mês;
 *   pacote  o ZIP do mês e o relatório do MEI;
 *   mapa    trocar o plano de contas;
 *   fechar  fechar o mês.
 *
 * Reabrir um mês e qualquer dado fora do módulo contador nunca entram.
 */
export const ESCOPOS = Object.freeze(['ver', 'pacote', 'mapa', 'fechar']);
/** O que um vínculo novo leva se ninguém escolher. */
export const ESCOPOS_PADRAO = Object.freeze(['ver', 'pacote']);
export const escopoValido = (e) => ESCOPOS.includes(e);
/** Normaliza uma lista vinda de formulário: só escopos válidos, sem repetição, na ordem de ESCOPOS. */
export const normalizaEscopos = (lista) => ESCOPOS.filter((e) => [].concat(lista ?? []).includes(e));
