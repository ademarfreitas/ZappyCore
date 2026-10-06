/**
 * Estoque de ponta a ponta, contra o banco de verdade, numa casa descartável.
 */
import { consulta, fecha } from '../src/banco.js';
import { interpreta } from '../src/parser.js';
import { registraVenda, registraGasto, confirmaVenda, confirmaGasto, textoSemEstoque } from '../src/registro.js';
import {
  cadastraProduto, entradaDeEstoque, contagemDeEstoque, defineMinimo, achaProduto,
  chavesPossiveis, chaveDoProduto,
} from '../src/estoque.js';
import { relEstoque, relVendas } from '../src/relatorios.js';
import { hoje } from '../src/data.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = hoje();
let casa;

try {
  console.log('\no mesmo produto em qualquer forma');
  const mesmo = (a, b) => chavesPossiveis(a).includes(chaveDoProduto(b)) && chavesPossiveis(b).includes(chaveDoProduto(a));
  for (const [a, b] of [['camiseta', 'Camisetas'], ['pão de queijo', 'pães de queijo'], ['boné', 'bones'],
    ['papel', 'papéis'], ['bombom', 'bombons'], ['colher', 'colheres'], ['caixa de ovo', 'caixas de ovos'], ['limão', 'limões']]) {
    confere(`"${a}" = "${b}"`, mesmo(a, b));
  }
  confere('produtos diferentes não se confundem', !mesmo('camiseta', 'camisa') && !mesmo('bolo', 'bola'));

  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal)
     VALUES ('Estoque','Teste Estoque','ambos',true,false) RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);

  console.log('\ncadastro');
  const c1 = await cadastraProduto(casa, interpreta('cadastrar produto camiseta preço 50 custo 20 mínimo 5'));
  confere('cria o produto', c1.novo && c1.produto.nome === 'Camiseta' && c1.produto.preco === 50 && c1.produto.custo === 20 && c1.produto.minimo === 5);
  const c2 = await cadastraProduto(casa, interpreta('cadastra camisetas preço 55'));
  confere('cadastrar de novo no plural atualiza, não duplica', !c2.novo && c2.produto.preco === 55 && c2.produto.custo === 20,
    JSON.stringify(c2));
  confere('só um produto existe', Number((await consulta('SELECT count(*) FROM produto WHERE casa_id=$1', [casa])).rows[0].count) === 1);
  // preço com centavos quebrava o INSERT: COALESCE($6, 0) fazia o Postgres tratar o parâmetro como inteiro
  const c3 = await cadastraProduto(casa, interpreta('cadastrar coxinha preço 6,50 custo 1,80'));
  confere('preço e custo com centavos', c3.produto.preco === 6.5 && c3.produto.custo === 1.8, JSON.stringify(c3.produto));
  const c4 = await entradaDeEstoque(casa, interpreta('chegaram 40 esfihas a 2,35 cada'));
  confere('entrada de produto novo com custo quebrado', c4.criado && c4.produto.custo === 2.35, JSON.stringify(c4.produto));
  await consulta("DELETE FROM produto WHERE casa_id=$1 AND nome IN ('Coxinha','Esfihas')", [casa]);

  console.log('\nentrada');
  const e1 = await entradaDeEstoque(casa, interpreta('chegaram 30 camisetas'));
  confere('entrada soma', e1.produto.estoque === 30 && !e1.criado);
  const e2 = await entradaDeEstoque(casa, interpreta('chegou 12 pães de queijo a 2 cada'));
  confere('produto novo é criado pela entrada, com o custo', e2.criado && e2.produto.estoque === 12 && e2.produto.custo === 2);

  console.log('\nvenda baixa o estoque');
  const v1 = await registraVenda(casa, interpreta('vendi 3 camisetas pro João a 55 cada'), HOJE);
  confere('baixou 3', v1.estoque?.restante === 27, JSON.stringify(v1.estoque));
  const item = (await consulta(
    `SELECT vi.produto_id, vi.custo_unitario, v.custo_total FROM venda_item vi JOIN venda v ON v.id=vi.venda_id
      WHERE v.casa_id=$1 AND v.numero=$2`, [casa, v1.numero])).rows[0];
  confere('o item fica ligado ao produto', !!item.produto_id);
  confere('e grava o custo do cadastro (margem de verdade)', Number(item.custo_unitario) === 20 && Number(item.custo_total) === 60);
  confere('a confirmação fala do estoque', /Restam 27 de camiseta/.test(confirmaVenda(v1)), confirmaVenda(v1));

  const semPreco = interpreta('vendi 2 camisetas');
  confere('sem preço na frase, o parser pede o preço', semPreco.faltando[0] === 'precoUnitario');
  const p = await achaProduto(casa, semPreco.produto);
  confere('mas o cadastro tem o preço para o servidor usar', p.preco === 55);

  const v2 = await registraVenda(casa, interpreta('vendi 25 camisetas a 55 cada'), HOJE);
  confere('abaixo do mínimo avisa', v2.estoque.restante === 2 && v2.estoque.baixo && /abaixo do mínimo/.test(confirmaVenda(v2)), confirmaVenda(v2));
  const vendasAntes = Number((await consulta('SELECT count(*) n FROM venda WHERE casa_id=$1', [casa])).rows[0].n);
  const v3 = await registraVenda(casa, interpreta('vendi 5 camisetas a 55 cada'), HOJE);
  confere('vender mais do que tem é recusado (estoque nunca fica negativo)', v3.semEstoque === true && v3.estoque === 2 && v3.quantidade === 5, JSON.stringify(v3));
  confere('e nada foi gravado: nem venda, nem baixa', Number((await consulta('SELECT count(*) n FROM venda WHERE casa_id=$1', [casa])).rows[0].n) === vendasAntes
    && (await achaProduto(casa, 'camiseta')).estoque === 2);
  confere('a resposta diz quanto tem e como resolver', /só tem 2 de camiseta/.test(textoSemEstoque(v3)) && /chegaram 20/.test(textoSemEstoque(v3)), textoSemEstoque(v3));
  const exato = await registraVenda(casa, interpreta('vendi 2 camisetas a 55 cada'), HOJE);
  confere('vender exatamente o que tem passa e zera', exato.estoque?.restante === 0 && /Acabou o estoque/.test(confirmaVenda(exato)), confirmaVenda(exato));
  const zerado = await registraVenda(casa, interpreta('vendi 1 camiseta a 55 cada'), HOJE);
  confere('com estoque zero, qualquer venda é recusada', zerado.semEstoque === true && /não tem nenhum/.test(textoSemEstoque(zerado)));

  const v4 = await registraVenda(casa, interpreta('vendi 2 bolos a 30 cada'), HOJE);
  confere('produto não cadastrado vende normal, sem estoque', v4.estoque === null && v4.total === 60);

  console.log('\ncompra de mercadoria');
  const g1 = await registraGasto(casa, interpreta('comprei 20 camisetas a 18 cada'), HOJE);
  confere('o gasto é o total, não a quantidade', g1.total === 360);
  confere('e soma no estoque do produto cadastrado', g1.estoque?.produto.estoque === 20, JSON.stringify(g1.estoque));
  confere('atualiza o custo para o da última compra', (await achaProduto(casa, 'camiseta')).custo === 18);
  const g2 = await registraGasto(casa, interpreta('comprei 10 cadernos a 5 cada'), HOJE);
  // estoque é de PRODUTO cadastrado: comprar 10 cadernos é só gasto, e a
  // resposta não oferece "controlar o estoque" (era ruído — ver consertos.test)
  confere('produto que não existe não é inventado', g2.estoque === null && !g2.produtoNovo);
  confere('e a resposta não fala de estoque', !/estoque/i.test(confirmaGasto(g2)), confirmaGasto(g2));

  console.log('\ncontagem e mínimo');
  const k = await contagemDeEstoque(casa, interpreta('contei 15 camisetas'));
  confere('contagem corrige e diz a diferença', k.produto.estoque === 15 && k.diferenca === -5, JSON.stringify(k));
  const m = await defineMinimo(casa, interpreta('mínimo de pão de queijo 4'));
  confere('mínimo definido pelo nome em outra forma', m.produto?.minimo === 4);
  const inexistente = await contagemDeEstoque(casa, interpreta('contei 3 parafusos'));
  confere('contar produto que não existe avisa, não cria', inexistente.naoExiste === true);

  console.log('\nhistórico bate com o saldo');
  const hist = (await consulta(
    `SELECT p.nome, p.estoque,
            (SELECT e.saldo_depois FROM estoque_movimento e WHERE e.produto_id=p.id ORDER BY e.criado_em DESC, e.id DESC LIMIT 1) AS ultimo
       FROM produto p WHERE p.casa_id=$1`, [casa])).rows;
  confere('o último movimento de cada produto termina no saldo atual',
    hist.every((h) => Number(h.estoque) === Number(h.ultimo)), JSON.stringify(hist));

  console.log('\nconcorrência: doze vendas do mesmo produto, com dez em estoque');
  await contagemDeEstoque(casa, { produto: 'camiseta', quantidade: 10 });
  const r = await Promise.allSettled(Array.from({ length: 12 }, () =>
    registraVenda(casa, interpreta('vendi 1 camiseta a 55 cada'), HOJE)));
  const ok = r.filter((x) => x.status === 'fulfilled' && !x.value.semEstoque).length;
  const recusadas = r.filter((x) => x.status === 'fulfilled' && x.value.semEstoque).length;
  const final = (await achaProduto(casa, 'camiseta')).estoque;
  confere('exatamente dez vendas passaram e duas foram recusadas', ok === 10 && recusadas === 2, `${ok} passaram, ${recusadas} recusadas`);
  confere('e o estoque parou em zero, não negativo', final === 0, `ficou ${final}`);
  const saldos = r.filter((x) => !x.value?.semEstoque).map((x) => x.value?.estoque?.restante).sort((a, b) => a - b);
  confere('cada venda viu um saldo diferente (ninguém leu o mesmo)', new Set(saldos).size === 10, JSON.stringify(saldos));

  console.log('\nrelatório de estoque');
  const re = await relEstoque(casa, HOJE);
  const cam = re.linhas.find((l) => l.nome === 'Camiseta');
  confere('produto zerado aparece como acabou', cam.situacao === 'zerado');
  confere('zerado vem antes do que está ok', re.linhas[0].situacao !== 'ok');
  confere('saída de 30 dias soma as vendas (a recusada não conta)', cam.saiu30 === 3 + 25 + 2 + 10, String(cam.saiu30));
  const pq = re.linhas.find((l) => /^p(ão|ães)/i.test(l.nome));
  confere('valor parado = estoque × custo', pq.valorEmEstoque === 12 * 2 && re.total.valor === 24);
  const rv = await relVendas(casa, HOJE, 'mes');
  confere('o relatório de vendas lista o produto vendido', rv.produtos.some((x) => x.nome === 'camisetas' || x.nome === 'camiseta'));

  console.log('\napagar não pode quebrar (LGPD: direito de exclusão)');
  {
    const vendido = await achaProduto(casa, 'camiseta');
    await consulta('DELETE FROM produto WHERE id=$1', [vendido.id]);
    const orfaos = (await consulta('SELECT count(*)::int n, count(*) FILTER (WHERE casa_id IS NULL)::int sem FROM venda_item WHERE casa_id=$1', [casa])).rows[0];
    confere('apagar produto vendido mantém os itens de venda na casa', orfaos.n > 0 && orfaos.sem === 0);
    const cli = (await consulta("SELECT id FROM cliente WHERE casa_id=$1 AND nome='João'", [casa])).rows[0];
    await consulta('DELETE FROM cliente WHERE id=$1', [cli.id]);
    const mov = (await consulta('SELECT count(*)::int n FROM movimento WHERE casa_id=$1', [casa])).rows[0].n;
    confere('apagar cliente mantém o dinheiro lançado', mov > 0);
    await consulta('DELETE FROM casa WHERE id=$1', [casa]);
    const sobrou = (await consulta('SELECT (SELECT count(*) FROM venda WHERE casa_id=$1) + (SELECT count(*) FROM movimento WHERE casa_id=$1) + (SELECT count(*) FROM produto WHERE casa_id=$1) AS n', [casa])).rows[0].n;
    confere('apagar a conta inteira apaga tudo, sem erro', Number(sobrou) === 0);
    casa = null;
  }
} catch (e) {
  confere('a suíte quebrou', false, `${e.message}\n${e.stack?.split('\n').slice(1, 3).join('\n')}`);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id=$1', [casa]);
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
