/**
 * Crescimento da base de clientes (console → Clientes): quantos entram, quantos
 * pagam, quantos saem, quanto a receita cresce e por quê.
 *
 * O banco guarda o ESTADO de hoje de cada empresa, não uma foto por dia. O
 * passado é RECONSTRUÍDO a partir do que tem data:
 *   · casa.criada_em          → quando a empresa entrou;
 *   · casa.teste_ate          → até quando estava no teste grátis;
 *   · plano_historico         → cada mudança de plano (para, até, ciclo, quando);
 *   · uso / venda / movimento → em que dias e meses usou.
 * Numa data D, a empresa é PAGANTE se a última mudança de plano até D foi para
 * um plano pago e ainda não tinha vencido; senão, EM TESTE se D está no teste;
 * senão, SEM PLANO. Empresa apagada (LGPD) some do passado também.
 *
 * Métricas (as de SaaS, com as mesmas definições de ChartMogul/Baremetrics):
 *   · MRR: mensal = preço; anual = 1/12 do ano;
 *   · movimentos do MRR entre dois instantes: novo (primeiro pagamento),
 *     reativação (voltou a pagar), expansão (subiu), contração (desceu),
 *     cancelamento (parou);
 *   · churn de clientes = pagantes que pararam ÷ pagantes no início;
 *   · ativação = cadastros que usaram nos primeiros 7 dias;
 *   · conversão = testes encerrados no período que viraram pagantes;
 *   · coorte = empresas do mesmo mês de cadastro; retenção = % que usou em
 *     cada mês seguinte (retenção por uso, que chega antes do cancelamento).
 */
import { consulta } from './banco.js';
import { PLANOS } from './planos.js';
import { ehContaDeTeste } from './admin.js';

const cent = (v) => Math.round(Number(v) * 100) / 100;
const DIA = 86400000;
const dt = (iso) => Date.parse(`${iso}T12:00:00Z`);
const iso = (ms) => new Date(ms).toISOString().slice(0, 10);
export const somaDias = (d, n) => iso(dt(d) + n * DIA);
const diasEntre = (a, b) => Math.round((dt(b) - dt(a)) / DIA);

// ------------------------------------------------------------ dados

export async function carregaHistorico({ incluiTeste = false } = {}) {
  const [casas, hist, ativ] = await Promise.all([
    consulta(`SELECT c.id, (c.criada_em AT TIME ZONE 'America/Sao_Paulo')::date::text AS criada, c.teste_ate::text AS teste_ate,
                     c.plano, c.plano_ate::text AS plano_ate, c.plano_ciclo, (c.plano_desde AT TIME ZONE 'America/Sao_Paulo')::date::text AS desde,
                     (SELECT telefone FROM pessoa p WHERE p.casa_id = c.id AND p.papel = 'titular' ORDER BY p.criada_em LIMIT 1) AS telefone
                FROM casa c`),
    consulta(`SELECT casa_id, para, ate::text AS ate, ciclo, (criado_em AT TIME ZONE 'America/Sao_Paulo')::date::text AS dia
                FROM plano_historico ORDER BY criado_em`),
    consulta(`SELECT casa_id, dia::text AS dia FROM (
                SELECT p.casa_id, u.dia FROM uso u JOIN pessoa p ON p.telefone = u.telefone
                UNION SELECT casa_id, (criado_em AT TIME ZONE 'America/Sao_Paulo')::date FROM venda
                UNION SELECT casa_id, (criado_em AT TIME ZONE 'America/Sao_Paulo')::date FROM movimento) a`),
  ]);
  const porCasa = new Map();
  for (const c of casas.rows) {
    if (!incluiTeste && ehContaDeTeste(c.telefone)) continue;
    porCasa.set(c.id, { ...c, eventos: [], dias: [] });
  }
  for (const h of hist.rows) porCasa.get(h.casa_id)?.eventos.push(h);
  for (const a of ativ.rows) porCasa.get(a.casa_id)?.dias.push(a.dia);
  for (const c of porCasa.values()) c.dias.sort();
  return [...porCasa.values()];
}

