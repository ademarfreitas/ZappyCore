/**
 * Diário, desfazer, corrigir e "Pergunte à sua empresa" contra o banco de
 * verdade, numa casa descartável. As respostas são conferidas com SQL feito à
 * parte: a pergunta tem que dizer exatamente o que o banco tem.
 */
import { consulta, fecha } from '../src/banco.js';
import { registraVenda, registraGasto, registraRecebimento, registraAtraso } from '../src/registro.js';
import {
  novaOperacao, gravaOperacao, desfazOperacao, ultimaOperacao, privadoDe, caixaAntes, foraDoPadrao, listaOperacoes,
} from '../src/operacoes.js';
import { informaCaixa } from '../src/consultas.js';
import { respondePergunta } from '../src/perguntas-dados.js';
import { qualPergunta } from '../src/perguntas.js';
import { simula, qualCenario } from '../src/cenario.js';
import { cadastraProduto } from '../src/estoque.js';
import { interpreta } from '../src/parser.js';
import { exportaTudo } from '../src/titular.js';
import { hoje } from '../src/data.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = hoje();
const dias = (k) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
let casa;
const n = async (sql, p = [casa]) => Number((await consulta(sql, p)).rows[0].n);

/** Faz o que o servidor faz: registra com operação e grava o diário. */
async function lanca(fn, r, acao, mensagem, efeitosDe = () => ({})) {
  const id = novaOperacao();
  const x = await fn(casa, { ...r, operacaoId: id }, HOJE);
  await gravaOperacao({ id, casaId: casa, origem: 'texto', acao, interpretacao: r, mensagem, efeitos: efeitosDe(x) });
  return { id, x };
}

