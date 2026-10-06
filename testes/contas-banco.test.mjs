/**
 * Contas a pagar, fornecedores e pagamento contra o banco de verdade, numa
 * casa descartável. A regra central: pagar uma conta que já estava anotada
 * BAIXA a conta — nunca lança um gasto novo em cima (a saída contaria duas
 * vezes, e o fornecedor continuaria "devendo").
 */
import { consulta, fecha } from '../src/banco.js';
import { registraGasto, registraVenda, pagaContaAberta, cadastraNome, confirmaGasto } from '../src/registro.js';
import { novaOperacao, gravaOperacao, desfazOperacao } from '../src/operacoes.js';
import { relFornecedores, relPagar } from '../src/relatorios.js';
import { respondePergunta } from '../src/perguntas-dados.js';
import { qualPergunta } from '../src/perguntas.js';
import { interpreta } from '../src/parser.js';
import { textoFornecedores } from '../src/relatorios-texto.js';
import { paginaRelatorio, csvDoRelatorio } from '../src/html-relatorios.js';
import { hoje } from '../src/data.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = hoje();
let casa;
const n = async (sql, p = [casa]) => Number((await consulta(sql, p)).rows[0].n);
const P = (t) => interpreta(t, HOJE);
const aberto = (nome) => n(
  `SELECT COALESCE(SUM(m.valor - m.valor_baixado), 0) n FROM movimento m JOIN fornecedor f ON f.id = m.fornecedor_id
    WHERE m.casa_id = $1 AND lower(f.nome) = lower($2) AND m.tipo = 'saida' AND m.situacao = 'pendente'`, [casa, nome]);

/** Como o servidor: com operação no diário. */
async function lanca(fn, r, acao, efeitosDe = () => ({})) {
  const id = novaOperacao();
  const x = await fn(casa, { ...r, operacaoId: id }, HOJE);
  if (x) await gravaOperacao({ id, casaId: casa, origem: 'texto', acao, interpretacao: r, efeitos: efeitosDe(x) });
  return { id, x };
}
const paga = (frase) => {
  const r = P(frase);
  return lanca((c, rr, h) => pagaContaAberta(c, rr, h, { soValorExato: !r.pagaConta }), r, 'pagamento', (x) => ({ antes: x.antes }));
};

