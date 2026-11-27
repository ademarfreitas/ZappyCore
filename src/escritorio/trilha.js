/**
 * A trilha de ACESSO do escritório: quem viu ou baixou o quê, em qual empresa.
 * Só acrescenta (o banco recusa UPDATE e DELETE diretos, migração 077). A
 * carteira abre dezenas de empresas de uma vez, então a leitura repetida do
 * mesmo dia (carteira, ver_mes, mapa_ver) vira UMA linha com contador (`vezes`).
 *
 * `registra` LANÇA se não gravar: quem chama (dados.js) trata a falha como
 * negação — o dado só sai depois que a linha está no banco (fail-closed).
 * Mudanças na empresa (fechar, plano de contas) vão também para a auditoria
 * da empresa (auditoria.js), que é onde o dono já olha.
 */
import { consulta } from '../banco.js';

export const ACOES = ['carteira', 'ver_mes', 'pacote', 'pacote_lote', 'relatorio', 'mapa_ver', 'mapa_salvar', 'fechar_mes', 'pedir', 'convite_aceito', 'login', 'login_falhou', 'negado',
  // migração 079
  'fiscal', 'lancamentos', 'pedido_documento', 'pedido_resolvido', 'acesso_zerado'];
/** As ações de leitura que se agrupam por dia (o mesmo predicado do índice da 077). */
export const AGRUPADAS = ['carteira', 'ver_mes', 'mapa_ver'];

/**
 * { escritorioId, usuarioId, usuarioNome, casaId?, vinculoId?, acao, mes?, ipHash?, aparelho? }.
 * Lança se a ação for desconhecida ou se o banco recusar.
 */
export async function registraTrilha(e, c = null) {
  const exec = c ? (sql, v) => c.query(sql, v) : consulta;
  if (!ACOES.includes(e.acao)) throw new Error(`ação de trilha desconhecida: ${e.acao}`);
  const v = [e.escritorioId, e.usuarioId ?? null, e.usuarioNome ?? null, e.casaId ?? null, e.vinculoId ?? null, e.acao, e.mes ?? null,
    e.ipHash ?? null, e.aparelho ? String(e.aparelho).slice(0, 120) : null];
  const colunas = `escritorio_id, usuario_id, usuario_nome, casa_id, vinculo_id, acao, mes, ip_hash, aparelho`;
  if (AGRUPADAS.includes(e.acao) && e.usuarioId && e.casaId) {
    await exec(
      `INSERT INTO escritorio_trilha (${colunas}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
       ON CONFLICT (usuario_id, casa_id, acao, dia, (COALESCE(mes, ''))) WHERE acao IN ('carteira', 'ver_mes', 'mapa_ver')
       DO UPDATE SET vezes = escritorio_trilha.vezes + 1, quando = now()`, v);
    return;
  }
  await exec(`INSERT INTO escritorio_trilha (${colunas}) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`, v);
}

/** A trilha de uma empresa (para a tela do dono, etapa 3), mais nova primeiro. */
export async function trilhaDaEmpresa(casaId, { limite = 200 } = {}) {
  return (await consulta(
    `SELECT t.quando, t.acao, t.mes, t.vezes, t.usuario_nome, t.aparelho, e.nome AS escritorio
       FROM escritorio_trilha t JOIN escritorio e ON e.id = t.escritorio_id
      WHERE t.casa_id = $1 ORDER BY t.quando DESC LIMIT $2`, [casaId, Math.min(Number(limite) || 200, 1000)])).rows;
}

/**
 * A trilha de uma empresa AGRUPADA para a tela do titular: por dia, pessoa do
 * escritório e ação (as leituras já vêm somadas por dia; os downloads, um a um).
 * Só o que é DESTA empresa: o `casa_id` vem da sessão do titular, nunca da URL.
 */
export async function trilhaAgrupadaDaEmpresa(casaId, { mes = null, limite = 100 } = {}) {
  return (await consulta(
    `SELECT t.dia, e.nome AS escritorio, (e.verificado_em IS NOT NULL) AS conferido, t.usuario_nome, t.acao, t.mes,
            sum(t.vezes)::int AS vezes, max(t.quando) AS ultimo
       FROM escritorio_trilha t JOIN escritorio e ON e.id = t.escritorio_id
      WHERE t.casa_id = $1 AND ($2::text IS NULL OR t.mes = $2)
      GROUP BY t.dia, e.nome, e.verificado_em, t.usuario_nome, t.acao, t.mes
      ORDER BY t.dia DESC, max(t.quando) DESC LIMIT $3`, [casaId, mes, Math.min(Number(limite) || 100, 500)])).rows;
}

/** O resumo do topo da tela: quando foi o último acesso e quantos neste mês. */
export async function resumoDaTrilha(casaId) {
  const r = (await consulta(
    `SELECT max(quando) FILTER (WHERE acao IN ('ver_mes', 'carteira', 'pacote', 'pacote_lote', 'relatorio', 'mapa_ver', 'mapa_salvar', 'fechar_mes')) AS ultimo,
            COALESCE(sum(vezes) FILTER (WHERE acao IN ('ver_mes', 'carteira', 'pacote', 'pacote_lote', 'relatorio', 'mapa_ver', 'mapa_salvar', 'fechar_mes')
                                          AND quando >= date_trunc('month', now())), 0)::int AS no_mes
       FROM escritorio_trilha WHERE casa_id = $1`, [casaId])).rows[0];
  const quem = r.ultimo ? (await consulta(
    `SELECT usuario_nome FROM escritorio_trilha WHERE casa_id = $1 AND acao IN ('ver_mes', 'carteira', 'pacote', 'pacote_lote', 'relatorio', 'mapa_ver', 'mapa_salvar', 'fechar_mes')
      ORDER BY quando DESC LIMIT 1`, [casaId])).rows[0]?.usuario_nome : null;
  return { ultimo: r.ultimo, noMes: r.no_mes, quem };
}
