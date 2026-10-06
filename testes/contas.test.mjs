/**
 * Contas a pagar e a receber ditas em conversa, sem banco. O bug que abriu
 * esta suíte: "paguei 1200 aluguel dia 5" lia 1200 como QUANTIDADE de
 * "aluguel dia" e oferecia dar entrada no estoque. Conta não é mercadoria.
 */
import { interpreta, completa, perguntaDoQueFalta, qualRelatorio, dataDita } from '../src/parser.js';
import { qualPergunta } from '../src/perguntas.js';
import { confirmaGasto, confirmaPagamento, confirmaCadastro, confirmaVenda } from '../src/registro.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = '2026-09-21';
const P = (t) => interpreta(t, HOJE);
const J = (x) => JSON.stringify(x);

console.log('\nconta não é mercadoria: o número é o valor');
for (const [f, valor] of [
  ['paguei 1200 aluguel dia 5', 1200],
  ['paguei 300 boleto da Distribuidora', 300],
  ['comprei 1500 fiado da Distribuidora', 1500],
  ['paguei 500 conta de agua dia 10', 500],
  ['gasto de 350 fornecedor dia 5', 350],
  ['paguei 500 conta a pagar de energia', 500],
]) {
  const r = P(f);
  confere(`"${f}" → R$ ${valor}, sem produto`, r.intencao === 'gasto' && r.valor === valor && !r.produto && !r.quantidade, J(r));
}
confere('"paguei 2 boletos de 300" = 600, sem estoque', P('paguei 2 boletos de 300').valor === 600 && !P('paguei 2 boletos de 300').produto);
confere('mercadoria continua: "comprei 50 camisetas a 20 cada"', P('comprei 50 camisetas a 20 cada').produto === 'camisetas' && P('comprei 50 camisetas a 20 cada').valor === 1000);
confere('"comprei 3 kits por 150" continua 3 kits', P('comprei 3 kits por 150').quantidade === 3 && P('comprei 3 kits por 150').valor === 150);
confere('"comprei 50 camisetas" pergunta o preço', P('comprei 50 camisetas').faltando[0] === 'precoUnitario');

console.log('\nconta a pagar dita em conversa');
{
  const casos = [
    ['tenho que pagar 300 de luz dia 15', { valor: 300, descricao: 'luz', diaVencimento: 15, categoria: 'estrutura' }],
    ['conta de luz 180 vence dia 10', { valor: 180, descricao: 'conta de luz', diaVencimento: 10 }],
    ['conta a pagar 500 aluguel dia 10', { valor: 500, descricao: 'aluguel', diaVencimento: 10 }],
    ['vou pagar 800 pro Fornecedor X dia 20', { valor: 800, fornecedor: 'Fornecedor X', diaVencimento: 20 }],
    ['boleto de 350 da Enel vence 05/10', { valor: 350, fornecedor: 'Enel', vencimentoEm: '2026-10-05' }],
    ['comprei 2000 de mercadoria da Distribuidora Silva pra pagar dia 30', { valor: 2000, fornecedor: 'Distribuidora Silva', descricao: 'mercadoria', categoria: 'mercadoria', diaVencimento: 30 }],
    ['comprei 800 de mercadoria da Atacadão pra pagar em 30 dias', { valor: 800, fornecedor: 'Atacadão', vencimentoEm: '2026-10-21' }],
    ['a pagar 900 Distribuidora em 3x dia 10', { valor: 900, fornecedor: 'Distribuidora', parcelas: 3 }],
    ['tenho que pagar 450 pra Distribuidora amanhã', { valor: 450, fornecedor: 'Distribuidora', vencimentoEm: '2026-09-22' }],
  ];
  for (const [f, esperado] of casos) {
    const r = P(f);
    const ok = r.intencao === 'gasto' && r.aPagar && Object.entries(esperado).every(([k, v]) => r[k] === v) && !r.faltando.length;
    confere(`"${f}"`, ok, J(r));
  }
}

