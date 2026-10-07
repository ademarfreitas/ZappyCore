/**
 * "Pergunte-me" — as respostas do catálogo (perguntas-catalogo.js entende a
 * pergunta). Mesmas regras das outras respostas: primeiro os NÚMEROS, tirados
 * das consultas que o analista também usa (analista/consultas-catalogo.js);
 * depois, quando houver, uma leitura curta com 📌. Sem dado, diz o que falta
 * cadastrar ou lançar — nunca estima sem dizer que é estimativa.
 */
import * as D from './analista/consultas-catalogo.js';
import { CONSULTAS as Q } from './analista/ferramentas.js';
import { achaAjuda, ARTIGOS } from './ajuda.js';
import { listaPropostas } from './propostas.js';
import { RECURSO_DO_CATALOGO } from './perguntas-catalogo.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const qtd = (v) => Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 2 });
const pct = (v) => (v === null || v === undefined ? '—' : `${String(Math.round(Number(v) * 10) / 10).replace('.', ',')}%`);
const ddmm = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : '');
const plural = (k, um, varios) => `${qtd(k)} ${Number(k) === 1 ? um : varios}`;
const rotuloDe = (p) => p?.periodo?.rotulo ?? '';
const per = (p) => (p?.periodo ? { de: p.periodo.de, ate: p.periodo.ate } : {});
const NOTA = { A: '🟢 A', B: '🟡 B', C: '🟠 C', D: '🔴 D', novo: '⚪ novo' };

/** Permissão do perfil e recurso do plano de cada tipo (o recurso vem do catálogo). */
const PERM = {
  em_falta: ['estoque.ver'], cobertura: ['estoque.ver'], grade: ['relatorios'], custo_subiu: ['relatorios', 'produtos.custo'],
  curva_abc: ['relatorios'], prejuizo: ['relatorios', 'produtos.custo'], devolucoes: ['relatorios'], promocoes: ['relatorios'],
  lojas: ['relatorios'], estoque_lojas: ['estoque.ver'], canais: ['relatorios'],
  credito: ['clientes.ver'], clientes_a_vista: ['clientes.ver', 'relatorios'], bons_pagadores: ['financeiro.ver'], ranking_inadimplentes: ['financeiro.ver'],
  frequencia: ['clientes.ver'], campanhas: ['clientes.ver'],
  contas_atrasadas: ['financeiro.ver'], contas_fixas: ['financeiro.ver'], aprovacoes: ['financeiro.ver'], conciliacao: ['financeiro.ver'],
  dre: ['relatorios', 'financeiro.ver'], ponto_equilibrio: ['relatorios', 'financeiro.ver'], orcado: ['relatorios', 'financeiro.ver'], projecao_ano: ['relatorios', 'financeiro.ver'],
  turnos: ['relatorios'], anomalias: ['relatorios'], operadores: ['relatorios'],
  ordens_servico: [['orcamentos.ver', 'orcamentos.proprios']], servicos: ['relatorios'],
  limite_mei: ['financeiro.ver'], impostos: ['financeiro.ver'], contador: ['financeiro.ver'],
  alertas: ['relatorios'], ajuda: [],
};
export const EXIGE_CATALOGO = Object.fromEntries(Object.entries(PERM).map(([t, perm]) => [t, { perm, ...(RECURSO_DO_CATALOGO[t] ? { recurso: RECURSO_DO_CATALOGO[t] } : {}) }]));

const R = {};

// ------------------------------------------------------------ estoque

R.em_falta = async (ctx) => {
  const r = await D.emFalta(ctx);
  if (!r.total_em_falta) {
    return `Nenhum produto zerado agora. 👏${r.abaixo_do_minimo ? `\n${plural(r.abaixo_do_minimo, 'produto está', 'produtos estão')} abaixo do mínimo — para ver: _o que preciso repor?_` : ''}`;
  }
  const l = [`*Em falta agora: ${plural(r.total_em_falta, 'produto', 'produtos')}*`];
  for (const x of r.em_falta.slice(0, 12)) {
    const partes = [x.situacao === 'negativo' ? `estoque ${qtd(x.estoque)} (negativo)` : 'zerado'];
    if (x.desde) partes.push(`sem estoque desde ${ddmm(x.desde)}`);
    if (x.vendia_por_dia > 0) partes.push(`vendia ${qtd(x.vendia_por_dia)}/dia`);
    if (x.deixou_de_vender_estimado) partes.push(`~${reais(x.deixou_de_vender_estimado)} sem vender`);
    l.push(`• ${x.nome} — ${partes.join(' · ')}`);
  }
  if (r.total_em_falta > 12) l.push(`…e mais ${r.total_em_falta - 12}.`);
  if (r.deixou_de_vender_estimado > 0) l.push('', `📌 Pelo ritmo de antes, a falta já custou cerca de ${reais(r.deixou_de_vender_estimado)} em vendas (estimativa).`);
  if (r.abaixo_do_minimo) l.push(`Outros ${plural(r.abaixo_do_minimo, 'produto está', 'produtos estão')} abaixo do mínimo: _o que preciso repor?_`);
  return l.join('\n');
};

