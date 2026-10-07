/**
 * "Pergunte à sua empresa" — o vocabulário do dono e as perguntas de GESTÃO
 * (produto, estoque, equipe, clientes, PDV, CRM, orçamentos, fiscal…).
 *
 * Cada pessoa pergunta do seu jeito: "qual produto mais vendo?", "o que mais
 * sai?", "qual meu carro-chefe?", "top 5 itens do mês" são a MESMA pergunta.
 * Por isso aqui não há uma frase por pergunta: há CONCEITOS (grupos de
 * sinônimos, gírias e abreviações de quem escreve no WhatsApp) e cada tipo de
 * pergunta é uma combinação de conceitos — a ordem das palavras não importa.
 *
 * Antes dos conceitos, a frase passa por `normaliza`: tira acento, expande
 * abreviação ("qto", "oq", "vc", "hj") e corrige erro de digitação nas
 * palavras-chave ("estoqe", "produtso"). Tudo puro, testado em
 * testes/perguntas-gestao.test.mjs.
 *
 * Sem chave de IA, é isto que entende a pergunta; com a chave, o analista
 * (analista/) responde o que pede raciocínio e isto continua sendo o caminho
 * rápido e gratuito para as perguntas diretas.
 */

import { perguntaDoCatalogo, TIPOS_DO_CATALOGO } from './perguntas-catalogo.js';

const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');

// ------------------------------------------------------------ normalização

/** Abreviações e jeitos de escrever do WhatsApp → a palavra inteira. */
const ABREVIACOES = [
  [/\+/g, ' mais '],
  [/\b(oq|oque|oqe|oq?ue)\b/g, 'o que'],
  [/\b(qto|qnto|qnt|qt|qtd|qtde|qnd?o)\b/g, (m) => (/^qnd?o$/.test(m) ? 'quando' : 'quanto')],
  [/\b(qtos|qntos|qts|qtds)\b/g, 'quantos'],
  [/\b(qtas|qntas)\b/g, 'quantas'],
  [/\b(ql|qal)\b/g, 'qual'],
  [/\b(qm|qmm|quen)\b/g, 'quem'],
  [/\b(qls|qais)\b/g, 'quais'],
  [/\bq\b/g, 'que'],
  [/\b(vc|vcs)\b/g, 'voce'],
  [/\b(pq|pqe|porq|porque)\b/g, 'por que'],
  [/\b(tb|tbm|tmb)\b/g, 'tambem'],
  [/\b(mto|mtu)\b/g, 'muito'],
  [/\b(mtos|mts)\b/g, 'muitos'],
  [/\bmsm\b/g, 'mesmo'],
  [/\bhj\b/g, 'hoje'],
  [/\b(amnh|amanha)\b/g, 'amanha'],
  [/\b(td|tdo)\b/g, 'tudo'],
  [/\b(tds|tods)\b/g, 'todos'],
  [/\bp\/\s*/g, 'para '],
  [/\bc\/\s*/g, 'com '],
  [/\b(kd|cade)\b/g, 'onde esta'],
  [/\bprods?\b/g, (m) => (m.endsWith('s') ? 'produtos' : 'produto')],
  [/\bestoq\b/g, 'estoque'],
  [/\b(fat|fatur)\b/g, 'faturamento'],
  [/\b(grana|dindin|bufunfa|din din)\b/g, 'dinheiro'],
  [/\b(func|funcs)\b/g, 'funcionarios'],
  [/\b(cli|clis)\b/g, 'clientes'],
  [/\bfornec\b/g, 'fornecedor'],
  [/\b(mes atual|mes corrente)\b/g, 'este mes'],
  [/\bdia de hoje\b/g, 'hoje'],
  [/\b(fds|final de semana)\b/g, 'fim de semana'],
  [/\bs\/\s*/g, 'sem '],
  [/\bnum (sai|vende|gira)\b/g, 'nao $1'],
  [/\b(n|ñ)\b/g, 'nao'],
];

/**
 * Palavras-chave que valem a pena corrigir quando vêm com erro de digitação.
 * Só palavras longas e inconfundíveis: "vendo" e "venda" são palavras certas
 * diferentes, então nada com menos de 7 letras entra aqui.
 */
