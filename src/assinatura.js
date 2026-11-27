/**
 * O plano de cada conta, no banco.
 *
 * `definePlano` é o único jeito de mudar de plano. Hoje quem chama é o comando
 * `npm run plano`; quando houver cobrança, é o aviso de pagamento que chama —
 * e nada mais no sistema precisa mudar.
 */
import { consulta, transacao, tabelaSegura } from './banco.js';
import { PLANOS, CICLOS, planoEfetivo, fimDoTeste, vencimentoDoCiclo, DIAS_DE_TESTE } from './planos.js';

/**
 * O plano que vale hoje para a casa (lido a cada chamada: mudou, vale na hora).
 * Filial (multiempresa) usa o plano da MATRIZ — quem assina e paga é a matriz;
 * se o plano da matriz deixar de ter multiempresa, a filial fica somente leitura.
 */
export async function planoDaCasa(casaId, hoje) {
  const r = (await consulta(
    `SELECT c.matriz_id, COALESCE(m.plano, c.plano) AS plano, COALESCE(m.plano_ate, c.plano_ate)::text AS plano_ate,
            COALESCE(m.plano_ciclo, c.plano_ciclo) AS plano_ciclo, COALESCE(m.plano_desde, c.plano_desde)::date::text AS plano_desde,
            COALESCE(m.teste_ate, c.teste_ate)::text AS teste_ate,
            -- tolerância do atraso (planos.js): quem paga tem assinatura viva e o
            -- último passo do plano não foi um estorno (estorno corta na hora)
            (EXISTS (SELECT 1 FROM assinatura a WHERE a.casa_id = COALESCE(c.matriz_id, c.id) AND a.status IN ('ativa', 'atrasada'))
              AND COALESCE((SELECT h.origem FROM plano_historico h WHERE h.casa_id = COALESCE(c.matriz_id, c.id)
                             ORDER BY h.criado_em DESC LIMIT 1), '') <> 'estorno') AS tolerancia
       FROM casa c LEFT JOIN casa m ON m.id = c.matriz_id WHERE c.id = $1`, [casaId])).rows[0] ?? null;
  const p = planoEfetivo(r, hoje);
  if (r?.matriz_id && !p.recursos.has('multiempresa')) return { ...planoEfetivo(null, hoje), filial: true };
  return r?.matriz_id ? { ...p, filial: true } : p;
}

/**
 * Contratar. Com `ciclo` e sem `ate`, o vencimento sai do ciclo a partir de
 * hoje — é o que a cobrança vai fazer a cada pagamento confirmado.
 */
export async function definePlano(casaId, plano, { ate = null, ciclo = null, hoje = null, origem = 'comando' } = {}) {
  // 'nenhum' encerra o contratado: a conta fica somente leitura (nada é apagado)
  if (!PLANOS[plano] && plano !== 'nenhum') throw new Error(`plano desconhecido: ${plano}`);
  if (ciclo && !CICLOS[ciclo]) throw new Error(`ciclo desconhecido: ${ciclo}`);
  const venc = ate ?? (ciclo && hoje ? vencimentoDoCiclo(hoje, ciclo) : null);
  return transacao(async (c) => {
    const antes = (await c.query('SELECT plano FROM casa WHERE id = $1 FOR UPDATE', [casaId])).rows[0];
    if (!antes) throw new Error('casa não existe');
    await c.query(
      'UPDATE casa SET plano = $2, plano_ate = $3, plano_ciclo = $4, plano_desde = now() WHERE id = $1',
      [casaId, plano, venc, ciclo]);
    await c.query(
      'INSERT INTO plano_historico (casa_id, de, para, ate, ciclo, origem) VALUES ($1, $2, $3, $4, $5, $6)',
      [casaId, antes.plano, plano, venc, ciclo, origem]);
    return { de: antes.plano, para: plano, ate: venc, ciclo };
  });
}

/**
 * Conta nova: começa sem plano contratado. Sem teste grátis desde out/2026
 * (DIAS_DE_TESTE = 0): fica SOMENTE LEITURA até o primeiro pagamento ser
 * confirmado — aí o plano escolhido libera sozinho (assinaturas.js).
 */
export async function iniciaTeste(casaId, hoje, c = null) {
  const q = c ? (s, p) => c.query(s, p) : consulta;
  const r = await q(
    `UPDATE casa SET teste_ate = $2, plano_desde = COALESCE(plano_desde, now())
      WHERE id = $1 AND teste_ate IS NULL AND plano_desde IS NULL RETURNING id`,
    [casaId, DIAS_DE_TESTE > 0 ? fimDoTeste(hoje) : null]);
  if (r.rowCount) {
    await q(`INSERT INTO plano_historico (casa_id, de, para, ate, origem) VALUES ($1, NULL, 'nenhum', NULL, 'cadastro')`, [casaId]);
  }
  return r.rowCount > 0;
}

/** Quantos cadastros de um tipo a casa já tem — para os limites do plano. */
export async function quantos(casaId, tipo) {
  const tabela = { clientes: 'cliente', fornecedores: 'fornecedor', produtos: 'produto' }[tipo];
  if (!tabela) return 0;
  const extra = tabela === 'produto' ? ' AND ativo' : '';
  return Number((await consulta(`SELECT count(*) FROM ${tabelaSegura(tabela)} WHERE casa_id = $1${extra}`, [casaId])).rows[0].count);
}
