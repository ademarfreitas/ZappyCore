/**
 * Fechamento do mês (período travado, migração 059).
 *
 * O dono (ou o contador, pelo link dele) fecha um mês que já acabou. Fechado,
 * nada com data nele se cria, muda, paga, desfaz ou apaga — a trava é um
 * gatilho no banco, então vale igual para o site, o WhatsApp, a API, o PDV e
 * qualquer caminho que vier depois. Aqui fica o resto: fechar, reabrir (só o
 * dono, com registro na auditoria), o checklist antes de fechar e a frase que
 * cada canal mostra quando o banco recusa.
 *
 * Decisões:
 *   · fecha só mês que já terminou (o mês corrente ainda está acontecendo);
 *   · o checklist avisa, não impede: o contador pode fechar com uma conta
 *     vencida em aberto (ela continua em aberto, e o pagamento futuro cai no
 *     mês em que acontecer, que está aberto);
 *   · reabrir é do titular da conta — nem gerente, nem o link do contador.
 */
import { consulta } from './banco.js';
import { audita } from './auditoria.js';

/** O código que o gatilho usa ao recusar (059). */
export const CODIGO_MES_FECHADO = 'ZPF01';
export const ehMesFechado = (e) => e?.code === CODIGO_MES_FECHADO;
/** A frase que o banco montou (já diz qual mês e o que fazer). */
export const mensagemMesFechado = (e) => (ehMesFechado(e) && e.message ? e.message
  : 'Esse mês está fechado. Se precisar mesmo, o dono reabre o mês em Contador e impostos.');

const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
export const nomeDoMes = (chave) => `${MESES[Number(chave.slice(5, 7)) - 1]} de ${chave.slice(0, 4)}`;
const chaveOk = (chave) => /^\d{4}-(0[1-9]|1[0-2])$/.test(String(chave ?? ''));
const fimDoMes = (chave) => {
  const [a, m] = chave.split('-').map(Number);
  return `${chave}-${String(new Date(Date.UTC(a, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

/** Os meses fechados da empresa ('AAAA-MM'), do mais novo para o mais velho. */
export async function mesesFechados(casaId) {
  return (await consulta(
    `SELECT to_char(mes, 'YYYY-MM') AS chave, fechado_em, por_contador, p.nome AS quem
       FROM periodo_fechado pf LEFT JOIN pessoa p ON p.id = pf.fechado_por
      WHERE pf.casa_id = $1 ORDER BY mes DESC`, [casaId])).rows;
}

export async function mesEstaFechado(casaId, chave) {
  if (!chaveOk(chave)) return false;
  return (await consulta('SELECT 1 FROM periodo_fechado WHERE casa_id = $1 AND mes = $2::date', [casaId, `${chave}-01`])).rowCount > 0;
}

/**
 * O que olhar antes de fechar: contas que venceram no mês (ou antes) e
 * seguem sem baixa, linhas do extrato do banco do mês sem conciliar e caixas
 * do PDV abertos desde o mês (ou antes). Cada item com quantos, quanto e onde
 * resolver.
 */
export async function checklistDoMes(casaId, chave) {
  const ate = fimDoMes(chave);
  const [vencidas, extrato, caixas] = await Promise.all([
    consulta(
      `SELECT tipo, count(*)::int AS n, COALESCE(sum(valor - valor_baixado), 0)::float AS total
         FROM movimento
        WHERE casa_id = $1 AND bolso = 'negocio' AND cancelado_em IS NULL AND situacao = 'pendente'
          AND tipo IN ('entrada', 'saida') AND data_caixa <= $2::date
        GROUP BY tipo`, [casaId, ate]),
    consulta(
      `SELECT count(*)::int AS n FROM extrato_bancario
        WHERE casa_id = $1 AND situacao = 'pendente' AND data BETWEEN $2::date AND $3::date`, [casaId, `${chave}-01`, ate]),
    consulta(
      `SELECT count(*)::int AS n FROM caixa_sessao
        WHERE casa_id = $1 AND fechado_em IS NULL AND (aberto_em AT TIME ZONE 'America/Sao_Paulo')::date <= $2::date`, [casaId, ate]),
  ]);
  const de = (t) => vencidas.rows.find((x) => x.tipo === t) ?? { n: 0, total: 0 };
  const itens = [
    { chave: 'receber', rotulo: 'Contas a receber vencidas sem baixa', n: de('entrada').n, valor: Math.round(de('entrada').total * 100) / 100, link: '/financeiro/receber' },
    { chave: 'pagar', rotulo: 'Contas a pagar vencidas sem baixa', n: de('saida').n, valor: Math.round(de('saida').total * 100) / 100, link: '/financeiro/pagar' },
    { chave: 'extrato', rotulo: 'Linhas do extrato do banco sem conciliar', n: extrato.rows[0].n, link: '/conciliacao' },
    { chave: 'caixas', rotulo: 'Caixas do PDV ainda abertos', n: caixas.rows[0].n, link: '/pdv' },
  ];
  return { itens, pendentes: itens.filter((i) => i.n > 0).length };
}

/**
 * Fecha o mês. `porContador`: veio do link do contador (sem pessoa).
 * Devolve { ok } ou { erro }.
 */
export async function fechaMes(casaId, chave, hoje, { pessoaId = null, porContador = false, canal = 'site' } = {}) {
  if (!chaveOk(chave)) return { erro: 'Mês inválido.' };
  if (chave >= hoje.slice(0, 7)) return { erro: 'Só dá para fechar um mês que já terminou.' };
  const r = await consulta(
    `INSERT INTO periodo_fechado (casa_id, mes, fechado_por, por_contador) VALUES ($1, $2::date, $3, $4)
     ON CONFLICT (casa_id, mes) DO NOTHING`, [casaId, `${chave}-01`, pessoaId, porContador]);
  if (!r.rowCount) return { erro: `${nomeDoMes(chave)} já estava fechado.` };
  await audita(casaId, { pessoaId, entidade: 'periodo', entidadeId: chave, acao: 'fechar', depois: { mes: chave, fechado: true, porContador }, canal });
  // o retrato dos números no fechamento (contabil/retrato.js): se o dono reabrir e mudar, o contador fica sabendo.
  // import dinâmico: retrato.js usa a apuração, que não deve ser carregada por quem só fecha/reabre
  await import('./contabil/retrato.js').then((m) => m.guardaRetrato(casaId, chave)).catch((e) => console.error('retrato do mês:', e.message));
  return { ok: true };
}

/** Reabre o mês. Só o titular (o dono). A reabertura fica na auditoria. */
export async function reabreMes(casaId, chave, { pessoaId = null, titular = false, canal = 'site' } = {}) {
  if (!titular) return { erro: 'Só o dono reabre um mês fechado.' };
  if (!chaveOk(chave)) return { erro: 'Mês inválido.' };
  const r = await consulta(
    `DELETE FROM periodo_fechado WHERE casa_id = $1 AND mes = $2::date
     RETURNING fechado_em, por_contador, fechado_por`, [casaId, `${chave}-01`]);
  if (!r.rowCount) return { erro: `${nomeDoMes(chave)} não estava fechado.` };
  const antes = r.rows[0];
  await audita(casaId, { pessoaId, entidade: 'periodo', entidadeId: chave, acao: 'reabrir',
    antes: { mes: chave, fechado: true, fechadoEm: antes.fechado_em, porContador: antes.por_contador }, depois: { mes: chave, fechado: false }, canal });
  return { ok: true };
}
