/**
 * Os escopos do vínculo entre uma empresa e um escritório: a lista é FECHADA
 * (as migrações 077 e 079 repetem a regra num CHECK). O que o escritório pode
 * fazer nesta empresa:
 *
 *   ver     a carteira e a tela do mês;
 *   pacote  o ZIP do mês (financeiro, lançamentos, arquivos para o sistema
 *           contábil, notas) e o relatório do MEI;
 *   fiscal  só as notas: XML de saída e de entrada e a conferência fiscal;
 *   mapa    trocar o plano de contas;
 *   fechar  fechar o mês.
 *
 * Reabrir um mês e qualquer dado fora do módulo contador nunca entram.
 *
 * PERFIS: atalhos com nome que o dono entende ("Só fiscal", "Contábil",
 * "Completo"). Por baixo continuam sendo escopos; quem quiser marca um a um.
 */
export const ESCOPOS = Object.freeze(['ver', 'pacote', 'fiscal', 'mapa', 'fechar']);
/** O que um vínculo novo leva se ninguém escolher. */
export const ESCOPOS_PADRAO = Object.freeze(['ver', 'pacote']);
export const escopoValido = (e) => ESCOPOS.includes(e);
/** Normaliza uma lista vinda de formulário: só escopos válidos, sem repetição, na ordem de ESCOPOS. */
export const normalizaEscopos = (lista) => ESCOPOS.filter((e) => [].concat(lista ?? []).includes(e));

export const ROTULO_ESCOPO = Object.freeze({
  ver: 'ver os números do mês',
  pacote: 'baixar o pacote do mês (financeiro, lançamentos, arquivos para o sistema contábil) e o relatório do MEI',
  fiscal: 'baixar as notas fiscais (XML de saída e de entrada) e a conferência fiscal',
  mapa: 'trocar o plano de contas',
  fechar: 'fechar o mês',
});
export const rotuloDoEscopo = (e) => ROTULO_ESCOPO[e] ?? e;

export const PERFIS_DE_ACESSO = Object.freeze({
  fiscal: { nome: 'Só fiscal', explica: 'notas fiscais e conferência; vê os números do mês', escopos: Object.freeze(['ver', 'fiscal']) },
  contabil: { nome: 'Contábil', explica: 'pacote do mês, notas e plano de contas', escopos: Object.freeze(['ver', 'pacote', 'fiscal', 'mapa']) },
  completo: { nome: 'Completo', explica: 'tudo acima e fechar o mês', escopos: Object.freeze(['ver', 'pacote', 'fiscal', 'mapa', 'fechar']) },
});

/** O perfil cujos escopos são exatamente estes (ou null: personalizado). */
export function perfilDosEscopos(lista) {
  const e = normalizaEscopos(lista);
  for (const [k, p] of Object.entries(PERFIS_DE_ACESSO)) if (p.escopos.length === e.length && p.escopos.every((x) => e.includes(x))) return k;
  return null;
}

/**
 * Os escopos de um formulário: se veio um perfil conhecido, valem os dele; senão
 * as caixas marcadas. `f` é um URLSearchParams (campos "perfil" e "escopos").
 */
export function escoposDoFormulario(f) {
  const p = PERFIS_DE_ACESSO[String(f?.get?.('perfil') ?? '')];
  return p ? [...p.escopos] : (f?.getAll?.('escopos') ?? []);
}
