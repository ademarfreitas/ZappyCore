/**
 * NFS-e Nacional DIRETO, com banco: o certificado guardado cifrado, a
 * numeração da DPS (reservada e gravada antes do envio), a emissão, a queda de
 * rede resolvida pela consulta da DPS, o XML guardado, o cancelamento e a
 * volta ao provedor. A Sefin é falsa (HTTP local); o certificado é de teste.
 */
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { gzipSync, gunzipSync } from 'node:zlib';
import forge from 'node-forge';

process.env.FISCAL_DIRETO = '1';
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = randomBytes(32).toString('base64');

// --- a Sefin Nacional falsa
const NS = 'http://www.sped.fazenda.gov.br/nfse';
const recebidas = [];
let modo = 'ok';
const sefin = createServer((req, res) => {
  const partes = [];
  req.on('data', (c) => partes.push(c));
  req.on('end', async () => {
    const { confereAssinatura } = await import('../src/fiscal/assinatura.js');
    const corpo = partes.length ? JSON.parse(Buffer.concat(partes).toString('utf8')) : null;
    const json = (s, j) => { res.writeHead(s, { 'content-type': 'application/json' }).end(JSON.stringify(j)); };
    const url = req.url;
    if (req.method === 'POST' && url.endsWith('/nfse')) {
      const dps = gunzipSync(Buffer.from(corpo.dpsXmlGZipB64, 'base64')).toString('utf8');
      const id = dps.match(/Id="(DPS\d{42})"/)[1];
      recebidas.push({ id, dps });
      if (!confereAssinatura(dps, { tag: 'infDPS', ns: NS })) return json(400, { erros: [{ codigo: 'E0714', descricao: 'Assinatura inválida' }] });
      if (modo === 'recusa') return json(400, { erros: [{ codigo: 'E0312', descricao: 'Código de tributação nacional inexistente' }] });
      if (modo === 'cai') { req.socket.destroy(); return; }
      const chave = `3170206211222333000181${String(recebidas.length).padStart(28, '0')}`;
      sefin.notas.set(id, chave);
      const nfse = `<NFSe xmlns="${NS}"><infNFSe Id="NFS${chave}"><nNFSe>${recebidas.length}</nNFSe></infNFSe>${dps}</NFSe>`;
      sefin.xml.set(chave, nfse);
      return json(201, { chaveAcesso: chave, idDps: id, nfseXmlGZipB64: gzipSync(nfse).toString('base64') });
    }
    const dps = url.match(/\/dps\/(DPS\d{42})$/);
    if (req.method === 'GET' && dps) {
      // a que "caiu": a Sefin recebeu e autorizou, só a resposta se perdeu
      if (!sefin.notas.has(dps[1])) {
        const chave = `3170206211222333000181${String(900 + recebidas.length).padStart(28, '0')}`;
        sefin.notas.set(dps[1], chave);
        sefin.xml.set(chave, `<NFSe><nNFSe>900</nNFSe></NFSe>`);
      }
      return json(200, { chaveAcesso: sefin.notas.get(dps[1]) });
    }
    const n = url.match(/\/nfse\/(\d{50})$/);
    if (req.method === 'GET' && n) return sefin.xml.has(n[1]) ? json(200, { nfseXmlGZipB64: gzipSync(sefin.xml.get(n[1])).toString('base64') }) : json(404, {});
    if (req.method === 'POST' && /\/eventos$/.test(url)) return json(201, { eventoXmlGZipB64: gzipSync('<evento>cancelada</evento>').toString('base64') });
    json(404, {});
  });
});
sefin.notas = new Map(); sefin.xml = new Map();
await new Promise((ok) => sefin.listen(0, '127.0.0.1', ok));
process.env.NFSE_NACIONAL_URL_HOMOLOGACAO = `http://127.0.0.1:${sefin.address().port}/SefinNacional`;
process.env.NFSE_NACIONAL_TEMPO_MS = '3000';

