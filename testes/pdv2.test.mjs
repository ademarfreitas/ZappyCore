/**
 * PDV, segunda leva, sem banco: o motor de promoções (o mesmo do navegador),
 * a validação do formulário e a conta da venda com promoção (não pede PIN).
 */
import { aplicaPromocoes, validaPromocao } from '../src/pdv/promocoes.js';
import { validaVendaPdv } from '../src/pdv/venda.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = '2026-10-06'; // terça (2)
const it = (o) => ({ produtoId: 'p1', categoria: 'Ração', quantidade: 1, preco: 100, precoTabela: 100, ...o });

console.log('\npromoções');
let r = aplicaPromocoes([it({ quantidade: 7 })], [{ id: 'a', nome: 'Leve 3 pague 2', tipo: 'leve_pague', produtoId: 'p1', leve: 3, pague: 2 }], HOJE);
confere('leve 3 pague 2: 7 unidades, 2 de graça', r[0].desconto === 200 && r[0].promocaoId === 'a', JSON.stringify(r));
r = aplicaPromocoes([it({ quantidade: 2.5 })], [{ id: 'a', nome: 'x', tipo: 'leve_pague', produtoId: 'p1', leve: 2, pague: 1 }], HOJE);
confere('leve/pague conta só unidades inteiras (2,5 kg → 1 grátis)', r[0].desconto === 100);
r = aplicaPromocoes([it({ quantidade: 2 })], [{ id: 'b', nome: '10% ração', tipo: 'percentual', categoria: 'ração', percentual: 10 }], HOJE);
confere('percentual por categoria (sem diferenciar maiúscula)', r[0].desconto === 20);
r = aplicaPromocoes([it({ quantidade: 2 })], [{ id: 'c', nome: 'Oferta', tipo: 'preco', produtoId: 'p1', preco: 79.9 }], HOJE);
confere('preço promocional', r[0].desconto === 40.2);
r = aplicaPromocoes([it({ quantidade: 11 }), it({ quantidade: 12 })], [{ id: 'd', nome: 'Atacado', tipo: 'atacado', produtoId: 'p1', minimo: 12, percentual: 15 }], HOJE);
confere('atacado: só a partir do mínimo', r[0].desconto === 0 && r[1].desconto === 180);
const varias = [
  { id: 'a', nome: '5% loja', tipo: 'percentual', percentual: 5 },
  { id: 'b', nome: '20% ração', tipo: 'percentual', categoria: 'Ração', percentual: 20 },
  { id: 'c', nome: 'Oferta', tipo: 'preco', produtoId: 'p1', preco: 90 },
];
r = aplicaPromocoes([it({ quantidade: 1 })], varias, HOJE);
confere('várias valem: fica a de MAIOR desconto, sem somar', r[0].promocaoId === 'b' && r[0].desconto === 20);
r = aplicaPromocoes([it({ preco: 95 })], varias, HOJE);
confere('preço mexido à mão: nenhuma promoção', r[0].desconto === 0 && r[0].promocaoId === null);
r = aplicaPromocoes([{ produtoId: null, categoria: null, quantidade: 1, preco: 50, precoTabela: null }], varias, HOJE);
confere('item avulso (sem cadastro): nem a da loja toda', r[0].desconto === 0);
r = aplicaPromocoes([it()], [{ id: 'e', nome: 'Terça', tipo: 'percentual', percentual: 10, dias: [2] }, { id: 'f', nome: 'Quarta', tipo: 'percentual', percentual: 30, dias: [3] }], HOJE);
confere('dias da semana: terça vale, quarta não', r[0].promocaoId === 'e');
r = aplicaPromocoes([it()], [{ id: 'g', nome: 'Velha', tipo: 'percentual', percentual: 10, fim: '2026-10-05' }, { id: 'h', nome: 'Futura', tipo: 'percentual', percentual: 10, inicio: '2026-10-07' }, { id: 'i', nome: 'Off', tipo: 'percentual', percentual: 10, ativa: false }], HOJE);
confere('fora do período ou encerrada: não vale', r[0].desconto === 0);
r = aplicaPromocoes([it({ quantidade: 1, preco: 10, precoTabela: 10 })], [{ id: 'c', nome: 'x', tipo: 'preco', produtoId: 'p1', preco: 12 }], HOJE);
confere('preço "promocional" maior que o de tabela: não vale', r[0].desconto === 0);
confere('a função vai para o navegador como texto e continua funcionando', new Function(`return (${aplicaPromocoes.toString()})`)()([it({ quantidade: 3 })], [{ id: 'a', nome: 'x', tipo: 'leve_pague', produtoId: 'p1', leve: 3, pague: 2 }], HOJE)[0].desconto === 100);
// propriedade: o desconto nunca passa do item, nunca é negativo
let lei = true;
for (let k = 0; k < 500 && lei; k++) {
  const q = Math.round(Math.random() * 3000) / 100, preco = Math.round(Math.random() * 50000) / 100;
  const ps = [{ id: 'a', nome: 'a', tipo: ['percentual', 'preco', 'leve_pague', 'atacado'][k % 4], produtoId: 'p1', percentual: (k % 90) + 1, preco: Math.random() * 600, leve: 2 + (k % 5), pague: 1, minimo: 2 + (k % 10) }];
  const d = aplicaPromocoes([it({ quantidade: q, preco, precoTabela: preco })], ps, HOJE)[0].desconto;
  lei = d >= 0 && d <= Math.round(q * preco * 100) / 100 + 0.001;
}
confere('lei: 0 ≤ desconto ≤ valor do item (500 casos)', lei);

