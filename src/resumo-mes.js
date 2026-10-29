/**
 * O resumo do mês, narrado no WhatsApp do dono no 1º dia útil do mês seguinte.
 *
 *   "Setembro: faturou R$ 12.400, 12% a mais que agosto. A margem caiu 3
 *    pontos (de 31% para 28%), puxada por Transporte e frete (+R$ 600). Os 3
 *    clientes que mais compraram: …"
 *
 * Os números vêm do banco, pela mesma conta do painel e da DRE (consultas.js →
 * resultado, por competência), comparados com o mês anterior e com o mesmo mês
 * do ano passado; mais as maiores altas de despesa, as contas vencidas e os
 * produtos parados. O texto é montado por REGRA (puro, testável, sem custo).
 * Com COPILOTO_IA=1 a IA pode reescrever o tom (copiloto.js → narrativa), mas
 * não os números — eles saem daqui.
 *
 * Envio: uma vez por empresa e mês (envio_diario tipo 'resumo_mes', gravado
 * ANTES de mandar e apagado se não saiu), na hora do resumo diário, e só se a
 * preferência de avisos do dono deixar ir ao WhatsApp (avisos.js) — senão
 * fica só no painel, como aviso.
 */
import { consulta } from './banco.js';
import { resultado, competencia } from './consultas.js';
import { narrativa } from './copiloto.js';
import { registraAviso } from './avisos.js';
import { planoDaCasa } from './assinatura.js';
import { proativo } from './envios.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
const virgula = (n) => String(n).replace('.', ',');

// feriados nacionais de data fixa (os móveis — Carnaval, Sexta-feira Santa,
// Corpus Christi — não caem no começo do mês, exceto em anos raros: aí o
// resumo sai um dia antes, sem prejuízo)
const FERIADOS = new Set(['01-01', '04-21', '05-01', '09-07', '10-12', '11-02', '11-15', '11-20', '12-25']);

