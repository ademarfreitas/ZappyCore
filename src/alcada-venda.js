/**
 * Alçada de desconto na venda pelo WhatsApp (pendência 6 do CLAUDE.md).
 *
 * No site (orçamento) e no PDV, desconto acima do limite só passa com quem
 * aprova. Pelo WhatsApp, "vendi 2 camisetas a 30" com a camiseta a 50 no
 * cadastro gravava na hora — o vendedor dava 40% sem ninguém saber. Agora:
 *
 *   - o desconto é medido contra o PREÇO DO CADASTRO (soma dos itens do
 *     catálogo × quantidade), não contra o que a pessoa diz; item fora do
 *     catálogo não tem preço para comparar — aí só o desconto dito conta;
 *   - acima da alçada da empresa (aprovacoes.js), por quem não aprova, a venda
 *     NÃO é gravada: vira pedido de aprovação; aprovada, grava sozinha (com a
 *     data do pedido) e o vendedor fica sabendo.
 */
import { achaProduto } from './estoque.js';
import { alcadasDaCasa, precisa } from './aprovacoes.js';
import { pode } from './planos.js';
import { registraVenda } from './registro.js';
import { novaOperacao, gravaOperacao } from './operacoes.js';

const cent = (v) => Math.round((Number(v) || 0) * 100) / 100;

/** { pct, tabela, cobrado } do desconto da venda, ou null quando não há o que medir. */
export async function descontoDaVendaZap(casaId, r) {
  if (r?.intencao !== 'venda' || r.aReceber || r.atraso || !(Number(r.valor) > 0)) return null;
  const cobrado = cent(r.valor);
  const itens = r.itens?.length > 1 ? r.itens : [{ produto: r.produto, quantidade: r.quantidade ?? 1 }];
  let tabela = 0;
  for (const it of itens) {
    const p = it.produto ? await achaProduto(casaId, it.produto) : null;
    // sem preço de cadastro para algum item: não dá para dizer que vendeu abaixo
    if (!p || !(Number(p.preco) > 0)) { tabela = null; break; }
    tabela = cent(tabela + Number(p.preco) * Number(it.quantidade || 1));
  }
  if (tabela === null) {
    const dito = Number(r.desconto) > 0 ? cent(r.desconto) : 0;
    if (!dito) return null;
    tabela = cent(cobrado + dito);
  }
  if (!(tabela > cobrado)) return { pct: 0, tabela, cobrado };
  return { pct: Math.round(((tabela - cobrado) / tabela) * 10000) / 100, tabela, cobrado };
}

/**
 * A venda precisa de aprovação? null se não; senão { pct, limite, descricao }.
 * Só vale no plano com alçadas, como no site.
 */
export async function vendaPrecisaAprovar(casaId, r, acesso, plano) {
  if (!pode(plano, 'aprovacoes')) return null;
  const alc = await alcadasDaCasa(casaId);
  if (alc.desconto === null) return null;
  const d = await descontoDaVendaZap(casaId, r);
  if (!d || !precisa(alc, acesso, 'desconto', d.pct)) return null;
  const pctBR = (n) => String(n).replace('.', ',');
  const oQue = r.itens?.length > 1 ? r.itens.map((i) => `${i.quantidade} ${i.produto}`).join(', ') : `${r.quantidade ?? 1} ${r.produto ?? 'item'}`;
  return {
    pct: d.pct, limite: alc.desconto, tabela: d.tabela, cobrado: d.cobrado, gerenteAprova: alc.gerenteAprova,
    descricao: `Venda pelo WhatsApp com ${pctBR(d.pct)}% de desconto (alçada ${pctBR(alc.desconto)}%): ${oQue}${r.cliente ? ` para ${r.cliente}` : ''}`,
  };
}

/** O que vai em `dados` do pedido: a venda como foi entendida, sem texto livre. */
export function dadosDoPedido(r, hoje, pessoaId) {
  const { operacaoId, descricao, mensagem, ...venda } = r;
  return { origem: 'whatsapp', venda, hoje, pessoaId: pessoaId ?? null };
}

/**
 * Executor da aprovação 'desconto' (aprovacoes.js → decide): grava a venda
 * pedida. Volta { ok, venda } ou { erro }.
 */
export async function executaVendaAprovada(casaId, d) {
  if (d?.origem !== 'whatsapp' || !d.venda) return { erro: 'pedido sem venda' };
  const opId = novaOperacao();
  const x = await registraVenda(casaId, { ...d.venda, operacaoId: opId }, d.hoje);
  if (x.semEstoque) return { erro: `não há estoque de ${x.produto?.nome ?? 'produto'}` };
  if (x.semCredito) return { erro: `${x.cliente} ${x.motivo}` };
  if (x.ambiguo) return { erro: `há mais de um cliente chamado ${x.cliente}` };
  await gravaOperacao({ id: opId, casaId, pessoaId: d.pessoaId, origem: 'texto', acao: 'venda', interpretacao: d.venda, efeitos: { novos: x.novos ?? [] } });
  return { ok: true, venda: x };
}
