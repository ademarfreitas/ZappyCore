/**
 * Simulador — "e se eu…?". Um CENÁRIO é uma lista de ajustes sobre a projeção
 * de caixa real (analise.js). Nada aqui grava: o cenário vive só na resposta.
 *
 *   despesa_mensal   +X todo mês (contratar, aluguel novo) ou −X (cortar)
 *   receita_mensal   +X todo mês (vender mais)
 *   despesa_unica    X hoje (comprar uma máquina)
 *   receber_vencidos o que está atrasado entra hoje
 *
 * Os ajustes mensais caem no mesmo dia dos próximos 3 meses — o horizonte da
 * projeção (13 semanas). O resultado compara base × cenário no fim de cada
 * mês e no pior momento.
 */
import { achaValor } from './numero.js';
import { somaMeses } from './negocio.js';
import { projecaoDeCaixa } from './analise.js';

const semAcento = (t) => t.normalize('NFD').replace(/[̀-ͯ]/g, '');
const cent = (v) => Math.round(Number(v) * 100) / 100;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

/** O valor de um trecho: "4 mil", "4.000", "R$ 2000". */
const valorDe = (trecho) => achaValor(trecho)?.valor ?? null;

/**
 * Frase → { ajustes, descricao } ou null. Só entende frase que começa com
 * "se eu…"/"e se…" — e só com valor dito (nunca supõe um salário).
 */
