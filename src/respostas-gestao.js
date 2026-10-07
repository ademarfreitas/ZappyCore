/**
 * "Pergunte à sua empresa" — as respostas prontas de GESTÃO: produto,
 * estoque e reposição, equipe e comissão, clientes, formas de pagamento, dia
 * e hora, PDV e maquininha, orçamentos, funil, tarefas, notas, contratos e
 * compras. O entendimento está em perguntas-gestao.js.
 *
 * Mesmas regras de perguntas-dados.js: a resposta sai do banco (das mesmas
 * consultas do analista, analista/ferramentas.js), primeiro os NÚMEROS e
 * depois, quando houver, uma leitura curta com 📌 tirada desses números. Sem
 * dado, diz o que falta cadastrar — nunca estima.
 *
 * Cada tipo diz o que exige (EXIGE): permissão do perfil e recurso do plano.
 * O vendedor que pergunta "quanto vendi?" vê as vendas DELE (o filtro está
 * nas consultas); quem não tem custo no perfil não vê margem.
 */
import { consulta, semAcentoSql } from './banco.js';
import { CONSULTAS as Q } from './analista/ferramentas.js';
import { relEstoque } from './relatorios.js';
import { sugestoes, pedidosDaCasa } from './reposicao.js';
import { comissoesDoMes } from './comissoes.js';
import { listaPropostas } from './propostas.js';
import { tarefasDaCasa } from './tarefas.js';
import { receitaRecorrente, contratosDaCasa } from './contratos.js';
import { linhasDoFunil, resumoDoFunil } from './crm/funil.js';
import { rotuloForma } from './crm/metricas.js';
import { pode as planoPode } from './planos.js';
import { RESPOSTAS_CATALOGO, EXIGE_CATALOGO } from './respostas-catalogo.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qtd = (v) => Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const pct = (v) => `${String(Math.round(Number(v) * 10) / 10).replace('.', ',')}%`;
const ddmm = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : '');
const plural = (k, um, varios) => `${qtd(k)} ${Number(k) === 1 ? um : varios}`;
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
const variacaoTxt = (v) => (v === null || v === undefined ? null : v === 0 ? 'igual' : `${v > 0 ? '+' : '−'}${pct(Math.abs(v))}`);
const pode = (ctx, p) => ctx.acesso.pode(p);
const temPlano = (ctx, r) => !ctx.plano || planoPode(ctx.plano, r);

/** Permissão (todas da lista; um item que é lista vale qualquer um dela) e recurso do plano de cada tipo. */
export const EXIGE = {
  resumo: { perm: ['relatorios'] },
  produtos_ranking: { perm: ['relatorios'] }, categorias: { perm: ['relatorios'] }, vendedores: { perm: ['relatorios'] },
  formas: { perm: ['relatorios'] }, dias_semana: { perm: ['relatorios'] }, horarios: { perm: ['relatorios'] },
  ticket: { perm: ['relatorios'] }, comparativo: { perm: ['relatorios'] }, descontos: { perm: ['relatorios'] },
  cancelamentos: { perm: ['relatorios'] }, margem: { perm: ['relatorios', 'produtos.custo'] },
  produto: { perm: ['produtos.ver'] },
  repor: { perm: ['estoque.ver'], recurso: 'estoque' }, parados: { perm: ['estoque.ver'], recurso: 'estoque' },
  estoque: { perm: ['estoque.ver'], recurso: 'estoque' }, valor_estoque: { perm: ['estoque.ver', 'produtos.custo'], recurso: 'estoque' },
  cliente: { perm: ['clientes.ver'] }, clientes_novos: { perm: ['clientes.ver'] }, clientes_total: { perm: ['clientes.ver'] },
  clientes_sumindo: { perm: ['clientes.ver'], recurso: 'crm' }, aniversariantes: { perm: ['clientes.ver'], recurso: 'crm' },
  cashback: { perm: ['clientes.ver'], recurso: 'crm' }, funil: { perm: ['clientes.ver'], recurso: 'crm' },
  comissoes: { perm: ['relatorios'], recurso: 'comissoes' }, metas: { perm: ['relatorios'] },
  maquininha: { perm: ['financeiro.ver'], recurso: 'pdv' }, pdv: { perm: ['relatorios'], recurso: 'pdv' },
  orcamentos: { perm: [['orcamentos.ver', 'orcamentos.proprios']], recurso: 'orcamentos' },
  tarefas: { recurso: 'tarefas' }, notas: { perm: ['fiscal.ver'], recurso: 'fiscal' },
  contratos: { perm: ['financeiro.ver'], recurso: 'contratos' }, compras: { perm: ['estoque.ver'], recurso: 'reposicao' },
  ...EXIGE_CATALOGO,
};

/** O perfil de quem pergunta pode ver este tipo? */
export const perfilPode = (tipo, acesso) => (EXIGE[tipo]?.perm ?? []).every((p) => acesso.pode(p));

// ------------------------------------------------------------ visão geral

const R = {};

R.resumo = async (ctx) => {
  const l = [];
  const [v, cx, est, al] = await Promise.all([
    Q.vendasResumo(ctx, { de: `${ctx.hoje.slice(0, 7)}-01`, ate: ctx.hoje }),
    pode(ctx, 'financeiro.ver') ? Q.caixa(ctx).catch(() => null) : null,
    pode(ctx, 'estoque.ver') && temPlano(ctx, 'estoque') ? relEstoque(ctx.casaId, ctx.hoje).catch(() => null) : null,
    Q.alertas(ctx).catch(() => null),
  ]);
  const hoje = await Q.vendasResumo(ctx, { de: ctx.hoje, ate: ctx.hoje, comparar: false });
  l.push(`*Como está a empresa hoje (${ddmm(ctx.hoje)})*`);
  l.push(`💰 Vendas hoje: ${reais(hoje.atual.faturamento)} (${plural(hoje.atual.vendas, 'venda', 'vendas')})`);
  const vm = variacaoTxt(v.variacao_pct.faturamento);
  l.push(`📅 No mês: *${reais(v.atual.faturamento)}*${vm ? ` (${vm} contra o mesmo trecho do período anterior)` : ''} · ticket ${reais(v.atual.ticket_medio)}`);
  if (cx) {
    if (cx.saldo_hoje !== null && cx.saldo_hoje !== undefined) l.push(`🏦 Saldo do caixa: ${reais(cx.saldo_hoje)}`);
    if (cx.a_receber.vencido > 0) l.push(`📥 Vencido a receber: *${reais(cx.a_receber.vencido)}*`);
    l.push(`📤 A pagar em 7 dias: ${reais(cx.a_pagar.proximos_7_dias)}${cx.a_pagar.vencido > 0 ? ` · vencido: *${reais(cx.a_pagar.vencido)}*` : ''}`);
  }
  if (est?.linhas.length) {
    const acabando = est.linhas.filter((x) => x.situacao === 'ok' && x.diasDeEstoque !== null && x.diasDeEstoque <= 7).length;
    if (est.total.repor || acabando) l.push(`📦 Estoque: ${plural(est.total.repor, 'produto para repor', 'produtos para repor')}${acabando ? ` e ${plural(acabando, 'acabando', 'acabando')} em até 7 dias` : ''}`);
  }
  const alertas = al?.alertas ?? [];
  if (alertas.length) {
    l.push('', '⚠️ *Atenção:*', ...alertas.slice(0, 4).map((a) => `• ${a.titulo ?? a.texto ?? a.mensagem ?? ''}`.trim()));
  } else l.push('', '✅ Nenhum alerta agora.');
  if (al?.tarefas_abertas?.length) l.push(`📋 ${plural(al.tarefas_abertas.length, 'tarefa aberta', 'tarefas abertas')} — mande _tarefas_ para ver.`);
  return l.join('\n');
};

