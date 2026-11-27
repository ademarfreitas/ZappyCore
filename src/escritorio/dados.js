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
import { fechamentoDoMes, resumoDoAno } from '../contabil/apuracao.js';
import { pacoteDoMes } from '../contabil/pacote.js';
import { mapaDaCasa, salvaMapa, lancamentosContabeis } from '../contabil/mapa.js';
import { linhaDaEmpresa } from '../contabil/escritorio.js';
import { checklistDoMes, mesEstaFechado, mesesFechados, fechaMes } from '../fechamento.js';
import { pacoteFiscal } from '../contabil/fiscal-pacote.js';
import { SISTEMAS, sistemaValido } from '../contabil/exportacao.js';
import { vendasSemNotaDe } from '../contabil/pacote.js';
import { criaPedido, pedidosParaOEscritorio, fechaPedido, contaPedidos } from '../contabil/pedidos.js';
import { mudouDepoisDeFechar } from '../contabil/retrato.js';
import { alertaDaEmpresa } from '../contabil/limites.js';
import { PLANO_REFERENCIAL } from '../contabil/mapa.js';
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
  const empresa = (await consulta('SELECT COALESCE(negocio_nome, nome) AS nome FROM casa WHERE id = $1', [sel.casaId])).rows[0]?.nome ?? 'empresa';
  return { ...(await pacoteDoMes(sel.casaId, chave, hoje)), empresa };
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

const chaveDoMes = (m) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(m ?? ''));
const ultimoDia = (chave) => { const [a, m] = chave.split('-').map(Number); return `${chave}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`; };

/**
 * A tela do mês de UMA empresa: apuração, plano do regime, fechamento e o
 * cabeçalho (nome e CNPJ). Escopo ver; uma só linha de trilha (ver_mes).
 */
export async function telaDoMes(sel, chave, hoje) {
  exige(sel, 'ver');
  await trilha(sel, 'ver_mes', chave);
  const empresa = (await consulta('SELECT negocio_nome, cnpj FROM casa WHERE id = $1', [sel.casaId])).rows[0] ?? null;
  const [f, checklist, fechado, meses] = await Promise.all([fechamentoDoMes(sel.casaId, chave), checklistDoMes(sel.casaId, chave), mesEstaFechado(sel.casaId, chave), mesesFechados(sel.casaId)]);
  const ano = f.cfg.regime === 'mei' ? await resumoDoAno(sel.casaId, Number(chave.slice(0, 4))) : null;
  const [pedidos, mudou, alerta, mapaAtual] = await Promise.all([
    pedidosParaOEscritorio(sel.casaId, sel.escritorioId).catch(() => []),
    mudouDepoisDeFechar(sel.casaId, chave, f).catch(() => null),
    alertaDaEmpresa(sel.casaId, f.cfg.regime, chave).catch(() => null),
    mapaDaCasa(sel.casaId),
  ]);
  // o Domínio importa pela conta reduzida (só número): avisa antes de o contador baixar
  const contasNaoNumericas = PLANO_REFERENCIAL.map((p) => mapaAtual[p.chave]?.conta).filter((c) => c && !/^\d+$/.test(c));
  return { empresa, f, ano, pedidos, mudou, alerta, contasNaoNumericas, fechamento: { chave, fechado, checklist, meses, podeFechar: chave < String(hoje).slice(0, 7) } };
}

/** A linha da empresa na carteira (situação e números do mês). Escopo ver; a trilha agrupa por dia. */
export async function linhaDaCarteira(sel, chave, hoje) {
  exige(sel, 'ver');
  await trilha(sel, 'carteira', chave);
  const e = (await consulta('SELECT COALESCE(negocio_nome, nome) AS empresa, cnpj FROM casa WHERE id = $1', [sel.casaId])).rows[0];
  const pedidos = (await contaPedidos([sel.casaId], sel.escritorioId).catch(() => new Map())).get(sel.casaId) ?? null;
  return linhaDaEmpresa({ id: sel.casaId, empresa: e?.empresa ?? 'empresa', cnpj: e?.cnpj ?? null }, chave, hoje, { pedidos });
}

