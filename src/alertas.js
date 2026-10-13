/**
 * IA proativa (documento mestre, seção 5): o sistema fala PRIMEIRO.
 *
 * Detectores por regra e estatística, calculados no banco — auditáveis e sem
 * custo de modelo. Cada um devolve alertas no formato da Control Tower
 * (tarefas.js → abreTarefa), com uma CHAVE que não repete enquanto a tarefa
 * estiver aberta:
 *
 *   · queda de vendas   — últimos 7 dias × média das 4 semanas anteriores;
 *   · cliente grande sumindo — os 20% que mais compram, fora do ritmo deles;
 *   · inadimplência subindo — % do que venceu nos últimos 30 dias e atrasou,
 *                              contra os 30 dias anteriores;
 *   · margem caindo     — margem bruta dos últimos 30 dias × 30 anteriores,
 *                          com os produtos cujo custo mais subiu;
 *   · estoque parado    — dinheiro em produto sem venda há 90 dias (1× por mês);
 *   · caixa fora do padrão (PDV) — cancelamentos, descontos e gaveta aberta
 *                          sem venda acima do normal num turno (pdv/anomalias.js);
 *   · maquininha (PDV)  — taxa cobrada acima da contratada e cartão que não
 *                          caiu na data prevista (pdv/recebiveis.js).
 *
 * Quem roda: o agendador (diario.js → varreAlertas), de hora em hora, e o
 * resumo diário. Abrir o painel continua atualizando as tarefas também.
 */
import { consulta } from './banco.js';
import { clientesComMedidas } from './crm/metricas.js';
import { anomaliasDoCaixa } from './pdv/anomalias.js';
import { alertasDaMaquininha } from './pdv/recebiveis.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (v) => `${String(Math.round(v * 10) / 10).replace('.', ',')}%`;
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
/** Segunda-feira da semana de `iso` (a chave semanal: o mesmo alerta não volta na mesma semana). */
export const semanaDe = (iso) => {
  const d = new Date(Date.parse(`${iso}T12:00:00Z`));
  return somaDias(iso, -((d.getUTCDay() + 6) % 7));
};

// ------------------------------------------------------------------ puras

/**
 * Queda de vendas. `semana` = receita e quantidade dos últimos 7 dias;
 * `anteriores` = as 4 semanas antes delas (uma linha por semana).
 * Só alerta com base que significa alguma coisa (R$ 500/semana e 5 vendas).
 */
export function quedaDeVendas({ semana, anteriores, hoje }) {
  const base = anteriores.filter((s) => s.receita > 0);
  if (base.length < 2) return null;
  const media = base.reduce((s, x) => s + x.receita, 0) / anteriores.length;
  const mediaN = base.reduce((s, x) => s + x.vendas, 0) / anteriores.length;
  if (media < 500 || mediaN < 5) return null;
  const queda = (media - semana.receita) / media;
  if (queda < 0.2) return null;
  const pelaQtd = semana.vendas < mediaN * 0.85;
  return {
    origem: 'ia', chave: `ia:queda:${semanaDe(hoje)}`, nivel: queda >= 0.35 ? 'vermelho' : 'ambar',
    titulo: `Vendas caíram ${pct(queda * 100)} nos últimos 7 dias`,
    detalhe: `${reais(semana.receita)} em ${semana.vendas} venda${semana.vendas === 1 ? '' : 's'}, contra a média de ${reais(media)} por semana. ` +
      (pelaQtd ? 'Menos clientes comprando: vale uma campanha para quem está sumindo.' : 'O número de vendas se manteve; o ticket caiu: confira descontos e mix.'),
    prazo: somaDias(hoje, 2), link: '/gerencial/mes', valor: cent(media - semana.receita),
  };
}

/** Clientes grandes (os 20% que mais compram) fora do ritmo deles. No máximo 3, os de mais valor. */
export function clientesGrandesSumindo(clientes, hoje) {
  return clientes.filter((c) => c.maior && (c.segmento === 'sumindo' || c.segmento === 'perdido') && c.compras >= 2)
    .sort((a, b) => b.total - a.total).slice(0, 3)
    .map((c) => ({
      origem: 'ia', chave: `ia:cliente:${c.id}:${c.ultima}`, nivel: c.segmento === 'perdido' ? 'vermelho' : 'ambar',
      titulo: `${c.nome} parou de comprar (${c.parado} dias)`,
      detalhe: `Um dos seus maiores clientes: ${reais(c.total)} em ${c.compras} compras, costuma voltar a cada ${c.ritmo ?? '?'} dias. Última compra em ${ddmm(c.ultima)}. Ligue ou mande uma mensagem.`,
      prazo: somaDias(hoje, 3), link: `/clientes/${c.id}`, valor: cent(c.ticket),
    }));
}