const CHAVES = [
  'produto', 'produtos', 'estoque', 'estoques', 'mercadoria', 'mercadorias', 'cliente', 'clientes',
  'fornecedor', 'fornecedores', 'vendedor', 'vendedores', 'vendedora', 'vendedoras', 'faturamento', 'faturei',
  'inadimplente', 'inadimplentes', 'aniversariante', 'aniversariantes', 'comissao', 'comissoes', 'orcamento',
  'orcamentos', 'encalhado', 'encalhados', 'maquininha', 'reposicao', 'vendido', 'vendidos', 'vendida', 'vendidas',
  'lucrativo', 'lucrativos', 'desconto', 'descontos', 'cancelamento', 'cancelamentos', 'funcionario', 'funcionarios',
  'categoria', 'categorias', 'quantidade', 'parados', 'acabando',
  'reabastecer', 'comprando', 'compraram', 'despesas', 'despesa', 'pagamento', 'pagamentos', 'cashback',
  'oportunidades', 'tarefas', 'contratos', 'horario', 'horarios', 'resultado', 'prejuizo',
];
// palavras certas que ficam perto de uma chave e não podem ser "corrigidas"
const CERTAS = ['comparado', 'comparar', 'comparando', 'comparacao', 'comprando', 'comprado', 'comprados', 'vendendo', 'vendemos',
  'venderam', 'vendesse', 'produzir', 'produziu', 'produtor', 'quantidades', 'clientela', 'semanas', 'margens', 'paradas', 'parada', 'parado', 'vendida', 'vendido',
  'cadastro', 'cadastrado', 'cadastrados', 'pagaram', 'categoria', 'estocado', 'estocados', 'clientes', 'quantia', 'quantias', 'fornecida',
  'vencido', 'vencidos', 'vencida', 'vencidas', 'vencendo', 'vencimento', 'vencimentos', 'recebido', 'recebidos', 'recebida', 'recebidas',
  'pendente', 'pendentes', 'devendo', 'devedor', 'devedores', 'faturar', 'faturado', 'faturada', 'vendedor', 'vendendo', 'vendiam',
  'cancelar', 'cancelado', 'cancelados', 'cancelada', 'canceladas', 'descontar', 'contrato', 'comprou', 'compraria', 'pagamos',
  'tarefa', 'lucrou', 'lucrei', 'resultados', 'categorizar', 'mercado', 'estoquista', 'produzido', 'produzidos', 'fornecedora',
  'conta', 'contas', 'contador', 'contrata', 'contratar', 'contratei', 'despesas', 'desconto', 'devolucao', 'devolucoes', 'diferenca',
  'contratou', 'contratamos', 'funcionando', 'funcionou', 'funciona', 'funcionar', 'funcionam', 'produzindo', 'cliquei', 'mercados'];
const CONHECIDAS = new Set([...CHAVES, ...CERTAS]);

/** Distância de edição com teto (para cedo quando passa de `max`). */
export function distancia(a, b, max = 2) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let antes = null;
  let ant = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let menor = i;
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(ant[j] + 1, cur[j - 1] + 1, ant[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      // troca de duas letras vizinhas ("prodtuo") custa 1, como um erro só
      if (antes && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) cur[j] = Math.min(cur[j], antes[j - 2] + 1);
      menor = Math.min(menor, cur[j]);
    }
    if (menor > max) return max + 1;
    antes = ant;
    ant = cur;
  }
  return ant[b.length];
}

/** A palavra-chave que o dono quis escrever, ou a própria palavra. */
function corrige(palavra) {
  if (palavra.length < 6 || CONHECIDAS.has(palavra) || /\d/.test(palavra)) return palavra;
  const max = palavra.length >= 10 ? 2 : 1;
  let melhor = null, dMelhor = max + 1, tam = Infinity;
  for (const c of CHAVES) {
    if (c[0] !== palavra[0] || c.length < 7) continue;
    const d = distancia(palavra, c, max);
    // empate: o de mesmo tamanho ("produtso" → produtos, não produto)
    const t = Math.abs(c.length - palavra.length);
    if (d < dMelhor || (d === dMelhor && t < tam)) { melhor = c; dMelhor = d; tam = t; }
  }
  return dMelhor <= max ? melhor : palavra;
}

/**
 * A frase do jeito que as regras leem: minúscula, sem acento, sem pontuação,
 * com as abreviações abertas e as palavras-chave corrigidas.
 */