// ------------------------------------------------------------ produtos

R.produtos_ranking = async (ctx, p) => {
  const custo = pode(ctx, 'produtos.custo');
  let ordem = p.ordem === 'lucro' && !custo ? 'faturamento' : p.ordem ?? 'quantidade';
  let r = await Q.vendasPor(ctx, { de: p.periodo.de, ate: p.periodo.ate, por: 'produto', ordenar: ordem, crescente: !!p.crescente, limite: p.limite ?? 10 });
  if (r.erro) return r.erro;
  if (!r.grupos) return `Nenhuma venda com produto ${p.periodo.rotulo}. (As vendas lançadas só com valor, sem dizer o produto, não entram aqui: _vendi 3 camisetas a 50_ ou pelo PDV.)`;
  let aviso = '';
  if (ordem === 'lucro' && !r.itens.some((x) => x.lucro_bruto !== undefined && x.lucro_bruto !== null)) {
    aviso = '\n_Nenhum produto vendido tem custo cadastrado, então mostrei por faturamento. Cadastre o custo em Produtos para ver o lucro de cada um._';
    ordem = 'faturamento';
    r = await Q.vendasPor(ctx, { de: p.periodo.de, ate: p.periodo.ate, por: 'produto', ordenar: ordem, crescente: !!p.crescente, limite: p.limite ?? 10 });
  }
  const criterio = { quantidade: 'quantidade', faturamento: 'faturamento', lucro: 'lucro', vendas: 'nº de vendas' }[ordem];
  const titulo = p.crescente ? 'Produtos que MENOS venderam' : ordem === 'lucro' ? 'Produtos que MAIS dão lucro' : 'Produtos mais vendidos';
  const linhas = [`*${titulo} ${p.periodo.rotulo}* (por ${criterio})`];
  r.itens.forEach((x, i) => {
    const partes = [`${qtd(x.quantidade)} un`, reais(x.faturamento)];
    if (ordem === 'lucro' && x.lucro_bruto !== undefined) partes.push(`lucro ${reais(x.lucro_bruto)}${x.margem_pct !== null && x.margem_pct !== undefined ? ` (${pct(x.margem_pct)})` : ''}`);
    else partes.push(`${pct(x.participacao_pct ?? 0)} do total`);
    linhas.push(`${i + 1}. ${x.nome} — ${partes.join(' · ')}`);
  });
  if (r.outros) linhas.push(`…e mais ${plural(r.outros.grupos, 'produto', 'produtos')} (${reais(r.outros.faturamento)}).`);
  if (!p.crescente && r.itens.length >= 3 && r.grupos > 5) {
    const tres = r.itens.slice(0, 3).reduce((s, x) => s + (x.participacao_pct ?? 0), 0);
    if (ordem !== 'lucro') linhas.push('', `📌 Os 3 primeiros são ${pct(tres)} do que você vendeu ${p.periodo.rotulo}${tres >= 50 ? ' — não deixe faltar: _o que preciso repor?_' : '.'}`);
  }
  if (p.crescente) linhas.push('', '_Aqui só entra o que vendeu pelo menos uma vez. O que não vendeu nada: o que está parado no estoque?_');
  return linhas.join('\n') + aviso;
};

R.categorias = async (ctx, p) => {
  const r = await Q.vendasPor(ctx, { de: p.periodo.de, ate: p.periodo.ate, por: 'categoria', ordenar: p.ordem === 'lucro' && pode(ctx, 'produtos.custo') ? 'lucro' : 'faturamento', crescente: !!p.crescente, limite: p.limite ?? 10 });
  if (r.erro) return r.erro;
  if (!r.grupos) return `Nenhuma venda com produto ${p.periodo.rotulo}.`;
  const linhas = [`*Vendas por categoria ${p.periodo.rotulo}*`, ...r.itens.map((x, i) => `${i + 1}. ${x.nome} — ${reais(x.faturamento)} (${pct(x.participacao_pct ?? 0)})${x.margem_pct !== undefined && x.margem_pct !== null ? ` · margem ${pct(x.margem_pct)}` : ''}`)];
  if (r.itens.length === 1 && r.itens[0].nome === 'Sem categoria') linhas.push('', '📌 Seus produtos estão sem categoria. Dê uma categoria a cada um em Produtos para ver o que vende mais por linha.');
  return linhas.join('\n');
};

/** Vendas de UM produto num período (a ficha traz 30 e 90 dias; aqui, o período pedido). */
async function vendasDoProdutoNoPeriodo(ctx, nome, de, ate) {
  const vendedor = pode(ctx, 'vendas.ver') ? '' : ' AND v.vendedor_id = $5';
  const params = [ctx.casaId, semAcento(nome), de, ate, ...(vendedor ? [ctx.acesso.funcionarioId ?? '00000000-0000-0000-0000-000000000000'] : [])];
  return (await consulta(
    `SELECT COALESCE(sum(vi.quantidade), 0)::float AS quantidade, COALESCE(sum(vi.total), 0)::float AS faturamento, count(DISTINCT v.id)::int AS vendas
       FROM venda_item vi JOIN venda v ON v.id = vi.venda_id LEFT JOIN produto pr ON pr.id = vi.produto_id
      WHERE v.casa_id = $1 AND v.status = 'confirmada' AND v.data BETWEEN $3 AND $4${vendedor}
        AND ${semAcentoSql('COALESCE(pr.nome, vi.descricao)')} = $2`, params)).rows[0];
}

