/**
 * Zappy Diário (o "FLOW Daily" do documento mestre): o resumo executivo que
 * chega sozinho no WhatsApp do dono toda manhã, e a varredura de alertas que
 * roda de hora em hora — o sistema fala primeiro.
 *
 *   ☀️ Resumo de ontem: vendas e variação, ticket, margem, o mês até aqui,
 *      a receber, vencido, a pagar hoje, estoque crítico, caixa do PDV e os
 *      pontos de atenção que a IA (alertas.js) abriu como tarefa.
 *
 * Regras de envio (as mesmas do lembrete do teste, lembretes.js):
 *   · cada resumo sai UMA vez por empresa e dia (envio_diario: grava ANTES de
 *     mandar e apaga se não saiu) — duas instâncias do servidor não duplicam;
 *   · fora da janela de 24 h a Meta só aceita mensagem-modelo aprovada
 *     (WHATSAPP_MODELO_RESUMO, {{1}} nome, {{2}} o resumo em uma linha). Sem o
 *     modelo, só manda para quem falou com o bot ontem ou hoje;
 *   · na hora escolhida pela empresa (padrão 7h de Brasília), até 3 h depois.
 *
 * Tudo calculado no banco, por regra. O texto é montado aqui (puro, testável).
 */
import { consulta } from './banco.js';
import { contas } from './consultas.js';
import { trechos } from './copiloto.js';
import { detecta } from './alertas.js';
import { abreTarefa, atualizaTarefas, tarefasDaCasa } from './tarefas.js';
import { planoDaCasa } from './assinatura.js';
import { registraAviso } from './avisos.js';
import { ehPrimeiroDiaUtil, mandaResumoDoMes } from './resumo-mes.js';
import { proativo } from './envios.js';
import { geraPropostas, textoDasPropostas } from './agentes.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const reaisCurto = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
const pctTxt = (v) => `${v > 0 ? '+' : ''}${String(Math.round(v * 10) / 10).replace('.', ',')}%`;
const somaDias = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const SEMANA = ['domingo', 'segunda', 'terça', 'quarta', 'quinta', 'sexta', 'sábado'];
const diaDaSemana = (iso) => SEMANA[new Date(Date.parse(`${iso}T12:00:00Z`)).getUTCDay()];

// ------------------------------------------------------------ configuração

export const PADRAO = { ligado: true, hora: 7, para: 'dono' };
export const DESTINOS = { dono: 'Só para mim', gerentes: 'Para mim e para os gerentes' };

/** A configuração (casa.resumo_diario) com os padrões. Pura. */
export function configDoResumo(bruta) {
  const c = { ...PADRAO, ...(bruta && typeof bruta === 'object' ? bruta : {}) };
  const hora = Number(c.hora);
  return { ligado: c.ligado !== false, hora: Number.isInteger(hora) && hora >= 5 && hora <= 12 ? hora : PADRAO.hora, para: DESTINOS[c.para] ? c.para : 'dono' };
}

export async function resumoDaCasa(casaId) {
  return configDoResumo((await consulta('SELECT resumo_diario FROM casa WHERE id = $1', [casaId])).rows[0]?.resumo_diario);
}

/** Salva a partir do formulário (ligado, hora, para). */
export async function salvaResumo(casaId, { ligado, hora, para }) {
  const c = configDoResumo({ ligado: ligado === true || ligado === '1' || ligado === 'on', hora: Number(hora), para });
  await consulta('UPDATE casa SET resumo_diario = $2 WHERE id = $1', [casaId, c]);
  return { ok: true, config: c };
}

// ----------------------------------------------------------------- os dados

async function vendasDoDia(casaId, de, ate = de) {
  return (await consulta(
    // rc: o vendido em itens COM custo cadastrado (a base da margem); rs: o vendido sem custo
    // (serviço sem custo, item avulso). Margem sobre tudo daria 100% enganosos no serviço.
    `SELECT COUNT(*)::int AS n, COALESCE(SUM(v.total), 0)::float AS r, COALESCE(SUM(v.custo_total), 0)::float AS c,
            COALESCE(SUM(i.rc), 0)::float AS rc, COALESCE(SUM(i.rs), 0)::float AS rs
       FROM venda v
       LEFT JOIN LATERAL (SELECT SUM(total) FILTER (WHERE custo_unitario > 0) AS rc, SUM(total) FILTER (WHERE custo_unitario <= 0) AS rs
                            FROM venda_item WHERE venda_id = v.id) i ON true
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $2 AND $3`, [casaId, de, ate])).rows[0];
}

