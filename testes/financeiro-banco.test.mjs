/**
 * A aba Financeiro e os relatórios novos (DRE, curva ABC, margem, categorias,
 * produtos, equipe), contra o banco, numa casa descartável.
 *
 * O que estes testes cobram, além de "não quebrou": os números de cada aba
 * TÊM que fechar entre si — o que o extrato diz que entrou é o que as contas
 * dizem que foi recebido, e o resultado do DRE é faturamento − custo − conta.
 */
import { consulta, fecha } from '../src/banco.js';
import { registraVenda, registraGasto, registraRecebimento, pagaContaAberta } from '../src/registro.js';
import { criaFixa } from '../src/fixas.js';
import { mesDe, contasDoMes, contasEmAbertoDoMes, extratoDoMes, livroCaixa, fluxoDeCaixa, financeiro, ABAS } from '../src/financeiro.js';
import { relatorio, RELATORIOS } from '../src/relatorios.js';
import { equipeDaCasa } from '../src/equipe.js';
import { paginaFinanceiro, csvDoFinanceiro } from '../src/html-financeiro.js';
import { paginaRelatorio, paginaRelatorios, paginaEquipe, csvDoRelatorio } from '../src/html-relatorios.js';
import { interpreta } from '../src/parser.js';
import { informaCaixa } from '../src/consultas.js';
import { hoje } from '../src/data.js';
import { planoEfetivo } from '../src/planos.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = hoje();
const MES = mesDe(HOJE.slice(0, 7), HOJE);
const dias = (k) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
const P = (t) => interpreta(t, HOJE);
const perto = (a, b) => Math.abs(a - b) < 0.011;
let casa;
const dono = { nome: 'Ana', negocio: 'Loja do Teste' };
const plano = planoEfetivo({ plano: 'pdv' }, hoje());

