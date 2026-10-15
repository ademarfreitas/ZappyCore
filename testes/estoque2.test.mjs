/**
 * Estoque e compras, sem banco: lote e validade (FEFO), as três vias da nota
 * de compra, o rateio do frete, os estados do pedido de compra, a sugestão
 * que desconta o que está a caminho, a devolução ao fornecedor e o estoque
 * em trânsito no total do grupo.
 */
import { planoFefo, dataDeValidade, limpaLote } from '../src/lote.js';
import { despesasSemRateio, rateia, confereTresVias, somaRecebido, lotesDoItem } from '../src/compras/tres-vias.js';
import { leNotaXml } from '../src/compras/nota-xml.js';
import { validaEscolhas } from '../src/compras/entrada.js';
import { validaDevolucao } from '../src/compras/devolucao.js';
import { transicaoValida, situacaoDepoisDaEntrada, sugere, faltaChegar, TRANSICOES } from '../src/reposicao.js';
import { estoqueEntreLojas } from '../src/transferencia.js';
import { skuDaVariacao } from '../src/grade.js';
import { permissaoDaRota } from '../src/perfis.js';
import { nfeAmostra } from './nfe-amostra.mjs';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const U = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

console.log('\nlote e validade');
const HOJE = '2026-10-13';
const lotes = [
  { id: 'a', lote: 'A', validade: '2026-12-31', quantidade: 10, criado_em: '1' },
  { id: 'b', lote: 'B', validade: '2026-11-15', quantidade: 4, criado_em: '2' },
  { id: 'v', lote: 'VENCIDO', validade: '2026-10-01', quantidade: 5, criado_em: '0' },
  { id: 's', lote: 'SEM', validade: null, quantidade: 3, criado_em: '3' },
];
let p = planoFefo(lotes, 6, HOJE);
confere('FEFO: sai primeiro o que vence antes (B: 4), depois A (2); o vencido fica', p.usa.length === 2 && p.usa[0].id === 'b' && p.usa[0].quantidade === 4 && p.usa[1].id === 'a' && p.usa[1].quantidade === 2 && p.falta === 0, JSON.stringify(p));
p = planoFefo(lotes, 17, HOJE);
confere('sem validade sai depois dos que vencem; o vencido só quando não há mais lote bom', p.usa.map((x) => x.id).join() === 'b,a,s' && p.falta === 0);
p = planoFefo(lotes, 25, HOJE);
confere('acabaram os bons: consome o vencido (marcado) e o que sobra fica sem lote', p.usa.at(-1).id === 'v' && p.usa.at(-1).vencido && p.usa.at(-1).quantidade === 5 && p.falta === 3, JSON.stringify(p));
confere('validade: dd/mm/aaaa, aaaa-mm-dd, mm/aaaa (fim do mês), inválida', dataDeValidade('31/12/2026') === '2026-12-31' && dataDeValidade('2027-01-05') === '2027-01-05'
  && dataDeValidade('02/2028') === '2028-02-29' && dataDeValidade('31/02/2026') === null && dataDeValidade('') === null);
confere('lote limpo ("Lote  L-12" → "L-12")', limpaLote('Lote  L-12 ') === 'L-12');

console.log('\nrateio do frete, seguro e outras despesas');
const nota = leNotaXml(nfeAmostra());
confere('a amostra já traz o frete no item: nada a ratear', despesasSemRateio(nota) === 0 && nota.totais.seguro === 0);
// frete só no total (o item não traz vFrete): 20 a ratear
const soNoTotal = leNotaXml(nfeAmostra().replace('<vFrete>20.00</vFrete><vDesc>10.00</vDesc></prod>', '<vDesc>10.00</vDesc></prod>').replace('<vNF>561.00</vNF>', '<vSeg>5.00</vSeg><vOutro>3.00</vOutro><vNF>569.00</vNF>'));
confere('frete 20 + seguro 5 + outras 3 só no total = 28 a ratear', despesasSemRateio(soNoTotal) === 28, despesasSemRateio(soNoTotal));
const r = rateia([{ n: 1, base: 470 }, { n: 2, base: 35 }], 28);
confere('rateio proporcional ao valor: 470/505 × 28 = 26,06 e 35/505 × 28 = 1,94 (fecha em 28)', r[1] === 26.06 && r[2] === 1.94 && Math.round((r[1] + r[2]) * 100) === 2800, JSON.stringify(r));
const r3 = rateia([{ n: 1, base: 1 }, { n: 2, base: 1 }, { n: 3, base: 1 }], 10);
confere('o centavo do arredondamento não some: 3,34 + 3,33 + 3,33', Math.round((r3[1] + r3[2] + r3[3]) * 100) === 1000 && r3[1] === 3.34, JSON.stringify(r3));
confere('nada a ratear: zero em todos', Object.values(rateia([{ n: 1, base: 10 }], 0)).every((x) => x === 0));