async function estoqueCritico(casaId) {
  return (await consulta(
    `SELECT COUNT(*)::int AS n FROM produto
      WHERE casa_id = $1 AND tipo = 'produto' AND ativo IS NOT FALSE AND estoque_minimo IS NOT NULL AND estoque <= estoque_minimo`, [casaId])).rows[0].n;
}

async function aPagarHoje(casaId, hoje) {
  return (await consulta(
    `SELECT COALESCE(SUM(saldo), 0)::float AS v, COUNT(*)::int AS n FROM conta
      WHERE casa_id = $1 AND bolso = 'negocio' AND tipo = 'saida' AND situacao = 'pendente' AND cancelado_em IS NULL AND saldo > 0 AND data_caixa = $2`,
    [casaId, hoje])).rows[0];
}

async function caixasDeOntem(casaId, ontem) {
  return (await consulta(
    `SELECT COUNT(*)::int AS n, COALESCE(SUM(diferenca), 0)::float AS diferenca, COUNT(*) FILTER (WHERE fechado_em IS NULL)::int AS abertos
       FROM caixa_sessao WHERE casa_id = $1 AND (aberto_em AT TIME ZONE 'America/Sao_Paulo')::date = $2`, [casaId, ontem])).rows[0];
}

/** Tudo do resumo de `hoje` (que fala de ontem). `pontos`: as tarefas abertas mais importantes. */
export async function dadosDoDia(casaId, hoje) {
  const ontem = somaDias(hoje, -1);
  const t = trechos(ontem);
  const [d, semanaPassada, mes, mesAnt, cx, critico, pagar, caixa, pontos] = await Promise.all([
    vendasDoDia(casaId, ontem), vendasDoDia(casaId, somaDias(ontem, -7)),
    vendasDoDia(casaId, t.atual.de, t.atual.ate), vendasDoDia(casaId, t.anterior.de, t.anterior.ate),
    contas(casaId, somaDias(hoje, 30)), estoqueCritico(casaId), aPagarHoje(casaId, hoje), caixasDeOntem(casaId, ontem),
    tarefasDaCasa(casaId, { situacao: 'aberta', limite: 50 }),
  ]);
  // margem só do que tem custo; sem custo nenhum: null e semCusto (o texto diz "sem custo cadastrado")
  const margem = (x) => (x.rc > 0 ? Math.round(((x.rc - x.c) / x.rc) * 1000) / 10 : null);
  const semCusto = (x) => (x.r > 0 && x.rs > 0.004 ? cent(x.rs) : 0);
  const varPct = (a, b) => (b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : null);
  const atencao = pontos.filter((p) => p.nivel !== 'azul');
  return {
    hoje, ontem,
    dia: { vendas: d.n, receita: cent(d.r), ticket: d.n ? cent(d.r / d.n) : 0, margem: margem(d), semCusto: semCusto(d), variacaoPct: varPct(d.r, semanaPassada.r), comparadoCom: diaDaSemana(ontem) },
    mes: { receita: cent(mes.r), variacaoPct: varPct(mes.r, mesAnt.r), margem: margem(mes), semCusto: semCusto(mes) },
    receber: { aVencer: cent(cx.aReceber), vencido: cent(cx.vencidoReceber) },
    pagarHoje: { valor: cent(pagar.v), quantas: pagar.n },
    estoqueCritico: critico,
    caixa: caixa.n ? { turnos: caixa.n, diferenca: cent(caixa.diferenca), abertos: caixa.abertos } : null,
    pontos: atencao.slice(0, 3).map((p) => ({ numero: p.numero, titulo: p.titulo, nivel: p.nivel })),
    totalDePontos: atencao.length,
  };
}

/**
 * A margem do dia: só do que tem custo cadastrado. O vendido sem custo
 * (serviço, item avulso) não entra na conta e é dito — antes um serviço sem
 * custo dava "margem 100%". Pura.
 */
export function textoDaMargem(d) {
  const pct = d.margem !== null && d.margem !== undefined ? `margem ${String(d.margem).replace('.', ',')}%` : null;
  if (!d.semCusto) return pct ? ` · ${pct}` : '';
  if (!pct) return ' · margem: sem custo cadastrado';
  return ` · ${pct} (${reais(d.semCusto)} sem custo cadastrado fora da conta)`;
}