// ------------------------------------------------------------ estado numa data

const receitaDe = (plano, ciclo) => (PLANOS[plano] ? cent(ciclo === 'anual' ? PLANOS[plano].anual / 12 : PLANOS[plano].mensal) : 0);

/** A empresa na data `d`: null (não existia), ou { status, plano, ciclo, mrr }. */
export function estadoEm(c, d) {
  if (!c.criada || c.criada > d) return null;
  let ev = null;
  for (const e of c.eventos) { if (e.dia <= d) ev = e; else break; }
  if (ev) {
    if (PLANOS[ev.para] && (!ev.ate || ev.ate >= d)) return { status: 'pagante', plano: ev.para, ciclo: ev.ciclo ?? null, mrr: receitaDe(ev.para, ev.ciclo) };
  } else if (PLANOS[c.plano] && (c.desde ?? c.criada) <= d && (!c.plano_ate || c.plano_ate >= d)) {
    // plano contratado sem histórico (anterior ao histórico): vale desde plano_desde
    return { status: 'pagante', plano: c.plano, ciclo: c.plano_ciclo ?? null, mrr: receitaDe(c.plano, c.plano_ciclo) };
  }
  if (c.teste_ate && d <= c.teste_ate) return { status: 'teste', plano: null, ciclo: null, mrr: 0 };
  return { status: 'sem_plano', plano: null, ciclo: null, mrr: 0 };
}

// ------------------------------------------------------------ período e grão

export const PERIODOS = {
  '30d': { rotulo: 'Últimos 30 dias', dias: 30 },
  '90d': { rotulo: 'Últimos 90 dias', dias: 90 },
  '6m': { rotulo: 'Últimos 6 meses', dias: 182 },
  '12m': { rotulo: 'Últimos 12 meses', dias: 365 },
  tudo: { rotulo: 'Desde o início', dias: null },
};
export const GRAOS = { dia: 'Diário', semana: 'Semanal', mes: 'Mensal' };

/** O período pedido: preset ou datas; o grão automático cabe no gráfico (até ~40 pontos). */
export function periodo({ preset = '90d', de = null, ate = null, grao = null } = {}, hoje, inicio) {
  const valida = (x) => (/^\d{4}-\d{2}-\d{2}$/.test(x ?? '') && !Number.isNaN(dt(x)) ? x : null);
  let fim = valida(ate) ?? hoje;
  if (fim > hoje) fim = hoje;
  let ini = valida(de);
  let chave = ini ? 'personalizado' : PERIODOS[preset] ? preset : '90d';
  if (!ini) ini = PERIODOS[chave].dias ? somaDias(fim, -(PERIODOS[chave].dias - 1)) : (inicio ?? somaDias(fim, -89));
  if (ini > fim) [ini, fim] = [fim, ini];
  const dias = diasEntre(ini, fim) + 1;
  const auto = dias <= 45 ? 'dia' : dias <= 200 ? 'semana' : 'mes';
  return { de: ini, ate: fim, dias, chave, grao: GRAOS[grao] ? grao : auto, auto: !GRAOS[grao] };
}

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const rotuloDia = (d) => `${d.slice(8, 10)}/${d.slice(5, 7)}`;
const rotuloMes = (d) => `${MESES[Number(d.slice(5, 7)) - 1]}/${d.slice(2, 4)}`;

/** Os baldes do período: [{ ini, fim, rotulo }], o último termina no fim do período. */
export function baldes(p) {
  const out = [];
  if (p.grao === 'dia') {
    for (let d = p.de; d <= p.ate; d = somaDias(d, 1)) out.push({ ini: d, fim: d, rotulo: rotuloDia(d) });
  } else if (p.grao === 'semana') {
    // semanas de segunda a domingo; a primeira e a última podem ser parciais
    let ini = p.de;
    while (ini <= p.ate) {
      const dow = (new Date(dt(ini)).getUTCDay() + 6) % 7;
      let fim = somaDias(ini, 6 - dow);
      if (fim > p.ate) fim = p.ate;
      out.push({ ini, fim, rotulo: rotuloDia(ini) });
      ini = somaDias(fim, 1);
    }
  } else {
    let ini = p.de;
    while (ini <= p.ate) {
      const [a, m] = ini.split('-').map(Number);
      let fim = iso(Date.UTC(a, m, 0, 12));
      if (fim > p.ate) fim = p.ate;
      out.push({ ini, fim, rotulo: rotuloMes(ini) });
      ini = somaDias(fim, 1);
    }
  }
  return out;
}

