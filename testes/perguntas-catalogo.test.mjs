/**
 * O catálogo do "Pergunte-me", sem banco: cada intenção do sistema com os
 * jeitos de perguntar que o dono usa (o documento "Pergunte-me: catálogo de
 * perguntas do Zappy Core"). Cada frase tem que cair no tipo certo — e o que
 * não é da empresa continua sem resposta inventada.
 */
import { qualPergunta } from '../src/perguntas.js';

const HOJE = '2026-10-07';
const Q = (t) => qualPergunta(t, HOJE, { semPerguntar: true });
let passou = 0, falhou = 0;
const ok = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); } else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

/** intenção → [tipo esperado, frases] (a área é só para ler o resultado). */
const CATALOGO = {
  'Vendas e produtos': {
    'quanto vendi': ['vendas', ['quanto vendi hoje', 'quanto faturei no mês', 'como foi o dia de vendas hoje', 'quanto deu hoje?', 'vendas de ontem', 'faturamento do mês']],
    'mais vende': ['produtos_ranking', ['qual produto vendo mais?', 'qual produto que mais vendo?', 'o que mais sai?', 'campeão de vendas', 'qual meu carro-chefe?', 'top 10 produtos', 'o que mais gira?', 'o que o povo mais leva?', 'produto mais vendido do mês']],
    'menos vende': ['produtos_ranking', ['o que menos vende?', 'qual o pior produto?', 'menos vendidos do mês', 'produtos que menos saem']],
    'mais lucro': ['produtos_ranking', ['onde ganho mais?', 'o que mais me dá dinheiro?', 'qual produto mais rentável?', 'quais produtos dão mais lucro?']],
    'curva ABC': ['curva_abc', ['qual a curva ABC?', 'quais produtos fazem 80% da venda?', 'produtos classe A']],
    'prejuízo': ['prejuizo', ['vendo algo abaixo do custo?', 'produto com margem negativa', 'o que está dando prejuízo?', 'tem produto vendido no prejuízo?']],
    'um produto': ['produto', ['quanto vendi de coca?', 'a cerveja tá saindo?', 'preço da cerveja', 'quanto tem de coca?', 'quantas camisetas tenho?']],
    'categoria': ['categorias', ['qual categoria mais vende?', 'vendas por categoria', 'qual setor vende mais?']],
    'tamanho e cor': ['grade', ['que tamanho mais vende?', 'qual cor sai mais?', 'falta tamanho M?', 'qual numeração mais vende?']],
    'ticket médio': ['ticket', ['quanto cada cliente gasta em média?', 'valor médio da venda', 'qual meu ticket médio?']],
    'dia e hora': [['dias_semana', 'horarios'], ['que dia vendo mais?', 'qual o melhor dia da semana?', 'horário de mais movimento', 'qual a hora mais fraca?', 'que horas vendo mais?']],
    'comparativo': ['comparativo', ['vendi mais que mês passado?', 'minhas vendas cresceram?', 'as vendas caíram?', 'tô vendendo melhor que ano passado?']],
    'formas': ['formas', ['quanto entrou no pix?', 'o que mais usam pra pagar?', 'vendo mais no cartão ou dinheiro?']],
    'descontos': ['descontos', ['quanto dei de desconto?', 'quem deu mais desconto?']],
    'cancelamentos': ['cancelamentos', ['quanto cancelei?', 'quantas vendas canceladas?']],
    'trocas': ['devolucoes', ['quantas trocas tive?', 'devoluções do mês', 'o que mais volta de troca?']],
    'promoções': ['promocoes', ['a promoção funcionou?', 'quanto vendi na promoção?', 'quais promoções estão ativas?']],
    'por loja': ['lojas', ['qual loja vende mais?', 'comparar as lojas', 'quanto vendeu a filial?']],
    'por canal': ['canais', ['quanto vendi pelo WhatsApp?', 'vendo mais no balcão ou online?', 'vendas por canal']],
  },
  'Estoque e compras': {
    'repor': ['repor', ['o que preciso repor?', 'qual produto preciso repor?', 'o que comprar?', 'lista de compras', 'o que tá acabando?', 'tem produto abaixo do mínimo?', 'o que encomendar?', 'o que devo pedir pro fornecedor?']],
    'em falta': ['em_falta', ['qual produto está em falta?', 'o que acabou?', 'o que tá zerado?', 'produtos sem estoque', 'teve furo de estoque?', 'o que está faltando na loja?', 'quais produtos estão esgotados?']],
    'parado': ['parados', ['o que não gira?', 'mercadoria encalhada', 'o que está parado no estoque?', 'produto sem venda há 60 dias']],
    'valor do estoque': ['valor_estoque', ['quanto vale meu estoque?', 'quanto tenho em mercadoria?']],
    'dias de estoque': ['cobertura', ['quantos dias de estoque tenho?', 'a coca dá até quando?', 'quando vai acabar o arroz?']],
    'estoque por loja': ['estoque_lojas', ['quanto tem na filial?', 'qual loja tem camiseta?', 'o que transferir entre lojas?']],
    'compras': ['compras', ['pedidos de compra em aberto', 'o que vai chegar de mercadoria?']],
    'maior fornecedor': ['fornecedores', ['quanto gastei com fornecedores?', 'quanto paguei de fornecedor este mês?']],
    'custo subiu': ['custo_subiu', ['o que ficou mais caro pra comprar?', 'teve aumento de custo?', 'fornecedor aumentou o preço?']],
  },
  'Clientes e CRM': {
    'maiores': ['maiores_clientes', ['quem mais compra?', 'quais meus melhores clientes?', 'clientes VIP', 'quem gasta mais?']],
    'um cliente': ['cliente', ['o que a Maria compra?', 'quando o João comprou pela última vez?', 'ficha do cliente Pedro']],
    'sumindo': ['clientes_sumindo', ['quem parou de comprar?', 'quais clientes sumiram?', 'clientes perdidos', 'quem não volta faz tempo?']],
    'novos': ['clientes_novos', ['quantos clientes novos este mês?']],
    'total': ['clientes_total', ['quantos clientes tenho?']],
    'aniversariantes': ['aniversariantes', ['quem faz aniversário esta semana?', 'aniversariantes do mês']],
    'cashback': ['cashback', ['quanto devolvi de cashback?', 'saldo de cashback']],
    'frequência': ['frequencia', ['quem compra toda semana?', 'quais clientes mais voltam?', 'clientes mais frequentes']],
    'à vista': ['clientes_a_vista', ['quais os clientes que pagam à vista?', 'quais clientes pagam a vista?', 'quem paga no pix?', 'quem nunca compra fiado?']],
    'campanhas': ['campanhas', ['a campanha deu resultado?', 'como foram as campanhas?']],
    'funil': ['funil', ['negociações em andamento', 'quantos leads tenho?']],
  },
  'Inadimplência e crédito': {
    'quem deve': ['inadimplentes', ['quem está me devendo?', 'quem tá me devendo?', 'lista de devedores', 'quem não pagou?', 'fiado em aberto', 'quem são os caloteiros?']],
    'mais de N dias': ['inadimplentes', ['quem me deve há mais de 30 dias?', 'quem está devendo faz mais de um mês?', 'clientes atrasados há mais de 60 dias']],
    'mais inadimplentes': ['ranking_inadimplentes', ['quais os clientes que são mais inadimplentes?', 'quais os clientes mais inadimplentes?', 'piores pagadores', 'quem mais atrasa?', 'quem me deve mais?', 'maiores devedores']],
    'pagam em dia': ['bons_pagadores', ['quais os clientes que pagam em dia?', 'bons pagadores', 'quem nunca atrasa?', 'clientes pontuais']],
    'quanto um deve': ['a_receber', ['quanto o João me deve?', 'quanto a Maria Souza deve?']],
    'total vencido': ['vencido_total', ['quanto tenho vencido?', 'quanto estão me devendo no total?']],
    'taxa': ['taxa_recebimento', ['qual minha taxa de inadimplência?', 'taxa de recebimento']],
    'crédito': ['credito', ['posso vender fiado pro João?', 'qual o limite da Maria?', 'quem estourou o limite?']],
    'a receber': [['vencimentos', 'a_receber'], ['o que vou receber essa semana?', 'parcelas que vencem esta semana', 'quanto tenho a receber?']],
  },
  'Contas a pagar e fornecedores': {
    'pagar no período': ['a_pagar', ['quanto tenho pra pagar esse mês?', 'o que tenho pra pagar essa semana?', 'contas da semana', 'quanto devo pagar este mês?']],
    'fornecedor no período': ['a_pagar_fornecedores', ['quanto e qual fornecedor devo pagar nesta semana?', 'qual fornecedor tenho que pagar essa semana?', 'a quem pago essa semana?', 'boletos de fornecedor do mês']],
    'um fornecedor': [['a_pagar', 'a_pagar_fornecedores'], ['quanto devo pra Distribuidora Silva?', 'a quem eu devo?']],
    'atrasadas': ['contas_atrasadas', ['tenho conta atrasada?', 'boletos vencidos', 'o que esqueci de pagar?']],
    'fixas': ['contas_fixas', ['quais minhas contas fixas?', 'quanto gasto fixo por mês?', 'quando vence o aluguel?']],
    'aprovações': ['aprovacoes', ['o que tá esperando minha aprovação?', 'pagamentos pra aprovar']],
  },
  'Caixa e projeção': {
    'saldo': ['saldo', ['qual meu saldo?', 'quanto tenho no caixa?', 'quanto tem no banco?']],
    'caixa em N dias': ['caixa_futuro', ['como estará meu caixa em 15 dias?', 'como estara o meu caixa em 10 dias?', 'quanto vou ter no caixa daqui a 10 dias?', 'saldo no dia 20', 'como fecho o mês?', 'como vai estar o caixa nos próximos 30 dias?']],
    'vai faltar': ['caixa_futuro', ['vai faltar dinheiro?', 'vou ter dinheiro pra pagar tudo?', 'fluxo de caixa']],
    'dia apertado': ['caixa_futuro', ['qual o dia mais apertado do caixa?', 'quando fico no vermelho?']],
    'se pagar tudo': ['sobra_se_pagar', ['se eu pagar todas as contas sobra quanto?']],
    'maquininha': ['maquininha', ['quanto vai cair da maquininha?', 'quanto paguei de taxa da maquininha?']],
    'conciliação': ['conciliacao', ['o que falta conciliar?', 'o extrato bate?']],
  },
  'Resultado e controladoria': {
    'lucro': ['lucro', ['tive lucro?', 'sobrou quanto este mês?', 'tô no vermelho?', 'deu prejuízo este mês?', 'quanto ganhei de verdade?']],
    'maior despesa': ['maior_despesa', ['onde mais gastei?', 'maior gasto do mês']],
    'gasto com algo': ['saiu', ['quanto gastei com energia?', 'despesas com funcionário']],
    'entradas e saídas': [['entrou', 'saiu'], ['quanto entrou este mês?', 'quanto saiu este mês?']],
    'DRE': ['dre', ['qual a DRE do mês?', 'qual minha margem de contribuição?', 'margem líquida do mês passado']],
    'ponto de equilíbrio': ['ponto_equilibrio', ['quanto preciso vender pra empatar?', 'qual meu ponto de equilíbrio?', 'quanto preciso vender pra pagar as contas?']],
    'orçado': ['orcado', ['gastei mais do que o planejado?', 'o orçamento do mês estourou?']],
    'projeção do ano': ['projecao_ano', ['como vai fechar o ano?', 'previsão de faturamento para dezembro', 'quanto vou faturar no ano?']],
    'metas': ['metas', ['vou bater a meta?', 'quanto falta pra meta?']],
  },
  'PDV e equipe': {
    'melhor vendedor': ['vendedores', ['qual vendedor vendeu mais?', 'ranking da equipe', 'melhor funcionário do mês']],
    'comissões': ['comissoes', ['quanto pago de comissão?', 'comissão do Carlos']],
    'caixa do PDV': ['pdv', ['quem abriu o caixa?', 'caixas abertos agora']],
    'fechamento': ['turnos', ['o caixa fechou certo?', 'teve quebra de caixa?', 'sobrou ou faltou dinheiro na gaveta?', 'teve diferença no caixa?']],
    'fora do padrão': ['anomalias', ['teve algo estranho no caixa?', 'alguém cancelou demais no caixa?']],
    'operador': ['operadores', ['quem mais cancela no caixa?', 'vendas por operador', 'qual operador deu mais desconto?']],
  },
  'Serviços, orçamentos, contratos e tarefas': {
    'orçamentos': ['orcamentos', ['orçamentos em aberto', 'propostas pendentes']],
    'ordens de serviço': ['ordens_servico', ['quantos consertos em aberto?', 'o que está pronto pra entregar?', 'ordens de serviço atrasadas']],
    'serviços': ['servicos', ['qual serviço mais faço?', 'quanto faturei com serviço?']],
    'contratos': ['contratos', ['qual minha receita recorrente?', 'quantos mensalistas tenho?']],
    'tarefas': ['tarefas', ['tarefas atrasadas', 'quais minhas pendências?']],
  },
  'Fiscal e contador': {
    'notas': ['notas', ['quantas notas emiti?', 'tem nota rejeitada?']],
    'impostos': ['impostos', ['quanto vou pagar de imposto?', 'quanto dá o DAS?', 'imposto do mês']],
    'limite MEI': ['limite_mei', ['estou perto do limite do MEI?', 'quanto faturei no ano?']],
    'contador': ['contador', ['já posso mandar o fechamento pro contador?', 'o que falta pro contador?']],
  },
  'Panorama, alertas e ajuda': {
    'resumo': ['resumo', ['como tá tudo?', 'me dá um panorama', 'resumo do dia', 'como está minha empresa?']],
    'alertas': ['alertas', ['tem algo que eu deva saber?', 'algum problema hoje?', 'o que precisa da minha atenção?']],
    'ajuda': ['ajuda', ['como cadastro um produto?', 'como emito nota?', 'como faço uma transferência?', 'onde vejo o estoque?']],
  },
};

