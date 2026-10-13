/**
 * Control Tower (PROPOSTA-ESTRATEGICA, 2.2): alerta que vira AÇÃO com dono
 * e prazo. As regras olham o que já existe — caixa, cobrança, estoque,
 * orçamento, contratos, aprovações — e abrem tarefas numeradas (#12), sem
 * repetir a mesma enquanto estiver aberta (chave). A tarefa pode ser
 * encaminhada ao responsável pelo WhatsApp, que responde "feito 12".
 *
 * Regras simples e auditáveis, calculadas no banco: nada de IA aqui.
 */
import { consulta, transacao } from './banco.js';
import { alertasDeValidade } from './lote.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Abre a tarefa (se ainda não houver uma aberta com a mesma chave). */
export async function abreTarefa(casaId, t) {
  return transacao(async (c) => {
    if (t.chave) {
      const ja = (await c.query(`SELECT id, numero FROM tarefa WHERE casa_id = $1 AND chave = $2 AND situacao = 'aberta'`, [casaId, t.chave])).rows[0];
      if (ja) return { ...ja, ja: true };
    }
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`tarefa:${casaId}`]);
    const numero = (await c.query('SELECT COALESCE(MAX(numero), 0) + 1 AS n FROM tarefa WHERE casa_id = $1', [casaId])).rows[0].n;
    const r = (await c.query(
      `INSERT INTO tarefa (casa_id, numero, titulo, detalhe, link, origem, chave, nivel, responsavel_id, prazo)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, numero`,
      [casaId, numero, String(t.titulo).slice(0, 200), t.detalhe ? String(t.detalhe).slice(0, 1000) : null, t.link ?? null,
        t.origem ?? 'manual', t.chave ?? null, t.nivel ?? 'ambar', t.responsavelId ?? null, t.prazo ?? null])).rows[0];
    return { ...r, nova: true };
  });
}