R.cobertura = async (ctx, p) => {
  const r = await D.cobertura(ctx, { busca: p.produto });
  if (!r.produtos.length) {
    return p.produto ? `Não achei venda de *${p.produto}* nos últimos 30 dias para calcular (ou o estoque está zerado). Veja a ficha: _estoque de ${p.produto}_`
      : 'Ainda não dá para calcular: nenhum produto com estoque vendeu nos últimos 30 dias.';
  }
  if (p.produto && r.produtos.length <= 3) {
    return r.produtos.map((x) => `*${x.nome}*: ${qtd(x.estoque)} em estoque, vendeu ${qtd(x.vendeu_30_dias)} em 30 dias → dá para *${plural(x.dias_de_estoque, 'dia', 'dias')}* (acaba por volta de ${ddmm(x.acaba_em)}).`).join('\n');
  }
  const l = ['*Para quantos dias dá o estoque* (no ritmo dos últimos 30 dias)', ...r.produtos.slice(0, 12).map((x) => `• ${x.nome}: ${plural(x.dias_de_estoque, 'dia', 'dias')} (${qtd(x.estoque)} un, acaba ~${ddmm(x.acaba_em)})`)];
  if (r.acabam_em_7_dias) l.push('', `📌 ${plural(r.acabam_em_7_dias, 'produto acaba', 'produtos acabam')} em até 7 dias. Para comprar a tempo: _o que preciso repor?_`);
  if (r.sem_venda_em_30_dias) l.push(`${plural(r.sem_venda_em_30_dias, 'produto com estoque não vendeu', 'produtos com estoque não venderam')} nada em 30 dias: _o que está parado?_`);
  return l.join('\n');
};

R.custo_subiu = async (ctx) => {
  const r = await D.custoSubiu(ctx);
  if (!r.produtos_comparados) return 'Ainda não dá para comparar: preciso de vendas com custo cadastrado nos últimos 120 dias.';
  if (!r.subiram.length) return `Nenhum custo subiu nos últimos 30 dias (comparei ${plural(r.produtos_comparados, 'produto', 'produtos')}). 👏`;
  const l = ['*Custo de compra que subiu* (últimos 30 dias × os 90 antes)', ...r.subiram.slice(0, 10).map((x) => `• ${x.nome}: ${reais(x.custo_antes)} → ${reais(x.custo_agora)} (+${pct(x.variacao_pct)})`)];
  l.push('', '📌 Se o preço de venda não mudou, a margem desses caiu. Confira: _qual a margem por produto?_');
  return l.join('\n');
};

// ------------------------------------------------------------ produtos e vendas

R.curva_abc = async (ctx, p) => {
  const r = await D.curvaAbc(ctx, per(p));
  if (!r.produtos) return `Nenhuma venda com produto ${rotuloDe(p)}.`;
  const [a, b, c] = r.classes;
  const l = [`*Curva ABC dos produtos ${rotuloDe(p)}* (${reais(r.faturamento)})`,
    `• A: ${plural(a.produtos, 'produto', 'produtos')} = ${reais(a.faturamento)} (80% da venda)`,
    `• B: ${plural(b.produtos, 'produto', 'produtos')} = ${reais(b.faturamento)}`,
    `• C: ${plural(c.produtos, 'produto', 'produtos')} = ${reais(c.faturamento)}`,
    '', '*Classe A:*', ...r.classe_a.slice(0, 10).map((x, i) => `${i + 1}. ${x.nome} — ${reais(x.faturamento)} (${pct(x.participacao_pct)})`)];
  if (a.produtos && r.produtos > 5) l.push('', `📌 ${pct((a.produtos / r.produtos) * 100)} dos produtos fazem 80% da venda: esses não podem faltar.`);
  return l.join('\n');
};

R.prejuizo = async (ctx, p) => {
  const r = await D.vendidosNoPrejuizo(ctx, per(p));
  if (!r.itens.length && !r.cadastrados_com_preco_abaixo_do_custo.length) return `Nenhum item vendido abaixo do custo ${rotuloDe(p)}. 👏\n_(Só entra o que tem custo cadastrado.)_`;
  const l = [];
  if (r.itens.length) {
    l.push(`*Vendidos abaixo do custo ${rotuloDe(p)}: ${reais(r.prejuizo_total)} de prejuízo*`,
      ...r.itens.slice(0, 10).map((x) => `• ${x.nome}: ${qtd(x.quantidade)} un a ${reais(x.preco_medio)} (custo ${reais(x.custo_medio)}) → −${reais(x.prejuizo)}`));
  } else l.push(`Nenhuma venda abaixo do custo ${rotuloDe(p)}.`);
  if (r.cadastrados_com_preco_abaixo_do_custo.length) {
    l.push('', '⚠️ *Preço de venda cadastrado menor que o custo:*', ...r.cadastrados_com_preco_abaixo_do_custo.map((x) => `• ${x.nome}: preço ${reais(x.preco)}, custo ${reais(x.custo)}`));
  }
  l.push('', '📌 Pode ser desconto alto, promoção ou custo desatualizado. Reveja o preço em Produtos.');
  return l.join('\n');
};

