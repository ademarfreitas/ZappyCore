/**
 * Cashback e reconquista, sem banco: a regra (configuração e formulário), a
 * conta do crédito e as mensagens do WhatsApp.
 */
import { configDoCashback, validaCashback, calculaCashback, PADRAO } from '../src/crm/cashback.js';
import { mensagemDeCashback, MODELOS } from '../src/crm/acoes.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

console.log('\nconfiguração');
confere('sem nada: desligado, com os padrões', JSON.stringify(configDoCashback(null)) === JSON.stringify(PADRAO));
const c = configDoCashback({ ligado: true, pct: 50, validade: 2, bonus: -1, minimo: 30 });
confere('fora dos limites: volta ao padrão', c.ligado && c.pct === 3 && c.validade === 90 && c.bonus === 10 && c.minimo === 30, JSON.stringify(c));
confere('"ligado" só com true de verdade', configDoCashback({ ligado: 'true' }).ligado === false);

console.log('\nformulário');
let v = validaCashback({ ligado: 'on', pct: '2,5', validade: '60', minimo: '1.000,00', bonus: '15', bonusValidade: '10' });
confere('números com vírgula e milhar', v.ok && v.dados.pct === 2.5 && v.dados.minimo === 1000 && v.dados.bonus === 15 && v.dados.ligado, JSON.stringify(v));
confere('percentual acima de 20%: recusa', /20%/.test(validaCashback({ pct: '25', validade: '60' }).erro));
confere('validade de 3 dias: recusa', /validade/.test(validaCashback({ pct: '3', validade: '3' }).erro));
confere('bônus negativo: recusa', /bônus/.test(validaCashback({ pct: '3', validade: '60', bonus: '-5' }).erro));
confere('bônus vazio vira zero (desliga o botão)', validaCashback({ pct: '3', validade: '60', bonus: '' }).dados.bonus === 0);

console.log('\na conta');
const on = configDoCashback({ ligado: true, pct: 5, minimo: 50 });
confere('5% de R$ 200 em dinheiro', calculaCashback(on, { total: 200, pagamentos: [{ forma: 'dinheiro', valor: 200 }] }) === 10);
confere('a parte paga com vale e na caderneta não conta', calculaCashback(on, { total: 200, pagamentos: [{ forma: 'vale', valor: 50 }, { forma: 'caderneta', valor: 50 }, { forma: 'pix', valor: 100 }] }) === 5);
confere('abaixo da compra mínima: nada', calculaCashback(on, { total: 49.99, pagamentos: [{ forma: 'dinheiro', valor: 49.99 }] }) === 0);
confere('tudo no vale: nada', calculaCashback(on, { total: 80, pagamentos: [{ forma: 'vale', valor: 80 }] }) === 0);
confere('desligado: nada', calculaCashback(configDoCashback({ pct: 5 }), { total: 200, pagamentos: [{ forma: 'dinheiro', valor: 200 }] }) === 0);
confere('arredonda em centavos', calculaCashback(configDoCashback({ ligado: true, pct: 3 }), { total: 33.33, pagamentos: [{ forma: 'pix', valor: 33.33 }] }) === 1);

console.log('\nmensagens');
const m = mensagemDeCashback('volta', { nome: 'Ana Paula Souza', empresa: 'Pet do Zé', saldo: 15, validade: '2026-10-21' });
confere('bônus de volta: primeiro nome, valor e validade', m.startsWith('Oi Ana!') && m.includes('Pet do Zé') && m.includes('R$ 15,00') && m.includes('21/10/2026') && !/\{/.test(m), m);
const m2 = mensagemDeCashback('cashback', { nome: 'Beto', empresa: 'Loja', saldo: 1234.5, validade: '2026-12-01' });
confere('sumindo com saldo: lembra o crédito', m2.includes('R$ 1.234,50') && m2.includes('01/12/2026'), m2);
confere('os três modelos existem e não prometem nada além do saldo', ['cashback', 'volta', 'vencendo'].every((k) => MODELOS[k] && MODELOS[k].includes('{saldo}')));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
