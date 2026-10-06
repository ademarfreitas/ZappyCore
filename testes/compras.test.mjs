/**
 * Entrada pela NF-e de compra, sem banco: a leitura do XML (custo real com
 * frete, desconto, IPI e ST; EAN; duplicatas), as recusas com o porquê, o
 * preço sugerido e a conferência das escolhas.
 */
import { leNotaXml, precoSugerido, fatorSugerido, nomeLimpo } from '../src/compras/nota-xml.js';
import { validaEscolhas } from '../src/compras/entrada.js';
import { permissaoDaRota } from '../src/perfis.js';
import { nfeAmostra } from './nfe-amostra.mjs';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};

console.log('\nleitura da NF-e');
const n = leNotaXml(nfeAmostra());
confere('lê chave, número, série, emissão, fornecedor e o destinatário', n.ok && n.chave.length === 44 && n.numero === '12345' && n.serie === '1' && n.emissao === '2026-10-01'
  && n.emitente.cnpj === '44555666000177' && n.emitente.fantasia === 'Distribuidora Norte' && n.emitente.uf === 'MG' && n.destinatario === '11222333000181', JSON.stringify(n).slice(0, 300));
confere('autorizada (cStat 100) e é venda do fornecedor (tpNF 1)', n.autorizada === true && n.saida === true && !n.devolucao);
const [cam, fita] = n.itens;
confere('item 1: EAN válido, NCM, unidade CX, 2 caixas', cam.ean === '7891000315507' && cam.ncm === '61091000' && cam.unidade === 'CX' && cam.quantidade === 2 && cam.codigo === 'CX-CAM-12');
confere('custo real do item 1 = 480 − 10 + 20 + 24 (IPI) + 12 (ST) = 526 → 263 por caixa', cam.custoTotal === 526 && cam.custoUnitario === 263, JSON.stringify(cam));
confere('item 2: "SEM GTIN" vira sem código; custo 3,50', fita.ean === null && fita.custoUnitario === 3.5);
confere('totais e duas duplicatas', n.totais.nota === 561 && n.totais.ipi === 24 && n.duplicatas.length === 2 && n.duplicatas[1].vencimento === '2026-11-30' && n.duplicatas[0].valor === 280.5);
confere('& escapado no nome não quebra', n.ok);

console.log('\nrecusas com o porquê');
confere('PDF/qualquer texto: não é NF-e', /Não achei a NF-e/.test(leNotaXml('%PDF-1.4 blá').erro));
confere('DOCTYPE (XXE) recusado', /DOCTYPE/.test(leNotaXml('<?xml version="1.0"?><!DOCTYPE x [<!ENTITY y SYSTEM "file:///etc/passwd">]><NFe><infNFe Id="NFe31261011222333000181550010000123451000123456"></infNFe></NFe>').erro));
confere('NFC-e (modelo 65) explica que precisa da NF-e', /NFC-e/.test(leNotaXml(nfeAmostra().replace('<mod>55</mod>', '<mod>65</mod>')).erro));
confere('NFS-e: é nota de serviço', /serviço/.test(leNotaXml('<CompNfse><Nfse><InfNfse></InfNfse></Nfse></CompNfse>').erro));
confere('sem chave de acesso', /chave/.test(leNotaXml(nfeAmostra().replace(/Id="NFe\d{44}"/, '').replace(/<chNFe>\d+<\/chNFe>/, '')).erro));
confere('sem duplicatas: lista vazia (a tela oferece à vista ou vencimento)', leNotaXml(nfeAmostra({ semDup: true })).duplicatas.length === 0);

console.log('\nembalagem e nome');
confere('fator pela nota: CX C/12 = 12, DZ = 12, FD COM 6 UN = 6, PCT 12X1L = 12, UN = 1', fatorSugerido(cam) === 12 && fatorSugerido({ unidade: 'DZ', nome: 'OVOS' }) === 12
  && fatorSugerido({ unidade: 'FD', nome: 'AGUA COM 6 UN' }) === 6 && fatorSugerido({ unidade: 'PCT', nome: 'LEITE 12X1L' }) === 12 && fatorSugerido(fita) === 1 && fatorSugerido({ unidade: 'CX', nome: 'CAIXA SEM NUMERO' }) === 1);
confere('nome limpo: sem a embalagem e sem CAIXA ALTA', nomeLimpo('CAMISETA BASICA PRETA CX C/12') === 'Camiseta Basica Preta' && nomeLimpo('BOLO DE POTE 250G') === 'Bolo de Pote 250g' && nomeLimpo('Já está bom') === 'Já está bom');

console.log('\npreço sugerido');
confere('custo × 2 terminado em ,90; barato arredonda', precoSugerido(21.92) === 43.9 && precoSugerido(1.2) === 2.4 && precoSugerido(0) === 0);

console.log('\nconferência das escolhas');
let v = validaEscolhas(n, { 1: { acao: 'novo', nome: 'Camiseta básica preta', preco: '39,90', fator: '12' }, 2: { acao: 'pular' } });
confere('novo com fator 12 e preço com vírgula; o outro pulado', v.ok && v.escolhas[0].fator === 12 && v.escolhas[0].preco === 39.9 && v.escolhas[1].acao === 'pular', JSON.stringify(v));
v = validaEscolhas(n, { 1: { acao: 'ligar' }, 2: { acao: 'novo', fator: '0' } });
confere('ligar sem produto e fator zero: os dois erros', !v.ok && v.erros.length === 2);
confere('tudo pulado: recusa', !validaEscolhas(n, { 1: { acao: 'pular' }, 2: { acao: 'pular' } }).ok);

console.log('\nquem pode');
confere('dar entrada pela nota = movimentar estoque', permissaoDaRota('POST', '/estoque/nota') === 'estoque.movimentar' && permissaoDaRota('GET', '/estoque/nota') === 'estoque.movimentar');

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