try {
  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano)
     VALUES ('Fin','Loja do Teste','ambos',true,false,'pdv') RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,'Ana','5511999990000','titular')`, [casa]);

  // um mês com de tudo: venda à vista, venda a prazo, conta paga, conta em
  // aberto, conta vencida de antes e uma conta fixa
  await informaCaixa(casa, 1000);
  await registraVenda(casa, { valor: 900, aVista: true, faltando: [] }, HOJE);                       // entrou 900
  // vence DENTRO do mês: "dias(5)" no fim do mês caía no mês seguinte, e o
  // recebimento de hoje entrava no extrato de um mês e na conta do outro
  const noMes = (k) => (dias(k).slice(0, 7) === HOJE.slice(0, 7) ? dias(k) : MES.ate);
  await registraVenda(casa, { valor: 1200, cliente: 'João', vencimentoEm: noMes(5), faltando: [] }, HOJE); // a receber
  // vencida DENTRO do mês: "dias(-9)" nos primeiros dias do mês caía no mês
  // anterior e a conta não aparecia nas contas deste mês (só no dia 1 não há
  // dia passado no mês — aí a conferência da vencida fica de fora)
  const venceuNoMes = dias(-9) >= MES.de ? dias(-9) : (HOJE > MES.de ? MES.de : null);
  await registraVenda(casa, { valor: 500, cliente: 'Maria', vencimentoEm: venceuNoMes ?? dias(-9), faltando: [] }, HOJE); // vencida
  await registraGasto(casa, P('paguei 300 de material'), HOJE);                                      // saiu 300
  await registraGasto(casa, P('tenho que pagar 450 de luz dia 28'), HOJE);                           // a pagar
  await criaFixa(casa, { ...P('aluguel de 1200 todo dia 15'), tipo: 'saida' }, HOJE);                 // fixa
  await registraRecebimento(casa, { cliente: 'João', valor: 200 }, HOJE);                            // entrou 200

  console.log('\ncontas do mês');
  const c = await contasDoMes(casa, MES, HOJE);
  const t = c.total;
  confere('soma entradas e saídas do mês', t.entradas > 0 && t.saidas > 0 && perto(t.resultado, t.entradas - t.saidas), JSON.stringify(t));
  confere('resultado = entradas − saídas', perto(t.resultado, t.entradas - t.saidas));
  confere('recebido e pago são só o que baixou', t.recebido <= t.entradas && t.pago <= t.saidas);
  confere('conta vencida aparece marcada', !venceuNoMes || c.linhas.some((l) => l.vencida), JSON.stringify(c.linhas.map((l) => l.vencida)));
  const proximo = await contasDoMes(casa, mesDe(MES.proximo, HOJE), HOJE);
  confere('a conta fixa aparece no mês que vem, marcada como fixa', proximo.linhas.some((l) => l.fixa), JSON.stringify(proximo.linhas.map((l) => l.fixa)));
  const soSaidas = await contasDoMes(casa, MES, HOJE, { tipo: 'saida' });
  confere('filtro "só saídas" tira as entradas', soSaidas.linhas.every((l) => l.tipo === 'saida') && soSaidas.linhas.length > 0);
  const soAbertas = await contasDoMes(casa, MES, HOJE, { situacao: 'pendente' });
  confere('filtro "em aberto" tira as pagas', soAbertas.linhas.every((l) => l.situacao === 'pendente'));

  console.log('\na pagar e a receber');
  const pagar = await contasEmAbertoDoMes(casa, MES, HOJE, 'saida');
  const receber = await contasEmAbertoDoMes(casa, MES, HOJE, 'entrada');
  confere('a pagar só traz o que está em aberto', pagar.linhas.every((l) => l.aberto > 0));
  confere('a receber idem, e separa o atrasado de meses anteriores', receber.linhas.every((l) => l.aberto > 0) && Array.isArray(receber.atrasadasDeAntes));
  const abertoNoMes = c.linhas.filter((l) => l.tipo === 'saida' && l.aberto > 0).reduce((s, l) => s + l.aberto, 0);
  confere('o "a pagar do mês" bate com as contas do mês', perto(pagar.total.doMes, Math.round(abertoNoMes * 100) / 100), `${pagar.total.doMes} vs ${abertoNoMes}`);

  console.log('\nextrato e livro caixa');
  const ex = await extratoDoMes(casa, MES, HOJE);
  confere('o extrato só mostra o que mexeu no dinheiro', ex.linhas.every((l) => l.pago > 0));
  confere('entrou − saiu fecha com o saldo do mês', perto(ex.total.fechamento, ex.abertura + ex.total.entrou - ex.total.saiu), JSON.stringify(ex.total));
  confere('o extrato bate com o recebido/pago das contas', perto(ex.total.entrou, t.recebido) && perto(ex.total.saiu, t.pago), `${ex.total.entrou}/${t.recebido} · ${ex.total.saiu}/${t.pago}`);
  const livro = await livroCaixa(casa, MES, HOJE);
  confere('o livro caixa soma por dia e fecha igual ao extrato',
    perto(livro.dias.reduce((s, d) => s + d.entradas, 0), ex.total.entrou)
    && perto(livro.dias.reduce((s, d) => s + d.saidas, 0), ex.total.saiu)
    && perto(livro.total.fechamento, ex.total.fechamento));

  console.log('\nfluxo de caixa');
  const fx = await fluxoDeCaixa(casa, MES, HOJE);
  confere('sabe o saldo (foi informado)', fx.saldoConhecido && fx.saldo > 0, String(fx.saldo));
  confere('a projeção tem 13 semanas', fx.projecao.semanas.length === 13);
  confere('a primeira semana parte do saldo de hoje', perto(fx.projecao.saldoInicial, fx.saldo));
  confere('o realizado do mês bate com o extrato',
    perto(fx.realizado.find((m) => m.mes === MES.chave)?.entrou ?? 0, ex.total.entrou));

  console.log('\ncaixa de hoje');
  const p = fx.posicao;
  confere('a posição é do dia de hoje', p.hoje === HOJE);
  confere('abertura + entrou − saiu = saldo de agora', perto(p.abertura + p.entrou - p.saiu, p.saldoAgora));
  confere('saldo de agora é o mesmo do fluxo', perto(p.saldoAgora, fx.saldo));
  confere('fechamento previsto soma o que ainda vence hoje',
    perto(p.fechamento, p.saldoAgora + p.aindaEntra - p.aindaSai));
  confere('os movimentos de hoje são só os baixados hoje',
    p.movimentos.every((l) => l.baixadoEm === HOJE), JSON.stringify(p.movimentos.map((l) => l.baixadoEm)));
  confere('o que ainda vence hoje está em aberto e vence hoje (ou é conta a pagar já vencida)',
    p.venceHoje.every((l) => l.aberto > 0 && (l.vencimento === HOJE || (l.tipo === 'saida' && l.vencimento < HOJE))));
  confere('"fecha o dia com" = saldo de hoje na tabela dia a dia', perto(p.fechamento, fx.diario.linhas[0].saldo), `${p.fechamento} × ${fx.diario.linhas[0].saldo}`);
  confere('entrou hoje bate com os movimentos de entrada',
    perto(p.entrou, p.movimentos.filter((l) => l.tipo === 'entrada').reduce((s, l) => s + l.pago, 0)));

  console.log('\nhorizontes do fluxo');
  for (const h of ['hoje', '7', '30', '90', 'semanas']) {
    const f = await fluxoDeCaixa(casa, MES, HOJE, h);
    confere(`horizonte "${h}": devolve o que pediu`, f.horizonte === h);
    confere(`horizonte "${h}": o dia a dia começa hoje`, f.diario.linhas[0].dia === HOJE && f.diario.linhas[0].hoje);
    confere(`horizonte "${h}": o saldo corrente é cumulativo`,
      f.diario.linhas.every((l, i, a) => i === 0 || perto(l.saldo, a[i - 1].saldo + l.entradas - l.saidas) || a[i - 1].dia !== l.dia));
    confere(`horizonte "${h}": pior saldo não é maior que o final`, f.indicadores.piorSaldo <= f.diario.fim + 0.011 || h === 'semanas');
  }
  confere('horizonte inválido cai em 30 dias', (await fluxoDeCaixa(casa, MES, HOJE, 'abacaxi')).horizonte === '30');
  const f7 = await fluxoDeCaixa(casa, MES, HOJE, '7');
  const f90 = await fluxoDeCaixa(casa, MES, HOJE, '90');
  confere('90 dias enxerga pelo menos tanto quanto 7', f90.diario.entraTotal >= f7.diario.entraTotal - 0.011);
  confere('conta a pagar vencida entra no primeiro dia', f7.diario.atrasadoAPagar >= 0);
  confere('a receber vencido fica fora da projeção e aparece à parte', fx.vencidoAReceber > 0, String(fx.vencidoAReceber));
  confere('o cenário de cobrança soma o atrasado ao pior saldo',
    perto(fx.indicadores.piorComCobranca, fx.indicadores.piorSaldo + fx.vencidoAReceber));
  confere('falta = o buraco do pior dia, ou zero',
    fx.indicadores.falta === (fx.indicadores.piorSaldo < 0 ? Math.round(-fx.indicadores.piorSaldo * 100) / 100 : 0));

  console.log('\nmês sem nada e mês inválido');
  const vazio = mesDe('2020-01', HOJE);
  const nada = await contasDoMes(casa, vazio, HOJE);
  confere('mês sem lançamento devolve zero, não erro', nada.linhas.length === 0 && nada.total.entradas === 0);
  confere('mês inválido cai no mês de hoje', mesDe('abacaxi', HOJE).chave === HOJE.slice(0, 7) && mesDe('2026-13', HOJE).chave === HOJE.slice(0, 7));
  confere('o mês sabe o anterior e o próximo', mesDe('2026-01', HOJE).anterior === '2025-12' && mesDe('2026-12', HOJE).proximo === '2027-01');

  console.log('\nas telas do financeiro');
  for (const [aba] of ABAS) {
    const d = await financeiro(aba, casa, MES, HOJE, {});
    const pg = paginaFinanceiro({ dono, aba, mes: MES, dados: d, plano });
    const csv = csvDoFinanceiro(aba, d, MES);
    confere(`aba "${aba}": abre, sem undefined/NaN`, pg.length > 2000 && !/undefined|NaN|\[object/.test(pg));
    // o fluxo de caixa é ancorado em HOJE, não no mês: ele mostra o seletor de
    // horizonte no lugar do "‹ SET. DE 2026 ›" — um saldo de caixa filtrado por
    // mês passado não quer dizer nada.
    confere(`aba "${aba}": tem as seis abas e o seletor certo`,
      /fintabs/.test(pg) && (aba === 'fluxo' ? /class="horiz"/.test(pg) : pg.includes(MES.curto)));
    confere(`aba "${aba}": planilha com cabeçalho`, csv.startsWith('﻿') && csv.split('\r\n')[0].includes(';'));
  }

  console.log('\nrelatórios novos');
  const dre = await relatorio('dre', casa, HOJE, 'mes');
  confere('DRE: resultado = faturamento − custos − contas',
    perto(dre.atual.resultado, dre.atual.faturamento - dre.atual.custos - dre.atual.despesas), JSON.stringify(dre.atual));
  confere('DRE: lucro bruto = faturamento − custos', perto(dre.atual.lucroBruto, dre.atual.faturamento - dre.atual.custos));
  const abc = await relatorio('abc', casa, HOJE, 'mes');
  confere('ABC: as fatias somam o faturamento', perto(abc.linhas.reduce((s, l) => s + l.total, 0), abc.total.faturamento));
  confere('ABC: o acumulado termina em ~100%', abc.linhas.length === 0 || abc.linhas.at(-1).acumulado >= 99.8, String(abc.linhas.at(-1)?.acumulado));
  confere('ABC: classe A vem primeiro', abc.linhas.every((l, i, a) => i === 0 || a[i - 1].total >= l.total));
  confere('ABC: quem cruza os 80% é A (o maior nunca fica fora da A)', abc.linhas.length === 0 || (abc.linhas[0].classe === 'A' && abc.total.a >= 1));
  const margem = await relatorio('margem', casa, HOJE, 'mes');
  confere('margem: lucro = receita − custo', perto(margem.total.lucro, margem.total.receita - margem.total.custo));
  const cat = await relatorio('categorias', casa, HOJE, 'mes');
  confere('categorias: as fatias somam o gasto', perto(cat.linhas.reduce((s, l) => s + l.total, 0), cat.total.gasto));
  const prod = await relatorio('produtos', casa, HOJE, 'mes');
  confere('produtos: abre mesmo sem produto cadastrado', Array.isArray(prod.linhas));
  const equipe = await equipeDaCasa(casa, HOJE);
  confere('equipe: traz o titular, como proprietário, com o telefone mascarado',
    equipe.total.pessoas === 1 && equipe.membros[0].titular && equipe.membros[0].cargo === 'proprietario' && equipe.membros[0].telefone === '…0000', JSON.stringify(equipe.membros[0]));
  confere('equipe: o número inteiro não sai', !JSON.stringify(equipe).includes('5511999990000'));

  console.log('\nas telas dos relatórios');
  const resumo = {};
  for (const q of Object.keys(RELATORIOS)) resumo[q] = await relatorio(q, casa, HOJE, 'mes');
  const indice = paginaRelatorios({ dono, resumo, plano });
  confere('o catálogo mostra todos os relatórios', Object.values(RELATORIOS).every((r) => indice.includes(r.titulo)));
  confere('e não tem sujeira', !/undefined|NaN|\[object/.test(indice));
  for (const q of Object.keys(RELATORIOS)) {
    const pg = paginaRelatorio({ dono, qual: q, dados: resumo[q], codigo: 'mes', plano });
    confere(`relatório "${q}": abre limpo`, pg.length > 2000 && !/undefined|NaN|\[object/.test(pg));
    const csv = csvDoRelatorio(q, resumo[q]);
    confere(`relatório "${q}": planilha`, typeof csv === 'string' && csv.startsWith('﻿'));
  }
  const pgEquipe = paginaEquipe({ dono, dados: equipe, plano });
  confere('a tela da equipe abre limpa', pgEquipe.length > 1500 && !/undefined|NaN|\[object/.test(pgEquipe));

  console.log('\nnada vaza de outra conta');
  const outra = (await consulta(`INSERT INTO casa (nome, negocio_nome) VALUES ('Outra','Outra Loja') RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [outra]);
  await registraVenda(outra, { valor: 7777, aVista: true, faltando: [] }, HOJE);
  const minhas = await contasDoMes(casa, MES, HOJE);
  confere('a venda da outra casa não aparece aqui', !minhas.linhas.some((l) => l.valor === 7777));
  const meuExtrato = await extratoDoMes(casa, MES, HOJE);
  confere('nem no extrato', !meuExtrato.linhas.some((l) => l.pago === 7777));
  await consulta('DELETE FROM casa WHERE id = $1', [outra]);

  console.log('\no mesmo saldo em todas as telas');
  const { analitico } = await import('../src/consultas.js');
  const { saldoAtual } = await import('../src/perguntas-dados.js');
  const exHoje = await extratoDoMes(casa, MES, HOJE);
  const fxHoje = await fluxoDeCaixa(casa, MES, HOJE, '30');
  const anHoje = await analitico(casa, HOJE);
  const zapHoje = await saldoAtual(casa);
  confere('extrato: fim do mês = abertura + entrou − saiu',
    perto(exHoje.total.fechamento, exHoje.abertura + exHoje.total.entrou - exHoje.total.saiu));
  confere('fluxo de caixa = fim do extrato', perto(fxHoje.saldo, exHoje.total.fechamento), `${fxHoje.saldo} × ${exHoje.total.fechamento}`);
  confere('painel = fim do extrato', perto(anHoje.saldo, exHoje.total.fechamento), `${anHoje.saldo} × ${exHoje.total.fechamento}`);
  confere('WhatsApp "quanto tenho em caixa" = fim do extrato', perto(zapHoje.valor, exHoje.total.fechamento), `${zapHoje.valor} × ${exHoje.total.fechamento}`);
  let recusou = false;
  try {
    await consulta(`UPDATE movimento SET valor_baixado = valor, baixado_em = NULL
                     WHERE id = (SELECT id FROM movimento WHERE casa_id = $1 LIMIT 1)`, [casa]);
  } catch (e) { recusou = /movimento_baixa_com_data/.test(e.message); }
  confere('o banco recusa dinheiro baixado sem data', recusou);

  await consulta('DELETE FROM casa WHERE id = $1', [casa]);
  casa = null;
} catch (erro) {
  confere('a suíte quebrou', false, `${erro.message}\n${erro.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
