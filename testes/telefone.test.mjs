/**
 * Telefone, sem banco.
 *
 * Esta suíte existe por causa de dois bugs que só apareceram com dado de
 * verdade: o módulo inventava nono dígito em telefone FIXO, e lia número dos
 * EUA como brasileiro. Os dois viram teste aqui para não voltarem.
 */
import { nacional, variacoes, paraWhats, bonito } from '../src/telefone.js';
import { interpreta } from '../src/parser.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

console.log('\nnacional: só Brasil');
confere('celular com máscara', nacional('(11) 99999-8888') === '11999998888');
confere('celular com +55', nacional('+55 11 99999-8888') === '11999998888');
confere('celular colado com país', nacional('5511999998888') === '11999998888');
confere('fixo de 10 dígitos', nacional('1133334444') === '1133334444');
confere('zero à esquerda some', nacional('011999998888') === '11999998888');
confere('DDD 55 com 8 dígitos não é país', nacional('5533334444') === '5533334444');
confere('estrangeiro não é nacional', nacional('+39 333 123 4567') === null);
confere('curto demais é null', nacional('99998888') === null);
confere('longo demais é null', nacional('1199999888899') === null);
confere('DDD inválido é null', nacional('0199999888') === null && nacional('1099999888') === null);
confere('texto é null', nacional('abacaxi') === null && nacional('') === null && nacional(null) === null);

console.log('\nvariações do nono dígito');
confere('com nono acha os dois', variacoes('11999998888').join(',') === '11999998888,1199998888');
confere('sem nono acha os dois', variacoes('1199998888').join(',') === '1199998888,11999998888');
confere('fixo não ganha variação errada', variacoes('1133334444').includes('1133334444'));

console.log('\nparaWhats: E.164 para o wa.me');
confere('celular BR ganha país', paraWhats('11 99999-8888') === '5511999998888');
confere('celular BR de 8 dígitos ganha o nono', paraWhats('11 9999-8888') === '5511999998888');
// o bug: fixo NUNCA teve nono dígito — pôr o 9 cria um número que não existe
confere('fixo NÃO ganha nono dígito', paraWhats('11 3333-4444') === '551133334444', paraWhats('11 3333-4444'));
confere('fixo 2xxx também não', paraWhats('1122223333') === '551122223333');
confere('celular que já tem tudo não muda', paraWhats('5511999998888') === '5511999998888');
confere('com + e país BR dá o mesmo', paraWhats('+55 11 99999-8888') === '5511999998888');
// o outro bug: +1 415 555 2671 e o DDD 14 têm os MESMOS onze dígitos
confere('EUA com + fica EUA', paraWhats('+1 415 555 2671') === '14155552671');
confere('sem + os mesmos dígitos viram BR', paraWhats('14155552671') === '5514155552671');
confere('Itália com +', paraWhats('+39 333 123 4567') === '393331234567');
confere('Itália sem + (12 dígitos) continua Itália', paraWhats('393331234567') === '393331234567');
confere('lixo é null', paraWhats('123') === null && paraWhats('abacaxi') === null && paraWhats('') === null);
confere('número absurdo é null', paraWhats('1'.repeat(20)) === null);

console.log('\nbonito: o que aparece na tela');
confere('celular BR', bonito('5511999998888') === '(11) 99999-8888');
confere('fixo BR', bonito('551133334444') === '(11) 3333-4444');
confere('estrangeiro sai com +', bonito('+39 333 123 4567') === '+393331234567');
confere('inválido é null', bonito('123') === null);

console.log('\no telefone dentro da frase de cadastro');
const P = (t) => interpreta(t, '2026-09-23');
const c1 = P('cadastrar cliente Ademar Freitas telefone 11 99999-8888');
confere('separa nome e telefone', c1.nome === 'Ademar Freitas' && c1.telefone === '11999998888', JSON.stringify(c1));
const c2 = P('cadastrar cliente Ademar Freitas whatsapp +5511999998888');
confere('entende "whatsapp"', c2.nome === 'Ademar Freitas' && c2.telefone === '5511999998888');
const c3 = P('cadastrar cliente Loja do Bairro');
confere('sem telefone continua funcionando', c3.nome === 'Loja do Bairro' && c3.telefone === null);
// valor solto é muito mais comum que telefone: não pode virar telefone
const c4 = P('cadastrar cliente Loja 2000');
confere('número solto não vira telefone', c4.nome === 'Loja 2000' && c4.telefone === null);
const c5 = P('cadastrar fornecedor Silva telefone 11999998888');
confere('fornecedor não guarda telefone (cobrança é de cliente)', c5.telefone === null);
const c6 = P('cadastrar cliente Zé celular 11988887777');
confere('entende "celular"', c6.nome === 'Zé' && c6.telefone === '11988887777', JSON.stringify(c6));

console.log('\na carteira de cobrança no WhatsApp');
for (const f of ['cobrar', 'cobranças', 'quem cobrar', 'quem eu tenho que cobrar', 'a cobrar']) {
  confere(`"${f}" abre a carteira`, P(f).intencao === 'cobrancas');
}
confere('"cobrar 500 do João" NÃO é a carteira', P('cobrar 500 do João').intencao !== 'cobrancas');

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