console.log('\nas três vias');
const P1 = U(1), P2 = U(2), P3 = U(3);
const pedido = [{ produtoId: P1, nome: 'Camiseta', quantidade: 30, custo: 20, recebido: 0 }, { produtoId: P3, nome: 'Boné', quantidade: 5, custo: 15 }];
let t = confereTresVias([
  { n: 1, nome: 'Camiseta', produtoId: P1, quantidadeNota: 24, recebido: 12, custo: 21.92 },
  { n: 2, nome: 'Fita', produtoId: P2, quantidadeNota: 10, recebido: 10, custo: 3.5 },
], pedido);
const cam = t.itens[0];
confere('camiseta: pedido 30, nota 24 (quantidade); 20 → 21,92 (preço); chegaram 12 de 24 (faltou)', cam.pedida === 30 && cam.divergencias.map((d) => d.tipo).join() === 'quantidade,preco,faltou', JSON.stringify(cam.divergencias));
confere('fita: não estava no pedido', t.itens[1].divergencias[0].tipo === 'nao_pedido');
confere('boné: pedido e não veio na nota', t.faltou.length === 1 && t.faltou[0].nome === 'Boné' && t.faltou[0].falta === 5);
confere('total de divergências = 3 + 1 + 1', t.total === 5, t.total);
t = confereTresVias([{ n: 1, nome: 'Camiseta', produtoId: P1, quantidadeNota: 30, recebido: 30, custo: 20.1 }], [pedido[0]]);
confere('preço dentro de 1% e quantidade igual: sem divergência', t.total === 0, JSON.stringify(t));
t = confereTresVias([{ n: 1, nome: 'X', produtoId: P1, quantidadeNota: 5, recebido: 5, custo: 1 }], null);
confere('sem pedido: só confere o que chegou com a nota', t.total === 0 && t.itens[0].pedida === null);
const depois = somaRecebido(pedido, [{ produtoId: P1, quantidade: 12 }]);
confere('o que chegou soma no pedido (12 de 30) e o pedido fica "parcial"', depois[0].recebido === 12 && faltaChegar(depois[0]) === 18 && situacaoDepoisDaEntrada(depois) === 'parcial');
const tudo = somaRecebido(depois, [{ produtoId: P1, quantidade: 18 }, { produtoId: P3, quantidade: 5 }]);
confere('chegou o resto: "recebido"', situacaoDepoisDaEntrada(tudo) === 'recebido');
confere('nada chegou: a situação não muda', situacaoDepoisDaEntrada(pedido) === null);
confere('lote do item: o rastro da nota (na unidade dela × fator), cortado no que chegou',
  JSON.stringify(lotesDoItem({ rastro: [{ lote: 'L1', quantidade: 1, validade: '2027-01-31' }, { lote: 'L2', quantidade: 1, validade: '2027-03-31' }], recebido: 18, fator: 12 }))
    === JSON.stringify([{ lote: 'L1', validade: '2027-01-31', quantidade: 12 }, { lote: 'L2', validade: '2027-03-31', quantidade: 6 }]));
confere('o lote digitado vale para tudo o que chegou', lotesDoItem({ lote: 'X9', validade: null, recebido: 7 })[0].quantidade === 7);
const comRastro = leNotaXml(nfeAmostra().replace('<cEANTrib>7891000315507</cEANTrib>', '<cEANTrib>7891000315507</cEANTrib><rastro><nLote>LT-77</nLote><qLote>2.000</qLote><dFab>2026-09-01</dFab><dVal>2027-03-31</dVal></rastro>'));
confere('a nota com <rastro> traz lote e validade do item', comRastro.itens[0].rastro.length === 1 && comRastro.itens[0].rastro[0].lote === 'LT-77' && comRastro.itens[0].rastro[0].validade === '2027-03-31', JSON.stringify(comRastro.itens[0].rastro));

console.log('\no que chegou (validaEscolhas)');
let v = validaEscolhas(nota, { 1: { acao: 'novo', nome: 'Camiseta', preco: '39,90', fator: '12', recebido: '1' }, 2: { acao: 'novo', nome: 'Fita', preco: '7', fator: '1' } });
confere('chegou 1 das 2 caixas; vazio = tudo o que a nota cobra', v.ok && v.escolhas[0].recebido === 1 && v.escolhas[1].recebido === 10, JSON.stringify(v));
v = validaEscolhas(nota, { 1: { acao: 'novo', nome: 'Camiseta', preco: '1', fator: '12', recebido: '3' }, 2: { acao: 'pular' } });
confere('chegou mais do que a nota cobra: recusa', !v.ok && /chegou mais/.test(v.erros[0]));
v = validaEscolhas(nota, { 1: { acao: 'novo', nome: 'Camiseta', preco: '1', fator: '12', lote: 'lote A1', validade: '12/2027', custo: '22,5' }, 2: { acao: 'pular' } });
confere('lote, validade (mês/ano) e custo corrigido', v.ok && v.escolhas[0].lote === 'A1' && v.escolhas[0].validade === '2027-12-31' && v.escolhas[0].custo === 22.5, JSON.stringify(v.escolhas?.[0]));
v = validaEscolhas(nota, { 1: { acao: 'novo', nome: 'Camiseta', preco: '1', fator: '12', validade: '45/2027' }, 2: { acao: 'pular' } });
confere('validade inválida: recusa', !v.ok && /validade/.test(v.erros[0]));