/** O resumo completo (mensagem livre, dentro da janela). Puro. */
export function textoDoDia(r, { nome = '', empresa = '' } = {}) {
  const l = [];
  l.push(`☀️ *Bom dia${nome ? `, ${nome}` : ''}!* Resumo de ontem (${diaDaSemana(r.ontem)}, ${ddmm(r.ontem)})${empresa ? ` — ${empresa}` : ''}`);
  l.push('');
  if (r.dia.vendas) {
    l.push(`💰 Vendas: *${reais(r.dia.receita)}* em ${r.dia.vendas} venda${r.dia.vendas === 1 ? '' : 's'}${r.dia.variacaoPct !== null ? ` (${pctTxt(r.dia.variacaoPct)} contra ${r.dia.comparadoCom} passada)` : ''}`);
    l.push(`Ticket médio ${reais(r.dia.ticket)}${textoDaMargem(r.dia)}`);
  } else l.push('💰 Nenhuma venda registrada ontem.');
  l.push(`📅 No mês: ${reais(r.mes.receita)}${r.mes.variacaoPct !== null ? ` (${pctTxt(r.mes.variacaoPct)} contra o mesmo trecho do mês passado)` : ''}`);
  l.push('');
  l.push(`📥 A receber (30 dias): ${reais(r.receber.aVencer)}${r.receber.vencido > 0 ? ` · *vencido: ${reais(r.receber.vencido)}*` : ''}`);
  if (r.pagarHoje.quantas) l.push(`📤 A pagar hoje: ${reais(r.pagarHoje.valor)} (${r.pagarHoje.quantas} conta${r.pagarHoje.quantas === 1 ? '' : 's'})`);
  if (r.estoqueCritico) l.push(`📦 ${r.estoqueCritico} produto${r.estoqueCritico === 1 ? '' : 's'} abaixo do estoque mínimo`);
  if (r.caixa) {
    const dif = Math.abs(r.caixa.diferenca) >= 0.01 ? ` · diferença ${r.caixa.diferenca < 0 ? '−' : '+'}${reais(Math.abs(r.caixa.diferenca))}` : ' · sem diferença';
    l.push(`🧾 Caixa: ${r.caixa.turnos} turno${r.caixa.turnos === 1 ? '' : 's'}${dif}${r.caixa.abertos ? ` · ${r.caixa.abertos} ainda aberto${r.caixa.abertos === 1 ? '' : 's'}` : ''}`);
  }
  if (r.pontos.length) {
    l.push('', `⚠️ *${r.totalDePontos === 1 ? 'Um ponto' : `${r.totalDePontos} pontos`} de atenção:*`);
    for (const p of r.pontos) l.push(`${p.nivel === 'vermelho' ? '🔴' : '🟡'} #${p.numero} ${p.titulo}`);
    l.push('', 'Responda _tarefas_ para ver tudo, _feito 12_ para fechar uma, ou pergunte o que quiser.');
  } else {
    l.push('', '✅ Nenhum ponto de atenção hoje.');
  }
  return l.join('\n');
}

/** O resumo em uma linha (o {{2}} da mensagem-modelo: a Meta não aceita quebra de linha). Puro. */
export function linhaDoDia(r, propostas = 0) {
  const p = [];
  p.push(`vendas ${reaisCurto(r.dia.receita)}${r.dia.variacaoPct !== null ? ` (${pctTxt(r.dia.variacaoPct)})` : ''}`);
  if (r.dia.vendas) p.push(`ticket ${reaisCurto(r.dia.ticket)}`);
  if (r.dia.margem !== null) p.push(`margem ${String(r.dia.margem).replace('.', ',')}%${r.dia.semCusto ? ' (só do que tem custo)' : ''}`);
  else if (r.dia.vendas && r.dia.semCusto) p.push('margem: sem custo cadastrado');
  p.push(`a receber ${reaisCurto(r.receber.aVencer)}`);
  if (r.receber.vencido > 0) p.push(`vencido ${reaisCurto(r.receber.vencido)}`);
  if (r.estoqueCritico) p.push(`${r.estoqueCritico} produto${r.estoqueCritico === 1 ? '' : 's'} em estoque crítico`);
  p.push(r.totalDePontos ? `${r.totalDePontos} ponto${r.totalDePontos === 1 ? '' : 's'} de atenção` : 'nenhum alerta');
  // o modelo não leva a lista: diz quantas e o dono responde "sugestões" (a resposta abre a janela)
  if (propostas) p.push(`${propostas === 1 ? '1 sugestão' : `${propostas} sugestões`} para aprovar (responda sugestões)`);
  const s = p.join('; ');
  return (s.charAt(0).toUpperCase() + s.slice(1)).slice(0, 900);
}

