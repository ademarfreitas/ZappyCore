/**
 * Os achados do teste exploratório (~380 mensagens pelo webhook), cada um
 * virado em teste para não voltar. Sem banco.
 */
import { interpreta, completa, perguntaDoQueFalta, respostaDaForma } from '../src/parser.js';
import { qualPergunta } from '../src/perguntas.js';
import { responde as passo } from '../src/conversa.js';
import { textoDaFixa, textoDasFixas } from '../src/fixas.js';
import { foraDoPadrao } from '../src/operacoes.js';
import { achaQuantidade } from '../src/numero.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = '2026-09-22';
const P = (t) => interpreta(t, HOJE);
const J = (x) => JSON.stringify(x);

console.log('\n1 · conta fixa ("aluguel todo dia 10") é todo mês, não uma conta só');
for (const [f, esperado] of [
  ['aluguel de 1200 vence todo dia 10', { valor: 1200, dia: 10, descricao: 'aluguel', categoria: 'estrutura' }],
  ['tenho que pagar 1200 de aluguel todo dia 10', { valor: 1200, dia: 10, descricao: 'aluguel' }],
  ['conta fixa: internet 99,90 todo dia 5', { valor: 99.9, dia: 5, descricao: 'internet' }],
  ['salário da ajudante 1500 todo dia 5', { valor: 1500, dia: 5, categoria: 'pessoal_neg' }],
  ['aluguel 1200 dia 10 de cada mês', { valor: 1200, dia: 10 }],
  ['aluguel da Imobiliária Centro 1500 todo dia 8', { valor: 1500, dia: 8, fornecedor: 'Imobiliária Centro' }],
  ['recebo 800 do Carlos todo dia 5', { valor: 800, dia: 5, tipo: 'entrada', cliente: 'Carlos' }],
]) {
  const r = P(f);
  confere(`"${f}"`, r.intencao === 'fixa' && Object.entries(esperado).every(([k, v]) => r[k] === v) && !r.faltando.length, J(r));
}
{
  const r = P('paguei 1200 de aluguel todo mês dia 10');
  confere('"paguei … todo mês" é fixa E a deste mês já paga', r.intencao === 'fixa' && r.jaPagou === true, J(r));
  const s = P('mensalidade do software 89 todo mês');
  confere('sem o dia: pergunta', s.intencao === 'fixa' && s.faltando[0] === 'dia_mes' && /Que dia do mês/.test(perguntaDoQueFalta(s)), J(s));
  confere('"dia 12" completa', completa(s, 'dia 12').dia === 12 && !completa(s, 'dia 12').faltando.length);
  confere('"12" sozinho também', completa(s, '12').dia === 12);
  confere('dia 40 não vale', completa(s, 'dia 40').faltando[0] === 'dia_mes');
}
confere('"contas fixas" lista', P('contas fixas').intencao === 'fixas');
confere('"cancelar conta fixa do aluguel" encerra', P('cancelar conta fixa do aluguel').intencao === 'fixa_fim' && P('cancelar conta fixa do aluguel').descricao === 'aluguel');
confere('"não pago mais aluguel" encerra', P('não pago mais aluguel').intencao === 'fixa_fim');
confere('"relatório mensal" não é conta fixa', P('relatório mensal').intencao !== 'fixa');
confere('"se eu contratar alguém por 4 mil por mês" continua simulação', P('se eu contratar alguém por 4 mil por mês').intencao === 'simulacao');
{
  const t = textoDaFixa({ valor: 1200, dia: 10, tipo: 'saida', descricao: 'aluguel', proximas: ['2026-10-10', '2026-11-10'], pagaHoje: null });
  confere('a resposta diz o dia, as próximas e como pagar', /todo dia 10/.test(t) && /10\/10, 10\/11/.test(t) && /paguei 1200 de aluguel/.test(t), t);
  confere('a lista soma o que sai por mês', /Saem por mês: \*R\$ 1\.299,90\*/.test(textoDasFixas([{ valor: 1200, dia: 10, tipo: 'saida', descricao: 'aluguel' }, { valor: 99.9, dia: 5, tipo: 'saida', descricao: 'internet' }])));
}

console.log('\n⚠ "cancelar conta …" não pode virar "apagar todos os meus dados"');
confere('"cancelar conta fixa" não é apagar dados', P('cancelar conta fixa do aluguel').intencao !== 'apagar_dados');
confere('"cancelar conta de luz" não é apagar dados', P('cancelar conta de luz').intencao !== 'apagar_dados');
confere('"cancelar minha conta" continua sendo', P('cancelar minha conta').intencao === 'apagar_dados');
confere('"encerrar conta" continua sendo', P('encerrar conta').intencao === 'apagar_dados');

console.log('\n4 · "paguei … dia 10" é PAGO, não conta em aberto');
{
  const r = P('paguei 1200 de aluguel dia 10');
  confere('sem vencimento, com a data do pagamento', r.diaVencimento === null && r.dataPagamento === '2026-09-10', J(r));
  confere('dia que ainda não chegou: pago hoje', P('paguei 300 de luz dia 25').dataPagamento === null && P('paguei 300 de luz dia 25').diaVencimento === null);
  confere('parcelado continua em aberto', P('paguei 900 em 3x dia 10').diaVencimento === 10 && P('paguei 900 em 3x dia 10').parcelas === 3);
}