R.produto = async (ctx, p) => {
  const r = await Q.produto(ctx, { busca: p.produto });
  if (r.erro) return r.erro;
  if (!r.achados) return `Não achei produto com *${p.produto}* no nome. Confira como ele está cadastrado em Produtos, ou pergunte _quais produtos mais vendo?_`;
  const x = r.produtos[0];
  const l = [`*${x.nome}*${x.ativo === false ? ' (inativo)' : ''}`];
  if (x.tipo === 'produto') {
    const sit = x.estoque <= 0 ? ' ⚠️ sem estoque' : x.estoque_minimo !== null && x.estoque_minimo !== undefined && x.estoque <= x.estoque_minimo ? ' ⚠️ abaixo do mínimo' : '';
    l.push(`📦 Estoque: *${qtd(x.estoque)}*${x.estoque_minimo !== null && x.estoque_minimo !== undefined ? ` (mínimo ${qtd(x.estoque_minimo)})` : ''}${sit}`);
    if (x.dias_de_estoque_no_ritmo_atual !== null && x.dias_de_estoque_no_ritmo_atual !== undefined) l.push(`⏳ No ritmo atual, dá para uns ${plural(x.dias_de_estoque_no_ritmo_atual, 'dia', 'dias')}`);
  }
  if (p.periodo) {
    const v = await vendasDoProdutoNoPeriodo(ctx, x.nome, p.periodo.de, p.periodo.ate);
    l.push(`🛒 Vendido ${p.periodo.rotulo}: *${qtd(v.quantidade)} un* · ${reais(v.faturamento)} (${plural(v.vendas, 'venda', 'vendas')})`);
  }
  l.push(`🛒 Últimos 30 dias: ${qtd(x.vendido_30_dias.quantidade)} un · ${reais(x.vendido_30_dias.faturamento)}`);
  l.push(`🛒 Últimos 90 dias: ${qtd(x.vendido_90_dias.quantidade)} un · ${reais(x.vendido_90_dias.faturamento)}`);
  l.push(x.ultima_venda ? `Última venda: ${ddmm(x.ultima_venda)} (${plural(x.dias_sem_vender, 'dia', 'dias')} atrás)` : 'Não vendeu nos últimos 90 dias.');
  l.push(`💲 Preço: ${reais(x.preco)}${x.custo !== undefined ? ` · custo ${x.custo > 0 ? reais(x.custo) : 'não cadastrado'}${x.margem_pct !== null && x.margem_pct !== undefined ? ` · margem ${pct(x.margem_pct)}` : ''}` : ''}`);
  if (x.tipo === 'produto' && x.estoque <= 0 && x.vendido_30_dias.quantidade > 0) l.push('', '📌 Vende e está sem estoque: cada dia assim é venda perdida. Veja _o que preciso repor?_');
  else if (x.tipo === 'produto' && x.estoque > 0 && !x.ultima_venda) l.push('', '📌 Tem estoque e não vendeu em 90 dias: vale uma promoção ou combo para girar.');
  if (r.achados > 1) l.push('', `Achei também: ${r.produtos.slice(1).map((y) => y.nome).join(', ')}.`);
  return l.join('\n');
};

// ------------------------------------------------------------ estoque

/** Quanto comprar: a sugestão de Compras › Reposição (giro × prazo do fornecedor + 30 dias + mínimo − estoque). */
async function sugestaoDeCompra(ctx) {
  if (!temPlano(ctx, 'reposicao')) return null;
  return sugestoes(ctx.casaId, ctx.hoje).catch(() => null);
}

R.repor = async (ctx) => {
  const [e, s] = await Promise.all([relEstoque(ctx.casaId, ctx.hoje), sugestaoDeCompra(ctx)]);
  if (!e.linhas.length) return 'Você ainda não tem produto com controle de estoque. Cadastre: _cadastrar produto camiseta preço 50 custo 20 mínimo 10_ e dê entrada: _chegaram 30 camisetas_.';
  const comprar = new Map((s?.linhas ?? []).map((x) => [x.nome, x]));
  const repor = e.linhas.filter((x) => x.situacao !== 'ok');
  const acabando = e.linhas.filter((x) => x.situacao === 'ok' && x.diasDeEstoque !== null && x.diasDeEstoque <= 7).sort((a, b) => a.diasDeEstoque - b.diasDeEstoque);
  const custo = pode(ctx, 'produtos.custo');
  const sug = (x) => { const c = comprar.get(x.nome); return c ? ` · *comprar ${qtd(c.quantidade)}*` : ''; };
  if (!repor.length && !acabando.length) {
    const semMinimo = e.linhas.filter((x) => x.minimo === null).length;
    return `✅ Nada para repor agora: nenhum produto zerado, abaixo do mínimo ou acabando nos próximos 7 dias.${semMinimo ? `\n_${plural(semMinimo, 'produto está', 'produtos estão')} sem estoque mínimo — com o mínimo eu aviso antes de acabar: _mínimo da camiseta 10__` : ''}`;
  }
  const ic = { negativo: '🔴', zerado: '🔴', baixo: '🟡' };
  const l = [`*Para repor: ${plural(repor.length + acabando.length, 'produto', 'produtos')}*`];
  for (const x of repor.slice(0, 15)) {
    const est = x.situacao === 'zerado' ? 'zerado' : x.situacao === 'negativo' ? `negativo (${qtd(x.estoque)})` : `${qtd(x.estoque)} (mínimo ${qtd(x.minimo)})`;
    l.push(`${ic[x.situacao]} ${x.nome} — ${est}${x.saiu30 ? ` · saíram ${qtd(x.saiu30)} em 30 dias` : ''}${sug(x)}`);
  }
  if (repor.length > 15) l.push(`…e mais ${repor.length - 15}.`);
  if (acabando.length) {
    l.push('', '⏳ *Acabando em até 7 dias* (no ritmo de venda):');
    for (const x of acabando.slice(0, 10)) l.push(`• ${x.nome} — ${qtd(x.estoque)} em estoque, dá para ~${plural(x.diasDeEstoque, 'dia', 'dias')}${sug(x)}`);
  }
  if (s?.porFornecedor?.length) {
    const grupos = s.porFornecedor.filter((g) => g.itens.length).slice(0, 4);
    l.push('', '🧾 *Pedido sugerido por fornecedor:*', ...grupos.map((g) => `• ${g.fornecedor}: ${plural(g.itens.length, 'item', 'itens')}${custo && g.total > 0 ? ` · ~${reais(g.total)} pelo último custo` : ''}`));
    l.push('', '📌 O pedido sai pronto em Compras › Reposição (quantidade = giro × prazo do fornecedor + 30 dias + mínimo − estoque).');
  } else if (!temPlano(ctx, 'reposicao')) {
    l.push('', '_A quantidade sugerida para comprar e o pedido pronto por fornecedor estão no plano Empresa+._');
  }
  return l.join('\n');
};

R.parados = async (ctx) => {
  const e = await relEstoque(ctx.casaId, ctx.hoje);
  if (!e.linhas.length) return 'Você ainda não tem produto com controle de estoque.';
  const custo = pode(ctx, 'produtos.custo');
  const parados = e.linhas.filter((x) => x.estoque > 0 && x.saiu30 === 0).sort((a, b) => b.valorEmEstoque - a.valorEmEstoque || b.estoque - a.estoque);
  if (!parados.length) return '✅ Nenhum produto parado: tudo o que tem estoque vendeu nos últimos 30 dias.';
  const valor = cent(parados.reduce((s, x) => s + x.valorEmEstoque, 0));
  const l = [`*Parados (com estoque e sem venda há 30 dias): ${plural(parados.length, 'produto', 'produtos')}*${custo && valor > 0 ? ` — ${reais(valor)} em mercadoria` : ''}`];
  for (const x of parados.slice(0, 12)) l.push(`• ${x.nome} — ${qtd(x.estoque)} un${custo && x.valorEmEstoque > 0 ? ` · ${reais(x.valorEmEstoque)}` : ''}${x.mexido ? ` · último movimento ${ddmm(x.mexido)}` : ''}`);
  if (parados.length > 12) l.push(`…e mais ${parados.length - 12}.`);
  l.push('', '📌 Dinheiro parado na prateleira: promoção, combo com um campeão de vendas ou devolução ao fornecedor liberam caixa.');
  return l.join('\n');
};

