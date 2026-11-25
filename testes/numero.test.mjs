import { achaValor, achaQuantidade, achaParcelas, achaDiaDeVencimento } from '../src/numero.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const v = (t) => achaValor(t)?.valor ?? null;

console.log('\no ponto e a vírgula — onde o outro projeto quebrou');
confere('"1200.50" é mil e duzentos e cinquenta centavos', v('paguei 1200.50') === 1200.5, String(v('paguei 1200.50')));
confere('"1.200" é mil e duzentos', v('paguei 1.200') === 1200, String(v('paguei 1.200')));
confere('"1.200,50" junta os dois', v('paguei 1.200,50') === 1200.5, String(v('paguei 1.200,50')));
confere('"1200,50" com vírgula decimal', v('paguei 1200,50') === 1200.5);
confere('"1.200.000" é um milhão e duzentos mil', v('1.200.000') === 1200000, String(v('1.200.000')));
confere('"1200" simples', v('paguei 1200') === 1200);

console.log('\nmultiplicadores');
confere('"2k" é dois mil', v('vendi 2k') === 2000, String(v('vendi 2k')));
confere('"2 mil" é dois mil', v('vendi 2 mil') === 2000, String(v('vendi 2 mil')));
confere('"1,5k" é mil e quinhentos', v('vendi 1,5k') === 1500, String(v('vendi 1,5k')));
confere('"2 mi" é dois milhões', v('2 mi') === 2000000, String(v('2 mi')));

console.log('\nformatos que a pessoa escreve');
confere('com R$', v('R$ 350,00') === 350);
confere('com R$ colado', v('R$350') === 350);
confere('"10 reais cada"', v('10 reais cada') === 10);
confere('no meio da frase', v('vendi 500 cervejas para o João') === 500);
confere('sem número não acha', v('vendi cerveja pro João') === null);
confere('texto vazio não quebra', v('') === null && v(null) === null);

console.log('\no que NÃO é valor');
confere('"3x" é parcela, não valor', v('em 3x') === null, String(v('em 3x')));
confere('mas "300 em 3x" pega o 300', v('300 em 3x') === 300, String(v('300 em 3x')));
confere('"dia 10" é data, não valor', v('vence dia 10') === null, String(v('vence dia 10')));
confere('mas "500 dia 10" pega o 500', v('500 dia 10') === 500, String(v('500 dia 10')));

console.log('\nquantidade');
confere('"vendi 5 camisetas"', achaQuantidade('vendi 5 camisetas')?.quantidade === 5);
confere('"500 cervejas longneck"', achaQuantidade('vendi 500 cervejas longneck')?.quantidade === 500);
confere('"10 reais" não é quantidade', achaQuantidade('10 reais') === null);
confere('"3 vezes" não é quantidade', achaQuantidade('em 3 vezes') === null);
confere('sem produto não acha', achaQuantidade('vendi 500') === null);

console.log('\nparcelas');
confere('"em 3x"', achaParcelas('vendi 900 em 3x') === 3);
confere('"3 vezes"', achaParcelas('vendi 900 em 3 vezes') === 3);
confere('"parcelado em 4"', achaParcelas('parcelado em 4') === 4);
confere('"10x"', achaParcelas('geladeira 2400 em 10x') === 10);
confere('1x não é parcelamento', achaParcelas('em 1x') === null);
confere('99x é absurdo e não conta', achaParcelas('em 99x') === null);
confere('sem parcela é null', achaParcelas('vendi 900') === null);

console.log('\nvalor da parcela vira total (auditoria 2)');
confere('"em 3x de 100" → 300', v('vendi em 3x de 100 no cartão') === 300);
confere('"em 10 vezes de 50" → 500 (antes: 10)', v('vendi em 10 vezes de 50 pra maria') === 500);
confere('"3 parcelas de 200" → 600 (antes: 3)', v('paguei 3 parcelas de 200 da geladeira') === 600);
confere('"10x de 299,90" → 2999', v('comprei geladeira em 10x de 299,90') === 2999);
confere('total dito antes vale: "300 em 3x de 100" → 300', v('vendi 300 em 3x de 100') === 300);
confere('"1200 em 12x" continua 1200', v('vendi 1200 em 12x') === 1200);
confere('"600 em 3 vezes" continua 600', v('paguei 600 em 3 vezes') === 600);
confere('"2 parcelas" sozinho não é valor', v('paguei 2 parcelas') === null);

console.log('\nvencimento');
confere('"dia 10"', achaDiaDeVencimento('vence dia 10') === 10);
confere('"para o dia 5"', achaDiaDeVencimento('para o dia 5') === 5);
confere('dia 45 não existe', achaDiaDeVencimento('dia 45') === null);
confere('sem dia é null', achaDiaDeVencimento('vendi 500') === null);
confere('"2 mil e 300" é 2300 (antes ficava 2000)', v('vendi 2 mil e 300 pro João no pix') === 2300 && v('recebi 2 mil e 500 do Zé') === 2500);
confere('"2 mil e 3 camisetas": o 3 é quantidade', v('vendi 2 mil e 3 camisetas') === 2000);
confere('"3 m de tecido" não é R$ 3 milhões', v('vendi 3 m de tecido por 50') !== 3000000 && v('5 mi') === 5000000);
confere('"50 reais e 30 centavos" é 50,30', v('50 reais e 30 centavos') === 50.3 && v('R$ 12 e 5 centavos') === 12.05);
confere('"50,90 e 30 centavos" não soma de novo', v('50,90 e 30 centavos') === 50.9);

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