export function normaliza(texto) {
  let s = semAcento(texto).toLowerCase()
    .replace(/[?!.,;:()"“”]+/g, ' ')
    .replace(/\s+/g, ' ').trim();
  for (const [re, por] of ABREVIACOES) s = s.replace(re, por);
  s = s.replace(/\s+/g, ' ').trim();
  return s.split(' ').map(corrige).join(' ');
}

// ------------------------------------------------------------ conceitos

/** Grupos de sinônimos. Cada um é testado na frase já normalizada. */
export const C = {
  produto: /\b(produtos?|itens|item|mercadorias?|artigos?|pecas?|skus?|modelos?|referencias?|sabor(es)?|marcas?|linha de produtos?|mix)\b/,
  oque: /\b(o que|que coisas?|quais coisas)\b/,
  categoria: /\b(categorias?|departamentos?|secao|secoes|setor(es)?|tipo de produto|tipos de produtos?)\b/,
  vende: /\b(vend\w*|sai|saem|saiu|sairam|saindo|sair|saida|gir\w*|procur\w*|pedem|pediram|compram|compraram|comprado|comprados|leva|levam|levaram|rodou|rodam|rodando|fatur\w*|movimenta\w*)\b|\bcarro[ -]?chefe|\bbest ?sellers?|\bcampe(ao|oes|a) de vendas?/,
  mais: /\b(mais|maior(es)?|top|melhor(es)?|campe(ao|oes|a)|lider(es)?|ranking|principa(l|is)|primeiros?|carro[ -]?chefe|best ?sellers?|destaques?)\b/,
  menos: /\b(menos|menor(es)?|pior(es)?|fracos?|fracas?|ultimos colocados|lanterna)\b/,
  // pedir de novo, porque está acabando
  repor: /\b(rep(or|onho|omos|osicao|osicoes|onha|or estoque)|reabastec\w*|reestoc\w*|abastec\w*|acaband\w*|acabou|acabaram|acabar|esgot\w*|zerad\w*|encomend\w*|ressupri\w*)\b|\b(fazer|faco|mandar|monto|montar) (o |um |meu )?pedido\b|\b(o que|que|quais?|quanto) (eu )?(preciso |devo |tenho que |vou |posso )?(comprar|pedir|encomendar)\b|\blista de compras?\b|\bestoque (baixo|minimo|critico|no fim|zerado|negativo|acabando)\b|\babaixo do (estoque )?minimo\b|\bsem estoque\b|\bperto de acabar\b|\bem falta\b|\bfaltando\b|\bfalta (no estoque|na loja|na prateleira|repor)\b|\b(compra|compras) (pra|para) (o estoque|a loja|repor)\b/,
  estoque: /\b(estoques?|estocad\w*|prateleiras?|deposito|inventario|armazem|almoxarifado)\b/,
  parado: /\b(parad\w*|encalh\w*|empacad\w*|encostad\w*|mofando|sem giro|sem saida|sem venda|sem vender|nao (sai|saem|saiu|vende|vendem|vendeu|gira|giram|roda|rodam)|ninguem (compra|leva|quer)|nao tem saida|estagnad\w*)\b/,
  lucro: /\b(lucr\w*|margens?|rentab\w*|rendem|rende mais|ganho mais|ganhar mais|da mais dinheiro|dao mais dinheiro|deixa mais dinheiro|rentave(l|is))\b/,
  cliente: /\b(clientes?|fregues(es)?|freguesia|compradores?|consumidores?|clientela)\b/,
  vendedor: /\b(vendedor(a|es|as)?|funcionari\w*|colaborador\w*|atendentes?|equipe|operador(a|es|as)?|balconist\w*|time de vendas|representantes?)\b/,
  forma: /\b(pix|cartao|cartoes|credito|debito|fiado|crediario|vale|voucher|ticket refeicao|vale refeicao|formas? de pagamento|meios? de pagamento|forma que (os clientes |eles )?pagam|(usam|usa|usaram) (mais )?(pra|para) pagar)\b|\b(em|no|na|de|por|via|com) (dinheiro|especie|boleto)\b|\bcomo (os |meus )?(clientes |fregueses |eles |o pessoal )?(pagam|pagaram|pagou)\b/,
  semanal: /\b(dias? da semana|qual dia|que dia|melhor dia|pior dia|dia mais|dia que mais|dia de mais|dia mais fraco|dia mais forte|segunda|terca|quarta|quinta|sexta|sabado|domingo|fim de semana)\b/,
  hora: /\b(horario|horarios|que horas?|qual hora|hora do dia|horas do dia|pico|periodo do dia|manha|tarde|noite|hora mais|hora de mais|horario de mais)\b/,
  ticket: /\b(ticket|tiquete|tique|valor medio|media por (venda|cliente|compra|pedido)|gasto medio|compra media|venda media|cada (cliente|venda|compra) (gasta|deixa|vale|da)|quanto (o cliente|cada cliente|um cliente|os clientes) (gasta|gastam|deixa|deixam))\b/,
  compara: /\b(compar\w*|versus|vs|contra o|em relacao|frente ao|mais (do )?que (o )?(mes|ano|semana|dia|ontem)|menos (do )?que (o )?(mes|ano|semana|dia|ontem)|caiu|cairam|caindo|subiu|subiram|subindo|aument\w*|diminu\w*|cresc\w*|melhorou|melhoraram|piorou|pioraram|evolu\w*|tendencia)\b/,
};

const tem = (s, ...cs) => cs.every((c) => c.test(s));
const algum = (s, ...cs) => cs.some((c) => c.test(s));

// ------------------------------------------------------------ parâmetros

const NUMERO = { um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, quinze: 15, vinte: 20, trinta: 30 };
const n = (s) => (NUMERO[s] ?? Number(s));

/** "top 5", "os 3 produtos", "cinco mais vendidos" → 5 (até 30); sem número, `padrao`. */
export function limiteDa(sem, padrao = 10) {
  const m = sem.match(/\btop ?(\d{1,2}|\w+)\b/) ?? sem.match(/\b(\d{1,2}|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|quinze|vinte|trinta) (primeiros?|primeiras?|produtos?|itens|mais|menos|melhores|piores|clientes|vendedor(es|as)?|categorias)\b/);
  const v = m ? n(m[1]) : null;
  return v && v > 0 ? Math.min(v, 30) : padrao;
}

/** Por onde ordenar um ranking de produto: quantidade (padrão), faturamento ou lucro. */
function ordemDa(sem) {
  if (C.lucro.test(sem)) return 'lucro';
  if (/\b(faturamento|faturou|fatura|valor|reais|dinheiro|receita|em r\$|r\$|grana|rende|entrou mais)\b/.test(sem)) return 'faturamento';
  return 'quantidade';
}

/** Palavras que não são nome de produto (sobram quando se tira o nome da frase). */
const NAO_E_NOME = /^(eu|ele|ela|voce|nos|tenho|tem|temos|ha|vendi|vendo|vende|isso|isto|aquilo|tudo|todos|todas|nada|dinheiro|caixa|saldo|conta|contas|banco|produtos?|itens|item|mercadorias?|estoque|loja|venda|vendas|hoje|ontem|mes|semana|ano|cada|algum|alguma|mais|menos)$/;

/** Limpa o nome tirado da frase: artigos na ponta e o período no fim. */
function limpaNome(x) {
  const s = String(x ?? '')
    .replace(/\b((esta|essa|nesta|nessa) (semana|mes|ano)|hoje|ontem|anteontem|este|esse|neste|nesse|no|na|em|do|da|de|desde|nos|nas|ultim\w*|semana|mes|ano|passad\w*|atual|agora|ate agora|ainda|la|aqui|ai|disponive(l|is)|em estoque|no estoque|na loja|no deposito|eu|que)(\s|$).*$/, '')
    .replace(/^(o|a|os|as|um|uma|de|do|da|dos|das|meu|minha|meus|minhas|esse|essa|este|esta)\s+/g, '')
    .replace(/\s+(eu|que|ai|la)$/, '')
    .trim();
  if (!s || s.length < 2 || NAO_E_NOME.test(s) || s.split(' ').length > 6) return null;
  return s;
}

/** O nome do produto numa pergunta sobre UM produto, ou null. */
export function produtoDa(sem) {
  const tenta = [
    // "quantas camisetas eu tenho (em estoque)?", "quantos sacos de cimento tem?"
    /\bquant[oa]s (.+?) (eu |nos |a gente |a loja )?(tenho|tem|temos|ha|sobr\w*|rest\w*|ainda tenho|ficaram|ficou)\b/,
    // "tem coca cola no estoque?", "ainda tenho camiseta P?"
    /^(?:ainda )?(?:tem|tenho|temos|ha) (?:algum |alguma )?(.+?) (?:em estoque|no estoque|na loja|no deposito|na prateleira|disponive(?:l|is)|pra vender|para vender|sobrando)\b/,
    // "estoque da camiseta", "posição de estoque do arroz"
    /\bestoque d[aeo]s? (.+)$/,
    // "quanto tenho de arroz (em estoque)?"
    /\bquanto (?:eu )?(?:tenho|tem|temos|ha|sobrou|resta) de (.+?)(?: em estoque| no estoque| na loja|$)/,
    // "quanto vendi de camiseta", "quantas camisetas vendi", "quanto saiu do arroz"
    /\bquant[oa]s? (?:eu |nos |a loja )?(?:vendi|vendemos|vendeu|venderam|saiu|sairam|sai|saem|faturei|faturou) (?:de |do |da |dos |das )(.+)$/,
    /\bquant[oa]s (.+?) (?:eu |nos )?(?:vendi|vendemos|vendeu|venderam|sairam|saiu)\b/,
    // "preço da camiseta", "quanto custa o arroz", "margem do sorvete", "custo da coca"
    /\b(?:preco|valor|valor de venda|custo|margem|lucro) (?:de |do |da |dos |das )(.+)$/,
    /\bquanto (?:custa|esta|ta|sai|vale|vendo|cobro) (?:o |a |os |as |um |uma )?(.+)$/,
    // "como está vendendo o sorvete?", "o sorvete está vendendo bem?"
    /\bcomo (?:esta|ta|anda|estao|andam|vai|vao) (?:vendendo|saindo|girando) (?:o |a |os |as )?(.+)$/,
    /\bcomo (?:esta|ta|anda|vai|estao|andam) (?:a venda |as vendas |o giro )?(?:d[aeo]s? |o |a |os |as )(.+?)(?: vendendo| saindo| girando)?$/,
    /^(?:o |a |os |as )?(.+?) (?:esta|ta|estao|tao) (?:vendendo|saindo|girando)\b/,
    // "ficha do produto X", "me fala do produto X"
    /\b(?:ficha|dados|informac\w*|historico|giro|saida|vendas) d[aeo]s? (?:produto |item |mercadoria )?(.+)$/,
    /\bproduto (.+)$/,
  ];
  for (const re of tenta) {
    const m = sem.match(re);
    const nome = m ? limpaNome(m[1]) : null;
    if (nome && !/\b(vendas?|clientes?|fornecedor\w*|contas?|dinheiro|caixa|saldo|mes|semana|lucro|despesas?|gastos?|meta|comiss\w*|vendedor\w*|funcionari\w*|empresa|loja|negocio|pix|cartao|boleto|leads?|mensalistas?|assinantes?|contratos?|notas?|orcamentos?|tarefas?|pedidos?|dias|lojas|filia(l|is)|operador\w*|servicos?|aprovac\w*|campanhas?|promoc\w*|trocas?|devoluc\w*)\b/.test(nome)) return nome;
  }
  return null;
}

/**
 * O nome do cliente numa pergunta sobre UM cliente. Sai do texto original
 * (é a maiúscula que diz onde o nome começa e acaba): "o que a Maria Souza
 * compra?", "quando o João comprou pela última vez?", "ficha do Pedro".
 */
export function clienteDa(orig) {
  const t = String(orig ?? '').replace(/[?!.,]+/g, ' ').replace(/\s+/g, ' ').trim();
  const NOME = '([A-ZÀ-Ú][\\wÀ-ú]*(?:\\s+(?:d[aeo]s?\\s+)?[A-ZÀ-Ú][\\wÀ-ú]*)*)';
  const tenta = [
    new RegExp(`\\b(?:o que|quanto|quando|quantas vezes|com que frequ[eê]ncia|de quanto em quanto tempo) (?:o |a |os |as |seu |dona |dono )?${NOME} (?:mais )?(?:costuma |sempre |já |ja )?(?:compr\\w*|lev\\w*|gast\\w*|vem|veio|voltou|aparece\\w*)`),
    new RegExp(`\\b(?:ficha|hist[oó]rico|perfil|compras|resumo) d[aeo]s? (?:cliente )?${NOME}`),
    new RegExp(`\\b(?:cliente) ${NOME}`),
    new RegExp(`^(?:[Oo] |[Aa] )?${NOME} (?:ainda )?(?:compra|comprou|voltou|sumiu|parou|vem|é cliente|e cliente|está sumid|esta sumid)`),
  ];
  for (const re of tenta) {
    const m = t.match(re);
    if (m && !/^(Eu|Ele|Ela|Você|Voce|Quem|Qual|Quanto|Quando|Cliente|Clientes|Produto|O|A|Que|Meu|Minha)$/.test(m[1].trim())) return m[1].trim();
  }
  return null;
}

// ------------------------------------------------------------ classificador

/**
 * Pergunta de gestão → { tipo, ... } ou null. `sem` já normalizada; `orig`
 * o texto como veio (para nomes); `per(padrao, futuro)` o período da frase,
 * com padrão '30d' (últimos 30 dias), 'mes', '90d'…
 *
 * A ordem importa só entre tipos que dividem palavras: o mais específico
 * vem antes (comissão antes de vendedor; "repor" antes de "produto").
 */
export function perguntaDeGestao(sem, orig, per) {
  // o catálogo (falta, ABC, pontualidade, DRE, PDV, fiscal…) vem antes: cada
  // regra dele exige palavras que só aquela intenção usa
  const doCatalogo = perguntaDoCatalogo(sem, orig, per, clienteDa(orig));
  if (doCatalogo) return doCatalogo;

  const financeiro = /\b(pagar|receber|recebi|devo(?! (comprar|pedir|repor|encomendar))|deve|devendo|boletos?|contas? (a|pra|para|que|em)|vencid\w*|vence\w*|inadimpl\w*|saldo|dinheiro em caixa|no banco)\b/;

  // --- visão geral: "como está minha empresa?", "o que preciso saber hoje?"
  if (/\b(como (esta|estao|ta|tao|vai|vao|anda|andam|foi|foram) (a |as |o |os |minha |meu |minhas |meus |nossa |nosso )?(empresa|loja|negocio|firma|comercio|coisas|situacao|operacao|dia|semana)( hoje| ate agora)?$|resumo( geral| da empresa| da loja| do negocio| executivo| de hoje| do dia)?$|visao geral|panorama|o que (eu )?(preciso|devo|tenho que) (saber|olhar|ver|resolver|fazer)( hoje)?$|(tem|ha|existe) (algo|alguma coisa|algum problema|algum alerta|algo errado)|pontos? de atencao|o que (merece|precisa de|pede) (minha )?atencao|alertas?( de hoje)?$|como (estamos|estou)( hoje| indo)?$|como (esta|ta|anda|vai|vao) (tudo|as coisas)( por ai| hoje| ai)?$|tudo (bem|certo|em ordem) (na|com a) (empresa|loja)|me (atualiza|atualize|de um resumo|da um resumo|passa um resumo))\b/.test(sem)) {
    return { tipo: 'resumo' };
  }

  // --- comissão e meta (antes de "vendedor")
  if (/\bcomiss\w*/.test(sem)) return { tipo: 'comissoes', periodo: per('mes') };
  if (/\bmetas?\b/.test(sem) && !/\bmetade\b/.test(sem)) return { tipo: 'metas', periodo: per('mes') };

  // --- estoque: repor, parado, valor, de um produto
  const produtoOuEstoque = algum(sem, C.produto, C.estoque, C.oque, C.categoria) || /\b(mercadoria|coisa)\b/.test(sem);
  if (C.repor.test(sem) && !financeiro.test(sem) && !C.cliente.test(sem)) {
    const nome = /\b(o que|quais|qual|que produtos?|lista|algum|alguma|tem produto|tem item|tem algo)\b/.test(sem) ? null : produtoDa(sem);
    if (nome) return { tipo: 'produto', produto: nome, periodo: null };
    return { tipo: 'repor' };
  }
  if (/\bfalt\w*\b/.test(sem) && produtoOuEstoque && !financeiro.test(sem) && !/\bmeta\b/.test(sem)) return { tipo: 'repor' };
  if (C.estoque.test(sem) && /\b(quanto (vale|custa|custou|tenho investido|tem investido|tenho empatado|tenho parado|de dinheiro)|valor (total )?(do|de|em|no) estoque|dinheiro (parado|empatado|investido)|capital (parado|empatado))\b/.test(sem)) return { tipo: 'valor_estoque' };
  if (/\bdinheiro (parado|empatado) em (mercadoria|produto)/.test(sem) || /\bquanto (eu )?(tenho|tem|temos) (em|de) (mercadorias?|estoque|produtos?)( parad\w*| guardad\w*)?$/.test(sem)) return { tipo: 'valor_estoque' };
  if (C.parado.test(sem) && !C.cliente.test(sem) && (produtoOuEstoque || /\bnao (sai|vende|gira)/.test(sem))) return { tipo: 'parados' };

  // --- um cliente pelo nome (a maiúscula do texto original diz quem)
  const nomeCliente = clienteDa(orig);
  if (nomeCliente && !/\b(me deve|deve|devendo|pagou|pagar)\b/.test(sem)) return { tipo: 'cliente', cliente: nomeCliente };

  // --- clientes
  if (C.cliente.test(sem) || /\bquem (sumiu|esta sumindo|parou de comprar|nao (volta|voltou|compra|aparece))\b/.test(sem)) {
    if (/\baniversari\w*/.test(sem)) return { tipo: 'aniversariantes' };
    if (/\b(sumi\w*|sumid\w*|inativ\w*|parad\w*|perdid\w*|perdi|abandon\w*|deixaram de|pararam de|parou de|nao (compra\w*|volt\w*|aparece\w*|vem|vieram)|sem comprar|faz tempo|ha tempo|ha muito tempo|nao voltam|esquecid\w*|reconquist\w*|recuperar|resgatar|trazer de volta)\b/.test(sem)) return { tipo: 'clientes_sumindo' };
    if (/\bnov[oa]s?\b/.test(sem) && !/\bde novo\b/.test(sem)) return { tipo: 'clientes_novos', periodo: per('mes') };
    if (/\b(fie(l|is)|vip|frequente\w*|assidu\w*|melhores|mais (compra\w*|gasta\w*|fieis|frequentes|importantes|valiosos)|que mais (compra\w*|gasta\w*|volta\w*|vem|veem)|maiores|principais|top)\b/.test(sem) && !C.produto.test(sem) && !/\b(o que|que coisa|quais coisas)\b/.test(sem)) return { tipo: 'maiores_clientes', periodo: per('mes') };
    if (/\b(quantos|numero de|total de|quantidade de|base de)\b/.test(sem) && !financeiro.test(sem)) return { tipo: 'clientes_total', periodo: per('mes') };
    if (/\bcashback\b/.test(sem)) return { tipo: 'cashback' };
  }
  if (/\baniversari\w*/.test(sem)) return { tipo: 'aniversariantes' };
  if (/\bcash ?back\b/.test(sem)) return { tipo: 'cashback' };

  // --- ranking de produto / categoria
  const sobreProduto = algum(sem, C.produto, C.categoria) || /\b(o que|que coisa|qual coisa)\b/.test(sem) || /\bcarro[ -]?chefe|\bbest ?seller|\bmais vendid|\bmenos vendid|\bcampe(ao|oes|a) de vendas?/.test(sem);
  if (sobreProduto && (C.vende.test(sem) || C.lucro.test(sem) || /\b(sucesso|saida|procura|giro|campe|top|ranking)/.test(sem)) && !financeiro.test(sem) && !C.vendedor.test(sem) && !/\bquem\b/.test(sem)) {
    const nome = /\b(qual|quais|o que|que produto|que item|que categoria|ranking|top|lista|mais|menos|melhor|pior)\b/.test(sem) ? null : produtoDa(sem);
    if (nome) return { tipo: 'produto', produto: nome, periodo: temPeriodo(sem) ? per('30d') : null };
    const categoria = C.categoria.test(sem);
    const menos = C.menos.test(sem) && !/\bmais\b/.test(sem.replace(/\bmenos\b.*$/, ''));
    return { tipo: categoria ? 'categorias' : 'produtos_ranking', ordem: ordemDa(sem), crescente: menos, limite: limiteDa(sem), periodo: per('30d') };
  }
  // "onde ganho mais?", "o que me dá mais dinheiro?": lucro por produto
  if ((/\bonde (eu )?(ganho|lucro|ganhamos) mais\b/.test(sem) || (/^(o que|qual|quais)\b/.test(sem) && /\bmais\b/.test(sem) && /\b(da|dao|deixa|deixam|rende|rendem|traz|trazem)\b/.test(sem) && /\b(dinheiro|lucro|grana)\b/.test(sem))) && !financeiro.test(sem)) {
    return { tipo: 'produtos_ranking', ordem: 'lucro', crescente: false, limite: limiteDa(sem), periodo: per('30d') };
  }
  // "qual o pior produto?", "melhores itens": ranking mesmo sem verbo de venda
  if (/\b(pior(es)?|melhor(es)?) (produtos?|itens|item|mercadorias?)\b/.test(sem) && !financeiro.test(sem) && !C.cliente.test(sem)) {
    return { tipo: 'produtos_ranking', ordem: ordemDa(sem), crescente: /\bpior/.test(sem), limite: limiteDa(sem), periodo: per('30d') };
  }
  // "qual produto dá mais lucro?" (sem verbo de venda)
  if (sobreProduto && C.lucro.test(sem) && !financeiro.test(sem)) {
    return { tipo: 'produtos_ranking', ordem: 'lucro', crescente: C.menos.test(sem), limite: limiteDa(sem), periodo: per('30d') };
  }
  if (/\bquant[oa]s (produtos?|itens|mercadorias?|skus?)\b/.test(sem) && /\b(tenho|tem|temos|cadastrad\w*|ha|estoque)\b/.test(sem) && !C.vende.test(sem)) return { tipo: 'estoque' };
  // um produto pelo nome: "quantas camisetas tenho?", "preço da coca", "quanto vendi de arroz"
  {
    const nome = produtoDa(sem);
    const sinal = /\b(quant[oa]s .+ (tenho|tem|temos|vendi|vendeu|sairam)|quanto (eu )?(tenho|tem|temos|ha|sobrou|resta) de|estoque d|tem .+ (em|no|na) (estoque|loja|deposito)|preco d|valor d|quanto custa|margem d|custo d|vendi de|vendeu de|saiu d|ficha d|produto |como (esta|ta|anda|estao|vai) (vendendo|saindo|girando)|(vendendo|saindo|girando) (bem|mal|pouco|muito)|(esta|ta|estao|tao) (vendendo|saindo|girando)$)/.test(sem);
    if (nome && sinal && !financeiro.test(sem)) return { tipo: 'produto', produto: nome, periodo: temPeriodo(sem) ? per('30d') : null };
  }
  if (C.estoque.test(sem) && /\b(como (esta|ta|anda)|situacao|posicao|resumo|visao|quantos produtos|quanto tenho)\b/.test(sem) && !financeiro.test(sem)) return { tipo: 'estoque' };

  // --- equipe
  if ((C.vendedor.test(sem) || /\bquem (mais )?(vend\w*|fatur\w*|bateu)|\bquem (vende|vendeu) (mais|menos|melhor|pior)\b/.test(sem)) && !/\b(salario\w*|folha|pagamento de|contratar|demitir|despesas?|gastos?|gastei|paguei|custo com)\b/.test(sem)) {
    if (/\bdescont\w*/.test(sem)) return { tipo: 'descontos', periodo: per('mes') };
    if (/\bcancel\w*/.test(sem)) return { tipo: 'cancelamentos', periodo: per('mes') };
    return { tipo: 'vendedores', ordem: /\bticket\b/.test(sem) ? 'ticket' : 'faturamento', crescente: C.menos.test(sem), periodo: per('mes') };
  }

  // --- vendas por forma, dia da semana, hora
  if (C.forma.test(sem) && (/\b(vend\w*|receb\w*|entrou|entraram|pag\w*|quanto|como|qual|quais|forma|meio|fatur\w*|mais usad\w*|preferid\w*)\b/.test(sem)) && !/\b(vence|vencem|boleto que|contas?)\b/.test(sem)) {
    const m = sem.match(/\b(pix|cartao de credito|credito|cartao de debito|debito|cartao|dinheiro|especie|boleto|fiado|crediario|vale)\b/);
    return { tipo: 'formas', forma: m && /\b(quanto|quantas?)\b/.test(sem) ? m[1] : null, periodo: per('mes') };
  }
  if (C.semanal.test(sem) && !/\b(caixa|saldo|apertad\w*|vermelho)\b/.test(sem) && /\b(vend\w*|movimento|movimentad\w*|cheio|fraco|forte|bom|boa|melhor|pior|mais|menos|fatur\w*|clientes)\b/.test(sem) && !/\b(venc\w*|pagar|receber)\b/.test(sem)
      && /\b(qual|que|quais|melhor|pior|mais|menos|dias? da semana|ranking)\b/.test(sem)) {
    // "dia da semana" não é "esta semana", nem "fim de semana" o último sábado
    return { tipo: 'dias_semana', periodo: per('90d', false, sem.replace(/\b(dias? da semana|fim de semana|semana)\b/g, ' ')) };
  }
  if (C.hora.test(sem) && /\b(vend\w*|movimento|movimentad\w*|cheio|fraco|forte|pico|clientes|mais|menos|fatur\w*)\b/.test(sem) && !/\bque horas sao\b/.test(sem)) {
    return { tipo: 'horarios', periodo: per('30d', false, sem.replace(/\b(manha|tarde|noite)\b/g, ' ')) };
  }

  // --- números das vendas
  if (C.ticket.test(sem)) return { tipo: 'ticket', periodo: per('mes') };
  if (/\bdescont\w*/.test(sem) && /\b(quanto|quantos|total|dei|demos|deram|concedi|conced\w*|dando|muito|qual|quem)\b/.test(sem)) return { tipo: 'descontos', periodo: per('mes') };
  if (/\bcancel\w*/.test(sem) && /\b(vendas?|cupons?|pedidos?|quantas?|quanto|teve|tive|houve)\b/.test(sem) && !/\b(nota|nf|contrato|assinatura|plano)\b/.test(sem)) return { tipo: 'cancelamentos', periodo: per('mes') };
  if (/\bmargem\b/.test(sem) && !financeiro.test(sem)) return { tipo: 'margem', periodo: per('mes') };
  if ((C.compara.test(sem) || /\bcomo (estao|tao|vao|andam|foram) (as |minhas |nossas )?vendas\b|\bvendas (estao|tao) (boas|ruins|fracas|fortes|bem|mal)\b|\bvendendo (bem|mal|pouco|muito)\b|\bvendi (mais|menos)\b|\bvendemos (mais|menos)\b|\b(estou|to|tou|estamos|tamos|tamo) vendendo\b|\bvendendo (mais|menos|melhor|pior)\b/.test(sem))
      && /\b(vend\w*|fatur\w*|movimento|receita)\b/.test(sem) && !financeiro.test(sem)) {
    // "vendi mais que o mês passado?": o período é o de agora; o passado é a comparação
    return { tipo: 'comparativo', periodo: per('mes', false, sem.replace(/\b(mais|menos|melhor|pior|igual) (do |de )?(que|ao|a|comparad\w*|em relacao)\b.*$|\b(compar\w*|contra|versus|vs|em relacao)\b.*$/, ' ')) };
  }

  // --- PDV, maquininha
  if (/\b(maquininha|maquina de cartao|maquinas de cartao|operadora do cartao|adquirente|stone|cielo|getnet|pagseguro|pag seguro|sumup|mercado pago|repasse\w*|antecipac\w*|deposito do cartao)\b/.test(sem)) return { tipo: 'maquininha' };
  if (/\b(diferenca|quebra|sobra|falta|furo) (de|no|na|do) caixa\b|\bsangria\w*|\bsuprimento\w*|\bfechamento (de|do) caixa\b|\bturnos?\b|\bgaveta\b|\bcaixas? (aberto|abertos|fechado|fechados)\b|\bquem (abriu|fechou) o caixa\b|\bfrente de caixa\b|\bpdv\b/.test(sem)) return { tipo: 'pdv', periodo: per('mes') };

  // --- orçamentos, funil, tarefas, fiscal, contratos, compras
  if (/\b(orcamentos?|propostas?|cotac\w*)\b/.test(sem)) return { tipo: 'orcamentos' };
  if (/\b(funil|pipeline|oportunidades?|negociac\w*|negocios? em (aberto|andamento)|leads?)\b/.test(sem)) return { tipo: 'funil' };
  if (/\b(tarefas?|pendencias?|afazeres|to ?do)\b/.test(sem)) return { tipo: 'tarefas' };
  if (/\b(notas?( fisca\w*)?|nf-?e|nfc-?e|nfs-?e|nfe|nfce|nfse|cupo(m|ns) fisca\w*|sefaz)\b/.test(sem) && /\b(quant\w*|emiti\w*|rejeit\w*|pendent\w*|cancel\w*|faltam|falta|tem|teve|quais|qual|ultim\w*|valor|total)\b/.test(sem) && !/\bnota de (compra|entrada)\b/.test(sem)) return { tipo: 'notas', periodo: per('mes') };
  if (/\b(contratos?|receita recorrente|mensalidades?|mensalistas?|assinantes?|recorrencia|mrr)\b/.test(sem)) return { tipo: 'contratos' };
  if (/\b(pedidos? de compra|compras? (em aberto|pendentes?|a chegar|chegando|abertas?)|mercadorias? (a chegar|chegando|que (vai|vao) chegar)|o que (vai|esta para) chegar)\b/.test(sem)) return { tipo: 'compras' };
  return null;
}

/** Os tipos que este módulo responde (o parser dá preferência a eles sobre o nome de um relatório). */
export const TIPOS_DE_GESTAO = new Set(['resumo', 'comissoes', 'metas', 'produto', 'repor', 'parados', 'valor_estoque', 'estoque', 'cliente',
  'aniversariantes', 'clientes_sumindo', 'clientes_novos', 'clientes_total', 'cashback', 'categorias', 'produtos_ranking', 'vendedores',
  'descontos', 'cancelamentos', 'formas', 'dias_semana', 'horarios', 'ticket', 'margem', 'comparativo', 'maquininha', 'pdv', 'orcamentos',
  'funil', 'tarefas', 'notas', 'contratos', 'compras', ...TIPOS_DO_CATALOGO]);

/** A frase diz um período? (para não trocar "últimos 30 dias" pelo padrão quando ela não diz) */
export const temPeriodo = (sem) => /\b(hoje|ontem|anteontem|amanha|semana|mes|meses|ano|dias|janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro|trimestre|semestre|sempre|desde)\b/.test(sem);

// ------------------------------------------------------------ "não entendi" que ajuda

/** Exemplos por assunto: o "não entendi" mostra os do assunto da frase. */
export const EXEMPLOS_POR_ASSUNTO = [
  { titulo: 'Produtos', assunto: C.produto, exemplos: ['Qual produto mais vendo?', 'Quais produtos dão mais lucro?', 'O que menos vende este mês?', 'Quanto vendi de camiseta?'] },
  { titulo: 'Estoque e reposição', assunto: new RegExp(`${C.estoque.source}|${C.repor.source}|${C.parado.source}`), exemplos: ['O que preciso repor?', 'O que está parado no estoque?', 'Quantas camisetas tenho em estoque?', 'Quanto vale meu estoque?'] },
  { titulo: 'Clientes', assunto: C.cliente, exemplos: ['Quem são meus melhores clientes?', 'Quais clientes sumiram?', 'Quantos clientes novos tive este mês?', 'O que a Maria costuma comprar?'] },
  { titulo: 'Equipe', assunto: C.vendedor, exemplos: ['Qual vendedor vendeu mais este mês?', 'Quanto de comissão vou pagar?', 'Quem bateu a meta?'] },
  { titulo: 'Vendas', assunto: /\b(vend\w*|fatur\w*|ticket|forma|pix|cartao)\b/, exemplos: ['Quanto vendi este mês?', 'Estou vendendo mais que no mês passado?', 'Qual o meu ticket médio?', 'Quanto vendi no pix?', 'Qual o melhor dia da semana?'] },
  { titulo: 'Dinheiro', assunto: /\b(pag\w*|receb\w*|dev\w*|conta|caixa|saldo|lucro|gast\w*|despesa)\b/, exemplos: ['Quem está me devendo?', 'Quanto tenho para pagar esta semana?', 'Como está meu caixa para os próximos 30 dias?', 'Qual foi meu lucro no mês passado?'] },
];