try {
  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal)
     VALUES ('Operacoes','Teste Operacoes','ambos',true,false) RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);

  console.log('\ndiário');
  const v = await lanca(registraVenda, { valor: 500, cliente: 'João' }, 'venda', 'vendi 500 pro João');
  confere('tudo que a venda criou leva o id da operação',
    await n('SELECT count(*) n FROM movimento WHERE casa_id=$1 AND operacao_id IS NULL') === 0
    && await n('SELECT count(*) n FROM venda WHERE casa_id=$1 AND operacao_id=$2', [casa, v.id]) === 1);
  const op = (await consulta('SELECT * FROM operacao WHERE id=$1', [v.id])).rows[0];
  confere('guarda como entendeu (estruturado)', op.acao === 'venda' && op.interpretacao.valor === 500 && op.interpretacao.cliente === 'João');
  if (op.privado_cifrado) {
    confere('a mensagem original está cifrada no banco', !op.privado_cifrado.toString('latin1').includes('vendi 500'));
    confere('e volta legível para o dono', privadoDe(op).mensagem === 'vendi 500 pro João');
  }
  confere('o jsonb não guarda texto livre', !('descricao' in op.interpretacao));

  console.log('\ndesfazer respeita dependência');
  const r = await lanca(registraRecebimento, { valor: 200, cliente: 'João' }, 'recebimento', 'o João me pagou 200', (x) => ({ antes: x.antes }));
  confere('recebimento guarda o antes da conta que baixou', (await consulta('SELECT efeitos FROM operacao WHERE id=$1', [r.id])).rows[0].efeitos.antes.length === 1);
  const bloq = await desfazOperacao(casa, v.id);
  confere('não desfaz a venda que já tem pagamento em cima', !bloq.ok && bloq.motivo === 'depende');
  const dr = await desfazOperacao(casa, r.id);
  confere('desfaz o recebimento', dr.ok);
  confere('a conta volta a dever 500', await n("SELECT (valor - valor_baixado)::int n FROM movimento WHERE casa_id=$1 AND tipo='entrada'") === 500);
  confere('desfazer duas vezes: recusa', (await desfazOperacao(casa, r.id)).motivo === 'ja_desfeita');
  const dv = await desfazOperacao(casa, v.id);
  confere('agora a venda sai inteira', dv.ok && await n('SELECT count(*) n FROM venda WHERE casa_id=$1') === 0
    && await n('SELECT count(*) n FROM movimento WHERE casa_id=$1') === 0);
  confere('a operação fica no histórico, marcada como desfeita', (await listaOperacoes(casa)).filter((o) => o.situacao === 'desfeita').length === 2);

  console.log('\nestoque volta junto');
  await cadastraProduto(casa, interpreta('cadastrar camiseta preço 50 custo 20'));
  await consulta("UPDATE produto SET estoque = 10 WHERE casa_id=$1", [casa]);
  const ve = await lanca(registraVenda, { valor: 150, quantidade: 3, precoUnitario: 50, produto: 'camisetas' }, 'venda', 'vendi 3 camisetas');
  confere('venda baixou o estoque', await n('SELECT estoque::int n FROM produto WHERE casa_id=$1') === 7);
  await desfazOperacao(casa, ve.id);
  confere('desfazer devolve o estoque', await n('SELECT estoque::int n FROM produto WHERE casa_id=$1') === 10);
  const ge = await lanca(registraGasto, { valor: 200, quantidade: 10, precoUnitario: 20, produto: 'camisetas', descricao: 'camisetas' }, 'gasto', 'comprei 10 camisetas a 20');
  confere('compra entrou no estoque', await n('SELECT estoque::int n FROM produto WHERE casa_id=$1') === 20);
  await desfazOperacao(casa, ge.id);
  confere('desfazer a compra tira do estoque', await n('SELECT estoque::int n FROM produto WHERE casa_id=$1') === 10);
  // compra de 10 (fica 20), venda de 15 (fica 5): desfazer a compra deixaria -5
  const ge2 = await lanca(registraGasto, { valor: 200, quantidade: 10, precoUnitario: 20, produto: 'camisetas', descricao: 'camisetas' }, 'gasto', 'comprei 10 camisetas a 20');
  await lanca(registraVenda, { valor: 750, quantidade: 15, precoUnitario: 50, produto: 'camisetas' }, 'venda', 'vendi 15 camisetas');
  const naoDesfez = await desfazOperacao(casa, ge2.id);
  confere('desfazer a entrada que já foi vendida é recusado (estoque não fica negativo)', naoDesfez.ok === false && naoDesfez.motivo === 'estoque_negativo'
    && await n('SELECT estoque::int n FROM produto WHERE casa_id=$1') === 5, JSON.stringify({ ok: naoDesfez.ok, motivo: naoDesfez.motivo }));

  console.log('\ncaixa informado');
  await informaCaixa(casa, 1000);
  const cx = novaOperacao();
  const antesCx = await caixaAntes(casa);
  await informaCaixa(casa, 7777);
  await gravaOperacao({ id: cx, casaId: casa, acao: 'caixa', interpretacao: { valor: 7777 }, efeitos: { caixaAntes: antesCx } });
  await desfazOperacao(casa, cx);
  confere('desfazer "meu caixa tem X" volta o saldo anterior', await n('SELECT caixa_informado::int n FROM casa WHERE id=$1') === 1000);

  console.log('\nnão pagou');
  const a1 = await lanca(registraAtraso, { valor: 3500, cliente: 'Maria', vencimentoEm: dias(-40), referencia: 'nota de agosto' }, 'nao_pagou', 'Maria não pagou os 3500 da nota de agosto');
  confere('usa a data dita, não a de hoje', a1.x.vencimento === dias(-40) && a1.x.diasAtraso === 40);
  confere('a referência fica no item (marcado como conta a receber, fora do ranking de vendidos)', await n("SELECT count(*) n FROM venda_item WHERE casa_id=$1 AND descricao='Conta a receber: nota de agosto'") === 1);
  const a2 = await registraAtraso(casa, { valor: 90, cliente: 'Zé', semData: true }, HOJE);
  confere('"não sei" a data: vence hoje e avisa', a2.vencimento === HOJE && a2.semData === true);

  console.log('\nperguntas (conferidas com SQL à parte)');
  await registraVenda(casa, { valor: 1200, cliente: 'Loja Azul', vencimentoEm: dias(-10) }, dias(-40));
  await registraVenda(casa, { valor: 800, cliente: 'Loja Azul', vencimentoEm: dias(5) }, HOJE);
  await registraGasto(casa, { valor: 300, descricao: 'luz', fornecedor: 'Enel', diaVencimento: Number(dias(3).slice(8)) }, HOJE);
  await registraGasto(casa, { valor: 120, descricao: 'gasolina', categoria: 'transporte_neg' }, HOJE);
  const P = async (t) => respondePergunta(casa, qualPergunta(t, HOJE), HOJE);

  const areceber = await n("SELECT round(SUM(valor - valor_baixado))::int n FROM movimento WHERE casa_id=$1 AND tipo='entrada' AND situacao='pendente'");
  const tR = await P('Quanto tenho para receber?');
  confere('a receber = soma do banco', tR.includes(`R$ ${areceber.toLocaleString('pt-BR')},00`), tR);
  const tI = await P('Quem está inadimplente?');
  confere('inadimplentes: Maria (40 dias) e Loja Azul', /Maria: R\$ 3\.500,00 · 40 dias/.test(tI) && /Loja Azul: R\$ 1\.200,00/.test(tI), tI);
  confere('o Zé vence hoje: ainda não é inadimplente', !/Zé/.test(tI));
  const t30 = await P('Quem está inadimplente há mais de 30 dias?');
  confere('"há mais de 30 dias" filtra', /Maria/.test(t30) && !/Loja Azul/.test(t30), t30);
  confere('quem deve há mais tempo', /\*Maria\*/.test(await P('Qual cliente está devendo há mais tempo?')));
  const tS = await P('Quanto saiu este mês?');
  confere('saiu: só o pago (gasolina), não a conta de luz em aberto', /R\$ 120,00/.test(tS) && !/420/.test(tS), tS);
  const tV = await P('Quais contas vencem nos próximos 7 dias?');
  confere('contas que vencem: a luz', /R\$ 300,00/.test(tV) && /Enel/.test(tV) && /luz/.test(tV), tV);
  const tC = await P('Como está meu caixa para os próximos 30 dias?');
  confere('caixa: diz o saldo e o que entra/sai', /Saldo hoje/.test(tC) && /Vai entrar/.test(tC) && /R\$ 890,00/.test(tC) && /R\$ 1\.470,00/.test(tC), tC);
  confere('caixa: dinheiro atrasado fica fora da conta', /não conto com dinheiro atrasado/.test(tC));
  const tL = await P('Qual foi meu lucro este mês?');
  confere('lucro aproximado diz o que conta', /Resultado aproximado/.test(tL) && /Aproximado/.test(tL));
  const tSp = await P('Se eu pagar todas as contas previstas para o próximo mês, quanto sobra?');
  confere('sobra se pagar tudo', /Sobra:/.test(tSp), tSp);
  confere('sem dado suficiente, diz (taxa de recebimento)', /Ainda não dá para calcular/.test(await P('Qual minha taxa de recebimento?')));

  console.log('\nsimulação não grava');
  const antesSim = await n('SELECT count(*) n FROM movimento WHERE casa_id=$1');
  const sim = await simula(casa, qualCenario('se eu contratar alguém por 4 mil por mês'), HOJE);
  confere('responde a simulação', /Simulação/.test(sim) && /nada foi gravado/.test(sim), sim);
  confere('e nenhum lançamento aparece', await n('SELECT count(*) n FROM movimento WHERE casa_id=$1') === antesSim);

  console.log('\nconfirmação e exportação');
  confere('R$ 25.000 pede confirmação', !!foraDoPadrao(25000, []));
  confere('10× a mediana pede confirmação', !!foraDoPadrao(5000, [300, 400, 350, 500, 450]));
  confere('valor comum não incomoda', foraDoPadrao(450, [300, 400, 350, 500, 450]) === null);
  confere('sem histórico, só o teto vale', foraDoPadrao(5000, [300]) === null);
  const exp = await exportaTudo(casa);
  confere('a exportação (LGPD) traz o histórico com a mensagem', exp.historico?.length >= 4 && exp.historico.some((h) => h.mensagem === 'vendi 500 pro João'));
  confere('ultimaOperacao ignora as desfeitas', (await ultimaOperacao(casa))?.situacao === 'aplicada');

  await consulta('DELETE FROM casa WHERE id=$1', [casa]);
  confere('apagar a conta apaga o diário', await n('SELECT count(*) n FROM operacao WHERE casa_id=$1') === 0);
  casa = null;
} catch (e) {
  confere('a suíte quebrou', false, `${e.message}\n${e.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id=$1', [casa]);
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