R.grade = async (ctx, p) => {
  const r = await D.vendasPorGrade(ctx, per(p));
  if (!r.grades_cadastradas) return 'Você ainda não tem produto com grade (tamanho e cor). Cadastre em Produtos › Grade e eu mostro o que mais sai de cada variação.';
  if (!r.por_eixo.length && !r.variacoes_zeradas.length) return `Nenhuma venda de produto com grade ${rotuloDe(p)}.`;
  const l = [`*Vendas por variação ${rotuloDe(p)}*`];
  for (const e of r.por_eixo) l.push('', `*${e.eixo}:* ${e.valores.slice(0, 8).map((v) => `${v.valor} (${qtd(v.quantidade)})`).join(' · ')}`);
  if (r.variacoes_zeradas.length) l.push('', `⚠️ *Zeradas:* ${r.variacoes_zeradas.slice(0, 10).map((x) => `${x.modelo} ${x.variacao}`).join(', ')}`);
  return l.join('\n');
};

R.devolucoes = async (ctx, p) => {
  const r = await D.devolucoes(ctx, per(p));
  if (!r.devolucoes) return `Nenhuma troca ou devolução ${rotuloDe(p)}. 👏`;
  const l = [`*Trocas e devoluções ${rotuloDe(p)}: ${plural(r.devolucoes, 'vez', 'vezes')}, ${reais(r.valor)}*${r.pct_das_vendas !== null ? ` (${pct(r.pct_das_vendas)} das vendas)` : ''}`,
    ...r.por_reembolso.map((x) => `• ${x.como}: ${x.n} · ${reais(x.valor)}`)];
  if (r.produtos_das_vendas_devolvidas.length) l.push('', `O que mais volta: ${r.produtos_das_vendas_devolvidas.map((x) => `${x.nome} (${x.vezes})`).join(', ')}`);
  if (r.motivos.length && !(r.motivos.length === 1 && r.motivos[0].motivo === 'sem motivo')) l.push(`Motivos: ${r.motivos.map((x) => `${x.motivo} (${x.n})`).join(', ')}`);
  return l.join('\n');
};

R.promocoes = async (ctx, p) => {
  const r = await D.promocoes(ctx, per(p));
  if (!r.ativas_hoje.length && !r.resultado.length) return 'Nenhuma promoção ativa nem venda com promoção no período. Crie em PDV › Promoções.';
  const l = [];
  if (r.resultado.length) {
    l.push(`*Promoções ${rotuloDe(p)}*`, ...r.resultado.map((x) => `• ${x.nome}: ${plural(x.vendas, 'venda', 'vendas')}, ${qtd(x.quantidade)} un, ${reais(x.vendido)} vendido · ${reais(x.desconto_dado)} de desconto`));
  } else l.push(`Nenhuma venda com promoção ${rotuloDe(p)}.`);
  if (r.ativas_hoje.length) l.push('', `Ativas hoje: ${r.ativas_hoje.map((x) => `${x.nome}${x.fim ? ` (até ${ddmm(x.fim)})` : ''}`).join(', ')}`);
  return l.join('\n');
};

R.lojas = async (ctx) => {
  const r = await D.vendasPorLoja(ctx);
  if (r.lojas.length < 2) return 'Sua conta tem uma loja só. Com mais de uma (Minha empresa › Empresas), eu comparo as vendas de cada uma.';
  return [`*Vendas por loja este mês: ${reais(r.total)}*`,
    ...r.lojas.map((x, i) => `${i + 1}. ${x.nome}${x.principal ? ' (matriz)' : ''} — ${reais(x.vendas_no_mes)} · ${pct(x.participacao_pct)} · ${plural(x.quantidade_de_vendas, 'venda', 'vendas')} · ticket ${reais(x.ticket_medio)}`)].join('\n');
};

R.estoque_lojas = async (ctx) => {
  const r = await Q.estoqueLojas(ctx);
  if (!r || r.aviso) return r?.aviso ?? 'Sua conta tem uma loja só.';
  const l = [`*Estoque entre as lojas* (${r.lojas.join(', ')})`, ...r.produtos.slice(0, 10).map((x) => `• ${x.nome}: ${x.por_loja.map((y) => `${y.loja} ${qtd(y.estoque)}`).join(' · ')}`)];
  if (r.sugestoes_de_transferencia.length) l.push('', '*Sugestão de transferência:*', ...r.sugestoes_de_transferencia.slice(0, 8).map((x) => `• ${qtd(x.quantidade)} ${x.produto}: ${x.de} → ${x.para}`));
  return l.join('\n');
};

