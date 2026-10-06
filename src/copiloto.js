/**
 * Copiloto de decisão (PROPOSTA-ESTRATEGICA, 2.3): "como foi o mês?"
 *
 *   · O QUE aconteceu: vendas, ticket, margem e resultado, contra o mesmo
 *     trecho do mês passado (dia 1 até hoje × dia 1 até o mesmo dia);
 *   · POR QUÊ: a variação da receita dividida em VOLUME (mais/menos vendas) e
 *     TICKET (valor médio), e os clientes e produtos que mais explicam;
 *     despesas fora do padrão (acima de 30% da média de 3 meses);
 *   · O QUE FAZER: as ações de maior impacto, prontas para virar tarefa.
 *
 * Tudo calculado no banco, por regra — auditável e sem custo. A IA (modelo
 * rápido) só reescreve em tom de conversa, quando ligada (COPILOTO_IA=1); se
 * falhar ou estiver desligada, vale o texto montado aqui.
 */
import Anthropic from '@anthropic-ai/sdk';
import { consulta } from './banco.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const pctTxt = (v) => `${v > 0 ? '+' : ''}${String(Math.round(v * 10) / 10).replace('.', ',')}%`;
const dias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Os dois trechos: dia 1 até hoje, e o mesmo trecho do mês anterior. Pura. */
export function trechos(hoje) {
  const [a, m, d] = hoje.split('-').map(Number);
  const ini = `${hoje.slice(0, 8)}01`;
  const ant = new Date(Date.UTC(a, m - 2, 1));
  const ultimoAnt = new Date(Date.UTC(a, m - 1, 0)).getUTCDate();
  const iniAnt = ant.toISOString().slice(0, 10);
  const fimAnt = `${iniAnt.slice(0, 8)}${String(Math.min(d, ultimoAnt)).padStart(2, '0')}`;
  return { atual: { de: ini, ate: hoje }, anterior: { de: iniAnt, ate: fimAnt } };
}

/** Variação da receita em volume e ticket (pura): soma exata das duas partes. */
export function decompoe({ n0, r0, n1, r1 }) {
  const t0 = n0 ? r0 / n0 : 0, t1 = n1 ? r1 / n1 : 0;
  const volume = cent((n1 - n0) * t0);
  const ticket = cent(r1 - r0 - volume);
  return { volume, ticket, t0: cent(t0), t1: cent(t1) };
}

async function vendasDe(casaId, p) {
  return (await consulta(`SELECT COUNT(*)::int AS n, COALESCE(SUM(total), 0)::float AS r, COALESCE(SUM(custo_total), 0)::float AS c
    FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data BETWEEN $2 AND $3`, [casaId, p.de, p.ate])).rows[0];
}

async function porDimensao(casaId, t, dim) {
  const sql = dim === 'cliente'
    ? `SELECT COALESCE(cl.nome, 'Balcão') AS nome,
              SUM(v.total) FILTER (WHERE v.data BETWEEN $2 AND $3)::float AS atual, SUM(v.total) FILTER (WHERE v.data BETWEEN $4 AND $5)::float AS antes
         FROM venda v LEFT JOIN cliente cl ON cl.id = v.cliente_id
        WHERE v.casa_id = $1 AND v.status = 'confirmada' AND (v.data BETWEEN $2 AND $3 OR v.data BETWEEN $4 AND $5) GROUP BY 1`
    : `SELECT COALESCE(p.nome, vi.descricao) AS nome,
              SUM(vi.quantidade * vi.preco_unitario) FILTER (WHERE v.data BETWEEN $2 AND $3)::float AS atual,
              SUM(vi.quantidade * vi.preco_unitario) FILTER (WHERE v.data BETWEEN $4 AND $5)::float AS antes
         FROM venda_item vi JOIN venda v ON v.id = vi.venda_id LEFT JOIN produto p ON p.id = vi.produto_id
        WHERE v.casa_id = $1 AND v.status = 'confirmada' AND (v.data BETWEEN $2 AND $3 OR v.data BETWEEN $4 AND $5) GROUP BY 1`;
  return (await consulta(sql, [casaId, t.atual.de, t.atual.ate, t.anterior.de, t.anterior.ate])).rows
    .map((x) => ({ nome: x.nome, atual: cent(x.atual), antes: cent(x.antes), dif: cent((x.atual ?? 0) - (x.antes ?? 0)) }))
    .sort((a, b) => Math.abs(b.dif) - Math.abs(a.dif)).slice(0, 3);
}

/** Despesas do mês acima de 30% da média dos 3 meses anteriores (no mesmo trecho de dias). */
async function despesasFora(casaId, hoje) {
  const r = (await consulta(
    `WITH m AS (
       SELECT c.id, c.rotulo,
              SUM(mv.valor) FILTER (WHERE mv.data_fato >= date_trunc('month', $2::date)) AS atual,
              SUM(mv.valor) FILTER (WHERE mv.data_fato >= date_trunc('month', $2::date) - interval '3 months' AND mv.data_fato < date_trunc('month', $2::date)) / 3 AS media
         FROM movimento mv JOIN categoria c ON c.id = mv.categoria
        WHERE mv.casa_id = $1 AND mv.bolso = 'negocio' AND mv.tipo = 'saida' AND mv.cancelado_em IS NULL
          AND c.grupo_gerencial IN ('despesa_fixa', 'custo_variavel', 'financeiro') AND mv.data_fato >= date_trunc('month', $2::date) - interval '3 months' AND mv.data_fato <= $2::date
        GROUP BY 1, 2)
     SELECT id, rotulo, atual::float, media::float FROM m WHERE media > 0 AND atual > media * 1.3 AND atual - media > 100 ORDER BY atual - media DESC LIMIT 3`, [casaId, hoje])).rows;
  return r.map((x) => ({ rotulo: x.rotulo, atual: cent(x.atual), media: cent(x.media), pct: Math.round(((x.atual - x.media) / x.media) * 100) }));
}

