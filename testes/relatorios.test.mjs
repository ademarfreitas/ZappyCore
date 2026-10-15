/**
 * Relatórios: os números fecham entre si, e com o painel.
 */
import { consulta, fecha } from '../src/banco.js';
import { interpreta, qualRelatorio } from '../src/parser.js';
import { registraVenda, registraGasto, registraRecebimento } from '../src/registro.js';
import { relatorio, relReceber, relInadimplentes, relVendas, relClientes, relPagar, IDADES, FAIXAS, RELATORIOS, formaDaVenda } from '../src/relatorios.js';
import { textoDoRelatorioPedido, textoMenuRelatorios } from '../src/relatorios-texto.js';
import { paginaRelatorio, paginaRelatorios, csvDoRelatorio } from '../src/html-relatorios.js';
import { painel } from '../src/consultas.js';
import { hoje } from '../src/data.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = hoje();
const cent = (v) => Math.round(v * 100) / 100;
const soma = (xs) => cent(xs.reduce((s, x) => s + x, 0));
const antes = (d) => new Date(Date.parse(`${HOJE}T12:00:00Z`) - d * 86400000).toISOString().slice(0, 10);
const SUJO = /undefined|NaN|\[object|Infinity/;
let casa;

try {
  console.log('\no que a pessoa digita vira o relatório certo');
  const casos = [
    ['relatório clientes', 'clientes'], ['Relatorio Cliente', 'clientes'], ['relatório de vendas', 'vendas'],
    ['Relatorio Vendas', 'vendas'], ['Relatorios Contas a Receber', 'receber'], ['contas a receber', 'receber'],
    ['Relatorios Contas a Pagar', 'pagar'], ['contas a pagar', 'pagar'], ['Inadimplentes', 'inadimplentes'],
    ['quem me deve?', 'inadimplentes'], ['atrasados', 'inadimplentes'], ['estoque', 'estoque'], ['ver produtos', 'estoque'],
  ];
  for (const [f, q] of casos) confere(`"${f}" → ${q}`, qualRelatorio(f)?.qual === q, JSON.stringify(qualRelatorio(f)));
  confere('"vendas da semana" pega o período', qualRelatorio('vendas da semana')?.periodo === 'semana');
  confere('"relatório vendas mês passado"', qualRelatorio('relatório vendas mês passado')?.periodo === 'mes-anterior');
  confere('lançamento não vira relatório', interpreta('vendi 3 camisetas pro João').intencao === 'venda'
    && interpreta('paguei 300 de aluguel').intencao === 'gasto' && interpreta('o João me pagou 300').intencao === 'recebimento');
  confere('frase qualquer não vira relatório', qualRelatorio('bom dia, tudo bem com você hoje?') === null);

  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal)
     VALUES ('Rel','Teste Relatórios','ambos',true,false) RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);

  // cenário: balcão, a prazo, parcelado, vencidas em idades diferentes, pagamento parcial, contas a pagar
  await registraVenda(casa, interpreta('vendi 300'), HOJE);
  await registraVenda(casa, interpreta('vendi 1000 pro Ana'), HOJE);
  await registraVenda(casa, interpreta('vendi 900 pro Bruno em 3x'), HOJE);
  await registraVenda(casa, interpreta('vendi 500 pro Carla'), HOJE);
  await registraVenda(casa, interpreta('vendi 800 pro Carla'), HOJE);
  await registraVenda(casa, interpreta('vendi 400 pro Duda'), HOJE);
  // envelhece contas para cair em faixas de atraso diferentes
  // envelhece UMA conta escolhida pelo valor — escolher "a mais antiga" pegaria
  // a mesma conta duas vezes
  const envelhece = async (cliente, valor, dias) => consulta(
    `UPDATE movimento SET data_caixa = $4 WHERE id = (
       SELECT m.id FROM movimento m JOIN cliente c ON c.id=m.cliente_id
        WHERE m.casa_id=$1 AND c.nome=$2 AND m.valor=$3 AND m.situacao='pendente' LIMIT 1)`,
    [casa, cliente, valor, antes(dias)]);
  await envelhece('Carla', 500, 10);
  await envelhece('Carla', 800, 75);
  await envelhece('Bruno', 300, 40);
  await envelhece('Duda', 400, 120);
  await registraRecebimento(casa, { cliente: 'Duda', valor: 150 }, HOJE);
  await registraGasto(casa, interpreta('tenho que pagar 1200 de aluguel dia 10'), HOJE);
  await registraGasto(casa, interpreta('paguei 600 de mercadoria em 2x'), HOJE);

  console.log('\nos números fecham entre si');
  const rec = await relReceber(casa, HOJE);
  const abertoBanco = Number((await consulta(
    `SELECT COALESCE(SUM(valor-valor_baixado),0) s FROM movimento WHERE casa_id=$1 AND tipo='entrada' AND situacao='pendente'`, [casa])).rows[0].s);
  confere('a receber = soma do que está em aberto no banco', rec.total.aberto === abertoBanco, `${rec.total.aberto} vs ${abertoBanco}`);
  confere('as faixas somam o total', soma(Object.values(rec.porFaixa)) === rec.total.aberto);
  confere('pagamento parcial conta pelo que falta', rec.linhas.some((l) => l.cliente === 'Duda' && l.aberto === 250 && l.pago === 150));
  confere('parcelas aparecem como 1/3, 2/3, 3/3', ['1/3', '2/3', '3/3'].every((p) => rec.linhas.some((l) => l.cliente === 'Bruno' && l.parcela === p)));

  const ina = await relInadimplentes(casa, HOJE);
  const d = await painel(casa, HOJE, 81000);
  confere('inadimplentes = vencidas do contas a receber', ina.total.vencido === rec.porFaixa.vencida);
  confere('inadimplentes = o vencido que o painel mostra', ina.total.vencido === cent(d.emAberto.vencidoReceber), `${ina.total.vencido} vs ${d.emAberto.vencidoReceber}`);
  confere('as idades somam o total atrasado', soma(Object.values(ina.idades)) === ina.total.vencido);
  confere('cada idade no lugar certo', ina.idades.ate30 === 500 && ina.idades.ate60 === 300 && ina.idades.ate90 === 800 && ina.idades.mais90 === 250,
    JSON.stringify(ina.idades));
  confere('Carla aparece uma vez, com as duas contas', ina.clientes.filter((c) => c.nome === 'Carla').length === 1
    && ina.clientes.find((c) => c.nome === 'Carla').contas.length === 2);
  confere('quem deve mais vem primeiro', ina.clientes[0].nome === 'Carla');
  confere('Ana, que não venceu, não é inadimplente', !ina.clientes.some((c) => c.nome === 'Ana'));

  const ven = await relVendas(casa, HOJE, 'mes');
  confere('faturamento das vendas = faturamento do painel', ven.total.faturamento === d.agora.faturamento, `${ven.total.faturamento} vs ${d.agora.faturamento}`);
  confere('já entrou + falta entrar = faturamento', cent(ven.total.recebido + ven.total.aReceber) === ven.total.faturamento);
  confere('venda de balcão aparece recebida', ven.linhas.some((v) => !v.cliente && v.situacao === 'recebida' && v.forma === 'à vista'));
  confere('parcial aparece como parcial', ven.linhas.some((v) => v.cliente === 'Duda' && v.situacao === 'parcial' && v.falta === 250));

  const cli = await relClientes(casa, HOJE, 'mes');
  const balcao = soma(ven.linhas.filter((v) => !v.cliente).map((v) => v.total));
  confere('clientes + balcão = faturamento', cent(cli.total.faturamento + balcao) === ven.total.faturamento);
  confere('o vencido por cliente bate com os inadimplentes', cli.total.vencido === ina.total.vencido);
  confere('as fatias somam 100%', Math.abs(soma(cli.linhas.map((c) => c.fatia)) - 100) <= 0.5);

  console.log('\na forma da venda é a do pagamento, não "tem cliente = a prazo"');
  confere('fiado continua a prazo; parcelado mostra as vezes', ven.linhas.some((v) => v.cliente === 'Ana' && v.forma === 'a prazo')
    && ven.linhas.some((v) => v.cliente === 'Bruno' && v.forma === '3x'), JSON.stringify(ven.linhas.map((v) => [v.cliente, v.forma])));
  await registraVenda(casa, { ...interpreta('vendi 200 pro Eva no pix'), aVista: true, meio: 'pix' }, HOJE);
  const comPix = await relVendas(casa, HOJE, 'mes');
  confere('Pix de cliente cadastrado: "Pix" e recebida (antes saía "a prazo")', comPix.linhas.some((v) => v.cliente === 'Eva' && v.forma === 'Pix' && v.situacao === 'recebida'),
    JSON.stringify(comPix.linhas.find((v) => v.cliente === 'Eva')));
  confere('PDV: cartão 3x é "crédito 3x"; dividido; vale-troca', formaDaVenda({ pagamentos: [{ forma: 'credito', parcelas: 3 }], parcelas: 3 }) === 'crédito 3x'
    && formaDaVenda({ pagamentos: [{ forma: 'dinheiro' }, { forma: 'pix' }] }) === 'dividido' && formaDaVenda({ pagamentos: [{ forma: 'vale' }] }) === 'vale-troca');
  confere('sem forma guardada: entrou no dia é à vista, senão a prazo', formaDaVenda({ aVista: true }) === 'à vista' && formaDaVenda({ aVista: false }) === 'a prazo'
    && formaDaVenda({}) === 'à vista');

  const pag = await relPagar(casa, HOJE);
  confere('contas a pagar: aluguel com vencimento e as duas parcelas', pag.linhas.length === 3 && pag.total.aberto === 1800, JSON.stringify(pag.total));
  confere('com o nome da categoria, não o código', pag.linhas.some((l) => l.categoria === 'Aluguel, luz e contas') && pag.linhas.some((l) => l.categoria === 'Mercadoria'));

  console.log('\nsaída limpa, nos três formatos');
  const dono = { nome: 'Teste', negocio: 'Teste Relatórios', mei: true };
  for (const q of Object.keys(RELATORIOS).filter((k) => !RELATORIOS[k].soWeb)) {
    for (const p of ['hoje', 'mes', 'ano']) {
      const r = await relatorio(q, casa, HOJE, p);
      const t = textoDoRelatorioPedido(q, r);
      const h = paginaRelatorio({ dono, qual: q, dados: r, codigo: p });
      const c = csvDoRelatorio(q, r);
      if (SUJO.test(t) || SUJO.test(h) || SUJO.test(c) || t.length > 3800 || !h.trim().endsWith('</html>') || !c.startsWith('﻿')) {
        confere(`${q}/${p}`, false, `texto ${t.length} car., sujo: ${(t + h + c).match(SUJO)?.[0] ?? '-'}`);
      } else confere(`${q} · ${p}: WhatsApp, site e planilha limpos`, true);
    }
  }
  const resumo = Object.fromEntries(await Promise.all(Object.keys(RELATORIOS)
    .map(async (k) => [k, await relatorio(k, casa, HOJE, 'mes')])));
  const idx = paginaRelatorios({ dono, resumo });
  confere('página de relatórios lista os seis', ['Clientes', 'Vendas', 'Contas a receber', 'Contas a pagar', 'Inadimplentes', 'Estoque'].every((t) => idx.includes(t)));
  confere('e o menu do WhatsApp também', ['relatório clientes', 'contas a pagar', 'inadimplentes', 'estoque'].every((t) => textoMenuRelatorios().includes(t)));

  console.log('\nlistas grandes e nomes hostis');
  const nomeDe = (i) => 'Cliente ' + String.fromCharCode(65 + Math.floor(i / 26)) + String.fromCharCode(97 + (i % 26)).repeat(3);
  for (let i = 0; i < 60; i++) await registraVenda(casa, interpreta(`vendi ${100 + i} pro ${nomeDe(i)}`), HOJE);
  await registraVenda(casa, { valor: 99, cliente: '=HYPERLINK("http://mal.example","clique")' }, HOJE);
  await registraVenda(casa, { valor: 98, cliente: '<img src=x onerror=alert(1)>' }, HOJE);
  for (const q of ['clientes', 'vendas', 'receber']) {
    const r = await relatorio(q, casa, HOJE, 'mes');
    const t = textoDoRelatorioPedido(q, r);
    confere(`${q} com 60+ linhas cabe no WhatsApp (${t.length} car.)`, t.length < 3800 && /e mais \d+/.test(t));
    const h = paginaRelatorio({ dono, qual: q, dados: r, codigo: 'mes' });
    confere(`${q}: nome com HTML sai escapado no site`, !/<img src=x/.test(h) && h.includes('&lt;img src=x'));
    const c = csvDoRelatorio(q, r);
    confere(`${q}: nome com fórmula não vira fórmula na planilha`, !/(^|;)=HYPERLINK/m.test(c) && c.includes("'=HYPERLINK"));
  }
} catch (e) {
  confere('a suíte quebrou', false, `${e.message}\n${e.stack?.split('\n').slice(1, 3).join('\n')}`);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id=$1', [casa]);
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