// ------------------------------------------------------------ séries e indicadores

/** Os movimentos de MRR de uma empresa entre dois estados. */
function movimento(antes, depois, jaPagou) {
  const a = antes?.mrr ?? 0, b = depois?.mrr ?? 0;
  if (a === 0 && b > 0) return jaPagou ? { reativacao: b } : { novo: b };
  if (a > 0 && b === 0) return { churn: -a };
  if (b > a) return { expansao: b - a };
  if (b < a) return { contracao: b - a };
  return {};
}

/** Tudo o que o painel de crescimento mostra, para um período. */
export function crescimento(casas, p) {
  const bs = baldes(p);
  const antesDoInicio = somaDias(p.de, -1);
  const serie = bs.map((b) => ({ ...b, pagante: 0, teste: 0, sem_plano: 0, total: 0, mrr: 0, novos: 0, novosPagantes: 0, cancelamentos: 0,
    novo: 0, reativacao: 0, expansao: 0, contracao: 0, churn: 0 }));
  const ind = { cadastros: 0, ativados: 0, cadastrosPagantes: 0, novosPagantes: 0, cancelamentos: 0, reativacoes: 0, pagantesInicio: 0, pagantesFim: 0,
    mrrInicio: 0, mrrFim: 0, clientesInicio: 0, clientesFim: 0, testesEncerrados: 0, convertidos: 0,
    mrrNovo: 0, mrrReativacao: 0, mrrExpansao: 0, mrrContracao: 0, mrrChurn: 0 };
  const porPlano = {};
  for (const c of casas) {
    // já tinha pago antes do período? (para separar reativação de cliente novo)
    let jaPagou = c.eventos.some((e) => PLANOS[e.para] && e.dia < p.de) || (PLANOS[c.plano] && !c.eventos.length && (c.desde ?? c.criada) < p.de);
    let anterior = estadoEm(c, antesDoInicio);
    if (anterior) { ind.clientesInicio++; if (anterior.status === 'pagante') { ind.pagantesInicio++; ind.mrrInicio += anterior.mrr; } }
    bs.forEach((b, i) => {
      const e = estadoEm(c, b.fim);
      const s = serie[i];
      if (e) { s[e.status]++; s.total++; s.mrr += e.mrr; }
      if (c.criada >= b.ini && c.criada <= b.fim) s.novos++;
      const antesPagava = anterior?.status === 'pagante', agoraPaga = e?.status === 'pagante';
      if (!antesPagava && agoraPaga) { s.novosPagantes++; if (jaPagou) ind.reativacoes++; }
      if (antesPagava && !agoraPaga) s.cancelamentos++;
      const mv = movimento(anterior, e, jaPagou);
      for (const [k, v] of Object.entries(mv)) s[k] = cent(s[k] + v);
      if (agoraPaga) jaPagou = true;
      anterior = e;
    });
    const fim = estadoEm(c, p.ate);
    if (fim) {
      ind.clientesFim++;
      if (fim.status === 'pagante') {
        ind.pagantesFim++; ind.mrrFim += fim.mrr;
        porPlano[fim.plano] ??= { clientes: 0, mrr: 0, mensal: 0, anual: 0, naoDefinido: 0 };
        porPlano[fim.plano].clientes++; porPlano[fim.plano].mrr = cent(porPlano[fim.plano].mrr + fim.mrr);
        porPlano[fim.plano][fim.ciclo === 'anual' ? 'anual' : fim.ciclo === 'mensal' ? 'mensal' : 'naoDefinido']++;
      }
    }
    // cadastros do período e quantos ativaram (usaram nos 7 primeiros dias)
    if (c.criada >= p.de && c.criada <= p.ate) {
      ind.cadastros++;
      const limite = somaDias(c.criada, 7);
      if (c.dias.some((d) => d >= c.criada && d <= limite)) ind.ativados++;
      if (c.eventos.some((e) => PLANOS[e.para] && e.dia <= p.ate) || (PLANOS[c.plano] && !c.eventos.length && (c.desde ?? c.criada) <= p.ate)) ind.cadastrosPagantes++;
    }
    // testes que acabaram no período: viraram pagantes até o fim do período?
    if (c.teste_ate && c.teste_ate >= p.de && c.teste_ate <= p.ate) {
      ind.testesEncerrados++;
      const pagou = c.eventos.some((e) => PLANOS[e.para] && e.dia <= p.ate) || (PLANOS[c.plano] && !c.eventos.length);
      if (pagou) ind.convertidos++;
    }
  }
  for (const s of serie) { s.mrr = cent(s.mrr); ind.novosPagantes += s.novosPagantes; ind.cancelamentos += s.cancelamentos;
    ind.mrrNovo += s.novo; ind.mrrReativacao += s.reativacao; ind.mrrExpansao += s.expansao; ind.mrrContracao += s.contracao; ind.mrrChurn += s.churn; }
  for (const k of ['mrrInicio', 'mrrFim', 'mrrNovo', 'mrrReativacao', 'mrrExpansao', 'mrrContracao', 'mrrChurn']) ind[k] = cent(ind[k]);
  const pct = (a, b) => (b ? Math.round((a / b) * 1000) / 10 : null);
  ind.ativacao = pct(ind.ativados, ind.cadastros);
  ind.conversao = pct(ind.convertidos, ind.testesEncerrados);
  ind.churn = pct(ind.cancelamentos, ind.pagantesInicio);
  ind.crescimentoMrr = ind.mrrInicio ? pct(ind.mrrFim - ind.mrrInicio, ind.mrrInicio) : null;
  ind.liquidoPagantes = ind.pagantesFim - ind.pagantesInicio;
  // retenção líquida de receita (NRR): o MRR de quem já pagava no início, hoje
  ind.nrr = ind.mrrInicio ? pct(ind.mrrInicio + ind.mrrExpansao + ind.mrrContracao + ind.mrrChurn, ind.mrrInicio) : null;
  return { periodo: p, serie, ind, porPlano };
}

