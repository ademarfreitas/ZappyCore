/**
 * NFC-e direto na SEFAZ (sem provedor): chave de acesso, XML 4.00, assinatura
 * RSA-SHA1, QR Code v2 (online e offline), envelopes SOAP e o emissor contra
 * uma SEFAZ falsa (http local): autorizada, rejeitada, duplicidade,
 * contingência offline e a transmissão dela depois, consulta e cancelamento.
 * Certificado de teste autoassinado; nada real.
 */
import forge from 'node-forge';
import http from 'node:http';
import { createHash } from 'node:crypto';
const { abreCertificado, confereAssinatura } = await import('../src/fiscal/assinatura.js');
const S = await import('../src/fiscal/sefaz.js');
const { montaNFCe } = await import('../src/fiscal/montagem.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
function pfxDeTeste(senha) {
  const k = forge.pki.rsa.generateKeyPair(2048);
  const c = forge.pki.createCertificate();
  c.publicKey = k.publicKey; c.serialNumber = '01';
  c.validity.notBefore = new Date(Date.now() - 86400000); c.validity.notAfter = new Date(Date.now() + 365 * 86400000);
  const nome = [{ name: 'commonName', value: 'LOJA TESTE LTDA:11222333000181' }, { name: 'countryName', value: 'BR' }];
  c.setSubject(nome); c.setIssuer(nome); c.sign(k.privateKey, forge.md.sha256.create());
  return Buffer.from(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(k.privateKey, [c], senha, { algorithm: '3des' })).getBytes(), 'binary');
}
const pfx = pfxDeTeste('1234');
const certificado = abreCertificado(pfx, '1234');

console.log('\nchave de acesso');
// exemplo do Manual de Orientação do Contribuinte (DV 5)
confere('DV módulo 11 (exemplo do MOC)', S.dvDaChave('5206043300991100250655012000000780026730161') === 5);
// '0…01' (só o último dígito, peso 2): soma 2 → resto 2 → DV 9; tudo zero: resto 0 → DV 0; '0…05' (soma 10): DV 1; '0…06' (soma 12, resto 1): DV 0
confere('DV: resto 0 e 1 dão 0; os outros, 11 − resto', S.dvDaChave('0'.repeat(43)) === 0 && S.dvDaChave(`${'0'.repeat(42)}1`) === 9
  && S.dvDaChave(`${'0'.repeat(42)}5`) === 1 && S.dvDaChave(`${'0'.repeat(42)}6`) === 0);
const ch = S.chaveDeAcesso({ uf: 'MG', emissao: '2026-10-05T10:00:00-03:00', cnpj: '11222333000181', serie: 10, numero: 123, tpEmis: 1, cNF: '12345678' });
confere('chave: 44 dígitos, UF 31, AAMM 2610, modelo 65, série 010, nº 000000123, tpEmis 1', /^\d{44}$/.test(ch) && ch.startsWith('312610112223330001816501000000012311234567'), ch);
confere('cNF nunca igual ao número', S.codigoNumerico('x', Number.parseInt(createHash('sha256').update('x').digest('hex').slice(0, 8), 16) % 100000000) !== String(Number.parseInt(createHash('sha256').update('x').digest('hex').slice(0, 8), 16) % 100000000).padStart(8, '0'));

console.log('\nXML da NFC-e');
const config = { regime: 1, uf: 'MG', razao_social: 'LOJA TESTE LTDA', negocio: 'Loja Teste', inscricao_estadual: '0012345670012', logradouro: 'Rua A', numero: '10', bairro: 'Centro',
  codigo_municipio: '3170206', municipio: 'Uberlândia', cep: '38400-000', telefone: '5534999990000', documento: '11222333000181' };
const natureza = { nome: 'VENDA AO CONSUMIDOR', icms_situacao: '102', pis_cofins_situacao: '49', cfop_estadual: '5102', cfop_interestadual: '6102' };
const nota = { id: 'n1', modelo: 'nfce', ambiente: 'homologacao', dados: {
  itens: [{ descricao: 'Camisa', quantidade: 2, valor_unitario: 50, desconto: 10, ncm: '61091000', unidade: 'UN', origem: 0 },
    { descricao: 'Boné', quantidade: 1, valor_unitario: 30, ncm: '65050000', gtin: '7891234567895' }],
  pagamento: { formas: [{ meio: 'dinheiro', valor: 100 }, { meio: 'cartao_credito', valor: 20, bandeira: 'visa', autorizacao: 'AUT9' }] },
  destinatario: { documento: '52998224725', nome: 'Maria' } } };
