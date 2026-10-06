/**
 * O CRM pelo WhatsApp do dono (e da equipe):
 *
 *   "quem eu chamo hoje?"               → o resumo de CRM → Hoje, com o link
 *   "quem sumiu?"                       → os que passaram do ritmo, os maiores primeiro
 *   "aniversariantes"                   → os próximos 7 dias
 *   "como está meu funil?"              → aberto, previsão, ganhas, conversão, o que está vencido
 *   "o que a Ana costuma comprar?"      → o perfil de compra
 *   "anota oportunidade: Carla quer 3 bolos pra sábado, uns 300"
 *                                       → vira oportunidade (com o cliente, se já existe)
 *
 * As respostas não mandam mensagem para cliente nenhum: só falam com quem
 * perguntou. O link "ver no painel" leva ao CRM já logado.
 */
import { consulta } from '../banco.js';
import { clientesComMedidas, perfilDeCompra, SEGMENTOS, somaDias } from './metricas.js';
import { acoesDoDia, textoDasAcoes } from './acoes.js';
import { criaOportunidade, resumoDoFunil, linhasDoFunil, sincronizaOrcamentos, ETAPAS } from './funil.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

/**
 * "Carla quer 3 bolos pra sábado, uns 300" → { contato: 'Carla', titulo: '3 bolos pra sábado', valor: 300 }.
 * Pura: o teste chama direto. Sem nome reconhecível, `contato` vem nulo.
 */
export function leOportunidade(texto) {
  let t = String(texto ?? '').replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '');
  // o valor: "uns 300", "R$ 1.200", "por 450", "valor 300", "300 reais"
  let valor = 0;
  const v = t.match(/(?:,\s*|\s)(?:uns|umas|cerca de|mais ou menos|tipo|por|valor(?: de)?|r\$)\s*r?\$?\s*(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?(?:\s*(?:reais|conto|pila))?\s*$/i)
    ?? t.match(/(?:,\s*|\s)(\d{1,3}(?:\.\d{3})+|\d+)(?:,(\d{2}))?\s*(?:reais|conto|pila)\s*$/i);
  if (v) {
    valor = Number(`${v[1].replace(/\./g, '')}.${v[2] ?? '00'}`);
    t = t.slice(0, v.index).replace(/[,\s]+$/, '');
  }
  // quem: o que vem antes de "quer", "pediu", "precisa", "está interessada", "vai querer"
  const q = t.match(/^(?:(?:o|a|seu|dona|sr\.?|sra\.?)\s+)?(.{2,60}?)\s+(?:quer|queria|pediu|pede|precisa|perguntou|esta interessad[oa] em|está interessad[oa] em|ta interessad[oa] em|vai querer|quer saber)\s+(.+)$/i);
  if (!q) return { contato: null, titulo: t.slice(0, 120) || null, valor };
  const contato = q[1].replace(/^(o|a)\s+/i, '').trim();
  const titulo = q[2].replace(/^(de|do|da|um|uma)\s+/i, '').trim();
  return { contato: contato.charAt(0).toUpperCase() + contato.slice(1), titulo: (titulo.charAt(0).toUpperCase() + titulo.slice(1)).slice(0, 120), valor };
}

/** O cliente pelo nome (igual, sem acento; ou o único que começa com o nome dito). */
async function clientePeloNome(casaId, nome) {
  const r = (await consulta('SELECT id, nome, telefone FROM cliente WHERE casa_id = $1', [casaId])).rows;
  const alvo = semAcento(nome).trim();
  if (!alvo) return null;
  const igual = r.filter((c) => semAcento(c.nome) === alvo);
  if (igual.length === 1) return igual[0];
  const comeca = r.filter((c) => semAcento(c.nome).startsWith(`${alvo} `) || semAcento(c.nome) === alvo);
  return comeca.length === 1 ? comeca[0] : null;
}