console.log('\nsem data, pergunta o vencimento (nunca supõe)');
{
  const r = P('devo 1200 pra Distribuidora Silva');
  confere('devo 1200 pra… → conta a pagar que falta o vencimento', r.aPagar && r.fornecedor === 'Distribuidora Silva' && r.faltando[0] === 'vencimento', J(r));
  const q = perguntaDoQueFalta(r);
  confere('a pergunta cita valor e fornecedor', /Quando vence/.test(q) && /1\.200,00/.test(q) && /Distribuidora Silva/.test(q), q);
  confere('"dia 10" completa', completa({ ...r, hoje: HOJE }, 'dia 10').diaVencimento === 10);
  confere('"15/01" em setembro é o janeiro que vem', completa({ ...r, hoje: HOJE }, '15/01').vencimentoEm === '2027-01-15');
  confere('"amanhã" vale', completa({ ...r, hoje: HOJE }, 'amanhã').vencimentoEm === '2026-09-22');
  confere('"não sei" é aceito e marcado', completa({ ...r, hoje: HOJE }, 'não sei').semData === true);
  const c = P('chegou boleto de 450 da Distribuidora');
  confere('"chegou boleto de 450" é conta a pagar, NÃO recebimento', c.intencao === 'gasto' && c.aPagar && c.valor === 450 && c.fornecedor === 'Distribuidora', J(c));
  confere('"chegou a conta de luz de 180" também', P('chegou a conta de luz de 180').aPagar && P('chegou a conta de luz de 180').valor === 180);
  const sem = P('tenho que pagar o fornecedor amanhã');
  confere('sem valor, pergunta quanto', sem.intencao === 'gasto' && sem.faltando[0] === 'valor' && /De quanto/.test(perguntaDoQueFalta(sem)), J(sem));
  confere('completar o valor de conta sem data ainda pede o vencimento', completa({ intencao: 'gasto', aPagar: true, faltando: ['valor'] }, '300').faltando[0] === 'vencimento');
  confere('"chegou 300 do João" continua recebimento', P('chegou 300 do João').intencao === 'recebimento');
}

console.log('\nfornecedor: "pra", "da", "do", com maiúscula');
confere('"da Distribuidora Silva"', P('comprei 800 de mercadoria da Distribuidora Silva').fornecedor === 'Distribuidora Silva');
confere('"Papelaria Luz" é nome, não conta de luz', P('comprei 10 caixas de papel da Papelaria Luz').fornecedor === 'Papelaria Luz' && P('comprei 10 caixas de papel da Papelaria Luz').categoria !== 'estrutura');
confere('"pra pagar" não vira fornecedor', P('comprei 800 em material pra pagar dia 20').fornecedor === null);
confere('"do DAS" é imposto, não fornecedor', P('paguei 60 do DAS').fornecedor === null && P('paguei 60 do DAS').categoria === 'impostos');
confere('"no mercado" (minúscula) não é fornecedor', P('gastei 80 no mercado').fornecedor === null);
confere('o valor não entra no nome', P('paguei o boleto da Distribuidora Silva 450').fornecedor === 'Distribuidora Silva' && P('paguei o boleto da Distribuidora Silva 450').valor === 450);
confere('"para Carlos" continua', P('paguei 500 de material para Carlos').fornecedor === 'Carlos' && P('paguei 500 de material para Carlos').descricao === 'material');

console.log('\npagamento de conta anotada');
confere('"paguei 500 pra Distribuidora Silva" é pagamento de conta', P('paguei 500 pra Distribuidora Silva').pagaConta === true && P('paguei 500 pra Distribuidora Silva').pagou);
confere('"paguei o boleto da Distribuidora" também', P('paguei o boleto da Distribuidora Silva 450').pagaConta === true);
confere('"paguei 300 de frete pra Transportadora" só baixa se o valor bater', P('paguei 300 de frete pra Transportadora').pagaConta === false && P('paguei 300 de frete pra Transportadora').pagou);
confere('comprar não é pagar', !P('comprei 800 de mercadoria da Distribuidora Silva').pagou);

console.log('\nconta a receber dita em conversa');
{
  const r = P('vou receber 500 do João dia 10');
  confere('"vou receber 500 do João dia 10"', r.intencao === 'venda' && r.aReceber && r.valor === 500 && r.cliente === 'João' && r.diaVencimento === 10 && !r.faltando.length, J(r));
  const s = P('João vai me pagar 800 dia 15');
  confere('"João vai me pagar 800 dia 15"', s.aReceber && s.cliente === 'João' && s.valor === 800, J(s));
  const t = P('tenho a receber 1200 da Maria');
  confere('sem data: pergunta o vencimento', t.aReceber && t.cliente === 'Maria' && t.faltando[0] === 'vencimento' && /recebimento/.test(perguntaDoQueFalta(t)), J(t));
  confere('"recebi 5 mil de uma venda" é venda à vista', P('recebi 5 mil de uma venda').intencao === 'venda' && P('recebi 5 mil de uma venda').cliente === null);
}

console.log('\ncadastro de fornecedor e cliente');
confere('"cadastrar fornecedor Distribuidora Silva" não vira produto', P('cadastrar fornecedor Distribuidora Silva').intencao === 'cadastro_fornecedor' && P('cadastrar fornecedor Distribuidora Silva').nome === 'Distribuidora Silva');
confere('"novo cliente Maria Souza"', P('novo cliente Maria Souza').intencao === 'cadastro_cliente' && P('novo cliente Maria Souza').nome === 'Maria Souza');
confere('"cadastrar fornecedor" sem nome pergunta', P('cadastrar fornecedor').faltando[0] === 'nome' && /fornecedor/.test(perguntaDoQueFalta(P('cadastrar fornecedor'))));
confere('"cadastrar camiseta preço 50" continua produto', P('cadastrar camiseta preço 50').intencao === 'produto');
confere('"fornecedores" abre o relatório', qualRelatorio('fornecedores')?.qual === 'fornecedores' && P('fornecedores').intencao === 'relatorio');
confere('"contas a pagar" continua o relatório de contas', P('contas a pagar').intencao === 'relatorio' && P('contas a pagar').qual === 'pagar');