/**
 * Inadimplência subindo: do que venceu em cada janela de 30 dias, quanto
 * atrasou (pago depois do vencimento ou ainda em aberto).
 */
export function inadimplenciaSubindo({ atual, anterior, hoje }) {
  if (!(atual.venceu > 0)) return null;
  const taxa = atual.atrasou / atual.venceu;
  const antes = anterior.venceu > 0 ? anterior.atrasou / anterior.venceu : 0;
  if (taxa < 0.15 || atual.atrasou < 300) return null;
  if (antes > 0 && taxa < antes * 1.3) return null;
  return {
    origem: 'ia', chave: `ia:inadimplencia:${semanaDe(hoje)}`, nivel: taxa >= 0.3 ? 'vermelho' : 'ambar',
    titulo: `Atrasos subiram: ${pct(taxa * 100)} do que venceu no mês atrasou`,
    detalhe: `${reais(atual.atrasou)} de ${reais(atual.venceu)} venceram nos últimos 30 dias e atrasaram${antes > 0 ? ` (eram ${pct(antes * 100)} no mês anterior)` : ''}. Cobre os vencidos e reveja o limite de quem vende a prazo.`,
    prazo: somaDias(hoje, 2), link: '/relatorios/inadimplentes', valor: cent(atual.atrasou),
  };
}

/** Margem bruta caindo 3 pontos ou mais, com os produtos cujo custo mais subiu. */
export function margemCaindo({ atual, anterior, custos = [], hoje }) {
  if (atual.receita < 2000 || anterior.receita < 2000) return null;
  const m1 = (atual.receita - atual.custo) / atual.receita * 100;
  const m0 = (anterior.receita - anterior.custo) / anterior.receita * 100;
  if (m0 - m1 < 3) return null;
  const quem = custos.filter((p) => p.subiu > 0.05).slice(0, 3);
  return {
    origem: 'ia', chave: `ia:margem:${semanaDe(hoje)}`, nivel: m0 - m1 >= 6 ? 'vermelho' : 'ambar',
    titulo: `Margem caiu de ${pct(m0)} para ${pct(m1)}`,
    detalhe: (quem.length
      ? `Custo que mais subiu: ${quem.map((p) => `${p.nome} (+${pct(p.subiu * 100)})`).join(', ')}. Reveja o preço de venda ou negocie com o fornecedor.`
      : 'Mais desconto ou mais venda de itens de margem baixa. Confira os descontos e o mix.'),
    prazo: somaDias(hoje, 5), link: '/relatorios/margem', valor: cent((m0 - m1) / 100 * atual.receita),
  };
}

/** Estoque parado há 90 dias que vale a pena olhar (R$ 1.000+). Uma vez por mês. */
export function estoqueParado({ valor, produtos, hoje }) {
  if (!(valor >= 1000) || !produtos) return null;
  return {
    origem: 'ia', chave: `ia:parado:${hoje.slice(0, 7)}`, nivel: 'azul',
    titulo: `${reais(valor)} parados em estoque (${produtos} produto${produtos === 1 ? '' : 's'})`,
    detalhe: 'Sem venda há 90 dias. Uma promoção ou um kit transforma esse estoque em caixa.',
    prazo: somaDias(hoje, 7), link: '/relatorios/estoque', valor: cent(valor),
  };
}

// --------------------------------------------------------------- consultas

async function semanas(casaId, hoje) {
  const r = (await consulta(
    `SELECT ((($2::date - 1) - data) / 7)::int AS s, COUNT(*)::int AS vendas, COALESCE(SUM(total), 0)::float AS receita
       FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data BETWEEN $2::date - 35 AND $2::date - 1
      GROUP BY 1`, [casaId, hoje])).rows;
  const de = (s) => r.find((x) => x.s === s) ?? { vendas: 0, receita: 0 };
  return { semana: de(0), anteriores: [1, 2, 3, 4].map(de) };
}