/** A resposta para cada pergunta. `ctx` = { hoje, link, pessoaId, soProprias, empresa }. */
export async function respostaCrm(casaId, r, ctx) {
  const { hoje, link } = ctx;
  const ver = link ? `\n\nVer no painel: ${link}` : '';

  if (r.acao === 'oportunidade') {
    const o = leOportunidade(r.texto);
    if (!o.titulo || !o.contato) {
      return 'Me diga quem e o quê, assim:\n_anota oportunidade: Carla quer 3 bolos pra sábado, uns 300_';
    }
    const cli = await clientePeloNome(casaId, o.contato);
    const novo = await criaOportunidade(casaId, {
      titulo: o.titulo, clienteId: cli?.id ?? null, contatoNome: cli ? null : o.contato.slice(0, 80), contatoTel: null,
      valor: o.valor, etapa: 'contato', origem: 'whatsapp', proximaAcao: 'Responder o pedido', proximaData: somaDias(hoje, 1), responsavelId: ctx.pessoaId ?? null,
    }, { pessoaId: ctx.pessoaId ?? null });
    if (novo.erro) return novo.erro;
    return `🎯 Anotei a oportunidade nº ${novo.numero}: *${o.titulo}* — ${cli ? cli.nome : `${o.contato} (contato novo)`}${o.valor ? `, ${reais(o.valor)}` : ''}.\n`
      + `Próxima ação: responder amanhã (${somaDias(hoje, 1).split('-').reverse().join('/')}). Fechou? Mande _ganhamos_ no painel ou arraste no funil.${ver}`;
  }

  if (r.acao === 'perfil') {
    const cli = await clientePeloNome(casaId, r.nome);
    if (!cli) return `Não achei um cliente só com o nome "${r.nome}". Escreva o nome como está no cadastro.`;
    const [medidas, p] = await Promise.all([clientesComMedidas(casaId, hoje), perfilDeCompra(casaId, cli.id)]);
    const c = medidas.clientes.find((x) => x.id === cli.id);
    if (!c?.compras) return `${cli.nome} ainda não tem compras registradas.`;
    const linhas = [`📊 *${cli.nome}* — ${SEGMENTOS[c.segmento].ic} ${SEGMENTOS[c.segmento].um}`,
      `${c.compras} ${c.compras === 1 ? 'compra' : 'compras'}, ${reais(c.total)} no total (ticket ${reais(c.ticket)}).`,
      c.ritmo ? `Volta a cada ~${dias(c.ritmo)}; última há ${dias(c.parado)}${c.atraso ? ` — *${dias(c.atraso)} de atraso*` : ''}.` : `Última compra há ${dias(c.parado)}.`,
      '', '*O que mais leva:*', ...p.itens.slice(0, 5).map((i) => `• ${i.nome} — ${i.vezes}x`)];
    if (p.formas[0]) linhas.push('', `Paga com: ${p.formas.map((f) => f.rotulo).join(', ')}${p.diaPreferido ? ` · compra mais no(a) ${p.diaPreferido}` : ''}.`);
    if (p.sugestoes.length) linhas.push(`💡 Para oferecer: ${p.sugestoes.map((s) => s.nome).join(', ')}.`);
    if (c.deve > 0) linhas.push(`Em aberto: ${reais(c.deve)}.`);
    return linhas.join('\n') + ver;
  }

  if (r.acao === 'funil') {
    await sincronizaOrcamentos(casaId).catch(() => {});
    const de = somaDias(hoje, -90);
    const f = resumoDoFunil(await linhasDoFunil(casaId, de, { responsavelId: ctx.soProprias ? ctx.pessoaId : null }), { de, ate: hoje, hoje });
    if (!f.abertas && !f.ganhas && !f.perdidas) return `Seu funil está vazio. Anote a primeira: _anota oportunidade: Carla quer 3 bolos pra sábado, uns 300_${ver}`;
    const etapas = Object.entries(f.porEtapa).filter(([, x]) => x.quantas).map(([k, x]) => `• ${ETAPAS[k].rotulo}: ${x.quantas} · ${reais(x.valor)}`);
    return [`🎯 *Seu funil*`, `Em aberto: ${f.abertas} · ${reais(f.valorAberto)} (previsão ${reais(f.previsto)})`, ...etapas, '',
      `Últimos 90 dias: ${f.ganhas} ganhas (${reais(f.valorGanho)}), ${f.perdidas} perdidas${f.conversao !== null ? ` — conversão de ${f.conversao}%` : ''}.`,
      f.atrasadas || f.semProximo ? `⚠️ ${f.atrasadas} com a próxima ação vencida e ${f.semProximo} sem próxima ação.` : '✅ Todas com a próxima ação em dia.'].join('\n') + ver;
  }

  const medidas = await clientesComMedidas(casaId, hoje);
  if (r.acao === 'sumindo') {
    const l = medidas.clientes.filter((c) => c.segmento === 'sumindo').sort((a, b) => b.total - a.total);
    if (!l.length) return `Ninguém sumindo agora. ✅ (Sumindo = passou de 1,5× o ritmo de compra dele.)${ver}`;
    return [`⏰ *${l.length} ${l.length === 1 ? 'cliente sumindo' : 'clientes sumindo'}* (os que mais compram primeiro):`,
      ...l.slice(0, 10).map((c) => `• ${c.nome} — sem comprar há ${dias(c.parado)}${c.ritmo ? ` (volta a cada ~${dias(c.ritmo)})` : ''}`),
      l.length > 10 ? `…e mais ${l.length - 10}.` : '', 'No painel, cada um tem a mensagem pronta para mandar.'].filter(Boolean).join('\n') + ver;
  }
  if (r.acao === 'aniversarios') {
    const l = medidas.clientes.filter((c) => c.aniversarioEm !== null && c.aniversarioEm <= 7).sort((a, b) => a.aniversarioEm - b.aniversarioEm);
    if (!l.length) return `Nenhum aniversário nos próximos 7 dias. Para aparecerem aqui, preencha o aniversário na ficha do cliente.${ver}`;
    return ['🎂 *Aniversários da semana*', ...l.map((c) => `• ${c.nome} — ${c.aniversarioEm === 0 ? '*hoje!*' : c.aniversarioEm === 1 ? 'amanhã' : `em ${dias(c.aniversarioEm)}`}`)].join('\n') + ver;
  }
  // hoje
  const a = await acoesDoDia(casaId, hoje, medidas, { empresa: ctx.empresa ?? '', responsavelId: ctx.soProprias ? ctx.pessoaId : null });
  const partes = textoDasAcoes(a);
  if (!partes.length) return `Tudo em dia no CRM hoje. ✅${ver}`;
  const top = [...a.contatos.map((x) => `• ${x.nome}${x.passo ? ` — ${x.passo}` : ''}`), ...a.aniversarios.filter((x) => x.em === 0).map((x) => `• 🎂 ${x.nome} faz aniversário hoje`),
    ...a.sumindo.slice(0, 3).map((x) => `• ⏰ ${x.nome} (sem comprar há ${dias(x.parado)})`)].slice(0, 8);
  return [`📋 *Hoje no CRM:* ${partes.join(', ')}.`, ...(top.length ? ['', ...top] : []), '', 'Abra o painel: cada um tem o botão do WhatsApp com a mensagem pronta.'].join('\n') + ver;
}
