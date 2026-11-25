import { interpreta, completa, perguntaDoQueFalta, categoriaDoGasto } from '../src/parser.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

console.log('\ncomandos');
confere('"painel"', interpreta('painel').intencao === 'painel');
confere('"Relatório" com maiúscula e acento', interpreta('Relatório').intencao === 'relatorio');
confere('"como estou?"', interpreta('como estou?').intencao === 'relatorio');
confere('"fechar o dia"', interpreta('fechar o dia').intencao === 'relatorio');

console.log('\nvenda com valor direto');
{
  const r = interpreta('vendi 500 pro João');
  confere('é venda', r.intencao === 'venda');
  confere('valor 500', r.valor === 500, String(r.valor));
  confere('cliente João', r.cliente === 'João', r.cliente);
  // com cliente e sem dizer como pagou: pergunta (antes supunha 30 dias)
  confere('pergunta se já recebeu', r.faltando[0] === 'forma', JSON.stringify(r.faltando));
  confere('"no pix" não pergunta', interpreta('vendi 500 pro João no pix').faltando.length === 0);
}
confere('"para o Carlos" tira o artigo',
  interpreta('vendi 800 para o Carlos').cliente === 'Carlos');
confere('nome composto', interpreta('vendi 800 para Maria Souza').cliente === 'Maria Souza');

console.log('\nnomes com "do", "da", "de" — nome de negócio brasileiro');
for (const [frase, esperado] of [
  ['vendi 2400 pra Loja do Bairro', 'Loja do Bairro'],
  ['vendi 760 pro Salão da Rita', 'Salão da Rita'],
  ['vendi 300 pra Casa de Carnes Boi Bom', 'Casa de Carnes Boi Bom'],
  ['vendi 100 pro Carlos e Filhos', 'Carlos e Filhos'],
  ['vendi 620 pro Restaurante Bom Prato', 'Restaurante Bom Prato'],
]) {
  const c = interpreta(frase).cliente;
  confere(`"${esperado}"`, c === esperado, `veio "${c}"`);
}
confere('mas "de" solto ainda encerra o nome',
  interpreta('vendi 500 pro João de bicicleta').cliente === 'João',
  interpreta('vendi 500 pro João de bicicleta').cliente);
confere('e o nome não termina em ligação',
  !/\s(do|da|de)$/.test(interpreta('vendi 500 pra Loja do 123').cliente ?? ''));
confere('venda sem cliente é à vista', interpreta('vendi 300').cliente === null);

console.log('\na frase que você mandou');
{
  const r = interpreta('Vendi 500 cervejas longneck para o João');
  confere('entende que 500 é quantidade, não valor', r.quantidade === 500 && r.valor === null,
    `qtd=${r.quantidade} valor=${r.valor}`);
  confere('pega o produto', r.produto === 'cervejas longneck', r.produto);
  confere('pega o cliente', r.cliente === 'João', r.cliente);
  confere('sabe que falta o preço', r.faltando[0] === 'precoUnitario');
  confere('e pergunta certo',
    perguntaDoQueFalta(r) === 'Por quanto você vendeu cada cervejas longneck?',
    perguntaDoQueFalta(r));

  const pronto = completa(r, '10 reais cada Heineken');
  confere('junta a resposta com a pergunta', pronto.precoUnitario === 10, String(pronto.precoUnitario));
  confere('e calcula o total', pronto.valor === 5000, String(pronto.valor));
  confere('e depois pergunta se o João já pagou', JSON.stringify(pronto.faltando) === '["forma"]', JSON.stringify(pronto.faltando));
}

console.log('\nvenda com preço por unidade na mesma frase');
{
  const r = interpreta('vendi 5 camisetas para Maria a 110 cada');
  confere('quantidade 5', r.quantidade === 5);
  confere('preço unitário 110', r.precoUnitario === 110, String(r.precoUnitario));
  confere('total 550', r.valor === 550, String(r.valor));
  confere('cliente Maria', r.cliente === 'Maria', r.cliente);
}
confere('"por 10 cada" também vale',
  interpreta('vendi 20 bolos pro Pedro por 10 cada').valor === 200);