/** O mesmo período, imediatamente antes (para comparar). */
export function periodoAnterior(p) {
  const ate = somaDias(p.de, -1);
  return { ...p, de: somaDias(ate, -(p.dias - 1)), ate };
}

/**
 * Coortes mensais: empresas cadastradas no mês M, e o % delas que usou (WhatsApp
 * ou site) em cada mês M+k. Até `meses` coortes, as mais recentes.
 */
export function coortes(casas, hoje, meses = 12) {
  const mesDe = (d) => d.slice(0, 7);
  const soma = (m, k) => { const [a, x] = m.split('-').map(Number); const d = new Date(Date.UTC(a, x - 1 + k, 1)); return d.toISOString().slice(0, 7); };
  const atual = mesDe(hoje);
  const grupos = new Map();
  for (const c of casas) {
    if (!c.criada) continue;
    const m = mesDe(c.criada);
    if (!grupos.has(m)) grupos.set(m, []);
    grupos.get(m).push(c);
  }
  const lista = [...grupos.keys()].sort().slice(-meses);
  return lista.map((m) => {
    const cs = grupos.get(m);
    const retencao = [], ativos = [];
    for (let k = 0; k < meses; k++) {
      const alvo = soma(m, k);
      if (alvo > atual) { retencao.push(null); ativos.push(null); continue; }
      const n = cs.filter((c) => c.dias.some((d) => mesDe(d) === alvo)).length;
      ativos.push(n);
      retencao.push(Math.round((n / cs.length) * 100));
    }
    return { mes: m, rotulo: rotuloMes(`${m}-01`), tamanho: cs.length, retencao, ativos };
  }).reverse();
}
