/**
 * NFS-e Nacional direto (sem provedor): certificado A1, DPS, assinatura XML e
 * a conversa com a Sefin Nacional — contra um falso em memória, sem rede.
 * Certificado de teste gerado aqui (autoassinado); nada de certificado real.
 */
import forge from 'node-forge';
import { gzipSync, gunzipSync } from 'node:zlib';
const { abreCertificado, assinaXml, confereAssinatura, el, canonico, CertificadoInvalido } = await import('../src/fiscal/assinatura.js');
const { dpsXml, idDaDps, emissorNacional, pedidoCancelamentoXml, NS, SERIE_DPS } = await import('../src/fiscal/nacional.js');
const { montaNFSeNacional } = await import('../src/fiscal/montagem.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};

// um e-CNPJ de mentira: CN "LOJA TESTE LTDA:11222333000181"
function pfxDeTeste(senha) {
  const k = forge.pki.rsa.generateKeyPair(2048);
  const c = forge.pki.createCertificate();
  c.publicKey = k.publicKey;
  c.serialNumber = '01';
  c.validity.notBefore = new Date(Date.now() - 86400000);
  c.validity.notAfter = new Date(Date.now() + 365 * 86400000);
  const nome = [{ name: 'commonName', value: 'LOJA TESTE LTDA:11222333000181' }, { name: 'countryName', value: 'BR' }];
  c.setSubject(nome); c.setIssuer(nome);
  c.sign(k.privateKey, forge.md.sha256.create());
  const p12 = forge.pkcs12.toPkcs12Asn1(k.privateKey, [c], senha, { algorithm: '3des' });
  return Buffer.from(forge.asn1.toDer(p12).getBytes(), 'binary');
}

console.log('\ncertificado A1');
const pfx = pfxDeTeste('1234');
const cert = abreCertificado(pfx, '1234');
confere('abre o .pfx: chave, certificado, CNPJ e validade', /BEGIN RSA PRIVATE KEY|BEGIN PRIVATE KEY/.test(cert.chave) && cert.cnpj === '11222333000181' && cert.validade > new Date());
let erro = null;
try { abreCertificado(pfx, 'errada'); } catch (e) { erro = e; }
confere('senha errada: erro claro (sem vazar nada)', erro instanceof CertificadoInvalido && /senha/.test(erro.message));
confere('aceita o .pfx em base64 também', abreCertificado(pfx.toString('base64'), '1234').cnpj === '11222333000181');

console.log('\nXML e assinatura');
confere('elemento vazio some (o leiaute não aceita tag vazia)', el('a', [el('b', null), el('c', '')]) === '' && el('a', 'x & <y>') === '<a>x &amp; &lt;y&gt;</a>');
confere('atributos: xmlns primeiro, o resto em ordem', el('r', 'v', { versao: '1', xmlns: 'n', Id: 'z' }) === '<r xmlns="n" Id="z" versao="1">v</r>');
const doc = `<?xml version="1.0" encoding="UTF-8"?>${el('DPS', [el('infDPS', [el('x', 'açaí & cia')], { Id: 'DPS1' })], { xmlns: NS, versao: '1.00' })}`;
confere('forma canônica do elemento herda o namespace do pai', canonico(doc, 'infDPS', NS) === `<infDPS xmlns="${NS}" Id="DPS1"><x>açaí &amp; cia</x></infDPS>`);
const assinado = assinaXml(doc, { tag: 'infDPS', ns: NS, certificado: cert });
confere('assinatura envelopada logo depois do infDPS, dentro da DPS', /<\/infDPS><Signature xmlns="http:\/\/www.w3.org\/2000\/09\/xmldsig#">.*<\/Signature><\/DPS>$/.test(assinado));
confere('RSA-SHA256, referência ao Id, certificado no KeyInfo', /rsa-sha256/.test(assinado) && /URI="#DPS1"/.test(assinado) && assinado.includes(cert.base64));
confere('a assinatura confere', confereAssinatura(assinado, { tag: 'infDPS', ns: NS }));
confere('mexeu numa letra: não confere mais', !confereAssinatura(assinado.replace('açaí', 'acai'), { tag: 'infDPS', ns: NS }));
confere('SHA-1 (NF-e 4.00) também', confereAssinatura(assinaXml(doc, { tag: 'infDPS', ns: NS, certificado: cert, algoritmo: 'sha1' }), { tag: 'infDPS', ns: NS, algoritmo: 'sha1' }));

console.log('\nDPS');
const config = { codigo_municipio: '3170206', inscricao_municipal: '12345', regime: 1, aliquota_iss: 2.5 };
const nota = { modelo: 'nfsen', dados: { destinatario: { documento: '52998224725', nome: 'Ademar Freitas', email: 'a@x.com' },
  itens: [{ descricao: 'Corte masculino', quantidade: 1, valor_unitario: 50, servico: { codigo_nacional: '060101', iss_aliquota: 2.5 } }] } };
const focusDoc = montaNFSeNacional({ nota, config, documento: '11222333000181', agora: new Date('2026-10-04T13:00:00Z') });
const { id, xml } = dpsXml(focusDoc, { ambiente: 'homologacao', serie: SERIE_DPS, numero: 42 });
confere('Id da DPS: município + CNPJ + série + número (45 posições)', id === idDaDps({ municipio: '3170206', documento: '11222333000181', serie: SERIE_DPS, numero: 42 })
  && id === `DPS317020621122233300018170000000000000000042` && id.length === 45, id);
confere('homologação = tpAmb 2; prestador, tomador, serviço e valor', /<tpAmb>2<\/tpAmb>/.test(xml) && /<prest><CNPJ>11222333000181<\/CNPJ><IM>12345<\/IM>/.test(xml)
  && /<toma><CPF>52998224725<\/CPF><xNome>Ademar Freitas<\/xNome>/.test(xml) && /<cTribNac>060101<\/cTribNac>/.test(xml) && /<vServ>50.00<\/vServ>/.test(xml), xml);
confere('número e série da DPS', /<serie>70000<\/serie><nDPS>42<\/nDPS>/.test(xml));
confere('sem tomador identificado: sem o grupo toma', !/<toma>/.test(dpsXml({ ...focusDoc, cpf_tomador: null, razao_social_tomador: null }, { ambiente: 'homologacao', serie: 1, numero: 1 }).xml));

console.log('\nSefin Nacional (falsa, em memória)');
const chamadas = [];
const CHAVE = '31702062211222333000181000000000000426100000000001'.slice(0, 50);
let responder = 'ok';
const falsa = async (metodo, url, corpo) => {
  chamadas.push({ metodo, url, corpo });
  const json = (status, j) => ({ status, corpo: Buffer.from(JSON.stringify(j)), tipo: 'application/json' });
  if (metodo === 'POST' && url.endsWith('/nfse')) {
    const dps = gunzipSync(Buffer.from(corpo.dpsXmlGZipB64, 'base64')).toString('utf8');
    if (!confereAssinatura(dps, { tag: 'infDPS', ns: NS })) return json(400, { erros: [{ codigo: 'E0714', descricao: 'Assinatura inválida' }] });
    if (responder === 'recusa') return json(400, { erros: [{ codigo: 'E0312', descricao: 'Código de tributação nacional inexistente', complemento: 'cTribNac 999999' }] });
    const nfse = `<NFSe xmlns="${NS}"><infNFSe Id="NFS${CHAVE}"><nNFSe>17</nNFSe>${dps}</infNFSe></NFSe>`;
    return json(201, { chaveAcesso: CHAVE, idDps: dps.match(/Id="(DPS\d+)"/)[1], nfseXmlGZipB64: gzipSync(nfse).toString('base64') });
  }
  if (metodo === 'GET' && url.includes('/dps/')) return json(200, { chaveAcesso: CHAVE });
  if (metodo === 'GET' && url.endsWith(`/nfse/${CHAVE}`)) return json(200, { nfseXmlGZipB64: gzipSync(`<NFSe><nNFSe>17</nNFSe></NFSe>`).toString('base64') });
  if (metodo === 'POST' && url.endsWith('/eventos')) {
    const ped = gunzipSync(Buffer.from(corpo.pedidoRegistroEventoXmlGZipB64, 'base64')).toString('utf8');
    return confereAssinatura(ped, { tag: 'infPedReg', ns: NS }) ? json(201, { eventoXmlGZipB64: gzipSync('<evento/>').toString('base64') }) : json(400, { erros: [{ codigo: 'E1', descricao: 'assinatura' }] });
  }
  if (url.includes('/danfse/')) return { status: 200, corpo: Buffer.from('%PDF-1.4'), tipo: 'application/pdf' };
  return json(404, {});
};
const em = emissorNacional({ ambiente: 'homologacao', certificado: cert, documento: '11222333000181', chama: falsa });
let r = await em.emite('nfsen', 'ref1', focusDoc, { numero: 43 });
confere('autorizada na hora: número, chave e caminhos no formato do provedor', r.status === 201 && r.json.status === 'autorizado' && r.json.numero === '17'
  && r.json.chave_nfe === CHAVE && r.json.caminho_xml_nota_fiscal === `nacional:xml:${CHAVE}` && /<nNFSe>17/.test(r.json.xml), JSON.stringify(r.json).slice(0, 300));
confere('vai à produção restrita, com a DPS assinada e comprimida', /producaorestrita/.test(chamadas[0].url) && chamadas[0].corpo.dpsXmlGZipB64);
responder = 'recusa';
r = await em.emite('nfsen', 'ref2', focusDoc, { numero: 44 });
confere('recusada: os erros da Sefin no formato que a tela já mostra', r.status === 400 && r.json.status === 'erro_autorizacao' && r.json.erros[0].codigo === 'E0312'
  && /tributação nacional inexistente — cTribNac 999999/.test(r.json.mensagem), JSON.stringify(r.json));
let semNumero = null;
try { await em.emite('nfsen', 'ref3', focusDoc); } catch (e) { semNumero = e; }
confere('sem número da DPS reservado: não envia', semNumero && /número da DPS/.test(semNumero.message));
r = await em.consulta('nfsen', 'DPS317020621122233300018170000000000000000043');
confere('caiu a rede no envio: a consulta pela DPS acha a nota', r.status === 200 && r.json.status === 'autorizado' && r.json.chave_nfe === CHAVE);
r = await em.cancela('nfsen', CHAVE, 'Serviço não prestado, lançado por engano');
confere('cancelamento: evento 101101 assinado', r.status === 200 && r.json.status === 'cancelado' && /\/eventos$/.test(chamadas.at(-1).url));
const ped = pedidoCancelamentoXml({ chave: CHAVE, ambiente: 'producao', documento: '11222333000181', motivo: 'x' });
confere('pedido de cancelamento: Id PRE + chave + 101101, tpAmb 1 em produção', ped.includes(`Id="PRE${CHAVE}101101"`) && /<tpAmb>1<\/tpAmb>/.test(ped) && /<CNPJAutor>11222333000181/.test(ped));
const pdf = await em.arquivo(`nacional:pdf:${CHAVE}`);
const xmlA = await em.arquivo(`nacional:xml:${CHAVE}`);
confere('DANFSe (PDF) e XML da nota', pdf.bytes.toString().startsWith('%PDF') && /<nNFSe>17/.test(xmlA.bytes.toString()));
let soNfse = null;
try { await em.emite('nfce', 'x', {}, { numero: 1 }); } catch (e) { soNfse = e; }
confere('só NFS-e: NFC-e/NF-e não passam por aqui', soNfse && /só emite NFS-e/.test(soNfse.message));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