/** O 1º dia útil (segunda a sexta, fora feriado nacional fixo) do mês de `iso`. Pura. */
export function primeiroDiaUtil(iso) {
  const [a, m] = iso.split('-').map(Number);
  for (let d = 1; d <= 7; d++) {
    const dia = `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
    const sem = new Date(Date.UTC(a, m - 1, d)).getUTCDay();
    if (sem !== 0 && sem !== 6 && !FERIADOS.has(dia.slice(5))) return dia;
  }
  return `${iso.slice(0, 8)}01`;
}
export const ehPrimeiroDiaUtil = (hoje) => primeiroDiaUtil(hoje) === hoje;

/** O mês fechado antes de `hoje`, o anterior a ele e o mesmo do ano passado. Pura. */
export function mesesDoResumo(hoje) {
  const [a, m] = hoje.split('-').map(Number);
  const mes = (ano, mm) => {
    const ini = new Date(Date.UTC(ano, mm - 1, 1));
    const fim = new Date(Date.UTC(ano, mm, 0));
    return { de: ini.toISOString().slice(0, 10), ate: fim.toISOString().slice(0, 10), nome: MESES[ini.getUTCMonth()], ano: ini.getUTCFullYear() };
  };
  return { atual: mes(a, m - 1), anterior: mes(a, m - 2), anoPassado: mes(a - 1, m - 1) };
}

const pctVar = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : null);
const margem = (r) => (r.faturamento > 0 ? Math.round((r.resultado / r.faturamento) * 1000) / 10 : null);

/** Os números do mês fechado (tudo calculado no banco). */
export async function dadosDoMes(casaId, hoje) {
  const p = mesesDoResumo(hoje);
  const [atual, anterior, anoPassado, vendas, clientes, despesas, vencidas, parados] = await Promise.all([
    resultado(casaId, p.atual.de, p.atual.ate),
    resultado(casaId, p.anterior.de, p.anterior.ate),
    resultado(casaId, p.anoPassado.de, p.anoPassado.ate),
    consulta(`SELECT count(*)::int AS n FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data BETWEEN $2 AND $3`, [casaId, p.atual.de, p.atual.ate]),
    consulta(`SELECT cl.nome, sum(v.total)::float AS total FROM venda v JOIN cliente cl ON cl.id = v.cliente_id
               WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3 GROUP BY cl.id, cl.nome ORDER BY 2 DESC LIMIT 3`, [casaId, p.atual.de, p.atual.ate]),
    // as categorias de saída que mais subiram contra o mês anterior
    consulta(`SELECT c.rotulo,
                     COALESCE(sum(m.valor) FILTER (WHERE ${competencia()} BETWEEN $2 AND $3), 0)::float AS atual,
                     COALESCE(sum(m.valor) FILTER (WHERE ${competencia()} BETWEEN $4 AND $5), 0)::float AS antes
                FROM movimento m JOIN categoria c ON c.id = m.categoria
               WHERE m.casa_id = $1 AND m.bolso = 'negocio' AND m.tipo = 'saida' AND m.cancelado_em IS NULL AND c.tipo_dre IN ('custo', 'despesa')
                 AND ${competencia()} BETWEEN $4 AND $3
               GROUP BY c.id, c.rotulo`, [casaId, p.atual.de, p.atual.ate, p.anterior.de, p.anterior.ate]),
    consulta(`SELECT count(DISTINCT cliente_id)::int AS clientes, count(*)::int AS contas, COALESCE(sum(valor - valor_baixado), 0)::float AS valor
                FROM movimento WHERE casa_id = $1 AND tipo = 'entrada' AND situacao = 'pendente' AND cancelado_em IS NULL AND data_caixa < $2::date`, [casaId, hoje]),
    // produto com estoque e sem venda nos últimos 60 dias, pelo dinheiro parado (custo × estoque)
    consulta(`SELECT p.nome, p.estoque::float AS estoque, (p.estoque * COALESCE(p.custo, 0))::float AS parado FROM produto p
               WHERE p.casa_id = $1 AND p.ativo AND p.tipo = 'produto' AND p.estoque > 0
                 AND NOT EXISTS (SELECT 1 FROM venda_item i JOIN venda v ON v.id = i.venda_id
                                  WHERE i.produto_id = p.id AND v.status = 'confirmada' AND v.data >= $2::date - 60)
               ORDER BY 3 DESC, 2 DESC LIMIT 3`, [casaId, hoje]),
  ]);
  const altas = despesas.rows.map((x) => ({ rotulo: x.rotulo, atual: cent(x.atual), antes: cent(x.antes), dif: cent(x.atual - x.antes) }))
    .filter((x) => x.dif >= 1).sort((a, b) => b.dif - a.dif).slice(0, 2);
  return {
    meses: p,
    atual: { faturamento: cent(atual.faturamento), resultado: cent(atual.resultado), margem: margem(atual), vendas: vendas.rows[0].n },
    anterior: { faturamento: cent(anterior.faturamento), resultado: cent(anterior.resultado), margem: margem(anterior) },
    anoPassado: { faturamento: cent(anoPassado.faturamento) },
    varMes: pctVar(atual.faturamento, anterior.faturamento),
    varAno: pctVar(atual.faturamento, anoPassado.faturamento),
    clientes: clientes.rows.map((x) => ({ nome: x.nome, total: cent(x.total) })),
    altas,
    vencidas: { clientes: vencidas.rows[0].clientes, contas: vencidas.rows[0].contas, valor: cent(vencidas.rows[0].valor) },
    parados: parados.rows.map((x) => ({ nome: x.nome, estoque: x.estoque, parado: cent(x.parado) })),
  };
}

const maisMenos = (v) => (v > 0 ? `${virgula(Math.abs(v))}% a mais` : v < 0 ? `${virgula(Math.abs(v))}% a menos` : 'o mesmo');

/** O texto narrado (WhatsApp e aviso do painel), montado por regra. Pura. */
export function textoDoResumoDoMes(d, { nome = '' } = {}) {
  const m = d.meses;
  const Mes = m.atual.nome[0].toUpperCase() + m.atual.nome.slice(1);
  const l = [`📅 *${Mes} fechou*${nome ? `, ${nome}` : ''}.`, ''];
  if (!(d.atual.faturamento > 0)) {
    l.push(`Não houve faturamento registrado em ${m.atual.nome}.`);
  } else {
    let f = `Faturou *${reais(d.atual.faturamento)}*${d.atual.vendas ? ` em ${d.atual.vendas} venda${d.atual.vendas === 1 ? '' : 's'}` : ''}`;
    if (d.varMes !== null) f += `, ${maisMenos(d.varMes)} que ${m.anterior.nome}`;
    if (d.varAno !== null) f += `${d.varMes !== null ? ' e' : ','} ${maisMenos(d.varAno)} que ${m.atual.nome} de ${m.anoPassado.ano}`;
    l.push(`${f}.`);
  }
  // a margem (o que sobrou de cada R$ 100) e o porquê: a despesa que mais subiu
  if (d.atual.margem !== null && d.anterior.margem !== null) {
    const pontos = Math.round((d.atual.margem - d.anterior.margem) * 10) / 10;
    const alta = d.altas[0];
    if (Math.abs(pontos) >= 1) {
      let t = `A margem ${pontos < 0 ? 'caiu' : 'subiu'} ${virgula(Math.abs(pontos))} ponto${Math.abs(pontos) === 1 ? '' : 's'} (de ${virgula(d.anterior.margem)}% para ${virgula(d.atual.margem)}%)`;
      if (pontos < 0 && alta) t += `, porque ${alta.rotulo.toLowerCase()} subiu ${reais(alta.dif)} (de ${reais(alta.antes)} para ${reais(alta.atual)})`;
      l.push(`${t}.`);
    } else {
      l.push(`A margem ficou em ${virgula(d.atual.margem)}%, como em ${m.anterior.nome}.`);
    }
    if (d.altas.length > (pontos < 0 ? 1 : 0)) {
      const resto = pontos < 0 ? d.altas.slice(1) : d.altas;
      if (resto.length) l.push(`Gasto que mais subiu: ${resto.map((a) => `${a.rotulo} (+${reais(a.dif)})`).join(', ')}.`);
    }
  } else if (d.atual.margem !== null) {
    l.push(`De cada R$ 100 vendidos, sobraram R$ ${Math.round(d.atual.margem)}.`);
  }
  if (d.clientes.length) {
    const n = d.clientes.length;
    l.push(`${n === 1 ? 'Quem mais comprou' : `Os ${n} clientes que mais compraram`}: ${d.clientes.map((c) => `${c.nome} (${reais(c.total)})`).join(', ')}.`);
  }
  const atencao = [];
  if (d.vencidas.valor > 0) atencao.push(`${reais(d.vencidas.valor)} vencidos para receber de ${d.vencidas.clientes || d.vencidas.contas} ${(d.vencidas.clientes || d.vencidas.contas) === 1 ? 'cliente' : 'clientes'} — mande _quem me deve_`);
  if (d.parados.length) atencao.push(`sem venda há 60 dias: ${d.parados.map((p) => p.nome).join(', ')}${d.parados.some((p) => p.parado > 0) ? ` (${reais(d.parados.reduce((s, p) => s + p.parado, 0))} parados no estoque)` : ''}`);
  if (atencao.length) l.push('', '*Atenção:*', ...atencao.map((a) => `• ${a}`));
  return l.join('\n');
}

/** Quem recebe: o dono (titular) com telefone, e se falou com o bot nas últimas 24 h. */
async function donos(casaId, hoje) {
  return (await consulta(
    `SELECT DISTINCT ON (p.telefone) p.telefone, split_part(p.nome, ' ', 1) AS nome,
            EXISTS (SELECT 1 FROM uso u WHERE u.telefone = p.telefone AND u.dia >= $2::date - 1) AS na_janela
       FROM pessoa p WHERE p.casa_id = $1 AND p.papel = 'titular' AND p.telefone IS NOT NULL`, [casaId, hoje])).rows;
}

/**
 * Manda o resumo do mês de uma empresa, se ainda não saiu este mês. `envia` =
 * { texto(para, corpo), modelo(para, nome, params) } (o mesmo do resumo
 * diário). `ia`: troca a narrativa (padrão: copiloto.js, só com COPILOTO_IA=1).
 * Devolve { saiu, ja, aviso, texto }.
 */
export async function mandaResumoDoMes(casa, hoje, envia, { ia = narrativa } = {}) {
  const mes = `${hoje.slice(0, 8)}01`;
  const novo = (await consulta(
    `INSERT INTO envio_diario (casa_id, tipo, dia) VALUES ($1, 'resumo_mes', $2) ON CONFLICT DO NOTHING RETURNING casa_id`, [casa.id, mes])).rowCount;
  if (!novo) return { saiu: 0, ja: true };
  let saiu = 0, aviso = null, texto = null;
  try {
    const d = await dadosDoMes(casa.id, hoje);
    texto = textoDoResumoDoMes(d);
    // a IA só muda o tom; se ela falhar ou mexer em número, vale o texto da regra
    const narrado = await ia(texto, { negocio: casa.negocio_nome ?? '' }).catch(() => texto);
    if (narrado !== texto && mesmosNumeros(texto, narrado)) texto = narrado;
    // fica no painel sempre; vai ao WhatsApp se a preferência de avisos deixar
    aviso = await registraAviso(casa.id, { tipo: 'resumo_mes', texto, link: '/painel', importante: true });
    if (aviso.whatsapp) {
      const modelo = process.env.WHATSAPP_MODELO_RESUMO || null;
      // proativo: conta no teto de WhatsApp da empresa; acima dele, fica só no painel (o aviso já está lá)
      const env = proativo(casa.id, envia, await planoDaCasa(casa.id, hoje));
      for (const p of await donos(casa.id, hoje)) {
        let ok = false;
        try {
          ok = p.na_janela ? await env.texto(p.telefone, texto)
            : modelo ? await env.modelo(p.telefone, modelo, [p.nome || 'tudo bem', texto.split('\n').find((x) => x.startsWith('Faturou')) ?? 'o resumo do mês está no painel']) : false;
        } catch { ok = false; }
        if (ok) saiu++;
      }
    }
  } finally {
    // não saiu pelo WhatsApp nem ficou no painel: tenta de novo na próxima volta
    if (!saiu && !aviso) await consulta(`DELETE FROM envio_diario WHERE casa_id = $1 AND tipo = 'resumo_mes' AND dia = $2`, [casa.id, mes]);
  }
  return { saiu, aviso, texto };
}

/** Os números (R$, %) do texto reescrito são os mesmos do original? Pura. */
export function mesmosNumeros(a, b) {
  const nums = (t) => (String(t).match(/\d+(?:[.,]\d+)*/g) ?? []).sort().join('|');
  return nums(a) === nums(b);
}
