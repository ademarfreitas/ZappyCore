/**
 * O RETRATO do mês fechado (migração 079): receita, despesas, resultado e
 * quantos lançamentos, no instante em que o mês foi fechado. Fica mesmo
 * depois de o dono reabrir — é o que deixa o contador saber que um número que
 * ele já entregou mudou. Um fechamento novo troca o retrato.
 *
 * Antes da migração 079 a tabela não existe: guardar não faz nada e comparar
 * devolve null (o fechamento segue normal).
 */
import { consulta } from '../banco.js';
import { fechamentoDoMes } from './apuracao.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const semTabela = (e) => e?.code === '42P01';

/** Os números que o retrato guarda, de um fechamentoDoMes (puro). */
export const numerosDoMes = (f) => ({
  receita: cent(f.receitas.total), despesas: cent(f.totalDespesas), resultado: cent(f.resultado),
  lancamentos: (f.vendas?.length ?? 0) + (f.despesas?.length ?? 0),
});

/** Guarda (ou troca) o retrato do mês. */
export async function guardaRetrato(casaId, chave, f = null) {
  try {
    const n = numerosDoMes(f ?? await fechamentoDoMes(casaId, chave));
    await consulta(
      `INSERT INTO periodo_retrato (casa_id, mes, receita, despesas, resultado, lancamentos) VALUES ($1, $2::date, $3, $4, $5, $6)
       ON CONFLICT (casa_id, mes) DO UPDATE SET fechado_em = now(), receita = EXCLUDED.receita, despesas = EXCLUDED.despesas,
         resultado = EXCLUDED.resultado, lancamentos = EXCLUDED.lancamentos`,
      [casaId, `${chave}-01`, n.receita, n.despesas, n.resultado, n.lancamentos]);
    return true;
  } catch (e) {
    if (semTabela(e)) return false;
    throw e;
  }
}

/**
 * O que mudou entre o retrato e os números de agora (puro). null = igual.
 * → { antes, agora, diferencas: [{ campo, rotulo, antes, agora }] }
 */
export function diferencaDoRetrato(retrato, agora) {
  if (!retrato) return null;
  const ROT = { receita: 'Receita bruta', despesas: 'Despesas', resultado: 'Resultado', lancamentos: 'Lançamentos' };
  const diferencas = Object.keys(ROT)
    .filter((k) => Math.abs(Number(retrato[k]) - Number(agora[k])) > 0.004)
    .map((k) => ({ campo: k, rotulo: ROT[k], antes: Number(retrato[k]), agora: Number(agora[k]) }));
  return diferencas.length ? { antes: retrato, agora, diferencas } : null;
}

/** O retrato do mês e se o mês mudou depois dele. `f` = fechamentoDoMes já calculado (opcional). */
export async function mudouDepoisDeFechar(casaId, chave, f = null) {
  let r;
  try {
    r = (await consulta(`SELECT receita::float, despesas::float, resultado::float, lancamentos, fechado_em FROM periodo_retrato WHERE casa_id = $1 AND mes = $2::date`,
      [casaId, `${chave}-01`])).rows[0];
  } catch (e) {
    if (semTabela(e)) return null;
    throw e;
  }
  if (!r) return null;
  const d = diferencaDoRetrato(r, numerosDoMes(f ?? await fechamentoDoMes(casaId, chave)));
  return d ? { ...d, fechadoEm: r.fechado_em } : null;
}
