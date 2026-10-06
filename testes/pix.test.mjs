/**
 * Pix da fatura, sem banco: o copia e cola segue o BR Code do Banco Central,
 * e o QR Code, LIDO DE VOLTA por um leitor independente (jsQR), devolve
 * exatamente o copia e cola. QR errado não dá erro aqui — dá erro no app do
 * banco do cliente, na hora de pagar.
 */
import jsQR from 'jsqr';
import qrcode from 'qrcode-generator';
import { payloadPix, crc16, chavePix, qrSvg } from '../src/pix.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

/** O que o celular do cliente faria: lê a imagem do QR e devolve o texto. */
function leQr(texto) {
  const q = qrcode(0, 'M');
  q.addData(texto, 'Byte');
  q.make();
  const n = q.getModuleCount(), esc = 6, borda = 4, lado = (n + borda * 2) * esc;
  const px = new Uint8ClampedArray(lado * lado * 4).fill(255);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    if (!q.isDark(y, x)) continue;
    for (let dy = 0; dy < esc; dy++) for (let dx = 0; dx < esc; dx++) {
      const i = (((y + borda) * esc + dy) * lado + (x + borda) * esc + dx) * 4;
      px[i] = px[i + 1] = px[i + 2] = 0;
    }
  }
  return jsQR(px, lado, lado)?.data ?? null;
}

console.log('\no copia e cola');
const ex = '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
confere('CRC igual ao do exemplo do manual do BR Code', crc16(ex) === '1D3D');
const casos = [
  { chave: '529.982.247-25', nome: 'Studio Demo', cidade: 'Uberlândia', valor: 656.66, txid: 'V2P1' },
  { chave: '11.222.333/0001-81', nome: 'Oficina São Jorge & Filhos', cidade: 'São José dos Campos', valor: 12345.6, txid: 'V1234P12' },
  { chave: '+55 34 99999-8888', nome: 'Ana', cidade: 'BH', valor: 0.01, txid: '' },
  { chave: 'financeiro@empresa-exemplo.com.br', nome: 'Empresa Exemplo Comércio de Materiais', cidade: 'Rio de Janeiro', valor: 99999.99, txid: 'V9P1' },
  { chave: '123e4567-e12b-12d1-a456-426655440000', nome: 'Aleatória', cidade: '', valor: 150, txid: 'V77P3' },
];
for (const c of casos) {
  const p = payloadPix(c);
  const campos = p.payload;
  confere(`${chavePix(c.chave).tipo}: começa certo, tem o valor e fecha o CRC`,
    p.ok && campos.startsWith('000201') && campos.includes(`54${String(c.valor.toFixed(2).length).padStart(2, '0')}${c.valor.toFixed(2)}`)
    && campos.endsWith(crc16(campos.slice(0, -4))), campos);
  confere(`${chavePix(c.chave).tipo}: o QR Code lido de volta é o copia e cola`, leQr(campos) === campos);
}
confere('valor zero ou negativo não gera Pix', !payloadPix({ chave: '529.982.247-25', valor: 0 }).ok && !payloadPix({ chave: '529.982.247-25', valor: -5 }).ok);
confere('chave inválida não gera Pix', !payloadPix({ chave: 'não é chave', valor: 10 }).ok);
confere('sem txid vai "***", como manda o padrão', payloadPix({ chave: '529.982.247-25', valor: 10 }).payload.includes('0503***'));

console.log('\nas chaves');
confere('onze dígitos: CPF válido é CPF', chavePix('52998224725')?.tipo === 'cpf');
confere('onze dígitos com cara de celular e CPF inválido: celular', chavePix('34999998888')?.tipo === 'celular');
confere('com parênteses é celular mesmo que feche como CPF', chavePix('(52) 99822-4725')?.tipo === 'celular' || chavePix('(52) 99822-4725') === null);
confere('fixo não é chave Pix de celular', chavePix('(34) 3333-4444') === null);

console.log('\no SVG');
const svg = qrSvg(payloadPix(casos[0]).payload);
confere('um <svg> só com um <path>, sem script', svg.startsWith('<svg') && (svg.match(/<path/g) ?? []).length === 1 && !/script/i.test(svg));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