console.log('\nformulário');
confere('leve/pague precisa de N > M', validaPromocao({ nome: 'x', tipo: 'leve_pague', leve: '2', pague: '2' }).erro !== undefined);
confere('preço promocional precisa de produto', /produto/.test(validaPromocao({ nome: 'x', tipo: 'preco', preco: '10' }).erro));
confere('percentual com vírgula', validaPromocao({ nome: 'x', tipo: 'percentual', percentual: '12,5' }).dados?.percentual === 12.5);
confere('fim antes do início', /fim/.test(validaPromocao({ nome: 'x', tipo: 'percentual', percentual: '10', inicio: '2026-10-10', fim: '2026-10-01' }).erro));
confere('dias da semana viram números', JSON.stringify(validaPromocao({ nome: 'x', tipo: 'percentual', percentual: '10', dias: ['2', '9', 'a'] }).dados.dias) === '[2]');

console.log('\na venda com promoção');
const v = validaVendaPdv({ itens: [{ produtoId: '11111111-1111-1111-1111-111111111111', quantidade: 3, preco: 100, precoTabela: 100, promo: 100, promocaoId: '22222222-2222-2222-2222-222222222222' }],
  pagamentos: [{ forma: 'dinheiro', valor: 200 }] });
confere('total desconta a promoção; o % de desconto à mão é zero (não pede PIN)', v.ok && v.total === 200 && v.promo === 100 && v.pctDesconto === 0, JSON.stringify(v));
const v2 = validaVendaPdv({ itens: [{ produtoId: '11111111-1111-1111-1111-111111111111', quantidade: 3, preco: 100, precoTabela: 100, desconto: 20, promo: 100 }], pagamentos: [{ forma: 'dinheiro', valor: 180 }] });
confere('desconto à mão por cima da promoção: o % é sobre o que sobrou (20 de 200 = 10%)', v2.ok && v2.pctDesconto === 10, JSON.stringify(v2));
confere('promoção + desconto maior que o item: recusa', !validaVendaPdv({ itens: [{ produtoId: '11111111-1111-1111-1111-111111111111', quantidade: 1, preco: 100, desconto: 60, promo: 50 }], pagamentos: [{ forma: 'dinheiro', valor: 1 }] }).ok);

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