/** O pacote FISCAL do mês (XML de saída e entrada e a conferência). Escopo fiscal. */
export async function fiscal(sel, chave) {
  exige(sel, 'fiscal');
  await trilha(sel, 'fiscal', chave);
  const empresa = (await consulta('SELECT COALESCE(negocio_nome, nome) AS nome FROM casa WHERE id = $1', [sel.casaId])).rows[0]?.nome ?? 'empresa';
  const f = await fechamentoDoMes(sel.casaId, chave);
  return { ...(await pacoteFiscal(sel.casaId, chave, { vendasSemNota: vendasSemNotaDe(f) })), empresa };
}

/** Os lançamentos do mês no layout de um sistema contábil (exportacao.js). Escopo pacote. */
export async function lancamentosNoLayout(sel, chave, sistema) {
  exige(sel, 'pacote');
  if (!sistemaValido(sistema) || !chaveDoMes(chave)) return null;
  await trilha(sel, 'lancamentos', chave);
  const e = (await consulta('SELECT COALESCE(negocio_nome, nome) AS nome, cnpj FROM casa WHERE id = $1', [sel.casaId])).rows[0] ?? {};
  const linhas = await lancamentosContabeis(sel.casaId, `${chave}-01`, ultimoDia(chave));
  const s = SISTEMAS[sistema];
  return { dados: s.gera({ cnpj: e.cnpj, linhas }), tipo: s.tipo, arquivo: s.arquivo, empresa: e.nome ?? 'empresa' };
}

/** O escritório pede um documento à empresa. Escopo ver (quem vê o mês pode perguntar). */
export async function pedeDocumento(sel, entrada, hoje) {
  exige(sel, 'ver');
  await trilha(sel, 'pedido_documento', entrada?.mes && chaveDoMes(entrada.mes) ? entrada.mes : null);
  return criaPedido({ casaId: sel.casaId, escritorioId: sel.escritorioId, vinculoId: sel.vinculoId, usuarioId: sel.usuarioId, usuarioNome: sel.usuarioNome }, entrada, hoje);
}

/** O escritório dá um pedido por resolvido (ou cancela). Escopo ver. */
export async function fechaPedidoDeDocumento(sel, pedidoId, { cancelar = false } = {}) {
  exige(sel, 'ver');
  await trilha(sel, 'pedido_resolvido');
  return fechaPedido({ casaId: sel.casaId, escritorioId: sel.escritorioId }, pedidoId, { cancelar });
}

/** O pacote de uma empresa DENTRO do ZIP em lote (a trilha diz "pacote_lote"). Escopo pacote. */
export async function pacoteDoLote(sel, chave, hoje) {
  exige(sel, 'pacote');
  await trilha(sel, 'pacote_lote', chave);
  return (await pacoteDoMes(sel.casaId, chave, hoje)).zip;
}

/** Os números do relatório mensal do MEI (para imprimir). Escopo pacote. */
export async function relatorioMei(sel, chave) {
  exige(sel, 'pacote');
  await trilha(sel, 'relatorio', chave);
  const [f, empresa] = await Promise.all([fechamentoDoMes(sel.casaId, chave), consulta('SELECT negocio_nome, cnpj FROM casa WHERE id = $1', [sel.casaId]).then((r) => r.rows[0] ?? null)]);
  return { f, empresa };
}

/** A tela do plano de contas: o mapa, uma amostra do mês e o nome da empresa. Escopo mapa. */
export async function telaDoMapa(sel, chave) {
  exige(sel, 'mapa');
  await trilha(sel, 'mapa_ver', chave);
  const empresa = (await consulta('SELECT negocio_nome, cnpj FROM casa WHERE id = $1', [sel.casaId])).rows[0] ?? null;
  const mapaAtual = await mapaDaCasa(sel.casaId);
  const amostra = chaveDoMes(chave) ? await lancamentosContabeis(sel.casaId, `${chave}-01`, ultimoDia(chave), mapaAtual) : [];
  return { mapa: mapaAtual, amostra, empresa };
}