console.log('\nquanto devo a cada um');
confere('"quanto devo pra Distribuidora Silva?"', J(qualPergunta('quanto devo pra Distribuidora Silva?', HOJE)) === J({ tipo: 'a_pagar', fornecedor: 'Distribuidora Silva', periodo: null }));
confere('"quanto tenho a pagar pra Enel?"', qualPergunta('quanto tenho a pagar pra Enel?', HOJE)?.fornecedor === 'Enel');
confere('"quanto devo para Casa de Carnes Boi Bom?" (nome com "de")', qualPergunta('quanto devo para Casa de Carnes Boi Bom?', HOJE)?.fornecedor === 'Casa de Carnes Boi Bom');
confere('"quanto devo para cada fornecedor?"', qualPergunta('quanto devo para cada fornecedor?', HOJE)?.tipo === 'a_pagar_fornecedores');
confere('"a quem eu devo?"', qualPergunta('a quem eu devo?', HOJE)?.tipo === 'a_pagar_fornecedores');
confere('"quanto devo esta semana?" continua por período', qualPergunta('quanto devo esta semana?', HOJE)?.periodo?.rotulo === 'esta semana' && !qualPergunta('quanto devo esta semana?', HOJE).fornecedor);
confere('"quanto gastei com fornecedores este mês?" continua gasto', qualPergunta('quanto gastei com fornecedores este mês?', HOJE)?.tipo === 'fornecedores');

console.log('\nas respostas');
{
  const aPagar = confirmaGasto({ total: 2000, aVista: false, partes: [{ valor: 2000, vencimento: '2026-09-30' }], descricao: 'mercadoria', fornecedor: 'Distribuidora Silva', deveAoFornecedor: 2500 });
  confere('conta a pagar diz que é conta a pagar, vencimento e o total devido', /conta a pagar/.test(aPagar) && /30\/09/.test(aPagar) && /2\.500,00/.test(aPagar), aPagar);
  confere('e ensina a pagar', /paguei 2000 pra Distribuidora Silva/.test(aPagar), aPagar);
  confere('conta a pagar não oferece estoque', !/estoque/i.test(aPagar));
  const pago = confirmaGasto({ total: 120, aVista: true, partes: [{ valor: 120, vencimento: HOJE }], descricao: 'material' });
  confere('gasto pago diz que está pago', /gasto de \*R\$ 120,00\* com material\. Pago\./.test(pago), pago);
  const pg = confirmaPagamento({ pago: 500, quitadas: 1, antes: [{}], fornecedor: 'Distribuidora', aindaDeve: 1500, excedente: 0 });
  confere('pagamento: quanto pagou e quanto ainda deve', /Pago: \*R\$ 500,00\* para Distribuidora/.test(pg) && /ainda deve R\$ 1\.500,00/.test(pg), pg);
  const ex = confirmaPagamento({ pago: 700, quitadas: 1, antes: [{}], fornecedor: 'X', aindaDeve: 0, excedente: 200 });
  confere('pagou a mais: diz que o excedente virou gasto', /200,00/.test(ex) && /gasto pago/.test(ex) && /Não deve mais nada/.test(ex), ex);
  const cad = confirmaCadastro({ novo: true, nome: 'Distribuidora Silva', aberto: 0, tabela: 'fornecedor' });
  confere('cadastro ensina a lançar e a consultar', /Cadastrei o fornecedor/.test(cad) && /quanto devo pra Distribuidora Silva/.test(cad));
  const rec = confirmaVenda({ aReceber: true, total: 500, cliente: 'João', partes: [{ valor: 500, vencimento: '2026-10-10' }], semData: false, referencia: null });
  confere('conta a receber não se chama "venda #"', /conta a receber de \*R\$ 500,00\* de João/.test(rec) && !/venda #/.test(rec), rec);
  for (const t of [aPagar, pago, pg, ex, cad, rec]) confere('sem undefined/NaN', !/undefined|NaN/.test(t), t);
}

console.log('\ndata futura');
confere('"15/10" em setembro, futuro', dataDita('vence 15/10', HOJE, { futuro: true }) === '2026-10-15');
confere('"10/09" (passou há 11 dias) continua este ano', dataDita('venceu 10/09', HOJE, { futuro: true }) === '2026-09-10');
confere('"em 10 dias"', dataDita('pra pagar em 10 dias', HOJE, { futuro: true }) === '2026-10-01');
confere('sem futuro, "15/01" é o janeiro passado (não pagou)', dataDita('15/01', HOJE) === '2026-01-15');

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