console.log('\nparcelas e vencimento');
{
  const r = interpreta('vendi 900 pro Carlos em 3x');
  confere('lê 3 parcelas', r.parcelas === 3);
  confere('e o valor continua 900', r.valor === 900, String(r.valor));
}
{
  const r = interpreta('vendi 500 pra Ana dia 10');
  confere('lê o dia de vencimento', r.diaVencimento === 10);
  confere('e não confunde com valor', r.valor === 500, String(r.valor));
}

console.log('\ngasto');
{
  const r = interpreta('paguei 120 de material');
  confere('é gasto', r.intencao === 'gasto');
  confere('valor 120', r.valor === 120);
  confere('descrição material', r.descricao === 'material', r.descricao);
}
{
  const r = interpreta('paguei 500 de material para Carlos');
  confere('pega o fornecedor', r.fornecedor === 'Carlos', r.fornecedor);
  confere('e a descrição não leva o fornecedor junto', r.descricao === 'material', r.descricao);
}
confere('"gastei 80 no mercado"', interpreta('gastei 80 no mercado').descricao === 'mercado');
{
  const r = interpreta('paguei o aluguel');
  confere('gasto sem valor sabe que falta', r.faltando[0] === 'valor');
  confere('e pergunta quanto foi', perguntaDoQueFalta(r) === 'Quanto foi?');
  confere('a resposta completa', completa(r, '1.200,50').valor === 1200.5);
}

console.log('\nrecebimento');
{
  const r = interpreta('o João me pagou 300');
  confere('é recebimento', r.intencao === 'recebimento');
  confere('valor 300', r.valor === 300);
  confere('cliente João', r.cliente === 'João', r.cliente);
}
confere('"recebi 200 do Carlos"', interpreta('recebi 200 do Carlos').cliente === 'Carlos');
confere('recebimento não vira venda', interpreta('recebi 200 do Carlos').intencao === 'recebimento');

console.log('\no que ele NÃO entende — e assume isso');
confere('frase solta é desconhecida', interpreta('bom dia').intencao === 'desconhecido');
confere('pergunta que não sei responder não vira lançamento nem chute', interpreta('Qual a previsão do tempo ?').intencao === 'pergunta' && interpreta('Qual a previsão do tempo ?').pergunta === null);
// "valor da cerveja?" agora é a ficha do produto (preço, estoque, vendas), não um lançamento
confere('"Valor da cerveja ?" é pergunta sobre o produto', interpreta('Valor da cerveja ?').intencao === 'pergunta' && interpreta('Valor da cerveja ?').pergunta?.tipo === 'produto' && interpreta('Valor da cerveja ?').pergunta?.produto === 'cerveja');
confere('vazio não quebra', interpreta('').intencao === 'desconhecido');
confere('nulo não quebra', interpreta(null).intencao === 'desconhecido');

console.log('\ncompletar sem resposta válida não avança');
{
  const r = interpreta('vendi 500 cervejas pro João');
  const tentou = completa(r, 'não sei');
  confere('resposta sem número mantém a pendência', tentou.faltando[0] === 'precoUnitario');
  confere('e não inventa valor', tentou.valor === null);
}

console.log('\npara onde foi o dinheiro — a categoria do gasto');
{
  // Sem isto, todo gasto cai em "outros" e o painel não consegue separar o que
  // é custo do que é conta fixa. Foi exatamente o bug que o painel escondeu.
  const casos = [
    ['comprei 800 de mercadoria', 'mercadoria'],
    ['paguei 300 de insumo', 'mercadoria'],
    ['paguei 1200 de aluguel', 'estrutura'],
    ['paguei 180 de energia', 'estrutura'],
    ['paguei 90 de internet', 'estrutura'],
    ['paguei 400 do contador', 'servico_terceiro'],
    ['paguei 1500 de salário', 'pessoal_neg'],
    ['paguei 250 de imposto', 'impostos'],
    ['paguei 60 do DAS', 'impostos'],
    ['paguei 200 de gasolina', 'transporte_neg'],
    ['paguei 150 de frete', 'transporte_neg'],
    ['paguei 100 de anúncio', 'marketing'],
    ['paguei 70 de qualquer coisa', 'outros_neg'],
  ];
  for (const [frase, esperado] of casos) {
    confere(`"${frase}" → ${esperado}`, categoriaDoGasto(frase) === esperado, categoriaDoGasto(frase));
  }
  confere('o gasto interpretado já sai com a categoria',
    interpreta('paguei 1200 de aluguel').categoria === 'estrutura');
  confere('as categorias não colapsam numa só',
    new Set(casos.map(([f]) => categoriaDoGasto(f))).size >= 7);
}