/** As regras: devolve as tarefas que deveriam existir hoje (pura sobre os dados). */
export function regras({ hoje, acoes = [], estoque = [], estouradas = [], contratos = [], aprovacoes = 0, validade = null }) {
  const mes = hoje.slice(0, 7);
  const t = [];
  for (const a of acoes) {
    t.push({ origem: 'painel', chave: `painel:${mes}:${String(a.titulo).slice(0, 80)}`, titulo: a.titulo, detalhe: a.texto ?? null,
      nivel: a.nivel === 'vermelho' ? 'vermelho' : 'ambar', prazo: somaDias(hoje, a.nivel === 'vermelho' ? 1 : 3), link: a.link ?? null });
  }
  for (const p of estoque) {
    t.push({ origem: 'estoque', chave: `estoque:${p.id}`, titulo: `Repor ${p.nome}: acaba em ${p.dias} dia${p.dias === 1 ? '' : 's'}`,
      detalhe: `Estoque ${p.estoque}, vende ${String(p.porDia).replace('.', ',')} por dia. Sugestão: pedir ${p.sugestao}.`, nivel: p.dias <= 3 ? 'vermelho' : 'ambar',
      prazo: somaDias(hoje, Math.max(0, p.dias - 2)), link: '/compras/reposicao' });
  }
  for (const e of estouradas) {
    t.push({ origem: 'orcamento', chave: `orcamento:${mes}:${e.categoria}`, titulo: `Orçamento estourado: ${e.rotulo} (${e.desvioPct}% acima)`,
      detalhe: `Orçado ${reais(e.orcado)}, realizado ${reais(e.realizado)} no mês.`, nivel: 'ambar', prazo: somaDias(hoje, 5), link: '/gerencial/orcamento' });
  }
  for (const c of contratos) {
    t.push({ origem: 'contrato', chave: `contrato:${c.id}:${c.evento}:${c.data}`, titulo: c.evento === 'fim' ? `Contrato "${c.rotulo}" termina em ${c.data.split('-').reverse().join('/')}` : `Reajuste do contrato "${c.rotulo}" em ${c.data.split('-').reverse().join('/')}`,
      detalhe: c.evento === 'fim' ? 'Renovar, renegociar ou encerrar.' : `Índice: ${String(c.indice ?? '').toUpperCase()}. Confira e avise o cliente.`, nivel: 'azul', prazo: c.data, link: '/contratos' });
  }
  // lote e validade (lote.js): vencido com saldo é dinheiro parado; vencendo em 30 dias, dá para promover ou devolver
  if (validade?.total?.vencidos) {
    t.push({ origem: 'validade', chave: `validade:vencido:${hoje}`, titulo: `${validade.total.vencidos} lote${validade.total.vencidos === 1 ? '' : 's'} vencido${validade.total.vencidos === 1 ? '' : 's'} com saldo (${reais(validade.total.valorVencido)})`,
      detalhe: `Tire da prateleira: descarte (contagem) ou devolva ao fornecedor. ${validade.vencidos.slice(0, 5).map((l) => `${l.produto} lote ${l.lote}`).join('; ')}`, nivel: 'vermelho', prazo: hoje, link: '/estoque/lotes' });
  }
  if (validade?.total?.vencendo) {
    t.push({ origem: 'validade', chave: `validade:vencendo:${hoje.slice(0, 7)}`, titulo: `${validade.total.vencendo} lote${validade.total.vencendo === 1 ? '' : 's'} vence${validade.total.vencendo === 1 ? '' : 'm'} em até 30 dias (${reais(validade.total.valorVencendo)})`,
      detalhe: `Faça promoção ou combine a troca com o fornecedor. ${validade.vencendo.slice(0, 5).map((l) => `${l.produto} lote ${l.lote} (${l.validade.split('-').reverse().join('/')})`).join('; ')}`, nivel: 'ambar', prazo: validade.vencendo[0]?.validade ?? hoje, link: '/estoque/lotes' });
  }
  if (aprovacoes > 0) {
    t.push({ origem: 'aprovacao', chave: `aprovacao:${hoje}`, titulo: `${aprovacoes} aprovaç${aprovacoes === 1 ? 'ão pendente' : 'ões pendentes'}`,
      detalhe: 'Pagamentos ou cancelamentos acima da alçada esperando decisão.', nivel: 'vermelho', prazo: hoje, link: '/aprovacoes' });
  }
  return t;
}

/** Produtos que acabam em até `dias` no ritmo dos últimos 30 dias. */
export async function estoqueAcabando(casaId, hoje, dias = 7) {
  const r = (await consulta(
    `SELECT p.id, p.nome, p.estoque::float AS estoque, COALESCE(p.estoque_minimo, 0)::float AS minimo,
            COALESCE(SUM(vi.quantidade) FILTER (WHERE v.data >= $2::date - 30), 0)::float AS vendido30
       FROM produto p
       LEFT JOIN venda_item vi ON vi.produto_id = p.id
       LEFT JOIN venda v ON v.id = vi.venda_id AND v.status = 'confirmada'
      WHERE p.casa_id = $1 AND p.tipo = 'produto' AND p.ativo IS NOT FALSE
      GROUP BY p.id`, [casaId, hoje])).rows;
  return r.map((p) => {
    const porDia = Math.round((p.vendido30 / 30) * 100) / 100;
    const d = porDia > 0 ? Math.floor(p.estoque / porDia) : null;
    return { ...p, porDia, dias: d, sugestao: Math.max(0, Math.ceil(porDia * 30 + p.minimo - p.estoque)) };
  }).filter((p) => p.dias !== null && p.dias <= dias).sort((a, b) => a.dias - b.dias);
}

/** Contratos com reajuste ou fim nos próximos 30 dias. */
async function contratosProximos(casaId, hoje) {
  return (await consulta(
    `SELECT id, rotulo, indice_reajuste AS indice, proximo_reajuste::text AS reajuste, fim::text AS fim FROM recorrente
      WHERE casa_id = $1 AND contrato AND (fim IS NULL OR fim >= $2::date)
        AND ((proximo_reajuste BETWEEN $2::date AND $2::date + 30) OR (fim BETWEEN $2::date AND $2::date + 30))`, [casaId, hoje])).rows
    .flatMap((c) => [
      ...(c.reajuste && c.reajuste <= somaDias(hoje, 30) ? [{ id: c.id, rotulo: c.rotulo, indice: c.indice, evento: 'reajuste', data: c.reajuste }] : []),
      ...(c.fim && c.fim <= somaDias(hoje, 30) ? [{ id: c.id, rotulo: c.rotulo, evento: 'fim', data: c.fim }] : []),
    ]);
}

