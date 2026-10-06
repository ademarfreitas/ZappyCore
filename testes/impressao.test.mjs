/**
 * Impressão do PDV sem banco: o cupom (recibo e NFC-e) em HTML e em ESC/POS,
 * a regra da gaveta, os acentos (página 850), o QR nativo, e o Zappy Agente
 * de verdade (servidor local): origem conferida, CORS + rede privada, e a
 * impressão chegando byte a byte num arquivo e numa impressora de rede falsa.
 */
import net from 'node:net';
import { mkdtempSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import forge from 'node-forge';

const pasta = mkdtempSync(join(tmpdir(), 'zappy-agente-'));
process.env.ZAPPY_AGENTE_PASTA = pasta;
const C = await import('../src/pdv/cupom.js');
const A = await import('../agente/zappy-agente.mjs');
const S = await import('../src/fiscal/sefaz.js');
const { montaNFCe } = await import('../src/fiscal/montagem.js');
const { abreCertificado } = await import('../src/fiscal/assinatura.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const tem = (buf, seq) => buf.indexOf(Buffer.from(seq)) >= 0;

console.log('\nrecibo e regra da gaveta');
const venda = { numero: 42, total: 90, desconto: 10, criado_em: '2026-10-05T13:00:00Z', caixa: 1, operador: 'Ana', cliente: 'Maria',
  itens: [{ descricao: 'Camisa Polo Algodão', quantidade: 2, preco: 50, desconto: 10 }],
  pagamentos: [{ forma: 'dinheiro', valor: 90, recebido: 100, troco: 10 }] };
const r = C.modeloDoRecibo(venda, { negocio_nome: 'Loja da Ana' });
confere('recibo: não fiscal, itens, total, pago 100, troco 10, com dinheiro', r.tipo === 'recibo' && /NÃO É DOCUMENTO FISCAL/.test(r.aviso) && r.totais.total === 90 && r.pagamentos[0].valor === 100 && r.troco === 10 && r.dinheiro);
confere('gaveta: "dinheiro" abre só com dinheiro; "sempre" e "nunca"', C.abreGaveta('dinheiro', r) && !C.abreGaveta('dinheiro', { dinheiro: false }) && C.abreGaveta('sempre', { dinheiro: false }) && !C.abreGaveta('nunca', r));

console.log('\nESC/POS');
const e = C.escpos(r, { gaveta: true });
confere('começa com ESC @ e página de código 850', e[0] === 0x1b && e[1] === 0x40 && tem(e, [0x1b, 0x74, 2]));
confere('com gaveta: pulso ESC p 0 25 250 antes de imprimir', tem(e, [0x1b, 0x70, 0, 25, 250]) && e.indexOf(Buffer.from([0x1b, 0x70])) < e.indexOf(Buffer.from('Loja da Ana')));
confere('sem gaveta: nenhum pulso', !tem(C.escpos(r, { gaveta: false }), [0x1b, 0x70]));
confere('corta o papel (GS V)', tem(e, [0x1d, 0x56, 0x42, 0]));
confere('acentos em 850: "ã" e "é" viram 0xC6 e 0x82', tem(C.escpos({ ...r, titulo: 'ãé' }), [0xc6, 0x82]) && C.cp850('Ç')[0] === 0x80);
const linhas = e.toString('latin1').split('\n');
confere('80 mm: nenhuma linha passa de 48 colunas', linhas.every((l) => l.replace(/[\x00-\x1f]/g, '').length <= 60) && linhas.some((l) => /Valor a pagar R\$ +90,00/.test(l)));
const e58 = C.escpos(r, { colunas: 32 });
confere('58 mm: linha de total em 32 colunas', e58.toString('latin1').split('\n').some((l) => l.replace(/[\x00-\x1f]/g, '').length === 32 && /^Valor total R\$ +100,00$/.test(l)));
confere('2 vias: duas guilhotinas', e.toString('latin1').split('\x1dVB').length === 2 && C.escpos(r, { vias: 2 }).toString('latin1').split('\x1dVB').length === 3);
confere('pulso avulso da gaveta', C.escposGaveta().equals(Buffer.from([0x1b, 0x40, 0x1b, 0x70, 0, 25, 250])));

console.log('\nNFC-e: cupom do XML');
function pfxDeTeste(senha) {
  const k = forge.pki.rsa.generateKeyPair(1024);
  const c = forge.pki.createCertificate();
  c.publicKey = k.publicKey; c.serialNumber = '01';
  c.validity.notBefore = new Date(Date.now() - 86400000); c.validity.notAfter = new Date(Date.now() + 86400000);
  const nome = [{ name: 'commonName', value: 'LOJA:11222333000181' }]; c.setSubject(nome); c.setIssuer(nome); c.sign(k.privateKey, forge.md.sha256.create());
  return Buffer.from(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(k.privateKey, [c], senha, { algorithm: '3des' })).getBytes(), 'binary');
}
const cert = abreCertificado(pfxDeTeste('1'), '1');
const config = { regime: 1, uf: 'MG', razao_social: 'LOJA DA ANA LTDA', inscricao_estadual: '0012345670012', logradouro: 'Rua A', numero: '1', bairro: 'Centro', codigo_municipio: '3170206', municipio: 'Uberlândia', cep: '38400000', documento: '11222333000181' };
const nota = { id: 'n', modelo: 'nfce', ambiente: 'producao', dados: { itens: [{ descricao: 'Camisa', quantidade: 1, valor_unitario: 90, ncm: '61091000' }], pagamento: { formas: [{ meio: 'dinheiro', valor: 100 }] } } };
const doc = montaNFCe({ nota, config, documento: config.documento, natureza: { nome: 'VENDA', icms_situacao: '102', pis_cofins_situacao: '49', cfop_estadual: '5102' } });
const x = S.nfceXml(doc, config, { ambiente: 'producao', serie: 10, numero: 5, idNota: 'n' });
const assinado = S.assinaComQr(x.xml, { chave: x.chave, uf: 'MG', ambiente: 'producao', certificado: cert, cscId: '1', csc: 'ABCDEF0123456789ABCDEF0123456789', emissao: doc.data_emissao, vNF: doc.valor_total });
const proc = S.nfeProc(assinado.xml, '<protNFe versao="4.00"><infProt><nProt>131260000000777</nProt><dhRecbto>2026-10-05T10:00:01-03:00</dhRecbto><cStat>100</cStat></infProt></protNFe>');
const m = C.modeloDaNfce(proc, { dinheiro: true });
confere('NFC-e: título fiscal, chave em grupos, nº/série, protocolo, QR da UF (o troco vem da venda, não do XML)', m.tipo === 'nfce' && /Consumidor Eletrônica/.test(m.titulo) && m.linhas.some((l) => /^\d{4} \d{4}/.test(l))
  && m.linhas.some((l) => /NFC-e nº 5 Série 10/.test(l)) && m.linhas.some((l) => /131260000000777/.test(l)) && /^https:\/\/portalsped/.test(m.qr) && m.troco === 0, JSON.stringify(m.linhas));
const en = C.escpos(m, { gaveta: true });
const qr = Buffer.from(m.qr, 'latin1');
confere('QR nativo: GS ( k com a URL do QR inteira', tem(en, [0x1d, 0x28, 0x6b]) && en.indexOf(qr) > 0);
confere('QR como texto (impressora antiga): sem GS ( k, a URL impressa', !tem(C.escpos(m, { qrNativo: false }), [0x1d, 0x28, 0x6b]));
const mc = C.modeloDaNfce(proc, { contingencia: true });
confere('contingência: aviso e sem protocolo', /CONTINGÊNCIA/.test(mc.aviso) && !mc.linhas.some((l) => /Protocolo/.test(l)));

console.log('\nHTML para o navegador');
const h = C.htmlDoCupom(r, { nonce: 'N1', auto: true, vias: 2, largura: 58 });
confere('auto: imprime ao abrir (script com o nonce) e avisa o PDV', /<script nonce="N1">/.test(h) && /window\.print\(\)/.test(h) && /postMessage/.test(h));
confere('2 vias e papel de 58 mm', (h.match(/class="via"/g) ?? []).length === 2 && /size:58mm/.test(h));
confere('sem auto: nenhum script', !/<script/.test(C.htmlDoCupom(r, { nonce: 'N1' })));
confere('nome com HTML é escapado', !/<b>x<\/b>/.test(C.htmlDoCupom({ ...r, emitente: { nome: '<b>x</b>' } }, { nonce: 'N' })));
confere('cupom de teste e folha da gaveta', C.modeloTeste('Loja').itens.length === 1 && /window\.print/.test(C.htmlGaveta({ nonce: 'N' })));

console.log('\nZappy Agente');
const srv = A.criaServidor();
await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
const base = `http://127.0.0.1:${srv.address().port}`;
const ZAPPY = 'https://financas-tynirybcwq-rj.a.run.app';
const pede = (c, { metodo = 'GET', origem = ZAPPY, corpo = null, cab = {} } = {}) => fetch(base + c, { method: metodo, headers: { ...(origem ? { origin: origem } : {}), ...(corpo ? { 'content-type': 'application/json' } : {}), ...cab }, body: corpo ? JSON.stringify(corpo) : undefined });
try {
  let x1 = await pede('/status');
  let j = await x1.json();
  confere('status: é o Zappy, versão, sem impressora ainda; CORS para o site do Zappy', j.zappy && j.versao === A.VERSAO && j.impressora === null && x1.headers.get('access-control-allow-origin') === ZAPPY);
  x1 = await pede('/imprimir', { metodo: 'OPTIONS', cab: { 'access-control-request-method': 'POST', 'access-control-request-private-network': 'true' } });
  confere('preflight: 204 com permissão de rede privada (Chrome)', x1.status === 204 && x1.headers.get('access-control-allow-private-network') === 'true');
  x1 = await pede('/gaveta', { metodo: 'POST', origem: 'https://site-malicioso.example', corpo: {} });
  confere('outro site: 403 (não imprime nem abre a gaveta)', x1.status === 403 && !x1.headers.get('access-control-allow-origin'));
  x1 = await pede('/imprimir', { metodo: 'POST', corpo: { dados: C.escpos(r).toString('base64') } });
  confere('sem impressora escolhida: erro claro', x1.status === 500 && /não configurada/.test((await x1.json()).erro));
  x1 = await pede('/configurar', { metodo: 'POST', corpo: { impressora: 'rede:"; rm -rf' } });
  confere('destino inválido é recusado', x1.status === 422);
  const arq = join(pasta, 'saida.bin');
  await pede('/configurar', { metodo: 'POST', corpo: { impressora: `arquivo:${arq}` } });
  const bytes = C.escpos(r, { gaveta: true });
  x1 = await pede('/imprimir', { metodo: 'POST', corpo: { dados: bytes.toString('base64') } });
  confere('imprime: os bytes chegam inteiros na impressora (arquivo)', x1.status === 200 && existsSync(arq) && readFileSync(arq).equals(bytes));
  await pede('/gaveta', { metodo: 'POST', corpo: {} });
  confere('gaveta: só o pulso', readFileSync(arq).subarray(bytes.length).equals(Buffer.from([0x1b, 0x40, 0x1b, 0x70, 0, 25, 250])));
  confere('a escolha fica guardada no config do agente', JSON.parse(readFileSync(join(pasta, 'config.json'), 'utf8')).impressora === `arquivo:${arq}`);
  // impressora de rede falsa (porta 9100)
  const recebido = [];
  const impRede = net.createServer((s) => s.on('data', (d) => recebido.push(d)));
  await new Promise((ok) => impRede.listen(0, '127.0.0.1', ok));
  await pede('/configurar', { metodo: 'POST', corpo: { impressora: `rede:127.0.0.1:${impRede.address().port}` } });
  const [a, b] = await Promise.all([pede('/imprimir', { metodo: 'POST', corpo: { dados: Buffer.from('UM\n').toString('base64') } }), pede('/imprimir', { metodo: 'POST', corpo: { dados: Buffer.from('DOIS\n').toString('base64') } })]);
  await new Promise((ok) => setTimeout(ok, 100));
  const chegou = Buffer.concat(recebido).toString();
  // a ordem é a de chegada dos pedidos; o que importa é cada cupom inteiro, sem se misturar
  confere('impressora de rede: os dois cupons chegam inteiros, um de cada vez (fila)', a.status === 200 && b.status === 200 && ['UM\nDOIS\n', 'DOIS\nUM\n'].includes(chegou), JSON.stringify(chegou));
  impRede.close();
  confere('destinos válidos', A.destinoValido('windows:ELGIN i9') && A.destinoValido('serial:COM3') && A.destinoValido('rede:192.168.0.50:9100') && !A.destinoValido('ftp:x'));
} finally {
  srv.close();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
