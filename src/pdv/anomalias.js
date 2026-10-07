/**
 * Caixa fora do padrão: prevenção de perdas para o dono que não está na loja.
 *
 * Para cada turno dos últimos 2 dias, compara com o normal da própria loja
 * (a mediana dos turnos dos últimos 60 dias):
 *   · cancelamentos — 3+ e a fatia cancelada ≥ 2× o normal (e ≥ 5%);
 *   · descontos     — fatia de desconto ≥ 2× o normal (e ≥ 8%, R$ 100+);
 *   · gaveta aberta sem venda — 5+ vezes e ≥ 2× o normal;
 *   · quebra que se repete — o mesmo operador com falta de R$ 20+ em 3 dos
 *     últimos 10 turnos dele.
 * Viram alertas da Control Tower (alertas.js), um por turno, sem repetir.
 */
import { consulta } from '../banco.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pct = (v) => `${String(Math.round(v * 1000) / 10).replace('.', ',')}%`;
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

export function mediana(xs) {
  const v = xs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return 0;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/**
 * Pura. `turnos`: [{ id, numero, operador, dia, vendas, total, cancelados, cancelado, descontos, gavetas, diferenca }]
 * (os dos últimos 60 dias, do mais novo ao mais velho). `recentes`: ids dos turnos a julgar.
 */
export function julgaTurnos(turnos, recentes, hoje) {
  const base = turnos.filter((t) => !recentes.includes(t.id) && t.vendas > 0);
  const bruto = (t) => t.total + t.cancelado + t.descontos;
  const normal = {
    cancel: mediana(base.map((t) => t.cancelado / Math.max(1, bruto(t)))),
    desconto: mediana(base.map((t) => t.descontos / Math.max(1, bruto(t)))),
    gavetas: mediana(base.map((t) => t.gavetas)),
  };
  const comparavel = base.length >= 5;
  const out = [];
  for (const t of turnos.filter((x) => recentes.includes(x.id))) {
    const b = Math.max(1, bruto(t));
    const quem = `Caixa ${t.numero} (${t.operador}, ${t.dia.split('-').reverse().slice(0, 2).join('/')})`;
    const fc = t.cancelado / b;
    if (t.cancelados >= 3 && fc >= 0.05 && (!comparavel || fc >= 2 * normal.cancel)) {
      out.push({ origem: 'pdv', chave: `pdv:cancel:${t.id}`, nivel: fc >= 0.15 ? 'vermelho' : 'ambar',
        titulo: `${quem}: ${t.cancelados} vendas canceladas (${reais(t.cancelado)})`,
        detalhe: `${pct(fc)} do movimento do turno${comparavel ? `; o normal da loja é ${pct(normal.cancel)}` : ''}. Confira os motivos em Vendas do caixa.`,
        prazo: somaDias(hoje, 1), link: '/pdv/relatorio', valor: cent(t.cancelado) });
    }
    const fd = t.descontos / b;
    if (t.descontos >= 100 && fd >= 0.08 && (!comparavel || fd >= 2 * normal.desconto)) {
      out.push({ origem: 'pdv', chave: `pdv:desconto:${t.id}`, nivel: fd >= 0.15 ? 'vermelho' : 'ambar',
        titulo: `${quem}: ${reais(t.descontos)} em descontos`,
        detalhe: `${pct(fd)} das vendas do turno${comparavel ? `; o normal da loja é ${pct(normal.desconto)}` : ''}. Reveja o limite de desconto sem gerente.`,
        prazo: somaDias(hoje, 1), link: '/pdv/relatorio', valor: cent(t.descontos) });
    }
    if (t.gavetas >= 5 && (!comparavel || t.gavetas >= 2 * Math.max(1, normal.gavetas))) {
      out.push({ origem: 'pdv', chave: `pdv:gaveta:${t.id}`, nivel: 'ambar',
        titulo: `${quem}: gaveta aberta ${t.gavetas} vezes sem venda`,
        detalhe: `${comparavel ? `O normal da loja é ${Math.round(normal.gavetas)} por turno. ` : ''}Os motivos ficam na auditoria.`,
        prazo: somaDias(hoje, 1), link: '/auditoria', valor: null });
    }
  }
  // quebra que se repete, por operador (últimos 10 turnos fechados dele)
  const porOperador = new Map();
  for (const t of turnos) if (t.diferenca !== null) (porOperador.get(t.operador) ?? porOperador.set(t.operador, []).get(t.operador)).push(t);
  for (const [op, ts] of porOperador) {
    const ult = ts.slice(0, 10);
    const faltas = ult.filter((t) => t.diferenca <= -20);
    if (faltas.length >= 3 && recentes.includes(ult[0]?.id) && ult[0].diferenca <= -20) {
      const soma = faltas.reduce((s, t) => s + t.diferenca, 0);
      out.push({ origem: 'pdv', chave: `pdv:quebra:${op}:${ult[0].id}`, nivel: 'vermelho',
        titulo: `${op}: falta no caixa em ${faltas.length} dos últimos ${ult.length} turnos`,
        detalhe: `Somam ${reais(Math.abs(soma))}. Converse com o operador e confira o fechamento cego.`,
        prazo: somaDias(hoje, 1), link: '/pdv/relatorio', valor: cent(Math.abs(soma)) });
    }
  }
  return out;
}

/** Os turnos dos últimos 60 dias e o julgamento dos fechados/abertos nos últimos 2 dias. */
export async function anomaliasDoCaixa(casaId, hoje) {
  const turnos = (await consulta(
    `SELECT s.id, s.numero, s.operador, (s.aberto_em AT TIME ZONE 'America/Sao_Paulo')::date::text AS dia,
            s.diferenca::float AS diferenca,
            COALESCE(v.n, 0)::int AS vendas, COALESCE(v.total, 0)::float AS total, COALESCE(v.descontos, 0)::float AS descontos,
            COALESCE(o.n, 0)::int AS cancelados, COALESCE(o.valor, 0)::float AS cancelado,
            COALESCE(g.n, 0)::int AS gavetas
       FROM caixa_sessao s
       -- venda.desconto já é a soma dos itens (à mão + promoção + rateio do total); a promoção
       -- automática é decisão do dono e não entra na conta do operador
       LEFT JOIN LATERAL (
         SELECT count(*) FILTER (WHERE vv.status = 'confirmada') AS n, sum(vv.total) FILTER (WHERE vv.status = 'confirmada') AS total,
                sum(vv.desconto - COALESCE((SELECT sum(vi.desconto_promocao) FROM venda_item vi WHERE vi.venda_id = vv.id), 0)) FILTER (WHERE vv.status = 'confirmada') AS descontos
           FROM venda vv WHERE vv.casa_id = s.casa_id AND vv.caixa_sessao_id = s.id) v ON true
       LEFT JOIN LATERAL (SELECT count(*) AS n, sum(valor) AS valor FROM caixa_operacao WHERE sessao_id = s.id AND tipo = 'cancelamento') o ON true
       LEFT JOIN LATERAL (SELECT count(*) AS n FROM auditoria a WHERE a.casa_id = s.casa_id AND a.entidade = 'gaveta' AND a.acao = 'abriu' AND a.entidade_id = s.id::text) g ON true
      WHERE s.casa_id = $1 AND s.aberto_em >= $2::date - 60
      ORDER BY s.aberto_em DESC`, [casaId, hoje])).rows;
  if (!turnos.length) return [];
  const recentes = turnos.filter((t) => t.dia >= somaDias(hoje, -2)).map((t) => t.id);
  return julgaTurnos(turnos, recentes, hoje);
}