for (const [area, intencoes] of Object.entries(CATALOGO)) {
  console.log(`\n${area}`);
  for (const [nome, [tipo, frases]] of Object.entries(intencoes)) {
    const aceitos = [].concat(tipo);
    const erradas = frases.map((f) => [f, Q(f)?.tipo ?? null]).filter(([, t]) => !aceitos.includes(t));
    ok(`${nome}: ${frases.length} jeitos`, !erradas.length, JSON.stringify(erradas));
  }
}

console.log('\ndo jeito de cada um (abreviação, gíria, erro de digitação)');
const JEITOS = [
  ['repor', ['oq preciso repor', 'o q eu tenho q comprar pro estoque', 'qual produto preciso reabastecer?']],
  ['em_falta', ['q produto ta em falta', 'oq ta faltando', 'qual produto acabou', 'tem coisa zerada?', 'tem produto esgotado?']],
  ['produtos_ranking', ['qual item mais vendo', 'oq mais vende aqui', 'qual produto vende mais no campo', 'qual produto que mais vendo no campo?', 'qual produtu mais vendo?']],
  ['inadimplentes', ['quem me deve a mais de 30 dias', 'quem ta devendo faz mais de 30 dias', 'clientes inadimplentes há mais de 30 dias', 'qm me deve?']],
  ['ranking_inadimplentes', ['quem são os clientes que mais me devem', 'clientes que mais atrasam']],
  ['clientes_a_vista', ['qm paga a vista', 'clientes que compram à vista', 'quem paga em dinheiro']],
  ['bons_pagadores', ['clientes que pagam em dia', 'quem paga certinho', 'qm paga em dia']],
  ['caixa_futuro', ['como vai ta meu caixa daqui 15 dias', 'meu caixa daqui a 20 dias', 'qto vou ter em caixa em 30 dias', 'previsão de caixa pra 15 dias']],
  ['a_pagar_fornecedores', ['quanto devo pagar essa semana e pra qual fornecedor', 'quais fornecedores vencem essa semana', 'fornecedores a pagar da semana', 'qual fornecedor vence hj', 'quem devo pagar hoje']],
  ['a_pagar', ['o q tenho q pagar essa semana', 'contas a pagar de hoje', 'quanto pago amanhã']],
];
for (const [tipo, frases] of JEITOS) {
  const erradas = frases.map((f) => [f, Q(f)?.tipo ?? null]).filter(([, t]) => t !== tipo);
  ok(`${tipo}: ${frases.length} jeitos`, !erradas.length, JSON.stringify(erradas));
}

