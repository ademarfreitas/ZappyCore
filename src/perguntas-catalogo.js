/**
 * "Pergunte-me" — as intenções do catálogo que vão além de produto, estoque e
 * vendas do dia a dia: falta e cobertura de estoque, curva ABC, venda no
 * prejuízo, custo que subiu, grade, trocas, promoções, lojas e canais,
 * pontualidade e crédito dos clientes, quem paga à vista, frequência,
 * campanhas, contas atrasadas e fixas, aprovações, conciliação, DRE, ponto de
 * equilíbrio, orçado × realizado, projeção do ano, turnos e operadores do PDV,
 * serviços, imposto, limite do MEI, contador, alertas e ajuda do sistema.
 *
 * Mesmo jeito de perguntas-gestao.js: a frase já chega normalizada (sem
 * acento, abreviação aberta, erro de digitação corrigido) e cada intenção é
 * um conjunto de sinônimos — a ordem das palavras não importa. Roda ANTES das
 * regras de gestão e de dinheiro, então cada regra aqui exige palavras que
 * só aquela intenção usa.
 *
 * O catálogo com os jeitos de perguntar de cada intenção (e o teste de cada
 * um) está em testes/perguntas-catalogo.test.mjs.
 */

const algum = (s, ...res) => res.some((r) => r.test(s));

const CLIENTE = /\b(clientes?|fregues(es)?|freguesia|compradores?|consumidores?|clientela)\b/;
const PRODUTO = /\b(produtos?|itens|item|mercadorias?|artigos?|pecas?|skus?|modelos?|o que|que coisa)\b/;
const NUMERO = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, quinze: 15, vinte: 20, trinta: 30, sessenta: 60, noventa: 90 };
const n = (s) => NUMERO[s] ?? Number(s);

/** O código de período que o DRE e os relatórios entendem. */
const codigoDe = (sem) => (/\b(mes passado|mes anterior|ultimo mes)\b/.test(sem) ? 'mes-anterior' : /\btrimestre\b/.test(sem) ? 'trimestre' : /\b(ano|anual)\b/.test(sem) ? 'ano' : 'mes');

/** "falta" no sentido de NÃO TER AGORA (zerado), não de "está acabando". */
export const FALTA = /\b(em falta|faltando|falt(a|ou|aram) (no estoque|na loja|na prateleira|produto|mercadoria|item|algum)|acab(ou|aram)|zerad\w*|esgotad\w*|sem estoque|estoque (zerado|negativo)|furo (de|no) estoque|ruptura|nao tem mais|nao temos mais|ficou sem|ficamos sem)\b/;
/** "repor" no sentido de COMPRAR: o que está acabando ou abaixo do mínimo. */
const REPOR = /\b(rep(or|onho|omos|osicao|osicoes|onha)|reabastec\w*|reestoc\w*|abastec\w*|acaband\w*|perto de acabar|abaixo do (estoque )?minimo|estoque (baixo|minimo|critico|no fim)|lista de compras?|encomend\w*|ressupri\w*|(o que|que|quais?|quanto) (eu )?(preciso |devo |tenho que |vou |posso )?(comprar|pedir|encomendar)|(fazer|faco|mandar|monto|montar) (o |um |meu )?pedido)\b/;

/**
 * Pergunta do catálogo → { tipo, ... } ou null. `sem` normalizada, `orig` o
 * texto como veio, `per(padrao, futuro, texto)` o período, `nomeCliente` o
 * cliente que a frase cita (ou null).
 */