R.valor_estoque = async (ctx) => {
  const e = await relEstoque(ctx.casaId, ctx.hoje);
  if (!e.linhas.length) return 'Você ainda não tem produto com controle de estoque.';
  const top = [...e.linhas].filter((x) => x.valorEmEstoque > 0).sort((a, b) => b.valorEmEstoque - a.valorEmEstoque).slice(0, 5);
  const parado = cent(e.linhas.filter((x) => x.estoque > 0 && x.saiu30 === 0).reduce((s, x) => s + x.valorEmEstoque, 0));
  const l = [`*Valor do estoque (pelo custo): ${reais(e.total.valor)}*`, `• ${plural(e.total.produtos, 'produto', 'produtos')} com controle de estoque`];
  if (parado > 0) l.push(`• Parado sem venda há 30 dias: ${reais(parado)}${e.total.valor ? ` (${pct((parado / e.total.valor) * 100)})` : ''}`);
  if (top.length) l.push('', 'Onde está o dinheiro:', ...top.map((x) => `• ${x.nome}: ${reais(x.valorEmEstoque)} (${qtd(x.estoque)} un)`));
  if (e.total.semCusto) l.push('', `⚠️ ${plural(e.total.semCusto, 'produto com estoque está', 'produtos com estoque estão')} sem custo cadastrado e ficaram fora da conta.`);
  return l.join('\n');
};

R.estoque = async (ctx) => {
  const e = await relEstoque(ctx.casaId, ctx.hoje);
  if (!e.linhas.length) return 'Você ainda não tem produto com controle de estoque.';
  const acabando = e.linhas.filter((x) => x.situacao === 'ok' && x.diasDeEstoque !== null && x.diasDeEstoque <= 7).length;
  const parados = e.linhas.filter((x) => x.estoque > 0 && x.saiu30 === 0).length;
  const l = [`*Estoque: ${plural(e.total.produtos, 'produto', 'produtos')}*`,
    `• Para repor (zerado, negativo ou abaixo do mínimo): ${e.total.repor}`,
    `• Acabando em até 7 dias: ${acabando}`,
    `• Parados sem venda há 30 dias: ${parados}`];
  if (pode(ctx, 'produtos.custo')) l.push(`• Valor (pelo custo): ${reais(e.total.valor)}`);
  l.push('', 'Para ver a lista: _o que preciso repor?_ ou _o que está parado?_');
  return l.join('\n');
};

// ------------------------------------------------------------ vendas: quem, como, quando

R.vendedores = async (ctx, p) => {
  const r = await Q.vendasPor(ctx, { de: p.periodo.de, ate: p.periodo.ate, por: 'vendedor', ordenar: 'faturamento', crescente: !!p.crescente, limite: 15 });
  if (r.erro) return r.erro;
  if (!r.grupos) return `Nenhuma venda ${p.periodo.rotulo}.`;
  const itens = p.ordem === 'ticket' ? [...r.itens].sort((a, b) => b.ticket_medio - a.ticket_medio) : r.itens;
  if (itens.length === 1 && itens[0].nome === 'Sem vendedor') return `As vendas ${p.periodo.rotulo} (${reais(r.total_do_periodo)}) não têm vendedor identificado. Para o ranking, escolha o vendedor na venda ou no PDV.`;
  const l = [`*Vendas por vendedor ${p.periodo.rotulo}*${p.ordem === 'ticket' ? ' (por ticket médio)' : ''}`,
    ...itens.map((x, i) => `${i + 1}. ${x.nome} — ${reais(x.faturamento)} · ${plural(x.vendas, 'venda', 'vendas')} · ticket ${reais(x.ticket_medio)} (${pct(x.participacao_pct ?? 0)})`)];
  const com = itens.filter((x) => x.nome !== 'Sem vendedor');
  if (com.length >= 2 && !p.crescente) l.push('', `📌 ${com[0].nome} lidera com ${pct(com[0].participacao_pct ?? 0)} das vendas.`);
  return l.join('\n');
};

R.formas = async (ctx, p) => {
  const r = await Q.vendasPor(ctx, { de: p.periodo.de, ate: p.periodo.ate, por: 'forma_pagamento', limite: 15 });
  if (r.erro) return r.erro;
  if (!r.grupos) return `Nenhuma venda ${p.periodo.rotulo}.`;
  if (p.forma) {
    const alvo = { cartao: ['cartão', 'crédito', 'débito'], 'cartao de credito': ['crédito'], credito: ['crédito'], 'cartao de debito': ['débito'], debito: ['débito'], especie: ['dinheiro'], fiado: ['caderneta', 'a prazo'], crediario: ['caderneta', 'a prazo', 'parcelado'] }[p.forma] ?? [p.forma];
    const achados = r.itens.filter((x) => alvo.some((a) => semAcento(x.nome).includes(semAcento(a))));
    const soma = cent(achados.reduce((s, x) => s + x.faturamento, 0));
    const n = achados.reduce((s, x) => s + x.vendas, 0);
    return `*${rotuloForma(p.forma === 'especie' ? 'dinheiro' : p.forma.split(' ').pop())} ${p.periodo.rotulo}: ${reais(soma)}*\n${plural(n, 'venda', 'vendas')} · ${r.total_do_periodo ? pct((soma / r.total_do_periodo) * 100) : '0%'} de tudo o que você vendeu (${reais(r.total_do_periodo)}).`;
  }
  return [`*Como seus clientes pagaram ${p.periodo.rotulo}*`, ...r.itens.map((x) => `• ${x.nome}: ${reais(x.faturamento)} (${pct(x.participacao_pct ?? 0)}) · ${plural(x.vendas, 'venda', 'vendas')}`),
    `Total: ${reais(r.total_do_periodo)}`].join('\n');
};

R.dias_semana = async (ctx, p) => {
  const r = await Q.vendasPor(ctx, { de: p.periodo.de, ate: p.periodo.ate, por: 'dia_semana', limite: 7 });
  if (r.erro) return r.erro;
  if (!r.grupos) return `Nenhuma venda ${p.periodo.rotulo}.`;
  const itens = [...r.itens].sort((a, b) => b.faturamento - a.faturamento);
  const l = [`*Vendas por dia da semana ${p.periodo.rotulo}*`, ...itens.map((x, i) => `${i + 1}. ${x.nome} — ${reais(x.faturamento)} (${pct(x.participacao_pct ?? 0)}) · ${plural(x.vendas, 'venda', 'vendas')}`)];
  if (itens.length >= 3) l.push('', `📌 ${itens[0].nome} é o dia mais forte e ${itens.at(-1).nome} o mais fraco: reforce a equipe no forte e use o fraco para promoção.`);
  return l.join('\n');
};