/** Roda as regras e abre o que faltar. Devolve quantas abriu. */
export async function atualizaTarefas(casaId, hoje, { acoes = [], estouradas = [] } = {}) {
  const [estoque, contratos, aprov, validade] = await Promise.all([
    estoqueAcabando(casaId, hoje).catch(() => []),
    contratosProximos(casaId, hoje).catch(() => []),
    consulta(`SELECT count(*)::int n FROM aprovacao WHERE casa_id = $1 AND situacao = 'pendente'`, [casaId]).then((r) => r.rows[0].n).catch(() => 0),
    alertasDeValidade(casaId, hoje).catch(() => null),
  ]);
  let novas = 0;
  for (const t of regras({ hoje, acoes, estoque, estouradas, contratos, aprovacoes: aprov, validade })) {
    const r = await abreTarefa(casaId, t);
    if (r.nova) novas++;
  }
  return { novas };
}

export async function tarefasDaCasa(casaId, { situacao = 'aberta', responsavelId = null, limite = 100 } = {}) {
  return (await consulta(
    `SELECT t.*, t.prazo::text AS prazo, f.nome AS responsavel, f.telefone AS responsavel_tel
       FROM tarefa t LEFT JOIN funcionario f ON f.id = t.responsavel_id
      WHERE t.casa_id = $1 AND ($2::text IS NULL OR t.situacao = $2) AND ($3::uuid IS NULL OR t.responsavel_id = $3)
      ORDER BY (t.situacao = 'aberta') DESC, CASE t.nivel WHEN 'vermelho' THEN 0 WHEN 'ambar' THEN 1 ELSE 2 END, t.prazo NULLS LAST, t.numero DESC
      LIMIT $4`, [casaId, situacao, responsavelId, limite])).rows;
}

export async function atribui(casaId, id, { responsavelId = null, prazo = null }) {
  const r = await consulta(`UPDATE tarefa SET responsavel_id = $3, prazo = $4 WHERE casa_id = $1 AND id = $2 RETURNING numero`,
    [casaId, id, responsavelId || null, /^\d{4}-\d{2}-\d{2}$/.test(prazo ?? '') ? prazo : null]);
  return r.rowCount ? { ok: true } : { erro: 'Tarefa não encontrada.' };
}

export async function conclui(casaId, { id = null, numero = null }, { pessoaId = null, situacao = 'feita' } = {}) {
  const r = await consulta(
    `UPDATE tarefa SET situacao = $4, feita_em = now(), feita_por = $5
      WHERE casa_id = $1 AND (id = $2 OR numero = $3) AND situacao = 'aberta' RETURNING numero, titulo`,
    [casaId, id, numero, situacao === 'descartada' ? 'descartada' : 'feita', pessoaId]);
  return r.rowCount ? { ok: true, ...r.rows[0] } : { erro: 'Tarefa não encontrada ou já fechada.' };
}

/** O texto que vai ao responsável no WhatsApp. */
export function textoDaTarefa(t, empresa = '') {
  const prazo = t.prazo ? ` · prazo ${String(t.prazo).slice(0, 10).split('-').reverse().join('/')}` : '';
  return `📋 *Tarefa #${t.numero}*${empresa ? ` — ${empresa}` : ''}\n*${t.titulo}*${t.detalhe ? `\n${t.detalhe}` : ''}${prazo}\n\nQuando terminar, responda: _feito ${t.numero}_`;
}

export async function marcaEncaminhada(casaId, id) {
  await consulta('UPDATE tarefa SET encaminhada_em = now() WHERE casa_id = $1 AND id = $2', [casaId, id]);
}