const doc = montaNFCe({ nota, config, documento: config.documento, natureza, agora: new Date('2026-10-05T13:00:00Z') });
const { chave, xml } = S.nfceXml(doc, config, { ambiente: 'homologacao', serie: 10, numero: 7, idNota: 'n1' });
confere('raiz NFe com namespace e infNFe versão 4.00, Id = NFe + chave', xml.startsWith(`<NFe xmlns="${S.NS}"><infNFe Id="NFe${chave}" versao="4.00">`));
confere('ide: modelo 65, DANFE NFC-e (tpImp 4), homologação, consumidor final presencial', /<mod>65<\/mod>/.test(xml) && /<tpImp>4<\/tpImp>/.test(xml) && /<tpAmb>2<\/tpAmb>/.test(xml) && /<indFinal>1<\/indFinal><indPres>1<\/indPres>/.test(xml));
confere('emitente: CRT 1, IE só dígitos, endereço com cMun e CEP', /<CRT>1<\/CRT>/.test(xml) && /<IE>0012345670012<\/IE>/.test(xml) && /<cMun>3170206<\/cMun>/.test(xml) && /<CEP>38400000<\/CEP>/.test(xml));
confere('CPF na nota: dest com CPF e nome de homologação', /<dest><CPF>52998224725<\/CPF><xNome>NF-E EMITIDA EM AMBIENTE DE HOMOLOGACAO/.test(xml));
confere('item: qCom com 4 casas, vProd, vDesc, CSOSN 102', /<qCom>2.0000<\/qCom><vUnCom>50.00<\/vUnCom><vProd>100.00<\/vProd>/.test(xml) && /<vDesc>10.00<\/vDesc>/.test(xml) && /<ICMSSN102><orig>0<\/orig><CSOSN>102<\/CSOSN><\/ICMSSN102>/.test(xml));
confere('GTIN do segundo item; o primeiro SEM GTIN', /<cEAN>SEM GTIN<\/cEAN>/.test(xml) && /<cEAN>7891234567895<\/cEAN>/.test(xml));
confere('Simples: sem PIS/COFINS (opcionais na NFC-e)', !/<PIS>/.test(xml));
confere('totais: vProd 130, vDesc 10, vNF 120', /<vProd>130.00<\/vProd>.*<vDesc>10.00<\/vDesc>.*<vNF>120.00<\/vNF>/.test(xml));
confere('pagamento: dinheiro e cartão (tpIntegra 2, Visa 01, autorização)', /<tPag>01<\/tPag><vPag>100.00<\/vPag>/.test(xml) && /<tPag>03<\/tPag><vPag>20.00<\/vPag><card><tpIntegra>2<\/tpIntegra><tBand>01<\/tBand><cAut>AUT9<\/cAut><\/card>/.test(xml));
confere('frete 9 e informações do Simples', /<modFrete>9<\/modFrete>/.test(xml) && /OPTANTE PELO SIMPLES NACIONAL/.test(xml));
let erroCsosn = null;
try { S.nfceXml({ ...doc, items: [{ ...doc.items[0], icms_situacao_tributaria: '101' }] }, config, { ambiente: 'homologacao', serie: 10, numero: 8, idNota: 'n1' }); } catch (e) { erroCsosn = e; }
confere('CSOSN fora do piloto (101): recusa em vez de mandar errado', /101/.test(erroCsosn?.message ?? ''));

console.log('\nassinatura e QR Code');
const csc = 'ABCDEF0123456789ABCDEF0123456789';
const on = S.assinaComQr(xml, { chave, uf: 'MG', ambiente: 'homologacao', certificado, cscId: '000001', csc, tpEmis: 1, emissao: doc.data_emissao, vNF: doc.valor_total });
confere('assinatura RSA-SHA1 do infNFe confere', confereAssinatura(on.xml, { tag: 'infNFe', ns: S.NS, algoritmo: 'sha1' }));
confere('infNFeSupl entre o infNFe e a Signature', /<\/infNFe><infNFeSupl><qrCode>.+<\/qrCode><urlChave>.+<\/urlChave><\/infNFeSupl><Signature /.test(on.xml));
const p = on.qrUrl.split('?p=')[1];
const partes = p.split('|');
confere('QR online: chave|2|tpAmb|idCSC sem zeros|hash SHA-1 maiúsculo de (parâmetros + CSC)', partes.length === 5 && partes[0] === chave && partes[1] === '2' && partes[2] === '2' && partes[3] === '1'
  && partes[4] === createHash('sha1').update(`${partes.slice(0, 4).join('|')}${csc}`).digest('hex').toUpperCase(), p);