export function qualCenario(texto) {
  const sem = semAcento(String(texto ?? '')).toLowerCase().replace(/[?!]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (!/^(e )?se (eu )?\b/.test(sem)) return null;
  const ajustes = [];
  const partes = sem.replace(/^(e )?se (eu )?/, '').split(/\s*(?:,| e (?=(?:contratar|cortar|reduzir|economizar|comprar|investir|gastar|receber|vender|aumentar|pagar)))\s*/);
  for (const p of partes) {
    const mensal = /\b(por|ao|todo|cada) mes\b|\bmensa(l|is)\b|\bpor mes\b/.test(p);
    let v;
    if (/\b(receber|cobrar|recuperar)\b.*\b(atrasad|vencid|inadimpl|devem|devendo|em aberto)/.test(p)) {
      ajustes.push({ tipo: 'receber_vencidos' });
    } else if (/\bcontrat\w*|\bpessoa|\bfuncionari|\bempregad|\bajudante|\bsalario/.test(p) && (v = valorDe(p))) {
      ajustes.push({ tipo: 'despesa_mensal', valor: v, rotulo: 'contratação' });
    } else if (/\b(cortar|reduzir|economizar|diminuir|enxugar)\b/.test(p) && (v = valorDe(p))) {
      ajustes.push({ tipo: 'despesa_mensal', valor: -v, rotulo: 'corte de despesas', unico: !mensal && /\buma vez\b/.test(p) });
    } else if (/\b(vender|faturar|aumentar (as )?vendas|receber)\b/.test(p) && (v = valorDe(p))) {
      ajustes.push(mensal || /\ba mais\b|\bmais\b/.test(p)
        ? { tipo: 'receita_mensal', valor: v, rotulo: 'venda a mais' }
        : { tipo: 'receita_unica', valor: v, rotulo: 'entrada' });
    } else if (/\b(alugar|aluguel|assinar|plano|mensalidade)\b/.test(p) && (v = valorDe(p))) {
      ajustes.push({ tipo: 'despesa_mensal', valor: v, rotulo: 'despesa mensal nova' });
    } else if (/\b(comprar|investir|gastar|pagar|trocar)\b/.test(p) && (v = valorDe(p))) {
      ajustes.push(mensal ? { tipo: 'despesa_mensal', valor: v, rotulo: 'despesa mensal nova' } : { tipo: 'despesa_unica', valor: v, rotulo: 'gasto único' });
    }
  }
  if (!ajustes.length) return null;
  return { ajustes };
}

/** Aplica os ajustes às listas da projeção. Pura. */
export function aplicaCenario({ aReceber, aPagar, vencidoAReceber = 0 }, cenario, hoje) {
  const rec = [...aReceber], pag = [...aPagar];
  for (const a of cenario.ajustes) {
    if (a.tipo === 'receber_vencidos') rec.push({ data: hoje, valor: vencidoAReceber });
    else if (a.tipo === 'despesa_unica') pag.push({ data: hoje, valor: a.valor });
    else if (a.tipo === 'receita_unica') rec.push({ data: hoje, valor: a.valor });
    else {
      for (let k = 1; k <= 3; k++) {
        const data = somaMeses(hoje, k);
        if (a.tipo === 'despesa_mensal') pag.push({ data, valor: a.valor });   // negativo = corte
        if (a.tipo === 'receita_mensal') rec.push({ data, valor: a.valor });
      }
    }
  }
  return { aReceber: rec, aPagar: pag };
}

export function descreveAjuste(a) {
  switch (a.tipo) {
    case 'receber_vencidos': return 'receber hoje tudo que está atrasado';
    case 'despesa_unica': return `gasto único de ${reais(a.valor)} hoje`;
    case 'receita_unica': return `entrada de ${reais(a.valor)} hoje`;
    case 'receita_mensal': return `${reais(a.valor)} a mais de venda por mês`;
    default: return a.valor < 0 ? `${reais(-a.valor)} a menos de despesa por mês` : `${a.rotulo ?? 'despesa'} de ${reais(a.valor)} por mês`;
  }
}

/** Compara base × cenário. `bruto`: o que analitico() devolve. Pura. */
export function comparaCenario(bruto, cenario, hoje) {
  const base = projecaoDeCaixa({ saldoInicial: bruto.saldo, aReceber: bruto.aReceber, aPagar: bruto.aPagar, hoje });
  const vencidoAReceber = base.vencidoFora;
  const ajust = aplicaCenario({ aReceber: bruto.aReceber, aPagar: bruto.aPagar, vencidoAReceber }, cenario, hoje);
  const sim = projecaoDeCaixa({ saldoInicial: bruto.saldo, ...ajust, hoje });
  const marcos = [4, 8, 13].map((s) => ({ ate: base.semanas[s - 1].fim, base: base.semanas[s - 1].saldo, cenario: sim.semanas[s - 1].saldo }));
  return { base, sim, marcos, vencidoAReceber };
}

export function textoDoCenario(bruto, cenario, hoje) {
  const { base, sim, marcos, vencidoAReceber } = comparaCenario(bruto, cenario, hoje);
  const linhas = ['🧪 *Simulação* — nada foi gravado.', `Mudança: ${cenario.ajustes.map(descreveAjuste).join(' + ')}`];
  if (cenario.ajustes.some((a) => a.tipo === 'receber_vencidos')) linhas.push(`(atrasado hoje: ${reais(vencidoAReceber)})`);
  linhas.push('');
  if (!bruto.saldoConhecido) linhas.push('_Não sei seu saldo de hoje; parti de zero. Mande "meu caixa tem X" para uma conta mais real._', '');
  linhas.push('Caixa previsto — sem a mudança → *com a mudança*:');
  for (const m of marcos) linhas.push(`• ${ddmm(m.ate)}: ${reais(m.base)} → *${reais(m.cenario)}*`);
  const pior = sim.menorSaldo;
  linhas.push('');
  if (sim.primeiroAperto && !base.primeiroAperto) linhas.push(`📌 Com a mudança, o caixa fica negativo na semana de ${ddmm(sim.primeiroAperto.inicio)} (${reais(sim.primeiroAperto.saldo)}).`);
  else if (!sim.primeiroAperto && base.primeiroAperto) linhas.push(`📌 A mudança tira o aperto da semana de ${ddmm(base.primeiroAperto.inicio)}: o caixa não fica negativo.`);
  else if (pior) linhas.push(`📌 Pior momento com a mudança: semana de ${ddmm(pior.inicio)}, ${reais(pior.saldo)}.`);
  linhas.push('_Só conta o que está lançado (contas a receber e a pagar) e a mudança. Vendas futuras que ainda não existem não entram._');
  return linhas.join('\n');
}

export async function simula(casaId, cenario, hoje) {
  // import tardio: o parser usa qualCenario e não pode puxar o banco junto
  const { analitico } = await import('./consultas.js');
  const bruto = await analitico(casaId, hoje);
  return textoDoCenario(bruto, cenario, hoje);
}