R.horarios = async (ctx, p) => {
  const r = await Q.vendasPor(ctx, { de: p.periodo.de, ate: p.periodo.ate, por: 'hora', limite: 24 });
  if (r.erro) return r.erro;
  if (!r.grupos) return `Nenhuma venda ${p.periodo.rotulo}.`;
  const itens = [...r.itens].sort((a, b) => b.faturamento - a.faturamento);
  const l = [`*Horários de mais venda ${p.periodo.rotulo}*`, ...itens.slice(0, 5).map((x, i) => `${i + 1}. ${x.nome} — ${reais(x.faturamento)} (${pct(x.participacao_pct ?? 0)}) · ${plural(x.vendas, 'venda', 'vendas')}`)];
  if (itens.length > 5) l.push(`Mais fraco: ${itens.at(-1).nome} (${reais(itens.at(-1).faturamento)}).`);
  l.push('', '_Pelo horário em que a venda foi registrada no sistema._');
  return l.join('\n');
};

// ------------------------------------------------------------ vendas: os números

const periodoDoResumo = (p) => ({ de: p.periodo.de, ate: p.periodo.ate });
const rotuloAnterior = (a) => `${ddmm(a.de)} a ${ddmm(a.ate)}`;

R.ticket = async (ctx, p) => {
  const r = await Q.vendasResumo(ctx, periodoDoResumo(p));
  if (r.erro) return r.erro;
  if (!r.atual.vendas) return `Nenhuma venda ${p.periodo.rotulo}.`;
  const v = variacaoTxt(r.variacao_pct.ticket_medio);
  return [`*Ticket médio ${p.periodo.rotulo}: ${reais(r.atual.ticket_medio)}*`,
    `• ${plural(r.atual.vendas, 'venda', 'vendas')} somando ${reais(r.atual.faturamento)}`,
    `• Período anterior (${rotuloAnterior(r.anterior)}): ${reais(r.anterior.ticket_medio)}${v ? ` (${v})` : ''}`,
    ...(r.atual.itens_vendidos ? [`• Itens por venda: ${qtd(r.atual.itens_vendidos / r.atual.vendas)}`] : []),
    '', '📌 Para subir o ticket: ofereça um item complementar no balcão ou combo do mais vendido com o que está parado.'].join('\n');
};

R.comparativo = async (ctx, p) => {
  const r = await Q.vendasResumo(ctx, periodoDoResumo(p));
  if (r.erro) return r.erro;
  const a = r.atual, b = r.anterior;
  if (!a.vendas && !b.vendas) return `Nenhuma venda ${p.periodo.rotulo} nem no período anterior.`;
  const vf = r.variacao_pct.faturamento;
  const l = [`*Vendas ${p.periodo.rotulo}: ${reais(a.faturamento)}*${vf !== null ? ` — ${vf > 0 ? `${pct(vf)} a mais` : vf < 0 ? `${pct(-vf)} a menos` : 'igual'} que no período anterior` : ''}`,
    `• Período anterior (${rotuloAnterior(b)}): ${reais(b.faturamento)}`,
    `• Diferença: ${reais(r.diferenca_faturamento)}`,
    `• Vendas: ${a.vendas} contra ${b.vendas}${variacaoTxt(r.variacao_pct.vendas) ? ` (${variacaoTxt(r.variacao_pct.vendas)})` : ''}`,
    `• Ticket médio: ${reais(a.ticket_medio)} contra ${reais(b.ticket_medio)}${variacaoTxt(r.variacao_pct.ticket_medio) ? ` (${variacaoTxt(r.variacao_pct.ticket_medio)})` : ''}`];
  if (vf !== null && vf < 0) {
    const menosVendas = (r.variacao_pct.vendas ?? 0) < 0, ticketMenor = (r.variacao_pct.ticket_medio ?? 0) < 0;
    l.push('', `📌 ${menosVendas && !ticketMenor ? 'A queda veio de MENOS vendas (o ticket se manteve): é movimento — chame os clientes que sumiram.' : ticketMenor && !menosVendas ? 'A queda veio do TICKET menor (o nº de vendas se manteve): cada cliente está levando menos.' : 'Caíram o número de vendas e o ticket.'}`);
  }
  l.push('_Compara com o período anterior de mesmo tamanho._');
  return l.join('\n');
};

R.descontos = async (ctx, p) => {
  const r = await Q.vendasResumo(ctx, { ...periodoDoResumo(p), comparar: false });
  const a = r.atual;
  if (!a.vendas) return `Nenhuma venda ${p.periodo.rotulo}.`;
  const bruto = a.faturamento + a.descontos;
  return [`*Descontos ${p.periodo.rotulo}: ${reais(a.descontos)}*`, `• ${bruto ? pct((a.descontos / bruto) * 100) : '0%'} do valor cheio das vendas (${reais(bruto)})`,
    ...(a.descontos > 0 && bruto && a.descontos / bruto > 0.08 ? ['', '📌 Desconto acima de 8% do faturamento pesa na margem. Veja quem mais dá desconto no PDV › Relatório.'] : [])].join('\n');
};

R.cancelamentos = async (ctx, p) => {
  const r = await Q.vendasResumo(ctx, { ...periodoDoResumo(p), comparar: false });
  const c = r.atual.canceladas;
  if (!c.vendas) return `Nenhuma venda cancelada ${p.periodo.rotulo}. 👏`;
  return `*Canceladas ${p.periodo.rotulo}: ${plural(c.vendas, 'venda', 'vendas')}, ${reais(c.valor)}*\n(Confirmadas no período: ${plural(r.atual.vendas, 'venda', 'vendas')}, ${reais(r.atual.faturamento)}.)`;
};

R.margem = async (ctx, p) => {
  const r = await Q.vendasResumo(ctx, { ...periodoDoResumo(p), comparar: false });
  const a = r.atual;
  if (!a.vendas) return `Nenhuma venda ${p.periodo.rotulo}.`;
  if (!a.faturamento_dos_itens_com_custo) return 'Não dá para calcular a margem: nenhum produto vendido tem custo cadastrado. Cadastre o custo em Produtos (ou dê entrada de mercadoria com o custo).';
  return [`*Margem bruta ${p.periodo.rotulo}: ${pct(a.margem_bruta_pct ?? 0)}*`,
    `• Lucro bruto dos itens com custo: ${reais(a.lucro_bruto_dos_itens_com_custo)} sobre ${reais(a.faturamento_dos_itens_com_custo)}`,
    ...(a.pct_do_faturamento_com_custo_cadastrado !== null && a.pct_do_faturamento_com_custo_cadastrado < 90 ? [`⚠️ Só ${pct(a.pct_do_faturamento_com_custo_cadastrado)} do faturamento tem custo cadastrado — o resto ficou fora da conta.`] : []),
    '_Margem bruta: preço menos custo da mercadoria, antes das despesas. O lucro com despesas: _qual meu lucro?__'].join('\n');
};