confere('QR de MG', on.qrUrl.startsWith('https://portalsped.fazenda.mg.gov.br/portalnfce/sistema/qrcode.xhtml?p='));
const off = S.nfceXml(doc, config, { ambiente: 'homologacao', serie: 10, numero: 9, idNota: 'n2', tpEmis: 9, contingencia: { quando: '2026-10-05T10:01:00-03:00', motivo: 'SEFAZ fora' } });
const offA = S.assinaComQr(off.xml, { chave: off.chave, uf: 'MG', ambiente: 'homologacao', certificado, cscId: '1', csc, tpEmis: 9, emissao: doc.data_emissao, vNF: doc.valor_total });
const po = offA.qrUrl.split('?p=')[1].split('|');
const dig = offA.xml.match(/<DigestValue>([^<]+)</)[1];
confere('contingência: tpEmis 9 na chave e no ide, com dhCont e xJust', off.chave[34] === '9' && /<tpEmis>9<\/tpEmis>/.test(off.xml) && /<dhCont>2026-10-05T10:01:00-03:00<\/dhCont><xJust>SEFAZ fora<\/xJust>/.test(off.xml));
confere('QR offline: chave|2|tpAmb|dia|vNF|digVal(hex)|idCSC|hash', po.length === 8 && po[3] === '05' && po[4] === '120.00' && po[5] === Buffer.from(dig, 'base64').toString('hex') && po[6] === '1'
  && po[7] === createHash('sha1').update(`${po.slice(0, 7).join('|')}${csc}`).digest('hex').toUpperCase(), po.join('|'));