R.canais = async (ctx, p) => {
  const r = await D.vendasPorCanal(ctx, per(p));
  if (!r.canais.length) return `Nenhuma venda ${rotuloDe(p)}.`;
  return [`*De onde vieram as vendas ${rotuloDe(p)}*`, ...r.canais.map((x) => `• ${x.canal}: ${reais(x.faturamento)} (${pct(x.participacao_pct)}) · ${plural(x.vendas, 'venda', 'vendas')} · ticket ${reais(x.ticket_medio)}`)].join('\n');
};

// ------------------------------------------------------------ clientes

R.credito = async (ctx, p) => {
  if (p.cliente) {
    const c = await D.creditoDe(ctx, { busca: p.cliente });
    if (c.parecidos) return `Achei mais de um cliente parecido: ${c.parecidos.join(', ')}. Qual deles?`;
    if (c.nao_achei) return `Não tenho cliente chamado *${p.cliente}*.`;
    const trava = c.maiorAtraso > 30 && c.regraAtraso !== 'livre';
    const passa = c.limite !== null && c.emAberto >= c.limite;
    const l = [`*${c.cliente}* — nota ${NOTA[c.nota] ?? c.nota}: ${c.texto}`,
      `• Deve hoje: ${reais(c.emAberto)}${c.vencidas ? ` (${plural(c.vencidas, 'conta vencida', 'contas vencidas')}, a mais velha há ${plural(c.maiorAtraso, 'dia', 'dias')})` : ''}`,
      `• Limite: ${c.limite === null ? 'sem limite definido' : `${reais(c.limite)} · disponível ${reais(c.disponivel)}`}`];
    l.push('', trava ? `📌 *Não venda a prazo agora*: tem conta vencida há ${c.maiorAtraso} dias. Receba antes.`
      : passa ? '📌 *Não venda a prazo*: já está no limite.'
        : c.nota === 'D' || c.nota === 'C' ? '📌 Pode, mas com cuidado: costuma atrasar. Prefira à vista ou um valor menor.'
          : `📌 Pode vender a prazo${c.limite !== null ? ` até ${reais(c.disponivel)}` : ''}.`);
    return l.join('\n');
  }
  const r = await D.pagadores(ctx);
  const comLimite = r.estouraram_o_limite;
  if (!comLimite.length) return 'Nenhum cliente passou do limite de crédito. Para ver um cliente: _posso vender fiado pro João?_';
  return ['*Passaram do limite de crédito:*', ...comLimite.slice(0, 10).map((x) => `• ${x.nome}: deve ${reais(x.em_aberto)}, limite ${reais(x.limite)}`)].join('\n');
};

R.clientes_a_vista = async (ctx, p) => {
  const r = await D.clientesAVista(ctx, per(p));
  if (!r.clientes) return `Nenhuma venda com cliente identificado ${rotuloDe(p)}.`;
  const l = [`*Quem paga à vista ${rotuloDe(p)}*`, `${pct(r.pct_do_faturamento_a_vista)} do que os clientes identificados compraram foi pago na hora.`];
  if (r.so_a_vista.length) l.push('', `*Sempre à vista (${r.total_so_a_vista}):*`, ...r.so_a_vista.slice(0, 10).map((x) => `• ${x.nome}: ${plural(x.compras, 'compra', 'compras')}, ${reais(x.total)}`));
  if (r.compram_a_prazo.length) l.push('', `*Compram a prazo ou fiado (${r.total_a_prazo}):*`, ...r.compram_a_prazo.slice(0, 6).map((x) => `• ${x.nome}: ${pct(x.pct_a_vista)} à vista em ${plural(x.compras, 'compra', 'compras')}`));
  return l.join('\n');
};

R.bons_pagadores = async (ctx) => {
  const r = await D.pagadores(ctx);
  if (!r.clientes_a_prazo) return 'Ainda não tenho histórico de vendas a prazo para saber quem paga em dia.';
  if (!r.bons_pagadores.length) return 'Nenhum cliente com 2 ou mais contas a prazo pagas sempre em dia nos últimos 12 meses. Para ver quem atrasa: _quais clientes mais atrasam?_';
  return [`*Pagam em dia* (contas a prazo dos últimos 12 meses)`,
    ...r.bons_pagadores.slice(0, 12).map((x) => `• ${x.nome}: ${x.pagas_em_dia} de ${plural(x.contas_pagas, 'conta', 'contas')} em dia · ${reais(x.pago_12_meses)} pagos${x.em_aberto ? ` · deve ${reais(x.em_aberto)} (a vencer)` : ''}`),
    '', `📌 São ${r.bons_pagadores.length} de ${r.clientes_a_prazo} clientes a prazo: bons candidatos a limite maior e a vender a prazo sem medo.`].join('\n');
};