// ------------------------------------------------------------ clientes

R.cliente = async (ctx, p) => {
  const r = await Q.cliente(ctx, { busca: p.cliente });
  if (r.erro) return r.erro;
  if (!r.achados) return `Não tenho cliente chamado *${p.cliente}*.`;
  const c = r.clientes[0];
  const l = [`*${c.nome}* — ${c.segmento}`];
  if (c.compras) {
    l.push(`🛒 ${plural(c.compras, 'compra', 'compras')}, ${reais(c.total_comprado)} no total · ticket ${reais(c.ticket_medio)}`);
    l.push(`📅 Última compra: ${ddmm(c.ultima_compra)} (${plural(c.dias_sem_comprar, 'dia', 'dias')} atrás)${c.compra_a_cada_dias ? ` · costuma voltar a cada ${plural(c.compra_a_cada_dias, 'dia', 'dias')}` : ''}`);
    if (c.mais_comprados?.length) l.push(`❤️ O que mais compra: ${c.mais_comprados.map((x) => `${x.nome} (${qtd(x.quantidade)})`).join(', ')}`);
  } else l.push('Ainda não tem compra registrada.');
  if (c.em_aberto > 0) l.push(`💳 Em aberto: ${reais(c.em_aberto)}${c.vencido > 0 ? ` · *vencido ${reais(c.vencido)}* desde ${ddmm(c.vencido_desde)}` : ''}`);
  if (c.cashback) l.push(`🎁 Cashback: ${reais(c.cashback.saldo)}`);
  if (c.aniversario_em_dias !== null && c.aniversario_em_dias !== undefined && c.aniversario_em_dias <= 15) l.push(`🎂 Aniversário em ${plural(c.aniversario_em_dias, 'dia', 'dias')}`);
  if (/sumindo|perdido/i.test(c.segmento)) l.push('', '📌 Passou do ritmo de compra: vale um "sentimos sua falta" pelo WhatsApp.');
  if (r.achados > 1) l.push('', `Achei também: ${r.clientes.slice(1).map((x) => x.nome).join(', ')}.`);
  return l.join('\n');
};

R.clientes_sumindo = async (ctx) => {
  const r = await Q.clientes(ctx);
  const s = r.sumindo_que_mais_compravam ?? [], pd = r.perdidos_que_mais_compravam ?? [];
  if (!s.length && !pd.length) return r.clientes ? '✅ Ninguém sumindo: seus clientes estão voltando no ritmo de sempre.' : 'Você ainda não tem clientes com compra registrada.';
  const linha = (c) => `• ${c.nome} — ${plural(c.dias_sem_comprar, 'dia', 'dias')} sem comprar · já comprou ${reais(c.total_comprado)}`;
  const l = [];
  if (s.length) l.push(`*Sumindo (passaram do ritmo de volta): ${r.por_segmento?.Sumindo ?? s.length}*`, ...s.map(linha));
  if (pd.length) l.push(...(l.length ? [''] : []), `*Perdidos (sumiram há muito tempo): ${r.por_segmento?.Perdidos ?? pd.length}*`, ...pd.map(linha));
  l.push('', '📌 Comece pelos que mais compravam. A mensagem de "sentimos sua falta" sai pronta no CRM › Hoje.');
  return l.join('\n');
};

R.aniversariantes = async (ctx) => {
  const r = await Q.clientes(ctx);
  const a = r.aniversariantes_proximos_7_dias ?? [];
  if (!a.length) return 'Nenhum aniversariante nos próximos 7 dias (entre os clientes com data de aniversário cadastrada).';
  return ['*Aniversariantes dos próximos 7 dias*', ...a.map((x) => `🎂 ${x.nome} — ${x.em_dias === 0 ? 'hoje' : x.em_dias === 1 ? 'amanhã' : `em ${x.em_dias} dias`}`), '', '📌 Um parabéns com um mimo traz o cliente de volta.'].join('\n');
};

R.cashback = async (ctx) => {
  const r = await Q.clientes(ctx);
  if (r.cashback === 'desligado' || !r.cashback_ultimos_90_dias) return 'O cashback está desligado. Ligue em CRM › Cashback: o cliente ganha um % de volta e tem motivo para voltar.';
  const c = r.cashback_ultimos_90_dias;
  return ['*Cashback nos últimos 90 dias*', `• Creditado: ${reais(c.creditado)}${c.bonus ? ` (+ ${reais(c.bonus)} em bônus de volta)` : ''}`,
    `• Usado em compras: ${reais(c.usado_em_compras)} em ${plural(c.vendas_com_cashback, 'venda', 'vendas')} que somaram ${reais(c.vendido_nessas_vendas)}`,
    `• Saldo em aberto com clientes: ${reais(c.saldo_em_aberto)}${c.vencendo_em_7_dias ? ` · vence em 7 dias: ${reais(c.vencendo_em_7_dias)}` : ''}`].join('\n');
};

R.clientes_novos = async (ctx, p) => {
  const { de, ate, rotulo } = p.periodo;
  const [primeira, cadastro] = await Promise.all([
    consulta(`SELECT c.nome, x.primeira::text AS primeira, x.total::float AS total FROM (
                SELECT cliente_id, min(data) AS primeira, sum(total) AS total FROM venda
                 WHERE casa_id = $1 AND status = 'confirmada' AND cliente_id IS NOT NULL GROUP BY 1) x
                JOIN cliente c ON c.id = x.cliente_id WHERE x.primeira BETWEEN $2 AND $3 ORDER BY x.primeira DESC`, [ctx.casaId, de, ate]),
    consulta(`SELECT count(*)::int AS n FROM cliente WHERE casa_id = $1 AND (criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3`, [ctx.casaId, de, ate]),
  ]);
  const novos = primeira.rows;
  if (!novos.length) return `Nenhum cliente comprou pela primeira vez ${rotulo}.${cadastro.rows[0].n ? ` (${plural(cadastro.rows[0].n, 'cliente foi cadastrado', 'clientes foram cadastrados')} no período.)` : ''}`;
  return [`*Clientes novos ${rotulo}: ${novos.length}*`, `(primeira compra no período · ${plural(cadastro.rows[0].n, 'cadastro novo', 'cadastros novos')})`,
    ...novos.slice(0, 10).map((x) => `• ${x.nome} — 1ª compra ${ddmm(x.primeira)}`), ...(novos.length > 10 ? [`…e mais ${novos.length - 10}.`] : [])].join('\n');
};

R.clientes_total = async (ctx, p) => {
  const r = (await consulta(
    `SELECT (SELECT count(*) FROM cliente WHERE casa_id = $1)::int AS total,
            (SELECT count(DISTINCT cliente_id) FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data BETWEEN $2 AND $3)::int AS no_periodo,
            (SELECT count(DISTINCT cliente_id) FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data > $3::date - 90)::int AS ativos90`,
    [ctx.casaId, p.periodo.de, p.periodo.ate])).rows[0];
  return [`*Clientes cadastrados: ${r.total}*`, `• Compraram ${p.periodo.rotulo}: ${r.no_periodo}`, `• Compraram nos últimos 90 dias: ${r.ativos90}`,
    '_Conta só as vendas com cliente identificado._'].join('\n');
};