try {
  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal)
     VALUES ('Contas','Teste Contas','ambos',true,false) RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);

  console.log('\ncadastro de fornecedor');
  const c1 = await cadastraNome(casa, 'fornecedor', 'Distribuidora Silva');
  confere('cadastra', c1.novo && c1.nome === 'Distribuidora Silva');
  const c2 = await cadastraNome(casa, 'fornecedor', 'distribuidora silva');
  confere('o mesmo nome (outra caixa) não duplica', !c2.novo && await n('SELECT count(*) n FROM fornecedor WHERE casa_id=$1') === 1);
  await cadastraNome(casa, 'fornecedor', 'Papelaria Luz');
  const r0 = await relFornecedores(casa, HOJE);
  confere('fornecedor sem lançamento aparece no relatório, devendo zero', r0.linhas.length === 2 && r0.linhas.every((l) => l.aberto === 0));

  console.log('\nconta a pagar vira conta a pagar (e não estoque)');
  const g1 = await lanca(registraGasto, P('comprei 2000 de mercadoria da Distribuidora Silva pra pagar dia 28'), 'gasto');
  confere('fica em aberto, com vencimento', await n("SELECT count(*) n FROM movimento WHERE casa_id=$1 AND situacao='pendente' AND tipo='saida'") === 1 && !g1.x.aVista);
  confere('não oferece estoque', !g1.x.produtoNovo && !/estoque/i.test(confirmaGasto(g1.x)), confirmaGasto(g1.x));
  confere('diz quanto deve ao fornecedor', g1.x.deveAoFornecedor === 2000);
  const g2 = await lanca(registraGasto, { ...P('tenho que pagar 500 pra Distribuidora Silva dia 5') }, 'gasto');
  confere('segunda conta: agora deve 2.500', g2.x.deveAoFornecedor === 2500 && await aberto('Distribuidora Silva') === 2500);
  const aluguel = await lanca(registraGasto, P('paguei 1200 aluguel dia 5'), 'gasto');
  confere('"paguei 1200 aluguel dia 5" grava R$ 1.200 sem produto', aluguel.x.total === 1200 && !aluguel.x.produtoNovo && !aluguel.x.estoque);
  const luz = await lanca(registraGasto, P('conta de luz 180 vence dia 10'), 'gasto');
  confere('conta sem fornecedor fica em aberto', !luz.x.aVista && luz.x.partes[0].valor === 180);

  console.log('\npagar baixa a conta, não lança gasto novo');
  const antesSaidas = await n("SELECT count(*) n FROM movimento WHERE casa_id=$1 AND tipo='saida'");
  const p1 = await paga('paguei 500 pra Distribuidora Silva');
  confere('baixa a conta de valor exato (500), não a mais antiga', p1.x && p1.x.quitadas === 1 && p1.x.aindaDeve === 2000, JSON.stringify(p1.x));
  confere('não criou movimento novo', await n("SELECT count(*) n FROM movimento WHERE casa_id=$1 AND tipo='saida'") === antesSaidas);
  const p2 = await paga('paguei 800 pra Distribuidora Silva');
  confere('valor que não bate: pagamento parcial da mais antiga', p2.x && p2.x.quitadas === 0 && p2.x.aindaDeve === 1200, JSON.stringify(p2.x));
  const p3 = await paga('paguei 1500 pra Distribuidora Silva');
  confere('pagou a mais: quita e o excedente vira gasto pago', p3.x && p3.x.aindaDeve === 0 && p3.x.excedente === 300, JSON.stringify(p3.x));
  confere('o excedente saiu do caixa (gasto baixado de 300)', await n("SELECT count(*) n FROM movimento WHERE casa_id=$1 AND tipo='saida' AND situacao='baixado' AND valor=300 AND operacao_id=$2", [casa, p3.id]) === 1);
  confere('não deve mais nada', await aberto('Distribuidora Silva') === 0);
  const p4 = await paga('paguei 100 pra Distribuidora Silva');
  confere('sem conta em aberto: não é pagamento (vira gasto novo)', p4.x === null);

  console.log('\nconta sem fornecedor');
  const semDesc = await paga('paguei 180 de internet');
  confere('outra descrição, outra categoria: não baixa a luz', semDesc.x === null);
  const pl = await paga('paguei 180 de luz');
  confere('"paguei 180 de luz" baixa a "conta de luz"', pl.x && pl.x.quitadas === 1 && /luz/.test(pl.x.conta ?? ''), JSON.stringify(pl.x));

  console.log('\ncom descrição e fornecedor: só baixa se o valor bater');
  await lanca(registraGasto, P('tenho que pagar 500 pra Transportadora Rápida dia 20'), 'gasto');
  const fr = await paga('paguei 300 de frete pra Transportadora Rápida');
  confere('frete de 300 com conta de 500: é outro gasto', fr.x === null);
  const fr2 = await paga('paguei 500 de frete pra Transportadora Rápida');
  confere('frete de 500 com conta de 500: é o pagamento', fr2.x && fr2.x.quitadas === 1);

  console.log('\ndesfazer o pagamento');
  const dPag = await desfazOperacao(casa, p3.id);
  confere('desfaz', dPag.ok);
  confere('a conta volta a dever e o excedente some', await aberto('Distribuidora Silva') === 1200
    && await n("SELECT count(*) n FROM movimento WHERE casa_id=$1 AND operacao_id=$2", [casa, p3.id]) === 0);
  const dConta = await desfazOperacao(casa, g1.id);
  confere('não desfaz a conta que já tem pagamento em cima', !dConta.ok && dConta.motivo === 'depende');

  console.log('\nquanto devo a cada um');
  const pergunta = qualPergunta('quanto devo pra Distribuidora Silva?', HOJE);
  const resp = await respondePergunta(casa, pergunta, HOJE);
  confere('responde com o que está em aberto', /Você deve R\$ 1\.200,00 para Distribuidora Silva/.test(resp), resp);
  const parecido = await respondePergunta(casa, qualPergunta('quanto devo pra Distribuidora?', HOJE), HOJE);
  confere('nome parecido e único também acha', /Distribuidora Silva/.test(parecido), parecido);
  const nao = await respondePergunta(casa, qualPergunta('quanto devo pra Ninguém Ltda?', HOJE), HOJE);
  confere('fornecedor que não existe: diz, não inventa', /Não tenho fornecedor chamado/.test(nao), nao);
  const todos = await respondePergunta(casa, qualPergunta('quanto devo para cada fornecedor?', HOJE), HOJE);
  const sqlTotal = await n("SELECT COALESCE(SUM(valor - valor_baixado),0) n FROM movimento WHERE casa_id=$1 AND tipo='saida' AND situacao='pendente'");
  confere('a lista soma o mesmo que o banco', todos.includes(`R$ ${sqlTotal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`), `${sqlTotal}\n${todos}`);

  console.log('\nrelatório de fornecedores');
  const rf = await relFornecedores(casa, HOJE);
  const pagar = await relPagar(casa, HOJE);
  confere('total devido = contas a pagar com fornecedor + sem fornecedor', Math.abs(rf.total.aberto + rf.semFornecedor.aberto - pagar.total.aberto) < 0.01, `${rf.total.aberto} + ${rf.semFornecedor.aberto} vs ${pagar.total.aberto}`);
  confere('quem deve vem primeiro', rf.linhas[0].nome === 'Distribuidora Silva' && rf.linhas[0].aberto === 1200);
  confere('pago no período conta o que foi quitado', rf.total.pago >= 500);
  const txt = textoFornecedores(rf);
  const html = paginaRelatorio({ dono: { nome: 'T', negocio: 'Teste' }, qual: 'fornecedores', dados: rf, codigo: 'mes', form: 'x'.repeat(32) });
  const csv = csvDoRelatorio('fornecedores', rf);
  confere('WhatsApp, site e planilha sem undefined/NaN', ![txt, html, csv].some((t) => /undefined|NaN/.test(t)));
  confere('o site tem o formulário de cadastro com token', /action="\/fornecedores"/.test(html) && /name="form" value="x{32}"/.test(html));
  confere('a planilha tem uma linha por fornecedor', csv.trim().split('\r\n').length === rf.linhas.length + 1);

  console.log('\nconta a receber');
  const cr = await registraVenda(casa, { ...P('tenho a receber 1200 da Maria'), semData: true, faltando: [] }, HOJE);
  confere('"não sei" vence hoje, não em 30 dias', cr.partes[0].vencimento === HOJE && cr.aReceber);

  await consulta('DELETE FROM casa WHERE id=$1', [casa]);
  casa = null;
} catch (e) {
  confere('a suíte quebrou', false, `${e.message}\n${e.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id=$1', [casa]);
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
