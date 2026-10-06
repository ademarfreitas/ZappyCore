/**
 * Orçamento anual e orçamento × realizado (PROPOSTA-ESTRATEGICA, 1.4).
 *
 * O orçamento nasce em segundos: o realizado dos últimos 12 meses, mês a
 * mês e por categoria, com um ajuste (+10% de receita, +5% de custos…). Depois
 * a empresa edita o que quiser. O realizado vem da mesma base da DRE gerencial
 * (competência), então orçado, realizado e DRE nunca discordam.
 */
import { consulta, transacao } from './banco.js';
import { competencia } from './consultas.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** Realizado por categoria e mês num intervalo (valor positivo; o grupo diz o sentido). */
async function realizadoPorMes(casaId, de, ate) {
  return (await consulta(
    `SELECT c.id AS categoria, c.rotulo, c.grupo_gerencial AS grupo, to_char(${competencia()}, 'YYYY-MM') AS mes,
            SUM(CASE WHEN (c.grupo_gerencial = 'receita') = (m.tipo = 'entrada') THEN m.valor ELSE -m.valor END)::float AS valor
       FROM movimento m JOIN categoria c ON c.id = m.categoria
      WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.cancelado_em IS NULL AND m.tipo IN ('entrada', 'saida')
        AND c.grupo_gerencial IS NOT NULL AND c.grupo_gerencial <> 'fora'
        AND ${competencia()} BETWEEN $2 AND $3
      GROUP BY 1, 2, 3, 4`, [casaId, de, ate])).rows;
}

/**
 * Cria (ou refaz) o orçamento do ano a partir dos 12 meses anteriores, com
 * ajuste em % por grupo: { receita: 10, custo_variavel: 5, despesa_fixa: 5 }.
 */
export async function geraOrcamento(casaId, ano, ajustes = {}) {
  const base = await realizadoPorMes(casaId, `${ano - 1}-01-01`, `${ano - 1}-12-31`);
  const fator = (g) => 1 + (Number(ajustes[g] ?? ajustes.padrao ?? 0) / 100);
  await transacao(async (c) => {
    await c.query('DELETE FROM orcamento_gerencial WHERE casa_id = $1 AND ano = $2', [casaId, ano]);
    for (const b of base) {
      const valor = cent(Math.max(0, b.valor) * fator(b.grupo));
      if (valor <= 0) continue;
      await c.query('INSERT INTO orcamento_gerencial (casa_id, ano, mes, categoria, valor) VALUES ($1, $2, $3, $4, $5)',
        [casaId, ano, Number(b.mes.slice(5, 7)), b.categoria, valor]);
    }
  });
  return { ok: true, linhas: base.length };
}

/** Grava o valor orçado de uma categoria num mês (0 apaga). */
export async function defineOrcado(casaId, ano, mes, categoria, valor) {
  const v = cent(String(valor ?? '').replace(/\./g, '').replace(',', '.'));
  if (!(v >= 0) || v > 1e10 || mes < 1 || mes > 12) return { erro: 'Valor inválido.' };
  if (v === 0) await consulta('DELETE FROM orcamento_gerencial WHERE casa_id = $1 AND ano = $2 AND mes = $3 AND categoria = $4', [casaId, ano, mes, categoria]);
  else await consulta(`INSERT INTO orcamento_gerencial (casa_id, ano, mes, categoria, valor) VALUES ($1,$2,$3,$4,$5)
    ON CONFLICT (casa_id, ano, mes, categoria) DO UPDATE SET valor = EXCLUDED.valor`, [casaId, ano, mes, categoria, v]);
  return { ok: true };
}

/** O semáforo do desvio (pura): receita abaixo é ruim; custo acima é ruim. */
export function semaforo(grupo, orcado, realizado) {
  if (!orcado) return realizado ? 'cinza' : 'cinza';
  const d = (realizado - orcado) / orcado;
  const ruim = grupo === 'receita' ? -d : d;
  return ruim > 0.1 ? 'vermelho' : ruim > 0.03 ? 'ambar' : 'verde';
}

/**
 * Orçado × realizado de um mês (ou do ano até o mês), por categoria e grupo,
 * com o desvio em R$ e %. `ate` = último mês incluído (1–12).
 */
export async function orcadoRealizado(casaId, ano, { mes = null, acumulado = false } = {}) {
  const ultimo = mes ?? 12;
  const primeiro = acumulado ? 1 : ultimo;
  const de = `${ano}-${String(primeiro).padStart(2, '0')}-01`;
  const fimMes = new Date(Date.UTC(ano, ultimo, 0)).toISOString().slice(0, 10);
  const [orc, real, cats] = await Promise.all([
    consulta(`SELECT categoria, SUM(valor)::float AS valor FROM orcamento_gerencial WHERE casa_id = $1 AND ano = $2 AND mes BETWEEN $3 AND $4 GROUP BY 1`,
      [casaId, ano, primeiro, ultimo]).then((r) => r.rows),
    realizadoPorMes(casaId, de, fimMes),
    consulta(`SELECT id, rotulo, grupo_gerencial AS grupo FROM categoria WHERE escopo = 'negocio' AND grupo_gerencial IS NOT NULL AND grupo_gerencial <> 'fora'`).then((r) => r.rows),
  ]);
  const orcado = Object.fromEntries(orc.map((o) => [o.categoria, o.valor]));
  const realizado = {};
  for (const r of real) realizado[r.categoria] = cent((realizado[r.categoria] ?? 0) + r.valor);
  const linhas = cats.filter((c) => orcado[c.id] || realizado[c.id]).map((c) => {
    const o = cent(orcado[c.id] ?? 0), r = cent(realizado[c.id] ?? 0);
    return { categoria: c.id, rotulo: c.rotulo, grupo: c.grupo, orcado: o, realizado: r, desvio: cent(r - o), desvioPct: o ? Math.round(((r - o) / o) * 1000) / 10 : null, cor: semaforo(c.grupo, o, r) };
  }).sort((a, b) => Math.abs(b.desvio) - Math.abs(a.desvio));
  const soma = (g, k) => cent(linhas.filter((l) => l.grupo === g).reduce((s, l) => s + l[k], 0));
  const resultado = (k) => cent(soma('receita', k) - soma('deducao', k) - soma('custo_variavel', k) - soma('despesa_fixa', k) - soma('financeiro', k));
  return {
    ano, primeiro, ultimo, temOrcamento: orc.length > 0, linhas,
    grupos: ['receita', 'deducao', 'custo_variavel', 'despesa_fixa', 'financeiro'].map((g) => ({ grupo: g, orcado: soma(g, 'orcado'), realizado: soma(g, 'realizado'), cor: semaforo(g, soma(g, 'orcado'), soma(g, 'realizado')) })),
    resultado: { orcado: resultado('orcado'), realizado: resultado('realizado') },
    estouradas: linhas.filter((l) => l.cor === 'vermelho' && l.grupo !== 'receita'),
  };
}