// ------------------------------------------------------------ equipe

R.comissoes = async (ctx, p) => {
  const mes = p.periodo.de.slice(0, 7);
  const c = await comissoesDoMes(ctx.casaId, mes);
  let linhas = c.linhas;
  if (!pode(ctx, 'equipe.ver')) linhas = linhas.filter((x) => x.id === ctx.acesso.funcionarioId);
  if (!linhas.length) return `Nenhum vendedor com venda ou comissão em ${mes.slice(5)}/${mes.slice(0, 4)}. Defina a comissão de cada um em Equipe › Comissões.`;
  const total = cent(linhas.reduce((s, x) => s + x.comissao, 0));
  return [`*Comissões de ${mes.slice(5)}/${mes.slice(0, 4)}: ${reais(total)}*`,
    ...linhas.map((x) => `• ${x.nome}: ${reais(x.comissao)}${x.pct ? ` (${pct(x.pct)} sobre ${x.base === 'margem' ? 'a margem recebida' : 'o recebido'})` : ' (sem % definido)'} · vendeu ${reais(x.vendido)}, recebido ${reais(x.recebido)}`),
    '_Comissão sobre o que já foi RECEBIDO das vendas de cada um no mês._'].join('\n');
};

R.metas = async (ctx, p) => {
  const mes = p.periodo.de.slice(0, 7);
  const [c, metaEmpresa, vendas] = await Promise.all([
    temPlano(ctx, 'comissoes') ? comissoesDoMes(ctx.casaId, mes) : { linhas: [] },
    consulta(`SELECT tipo, valor::float AS valor FROM meta WHERE casa_id = $1 AND competencia = $2::date`, [ctx.casaId, `${mes}-01`]).then((r) => r.rows),
    Q.vendasResumo(ctx, { de: `${mes}-01`, ate: p.periodo.ate > ctx.hoje ? ctx.hoje : p.periodo.ate, comparar: false }),
  ]);
  const l = [];
  const fat = metaEmpresa.find((m) => m.tipo === 'faturamento');
  if (fat) {
    const feito = vendas.atual.faturamento;
    l.push(`*Meta de faturamento do mês: ${reais(fat.valor)}*`, `• Vendido até agora: ${reais(feito)} (${pct((feito / fat.valor) * 100)})`, `• Falta: ${reais(Math.max(0, fat.valor - feito))}`);
  }
  let vend = c.linhas.filter((x) => x.meta);
  if (!pode(ctx, 'equipe.ver')) vend = vend.filter((x) => x.id === ctx.acesso.funcionarioId);
  if (vend.length) {
    l.push(...(l.length ? [''] : []), '*Metas dos vendedores:*', ...vend.map((x) => `• ${x.nome}: ${reais(x.vendido)} de ${reais(x.meta)} (${pct(x.metaPct ?? 0)})${x.faltaMeta > 0 ? ` · falta ${reais(x.faltaMeta)}` : ' ✅ bateu'}`));
  }
  if (!l.length) return 'Não há meta cadastrada para este mês. A meta da empresa fica em Painel › Meta; a de cada vendedor, em Equipe › Comissões.';
  return l.join('\n');
};

// ------------------------------------------------------------ PDV e maquininha

R.maquininha = async (ctx) => {
  const m = await Q.maquininha(ctx);
  if (!m.a_receber_total && !m.repasses_recentes?.length) return 'Nada a receber da maquininha (nenhuma venda no cartão pendente de depósito).';
  const l = [`*A maquininha ainda vai depositar: ${reais(m.a_receber_total)}*`];
  const prox = (m.proximos_dias ?? []).slice(0, 5);
  if (prox.length) l.push(...prox.map((d) => `• ${ddmm(d.dia)}: ${reais(d.liquido)}`));
  if (m.atrasado > 0) l.push('', `⚠️ Atrasado (deveria ter caído): ${reais(m.atrasado)} — confira o extrato da operadora.`);
  return l.join('\n');
};

R.pdv = async (ctx, p) => {
  const r = await Q.pdv(ctx, { de: p.periodo.de, ate: p.periodo.ate });
  const l = [`*Frente de caixa ${p.periodo.rotulo}*`, `• Vendas: ${plural(r.vendas.quantas, 'venda', 'vendas')}, ${reais(r.vendas.total)} · ticket ${reais(r.vendas.ticket)}`];
  if (r.vendas.descontos) l.push(`• Descontos: ${reais(r.vendas.descontos)}`);
  if (r.taxas) l.push(`• Taxas de cartão: ${reais(r.taxas)}`);
  if (r.cancelamentos?.n) l.push(`• Cancelamentos: ${r.cancelamentos.n} (${reais(r.cancelamentos.valor)})`);
  l.push(`• Caixas fechados: ${r.caixas.fechados}${r.caixas.comDiferenca.length ? ` · *${r.caixas.comDiferenca.length} com diferença* (saldo ${reais(r.caixas.saldoDiferencas)})` : ' · sem diferença'}`);
  for (const c of r.caixas.comDiferenca.slice(0, 5)) l.push(`  – caixa ${c.numero}${c.operador ? ` (${c.operador})` : ''}: ${c.diferenca < 0 ? 'faltou' : 'sobrou'} ${reais(Math.abs(c.diferenca))}`);
  const an = r.turnos_fora_do_padrao_ultimos_2_dias ?? [];
  if (an.length) l.push('', '⚠️ *Turnos fora do padrão (últimos 2 dias):*', ...an.slice(0, 4).map((a) => `• ${a.titulo ?? a.texto ?? a.descricao ?? JSON.stringify(a)}`));
  return l.join('\n');
};

// ------------------------------------------------------------ orçamentos, funil, tarefas, notas, contratos, compras

R.orcamentos = async (ctx) => {
  const vendedorId = ctx.acesso.soPropriosOrcamentos ? ctx.acesso.funcionarioId ?? '00000000-0000-0000-0000-000000000000' : null;
  const r = await listaPropostas(ctx.casaId, ctx.hoje, { vendedorId });
  if (!r.linhas.length) return 'Nenhum orçamento ainda. Crie em Orçamentos: o cliente aprova pelo link e vira venda.';
  const abertos = r.linhas.filter((x) => ['enviado', 'rascunho'].includes(x.situacao));
  const l = [`*Orçamentos em aberto: ${abertos.length}* (${reais(r.total.valorAberto)})`];
  for (const x of abertos.slice(0, 8)) l.push(`• Nº ${x.numero} — ${x.cliente} · ${reais(x.total)} · ${x.situacao === 'rascunho' ? 'rascunho (não enviado)' : `vale até ${ddmm(x.validade)}`}`);
  l.push('', `• Aprovados: ${r.total.aprovados} (${reais(r.total.valorAprovado)})${r.total.conversao !== null ? ` · conversão ${r.total.conversao}%` : ''}`);
  if (r.total.expirados) l.push(`• Expirados sem resposta: ${r.total.expirados} — vale ligar para esses clientes.`);
  return l.join('\n');
};