export function perguntaDoCatalogo(sem, orig, per, nomeCliente = null) {
  const dinheiro = /\b(pagar|receber|devo|deve|devendo|boletos?|vencid\w*|inadimpl\w*|saldo)\b/;

  // --- ajuda do sistema: "como cadastro um produto?", "onde vejo o estoque?"
  if (/^(como (eu )?(faco|faz|fazer|cadastr\w*|emit\w*|lanc\w*|registr\w*|configur\w*|lig\w*|coloc\w*|import\w*|tir\w*|mud\w*|troc\w*|cri\w*|us\w*|adicion\w*|inclu\w*|exclu\w*|apag\w*|imprim\w*|abr\w*|fech\w*|da (entrada|baixa)|dar (entrada|baixa)|transfir\w*|integr\w*|conect\w*)|onde (eu )?(vejo|fica|acho|encontro|cadastro|configuro|mudo|ligo)|da (pra|para) (eu )?(fazer|cadastrar|emitir|ligar|usar|importar|imprimir)|tem como (eu )?|como funciona|como se (faz|usa|cadastra))\b/.test(sem)
      && !/\b(como (esta|ta|anda|vai|foi|fica|fecho)|vender mais|ganhar mais|melhorar|aumentar|reduzir|economizar|cobrar (o|a|os|as|um|uma|quem)|pagar menos)\b/.test(sem)) {
    return { tipo: 'ajuda', assunto: orig };
  }

  // --- alertas: "tem algo que eu deva saber?", "o que precisa da minha atenção?"
  if (/\b((tem|ha|existe|teve) (algo|alguma coisa|algum problema|algum alerta|algo errado|algo estranho|alguma novidade|algo urgente)|algum problema( hoje)?$|pontos? de atencao|o que (merece|precisa de|pede|precisa da) (minha )?atencao|alertas?|o que (eu )?(preciso|devo|tenho que) (resolver|olhar)( hoje)?|algo (pra|para) (eu )?(resolver|me preocupar)|o que esta (errado|fora do normal|estranho)|o que (me )?preocupa)\b/.test(sem)
      && !/\b(caixa|pdv|gaveta|turno|operador\w*)\b/.test(sem)) {
    return { tipo: 'alertas' };
  }

  // --- estoque: em falta (zerado agora) × repor (comprar) × cobertura (dias)
  if (/\b(dias de estoque|cobertura (de|do) estoque|da (pra|para|ate) quantos dias|da ate quando|dura (ate quando|quantos dias|quanto tempo)|(vai|vao) acabar quando|quando (vai|vao) acabar|quando acaba|aguenta (ate quando|quantos dias)|estoque (da|dura) (pra|para|ate))\b/.test(sem)
      && !dinheiro.test(sem) && !/\bcaixa\b/.test(sem)) {
    const m = sem.match(/^(?:(?:o|a|os|as) )?(.+?) (?:da ate|dura|vai acabar|vao acabar|aguenta|da pra|da para)\b/) ?? sem.match(/\b(?:estoque|cobertura) d[aeo]s? (?!estoque\b)(.+?)(?: dura| da| vai|$)/);
    const nome = m && !/\b(estoque|eu|tenho|quantos|meu|minha|o que|quando|produto|produtos|mercadoria)\b/.test(m[1]) ? m[1].trim() : null;
    return { tipo: 'cobertura', produto: nome };
  }
  if (FALTA.test(sem) && !REPOR.test(sem) && !dinheiro.test(sem) && !CLIENTE.test(sem) && !/\b(meta|caixa|dinheiro|troco)\b/.test(sem)
      && (algum(sem, PRODUTO, /\b(estoque|loja|prateleira|deposito)\b/) || /^(o que|qual|quais|tem algo|tem algum)/.test(sem) || /\b(zerad|esgotad|em falta|ruptura|sem estoque)/.test(sem))) {
    return { tipo: 'em_falta' };
  }
  if (/\b(custo|preco de compra|fornecedor\w*) (subiu|aumentou|esta subindo|ficou mais caro|encareceu)|\b(ficou|ficaram|esta|estao) mais caro\w* (pra|para|de) (comprar|repor)|\baumento de custo|\b(o que|quais produtos?|qual produto) (subiu|subiram) (de )?(custo|preco de compra)|\bfornecedor\w* (subiu|aumentou) (o )?preco/.test(sem)) {
    return { tipo: 'custo_subiu' };
  }

  // --- produtos: curva ABC, prejuízo, grade
  if (/\bcurva abc\b|\babc (dos|de) produtos\b|\bclasse a\b|\bprodutos? (classe|curva) a\b|\b(fazem|faz|sao|e) (os )?80 ?(%|por cento)\b|\b80 ?(%|por cento) d[ao] (venda|faturamento)\b/.test(sem)) {
    return { tipo: 'curva_abc', periodo: per('90d') };
  }
  if (/\b(abaixo do custo|menos do que (o )?custo|margem negativa|(no|com|dando|da|de) prejuizo|perdendo dinheiro|vend\w* (no|com) prejuizo|preco (menor|abaixo) (que|do) (o )?custo)\b/.test(sem)
      && !/\b(empresa|negocio|loja|mes|semana|ano|dei prejuizo|tive prejuizo|deu prejuizo|estou no prejuizo|to no prejuizo)\b/.test(sem.replace(/\b(este|esse|neste|nesse|no|do) (mes|ano|semana)\b/g, ''))) {
    return { tipo: 'prejuizo', periodo: per('30d') };
  }
  if (/\b(tamanhos?|cor(es)?|numeracao|numeros? (de calcado|do calcado|que mais)|grade|variac(ao|oes)|variante\w*)\b/.test(sem)
      && /\b(vend\w*|sai\w*|gir\w*|falt\w*|zerad\w*|acab\w*|estoque|procurad\w*|compr\w*|lev\w*)\b/.test(sem) && !dinheiro.test(sem)) {
    return { tipo: 'grade', periodo: per('30d') };
  }

  // --- vendas: trocas, promoções, lojas, canais
  if (/\b(trocas?|troquei|trocaram|devoluc\w*|devolv\w*|estorn\w*|vale[ -]troca)\b/.test(sem) && !/\b(troco|trocar (a|o) (senha|plano|maquininha|forma)|cash ?back)\b/.test(sem) && !dinheiro.test(sem)) {
    return { tipo: 'devolucoes', periodo: per('30d') };
  }
  if (/\b(promoc\w*|ofertas?|liquidac\w*|leve \d+ pague|queima de estoque)\b/.test(sem) && !/\b(criar|crio|cadastr\w*|como (faco|faz|crio))\b/.test(sem)) {
    return { tipo: 'promocoes', periodo: per('30d') };
  }
  if (/\b(lojas|filia(l|is)|unidades|matriz|cada loja|outra loja|loja (que )?(mais|menos)|(qual|que) (loja|filial|unidade) (vend\w*|fatur\w*|mais|menos|esta|ta)|por loja|entre as lojas|comparar (as )?lojas)\b/.test(sem) && !/\b(transfer\w*|estoque|tem|tenho)\b/.test(sem)) {
    return { tipo: 'lojas' };
  }
  if (/\b(lojas|filia(l|is)|unidades|matriz|outra loja|cada loja|qual loja|por loja|transfer\w*)\b/.test(sem) && /\b(estoque|tem|tenho|transfer\w*|mand\w*|lev\w*)\b/.test(sem) && !dinheiro.test(sem)) {
    return { tipo: 'estoque_lojas' };
  }
  if (/\b(canal|canais|pelo whatsapp|pelo zap|pelo zap zap|no balcao|pelo balcao|balcao ou|online|pela internet|pelo site|delivery|presencial)\b/.test(sem) && /\b(vend\w*|fatur\w*|quanto|mais|qual|como)\b/.test(sem) && !dinheiro.test(sem)) {
    return { tipo: 'canais', periodo: per('30d') };
  }

  // --- clientes: à vista, pontualidade, crédito, frequência, campanhas
  if (/\b(posso|devo|da (pra|para)) (vender|dar|liberar|deixar) (fiado|a prazo|na caderneta|no crediario|pendurar)|\b(limites? de credito|credito (do|da|de|dos) |estour\w* (o )?limite|passou do limite|acima do limite|limite (do|da|de) )|\bquanto (de )?limite\b/.test(sem) && !/\b(mei|simples|teto)\b/.test(sem)) {
    const m = String(orig ?? '').match(/\b(?:pr[oa] |para (?:o |a )?|do |da |de |o |a )([A-ZÀ-Ú][\wÀ-ú]*(?:\s+(?:d[aeo]s?\s+)?[A-ZÀ-Ú][\wÀ-ú]*)*)/);
    return { tipo: 'credito', cliente: nomeCliente ?? (m ? m[1].trim() : null) };
  }
  if ((CLIENTE.test(sem) || /^quem\b/.test(sem)) && /\b(a vista|avista|no pix|em dinheiro|no dinheiro|no debito|na hora|nunca (compra|compram|pede|pedem) fiado|sem fiado|nao (compra|compram) fiado|pagam certinho na hora)\b/.test(sem)
      && /\b(pag\w*|compr\w*|quem|quais|qual)\b/.test(sem) && !/\bquanto\b/.test(sem)) {
    return { tipo: 'clientes_a_vista', periodo: per('365d') };
  }
  if (/^(os )?(bons?|melhores) pagador\w*$|\b(lista|quais sao|quem sao) (os )?(meus )?(bons?|melhores) pagador\w*/.test(sem)) return { tipo: 'bons_pagadores' };
  if ((CLIENTE.test(sem) || /^quem\b/.test(sem)) && /\b(pag\w* (em dia|certinho|direitinho|na data|no prazo|sem atraso|sempre)|nunca atras\w*|nao atras\w*|(bons?|melhores) pagador\w*|pontua(l|is)|confia(vel|veis)|bom de pagar|honest\w*)\b/.test(sem)) {
    return { tipo: 'bons_pagadores' };
  }
  if (/\b(mais inadimpl\w*|maiores? (devedor\w*|inadimpl\w*|caloteir\w*)|piores? (pagador\w*|clientes? (para|pra) pagar)|quem (mais )?(me )?deve mais|quem mais (me )?deve|que mais (me )?dev(e|em)|quem mais atras\w*|atrasam mais|mais atrasad\w*|ranking (de|da|dos) (inadimpl\w*|devedor\w*)|mais demora\w* (pra|para) pagar|pior(es)? (cliente|clientes) (em|no|de) pagamento)\b/.test(sem)) {
    return { tipo: 'ranking_inadimplentes' };
  }
  if (!nomeCliente && (CLIENTE.test(sem) || /^quem\b/.test(sem)) && /\b(toda semana|todo dia|todos os dias|todo mes|toda hora|com (mais )?frequencia|frequen\w*|assidu\w*|fie(l|is)|sempre (volta|voltam|vem|vem aqui|compra|compram)|mais (volta|voltam|vem|aparece\w*)|de quanto em quanto tempo|ritmo)\b/.test(sem)) {
    return { tipo: 'frequencia' };
  }
  if (/\b(campanhas?|mensage(m|ns) (em massa|que mandei|para os clientes|pros clientes)|disparo\w*)\b/.test(sem) && !/\b(criar|crio|mandar|enviar|como (faco|faz))\b/.test(sem)) {
    return { tipo: 'campanhas' };
  }

  // --- contas e caixa
  if (/\b(contas?|boletos?|pagamentos?|despesas?|fornecedor\w*) (a pagar )?(atrasad\w*|vencid\w*|em atraso|esquecid\w*)|\b(esqueci|deixei) de pagar\b|\bnao paguei\b|\bconta (que )?(venceu|passou do vencimento)\b|\b(tenho|tem|ha|existe) (alguma |algum )?(conta|boleto|pagamento) (atrasad\w*|vencid\w*|em atraso|pra pagar atrasad\w*)/.test(sem)
      && !/\b(clientes?|me deve|me devem|receber)\b/.test(sem)) {
    return { tipo: 'contas_atrasadas' };
  }
  if (/\b(contas? fixas?|gastos? fixos?|despesas? fixas?|custos? fixos?|custo fixo|contas? (mensa(l|is)|recorrentes?|de todo mes)|quanto gasto fixo|quando vence o aluguel|aluguel vence)\b/.test(sem)
      && !/\b(ponto de equilibrio|empatar)\b/.test(sem)) {
    return { tipo: 'contas_fixas' };
  }
  if (/\b(aprovac\w*|aprovar|autoriza(r|cao|coes)|esperando (minha )?(aprovacao|autorizacao|liberacao|decisao)|pra eu (aprovar|liberar|autorizar))\b/.test(sem) && !/\borcamentos?\b/.test(sem)) {
    return { tipo: 'aprovacoes' };
  }
  if (/\b(concilia\w*|extrato (bate|confere|fecha|esta certo|ta certo)|bater (o )?extrato|lancamentos? do banco (sem|que faltam))\b/.test(sem)) {
    return { tipo: 'conciliacao' };
  }

  // --- resultado gerencial
  if (/\b(dre|demonstrativo (de|do) resultado|margem (de contribuicao|liquida)|ebitda|lajida)\b/.test(sem)) {
    return { tipo: 'dre', codigo: codigoDe(sem) };
  }
  if (/\b(ponto de equilibrio|break ?even|(pra|para) (empatar|zerar|nao ter prejuizo|cobrir (os )?(custos|gastos|despesas)|pagar (as|todas as) (contas|despesas))|quanto (eu )?(preciso|tenho que|devo) (vender|faturar)( por mes| no mes)?( (pra|para) (empatar|zerar|nao ter prejuizo|cobrir|pagar))?$)\b/.test(sem)) {
    return { tipo: 'ponto_equilibrio' };
  }
  if (/\b(orcado|orcamento (do mes|do ano|anual|mensal|da empresa)|planejad\w*|previsto x realizado|estourou o orcamento|orcamento estour\w*|acima do (orcamento|planejado|previsto)|gastei mais (do )?que (o )?(planejado|previsto|orcado))\b/.test(sem)) {
    return { tipo: 'orcado' };
  }
  if (/\b(como (vai|vou|deve|devo) (fechar|terminar|acabar) o ano|fechar o ano|fim do ano|ate dezembro|previsao (de|do) (faturamento|ano|resultado)|projecao (do|de|para o) ano|quanto (vou|vamos) (faturar|vender) (no|este|esse|ate o fim do) ano|faturamento (previsto|projetado|esperado))\b/.test(sem)) {
    return { tipo: 'projecao_ano' };
  }

  // --- PDV: fechamento, anomalias, operadores
  if (/\b(quebra de caixa|furo (no|de) caixa|(sobr\w*|falt\w*|diferenca) (de )?(dinheiro )?(de|no|na|do|da) (caixa|gaveta)|caixa (fechou|bateu|bate|fechou certo|deu diferenca)|(fechamento|fechamentos) (do|de|dos) (caixa|caixas|turno|turnos)|(o )?caixa (fechou|esta) certo)\b/.test(sem)) {
    return { tipo: 'turnos', periodo: per('7d') };
  }
  if (/\b(algo (estranho|errado|suspeito)|fora do (padrao|normal)|suspeit\w*|desvio|roubo|furto|cancelou (demais|muito)|cancelando (demais|muito)|desconto (demais|exagerado))\b/.test(sem) && /\b(caixa|pdv|turno|operador\w*|funcionari\w*|alguem|gaveta|loja)\b/.test(sem)) {
    return { tipo: 'anomalias' };
  }
  if ((/\b(operador(a|es|as)?( de caixa)?|caixas? (que|quem))\b/.test(sem) || (/\bquem (mais )?(cancela|cancelou|da desconto|deu desconto|deu mais desconto)\b/.test(sem) && /\b(caixa|pdv|gaveta)\b/.test(sem))) && !/\bvendedor\w*\b/.test(sem)) {
    return { tipo: 'operadores', periodo: per('30d') };
  }

  // --- serviços e ordens de serviço
  if (/\b(ordens? de servico|os em aberto|consertos?|reparos?|manutenc\w* (em aberto|pendentes?|atrasad\w*)|pronto (pra|para) (entregar|retirar)|servicos? (em aberto|pendentes?|atrasad\w*|pra entregar))\b/.test(sem)) {
    return { tipo: 'ordens_servico' };
  }
  if (/\bservicos?\b/.test(sem) && /\b(vend\w*|fa(co|ço|z|zemos)|mais|menos|fatur\w*|quanto|qual|quais|presto|prestei|rend\w*)\b/.test(sem) && !/\b(nota|nfs|ordem)\b/.test(sem)) {
    return { tipo: 'servicos', periodo: per('30d') };
  }

  // --- fiscal
  if (/\b(limite do (mei|simples)|teto do mei|estour\w* (o )?(limite|teto)|passar do limite|perto do limite|desenquadr\w*|quanto (ja )?(faturei|vendi) no ano|faturamento (do|no) ano|faturamento anual|81 ?mil)\b/.test(sem)) {
    return { tipo: 'limite_mei' };
  }
  if (/\b(impostos?|tributos?|\bdas\b|simples nacional|guia do (mei|simples)|aliquota|icms|iss|pis|cofins|carne[ -]?leao)\b/.test(sem) && !/\b(nota|como (emito|faco))\b/.test(sem)) {
    return { tipo: 'impostos' };
  }
  if (/\bcontador(a)?\b/.test(sem) || /\b(fechamento contabil|pacote (do|pro|para o) contador|o que (falta|preciso mandar) (pro|para o) contador)\b/.test(sem)) {
    return { tipo: 'contador' };
  }
  return null;
}