R.ranking_inadimplentes = async (ctx) => {
  const r = await D.pagadores(ctx);
  if (!r.mais_inadimplentes.length) return r.clientes_a_prazo ? 'Nenhum cliente com conta vencida nem histórico de atraso. 👏' : 'Ainda não tenho vendas a prazo para comparar.';
  return ['*Clientes mais inadimplentes* (vencido agora, depois quem mais atrasa)',
    ...r.mais_inadimplentes.slice(0, 10).map((x, i) => `${i + 1}. ${x.nome} — ${x.vencido > 0 ? `deve ${reais(x.vencido)} vencido há ${plural(x.maior_atraso_dias, 'dia', 'dias')}` : 'nada vencido agora'} · atrasou ${x.contas_pagas - x.pagas_em_dia} de ${x.contas_pagas} pagas (média ${plural(x.atraso_medio_dias, 'dia', 'dias')}) · nota ${NOTA[x.nota] ?? x.nota}`),
    '', '📌 Para cobrar: _contas a receber_. Para travar a venda a prazo de alguém: defina o limite na ficha do cliente.'].join('\n');
};

R.frequencia = async (ctx) => {
  const r = await D.frequencia(ctx);
  if (!r.mais_frequentes.length) return 'Ainda não dá: preciso de clientes com pelo menos 3 compras identificadas.';
  return [`*Clientes que mais voltam* (o cliente típico volta a cada ${plural(r.ritmo_tipico_da_loja_dias ?? 0, 'dia', 'dias')})`,
    ...r.mais_frequentes.slice(0, 12).map((x) => `• ${x.nome}: a cada ${plural(x.compra_a_cada_dias, 'dia', 'dias')} · ${plural(x.compras, 'compra', 'compras')} · última ${ddmm(x.ultima_compra)}`),
    '', `${plural(r.toda_semana, 'cliente compra', 'clientes compram')} toda semana e ${r.todo_mes} pelo menos uma vez por mês.`].join('\n');
};

R.campanhas = async (ctx) => {
  const r = await D.campanhas(ctx);
  if (!r.campanhas.length) return 'Você ainda não fez campanha. Crie em Clientes › Campanhas: escolha o grupo (sumindo, aniversariantes…) e mande pelo seu WhatsApp.';
  return ['*Campanhas e retorno* (compras até 30 dias depois da mensagem)', ...r.campanhas.slice(0, 8).map((x) => `• ${x.nome} (${ddmm(x.criada)}): ${x.enviados} enviadas → ${x.compraram} compraram (${pct(x.retorno_pct)}) · ${reais(x.vendido)}`)].join('\n');
};

// ------------------------------------------------------------ contas

R.contas_atrasadas = async (ctx) => {
  const r = await D.contasAtrasadas(ctx);
  if (!r.contas.length) return 'Nenhuma conta a pagar atrasada. 👏';
  return [`*Contas a pagar atrasadas: ${reais(r.total)}* (${plural(r.contas.length, 'conta', 'contas')})`,
    ...r.contas.slice(0, 10).map((x) => `• ${ddmm(x.vencimento)} — ${reais(x.valor)}${x.fornecedor ? ` · ${x.fornecedor}` : ''}${x.descricao ? ` · ${x.descricao}` : ''} (${plural(x.dias_de_atraso, 'dia', 'dias')})`),
    ...(r.contas.length > 10 ? [`…e mais ${r.contas.length - 10}.`] : []),
    '', '📌 Conta atrasada costuma ter multa e juros. Se já pagou, avise: _paguei a conta de luz_.'].join('\n');
};

R.contas_fixas = async (ctx) => {
  const r = await D.contasFixas(ctx);
  if (!r.a_pagar.length && !r.a_receber.length) return 'Você não tem conta fixa cadastrada. Ex.: _aluguel de 1200 todo dia 10_';
  const l = [];
  if (r.a_pagar.length) l.push(`*Contas fixas a pagar: ${reais(r.total_a_pagar_por_mes)} por mês*`, ...r.a_pagar.map((x) => `• dia ${x.dia} — ${x.descricao}: ${reais(x.valor)}${x.proxima ? ` (próxima ${ddmm(x.proxima)})` : ''}`));
  if (r.a_receber.length) l.push('', `*Fixas a receber: ${reais(r.total_a_receber_por_mes)} por mês*`, ...r.a_receber.map((x) => `• dia ${x.dia} — ${x.descricao}: ${reais(x.valor)}`));
  return l.join('\n');
};