console.log('\nSOAP e respostas');
const env = S.envelope('autorizacao', S.loteDe(on.xml, 123));
confere('envelope SOAP 1.2 com nfeDadosMsg do NFeAutorizacao4 e lote síncrono', /soap12:Envelope/.test(env) && /wsdl\/NFeAutorizacao4">/.test(env) && /<idLote>123<\/idLote><indSinc>1<\/indSinc><NFe /.test(env));
confere('URL de MG (homologação)', S.urlDoServico('MG', 'homologacao', 'autorizacao') === 'https://hnfce.fazenda.mg.gov.br/nfce/services/NFeAutorizacao4');
confere('URL de SP (produção)', S.urlDoServico('SP', 'producao', 'consulta') === 'https://nfce.fazenda.sp.gov.br/ws/NFeConsultaProtocolo4.asmx');
confere('as 27 UFs têm endereço; regime normal e UF vazia não emitem direto', Object.keys(S.CODIGO_UF).every((u) => S.ufAtendida(u)) && Object.keys(S.UFS).length === 27
  && S.podeDireto({ uf: 'BA', regime: 1 }) && !S.podeDireto({ uf: 'MG', regime: 3 }) && !S.podeDireto({ uf: '', regime: 1 }) && S.podeDireto({ uf: 'mg', regime: 4 }));
confere('BA autoriza na SVRS, mas o QR é o da Bahia', S.urlDoServico('BA', 'producao', 'autorizacao') === 'https://nfce.svrs.rs.gov.br/ws/NfeAutorizacao/NFeAutorizacao4.asmx'
  && S.UFS.BA.producao.qr === 'http://nfe.sefaz.ba.gov.br/servicos/nfce/qrcode.aspx');
confere('MT usa os nomes próprios dos serviços (NfeConsulta4)', S.urlDoServico('MT', 'homologacao', 'consulta') === 'https://homologacao.sefaz.mt.gov.br/nfcews/services/NfeConsulta4');
for (const u of Object.keys(S.UFS)) {
  const ok = ['homologacao', 'producao'].every((a) => S.UFS[u][a].qr && S.UFS[u][a].chave && ['autorizacao', 'consulta', 'status', 'evento', 'inutilizacao'].every((s) => /^https:\/\//.test(S.UFS[u].ws[a][s])));
  if (!ok) confere(`endereços completos de ${u}`, false);
}
const ba = S.nfceXml(doc, { ...config, uf: 'BA', codigo_municipio: '2927408' }, { ambiente: 'homologacao', serie: 10, numero: 1, idNota: 'ba' });
const baQr = S.assinaComQr(ba.xml, { chave: ba.chave, uf: 'BA', ambiente: 'homologacao', certificado, cscId: '1', csc, emissao: doc.data_emissao, vNF: doc.valor_total });
confere('NFC-e da Bahia: cUF 29 e QR/consulta da Bahia no cupom', /<cUF>29<\/cUF>/.test(ba.xml) && baQr.qrUrl.startsWith('http://hnfe.sefaz.ba.gov.br/servicos/nfce/qrcode.aspx?p=') && baQr.urlChave === 'http://hinternet.sefaz.ba.gov.br/nfce/consulta');

// ---------------------------------------------------------- SEFAZ falsa
let modo = 'autoriza';
const recebidos = [];
const prot = (chaveX, cStat, motivo) => `<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><verAplic>T</verAplic><chNFe>${chaveX}</chNFe><dhRecbto>2026-10-05T10:00:01-03:00</dhRecbto>${cStat === '100' ? '<nProt>131260000000001</nProt>' : ''}<digVal>x</digVal><cStat>${cStat}</cStat><xMotivo>${motivo}</xMotivo></infProt></protNFe>`;
const resposta = (corpo) => `<?xml version="1.0" encoding="utf-8"?><soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><nfeResultMsg>${corpo}</nfeResultMsg></soap:Body></soap:Envelope>`;
const sefaz = http.createServer((req, res) => {
  let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => {
    recebidos.push({ url: req.url, corpo: b, tipo: req.headers['content-type'] });
    const chaveX = b.match(/Id="NFe(\d{44})"/)?.[1] ?? b.match(/<chNFe>(\d{44})</)?.[1];
    let corpo;
    if (/NFeAutorizacao4/.test(req.url)) {
      corpo = modo === 'rejeita' ? `<retEnviNFe versao="4.00"><cStat>104</cStat><xMotivo>Lote processado</xMotivo>${prot(chaveX, '225', 'Rejeicao: Falha no Schema XML')}</retEnviNFe>`
        : modo === 'duplicada' ? `<retEnviNFe versao="4.00"><cStat>104</cStat><xMotivo>Lote processado</xMotivo>${prot(chaveX, '539', 'Duplicidade de NF-e com diferenca na Chave de Acesso')}</retEnviNFe>`
          : `<retEnviNFe versao="4.00"><cStat>104</cStat><xMotivo>Lote processado</xMotivo>${prot(chaveX, '100', 'Autorizado o uso da NF-e')}</retEnviNFe>`;
    } else if (/NFeConsultaProtocolo4/.test(req.url)) {
      corpo = modo === 'naoexiste' ? '<retConsSitNFe versao="4.00"><cStat>217</cStat><xMotivo>Rejeicao: NF-e nao consta na base de dados da SEFAZ</xMotivo></retConsSitNFe>'
        : `<retConsSitNFe versao="4.00"><cStat>100</cStat><xMotivo>Autorizado o uso da NF-e</xMotivo>${prot(chaveX, '100', 'Autorizado o uso da NF-e')}</retConsSitNFe>`;
    } else if (/NFeRecepcaoEvento4/.test(req.url)) {
      corpo = `<retEnvEvento versao="1.00"><cStat>128</cStat><xMotivo>Lote de Evento Processado</xMotivo><retEvento versao="1.00"><infEvento><cStat>135</cStat><xMotivo>Evento registrado e vinculado a NF-e</xMotivo><nProt>131260000000002</nProt></infEvento></retEvento></retEnvEvento>`;
    } else corpo = '<retConsStatServ><cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo></retConsStatServ>';
    res.writeHead(200, { 'content-type': 'application/soap+xml; charset=utf-8' }).end(resposta(corpo));
  });
});
await new Promise((ok) => sefaz.listen(0, '127.0.0.1', ok));
process.env.SEFAZ_URL_BASE = `http://127.0.0.1:${sefaz.address().port}`;
try {
  const em = S.emissorSefaz({ ambiente: 'homologacao', emit: config, certificado, pfx, senha: '1234', cscId: '1', csc, serie: 10 });
  let r = await em.emite('nfce', 'ZCREF', doc, { numero: 11, idNota: 'n3' });
  const pedido = recebidos.at(-1);
  confere('vai ao serviço de autorização de MG, SOAP 1.2', /\/MG\/NFeAutorizacao4$/.test(pedido.url) && /application\/soap\+xml/.test(pedido.tipo));
  confere('o que chegou à SEFAZ está assinado e confere', confereAssinatura(pedido.corpo.match(/<NFe [\s\S]*<\/NFe>/)[0], { tag: 'infNFe', ns: S.NS, algoritmo: 'sha1' }));
  confere('autorizada: número, série, protocolo, chave e QR', r.status === 201 && r.json.status === 'autorizado' && r.json.numero === '11' && r.json.serie === '10' && r.json.protocolo === '131260000000001'
    && /^\d{44}$/.test(r.json.chave_nfe) && /\?p=/.test(r.json.url), JSON.stringify(r.json).slice(0, 300));
  confere('XML guardado é o nfeProc (NFe + protNFe)', /^<\?xml[^>]*><nfeProc xmlns="http:\/\/www.portalfiscal.inf.br\/nfe" versao="4.00"><NFe [\s\S]*<\/NFe><protNFe versao="4.00"><infProt>/.test(r.json.xml));
  const { danfce } = await import('../src/fiscal/danfce.js');
  const cupom = danfce(r.json.xml);
  confere('cupom: emitente, itens, total, pagamento, chave em grupos de 4, CPF, protocolo, QR e aviso de homologação',
    /LOJA TESTE LTDA/.test(cupom) && /Boné/.test(cupom) && /SEM VALOR FISCAL/.test(cupom) && /Valor a pagar R\$<\/td><td class="v">120,00/.test(cupom) && /Cartão de crédito/.test(cupom)
    && new RegExp(r.json.chave_nfe.replace(/(\d{4})(?=\d)/g, '$1 ')).test(cupom) && /CPF 529\.982\.247-25/.test(cupom) && /131260000000001/.test(cupom)
    && /<svg/.test(cupom) && /HOMOLOGAÇÃO/.test(cupom) && !/<script/i.test(cupom));
  confere('cupom em contingência avisa "pendente de autorização"', /EMITIDA EM CONTINGÊNCIA/.test(danfce(offA.xml, { contingencia: true })));
  modo = 'rejeita';
  r = await em.emite('nfce', 'ZCREF2', doc, { numero: 12, idNota: 'n4' });
  confere('rejeitada: erro com o código e o motivo da SEFAZ', r.status === 422 && r.json.status === 'erro_autorizacao' && r.json.codigo === '225' && /Schema/.test(r.json.mensagem));
  modo = 'duplicada';
  r = await em.emite('nfce', 'ZCREF3', doc, { numero: 13, idNota: 'n5' });
  confere('duplicidade (539): "já processada" — consultar, não reenviar', r.json.codigo === 'already_processed');
  modo = 'autoriza';
  // sem SEFAZ: contingência offline
  const fora = S.emissorSefaz({ ambiente: 'homologacao', emit: config, certificado, pfx, senha: '1234', cscId: '1', csc, serie: 10,
    chama: async () => { throw new Error('ECONNREFUSED'); } });
  r = await fora.emite('nfce', 'ZCREF4', doc, { numero: 14, idNota: 'n6' });
  confere('sem SEFAZ: sai em contingência offline (tpEmis 9), assinada e com QR offline', r.status === 202 && r.json.status === 'contingencia' && r.json.chave_nfe[34] === '9'
    && /<tpEmis>9<\/tpEmis>/.test(r.json.xml_contingencia) && r.json.url.split('?p=')[1].split('|').length === 8, JSON.stringify(r.json).slice(0, 200));
  const depois = await em.transmiteContingencia(r.json.xml_contingencia);
  confere('voltou a SEFAZ: a contingência é transmitida e autorizada com a MESMA chave', depois.json.status === 'autorizado' && depois.json.chave_nfe === r.json.chave_nfe);
  const c = await em.consulta('nfce', depois.json.chave_nfe);
  confere('consulta pela chave: autorizada', c.json.status === 'autorizado' && c.json.protocolo === '131260000000001');
  modo = 'naoexiste';
  confere('consulta de chave que não está na SEFAZ (217): 404', (await em.consulta('nfce', depois.json.chave_nfe)).status === 404);
  const cc = await em.cancela('nfce', depois.json.chave_nfe, 'Venda cancelada pelo cliente na loja', { protocolo: '131260000000001' });
  const ev = recebidos.at(-1).corpo;
  confere('cancelamento: evento 110111 assinado, com protocolo e justificativa', /<tpEvento>110111<\/tpEvento>/.test(ev) && /<nProt>131260000000001<\/nProt>/.test(ev)
    && confereAssinatura(ev.match(/<evento [\s\S]*<\/evento>/)[0], { tag: 'infEvento', ns: S.NS, algoritmo: 'sha1' }));
  confere('cancelado (135): guarda o procEventoNFe', cc.json.status === 'cancelado' && /<procEventoNFe /.test(cc.json.xml_cancelamento));
} finally {
  sefaz.close();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