console.log('\nsaldo do caixa informado pelo dono');
confere('"meu caixa tem 5000"', interpreta('meu caixa tem 5000').intencao === 'caixa' && interpreta('meu caixa tem 5000').valor === 5000);
confere('"saldo 3.200,50"', interpreta('saldo 3.200,50').valor === 3200.5);
confere('"tenho 1500 no banco"', interpreta('tenho 1500 no banco').intencao === 'caixa');
confere('cheque especial é saldo negativo', interpreta('saldo do caixa é -300').valor === -300);
confere('"caixa" sozinho pergunta quanto', perguntaDoQueFalta(interpreta('caixa')) === 'Quanto tem no caixa hoje?');
confere('"paguei 300 do caixa" continua sendo gasto', interpreta('paguei 300 do caixa').intencao === 'gasto');
confere('"recebi 200 no caixa" continua sendo recebimento', interpreta('recebi 200 no caixa').intencao === 'recebimento');

console.log('\nestoque');
{
  const e = interpreta('chegaram 50 camisetas');
  confere('"chegaram 50 camisetas" é entrada de estoque', e.intencao === 'entrada_estoque' && e.quantidade === 50 && e.produto === 'camisetas');
  confere('"entrada de 30 camisetas a 20 cada" traz o custo', interpreta('entrada de 30 camisetas a 20 cada').custoUnitario === 20);
  confere('"+20 bonés"', interpreta('+20 bonés').quantidade === 20);
  confere('"chegaram camisetas" pergunta quantas', interpreta('chegaram camisetas').faltando[0] === 'quantidade');
  // "chegou" serve para dinheiro e para mercadoria
  for (const f of ['chegou 300 do João', 'chegou o pix de 300 do João', 'chegou R$ 300 do Carlos', 'entrada de 500 do João']) {
    confere(`"${f}" é dinheiro, não estoque`, interpreta(f).intencao === 'recebimento', interpreta(f).intencao);
  }
  const c = interpreta('cadastrar produto camiseta preço 50 custo 20 mínimo 10');
  confere('cadastro lê nome, preço, custo e mínimo', c.intencao === 'produto' && c.nome === 'camiseta' && c.preco === 50 && c.custo === 20 && c.minimo === 10);
  confere('"contei 42 camisetas" é contagem', interpreta('contei 42 camisetas').intencao === 'contagem');
  confere('"mínimo de camiseta 10"', interpreta('mínimo de camiseta 10').quantidade === 10);
  confere('"2 pães de queijo" é um produto só', interpreta('vendi 2 pães de queijo a 5 cada').produto === 'pães de queijo');
  confere('"3 kits de 50" é R$ 50 cada', interpreta('vendi 3 kits de 50').valor === 150);
  confere('"3 kits por 150" é o total', interpreta('vendi 3 kits por 150').valor === 150);
  confere('"comprei 50 camisetas a 20 cada" custa R$ 1.000', interpreta('comprei 50 camisetas a 20 cada').valor === 1000);
}