// --------------------------------------------------------------- alertas

/**
 * Roda os detectores e as regras da Control Tower para a empresa, abre as
 * tarefas que faltam e avisa o dono das NOVAS vermelhas (no painel sempre; no
 * WhatsApp conforme a preferência de avisos). Devolve as novas.
 */
export async function alertasDaCasa(casaId, hoje, { plano = null, acoes = [], avisa = null } = {}) {
  const p = plano ?? await planoDaCasa(casaId, hoje);
  if (!p.recursos?.has('tarefas')) return { novas: [] };
  const novas = [];
  await atualizaTarefas(casaId, hoje, { acoes }).catch((e) => console.error('tarefas:', e.message));
  const alertas = await detecta(casaId, hoje, { crm: p.recursos.has('crm'), pdv: p.recursos.has('pdv') });
  for (const a of alertas) {
    const t = await abreTarefa(casaId, a).catch(() => ({}));
    if (t.nova) novas.push({ ...a, numero: t.numero });
  }
  for (const a of novas.filter((x) => x.nivel === 'vermelho')) {
    const texto = `🔴 *Alerta #${a.numero}:* ${a.titulo}\n${a.detalhe ?? ''}\n\nResponda _feito ${a.numero}_ quando resolver.`;
    const av = await registraAviso(casaId, { tipo: 'alerta', texto, link: a.link ?? '/tarefas', importante: true }).catch(() => null);
    if (av?.whatsapp && avisa) await avisa(casaId, texto).catch(() => {});
  }
  return { novas };
}

// ---------------------------------------------------------------- agenda

/** A hora em Brasília (0–23) de um instante. */
export const horaEmBrasilia = (agora = new Date()) => Number(agora.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false })) % 24;

/** É hora de mandar? Da hora escolhida até 3 h depois (o agendador roda a cada 15 min). Pura. */
export const naHora = (cfg, hora) => cfg.ligado && hora >= cfg.hora && hora < cfg.hora + 3;

/** As empresas com plano valendo e movimento nos últimos 45 dias (as que têm o que contar). */
async function empresasAtivas(hoje) {
  return (await consulta(
    `SELECT c.id, c.negocio_nome, c.resumo_diario
       FROM casa c LEFT JOIN casa m ON m.id = c.matriz_id
      WHERE COALESCE(m.plano, c.plano) IN ('essencial', 'empresa', 'pdv', 'crm')
        AND (COALESCE(m.plano_ate, c.plano_ate) IS NULL OR COALESCE(m.plano_ate, c.plano_ate) >= $1::date)
        AND (EXISTS (SELECT 1 FROM venda v WHERE v.casa_id = c.id AND v.data >= $1::date - 45)
          OR EXISTS (SELECT 1 FROM movimento mv WHERE mv.casa_id = c.id AND mv.data_fato >= $1::date - 45))`, [hoje])).rows;
}

/** Quem recebe: o titular e, se a empresa quis, os gerentes com telefone. Com a marca "falou com o bot ontem ou hoje". */
async function destinatarios(casaId, para, hoje) {
  return (await consulta(
    `SELECT DISTINCT ON (p.telefone) p.telefone, split_part(p.nome, ' ', 1) AS nome,
            EXISTS (SELECT 1 FROM uso u WHERE u.telefone = p.telefone AND u.dia >= $3::date - 1) AS na_janela
       FROM pessoa p LEFT JOIN funcionario f ON f.pessoa_id = p.id AND f.casa_id = p.casa_id
      WHERE p.casa_id = $1 AND p.telefone IS NOT NULL
        AND (p.papel = 'titular' OR ($2 AND f.cargo = 'gerente' AND f.ativo))`, [casaId, para === 'gerentes', hoje])).rows;
}

/**
 * Manda o resumo de uma empresa (se ainda não saiu hoje). `envia` =
 * { texto(para, corpo), modelo(para, nome, params) }. Devolve quantos saíram.
 */