console.log('\nparâmetros que importam');
ok('mais de 30 dias → filtro de 30', Q('quem me deve há mais de 30 dias?')?.minDias === 30);
ok('faz mais de um mês → 30 dias', Q('quem está devendo faz mais de um mês?')?.minDias === 30);
ok('caixa em 15 dias', Q('como estará meu caixa em 15 dias?')?.dias === 15);
ok('daqui a 10 dias', Q('quanto vou ter no caixa daqui a 10 dias?')?.dias === 10);
ok('dia 20 → dias até o dia 20', Q('saldo no dia 20')?.dias === 13);
ok('dia mais apertado marca o pedido', Q('qual o dia mais apertado do caixa?')?.apertado === true);
ok('fornecedor desta semana traz o período', Q('quanto e qual fornecedor devo pagar nesta semana?')?.periodo?.rotulo === 'esta semana');
ok('pagar essa semana traz o período', Q('o que tenho pra pagar essa semana?')?.periodo?.rotulo === 'esta semana');
ok('fiado pro João: o cliente', Q('posso vender fiado pro João?')?.cliente === 'João');
ok('cobertura de um produto', Q('a coca dá até quando?')?.produto === 'coca');
ok('à vista: 12 meses', Q('quais clientes pagam à vista?')?.periodo?.rotulo === 'nos últimos 12 meses');
ok('DRE do mês passado', Q('margem líquida do mês passado')?.codigo === 'mes-anterior');

console.log('\no que não é da empresa');
for (const f of ['qual a cor do céu?', 'qual a previsão do tempo?', 'quem ganhou o jogo ontem?', 'qual a capital da França?']) ok(`"${f}" sem resposta`, Q(f) === null, JSON.stringify(Q(f)));

console.log(`\n${passou} ok, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
