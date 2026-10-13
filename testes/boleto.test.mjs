/**
 * Boleto e CNAB 240, sem banco: dígitos verificadores com exemplos conhecidos,
 * fator de vencimento (base antiga e a nova de 22/02/2025), linha digitável
 * de ida e volta, nosso número do Bradesco, as posições da remessa e a
 * leitura do retorno.
 */
import * as B from '../src/cobranca/boleto.js';
import * as C from '../src/cobranca/cnab.js';
import { barrasSvg } from '../src/cobranca/html.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};

console.log('\nmódulos 10 e 11');
// exemplo publicado do Banco do Brasil (R$ 1,00, fator 3737)
const BB = '00193373700000001000500940144816060680935031';
confere('código de barras do BB: DV geral 3 confere (módulo 11)', B.codigoValido(BB) && B.dvCodigoDeBarras(BB.slice(0, 4) + BB.slice(5)) === 3);
confere('linha digitável do BB igual à publicada (módulo 10 nos 3 campos)', B.linhaDigitavel(BB) === '00190.50095 40144.816069 06809.350314 3 37370000000100', B.linhaDigitavel(BB));
confere('da linha de volta ao código', B.codigoDaLinha('00190.50095 40144.816069 06809.350314 3 37370000000100') === BB);
confere('linha com um dígito trocado é recusada', B.codigoDaLinha('00190.50095 40144.816069 06809.350324 3 37370000000100') === null);
confere('código com o DV errado é recusado', !B.codigoValido(`${BB.slice(0, 4)}4${BB.slice(5)}`));
confere('módulo 10: 01230067896 → 3 (exemplo FEBRABAN)', B.modulo10('01230067896') === 3, B.modulo10('01230067896'));
confere('DV geral: resto 0, 10 e 11 viram 1', B.dvCodigoDeBarras('0'.repeat(43)) === 1);

console.log('\nfator de vencimento');
confere('03/07/2000 = 1000 (base antiga)', B.fatorVencimento('2000-07-03') === 1000);
confere('31/12/2007 = 3737 (o exemplo do BB)', B.fatorVencimento('2007-12-31') === 3737);
confere('21/02/2025 = 9999, o último da base antiga', B.fatorVencimento('2025-02-21') === 9999);
confere('22/02/2025 = 1000, a nova base', B.fatorVencimento('2025-02-22') === 1000);
confere('10/11/2026 = 1626', B.fatorVencimento('2026-11-10') === 1626, B.fatorVencimento('2026-11-10'));
confere('o fator volta à data pela base mais perto', B.dataDoFator(1626, '2026-10-13') === '2026-11-10' && B.dataDoFator(3737, '2007-12-01') === '2007-12-31');

console.log('\nbancos');
confere('Bradesco: nosso número 19/00000000002-8 (exemplo do manual)', B.BANCOS['237'].nossoNumero({ carteira: '19' }, 2) === '19/00000000002-8', B.BANCOS['237'].nossoNumero({ carteira: '19' }, 2));
const bb = B.montaBoleto({ banco: '001', agencia: '1234', conta: '56789', carteira: '17', convenio: '1234567' }, { sequencial: 42, vencimento: '2026-11-10', valor: 150.75 });
confere('BB convênio 7: nosso número de 17 dígitos', bb.nossoNumero === '12345670000000042', bb.nossoNumero);
confere('BB: código com banco, moeda, fator, valor e campo livre no lugar', bb.codigo.startsWith('0019') && bb.codigo.slice(5, 9) === '1626' && bb.codigo.slice(9, 19) === '0000015075'
  && bb.codigo.slice(19) === '0000001234567000000004217' && B.codigoValido(bb.codigo), bb.codigo);
confere('BB: a linha volta ao mesmo código', B.codigoDaLinha(bb.linha) === bb.codigo);
const it = B.montaBoleto({ banco: '341', agencia: '0057', conta: '12345', carteira: '109', convenio: null }, { sequencial: 12345678, vencimento: '2026-11-10', valor: 10 });
confere('Itaú: campo livre de 25 e código válido', it.codigo.length === 44 && B.codigoValido(it.codigo) && it.codigo.slice(19, 22) === '109');
confere('BB com convênio de 6 dígitos: recusado com o motivo', /7 dígitos/.test(B.montaBoleto({ banco: '001', agencia: '1', conta: '1', carteira: '17', convenio: '123456' }, { sequencial: 1, vencimento: '2026-11-10', valor: 1 }).erro ?? ''));
confere('banco sem campo livre aqui: só a remessa', B.montaBoleto({ banco: '756' }, { sequencial: 7, vencimento: '2026-11-10', valor: 1 }).semCodigo === true);

console.log('\ncódigo de barras desenhado (Intercalado 2 de 5)');
const svg = barrasSvg(bb.codigo);
// 4 do início + 44 dígitos × 5 barras ÷ 2 + 2 do fim = 4/2 + 110 + 2 = 114 barras pretas
confere('114 barras: início, 22 pares e fim', (svg.match(/<rect /g) ?? []).length === 2 + 110 + 2, (svg.match(/<rect /g) ?? []).length);
// largura: início 4 + 44 dígitos × (2 largas×3 + 3 finas) + fim 5 = 4 + 396 + 5 = 405
confere('largura total 405 módulos', svg.includes('viewBox="0 0 405 50"'));