R.aprovacoes = async (ctx) => {
  const r = await D.aprovacoes(ctx);
  if (!r.pendentes.length) return 'Nada esperando aprovação. 👏';
  return [`*Esperando aprovação: ${r.pendentes.length}*`, ...r.pendentes.slice(0, 10).map((x) => `• #${x.numero} — ${x.descricao}${x.valor ? ` · ${reais(x.valor)}` : ''}${x.pedida_por ? ` (pedida por ${x.pedida_por})` : ''}`),
    '', `Para decidir: _aprovar ${r.pendentes[0].numero}_ ou _recusar ${r.pendentes[0].numero}_.`].join('\n');
};

R.conciliacao = async (ctx) => {
  const r = await D.conciliacao(ctx);
  if (!r.linhas_pendentes) return Object.keys(r.por_situacao ?? {}).length ? 'Extrato todo conciliado. 👏' : 'Você ainda não importou extrato do banco. Em Financeiro › Conciliação, envie o arquivo OFX.';
  return [`*Falta conciliar: ${plural(r.linhas_pendentes, 'linha', 'linhas')} do extrato*`,
    `• Entradas: ${reais(r.valor_pendente_entradas)} · Saídas: ${reais(r.valor_pendente_saidas)}`,
    `• ${plural(r.com_sugestao, 'já tem', 'já têm')} lançamento sugerido: é só confirmar.`,
    '', 'Em Financeiro › Conciliação.'].join('\n');
};

// ------------------------------------------------------------ resultado

const rotuloCodigo = { mes: 'deste mês', 'mes-anterior': 'do mês passado', ano: 'do ano', trimestre: 'do trimestre' };

R.dre = async (ctx, p) => {
  const r = await D.dre(ctx, { periodo: p.codigo });
  const d = r.atual;
  if (!d.receita_bruta && !d.despesas_fixas) return 'Ainda não tenho vendas nem despesas lançadas no período para montar o DRE.';
  return [`*DRE ${rotuloCodigo[p.codigo] ?? ''}*`,
    `Receita bruta: ${reais(d.receita_bruta)}`, `(−) Deduções: ${reais(d.deducoes)}`, `= Receita líquida: ${reais(d.receita_liquida)}`,
    `(−) Custos variáveis: ${reais(d.custos_variaveis)}`, `= Margem de contribuição: *${reais(d.margem_contribuicao)}* (${pct(d.margem_contribuicao_pct)})`,
    `(−) Despesas fixas: ${reais(d.despesas_fixas)}`, `= EBITDA: ${reais(d.ebitda)}`, `(±) Financeiro: ${reais(d.financeiro)}`,
    `= *Resultado: ${reais(d.resultado)}* (${pct(d.resultado_pct)})`,
    ...(d.ponto_de_equilibrio ? ['', `📌 Para empatar, precisa vender ${reais(d.ponto_de_equilibrio)} no período.`] : [])].join('\n');
};

R.ponto_equilibrio = async (ctx) => {
  const [m, p] = await Promise.all([D.dre(ctx, { periodo: 'mes' }), D.dre(ctx, { periodo: 'mes-anterior' })]);
  const base = p.atual.ponto_de_equilibrio ? p.atual : m.atual;
  if (!base.ponto_de_equilibrio) return 'Ainda não dá para calcular: preciso de vendas com custo e das despesas fixas de um mês inteiro.';
  const quem = base === p.atual ? 'do mês passado' : 'deste mês';
  const l = [`*Ponto de equilíbrio: ${reais(base.ponto_de_equilibrio)} por mês*`,
    `(despesas fixas ${reais(base.despesas_fixas)} ÷ margem de contribuição ${pct(base.margem_contribuicao_pct)}, com os números ${quem})`,
    '', `Este mês você vendeu ${reais(m.atual.receita_bruta)} até agora.`];
  const falta = base.ponto_de_equilibrio - m.atual.receita_liquida;
  l.push(falta > 0 ? `📌 Faltam ${reais(falta)} para empatar este mês.` : '📌 Este mês já passou do ponto de equilíbrio: daqui para frente a margem vira lucro.');
  return l.join('\n');
};

R.orcado = async (ctx) => {
  const r = await D.orcado(ctx);
  if (!r.tem_orcamento) return 'Você ainda não tem orçamento do ano. Em Gestão › Orçamento ele nasce em segundos, a partir dos últimos 12 meses.';
  const g = Object.fromEntries(r.grupos.map((x) => [x.grupo, x]));
  const l = ['*Orçado × realizado deste mês*',
    `• Receita: ${reais(g.receita?.realizado)} de ${reais(g.receita?.orcado)} orçados`,
    `• Despesas fixas: ${reais(g.despesa_fixa?.realizado)} de ${reais(g.despesa_fixa?.orcado)}`,
    `• Resultado: ${reais(r.resultado.realizado)} (orçado ${reais(r.resultado.orcado)})`];
  if (r.estouradas.length) l.push('', '⚠️ *Estouraram:*', ...r.estouradas.slice(0, 8).map((x) => `• ${x.categoria}: ${reais(x.realizado)} de ${reais(x.orcado)} (${x.desvio_pct !== null ? `+${pct(x.desvio_pct)}` : `+${reais(x.desvio)}`})`));
  else l.push('', '✅ Nenhuma categoria estourou.');
  return l.join('\n');
};