/** A análise completa (números, causas e ações). `acoes`: as do painel (analise.js). */
export async function comoFoiOMes(casaId, hoje, { acoes = [] } = {}) {
  const t = trechos(hoje);
  const [a, b, clientes, produtos, despesas] = await Promise.all([
    vendasDe(casaId, t.atual), vendasDe(casaId, t.anterior), porDimensao(casaId, t, 'cliente'), porDimensao(casaId, t, 'produto'), despesasFora(casaId, hoje),
  ]);
  const dec = decompoe({ n0: b.n, r0: b.r, n1: a.n, r1: a.r });
  const margem = (x) => (x.r > 0 ? Math.round(((x.r - x.c) / x.r) * 1000) / 10 : null);
  return {
    trechos: t,
    atual: { vendas: a.n, receita: cent(a.r), ticket: dec.t1, margem: margem(a) },
    anterior: { vendas: b.n, receita: cent(b.r), ticket: dec.t0, margem: margem(b) },
    variacao: cent(a.r - b.r), variacaoPct: b.r > 0 ? Math.round(((a.r - b.r) / b.r) * 1000) / 10 : null,
    efeitoVolume: dec.volume, efeitoTicket: dec.ticket,
    clientes, produtos, despesas,
    acoes: acoes.slice(0, 3).map((x) => ({ titulo: x.titulo, texto: x.texto ?? null })),
  };
}

/** O texto (WhatsApp e site), montado por regra. */
export function textoDoMes(r) {
  const l = [];
  const dia = r.trechos.atual.ate.slice(8, 10);
  l.push(`📊 *Como foi o mês* (até dia ${dia}, contra o mesmo trecho do mês passado)`);
  l.push(`Vendas: *${reais(r.atual.receita)}* em ${r.atual.vendas} venda${r.atual.vendas === 1 ? '' : 's'}${r.variacaoPct !== null ? ` (${pctTxt(r.variacaoPct)})` : ''}.`);
  if (r.atual.margem !== null) l.push(`Margem bruta: ${String(r.atual.margem).replace('.', ',')}%${r.anterior.margem !== null ? ` (era ${String(r.anterior.margem).replace('.', ',')}%)` : ''}.`);
  if (r.anterior.vendas > 0 && Math.abs(r.variacao) > 0.01) {
    l.push('', '*Por quê:*');
    l.push(`• ${r.efeitoVolume >= 0 ? 'Mais' : 'Menos'} vendas: ${r.efeitoVolume >= 0 ? '+' : '−'}${reais(Math.abs(r.efeitoVolume))} (${r.anterior.vendas} → ${r.atual.vendas})`);
    // sem venda no trecho, ticket não existe; efeito zero não explica nada
    if (r.atual.vendas > 0 && Math.abs(r.efeitoTicket) >= 0.01) {
      l.push(`• Ticket médio ${r.efeitoTicket > 0 ? 'maior' : 'menor'}: ${r.efeitoTicket > 0 ? '+' : '−'}${reais(Math.abs(r.efeitoTicket))} (${reais(r.anterior.ticket)} → ${reais(r.atual.ticket)})`);
    }
    const quem = r.clientes.filter((c) => Math.abs(c.dif) > 0).slice(0, 2);
    if (quem.length) l.push(`• Clientes que mais pesaram: ${quem.map((c) => `${c.nome} (${c.dif >= 0 ? '+' : '−'}${reais(Math.abs(c.dif))})`).join(', ')}`);
    const oque = r.produtos.filter((p) => Math.abs(p.dif) > 0).slice(0, 2);
    if (oque.length) l.push(`• Produtos: ${oque.map((p) => `${p.nome} (${p.dif >= 0 ? '+' : '−'}${reais(Math.abs(p.dif))})`).join(', ')}`);
  }
  if (r.despesas.length) {
    l.push('', '*Gastos fora do padrão:*');
    for (const d of r.despesas) l.push(`• ${d.rotulo}: ${reais(d.atual)} (média ${reais(d.media)}, +${d.pct}%)`);
  }
  if (r.acoes.length) {
    l.push('', '*O que fazer agora:*');
    r.acoes.forEach((a, i) => l.push(`${i + 1}. ${a.titulo}`));
  }
  return l.join('\n');
}

let cliente = null;
/** Reescreve em tom de conversa (opcional, modelo rápido). Sem chave ou com erro: o texto original. */
export async function narrativa(texto, { negocio = '' } = {}) {
  if (process.env.COPILOTO_IA !== '1' || !process.env.ANTHROPIC_API_KEY) return texto;
  try {
    cliente ??= new Anthropic();
    const r = await cliente.messages.create({
      model: process.env.MODELO_LEITURA_RAPIDA ?? 'claude-haiku-4-5', max_tokens: 700,
      system: 'Você é o assistente financeiro de uma pequena empresa brasileira. Reescreva o resumo em português do Brasil, em tom direto e cordial, para WhatsApp (negrito com *asteriscos*). NÃO invente nem altere nenhum número, nome ou percentual; não acrescente fatos. Mantenha as três partes: o que aconteceu, por quê e o que fazer. No máximo 1.200 caracteres.',
      messages: [{ role: 'user', content: `Empresa: ${negocio || 'a empresa'}\n\n${texto}` }],
    });
    const out = r.content?.find((c) => c.type === 'text')?.text?.trim();
    return out && out.length > 40 ? out : texto;
  } catch {
    return texto;
  }
}
