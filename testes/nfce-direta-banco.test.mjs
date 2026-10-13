/**
 * NFC-e DIRETO na SEFAZ, com banco: certificado e CSC guardados cifrados, série
 * própria e número reservado antes do envio, autorização, XML (nfeProc) e cupom,
 * rejeição reaproveitando o número, contingência offline transmitida depois,
 * contingência cuja online já existia (resposta perdida), cancelamento e a
 * volta à Focus. SEFAZ falsa (HTTP local); certificado de teste.
 */
import { createServer } from 'node:http';
import { randomBytes } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import forge from 'node-forge';

process.env.FISCAL_DIRETO = '1';
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = randomBytes(32).toString('base64');

// --- a SEFAZ falsa (MG)
let modo = 'autoriza';
const autorizadas = new Map(); // chave → protocolo
const recebidas = [];
const prot = (chave, cStat, motivo, nProt = null) => `<protNFe versao="4.00"><infProt><tpAmb>2</tpAmb><chNFe>${chave}</chNFe><dhRecbto>2026-10-05T10:00:01-03:00</dhRecbto>${nProt ? `<nProt>${nProt}</nProt>` : ''}<cStat>${cStat}</cStat><xMotivo>${motivo}</xMotivo></infProt></protNFe>`;
const sefaz = createServer((req, res) => {
  let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => {
    const responde = (corpo) => res.writeHead(200, { 'content-type': 'application/soap+xml' }).end(`<soap:Envelope xmlns:soap="http://www.w3.org/2003/05/soap-envelope"><soap:Body><nfeResultMsg>${corpo}</nfeResultMsg></soap:Body></soap:Envelope>`);
    if (modo === 'fora') { req.socket.destroy(); return; }
    if (/NFeAutorizacao4/.test(req.url)) {
      const chave = b.match(/Id="NFe(\d{44})"/)[1];
      recebidas.push({ chave, xml: b });
      if (modo === 'rejeita') return responde(`<retEnviNFe><cStat>104</cStat><xMotivo>Lote processado</xMotivo>${prot(chave, '778', 'Rejeicao: Informado NCM inexistente')}</retEnviNFe>`);
      // a normal (tpEmis 1) desta numeração já foi autorizada: duplicidade com diferença na chave
      const normal = `${chave.slice(0, 34)}1`;
      if ([...autorizadas.keys()].some((k) => k.startsWith(normal) && k !== chave)) return responde(`<retEnviNFe><cStat>104</cStat><xMotivo>Lote processado</xMotivo>${prot(chave, '539', 'Duplicidade de NF-e com diferenca na Chave de Acesso')}</retEnviNFe>`);
      const n = `1312600000${String(autorizadas.size + 1).padStart(5, '0')}`;
      autorizadas.set(chave, n);
      if (modo === 'perde-resposta') { req.socket.destroy(); return; }
      return responde(`<retEnviNFe><cStat>104</cStat><xMotivo>Lote processado</xMotivo>${prot(chave, '100', 'Autorizado o uso da NF-e', n)}</retEnviNFe>`);
    }
    if (/NFeConsultaProtocolo4/.test(req.url)) {
      const chave = b.match(/<chNFe>(\d{44})</)[1];
      if (!autorizadas.has(chave)) return responde('<retConsSitNFe><cStat>217</cStat><xMotivo>Rejeicao: NF-e nao consta na base de dados da SEFAZ</xMotivo></retConsSitNFe>');
      return responde(`<retConsSitNFe><cStat>100</cStat><xMotivo>Autorizado</xMotivo>${prot(chave, '100', 'Autorizado o uso da NF-e', autorizadas.get(chave))}</retConsSitNFe>`);
    }
    if (/NFeRecepcaoEvento4/.test(req.url)) return responde('<retEnvEvento><cStat>128</cStat><xMotivo>Lote processado</xMotivo><retEvento versao="1.00"><infEvento><cStat>135</cStat><xMotivo>Evento registrado</xMotivo><nProt>131260000099999</nProt></infEvento></retEvento></retEnvEvento>');
    responde('<retConsStatServ><cStat>107</cStat><xMotivo>Servico em Operacao</xMotivo></retConsStatServ>');
  });
});
await new Promise((ok) => sefaz.listen(0, '127.0.0.1', ok));
process.env.SEFAZ_URL_BASE = `http://127.0.0.1:${sefaz.address().port}`;
process.env.SEFAZ_TEMPO_MS = '3000';