console.log('\n5 · "2 mil" é dinheiro');
confere('"vendi 2 mil pro Carlos Ribeiro" = R$ 2.000', P('vendi 2 mil pro Carlos Ribeiro').valor === 2000 && !P('vendi 2 mil pro Carlos Ribeiro').quantidade);
confere('"vendi 5 mil pro João"', P('vendi 5 mil pro João').valor === 5000);
confere('"mil" não é produto', achaQuantidade('vendi 2 mil pro João') === null);
confere('valor acima de R$ 10 milhões é recusado', typeof P('paguei 99999999 de luz').recusa === 'string');

console.log('\n6 · o "habitual" não pode ser puxado pelas parcelas');
confere('R$ 1.000 depois de vendas de 500 não pede confirmação', foraDoPadrao(1000, [500, 1200.5, 300, 800, 500, 700]) === null);
confere('10× o habitual continua pedindo', !!foraDoPadrao(8000, [500, 600, 700, 500, 650]));

console.log('\n8 · venda com cliente pergunta se já recebeu (não supõe 30 dias)');
{
  const r = P('vendi 500 pro João');
  confere('pergunta a forma', r.faltando[0] === 'forma' && /João já te pagou os R\$ 500,00 ou vai pagar depois\?/.test(perguntaDoQueFalta(r)), perguntaDoQueFalta(r));
  confere('"no pix" não pergunta', P('vendi 500 pro João no pix').aVista === true && !P('vendi 500 pro João no pix').faltando.length);
  confere('"fiado" pergunta a data', P('vendi 500 pro João fiado').faltando[0] === 'vencimento');
  confere('"fiado dia 10" não pergunta', !P('vendi 500 pro João fiado dia 10').faltando.length);
  confere('"dia 30" já é a prazo', !P('vendi 500 pro João dia 30').faltando.length);
  confere('"em 3x" já é a prazo', !P('vendi 900 pro João em 3x').faltando.length);
  confere('sem cliente é à vista, sem pergunta', !P('vendi 300').faltando.length);
  confere('botão "Recebi na hora"', completa(r, '__forma_vista').aVista === true && !completa(r, '__forma_vista').faltando.length);
  confere('"recebi na hora" escrito', respostaDaForma('recebi na hora') === 'vista');
  const depois = completa({ ...r, hoje: HOJE }, 'vai pagar depois');
  confere('"vai pagar depois" pergunta quando', depois.faltando[0] === 'vencimento' && /recebimento de R\$ 500,00 de João/.test(perguntaDoQueFalta(depois)), perguntaDoQueFalta(depois));
  confere('"15/10" (futuro) completa', completa(depois, '15/10').vencimentoEm === '2026-10-15');
  confere('produto sem preço: depois do preço, pergunta a forma', J(completa(P('vendi 3 camisetas pro Zé'), '50 cada').faltando) === '["forma"]');
}

console.log('\n10 · "quanto o João me deve?" é só do João');
confere('com maiúscula', J(qualPergunta('quanto o João me deve?', HOJE)) === J({ tipo: 'a_receber', cliente: 'João' }));
confere('em minúscula', qualPergunta('quanto o joão me deve?', HOJE)?.cliente === 'joão');
confere('"quanto a Maria Souza deve?"', qualPergunta('quanto a Maria Souza deve?', HOJE)?.cliente === 'Maria Souza');
confere('"o Pedro me deve quanto?"', qualPergunta('o Pedro me deve quanto?', HOJE)?.cliente === 'Pedro');
confere('"quanto me devem?" continua o total', qualPergunta('quanto me devem?', HOJE)?.tipo === 'vencido_total');
confere('"quanto o pessoal me deve" não é cliente', !qualPergunta('quanto o pessoal me deve', HOJE)?.cliente);

console.log('\n13 · "cobrei 250 do Pedro"');
confere('o cliente é o Pedro', P('cobrei 250 do Pedro').cliente === 'Pedro');

console.log('\ntextos e detalhes');
confere('"material de escritório" inteiro', P('comprei material de escritório por 450').descricao === 'material de escritório');
confere('"caixas de papel", sem "a cada"', P('comprei 10 caixas de papel a 15 cada').descricao === 'caixas de papel');
confere('"pro contador" não é fornecedor', P('paguei 400 pro contador').fornecedor === null && P('paguei 400 pro contador').descricao === 'contador');
confere('"se eu contratar alguém" (sem valor) é simulação que pede o valor', P('se eu contratar alguém').intencao === 'simulacao' && P('se eu contratar alguém').cenario === null);
{
  const cad = (t) => {
    let e = { passo: 'tipo_negocio', conta: { negocioTipo: null } };
    return passo(e, { tipo: 'texto', texto: t }).estado;
  };
  confere('cadastro: "Os dois" digitado vale', cad('Os dois').conta.negocioTipo === 'ambos');
  confere('cadastro: "sei lá" continua perguntando', cad('sei lá').passo === 'tipo_negocio');
  const mei = passo({ passo: 'mei', conta: {} }, { tipo: 'texto', texto: 'Sou MEI' }).estado;
  confere('cadastro: "Sou MEI" digitado vale', mei.conta.mei === true);
  const nsei = passo({ passo: 'mei', conta: {} }, { tipo: 'texto', texto: 'não sei' }).estado;
  confere('cadastro: "não sei" não vira "não sou"', nsei.conta.mei === null);
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