const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const N = await import('../src/fiscal/notas.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};

function pfx(senha, cnpj = '11222333000181') {
  const k = forge.pki.rsa.generateKeyPair(2048);
  const c = forge.pki.createCertificate();
  c.publicKey = k.publicKey; c.serialNumber = '02';
  c.validity.notBefore = new Date(Date.now() - 86400000); c.validity.notAfter = new Date(Date.now() + 365 * 86400000);
  const nome = [{ name: 'commonName', value: `BARBEARIA DIRETA LTDA:${cnpj}` }];
  c.setSubject(nome); c.setIssuer(nome); c.sign(k.privateKey, forge.md.sha256.create());
  return Buffer.from(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(k.privateKey, [c], senha, { algorithm: '3des' })).getBytes(), 'binary').toString('base64');
}

const TEL = '5534900005661';
let casa = null;
try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, cnpj)
    VALUES ('Barbearia Direta','Barbearia Direta','servico',true,false,'pdv','2027-12-31','11222333000181') RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dono',$2,'titular',$3,now())`, [casa, TEL, VERSAO_TERMOS]);
  const cli = (await consulta(`INSERT INTO cliente (casa_id, nome, documento) VALUES ($1,'Ademar Freitas','52998224725') RETURNING id`, [casa])).rows[0].id;
  const corte = (await consulta(`INSERT INTO produto (casa_id, nome, chave, tipo, preco) VALUES ($1,'Corte masculino','corte masculino','servico',50) RETURNING id`, [casa])).rows[0].id;
  await consulta(`INSERT INTO servico_detalhe (produto_id, casa_id, unidade) VALUES ($1,$2,'servico')`, [corte, casa]);
  const v = N.validaConfig({ razao_social: 'BARBEARIA DIRETA LTDA', regime: '4', cnae: '9602501', inscricao_municipal: '98765', logradouro: 'Rua Olegário Maciel',
    numero: '200', bairro: 'Centro', cep: '38400-084', municipio: 'Uberlândia', uf: 'MG', emite_nfse: '1', nfse_padrao: 'nacional', ambiente: 'homologacao',
    servico_codigo_nacional: '060101' });
  confere('configuração fiscal válida', !v.erros || !Object.keys(v.erros).length, JSON.stringify(v.erros));
  await N.salvaConfig(casa, v.dados);
  let numVenda = 1;
  const venda = async () => {
    const x = (await consulta(`INSERT INTO venda (casa_id, numero, cliente_id, total, forma_pagamento) VALUES ($1,$2,$3,50,'pix') RETURNING id`, [casa, numVenda++, cli])).rows[0];
    await consulta(`INSERT INTO venda_item (venda_id, casa_id, produto_id, descricao, quantidade, preco_unitario) VALUES ($1,$2,$3,'Corte masculino',1,50)`, [x.id, casa, corte]);
    const r = await N.rascunhoDaVenda(casa, x.id, { modelo: 'nfsen' });
    return r.nota?.id ?? r.id ?? r.notaId;
  };

  console.log('\ncertificado');
  let r = await N.guardaCertificadoDireto(casa, { certificado: pfx('abc'), senha: 'errada' });
  confere('senha errada: recusa, nada guardado', /senha/.test(r.erro ?? '') && !(await N.configDaCasa(casa)).tem_certificado_direto, r.erro);
  r = await N.guardaCertificadoDireto(casa, { certificado: pfx('abc', '99888777000166'), senha: 'abc' });
  confere('certificado de outro CNPJ: recusa', /outro CNPJ/.test(r.erro ?? ''), r.erro);
  const certOk = pfx('abc');
  r = await N.guardaCertificadoDireto(casa, { certificado: certOk, senha: 'abc' });
  const linha = (await consulta('SELECT emissor_nfse, certificado_cifrado, certificado_senha FROM fiscal_config WHERE casa_id = $1', [casa])).rows[0];
  confere('certificado certo: guardado e o emissor vira o nacional', r.ok && linha.emissor_nfse === 'nacional');
  confere('guardado CIFRADO (nem o arquivo nem a senha em claro)', !linha.certificado_cifrado.toString('latin1').includes(certOk.slice(10, 60))
    && !linha.certificado_senha.toString('latin1').includes('abc'));

  console.log('\nemissão direta');
  const n1 = await venda();
  confere('rascunho de NFS-e nacional', !!n1, n1);
  r = await N.emite(casa, n1, { hoje: '2026-10-04' });
  let nota = await N.notaDaCasa(casa, n1);
  confere('autorizada na hora, direto na Sefin', r.ok && nota.status === 'autorizada' && /^\d{50}$/.test(nota.chave ?? '') && nota.numero === '1', JSON.stringify(r) + nota.mensagem);
  confere('a DPS foi gravada na nota (série 70000, nº 1) e assinada', /^DPS\d{42}$/.test(nota.dps_id) && nota.dps_id.endsWith('70000000000000000001') && recebidas[0].id === nota.dps_id);
  const x1 = (await consulta('SELECT xml FROM nota_fiscal WHERE id = $1', [n1])).rows[0];
  confere('o XML da NFS-e ficou guardado (veio na resposta)', x1.xml && /<nNFSe>1<\/nNFSe>/.test(gunzipSync(x1.xml).toString('utf8')));
  const arq = await N.arquivoDaNota(casa, n1, 'xml');
  confere('baixar o XML sai do banco', arq && /NFSe/.test(arq.bytes.toString('utf8')));

  console.log('\nrecusa e reenvio');
  modo = 'recusa';
  const n2 = await venda();
  r = await N.emite(casa, n2, { hoje: '2026-10-04' });
  nota = await N.notaDaCasa(casa, n2);
  confere('recusada: a mensagem da Sefin aparece', nota.status === 'rejeitada' && /tributação nacional inexistente/.test(nota.mensagem ?? ''), nota.mensagem);
  modo = 'ok';
  r = await N.emite(casa, n2, { hoje: '2026-10-04' });
  nota = await N.notaDaCasa(casa, n2);
  confere('corrigiu e emitiu de novo: número novo de DPS (o recusado não se repete)', nota.status === 'autorizada' && nota.dps_id.endsWith('70000000000000000003'), nota.dps_id);

  console.log('\nqueda de rede no envio');
  modo = 'cai';
  const n3 = await venda();
  r = await N.emite(casa, n3, { hoje: '2026-10-04' });
  nota = await N.notaDaCasa(casa, n3);
  confere('sem resposta: fica processando, com a DPS gravada', r.semResposta && nota.status === 'processando' && !!nota.dps_id, JSON.stringify(r));
  modo = 'ok';
  const s = await N.sincroniza(casa, n3);
  confere('a consulta pela DPS acha a nota autorizada (não emite duas vezes)', s.nota?.status === 'autorizada' && /^\d{50}$/.test(s.nota.chave ?? '')
    && recebidas.filter((x) => x.id === nota.dps_id).length === 1, JSON.stringify(s.nota?.status));

  console.log('\ncancelamento');
  r = await N.cancela(casa, n1, 'Serviço lançado por engano, cliente não compareceu');
  nota = await N.notaDaCasa(casa, n1);
  const xc = (await consulta('SELECT xml_cancelamento FROM nota_fiscal WHERE id = $1', [n1])).rows[0];
  confere('cancelada direto, com o XML do evento guardado', r.ok && nota.status === 'cancelada' && xc.xml_cancelamento && /cancelada/.test(gunzipSync(xc.xml_cancelamento).toString()), JSON.stringify(r));

  console.log('\nvoltar ao provedor');
  await N.desligaDireto(casa);
  const d = (await consulta('SELECT emissor_nfse, certificado_cifrado, certificado_senha FROM fiscal_config WHERE casa_id = $1', [casa])).rows[0];
  confere('desligar: volta ao provedor e APAGA o certificado e a senha', d.emissor_nfse === 'provedor' && !d.certificado_cifrado && !d.certificado_senha);
  process.env.FISCAL_DIRETO = '0';
  r = await N.guardaCertificadoDireto(casa, { certificado: certOk, senha: 'abc' });
  confere('servidor sem FISCAL_DIRETO: não guarda certificado', /não está ligada/.test(r.erro ?? ''));
} catch (e) {
  falhou++;
  console.log('  FALHOU (exceção)', e.stack?.slice(0, 800));
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  sefin.close();
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