console.log('\nremessa CNAB 240');
const emp = { banco: '001', agencia: '1234', agenciaDv: '5', conta: '56789', contaDv: 'X', carteira: '17', convenio: '1234567', cnpj: '11.222.333/0001-81', nome: 'Loja da Esquina Ltda', nomeBanco: 'Banco do Brasil' };
const titulos = [
  { nossoNumero: '12345670000000042', seuNumero: '42', vencimento: '2026-11-10', valor: 150.75, emissao: '2026-10-13', jurosDia: 0.05, multaPct: 2,
    pagador: { nome: 'João da Silva Ação', documento: '123.456.789-09', endereco: 'Rua das Flores, 10', bairro: 'Centro', cep: '38400-100', cidade: 'Uberlândia', uf: 'MG' } },
  { nossoNumero: '12345670000000043', seuNumero: '43', vencimento: '2026-12-10', valor: 99.9, emissao: '2026-10-13', jurosDia: 0, multaPct: 0,
    pagador: { nome: 'Maria Lima', documento: '11222333000181', cep: '38400100', cidade: 'Uberlândia', uf: 'MG' } },
];
const rem = C.geraRemessa(emp, titulos, { nsa: 7, agora: new Date('2026-10-13T13:05:09Z') });
const L = rem.split('\r\n').filter(Boolean);
const p = (l, a, b) => l.slice(a - 1, b);
confere('todas as linhas com 240 posições, terminando em CRLF', L.every((l) => l.length === 240) && rem.endsWith('\r\n'));
confere('header, lote, P/Q/R + P/Q, trailer de lote e de arquivo', L.map((l) => l[7] + (l[7] === '3' ? l[13] : '')).join(',') === '0,1,3P,3Q,3R,3P,3Q,5,9', L.map((l) => l[7] + (l[7] === '3' ? l[13] : '')).join(','));
confere('header: banco, CNPJ, remessa, data, hora e NSA', p(L[0], 1, 3) === '001' && p(L[0], 18, 18) === '2' && p(L[0], 19, 32) === '11222333000181' && p(L[0], 143, 143) === '1'
  && p(L[0], 144, 151) === '13102026' && p(L[0], 152, 157) === '100509' && p(L[0], 158, 163) === '000007', L[0]);
confere('P: nosso número, vencimento, valor, juros ao dia a partir do dia seguinte', p(L[2], 38, 57).trim() === '12345670000000042' && p(L[2], 78, 85) === '10112026'
  && p(L[2], 86, 100) === '000000000015075' && p(L[2], 118, 118) === '1' && p(L[2], 119, 126) === '11112026' && p(L[2], 127, 141) === '000000000000005', L[2]);
confere('P sem juros: código 3 (isento)', p(L[5], 118, 118) === '3');
confere('Q: CPF, nome sem acento em maiúsculas, CEP e UF', p(L[3], 18, 18) === '1' && p(L[3], 19, 33) === '000012345678909' && p(L[3], 34, 73).trim() === 'JOAO DA SILVA ACAO'
  && p(L[3], 129, 133) === '38400' && p(L[3], 134, 136) === '100' && p(L[3], 152, 153) === 'MG', L[3]);
confere('R: multa de 2% (código 2, percentual)', p(L[4], 66, 66) === '2' && p(L[4], 75, 89) === '000000000000200');
confere('trailer do lote: 7 registros, 2 títulos, R$ 250,65', p(L[7], 18, 23) === '000007' && p(L[7], 24, 29) === '000002' && p(L[7], 30, 46) === '00000000000025065', L[7]);
confere('trailer do arquivo: 1 lote, 9 registros', p(L[8], 18, 23) === '000001' && p(L[8], 24, 29) === '000009');

console.log('\nretorno CNAB 240');
const ret = C.geraRetorno(emp, [
  { nossoNumero: '12345670000000042', seuNumero: '42', movimento: '06', vencimento: '2026-11-10', valor: 150.75, pago: 155.0, juros: 4.25, tarifa: 2.5, dataPagamento: '2026-11-12', dataCredito: '2026-11-13' },
  { nossoNumero: '12345670000000043', seuNumero: '43', movimento: '02', vencimento: '2026-12-10', valor: 99.9 },
], { nsa: 3, dia: '2026-11-13' });
const lido = C.leRetorno(ret);
confere('lido sem erro, banco e NSA', lido.erros.length === 0 && lido.banco === '001' && lido.nsa === 3, JSON.stringify(lido.erros));
const t0 = lido.titulos[0];
confere('liquidação: pago 155,00, juros 4,25, tarifa 2,50, datas', t0.ocorrencia === 'pago' && t0.pago === 155 && t0.juros === 4.25 && t0.tarifa === 2.5
  && t0.dataPagamento === '2026-11-12' && t0.dataCredito === '2026-11-13' && t0.seuNumero === '42' && t0.nossoNumero === '12345670000000042', JSON.stringify(t0));
confere('entrada confirmada', lido.titulos[1].ocorrencia === 'registrado');
confere('a remessa não passa por retorno', C.leRetorno(rem).erros.some((e) => /remessa/.test(e)));
confere('linha curta é erro do arquivo', C.leRetorno('001000').erros.length > 0);

console.log(`\n${passou} ok, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