async function atrasos(casaId, hoje) {
  const r = (await consulta(
    `SELECT (data_caixa >= $2::date - 30) AS atual, SUM(valor)::float AS venceu,
            SUM(valor) FILTER (WHERE (situacao = 'pendente') OR (baixado_em IS NOT NULL AND baixado_em > data_caixa))::float AS atrasou
       FROM movimento
      WHERE casa_id = $1 AND tipo = 'entrada' AND bolso = 'negocio' AND cancelado_em IS NULL AND auto_liquida IS NOT TRUE
        AND data_caixa BETWEEN $2::date - 60 AND $2::date - 1 AND (situacao = 'pendente' OR baixado_em IS NOT NULL)
      GROUP BY 1`, [casaId, hoje])).rows;
  const de = (a) => { const x = r.find((l) => l.atual === a); return { venceu: x?.venceu ?? 0, atrasou: x?.atrasou ?? 0 }; };
  return { atual: de(true), anterior: de(false) };
}

async function margens(casaId, hoje) {
  const r = (await consulta(
    `SELECT (data >= $2::date - 30) AS atual, COALESCE(SUM(total), 0)::float AS receita, COALESCE(SUM(custo_total), 0)::float AS custo
       FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data BETWEEN $2::date - 60 AND $2::date - 1 GROUP BY 1`, [casaId, hoje])).rows;
  const de = (a) => r.find((l) => l.atual === a) ?? { receita: 0, custo: 0 };
  const custos = (await consulta(
    `SELECT COALESCE(p.nome, vi.descricao) AS nome,
            AVG(vi.custo_unitario) FILTER (WHERE v.data >= $2::date - 30)::float AS c1,
            AVG(vi.custo_unitario) FILTER (WHERE v.data <  $2::date - 30)::float AS c0,
            SUM(vi.total) FILTER (WHERE v.data >= $2::date - 30)::float AS receita
       FROM venda_item vi JOIN venda v ON v.id = vi.venda_id LEFT JOIN produto p ON p.id = vi.produto_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2::date - 60 AND $2::date - 1 AND vi.custo_unitario > 0
      GROUP BY 1`, [casaId, hoje])).rows
    .filter((x) => x.c0 > 0 && x.c1 > 0)
    .map((x) => ({ nome: x.nome, subiu: x.c1 / x.c0 - 1, peso: (x.c1 / x.c0 - 1) * (x.receita ?? 0) }))
    .sort((a, b) => b.peso - a.peso);
  return { atual: de(true), anterior: de(false), custos };
}

async function parado(casaId, hoje) {
  return (await consulta(
    `SELECT COALESCE(SUM(p.estoque * p.custo), 0)::float AS valor, COUNT(*)::int AS produtos
       FROM produto p
      WHERE p.casa_id = $1 AND p.tipo = 'produto' AND p.ativo IS NOT FALSE AND p.estoque > 0 AND p.criado_em < $2::date - 90
        AND NOT EXISTS (SELECT 1 FROM venda_item vi JOIN venda v ON v.id = vi.venda_id
                         WHERE vi.produto_id = p.id AND v.status = 'confirmada' AND v.data >= $2::date - 90)`, [casaId, hoje])).rows[0];
}

/**
 * Todos os alertas de hoje para a empresa. Um detector que falha não derruba
 * os outros (cada um isolado). `crm`: o plano tem o CRM (cliente sumindo);
 * `pdv`: tem o PDV (caixa fora do padrão).
 */
export async function detecta(casaId, hoje, { crm = true, pdv = true } = {}) {
  const seguro = (p) => p.catch((e) => { console.error('alerta:', e.message); return null; });
  const [s, a, m, p, cl, cx, mq] = await Promise.all([
    seguro(semanas(casaId, hoje)), seguro(atrasos(casaId, hoje)), seguro(margens(casaId, hoje)), seguro(parado(casaId, hoje)),
    crm ? seguro(clientesComMedidas(casaId, hoje)) : null, pdv ? seguro(anomaliasDoCaixa(casaId, hoje)) : null,
    pdv ? seguro(alertasDaMaquininha(casaId, hoje)) : null,
  ]);
  return [
    s && quedaDeVendas({ ...s, hoje }),
    ...(cl ? clientesGrandesSumindo(cl.clientes, hoje) : []),
    a && inadimplenciaSubindo({ ...a, hoje }),
    m && margemCaindo({ ...m, hoje }),
    p && estoqueParado({ ...p, hoje }),
    ...(cx ?? []),
    ...(mq ?? []),
  ].filter(Boolean);
}