R.projecao_ano = async (ctx) => {
  const r = await D.projecaoDoAno(ctx);
  if (!r.tem_historico) return `Ainda não dá para projetar: preciso de pelo menos 3 meses com movimento (tenho ${r.meses_com_dado}).`;
  return [`*Como ${r.ano} deve fechar*`,
    `• Vendido até o mês passado: ${reais(r.vendido_ate_o_mes_passado)}`,
    `• Projetado deste mês a dezembro: ${reais(r.projetado_do_mes_atual_a_dezembro)}`,
    `*Faturamento previsto no ano: ${reais(r.faturamento_previsto_no_ano)}*`,
    `Resultado projetado até dezembro: ${reais(r.resultado_projetado_ate_dezembro)}`,
    '', '_Projeção pela média dos últimos meses e a sazonalidade do ano passado. Não é promessa._'].join('\n');
};

// ------------------------------------------------------------ PDV

R.turnos = async (ctx, p) => {
  const r = await D.turnos(ctx, per(p));
  if (!r.caixas_fechados) return `Nenhum caixa fechado ${rotuloDe(p)}.`;
  const l = [`*Fechamentos de caixa ${rotuloDe(p)}: ${r.caixas_fechados}*`];
  if (!r.com_diferenca.length) l.push('✅ Todos bateram: nenhuma sobra ou falta na gaveta.');
  else l.push(`${plural(r.com_diferenca.length, 'fechou com diferença', 'fecharam com diferença')} (saldo ${reais(r.saldo_das_diferencas)}):`, ...r.com_diferenca.slice(0, 8).map((x) => `• Caixa ${x.caixa} (${x.operador}, ${ddmm(x.fechado)}): ${x.diferenca > 0 ? 'sobrou' : 'faltou'} ${reais(Math.abs(x.diferenca))}`));
  if (r.fora_do_padrao.length) l.push('', '⚠️ *Fora do padrão:*', ...r.fora_do_padrao.slice(0, 5).map((x) => `• ${x.titulo}`));
  return l.join('\n');
};

R.anomalias = async (ctx) => {
  const r = await D.turnos(ctx, {});
  if (!r.fora_do_padrao.length) return '✅ Nada fora do padrão no caixa nos últimos 2 dias (cancelamentos, descontos e gaveta dentro do normal da loja).';
  return ['⚠️ *Fora do padrão no caixa (últimos 2 dias):*', ...r.fora_do_padrao.map((x) => `• ${x.titulo}\n  ${x.detalhe}`)].join('\n');
};

R.operadores = async (ctx, p) => {
  const r = await D.operadores(ctx, per(p));
  if (!r.operadores.length) return `Nenhum caixa aberto ${rotuloDe(p)}.`;
  return [`*Operadores de caixa ${rotuloDe(p)}*`, ...r.operadores.map((x) => `• ${x.operador}: ${plural(x.turnos, 'turno', 'turnos')}, ${reais(x.vendido)} · desconto ${reais(x.descontos)} (${pct(x.pct_desconto)}) · ${plural(x.cancelamentos, 'cancelamento', 'cancelamentos')}${x.diferencas_de_caixa ? ` · diferença ${reais(x.diferencas_de_caixa)}` : ''}`)].join('\n');
};

// ------------------------------------------------------------ serviços e fiscal

R.ordens_servico = async (ctx) => {
  const vendedorId = ctx.acesso.soPropriosOrcamentos ? ctx.acesso.funcionarioId ?? '00000000-0000-0000-0000-000000000000' : null;
  const r = await listaPropostas(ctx.casaId, ctx.hoje, { vendedorId });
  const abertos = r.linhas.filter((x) => ['enviado', 'rascunho'].includes(x.situacao));
  const aprovados = r.linhas.filter((x) => x.situacao === 'aprovado').slice(0, 8);
  const l = ['O Zappy Core ainda não tem ordem de serviço com etapas (entrada, em conserto, pronto). O que existe são os orçamentos:'];
  l.push(`• Em aberto: ${plural(abertos.length, 'orçamento', 'orçamentos')} (${reais(abertos.reduce((s, x) => s + Number(x.total ?? 0), 0))})`);
  if (aprovados.length) l.push('', '*Aprovados recentes (serviço a fazer ou entregue):*', ...aprovados.map((x) => `• #${x.numero} ${x.cliente ?? ''} — ${reais(x.total)}`));
  return l.join('\n');
};

