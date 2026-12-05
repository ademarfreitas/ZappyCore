/**
 * Módulo de Ativos Fixos e Depreciação Linear (CPC 27 / PME)
 *
 * Registra ativos fixos (veículos, máquinas, equipamentos, móveis, software),
 * calcula depreciação mensal linear e gera lançamento automático no movimento.
 * Integrado ao DRE via grupo_gerencial 'depreciacao'.
 *
 * Vidas úteis padrão (CPC PME):
 * Veículos: 60 meses · Máquinas/equipamentos: 120 meses
 * Móveis/utensílios: 120 meses · Informática: 60 meses
 * Software: 36 meses · Benfeitorias: menor(vida útil, prazo contrato)
 */
import { consulta, transacao } from './banco.js';
import { audita } from './auditoria.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** Vidas úteis padrão por categoria (meses), conforme CPC PME. */
export const VIDAS_UTEIS = {
  'veiculos': 60,
  'maquinas': 120,
  'equipamentos': 120,
  'moveis': 120,
  'informatica': 60,
  'software': 36,
  'benfeitorias': 60,
  'outros': 120,
};

/** Categorias válidas para cadastro. */
export const CATEGORIAS_ATIVO = Object.keys(VIDAS_UTEIS);

/** Calcula a depreciação mensal linear. */
export function depreciacaoMensal(valorAquisicao, valorResidual, vidaUtilMeses) {
  if (!valorAquisicao || !vidaUtilMeses || vidaUtilMeses <= 0) return 0;
  return cent((valorAquisicao - (valorResidual ?? 0)) / vidaUtilMeses);
}

/** Valida dados de cadastro de ativo fixo. Retorna { ok, erros }. */
export function validaAtivo(f) {
  const erros = [];
  if (!f.nome || String(f.nome).trim().length < 2) erros.push('Nome é obrigatório (mínimo 2 caracteres).');
  if (!f.valor_aquisicao || Number(f.valor_aquisicao) <= 0) erros.push('Valor de aquisição deve ser maior que zero.');
  if (!f.data_aquisicao || !/^\d{4}-\d{2}-\d{2}$/.test(f.data_aquisicao)) erros.push('Data de aquisição inválida (YYYY-MM-DD).');
  if (!f.vida_util_meses || Number(f.vida_util_meses) <= 0) erros.push('Vida útil deve ser maior que zero.');
  if (f.valor_residual != null && Number(f.valor_residual) < 0) erros.push('Valor residual não pode ser negativo.');
  if (f.valor_residual != null && Number(f.valor_residual) >= Number(f.valor_aquisicao)) erros.push('Valor residual deve ser menor que o valor de aquisição.');
  return { ok: erros.length === 0, erros };
}

/** Cadastra um novo ativo fixo. */
export async function criaAtivo(casaId, f, { pessoaId = null } = {}) {
  const v = validaAtivo(f);
  if (!v.ok) return { ok: false, erros: v.erros };
  const dep = depreciacaoMensal(f.valor_aquisicao, f.valor_residual, f.vida_util_meses);
  const id = (await consulta(
    `INSERT INTO ativo_fixo (casa_id, nome, conta_contabil, valor_aquisicao, data_aquisicao,
     vida_util_meses, valor_residual, centro_custo_id, observacao)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9) RETURNING id`,
    [casaId, f.nome.trim(), f.conta_contabil || null, f.valor_aquisicao, f.data_aquisicao,
     f.vida_util_meses, f.valor_residual ?? 0, f.centro_custo_id || null, f.observacao || null]
  )).rows[0].id;
  await audita(casaId, { pessoaId, entidade: 'ativo_fixo', acao: 'criou', depois: { id, nome: f.nome, valor: f.valor_aquisicao, depreciacao_mensal: dep } });
  return { ok: true, id, depreciacao_mensal: dep };
}