R.funil = async (ctx) => {
  const de = `${ctx.hoje.slice(0, 7)}-01`;
  const f = resumoDoFunil(await linhasDoFunil(ctx.casaId, de), { de, ate: ctx.hoje, hoje: ctx.hoje });
  if (!f.abertas && !f.ganhas && !f.perdidas) return 'O funil está vazio. Anote uma oportunidade: _oportunidade: Maria quer orçamento de 3 mil_.';
  const l = [`*Funil de vendas: ${plural(f.abertas, 'oportunidade aberta', 'oportunidades abertas')}* (${reais(f.valorAberto)})`,
    `• Previsto pelo estágio de cada uma: ${reais(f.previsto)}`,
    `• Este mês: ${f.ganhas} ganhas (${reais(f.valorGanho)}), ${f.perdidas} perdidas${f.conversao !== null ? ` · conversão ${f.conversao}%` : ''}`];
  if (f.atrasadas) l.push(`⚠️ ${plural(f.atrasadas, 'oportunidade com contato atrasado', 'oportunidades com contato atrasado')}`);
  if (f.semProximo) l.push(`• ${plural(f.semProximo, 'sem próximo passo marcado', 'sem próximo passo marcado')}`);
  return l.join('\n');
};

R.tarefas = async (ctx) => {
  const minhas = pode(ctx, 'equipe.ver') ? null : ctx.acesso.funcionarioId ?? '00000000-0000-0000-0000-000000000000';
  const ts = await tarefasDaCasa(ctx.casaId, { situacao: 'aberta', responsavelId: minhas, limite: 12 });
  if (!ts.length) return '✅ Nenhuma tarefa em aberto.';
  const ic = { vermelho: '🔴', ambar: '🟡', azul: '🔵' };
  return [`*Tarefas em aberto: ${ts.length}${ts.length === 12 ? '+' : ''}*`, ...ts.map((t) => `${ic[t.nivel] ?? '•'} #${t.numero} ${t.titulo}${t.prazo ? ` (até ${ddmm(t.prazo)})` : ''}${t.responsavel ? ` · ${t.responsavel}` : ''}`), '', 'Para fechar: _feito 12_'].join('\n');
};

const MODELO = { nfe: 'NF-e', nfce: 'NFC-e', nfse: 'NFS-e', nfsen: 'NFS-e' };
R.notas = async (ctx, p) => {
  const r = (await consulta(
    `SELECT modelo, status, count(*)::int AS n, COALESCE(sum(valor_total), 0)::float AS valor
       FROM nota_fiscal WHERE casa_id = $1 AND ambiente = 'producao' AND (criado_em AT TIME ZONE 'America/Sao_Paulo')::date BETWEEN $2 AND $3
      GROUP BY 1, 2`, [ctx.casaId, p.periodo.de, p.periodo.ate])).rows;
  if (!r.length) return `Nenhuma nota fiscal ${p.periodo.rotulo}.`;
  const aut = r.filter((x) => x.status === 'autorizada');
  const l = [`*Notas autorizadas ${p.periodo.rotulo}: ${aut.reduce((s, x) => s + x.n, 0)}* (${reais(aut.reduce((s, x) => s + x.valor, 0))})`,
    ...aut.map((x) => `• ${MODELO[x.modelo] ?? x.modelo}: ${x.n} · ${reais(x.valor)}`)];
  const prob = r.filter((x) => ['rejeitada', 'processando', 'rascunho'].includes(x.status));
  if (prob.length) l.push('', ...prob.map((x) => `⚠️ ${x.n} ${MODELO[x.modelo] ?? x.modelo} ${x.status === 'rejeitada' ? 'rejeitada(s) — corrija e reenvie em Notas fiscais' : x.status === 'processando' ? 'ainda processando' : 'em rascunho'}`));
  const canc = r.filter((x) => x.status === 'cancelada').reduce((s, x) => s + x.n, 0);
  if (canc) l.push(`• Canceladas: ${canc}`);
  return l.join('\n');
};

R.contratos = async (ctx) => {
  const [mrr, lista] = await Promise.all([receitaRecorrente(ctx.casaId, ctx.hoje), contratosDaCasa(ctx.casaId)]);
  if (!lista.length) return 'Nenhum contrato cadastrado. Em Contratos você registra mensalidades com reajuste automático (IPCA/IGP-M).';
  const vigentes = lista.filter((c) => !c.fim || c.fim >= ctx.hoje);
  const reajustes = vigentes.filter((c) => c.proximo_reajuste && c.proximo_reajuste <= `${Number(ctx.hoje.slice(0, 4))}-12-31`).sort((a, b) => (a.proximo_reajuste < b.proximo_reajuste ? -1 : 1)).slice(0, 5);
  const terminando = vigentes.filter((c) => c.fim && c.fim <= new Date(Date.parse(`${ctx.hoje}T12:00:00Z`) + 60 * 86400000).toISOString().slice(0, 10));
  const l = [`*Receita recorrente: ${reais(mrr.mrr)} por mês*`, `• ${plural(mrr.contratos, 'contrato a receber vigente', 'contratos a receber vigentes')} (${plural(vigentes.length, 'vigente', 'vigentes')} no total)`];
  if (reajustes.length) l.push('', 'Próximos reajustes:', ...reajustes.map((c) => `• ${ddmm(c.proximo_reajuste)} — ${c.rotulo}${c.cliente ? ` (${c.cliente})` : ''} · ${c.indice ?? 'índice'}`));
  if (terminando.length) l.push('', `⚠️ Terminando em até 60 dias: ${terminando.map((c) => `${c.rotulo} (${ddmm(c.fim)})`).join(', ')} — hora de renovar.`);
  return l.join('\n');
};

R.compras = async (ctx) => {
  const ps = (await pedidosDaCasa(ctx.casaId, 50)).filter((x) => ['rascunho', 'enviado'].includes(x.situacao));
  if (!ps.length) return 'Nenhum pedido de compra em aberto. Para montar um com a sugestão de reposição: Compras › Reposição (ou pergunte _o que preciso repor?_).';
  const custo = pode(ctx, 'produtos.custo');
  return [`*Pedidos de compra em aberto: ${ps.length}*`, ...ps.slice(0, 10).map((x) => `• Nº ${x.numero} — ${x.fornecedor ?? 'sem fornecedor'} · ${plural((x.itens ?? []).length, 'item', 'itens')}${custo ? ` · ${reais(x.total)}` : ''} · ${x.situacao === 'enviado' ? `enviado ${ddmm(new Date(x.enviado_em).toISOString())}, aguardando` : 'rascunho, não enviado'}`)].join('\n');
};

export const RESPOSTAS_GESTAO = { ...R, ...RESPOSTAS_CATALOGO };