R.servicos = async (ctx, p) => {
  const r = await D.servicos(ctx, per(p));
  if (!r.servicos.length) return 'Você não tem serviço cadastrado. Cadastre em Serviços e ele entra na venda, no orçamento e aqui.';
  const vendidos = r.servicos.filter((x) => x.vendidos > 0);
  if (!vendidos.length) return `Nenhum serviço vendido ${rotuloDe(p)}.`;
  return [`*Serviços ${rotuloDe(p)}: ${reais(r.total.receita)}*`, ...vendidos.slice(0, 10).map((x, i) => `${i + 1}. ${x.nome} — ${qtd(x.vendidos)}× · ${reais(x.receita)}${x.margem_pct !== null ? ` · margem ${pct(x.margem_pct)}` : ''}`)].join('\n');
};

R.limite_mei = async (ctx) => {
  const r = await D.fiscalDoAno(ctx);
  if (!r.mei) return `Faturamento em ${r.ano} até agora: *${reais(r.faturamento_no_ano)}*. Sua empresa não é MEI (regime: ${r.regime}), então o limite de R$ 81 mil não vale.`;
  const m = r.mei;
  const l = [`*Limite do MEI em ${r.ano}*`, `• Faturado: ${reais(r.faturamento_no_ano)} de ${reais(m.limite)} (${pct(m.usado_pct)})`];
  if (m.projecao_no_ritmo_atual !== null) l.push(`• No ritmo de agora, fecha o ano em ~${reais(m.projecao_no_ritmo_atual)}`);
  if (m.excesso > 0) l.push('', `⚠️ Já passou ${reais(m.excesso)} do limite. Fale com o contador: ${m.tolerancia}.`);
  else if (m.passa_do_limite_no_ritmo_atual) l.push('', `📌 Nesse ritmo, passa do limite antes de dezembro. Converse com o contador sobre virar ME (${m.tolerancia}).`);
  else l.push('', '✅ Dentro do limite.');
  return l.join('\n');
};

R.impostos = async (ctx) => {
  const r = await D.impostoDoMes(ctx);
  const l = [`*Imposto de ${r.mes.slice(5)}/${r.mes.slice(0, 4)}* (regime: ${r.regime})`, `Receita do mês: ${reais(r.receita_do_mes)}`];
  if (r.das_estimado !== null) l.push(`*DAS estimado: ${reais(r.das_estimado)}* (o contador confirma no PGDAS-D; vence dia 20 do mês seguinte)`);
  else if (r.mei) l.push(`O DAS do MEI é ${r.mei.das}. Não depende do quanto vendeu, desde que fique no limite: _limite do MEI_.`);
  else if (r.carne_leao) l.push(`Carnê-leão estimado: ${reais(r.carne_leao.imposto ?? 0)}.`);
  else l.push('Neste regime o imposto é calculado pelo contador. O fechamento do mês já está pronto para ele: _contador_.');
  return l.join('\n');
};

R.contador = async (ctx) => {
  const r = await D.impostoDoMes(ctx);
  const l = [`*Fechamento de ${r.mes.slice(5)}/${r.mes.slice(0, 4)} para o contador${r.contador ? ` (${r.contador})` : ''}*`,
    `Receita ${reais(r.receita_do_mes)} · Despesas ${reais(r.despesas)} · Resultado ${reais(r.resultado)}`];
  if (r.pendencias_para_o_contador.length) l.push('', '*Antes de mandar, resolva:*', ...r.pendencias_para_o_contador.slice(0, 6).map((x) => `• ${x.titulo}`));
  else l.push('', '✅ Nada pendente. O pacote do contador está em Contador › Fechamento.');
  return l.join('\n');
};

// ------------------------------------------------------------ alertas e ajuda

R.alertas = async (ctx) => {
  const r = await Q.alertas(ctx);
  const a = r.alertas ?? [];
  if (!a.length && !r.tarefas_abertas?.length) return '✅ Nada pedindo sua atenção agora.';
  const l = [];
  if (a.length) l.push(`⚠️ *O que precisa da sua atenção (${a.length}):*`, ...a.slice(0, 8).map((x) => `• ${x.titulo}${x.detalhe ? `\n  ${x.detalhe}` : ''}`));
  else l.push('✅ Nenhum alerta nos números.');
  if (r.tarefas_abertas?.length) l.push('', `📋 ${plural(r.tarefas_abertas.length, 'tarefa aberta', 'tarefas abertas')}: ${r.tarefas_abertas.slice(0, 3).map((t) => t.titulo).join('; ')}`);
  return l.join('\n');
};

R.ajuda = async (ctx, p) => {
  const achados = achaAjuda(String(p.assunto ?? ''), { limite: 2 });
  if (!achados.length) return `Não tenho um passo a passo sobre isso. Os assuntos da ajuda: ${ARTIGOS.map((a) => a.titulo).join('; ')}.`;
  return achados.map((a) => `💡 *${a.titulo}*\n${a.passos.map((x, i) => `${i + 1}. ${x}`).join('\n')}${a.link ? `\n_No sistema: ${a.link}_` : ''}`).join('\n\n');
};

export const RESPOSTAS_CATALOGO = R;