/** Lista ativos da empresa (ativos e/ou baixados). */
export async function listaAtivos(casaId, { incluirBaixados = false } = {}) {
  const where = incluirBaixados ? '' : 'AND af.ativo';
  return (await consulta(
    `SELECT af.id, af.nome, af.conta_contabil, af.valor_aquisicao::float, af.data_aquisicao::text,
            af.vida_util_meses, af.valor_residual::float, af.ativo, af.baixado_em, af.motivo_baixa,
            af.observacao, af.centro_custo_id, cc.nome AS centro_custo,
            COALESCE(SUM(afd.valor), 0)::float AS depreciacao_acumulada,
            (af.valor_aquisicao - COALESCE(SUM(afd.valor), 0))::float AS valor_contabil,
            ROUND((af.valor_aquisicao - af.valor_residual) / af.vida_util_meses, 2)::float AS depreciacao_mensal,
            GREATEST(0, af.vida_util_meses - COUNT(afd.id)) AS meses_restantes
       FROM ativo_fixo af
       LEFT JOIN ativo_fixo_depreciacao afd ON afd.ativo_id = af.id
       LEFT JOIN centro_custo cc ON cc.id = af.centro_custo_id
      WHERE af.casa_id = $1 ${where}
      GROUP BY af.id, af.nome, af.conta_contabil, af.valor_aquisicao, af.data_aquisicao,
               af.vida_util_meses, af.valor_residual, af.ativo, af.baixado_em, af.motivo_baixa,
               af.observacao, af.centro_custo_id, cc.nome
      ORDER BY af.ativo DESC, af.data_aquisicao DESC`, [casaId])).rows;
}

/** Detalhe de um ativo com histórico de depreciação. */
export async function detalheAtivo(casaId, ativoId) {
  const ativo = (await consulta(
    `SELECT af.*, cc.nome AS centro_custo
       FROM ativo_fixo af LEFT JOIN centro_custo cc ON cc.id = af.centro_custo_id
      WHERE af.id = $1 AND af.casa_id = $2`, [ativoId, casaId])).rows[0];
  if (!ativo) return null;
  const historico = (await consulta(
    `SELECT mes, valor::float, criado_em::text FROM ativo_fixo_depreciacao
      WHERE ativo_id = $1 ORDER BY mes`, [ativoId])).rows;
  return {
    ...ativo,
    valor_aquisicao: Number(ativo.valor_aquisicao),
    valor_residual: Number(ativo.valor_residual),
    depreciacao_mensal: depreciacaoMensal(ativo.valor_aquisicao, ativo.valor_residual, ativo.vida_util_meses),
    depreciacao_acumulada: historico.reduce((s, h) => s + h.valor, 0),
    valor_contabil: Number(ativo.valor_aquisicao) - historico.reduce((s, h) => s + h.valor, 0),
    meses_depreciados: historico.length,
    meses_restantes: Math.max(0, ativo.vida_util_meses - historico.length),
    historico,
  };
}

/**
 * Gera lançamentos mensais de depreciação para todos os ativos ativos.
 * Idempotente: UNIQUE(ativo_id, mes) previne duplicação.
 * Chamado no primeiro dia útil de cada mês (batch job ou manualmente).
 */