/** Os tipos que este módulo responde (o parser dá preferência a eles sobre o nome de um relatório). */
export const TIPOS_DO_CATALOGO = ['ajuda', 'alertas', 'cobertura', 'em_falta', 'custo_subiu', 'curva_abc', 'prejuizo', 'grade', 'devolucoes',
  'promocoes', 'lojas', 'estoque_lojas', 'canais', 'credito', 'clientes_a_vista', 'bons_pagadores', 'ranking_inadimplentes', 'frequencia',
  'campanhas', 'contas_atrasadas', 'contas_fixas', 'aprovacoes', 'conciliacao', 'dre', 'ponto_equilibrio', 'orcado', 'projecao_ano',
  'turnos', 'anomalias', 'operadores', 'ordens_servico', 'servicos', 'limite_mei', 'impostos', 'contador'];

export { n as numeroPorExtenso };

/** O recurso do plano que cada tipo do catálogo exige (o "trancado" e o EXIGE das respostas). */
export const RECURSO_DO_CATALOGO = {
  em_falta: 'estoque', cobertura: 'estoque', grade: 'estoque',
  curva_abc: 'comparativo', prejuizo: 'comparativo', custo_subiu: 'comparativo', dre: 'comparativo', ponto_equilibrio: 'meta',
  projecao_ano: 'projecao', orcado: 'projecao',
  bons_pagadores: 'inadimplencia', ranking_inadimplentes: 'inadimplencia',
  clientes_a_vista: 'relatorio_clientes', frequencia: 'crm', campanhas: 'crm',
  devolucoes: 'pdv', promocoes: 'pdv', turnos: 'pdv', anomalias: 'pdv', operadores: 'pdv',
  lojas: 'multiempresa', estoque_lojas: 'multiempresa',
  conciliacao: 'conciliacao', aprovacoes: 'aprovacoes',
  ordens_servico: 'orcamentos', servicos: 'servicos',
  impostos: 'contador', contador: 'contador', limite_mei: 'contador',
};
