/**
 * O gateway: o ÚNICO arquivo do ambiente do contador que chama os módulos que
 * leem ou gravam dado de empresa (fechamento do mês, pacote, plano de contas).
 * Cada função recebe o SELO de autoriza.js, nunca um casaId cru, e LANÇA se o
 * selo não for de verdade ou não tiver o escopo da função.
 *
 * Fail-closed: a trilha (trilha.js) é gravada ANTES de o dado sair; se não
 * gravar, a função lança TrilhaIndisponivel e nada é entregue.
 *
 * Um teste estático (escritorio-autoriza-banco.test.mjs) falha se qualquer
 * outro arquivo de src/escritorio/ importar esses módulos.
 */
import { consulta } from '../banco.js';
import { fechamentoDoMes } from '../contabil/apuracao.js';
import { pacoteDoMes } from '../contabil/pacote.js';
import { mapaDaCasa, salvaMapa } from '../contabil/mapa.js';
import { checklistDoMes, mesEstaFechado, fechaMes } from '../fechamento.js';
import { ehSelado } from './autoriza.js';
import { registraTrilha } from './trilha.js';

export class TrilhaIndisponivel extends Error {
  constructor(causa) { super('trilha de acesso indisponível: nada foi entregue'); this.name = 'TrilhaIndisponivel'; this.causa = causa; }
}

function exige(sel, escopo) {
  if (!ehSelado(sel)) throw new Error('acesso sem autorização: o gateway só aceita o selo de autoriza()');
  if (sel.escopo !== escopo) throw new Error(`o selo é de "${sel.escopo}", a operação pede "${escopo}"`);
}

async function trilha(sel, acao, mes = null) {
  try {
    await registraTrilha({ escritorioId: sel.escritorioId, usuarioId: sel.usuarioId, usuarioNome: sel.usuarioNome, casaId: sel.casaId, vinculoId: sel.vinculoId, acao, mes, ipHash: sel.ipHash, aparelho: sel.aparelho });
  } catch (e) {
    throw new TrilhaIndisponivel(e);
  }
}

/** O nome e o CNPJ da empresa (para o título da tela). Escopo ver. */
export async function identificacao(sel) {
  exige(sel, 'ver');
  await trilha(sel, 'ver_mes');
  return (await consulta('SELECT negocio_nome AS nome, cnpj FROM casa WHERE id = $1', [sel.casaId])).rows[0] ?? null;
}

/** A tela do mês: apuração, checklist e se está fechado. Escopo ver. */
export async function verMes(sel, chave) {
  exige(sel, 'ver');
  await trilha(sel, 'ver_mes', chave);
  const [f, checklist, fechado] = await Promise.all([fechamentoDoMes(sel.casaId, chave), checklistDoMes(sel.casaId, chave), mesEstaFechado(sel.casaId, chave)]);
  return { f, checklist, fechado };
}

/** O pacote do mês (ZIP e números). Escopo pacote. */
export async function pacote(sel, chave, hoje) {
  exige(sel, 'pacote');
  await trilha(sel, 'pacote', chave);
  return pacoteDoMes(sel.casaId, chave, hoje);
}

/** Fecha o mês (o escritório nunca reabre). Escopo fechar; vai para a auditoria da empresa também. */
export async function fecha(sel, chave, hoje) {
  exige(sel, 'fechar');
  await trilha(sel, 'fechar_mes', chave);
  return fechaMes(sel.casaId, chave, hoje, { porContador: true, canal: 'contador' });
}

/** O plano de contas. Escopo mapa. */
export async function mapa(sel) {
  exige(sel, 'mapa');
  await trilha(sel, 'mapa_ver');
  return mapaDaCasa(sel.casaId);
}

/** Troca o plano de contas. Escopo mapa. `quem` fica no registro do mapa. */
export async function gravaMapa(sel, campos) {
  exige(sel, 'mapa');
  await trilha(sel, 'mapa_salvar');
  return salvaMapa(sel.casaId, campos, `${sel.usuarioNome} (escritório)`);
}