export async function geraDepreciacaoMensal(casaId, mes, { pessoaId = null } = {}) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mes)) return { ok: false, erro: 'Mês inválido (YYYY-MM).' };
  const ativos = (await consulta(
    `SELECT id, nome, valor_aquisicao::float, valor_residual::float, vida_util_meses,
            data_aquisicao::text, centro_custo_id
       FROM ativo_fixo WHERE casa_id = $1 AND ativo AND baixado_em IS NULL`, [casaId])).rows;
  if (!ativos.length) return { ok: true, lancamentos: 0, total: 0 };

  const [anoMes] = mes.split('-').map(Number);
  const ativosElegiveis = ativos.filter((a) => {
    const [aAno, aMes] = a.data_aquisicao.split('-').map(Number);
    return aAno * 12 + aMes <= anoMes * 12 + Number(mes.slice(5, 7));
  });

  let lancamentos = 0;
  let total = 0;
  const dataFato = `${mes}-01`;

  await transacao(async (c) => {
    for (const a of ativosElegiveis) {
      const dep = depreciacaoMensal(a.valor_aquisicao, a.valor_residual, a.vida_util_meses);
      if (dep <= 0) continue;
      const existe = await c.query(
        'SELECT 1 FROM ativo_fixo_depreciacao WHERE ativo_id = $1 AND mes = $2', [a.id, mes]);
      if (existe.rowCount) continue;
      const mov = (await c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, descricao) VALUES ($1, 'saida', $2, $3, $3, 'pago', 'negocio', 'depreciacao', $4) RETURNING id`,
        [casaId, dep, dataFato, `Depreciação: ${a.nome}`]
      )).rows[0];
      await c.query(
        'INSERT INTO ativo_fixo_depreciacao (ativo_id, mes, valor, movimento_id) VALUES ($1, $2, $3, $4)',
        [a.id, mes, dep, mov.id]);
      lancamentos++;
      total += dep;
    }
  });

  if (lancamentos > 0) {
    await audita(casaId, { pessoaId, entidade: 'ativo_fixo', acao: 'depreciacao_mensal', depois: { mes, lancamentos, total } });
  }
  return { ok: true, lancamentos, total: cent(total) };
}

/** Baixa um ativo fixo (vende, doa, perde, etc.). */
export async function baixaAtivo(casaId, ativoId, motivo, { pessoaId = null } = {}) {
  return transacao(async (c) => {
    const ativo = (await c.query('SELECT * FROM ativo_fixo WHERE id = $1 AND casa_id = $2 FOR UPDATE', [ativoId, casaId])).rows[0];
    if (!ativo) return { ok: false, erro: 'Ativo não encontrado.' };
    if (!ativo.ativo) return { ok: false, erro: 'Ativo já foi baixado.' };
    const depAcum = (await c.query(
      'SELECT COALESCE(SUM(valor), 0)::float AS total FROM ativo_fixo_depreciacao WHERE ativo_id = $1', [ativoId])).rows[0].total;
    const valorContabil = Number(ativo.valor_aquisicao) - depAcum;
    await c.query(
      'UPDATE ativo_fixo SET ativo = false, baixado_em = now(), motivo_baixa = $3 WHERE id = $1 AND casa_id = $2',
      [ativoId, casaId, motivo || null]);
    await audita(casaId, { pessoaId, entidade: 'ativo_fixo', acao: 'baixou', antes: { id: ativoId, nome: ativo.nome }, depois: { motivo, valor_contabil: cent(valorContabil), depreciacao_acumulada: cent(depAcum) } });
    return { ok: true, valor_contabil: cent(valorContabil), depreciacao_acumulada: cent(depAcum) };
  });
}

/** Resumo para o painel gerencial: total de ativos, valor contábil, despesa mensal. */
export async function resumoAtivos(casaId) {
  const r = (await consulta(
    `SELECT
       COUNT(*) FILTER (WHERE af.ativo) AS ativos_count,
       COALESCE(SUM(af.valor_aquisicao) FILTER (WHERE af.ativo), 0)::float AS valor_bruto,
       COALESCE(SUM(af.valor_aquisicao - sub.dep_acum) FILTER (WHERE af.ativo), 0)::float AS valor_contabil_total,
       COALESCE(SUM((af.valor_aquisicao - af.valor_residual) / af.vida_util_meses) FILTER (WHERE af.ativo), 0)::float AS despesa_mensal,
       COUNT(*) FILTER (WHERE NOT af.ativo) AS baixados_count
       FROM ativo_fixo af
       LEFT JOIN LATERAL (
         SELECT COALESCE(SUM(valor), 0) AS dep_acum FROM ativo_fixo_depreciacao WHERE ativo_id = af.id
       ) sub ON true
      WHERE af.casa_id = $1`, [casaId])).rows[0];
  return {
    ativos: r.ativos_count,
    baixados: r.baixados_count,
    valor_bruto: cent(r.valor_bruto),
    valor_contabil: cent(r.valor_contabil_total),
    despesa_mensal: cent(r.despesa_mensal),
  };
}