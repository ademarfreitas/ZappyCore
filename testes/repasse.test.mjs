/**
 * Conciliação da maquininha, sem banco: achar as vendas que um depósito paga.
 */
import { encontraRepasse, tolerancia } from '../src/pdv/repasse.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const u = (chave, dia, bruto, pct = 2) => ({ chave, dia, bruto, taxa: Math.round(bruto * pct) / 100, liquido: Math.round(bruto * (100 - pct)) / 100 });
const lista = [
  u('a', '2026-10-01', 100), u('b', '2026-10-01', 200), u('c', '2026-10-02', 50),
  u('d', '2026-10-03', 80), u('e', '2026-10-04', 120), u('f', '2026-10-05', 300),
];

let r = encontraRepasse(294, '2026-10-01', lista);
confere('um dia: 01/10 (R$ 300 bruto − 2%)', r?.modo === 'dia' && r.chaves.join() === 'a,b' && r.diferenca === 0, JSON.stringify(r));
r = encontraRepasse(293, '2026-10-01', lista);
confere('a operadora cobrou R$ 1 a mais: aceita e mostra a diferença', r?.chaves.join() === 'a,b' && r.diferenca === -1, JSON.stringify(r));
r = encontraRepasse(49 + 78.4 + 117.6, '2026-10-05', lista);
confere('fim de semana que cai junto: 02 a 04/10', r?.modo === 'periodo' && r.chaves.join() === 'c,d,e', JSON.stringify(r));
r = encontraRepasse(98 + 294, '2026-10-06', lista);
confere('combinação exata de vendas soltas (a+f com b? não: a+f)', r?.chaves.sort().join() === 'a,f' || r?.modo === 'combinacao', JSON.stringify(r));
confere('nada fecha: null', encontraRepasse(12.34, '2026-10-02', lista) === null);
confere('fora da janela (um mês depois): null', encontraRepasse(294, '2026-11-15', lista) === null);
r = encontraRepasse(300.5, '2026-10-01', lista);
confere('depósito maior que o bruto: não aceita como "taxa menor"', r === null || r.chaves.join() !== 'a,b', JSON.stringify(r));
confere('tolerância: R$ 0,10 ou 1,5% do bruto', tolerancia(2) === 0.1 && tolerancia(1000) === 15);
// estorno de cartão desconta do depósito
const comEstorno = [u('a', '2026-10-01', 100), { chave: 'x', dia: '2026-10-01', bruto: -30, taxa: 0, liquido: -30 }];
r = encontraRepasse(68, '2026-10-01', comEstorno);
confere('estorno no cartão: o depósito vem menor e fecha', r?.chaves.length === 2 && r.diferenca === 0, JSON.stringify(r));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