console.log('\npedido de compra: estados');
confere('rascunho → enviado → parcial → recebido', transicaoValida('rascunho', 'enviado') && transicaoValida('enviado', 'parcial') && transicaoValida('parcial', 'parcial') && transicaoValida('parcial', 'recebido'));
confere('cancela de rascunho, enviado ou parcial', ['rascunho', 'enviado', 'parcial'].every((s) => transicaoValida(s, 'cancelado')));
confere('não pula etapa nem volta: rascunho → recebido, recebido → enviado, cancelado → enviado', !transicaoValida('rascunho', 'recebido') && !transicaoValida('rascunho', 'parcial')
  && !transicaoValida('recebido', 'enviado') && !transicaoValida('cancelado', 'enviado') && !transicaoValida('recebido', 'cancelado'));
confere('recebido e cancelado são o fim', TRANSICOES.recebido.length === 0 && TRANSICOES.cancelado.length === 0);

console.log('\nsugestão de compra desconta o que está a caminho');
// vende 2/dia, prazo 7 + 30 de cobertura = 74; mínimo 6; tem 20 → 60
confere('sem nada a caminho: 2 × 37 + 6 − 20 = 60', sugere({ estoque: 20, minimo: 6, vendido60: 120, prazo: 7 }).quantidade === 60);
confere('com 25 num pedido aberto e 10 em transferência: 25', sugere({ estoque: 20, minimo: 6, vendido60: 120, prazo: 7, chegando: 35 }).quantidade === 25);
confere('já está tudo a caminho: nada a pedir', sugere({ estoque: 20, minimo: 6, vendido60: 120, prazo: 7, chegando: 80 }).quantidade === 0);

console.log('\nestoque em trânsito no total do grupo');
const lojas = [{ id: 'm' }, { id: 'f' }];
const e = estoqueEntreLojas([{ loja: 'm', id: 'p1', nome: 'Ração', estoque: 10, minimo: 5 }, { loja: 'f', id: 'p2', nome: 'Ração', estoque: 0, minimo: 6 }],
  lojas, [{ nome: 'Ração', para: 'f', quantidade: 6 }]);
confere('10 na matriz + 0 na filial + 6 na estrada = 16 no grupo; a filial vê 6 chegando', e.produtos[0].total === 16 && e.produtos[0].transito === 6 && e.produtos[0].lojas.f.chegando === 6);
confere('o que já está a caminho não vira sugestão de novo', e.sugestoes.length === 0, JSON.stringify(e.sugestoes));

console.log('\ngrade: SKU por variação');
confere('SKU legível: CAMBAS-M-PRETA', skuDaVariacao('Camiseta Básica', [{ nome: 'Tamanho' }, { nome: 'Cor' }], { Tamanho: 'M', Cor: 'Preta' }) === 'CAMBAS-M-PRETA');

console.log('\ndevolução ao fornecedor');
let d = validaDevolucao({ fornecedor: U(9), destino: 'credito', produto: [U(1), '', ''], quantidade: ['2,5', '', ''], lote: ['lote V1', '', ''] });
confere('uma linha preenchida, quantidade com vírgula, lote limpo; as vazias somem', d.ok && d.itens.length === 1 && d.itens[0].quantidade === 2.5 && d.itens[0].lote === 'V1', JSON.stringify(d));
d = validaDevolucao({ fornecedor: '', destino: 'outro', produto: ['nao-achei'], quantidade: ['1'] });
confere('sem fornecedor, destino inválido e produto fora da lista: os três erros', !d.ok && d.erros.length === 3, JSON.stringify(d));
confere('vazia: pede o que volta', /o que volta/.test(validaDevolucao({ fornecedor: U(9), destino: 'receber', produto: [], quantidade: [] }).erros[0]));

console.log('\nquem pode');
confere('devolução, depósitos e lotes: ver é do estoque, mexer é de quem movimenta',
  ['/compras/devolucao', '/estoque/depositos', '/estoque/lotes'].every((c) => permissaoDaRota('GET', c) === 'estoque.ver' && permissaoDaRota('POST', c) === 'estoque.movimentar'));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