console.log('\n"não pagou" é conta atrasada, NUNCA recebimento');
for (const [f, cli, v, dia] of [
  ['João não pagou os R$ 1.500 que venciam dia 10', 'João', 1500, 10],
  ['a Maria não me pagou 300 do dia 5', 'Maria', 300, 5],
  ['Salão da Rita não pagou 760', 'Salão da Rita', 760, null],
  ['Carlos Ribeiro está me devendo 500', 'Carlos Ribeiro', 500, null],
  ['o Zé me deve 200', 'Zé', 200, null],
  ['ainda não recebi do Carlos', 'Carlos', null, null],
]) {
  const r = interpreta(f);
  confere(`"${f}"`, r.intencao === 'nao_pagou' && r.cliente === cli && (r.valor ?? null) === v && (r.diaVencimento ?? null) === dia,
    JSON.stringify({ i: r.intencao, c: r.cliente, v: r.valor, d: r.diaVencimento }));
}
confere('"o João me pagou 300" continua recebimento', interpreta('o João me pagou 300').intencao === 'recebimento');
confere('"chegou 300 do João" continua recebimento', interpreta('chegou 300 do João').intencao === 'recebimento');

console.log('\nplanos');
for (const f of ['planos', 'meu plano', 'Contratar plano', 'assinar']) confere(`"${f}"`, interpreta(f).intencao === 'planos');
for (const f of ['minha assinatura', 'trocar de plano', 'pagar o plano']) confere(`"${f}" → planos`, interpreta(f).intencao === 'planos');
for (const f of ['indicar', 'Indique e ganhe', 'meu link de indicação', 'ganhar um mês grátis']) confere(`"${f}" → indicar`, interpreta(f).intencao === 'indicar');

console.log('\nrelatórios');
confere('"relatórios" mostra o menu', interpreta('relatórios').qual === 'menu');
confere('"Relatorio Cliente"', interpreta('Relatorio Cliente').qual === 'clientes');
confere('"Relatorios Contas a Pagar"', interpreta('Relatorios Contas a Pagar').qual === 'pagar');
confere('"Inadimplentes"', interpreta('Inadimplentes').qual === 'inadimplentes');
confere('"relatório" sozinho continua sendo o resumo', interpreta('relatório').intencao === 'relatorio' && !interpreta('relatório').qual);

console.log('\nvalores que o sistema tem que recusar');
confere('valor absurdo é recusado',
  typeof interpreta('vendi 999999999999').recusa === 'string',
  JSON.stringify(interpreta('vendi 999999999999').recusa));
confere('e a recusa explica o motivo',
  /grande demais/.test(interpreta('vendi 999999999999').recusa ?? ''));

console.log('\ncliente com "pra pagar" na frase');
confere('"pro Salão da Rita pra pagar dia 10": o cliente é o Salão, não "pagar"', interpreta('vendi 760 pro Salão da Rita pra pagar dia 10', '2026-09-01').cliente === 'Salão da Rita');
confere('"pra Maria pra pagar amanhã": Maria', interpreta('vendi 500 pra Maria pra pagar amanhã', '2026-09-01').cliente === 'Maria');
confere('"vendi 300 pra pagar dia 5": sem cliente (e não "pagar")', !interpreta('vendi 300 pra pagar dia 5', '2026-09-01').cliente);

console.log('\ncentavos por extenso');
confere('"vendi 50 reais e 30 centavos" é 50,30 (antes ficava 50)', interpreta('vendi 50 reais e 30 centavos', '2026-09-01').valor === 50.3);
confere('"pro João": cliente continua', interpreta('vendi 50 reais e 30 centavos pro João', '2026-09-01').cliente === 'João');
{
  const g = interpreta('gastei R$ 12 e 5 centavos de pão', '2026-09-01');
  confere('"12 e 5 centavos de pão" é 12,05 e a descrição é "pão"', g.valor === 12.05 && g.descricao === 'pão', JSON.stringify(g));
}
confere('"3 coxinhas por 15 reais e 50 centavos" é 15,50', interpreta('vendi 3 coxinhas por 15 reais e 50 centavos', '2026-09-01').valor === 15.5);
confere('"1.200 reais e 50 centavos" é 1200,50', interpreta('recebi 1.200 reais e 50 centavos do Pedro', '2026-09-01').valor === 1200.5);
confere('"50 e 30 de troco" sem "centavos" continua 50', interpreta('vendi 50 e 30 de troco', '2026-09-01').valor === 50);

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