export async function mandaResumo(casa, hoje, envia, { plano = null, painel = null } = {}) {
  const cfg = configDoResumo(casa.resumo_diario);
  const novo = (await consulta(
    `INSERT INTO envio_diario (casa_id, tipo, dia) VALUES ($1, 'resumo', $2) ON CONFLICT DO NOTHING RETURNING casa_id`, [casa.id, hoje])).rowCount;
  if (!novo) return { saiu: 0, ja: true };
  let saiu = 0, env = null, propostas = [];
  try {
    const p = plano ?? await planoDaCasa(casa.id, hoje);
    // proativo: conta no teto de WhatsApp da empresa (envios.js)
    env = proativo(casa.id, envia, p);
    const acoes = painel ? (await painel(casa.id, hoje).catch(() => null))?.analise?.acoes ?? [] : [];
    await alertasDaCasa(casa.id, hoje, { plano: p, acoes });
    const r = await dadosDoDia(casa.id, hoje);
    // as propostas dos agentes vão DENTRO do resumo: nenhuma mensagem a mais (agentes.js)
    propostas = await geraPropostas(casa.id, hoje, { plano: p }).catch((e) => { console.error('agentes:', e.message); return []; });
    const blocoPropostas = textoDasPropostas(propostas);
    const modelo = process.env.WHATSAPP_MODELO_RESUMO || null;
    for (const d of await destinatarios(casa.id, cfg.para, hoje)) {
      let ok = false;
      try {
        const texto = textoDoDia(r, { nome: d.nome, empresa: casa.negocio_nome ?? '' });
        ok = d.na_janela
          ? await env.texto(d.telefone, blocoPropostas ? `${texto}\n\n${blocoPropostas}` : texto)
          : modelo ? await env.modelo(d.telefone, modelo, [d.nome || 'tudo bem', linhaDoDia(r, propostas.length)]) : false;
      } catch { ok = false; }
      if (ok) saiu++;
    }
  } finally {
    if (!saiu && env?.bloqueado) {
      // acabaram as mensagens proativas do mês: o resumo fica no painel e não tenta de novo hoje
      await registraAviso(casa.id, { tipo: 'resumo', link: propostas.length ? '/sugestoes' : '/painel', importante: false,
        texto: `O resumo de hoje está no painel: as mensagens automáticas do Zappy deste mês acabaram e voltam no dia 1º.${propostas.length ? ` ${propostas.length === 1 ? 'Há 1 sugestão' : `Há ${propostas.length} sugestões`} esperando você em Sugestões.` : ''}` }).catch(() => {});
    } else if (!saiu) await consulta(`DELETE FROM envio_diario WHERE casa_id = $1 AND tipo = 'resumo' AND dia = $2`, [casa.id, hoje]);
  }
  return { saiu, bloqueado: !!env?.bloqueado };
}

/**
 * O agendador (a cada 15 min, só onde RESUMO_DIARIO=1): para cada empresa
 * ativa, os alertas (uma vez por hora) e o resumo (na hora escolhida).
 */
const ultimaVarredura = new Map();
export async function rodaAgenda(hoje, envia, { agora = new Date(), painel = null, avisa = null } = {}) {
  const hora = horaEmBrasilia(agora);
  let resumos = 0, alertas = 0;
  for (const casa of await empresasAtivas(hoje)) {
    try {
      const plano = await planoDaCasa(casa.id, hoje);
      if (plano.leitura) continue;
      const cfg = configDoResumo(casa.resumo_diario);
      // 1º dia útil: o resumo do mês que fechou (resumo-mes.js), na hora do
      // resumo diário — mesmo que o diário esteja desligado (a preferência de
      // avisos é que decide se vai ao WhatsApp)
      if (ehPrimeiroDiaUtil(hoje) && naHora({ ...cfg, ligado: true }, hora)) {
        resumos += (await mandaResumoDoMes(casa, hoje, envia).catch((e) => { console.error('resumo do mês:', e.message); return { saiu: 0 }; })).saiu;
      }
      if (naHora(cfg, hora)) {
        const r = await mandaResumo(casa, hoje, envia, { plano, painel });
        resumos += r.saiu;
        if (!r.ja) { ultimaVarredura.set(casa.id, agora.getTime()); continue; }
      }
      if (hora >= 7 && hora < 22 && (agora.getTime() - (ultimaVarredura.get(casa.id) ?? 0)) >= 55 * 60 * 1000) {
        ultimaVarredura.set(casa.id, agora.getTime());
        alertas += (await alertasDaCasa(casa.id, hoje, { plano, avisa })).novas.length;
      }
    } catch (e) { console.error('agenda (empresa):', e.message); }
  }
  return { resumos, alertas };
}