const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const N = await import('../src/fiscal/notas.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
function pfx(senha) {
  const k = forge.pki.rsa.generateKeyPair(2048);
  const c = forge.pki.createCertificate();
  c.publicKey = k.publicKey; c.serialNumber = '03';
  c.validity.notBefore = new Date(Date.now() - 86400000); c.validity.notAfter = new Date(Date.now() + 365 * 86400000);
  const nome = [{ name: 'commonName', value: 'LOJA DIRETA LTDA:11222333000181' }];
  c.setSubject(nome); c.setIssuer(nome); c.sign(k.privateKey, forge.md.sha256.create());
  return Buffer.from(forge.asn1.toDer(forge.pkcs12.toPkcs12Asn1(k.privateKey, [c], senha, { algorithm: '3des' })).getBytes(), 'binary').toString('base64');
}

const TEL = '5534900005771';
const HOJE = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
let casa = null;
try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, cnpj)
    VALUES ('Loja Direta','Loja Direta','produto',false,false,'pdv','2027-12-31','11222333000181') RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dona',$2,'titular',$3,now())`, [casa, TEL, VERSAO_TERMOS]);
  const camisa = (await consulta(`INSERT INTO produto (casa_id, nome, chave, tipo, preco, ncm) VALUES ($1,'Camisa','camisa','produto',60,'61091000') RETURNING id`, [casa])).rows[0].id;
  const v = N.validaConfig({ razao_social: 'LOJA DIRETA LTDA', regime: '1', cnae: '4781400', inscricao_estadual: '0012345670012', logradouro: 'Av. Afonso Pena',
    numero: '100', bairro: 'Centro', cep: '38400-128', municipio: 'Uberlândia', uf: 'MG', emite_nfce: '1', ambiente: 'homologacao' });
  confere('configuração fiscal válida (NFC-e, MG, Simples)', !v.erros || !Object.keys(v.erros).length, JSON.stringify(v.erros));
  await N.salvaConfig(casa, v.dados);
  let numVenda = 1;
  const venda = async () => {
    const x = (await consulta(`INSERT INTO venda (casa_id, numero, total, forma_pagamento) VALUES ($1,$2,60,'dinheiro') RETURNING id`, [casa, numVenda++])).rows[0];
    await consulta(`INSERT INTO venda_item (venda_id, casa_id, produto_id, descricao, quantidade, preco_unitario) VALUES ($1,$2,$3,'Camisa',1,60)`, [x.id, casa, camisa]);
    const r = await N.rascunhoDaVenda(casa, x.id, { modelo: 'nfce' });
    return r.nota?.id ?? r.id ?? r.notaId;
  };
  const nota = (id) => N.notaDaCasa(casa, id);

  console.log('\nligar a NFC-e direta');
  let r = await N.defineEmissorNfce(casa, { direto: true });
  confere('sem certificado: não liga', /certificado/.test(r.erro ?? ''), r.erro);
  r = await N.guardaCertificadoDireto(casa, { certificado: pfx('abc'), senha: 'abc', paraNfse: false });
  confere('certificado guardado SEM mexer na NFS-e', r.ok && (await N.configDaCasa(casa)).emissor_nfse === 'provedor');
  r = await N.defineEmissorNfce(casa, { direto: true });
  confere('sem CSC: não liga', /CSC/.test(r.erro ?? ''), r.erro);
  confere('CSC inválido: recusa', !!(await N.guardaCsc(casa, { ambiente: 'homologacao', id: '1', csc: 'curto' })).erro);
  r = await N.guardaCsc(casa, { ambiente: 'homologacao', id: '000001', csc: 'ABCDEF0123456789ABCDEF0123456789' });
  const linha = (await consulta('SELECT csc_id_homologacao, csc_homologacao FROM fiscal_config WHERE casa_id = $1', [casa])).rows[0];
  confere('CSC guardado CIFRADO', r.ok && linha.csc_id_homologacao === '000001' && !linha.csc_homologacao.toString('latin1').includes('ABCDEF0123456789'));
  r = await N.defineEmissorNfce(casa, { direto: true, serie: '12' });
  const cfg = await N.configDaCasa(casa);
  confere('ligada, série própria 12', r.ok && cfg.emissor_nfce === 'sefaz' && cfg.nfce_serie_direta === 12);

  console.log('\nemissão');
  const n1 = await venda();
  r = await N.emite(casa, n1, { hoje: HOJE });
  let x = await nota(n1);
  confere('autorizada direto na SEFAZ: nº 1, série 12, chave e protocolo', r.ok && x.status === 'autorizada' && x.numero === '1' && x.serie === '12' && /^\d{44}$/.test(x.chave) && !!x.protocolo && x.emissor === 'sefaz',
    JSON.stringify({ r, s: x.status, m: x.mensagem }));
  const xml = await N.arquivoDaNota(casa, n1, 'xml');
  confere('XML guardado é o nfeProc', /<nfeProc /.test(xml?.bytes.toString('utf8') ?? ''));
  const cupom = await N.arquivoDaNota(casa, n1, 'pdf');
  confere('cupom (DANFE NFC-e) sai do banco, com protocolo e QR', /text\/html/.test(cupom?.tipo ?? '') && /Protocolo de autorização/.test(cupom.bytes.toString('utf8')) && /<svg/.test(cupom.bytes.toString('utf8')));

  console.log('\nrejeição');
  modo = 'rejeita';
  const n2 = await venda();
  await N.emite(casa, n2, { hoje: HOJE });
  x = await nota(n2);
  confere('rejeitada com o motivo da SEFAZ; ficou com o nº 2', x.status === 'rejeitada' && /NCM/.test(x.mensagem ?? '') && x.numero === '2', x.mensagem);
  modo = 'autoriza';
  await N.emite(casa, n2, { hoje: HOJE });
  x = await nota(n2);
  confere('corrigiu e emitiu: REAPROVEITA o nº 2 (rejeição não consome número)', x.status === 'autorizada' && x.numero === '2' && (await N.configDaCasa(casa)).proximo_nfce === 3, JSON.stringify({ s: x.status, n: x.numero, p: (await N.configDaCasa(casa)).proximo_nfce, m: x.mensagem }));

  {
    const cont = (await consulta('SELECT proximo_nfce, proximo_nfce_homologacao FROM fiscal_config WHERE casa_id = $1', [casa])).rows[0];
    confere('numeração da homologação separada: o contador de produção continua no 1', Number(cont.proximo_nfce) === 1 && Number(cont.proximo_nfce_homologacao) === 3, JSON.stringify(cont));
  }
  console.log('\ncontingência');
  modo = 'fora';
  const n3 = await venda();
  r = await N.emite(casa, n3, { hoje: HOJE });
  x = await nota(n3);
  confere('sem SEFAZ: sai em contingência (tpEmis 9) e o cupom já imprime', r.contingencia && x.status === 'processando' && x.em_contingencia && x.chave[34] === '9'
    && /EMITIDA EM CONTINGÊNCIA/.test((await N.arquivoDaNota(casa, n3, 'pdf'))?.bytes.toString('utf8') ?? ''), JSON.stringify(r));
  {
    const i = await N.inutiliza(casa, { modelo: 'nfce', serie: x.serie, numero_inicial: x.numero, justificativa: 'Número pulado por falha do sistema na loja' });
    confere('inutilizar o número da NFC-e em contingência: recusa', /contingência/.test(i.erro ?? ''), JSON.stringify(i));
  }
  confere('cancelar antes de transmitir: avisa e não tenta', /contingência/.test((await N.cancela(casa, n3, 'Cliente desistiu da compra na loja')).erro ?? ''));
  modo = 'autoriza';
  let s = await N.sincroniza(casa, n3);
  x = await nota(n3);
  confere('SEFAZ voltou: a contingência é transmitida e autorizada (mesma chave)', x.status === 'autorizada' && !x.em_contingencia && x.chave[34] === '9' && !!x.protocolo, JSON.stringify({ s: x.status, m: x.mensagem }));

  console.log('\nresposta perdida + contingência');
  modo = 'perde-resposta';
  const n4 = await venda();
  r = await N.emite(casa, n4, { hoje: HOJE });
  x = await nota(n4);
  confere('a SEFAZ autorizou mas a resposta se perdeu: saiu em contingência', r.contingencia && x.em_contingencia);
  modo = 'autoriza';
  await N.sincroniza(casa, n4);
  x = await nota(n4);
  const xml4 = (await N.arquivoDaNota(casa, n4, 'xml'))?.bytes.toString('utf8') ?? '';
  confere('na transmissão, a SEFAZ acusa duplicidade: vale a nota ONLINE (tpEmis 1), sem nota em dobro', x.status === 'autorizada' && x.chave[34] === '1' && !x.em_contingencia
    && autorizadas.has(x.chave) && /<tpEmis>1<\/tpEmis>/.test(xml4), JSON.stringify({ s: x.status, c: x.chave, m: x.mensagem }));

  console.log('\ncancelamento e volta à Focus');
  // o prazo de 30 min conta do protocolo da SEFAZ (dhRecbto 05/10 10:00:01 na SEFAZ falsa), não do nosso relógio
  const autorizou = await N.autorizadaNaSefazEm(casa, n1);
  confere('a hora da autorização vem do protocolo da SEFAZ', autorizou?.toISOString() === '2026-10-05T13:00:01.000Z', String(autorizou));
  r = await N.cancela(casa, n1, 'Venda cancelada a pedido do cliente');
  confere('dias depois da autorização na SEFAZ: passou do prazo, mesmo com o servidor sabendo agora', /30 minutos/.test(r.erro ?? ''), JSON.stringify(r));
  r = await N.cancela(casa, n1, 'Venda cancelada a pedido do cliente', { agora: new Date(autorizou.getTime() + 10 * 60000) });
  x = await nota(n1);
  confere('cancelada na SEFAZ (evento 110111)', r.ok && x.status === 'cancelada', JSON.stringify(r));
  r = await N.defineEmissorNfce(casa, { direto: false });
  confere('desligar volta a NFC-e para a Focus', r.ok && (await N.configDaCasa(casa)).emissor_nfce === 'provedor');
  confere('as notas diretas continuam com o emissor delas (consultar/cancelar na SEFAZ)', (await nota(n2)).emissor === 'sefaz');
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  sefaz.close();
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
