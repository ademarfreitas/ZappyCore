/**
 * Grade de produto e estoque entre lojas, sem banco: o formulário, as
 * combinações, os nomes e as sugestões de transferência.
 */
import { valoresDoEixo, validaGrade, combinacoes, nomeDaVariacao, MAX_COMBINACOES } from '../src/grade.js';
import { estoqueEntreLojas, validaTransferencia, chaveEntreLojas } from '../src/transferencia.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

console.log('\ngrade');
confere('valores: vírgula, barra, sem repetir, na ordem', JSON.stringify(valoresDoEixo('P, M /G; m ,, GG')) === '["P","M","G","GG"]');
let v = validaGrade({ nome: 'camiseta básica', preco: '59,90', custo: '25', eixo1_nome: 'Tamanho', eixo1_valores: 'P, M, G', eixo2_nome: 'Cor', eixo2_valores: 'Preta, Branca', codigos: '1' });
confere('formulário: nome com maiúscula, dois eixos, preço com vírgula', v.ok && v.dados.nome === 'Camiseta básica' && v.dados.eixos.length === 2 && v.dados.preco === 59.9 && v.dados.codigos, JSON.stringify(v));
const cs = combinacoes(v.dados.eixos);
confere('3 tamanhos × 2 cores = 6 combinações, tamanho por fora', cs.length === 6 && cs[0].Tamanho === 'P' && cs[0].Cor === 'Preta' && cs[1].Cor === 'Branca');
confere('nome da variação', nomeDaVariacao('Camiseta básica', v.dados.eixos, cs[3]) === 'Camiseta básica M Branca');
confere('só um eixo (numeração de calçado)', validaGrade({ nome: 'Tênis', preco: '199', eixo1_nome: 'Número', eixo1_valores: '37,38,39,40' }).dados?.eixos.length === 1);
confere('sem valores: pede os tamanhos', /tamanhos/.test(validaGrade({ nome: 'X', preco: '1' }).erros?.eixo1_valores ?? ''));
confere('combinações demais: recusa', /máximo/.test(validaGrade({ nome: 'X', preco: '1', eixo1_valores: Array.from({ length: 21 }, (_, i) => `T${i}`).join(','), eixo2_valores: Array.from({ length: 20 }, (_, i) => `C${i}`).join(',') }).erros?.eixo1_valores ?? '') && MAX_COMBINACOES === 200);
confere('eixos com o mesmo nome: recusa', !!validaGrade({ nome: 'X', preco: '1', eixo1_nome: 'Cor', eixo1_valores: 'a', eixo2_nome: 'cor', eixo2_valores: 'b' }).erros?.eixo2_nome);
confere('sem preço: pede', !!validaGrade({ nome: 'X', eixo1_valores: 'P' }).erros?.preco);

console.log('\nestoque entre lojas');
const lojas = [{ id: 'A', nome: 'Centro' }, { id: 'B', nome: 'Shopping' }];
const linhas = [
  { loja: 'A', id: 'a1', nome: 'Camiseta M', chave: 'camiseta m', codigo_barras: '2900000000017', estoque: 20, minimo: 5, vendeu30: 4 },
  { loja: 'B', id: 'b1', nome: 'Camiseta M', chave: 'camiseta m', codigo_barras: '2900000000017', estoque: 1, minimo: 6, vendeu30: 10 },
  { loja: 'A', id: 'a2', nome: 'Boné', chave: 'bone', codigo_barras: null, estoque: 3, minimo: null, vendeu30: 0 },
  { loja: 'B', id: 'b2', nome: 'Boné', chave: 'bone', codigo_barras: null, estoque: 0, minimo: null, vendeu30: 8 },
  { loja: 'A', id: 'a3', nome: 'Meia', chave: 'meia', codigo_barras: null, estoque: 2, minimo: 2, vendeu30: 1 },
  { loja: 'B', id: 'b3', nome: 'Meia', chave: 'meia', codigo_barras: null, estoque: 0, minimo: 3, vendeu30: 0 },
];
const e = estoqueEntreLojas(linhas, lojas);
confere('o mesmo produto nas duas lojas vira uma linha (código de barras ou nome)', e.produtos.length === 3 && e.produtos.find((p) => p.nome === 'Camiseta M').total === 21);
const cam = e.sugestoes.find((s) => s.produto === 'Camiseta M');
confere('falta 5 no Shopping, sobra 15 no Centro: manda 5', cam?.de === 'A' && cam.para === 'B' && cam.quantidade === 5 && cam.produtoId === 'a1', JSON.stringify(e.sugestoes));
const bone = e.sugestoes.find((s) => s.produto === 'Boné');
confere('zerado e vendendo, sem mínimo: manda o que sobra (até metade do mês)', bone?.quantidade === 3, JSON.stringify(bone));
confere('a doadora não fica abaixo do próprio mínimo (meia)', !e.sugestoes.some((s) => s.produto === 'Meia'));
confere('chave entre lojas', chaveEntreLojas({ codigo_barras: '789', nome: 'x' }) === 'cb:789' && chaveEntreLojas({ nome: 'Boné Azul' }).startsWith('nm:'));
let t = validaTransferencia({ destino: 'B', produto: ['11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', ''], quantidade: ['2', '3,5', '9'] }, lojas, 'A');
confere('transferência: soma o mesmo produto, ignora linha vazia', t.ok && t.itens.length === 1 && t.itens[0].quantidade === 5.5, JSON.stringify(t));
confere('para a própria loja: recusa', !!validaTransferencia({ destino: 'A', produto: ['11111111-1111-1111-1111-111111111111'], quantidade: ['1'] }, lojas, 'A').erro);
confere('para fora do grupo: recusa', !!validaTransferencia({ destino: 'Z', produto: ['11111111-1111-1111-1111-111111111111'], quantidade: ['1'] }, lojas, 'A').erro);

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
