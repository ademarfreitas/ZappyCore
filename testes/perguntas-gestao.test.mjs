/**
 * O vocabulário do dono, sem banco: a mesma pergunta dita de muitos jeitos
 * (sinônimo, gíria, abreviação de WhatsApp, erro de digitação) cai no mesmo
 * tipo; lançamento continua lançamento; o que não é da empresa não vira chute.
 */
import { qualPergunta, ehPergunta, exemplosPara, textoNaoEntendi } from '../src/perguntas.js';
import { normaliza, distancia, produtoDa, clienteDa, limiteDa } from '../src/perguntas-gestao.js';
import { interpreta } from '../src/parser.js';
import { ferramentasPara, variantesDaBusca } from '../src/analista/ferramentas.js';
import { funcionalidades } from '../src/analista/analista.js';
import { acessoDoPerfil } from '../src/perfis.js';
import { PLANOS } from '../src/planos.js';

let passou = 0, falhou = 0;
const ok = (n, c, d = '') => { if (c) { passou++; console.log(`  ok   ${n}`); } else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 300)}`); } };
const HOJE = '2026-10-07'; // quarta-feira
const Q = (t) => qualPergunta(t, HOJE, { semPerguntar: true });

console.log('\nnormalização');
ok('abreviações do WhatsApp', normaliza('qto vc vendeu hj?') === 'quanto voce vendeu hoje', normaliza('qto vc vendeu hj?'));
ok('"oq" e "q"', normaliza('oq q ta acabando') === 'o que que ta acabando', normaliza('oq q ta acabando'));
ok('erro de digitação nas palavras-chave', normaliza('quantos produtso no estoqe') === 'quantos produtos no estoque', normaliza('quantos produtso no estoqe'));
ok('troca de letras vizinhas custa 1', distancia('prodtuo', 'produto') === 1);
ok('não "corrige" palavra certa parecida', normaliza('quanto esta vencido') === 'quanto esta vencido' && normaliza('comparado') === 'comparado' && normaliza('quanto') === 'quanto');

console.log('\na mesma pergunta, de muitos jeitos');
const grupos = {
  produtos_ranking: ['qual produto que mais vendo?', 'Qual produto mais vendo', 'o que mais sai?', 'qual meu carro chefe?', 'top 5 produtos do mês',
    'produtos mais vendidos', 'quais itens vendem mais?', 'qual a mercadoria que mais gira?', 'o que mais vende na loja?', 'qual prodtuo mais vendido',
    'me fala o produto mais vendido', 'qual o campeão de vendas?', 'quais produtos têm mais saída?', 'o que os clientes mais compram?', 'qual produto dá mais lucro?',
    'quais itens vendem menos?', 'qual produto menos sai?', 'ranking de produtos'],
  repor: ['qual produto preciso repor?', 'o que preciso repor?', 'oq preciso comprar pro estoque?', 'o que está acabando?', 'tem algum produto em falta?',
    'o que tá faltando na loja?', 'lista de compras', 'quais produtos estão zerados?', 'o que tenho que pedir pro fornecedor?', 'tem produto abaixo do mínimo?',
    'quero saber o que preciso repor', 'será que tem produto acabando?', 'o que devo comprar?', 'o que reabastecer?', 'produtos com estoque baixo', 'o que esgotou?'],
  parados: ['o que está parado no estoque?', 'o q ta encalhado', 'quais produtos não vendem?', 'o que não sai?', 'produtos sem giro', 'mercadoria encostada'],
  valor_estoque: ['quanto vale meu estoque?', 'quanto tenho de dinheiro parado em mercadoria?', 'valor do estoque'],
  vendedores: ['qual vendedor vendeu mais?', 'quem vende mais na equipe?', 'ranking de vendedores', 'qual funcionário vendeu menos?', 'qual atendente vende mais?', 'qual vendedro vendeu mais'],
  formas: ['como os clientes pagam?', 'quanto vendi no pix?', 'quanto entrou no cartão este mês?', 'qual forma de pagamento mais usada?', 'quanto recebi em dinheiro?'],
  dias_semana: ['qual o melhor dia da semana?', 'qual dia vende mais?', 'qual o dia mais fraco?', 'que dia tem mais movimento?'],
  horarios: ['qual horário de pico?', 'que horas tem mais movimento?', 'qual horário vende mais?'],
  ticket: ['qual meu ticket médio?', 'quanto cada cliente gasta em média?', 'qual o valor médio por venda?'],
  comparativo: ['vendi mais que o mês passado?', 'minhas vendas caíram?', 'como estão as vendas?', 'estou vendendo mais ou menos?', 'as vendas aumentaram?'],
  clientes_sumindo: ['quais clientes sumiram?', 'clientes que não compram há tempo', 'quem parou de comprar?', 'clientes inativos', 'quais os clinetes que sumiram', 'fregueses que não voltaram'],
  clientes_novos: ['quantos clientes novos tive este mês?', 'clientes novos'],
  maiores_clientes: ['quem são meus melhores clientes?', 'quais clientes mais compram?', 'clientes vip'],
  aniversariantes: ['quem faz aniversário?', 'aniversariantes da semana'],
  comissoes: ['quanto de comissão vou pagar?', 'comissões do mês'],
  metas: ['quem bateu a meta?', 'quanto falta pra meta?'],
  maquininha: ['quanto a maquininha vai depositar?', 'quando cai o dinheiro do cartão da stone?'],
  pdv: ['teve diferença no caixa?', 'teve quebra de caixa?', 'quem abriu o caixa?'],
  orcamentos: ['orçamentos em aberto?', 'quantas propostas estão esperando?'],
  funil: ['como está meu funil?', 'quantas oportunidades abertas?'],
  tarefas: ['quais tarefas tenho?', 'minhas pendências'],
  notas: ['quantas notas emiti este mês?', 'tem nota rejeitada?'],
  contratos: ['qual minha receita recorrente?', 'quantos contratos ativos?'],
  compras: ['pedidos de compra em aberto', 'mercadoria que vai chegar'],
  resumo: ['como está minha empresa?', 'o que preciso saber hoje?', 'resumo', 'tem algo errado?', 'como estamos?'],
  margem: ['qual minha margem?'],
  descontos: ['quanto dei de desconto?'],
  cancelamentos: ['quantas vendas foram canceladas?'],
  // as perguntas de dinheiro continuam onde estavam
  vendas: ['qto vendi hj?', 'quanto vendi ontem?', 'quanto faturei este mês?', 'quanto fiz hoje?'],
  inadimplentes: ['quem está me devendo?', 'inadinplentes?'],
  a_pagar: ['quanto tenho para pagar esta semana?'],
  lucro: ['qual foi meu lucro no mês passado?', 'tive prejuízo?', 'estou no vermelho?'],
  saldo: ['quanto tenho em caixa?'],
};
for (const [tipo, frases] of Object.entries(grupos)) {
  const errados = frases.map((f) => [f, Q(f)?.tipo ?? null]).filter(([, t]) => t !== tipo);
  ok(`${tipo}: ${frases.length} jeitos`, !errados.length, JSON.stringify(errados));
}

console.log('\num produto ou cliente pelo nome');
ok('"quantas camisetas eu tenho?"', Q('quantas camisetas eu tenho?')?.produto === 'camisetas');
ok('"tem coca cola no estoque?"', Q('tem coca cola no estoque?')?.produto === 'coca cola');
ok('"estoque do arroz"', Q('estoque do arroz')?.produto === 'arroz');
ok('"quanto vendi de meia esta semana?" com período', Q('quanto vendi de meia esta semana?')?.produto === 'meia' && Q('quanto vendi de meia esta semana?').periodo?.rotulo === 'esta semana', JSON.stringify(Q('quanto vendi de meia esta semana?')));
ok('"preço da camiseta" e "valor da cerveja"', Q('preço da camiseta')?.produto === 'camiseta' && Q('Valor da cerveja ?')?.produto === 'cerveja');
ok('"como está vendendo o sorvete?"', Q('como está vendendo o sorvete?')?.produto === 'sorvete');
ok('nome genérico não vira produto', produtoDa(normaliza('quantos produtos tenho')) === null && Q('quantos produtos tenho?')?.tipo === 'estoque');
ok('cliente pelo nome com maiúscula', clienteDa('o que a Maria Souza costuma comprar?') === 'Maria Souza' && Q('quando o João comprou pela última vez?')?.cliente === 'João');
ok('"quanto o João me deve?" continua conta a receber', Q('quanto o João me deve?')?.tipo === 'a_receber');
ok('busca no singular', variantesDaBusca('camisetas').includes('camiseta') && variantesDaBusca('pães').includes('pão') === false && variantesDaBusca('paes').includes('pao'));

console.log('\nperíodos e parâmetros');
ok('ranking sem período: últimos 30 dias', Q('qual produto mais vendo?').periodo.rotulo === 'nos últimos 30 dias' && Q('qual produto mais vendo?').periodo.de === '2026-09-08');
ok('ranking com período dito', Q('produto mais vendido do mês passado').periodo.de === '2026-09-01');
ok('"top 5"', limiteDa('top 5 produtos') === 5 && Q('top 3 produtos').limite === 3);
ok('ordem por faturamento quando fala em valor', Q('qual produto fatura mais?').ordem === 'faturamento' && Q('qual produto mais vendo?').ordem === 'quantidade');
ok('menos vendidos em ordem crescente', Q('o que menos vende?').crescente === true);
ok('"dia da semana" não vira "esta semana"', Q('qual o melhor dia da semana?').periodo.rotulo === 'nos últimos 90 dias');
ok('comparativo: o mês passado é a comparação, não o período', Q('vendi mais que o mês passado?').periodo.rotulo === 'este mês');
ok('"trimestre", "ano passado", "desde sempre"', Q('produto mais vendido no trimestre').periodo.de === '2026-08-01' && Q('quanto vendi ano passado?').periodo.de === '2025-01-01' && Q('produto mais vendido desde sempre').periodo.de === '2000-01-01');

console.log('\nno WhatsApp (parser)');
const P = (t) => interpreta(t, HOJE);
ok('"qual produto preciso repor?" é pergunta, não o relatório de estoque', P('qual produto preciso repor?').intencao === 'pergunta' && P('qual produto preciso repor?').pergunta.tipo === 'repor', JSON.stringify(P('qual produto preciso repor?')));
ok('"produtos mais vendidos" sem interrogação', P('produtos mais vendidos').pergunta?.tipo === 'produtos_ranking');
ok('"estoque" sozinho continua relatório', P('estoque').intencao !== 'pergunta' || P('estoque').pergunta === null);
ok('"vendi 3 camisetas pro João" continua venda', P('vendi 3 camisetas pro João').intencao === 'venda');
ok('"chegaram 20 camisetas" continua entrada de estoque', P('chegaram 20 camisetas').intencao === 'entrada_estoque');
ok('"estoque da camiseta é 30" continua contagem', P('estoque da camiseta é 30').intencao !== 'pergunta');
ok('afirmação não é pergunta', !ehPergunta('vendi 500 pro João'));

console.log('\nnão entendi que ajuda');
ok('o que não é da empresa: null', Q('qual a cor do céu?') === null && Q('qual a previsão do tempo?') === null);
ok('exemplos do assunto da frase', exemplosPara('produto xyz blabla').some((e) => /produto/i.test(e)));
ok('texto com exemplos', /Experimente perguntar assim/.test(textoNaoEntendi('cliente abc')) && /clientes/i.test(textoNaoEntendi('cliente abc')));

console.log('\nanalista: cobre o sistema');
const dono = acessoDoPerfil({ titular: true });
const nomes = ferramentasPara({ plano: { ...PLANOS.crm, codigo: 'crm' }, acesso: dono }).map((f) => f.nome);
ok('dono no CRM tem as ferramentas novas', ['compras', 'equipe_vendas', 'orcamentos', 'funil', 'notas_fiscais', 'contratos', 'fornecedores', 'estoque_lojas', 'ajuda'].every((n) => nomes.includes(n)), nomes);
const ess = ferramentasPara({ plano: { ...PLANOS.essencial, codigo: 'essencial' }, acesso: dono }).map((f) => f.nome);
ok('Essencial sem compras, fiscal, contratos e funil; com orçamentos, equipe e ajuda', !ess.includes('compras') && !ess.includes('notas_fiscais') && !ess.includes('contratos') && !ess.includes('funil') && ess.includes('orcamentos') && ess.includes('equipe_vendas') && ess.includes('ajuda'), ess);
const vend = ferramentasPara({ plano: { ...PLANOS.crm, codigo: 'crm' }, acesso: acessoDoPerfil({ cargo: 'vendedor' }) }).map((f) => f.nome);
ok('vendedor: orçamentos próprios sim, contratos e fornecedores não', vend.includes('orcamentos') && !vend.includes('contratos') && !vend.includes('fornecedores'), vend);
const f = funcionalidades({ ...PLANOS.essencial, codigo: 'essencial' });
ok('o analista sabe o que o plano tem e o que não tem', /Orçamento/.test(f.tem) && /PDV/.test(f.falta) && /CRM/.test(f.falta));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
