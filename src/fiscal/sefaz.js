/**
 * NFC-e (modelo 65) DIRETO na SEFAZ, sem provedor — a nota de consumidor do
 * PDV, que é a nota mais frequente do varejo (FISCAL-DIRETO.md, item 5).
 *
 * O que este arquivo faz (as partes puras têm teste em sefaz.test.mjs):
 *   · a CHAVE DE ACESSO (44 dígitos, DV módulo 11);
 *   · o XML da NFC-e 4.00 a partir do MESMO documento que ia à Focus
 *     (montagem.js `montaNFCe`), mais o emitente (fiscal_config);
 *   · a assinatura (RSA-SHA1, a da NF-e 4.00 — assinatura.js);
 *   · o QR Code versão 2 (com CSC), online e em contingência offline;
 *   · os envelopes SOAP 1.2 (autorização síncrona, consulta, status, evento de
 *     cancelamento, inutilização) e a leitura das respostas;
 *   · o EMISSOR: o mesmo contrato do provedor e do emissor nacional
 *     (emite / consulta / cancela / arquivo), para notas.js tratar igual.
 *
 * Escopo: as 27 UFs (oito autorizadoras próprias + SVRS), Simples Nacional e
 * MEI (CRT 1, 2 e 4). Regime normal (CRT 3) fica para depois (CBS/IBS da
 * reforma tributária e ICMS próprio exigem mais grupos).
 *
 * QR Code versão 3 (NT 2025.001, assinatura no lugar do CSC): obrigatório só
 * para produtor rural pessoa física; para CNPJ a versão 2 continua valendo.
 */
import { createHash } from 'node:crypto';
import { request } from 'node:https';
import { el, assinaXml } from './assinatura.js';
import { cent, digitos, simples } from './regras.js';

export const NS = 'http://www.portalfiscal.inf.br/nfe';
export const VERSAO = '4.00';
export const VER_PROC = 'ZappyCore 1.0';
const TEMPO = Number(process.env.SEFAZ_TEMPO_MS ?? 20000);

export const CODIGO_UF = {
  RO: 11, AC: 12, AM: 13, RR: 14, PA: 15, AP: 16, TO: 17, MA: 21, PI: 22, CE: 23, RN: 24, PB: 25, PE: 26, AL: 27, SE: 28, BA: 29,
  MG: 31, ES: 32, RJ: 33, SP: 35, PR: 41, SC: 42, RS: 43, MS: 50, MT: 51, GO: 52, DF: 53,
};
/**
 * Endereços da NFC-e das 27 UFs (out/2026). Fontes: portal SVRS (serviços),
 * SPED MG, e os arquivos mantidos pelo projeto sped-nfe (nfephp:
 * wsnfe_4.00_mod65.xml e uri_consulta_nfce.json), usados em produção por muitos
 * emissores. Oito UFs autorizam a NFC-e no próprio servidor; as outras 19 usam
 * a SEFAZ Virtual do RS (SVRS) — mas o QR Code e a consulta pela chave são
 * SEMPRE os da UF (a SEFAZ confere: rejeição 395/878 se divergir).
 *
 * Cada UF: { ws: { homologacao, producao } com a URL de cada serviço, qr e
 * chave por ambiente }. Mudou um endereço: troca aqui.
 */
const servicos = (base, nomes) => Object.fromEntries(Object.entries(nomes).map(([k, v]) => [k, base + v]));
const PADRAO = { autorizacao: 'NFeAutorizacao4', consulta: 'NFeConsultaProtocolo4', status: 'NFeStatusServico4', evento: 'NFeRecepcaoEvento4', inutilizacao: 'NFeInutilizacao4' };
const ASMX = Object.fromEntries(Object.entries(PADRAO).map(([k, v]) => [k, `${v}.asmx`]));
const AM_MT = { autorizacao: 'NfeAutorizacao4', consulta: 'NfeConsulta4', status: 'NfeStatusServico4', evento: 'RecepcaoEvento4', inutilizacao: 'NfeInutilizacao4' };
const RS_SVRS = { autorizacao: 'NfeAutorizacao/NFeAutorizacao4.asmx', consulta: 'NfeConsulta/NfeConsulta4.asmx', status: 'NfeStatusServico/NfeStatusServico4.asmx',
  evento: 'recepcaoevento/recepcaoevento4.asmx', inutilizacao: 'nfeinutilizacao/nfeinutilizacao4.asmx' };
const SVRS = { homologacao: servicos('https://nfce-homologacao.svrs.rs.gov.br/ws/', RS_SVRS), producao: servicos('https://nfce.svrs.rs.gov.br/ws/', RS_SVRS) };
const proprio = (hom, prod, nomes) => ({ homologacao: servicos(hom, nomes), producao: servicos(prod, nomes) });
// [qr homologação, qr produção, chave homologação, chave produção]
const uf = (ws, qrH, qrP, chH, chP) => ({ ws, homologacao: { qr: qrH, chave: chH }, producao: { qr: qrP, chave: chP } });

export const UFS = {
  // ---- autorizadoras próprias
  AM: uf(proprio('https://homnfce.sefaz.am.gov.br/nfce-services/services/', 'https://nfce.sefaz.am.gov.br/nfce-services/services/', AM_MT),
    'https://sistemas.sefaz.am.gov.br/nfceweb-hom/consultarNFCe.jsp', 'https://sistemas.sefaz.am.gov.br/nfceweb/consultarNFCe.jsp', 'www.sefaz.am.gov.br/nfce/consulta', 'www.sefaz.am.gov.br/nfce/consulta'),
  GO: uf(proprio('https://homolog.sefaz.go.gov.br/nfe/services/', 'https://nfe.sefaz.go.gov.br/nfe/services/', PADRAO),
    'https://nfewebhomolog.sefaz.go.gov.br/nfeweb/sites/nfce/danfeNFCe', 'https://nfeweb.sefaz.go.gov.br/nfeweb/sites/nfce/danfeNFCe', 'www.nfce.go.gov.br/post/ver/214413/consulta-nfc-e-homologacao', 'www.sefaz.go.gov.br/nfce/consulta'),
  MG: uf(proprio('https://hnfce.fazenda.mg.gov.br/nfce/services/', 'https://nfce.fazenda.mg.gov.br/nfce/services/', PADRAO),
    'https://portalsped.fazenda.mg.gov.br/portalnfce/sistema/qrcode.xhtml', 'https://portalsped.fazenda.mg.gov.br/portalnfce/sistema/qrcode.xhtml', 'https://hportalsped.fazenda.mg.gov.br/portalnfce', 'https://portalsped.fazenda.mg.gov.br/portalnfce'),
  MS: uf(proprio('https://hom.nfce.sefaz.ms.gov.br/ws/', 'https://nfce.sefaz.ms.gov.br/ws/', PADRAO),
    'http://www.dfe.ms.gov.br/nfce/qrcode', 'http://www.dfe.ms.gov.br/nfce/qrcode', 'http://www.dfe.ms.gov.br/nfce/consulta', 'http://www.dfe.ms.gov.br/nfce/consulta'),
  MT: uf(proprio('https://homologacao.sefaz.mt.gov.br/nfcews/services/', 'https://nfce.sefaz.mt.gov.br/nfcews/services/', AM_MT),
    'http://homologacao.sefaz.mt.gov.br/nfce/consultanfce', 'http://www.sefaz.mt.gov.br/nfce/consultanfce', 'http://homologacao.sefaz.mt.gov.br/nfce/consultanfce', 'http://www.sefaz.mt.gov.br/nfce/consultanfce'),
  PR: uf(proprio('https://homologacao.nfce.sefa.pr.gov.br/nfce/', 'https://nfce.sefa.pr.gov.br/nfce/', PADRAO),
    'http://www.fazenda.pr.gov.br/nfce/qrcode', 'http://www.fazenda.pr.gov.br/nfce/qrcode', 'http://www.fazenda.pr.gov.br/nfce/consulta', 'http://www.fazenda.pr.gov.br/nfce/consulta'),
  RS: uf(proprio('https://nfce-homologacao.sefazrs.rs.gov.br/ws/', 'https://nfce.sefazrs.rs.gov.br/ws/', RS_SVRS),
    'https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx', 'https://www.sefaz.rs.gov.br/NFCE/NFCE-COM.aspx', 'www.sefaz.rs.gov.br/nfce/consulta', 'www.sefaz.rs.gov.br/nfce/consulta'),
  SP: uf(proprio('https://homologacao.nfce.fazenda.sp.gov.br/ws/', 'https://nfce.fazenda.sp.gov.br/ws/', ASMX),
    'https://www.homologacao.nfce.fazenda.sp.gov.br/qrcode', 'https://www.nfce.fazenda.sp.gov.br/qrcode', 'https://www.homologacao.nfce.fazenda.sp.gov.br/NFCeConsultaPublica', 'https://www.nfce.fazenda.sp.gov.br/NFCeConsultaPublica'),
  // ---- SEFAZ Virtual do RS (SVRS)
  AC: uf(SVRS, 'http://www.hml.sefaznet.ac.gov.br/nfce/qrcode', 'http://www.sefaznet.ac.gov.br/nfce/qrcode', 'www.sefaznet.ac.gov.br/nfce/consulta', 'www.sefaznet.ac.gov.br/nfce/consulta'),
  AL: uf(SVRS, 'http://nfce.sefaz.al.gov.br/QRCode/consultarNFCe.jsp', 'http://nfce.sefaz.al.gov.br/QRCode/consultarNFCe.jsp', 'www.sefaz.al.gov.br/nfce/consulta', 'www.sefaz.al.gov.br/nfce/consulta'),
  AP: uf(SVRS, 'https://www.sefaz.ap.gov.br/nfcehml/nfce.php', 'https://www.sefaz.ap.gov.br/nfce/nfcep.php', 'www.sefaz.ap.gov.br/nfce/consulta', 'www.sefaz.ap.gov.br/nfce/consulta'),
  BA: uf(SVRS, 'http://hnfe.sefaz.ba.gov.br/servicos/nfce/qrcode.aspx', 'http://nfe.sefaz.ba.gov.br/servicos/nfce/qrcode.aspx', 'http://hinternet.sefaz.ba.gov.br/nfce/consulta', 'http://www.sefaz.ba.gov.br/nfce/consulta'),
  CE: uf(SVRS, 'http://nfceh.sefaz.ce.gov.br/pages/ShowNFCe.html', 'http://nfce.sefaz.ce.gov.br/pages/ShowNFCe.html', 'www.sefaz.ce.gov.br/nfce/consulta', 'www.sefaz.ce.gov.br/nfce/consulta'),
  DF: uf(SVRS, 'http://dec.fazenda.df.gov.br/ConsultarNFCe.aspx', 'http://www.fazenda.df.gov.br/nfce/qrcode', 'www.fazenda.df.gov.br/nfce/consulta', 'www.fazenda.df.gov.br/nfce/consulta'),
  ES: uf(SVRS, 'http://homologacao.sefaz.es.gov.br/ConsultaNFCe/qrcode.aspx', 'http://app.sefaz.es.gov.br/ConsultaNFCe/qrcode.aspx', 'www.sefaz.es.gov.br/nfce/consulta', 'www.sefaz.es.gov.br/nfce/consulta'),
  MA: uf(SVRS, 'http://www.hom.nfce.sefaz.ma.gov.br/portal/consultarNFCe.jsp', 'http://www.nfce.sefaz.ma.gov.br/portal/consultarNFCe.jsp', 'www.sefaz.ma.gov.br/nfce/consulta', 'www.sefaz.ma.gov.br/nfce/consulta'),
  PA: uf(SVRS, 'https://appnfc.sefa.pa.gov.br/portal-homologacao/view/consultas/nfce/nfceForm.seam', 'https://appnfc.sefa.pa.gov.br/portal/view/consultas/nfce/nfceForm.seam', 'www.sefa.pa.gov.br/nfce/consulta', 'www.sefa.pa.gov.br/nfce/consulta'),
  PB: uf(SVRS, 'http://www.sefaz.pb.gov.br/nfcehom', 'http://www.sefaz.pb.gov.br/nfce', 'www.sefaz.pb.gov.br/nfcehom', 'www.sefaz.pb.gov.br/nfce/consulta'),
  PE: uf(SVRS, 'http://nfcehomolog.sefaz.pe.gov.br/nfce/consulta', 'http://nfce.sefaz.pe.gov.br/nfce/consulta', 'nfce.sefaz.pe.gov.br/nfce/consulta', 'nfce.sefaz.pe.gov.br/nfce/consulta'),
  PI: uf(SVRS, 'http://www.sefaz.pi.gov.br/nfce/qrcode', 'http://www.sefaz.pi.gov.br/nfce/qrcode', 'www.sefaz.pi.gov.br/nfce/consulta', 'www.sefaz.pi.gov.br/nfce/consulta'),
  RJ: uf(SVRS, 'http://www4.fazenda.rj.gov.br/consultaNFCe/QRCode', 'https://consultadfe.fazenda.rj.gov.br/consultaNFCe/QRCode', 'www.fazenda.rj.gov.br/nfce/consulta', 'www.fazenda.rj.gov.br/nfce/consulta'),
  RN: uf(SVRS, 'http://hom.nfce.set.rn.gov.br/consultarNFCe.aspx', 'http://nfce.set.rn.gov.br/consultarNFCe.aspx', 'www.set.rn.gov.br/nfce/consulta', 'www.set.rn.gov.br/nfce/consulta'),
  RO: uf(SVRS, 'http://www.nfce.sefin.ro.gov.br/consultanfce/consulta.jsp', 'http://www.nfce.sefin.ro.gov.br/consultanfce/consulta.jsp', 'www.sefin.ro.gov.br/nfce/consulta', 'www.sefin.ro.gov.br/nfce/consulta'),
  RR: uf(SVRS, 'http://200.174.88.103:8080/nfce/servlet/qrcode', 'https://www.sefaz.rr.gov.br/servlet/qrcode', 'www.sefaz.rr.gov.br/nfce/consulta', 'www.sefaz.rr.gov.br/nfce/consulta'),
  SC: uf(SVRS, 'https://hom.sat.sef.sc.gov.br/nfce/consulta', 'https://sat.sef.sc.gov.br/nfce/consulta', 'https://hom.sat.sef.sc.gov.br/nfce/consulta', 'https://sat.sef.sc.gov.br/nfce/consulta'),
  SE: uf(SVRS, 'http://www.hom.nfe.se.gov.br/nfce/qrcode', 'http://www.nfce.se.gov.br/nfce/qrcode', 'http://www.hom.nfe.se.gov.br/nfce/consulta', 'http://www.nfce.se.gov.br/nfce/consulta'),
  TO: uf(SVRS, 'http://homologacao.sefaz.to.gov.br/nfce/qrcode', 'http://www.sefaz.to.gov.br/nfce/qrcode', 'http://homologacao.sefaz.to.gov.br/nfce/consulta.jsf', 'www.sefaz.to.gov.br/nfce/consulta'),
};
/** As que autorizam no próprio servidor (as demais: SVRS). */
export const AUTORIZADORA_PROPRIA = new Set(['AM', 'GO', 'MG', 'MS', 'MT', 'PR', 'RS', 'SP']);
const WSDL = { autorizacao: 'NFeAutorizacao4', consulta: 'NFeConsultaProtocolo4', status: 'NFeStatusServico4', evento: 'NFeRecepcaoEvento4', inutilizacao: 'NFeInutilizacao4' };

export const ufAtendida = (uf) => !!UFS[String(uf ?? '').toUpperCase()];
/** A empresa pode emitir NFC-e direto? (UF conhecida e Simples/MEI) */
export const podeDireto = (cfg) => ufAtendida(cfg?.uf) && simples(cfg?.regime);

/** Endereço do serviço (com SEFAZ_URL_BASE, os testes apontam para a SEFAZ falsa). */
export function urlDoServico(uf, ambiente, servico) {
  const u = UFS[String(uf).toUpperCase()];
  if (!u) throw new Error(`UF ${uf} sem NFC-e direta`);
  // testes: a SEFAZ falsa responde em <base>/<UF>/<serviço do WSDL>
  if (process.env.SEFAZ_URL_BASE) return `${process.env.SEFAZ_URL_BASE.replace(/\/$/, '')}/${uf}/${WSDL[servico]}`;
  return u.ws[ambiente][servico];
}

// ------------------------------------------------------------- chave e números

/** Dígito verificador da chave (módulo 11, pesos 2 a 9 da direita para a esquerda). Pura. */
export function dvDaChave(chave43) {
  let soma = 0, peso = 2;
  for (let i = chave43.length - 1; i >= 0; i--) {
    soma += Number(chave43[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  const resto = soma % 11;
  return resto < 2 ? 0 : 11 - resto;
}

/** cNF: 8 dígitos, diferente do número da nota (regra da SEFAZ). Determinístico a partir do id da nota. */
export function codigoNumerico(idNota, numero) {
  let n = Number.parseInt(createHash('sha256').update(String(idNota)).digest('hex').slice(0, 8), 16) % 100000000;
  if (n === Number(numero) % 100000000) n = (n + 1) % 100000000;
  return String(n).padStart(8, '0');
}

/** A chave de acesso. Pura. */
export function chaveDeAcesso({ uf, emissao, cnpj, modelo = 65, serie, numero, tpEmis = 1, cNF }) {
  const aamm = `${emissao.slice(2, 4)}${emissao.slice(5, 7)}`;
  const base = `${CODIGO_UF[uf]}${aamm}${digitos(cnpj).padStart(14, '0')}${String(modelo).padStart(2, '0')}${String(serie).padStart(3, '0')}`
    + `${String(numero).padStart(9, '0')}${tpEmis}${cNF}`;
  if (base.length !== 43) throw new Error('chave com tamanho errado');
  return base + dvDaChave(base);
}

const d2 = (v) => cent(v).toFixed(2);
const d4 = (v) => (Math.round(Number(v) * 10000) / 10000).toFixed(4);
const dUn = (v) => { const s = String(Number(v)); const dec = s.split('.')[1]?.length ?? 0; return Number(v).toFixed(Math.min(10, Math.max(2, dec))); };

// ------------------------------------------------------------- impostos do item

/** ICMS do Simples (CSOSN). NFC-e do varejo: 102/103/300/400 (sem crédito) e 500 (ST já recolhida). */
function icmsSimples(it) {
  const orig = String(it.icms_origem ?? 0);
  const csosn = String(it.icms_situacao_tributaria ?? '102');
  if (['102', '103', '300', '400'].includes(csosn)) return el('ICMSSN102', [el('orig', orig), el('CSOSN', csosn)]);
  if (csosn === '500') return el('ICMSSN500', [el('orig', orig), el('CSOSN', '500')]);
  if (csosn === '900') return el('ICMSSN900', [el('orig', orig), el('CSOSN', '900')]);
  throw new Error(`CSOSN ${csosn} ainda não é emitido direto (use a Focus)`);
}

/** PIS/COFINS: opcionais na NFC-e. Só saem quando há valor (CST 01/02); o Simples recolhe no DAS. */
function pisCofins(it) {
  const cst = String(it.pis_situacao_tributaria ?? '');
  if (!['01', '02'].includes(cst)) return '';
  return el('PIS', [el('PISAliq', [el('CST', cst), el('vBC', d2(it.pis_base_calculo)), el('pPIS', d4(it.pis_aliquota_porcentual)), el('vPIS', d2(it.pis_valor))])])
    + el('COFINS', [el('COFINSAliq', [el('CST', cst), el('vBC', d2(it.cofins_base_calculo)), el('pCOFINS', d4(it.cofins_aliquota_porcentual)), el('vCOFINS', d2(it.cofins_valor))])]);
}

function det(it) {
  const prod = el('prod', [
    el('cProd', String(it.codigo_produto).slice(0, 60)),
    el('cEAN', it.codigo_barras_comercial || 'SEM GTIN'),
    el('xProd', String(it.descricao).slice(0, 120)),
    el('NCM', it.codigo_ncm || '00000000'),
    it.cest ? el('CEST', it.cest) : '',
    el('CFOP', String(it.cfop)),
    el('uCom', String(it.unidade_comercial).slice(0, 6)),
    el('qCom', d4(it.quantidade_comercial)),
    el('vUnCom', dUn(it.valor_unitario_comercial)),
    el('vProd', d2(it.valor_bruto)),
    el('cEANTrib', it.codigo_barras_tributavel || 'SEM GTIN'),
    el('uTrib', String(it.unidade_tributavel).slice(0, 6)),
    el('qTrib', d4(it.quantidade_tributavel)),
    el('vUnTrib', dUn(it.valor_unitario_tributavel)),
    it.valor_desconto ? el('vDesc', d2(it.valor_desconto)) : '',
    el('indTot', '1'),
  ]);
  const imposto = el('imposto', [el('ICMS', [icmsSimples(it)]), pisCofins(it)]);
  return el('det', [prod, imposto], { nItem: String(it.numero_item) });
}

function pag(formas, total) {
  const detPag = formas.map((f) => {
    const cartao = ['03', '04'].includes(f.forma_pagamento);
    return el('detPag', [
      el('indPag', String(f.indicador_pagamento ?? 0)),
      el('tPag', f.forma_pagamento),
      f.forma_pagamento === '99' ? el('xPag', f.descricao_pagamento || 'Outros') : '',
      el('vPag', d2(f.valor_pagamento)),
      cartao ? el('card', [el('tpIntegra', String(f.tipo_integracao ?? 2)), el('tBand', f.bandeira_operadora ?? '99'), f.numero_autorizacao ? el('cAut', f.numero_autorizacao) : '']) : '',
    ]);
  });
  const pago = cent(formas.reduce((s, f) => s + Number(f.valor_pagamento), 0));
  return el('pag', [...detPag, pago > total ? el('vTroco', d2(pago - total)) : '']);
}

/**
 * O XML (sem assinatura) da NFC-e. `doc`: o que montaNFCe devolve. `emit`: a
 * fiscal_config da empresa (+ documento). Devolve { chave, xml }.
 */
export function nfceXml(doc, emit, { ambiente, serie, numero, idNota, tpEmis = 1, contingencia = null, respTec = null }) {
  const uf = String(emit.uf).toUpperCase();
  const emissao = doc.data_emissao;
  const cNF = codigoNumerico(idNota, numero);
  const chave = chaveDeAcesso({ uf, emissao, cnpj: emit.documento, serie, numero, tpEmis, cNF });
  const tpAmb = ambiente === 'producao' ? '1' : '2';
  const ide = el('ide', [
    el('cUF', String(CODIGO_UF[uf])), el('cNF', cNF), el('natOp', String(doc.natureza_operacao).slice(0, 60)), el('mod', '65'),
    el('serie', String(Number(serie))), el('nNF', String(Number(numero))), el('dhEmi', emissao), el('tpNF', '1'), el('idDest', '1'),
    el('cMunFG', String(emit.codigo_municipio)), el('tpImp', '4'), el('tpEmis', String(tpEmis)), el('cDV', chave.slice(-1)), el('tpAmb', tpAmb),
    el('finNFe', '1'), el('indFinal', '1'), el('indPres', '1'), el('indIntermed', '0'), el('procEmi', '0'), el('verProc', VER_PROC),
    contingencia ? el('dhCont', contingencia.quando) : '', contingencia ? el('xJust', String(contingencia.motivo).slice(0, 256)) : '',
  ]);
  const enderEmit = el('enderEmit', [
    el('xLgr', String(emit.logradouro).slice(0, 60)), el('nro', String(emit.numero || 'S/N').slice(0, 60)), emit.complemento ? el('xCpl', String(emit.complemento).slice(0, 60)) : '',
    el('xBairro', String(emit.bairro).slice(0, 60)), el('cMun', String(emit.codigo_municipio)), el('xMun', String(emit.municipio).slice(0, 60)), el('UF', uf),
    el('CEP', digitos(emit.cep)), el('cPais', '1058'), el('xPais', 'Brasil'), emit.telefone ? el('fone', digitos(emit.telefone).replace(/^55(?=\d{10,11}$)/, '').slice(0, 14)) : '',
  ]);
  const crt = Number(emit.regime) === 4 ? '4' : Number(emit.regime) === 2 ? '2' : '1';
  const emitXml = el('emit', [
    el('CNPJ', digitos(emit.documento)), el('xNome', String(emit.razao_social || emit.negocio).slice(0, 60)),
    emit.negocio && emit.negocio !== emit.razao_social ? el('xFant', String(emit.negocio).slice(0, 60)) : '',
    enderEmit, el('IE', digitos(emit.inscricao_estadual)), el('CRT', crt),
  ]);
  const doc11 = doc.cpf_destinatario, doc14 = doc.cnpj_destinatario;
  const dest = doc11 || doc14 ? el('dest', [doc14 ? el('CNPJ', doc14) : el('CPF', doc11), doc.nome_destinatario ? el('xNome', String(doc.nome_destinatario).slice(0, 60)) : '', el('indIEDest', '9')]) : '';
  const total = cent(doc.valor_total);
  const pis = cent(doc.items.reduce((s, it) => s + Number(it.pis_valor ?? 0), 0));
  const cofins = cent(doc.items.reduce((s, it) => s + Number(it.cofins_valor ?? 0), 0));
  const icmsTot = el('ICMSTot', [
    el('vBC', '0.00'), el('vICMS', '0.00'), el('vICMSDeson', '0.00'), el('vFCP', '0.00'), el('vBCST', '0.00'), el('vST', '0.00'), el('vFCPST', '0.00'), el('vFCPSTRet', '0.00'),
    el('vProd', d2(doc.valor_produtos)), el('vFrete', '0.00'), el('vSeg', '0.00'), el('vDesc', d2(doc.valor_desconto ?? 0)), el('vII', '0.00'), el('vIPI', '0.00'),
    el('vIPIDevol', '0.00'), el('vPIS', d2(pis)), el('vCOFINS', d2(cofins)), el('vOutro', '0.00'), el('vNF', d2(total)),
  ]);
  const infAdic = doc.informacoes_adicionais_contribuinte ? el('infAdic', [el('infCpl', String(doc.informacoes_adicionais_contribuinte).slice(0, 5000))]) : '';
  const tec = respTec?.cnpj ? el('infRespTec', [el('CNPJ', digitos(respTec.cnpj)), el('xContato', respTec.contato), el('email', respTec.email), el('fone', digitos(respTec.fone))]) : '';
  const inf = el('infNFe', [ide, emitXml, dest, ...doc.items.map(det), el('total', [icmsTot]), el('transp', [el('modFrete', '9')]),
    pag(doc.formas_pagamento ?? [{ forma_pagamento: '01', valor_pagamento: total }], total), infAdic, tec], { Id: `NFe${chave}`, versao: VERSAO });
  return { chave, cNF, xml: el('NFe', [inf], { xmlns: NS }) };
}

// ------------------------------------------------------------- QR Code (versão 2)

const sha1 = (s) => createHash('sha1').update(s, 'utf8').digest('hex').toUpperCase();

/**
 * O parâmetro "p" do QR Code v2. Online: chave|2|tpAmb|idCSC|hash. Offline
 * (tpEmis 9): chave|2|tpAmb|dia|vNF|digVal|idCSC|hash, com digVal = o
 * DigestValue da assinatura em hexadecimal. hash = SHA-1(parâmetros + CSC). Pura.
 */
export function parametroQr({ chave, ambiente, cscId, csc, offline = null }) {
  const tpAmb = ambiente === 'producao' ? '1' : '2';
  const id = String(Number(cscId));
  const base = offline
    ? `${chave}|2|${tpAmb}|${offline.dia}|${offline.vNF}|${Buffer.from(offline.digestValue, 'base64').toString('hex')}|${id}`
    : `${chave}|2|${tpAmb}|${id}`;
  return `${base}|${sha1(base + csc)}`;
}

/** Assina e põe o infNFeSupl (QR Code + consulta pela chave). Devolve o XML final da NFe. */
export function assinaComQr(xml, { chave, uf, ambiente, certificado, cscId, csc, tpEmis = 1, emissao, vNF }) {
  const assinado = assinaXml(xml, { tag: 'infNFe', ns: NS, certificado, algoritmo: 'sha1' });
  const end = UFS[uf][ambiente]; // qr e chave da UF (mesmo quando autoriza na SVRS)
  const digest = assinado.match(/<DigestValue>([^<]+)<\/DigestValue>/)[1];
  const p = parametroQr({ chave, ambiente, cscId, csc, offline: tpEmis === 9 ? { dia: emissao.slice(8, 10), vNF: d2(vNF), digestValue: digest } : null });
  const qrUrl = `${end.qr}?p=${p}`;
  const supl = el('infNFeSupl', [el('qrCode', qrUrl), el('urlChave', end.chave)]);
  const i = assinado.indexOf('<Signature');
  return { xml: assinado.slice(0, i) + supl + assinado.slice(i), qrUrl, urlChave: end.chave };
}

// ------------------------------------------------------------- SOAP

export function envelope(servico, corpo) {
  return '<?xml version="1.0" encoding="utf-8"?><soap12:Envelope xmlns:soap12="http://www.w3.org/2003/05/soap-envelope"><soap12:Body>'
    + `<nfeDadosMsg xmlns="http://www.portalfiscal.inf.br/nfe/wsdl/${WSDL[servico]}">${corpo}</nfeDadosMsg></soap12:Body></soap12:Envelope>`;
}

export const loteDe = (xmlNFe, idLote) => `<enviNFe xmlns="${NS}" versao="${VERSAO}"><idLote>${String(idLote).slice(-15)}</idLote><indSinc>1</indSinc>${xmlNFe.replace('<?xml version="1.0" encoding="UTF-8"?>', '')}</enviNFe>`;

const tag = (xml, t) => xml?.match(new RegExp(`<(?:\\w+:)?${t}(?:\\s[^>]*)?>([^<]*)</(?:\\w+:)?${t}>`))?.[1] ?? null;
const bloco = (xml, t) => xml?.match(new RegExp(`<(?:\\w+:)?${t}[\\s>][\\s\\S]*?</(?:\\w+:)?${t}>`))?.[0] ?? null;

/** A resposta da autorização síncrona: { cStat, xMotivo, prot } — prot = o protNFe (cStat 100/150 = autorizada). */
export function leAutorizacao(resposta) {
  const prot = bloco(resposta, 'protNFe');
  const infProt = bloco(prot, 'infProt');
  return {
    lote: { cStat: tag(resposta, 'cStat'), xMotivo: tag(resposta, 'xMotivo') },
    cStat: tag(infProt, 'cStat') ?? tag(resposta, 'cStat'),
    xMotivo: tag(infProt, 'xMotivo') ?? tag(resposta, 'xMotivo'),
    nProt: tag(infProt, 'nProt'),
    dhRecbto: tag(infProt, 'dhRecbto'),
    prot: prot?.replace(/<(\/?)\w+:/g, '<$1'),
  };
}

/** O nfeProc (NFe + protocolo): o XML que se guarda e se manda ao contador. */
export const nfeProc = (xmlNFe, prot) => `<?xml version="1.0" encoding="UTF-8"?><nfeProc xmlns="${NS}" versao="${VERSAO}">${xmlNFe}${prot.replace(/ xmlns="[^"]*"/, '')}</nfeProc>`;

/** Autorizada (100), autorizada fora do prazo (150), denegada (110, 301, 302…)? */
export const AUTORIZADA = new Set(['100', '150']);
export const DENEGADA = new Set(['110', '205', '301', '302', '303']);
/** Duplicidade (204/539): a nota já está lá — consultar pela chave em vez de reenviar. */
export const DUPLICIDADE = new Set(['204', '539']);

const dataHora = (agora) => `${new Date(agora.getTime() - 3 * 3600000).toISOString().slice(0, 19)}-03:00`;

/** O evento de cancelamento (110111), sem assinatura. Pura. */
export function cancelamentoXml({ chave, ambiente, cnpj, protocolo, justificativa, agora = new Date() }) {
  const id = `ID110111${chave}01`;
  const inf = el('infEvento', [
    el('cOrgao', chave.slice(0, 2)), el('tpAmb', ambiente === 'producao' ? '1' : '2'), el('CNPJ', digitos(cnpj)), el('chNFe', chave),
    el('dhEvento', dataHora(agora)), el('tpEvento', '110111'), el('nSeqEvento', '1'), el('verEvento', '1.00'),
    el('detEvento', [el('descEvento', 'Cancelamento'), el('nProt', protocolo), el('xJust', String(justificativa).slice(0, 255))], { versao: '1.00' }),
  ], { Id: id });
  return el('evento', [inf], { xmlns: NS, versao: '1.00' });
}
export const loteEvento = (eventoAssinado, idLote) => `<envEvento xmlns="${NS}" versao="1.00"><idLote>${String(idLote).slice(-15)}</idLote>${eventoAssinado}</envEvento>`;

/** Inutilização de uma faixa de números (sem assinatura). Pura. */
export function inutilizacaoXml({ uf, ambiente, cnpj, serie, de, ate, justificativa, ano }) {
  const aa = String(ano).slice(-2);
  const id = `ID${CODIGO_UF[uf]}${aa}${digitos(cnpj)}65${String(serie).padStart(3, '0')}${String(de).padStart(9, '0')}${String(ate).padStart(9, '0')}`;
  const inf = el('infInut', [el('tpAmb', ambiente === 'producao' ? '1' : '2'), el('xServ', 'INUTILIZAR'), el('cUF', String(CODIGO_UF[uf])), el('ano', aa),
    el('CNPJ', digitos(cnpj)), el('mod', '65'), el('serie', String(Number(serie))), el('nNFIni', String(de)), el('nNFFin', String(ate)), el('xJust', String(justificativa).slice(0, 255))], { Id: id });
  return el('inutNFe', [inf], { xmlns: NS, versao: VERSAO });
}

export const consultaXml = ({ chave, ambiente }) => el('consSitNFe', [el('tpAmb', ambiente === 'producao' ? '1' : '2'), el('xServ', 'CONSULTAR'), el('chNFe', chave)], { xmlns: NS, versao: VERSAO });
export const statusXml = ({ uf, ambiente }) => el('consStatServ', [el('tpAmb', ambiente === 'producao' ? '1' : '2'), el('cUF', String(CODIGO_UF[uf])), el('xServ', 'STATUS')], { xmlns: NS, versao: VERSAO });

// ------------------------------------------------------------- transporte

/** POST SOAP com o certificado da empresa (TLS mútuo). URL http:// = a SEFAZ falsa dos testes. */
function transporte({ pfx, senha }) {
  return (url, corpo) => new Promise((ok, falha) => {
    const u = new URL(url);
    const dados = Buffer.from(corpo, 'utf8');
    const opcoes = { method: 'POST', timeout: TEMPO, headers: { 'content-type': 'application/soap+xml; charset=utf-8', 'content-length': dados.length } };
    const pedir = u.protocol === 'http:' ? import('node:http').then((m) => m.request) : Promise.resolve(request);
    pedir.then((req) => {
      const r = req(u, u.protocol === 'http:' ? opcoes : { ...opcoes, pfx, passphrase: senha }, (res) => {
        const partes = [];
        res.on('data', (c) => partes.push(c));
        res.on('end', () => ok({ status: res.statusCode, corpo: Buffer.concat(partes).toString('utf8') }));
      });
      r.on('timeout', () => r.destroy(new Error('tempo esgotado')));
      r.on('error', falha);
      r.write(dados);
      r.end();
    }, falha);
  });
}

// ------------------------------------------------------------- o emissor

/**
 * O emissor de NFC-e direto de UMA empresa num ambiente — o mesmo contrato do
 * provedor (notas.js). `emit`: a fiscal_config + documento. `cscId`/`csc`: o
 * código do QR Code (decifrado em memória). `numero`: reservado por quem chama
 * ANTES do envio. Sem resposta da SEFAZ (rede): devolve a nota em CONTINGÊNCIA
 * offline (tpEmis 9), já assinada, para imprimir e transmitir depois.
 */
export function emissorSefaz({ ambiente, emit, certificado, pfx, senha, cscId, csc, serie, Falha = Error, chama = null, respTec = null, agora = () => new Date() }) {
  const http = chama ?? transporte({ pfx, senha });
  const uf = String(emit.uf).toUpperCase();
  const soap = async (servico, corpo) => {
    let r;
    try { r = await http(urlDoServico(uf, ambiente, servico), envelope(servico, corpo)); } catch (e) {
      throw Object.assign(new Falha(`SEFAZ fora do ar ou lenta (${e.message})`), { rede: true });
    }
    if (r.status >= 500 && !/cStat/.test(r.corpo)) throw Object.assign(new Falha(`a SEFAZ respondeu ${r.status}`), { rede: true, status: r.status });
    if (r.status === 403) throw Object.assign(new Falha('a SEFAZ recusou o certificado (acesso negado)'), { status: 403 });
    return r.corpo;
  };
  const autorizada = (chave, xmlFinal, a, qrUrl) => ({
    status: 'autorizado', status_sefaz: a.cStat, mensagem_sefaz: a.xMotivo, numero: String(Number(chave.slice(25, 34))), serie: String(Number(chave.slice(22, 25))),
    chave_nfe: chave, protocolo: a.nProt, caminho_xml_nota_fiscal: `sefaz:xml:${chave}`, caminho_danfe: `sefaz:danfce:${chave}`, url: qrUrl,
    xml: nfeProc(xmlFinal, a.prot),
  });
  const rejeitada = (a) => ({ status: DENEGADA.has(a.cStat) ? 'denegado' : 'erro_autorizacao', status_sefaz: a.cStat, mensagem_sefaz: a.xMotivo,
    codigo: a.cStat, erros: [{ codigo: a.cStat, mensagem: a.xMotivo }], mensagem: `${a.cStat} — ${a.xMotivo}` });

  /** Transmite um XML já assinado (o normal, ou o da contingência). */
  async function transmite(xmlFinal, chave, qrUrl) {
    const resp = await soap('autorizacao', loteDe(xmlFinal, Date.now()));
    const a = leAutorizacao(resp);
    if (AUTORIZADA.has(a.cStat) && a.prot) return { status: 201, json: autorizada(chave, xmlFinal, a, qrUrl) };
    if (DUPLICIDADE.has(a.cStat)) return { status: 409, json: { status: 'processando_autorizacao', codigo: 'already_processed', chave_nfe: chave, mensagem_sefaz: a.xMotivo } };
    return { status: 422, json: rejeitada(a) };
  }

  return {
    ambiente,
    direto: true,
    sefaz: true,
    async emite(modelo, ref, doc, { numero, idNota } = {}) {
      if (modelo !== 'nfce') throw new Falha('o emissor direto da SEFAZ emite só NFC-e por enquanto');
      if (!numero) throw new Falha('sem o número da NFC-e');
      if (!csc || !cscId) throw new Falha('falta o CSC (código do QR Code) da empresa');
      const montar = (tpEmis, contingencia) => {
        const { chave, xml } = nfceXml(doc, emit, { ambiente, serie, numero, idNota: idNota ?? ref, tpEmis, contingencia, respTec });
        return { chave, ...assinaComQr(xml, { chave, uf, ambiente, certificado, cscId, csc, tpEmis, emissao: doc.data_emissao, vNF: doc.valor_total }) };
      };
      const normal = montar(1, null);
      try {
        return await transmite(normal.xml, normal.chave, normal.qrUrl);
      } catch (e) {
        if (!e.rede) throw e;
        // sem SEFAZ: contingência offline — a venda não para; transmite em até 24 h
        const off = montar(9, { quando: dataHora(agora()), motivo: 'SEFAZ indisponivel no momento da venda (falha de comunicacao)' });
        return { status: 202, json: { status: 'contingencia', chave_nfe: off.chave, numero: String(numero), serie: String(serie), url: off.qrUrl,
          caminho_danfe: `sefaz:danfce:${off.chave}`, xml_contingencia: off.xml, xml_normal: normal.xml, mensagem_sefaz: 'Emitida em contingência (sem internet com a SEFAZ). Será transmitida sozinha.' } };
      }
    },
    /** Transmite a nota que saiu em contingência (job / "atualizar"). */
    async transmiteContingencia(xmlFinal) {
      const chave = xmlFinal.match(/Id="NFe(\d{44})"/)[1];
      const qr = xmlFinal.match(/<qrCode>([^<]+)<\/qrCode>/)?.[1] ?? null;
      return transmite(xmlFinal, chave, qr);
    },
    async consulta(modelo, chave) {
      if (!/^\d{44}$/.test(String(chave ?? ''))) return { status: 404, json: { status: 'nao_encontrado' } };
      const resp = await soap('consulta', consultaXml({ chave, ambiente }));
      const a = leAutorizacao(resp);
      if (a.cStat === '217') return { status: 404, json: { status: 'nao_encontrado' } };
      if (['101', '135', '151', '155'].includes(tag(resp, 'cStat')) || /<tpEvento>110111</.test(resp)) return { status: 200, json: { status: 'cancelado', chave_nfe: chave } };
      if (AUTORIZADA.has(a.cStat)) return { status: 200, json: { status: 'autorizado', chave_nfe: chave, protocolo: a.nProt, prot: a.prot, numero: String(Number(chave.slice(25, 34))), serie: String(Number(chave.slice(22, 25))), status_sefaz: a.cStat } };
      return { status: 200, json: { status: 'processando_autorizacao', status_sefaz: a.cStat, mensagem_sefaz: a.xMotivo } };
    },
    async cancela(modelo, chave, justificativa, { protocolo } = {}) {
      if (!protocolo) return { status: 422, json: { status: 'erro_cancelamento', mensagem: 'nota sem protocolo de autorização' } };
      const ev = assinaXml(cancelamentoXml({ chave, ambiente, cnpj: emit.documento, protocolo, justificativa, agora: agora() }), { tag: 'infEvento', ns: NS, certificado, algoritmo: 'sha1' });
      const resp = await soap('evento', loteEvento(ev, Date.now()));
      const ret = bloco(resp, 'retEvento');
      const cStat = tag(ret, 'cStat') ?? tag(resp, 'cStat');
      if (['135', '155'].includes(cStat)) {
        return { status: 200, json: { status: 'cancelado', xml_cancelamento: `<?xml version="1.0" encoding="UTF-8"?><procEventoNFe xmlns="${NS}" versao="1.00">${ev}${ret.replace(/<(\/?)\w+:/g, '<$1')}</procEventoNFe>` } };
      }
      return { status: 422, json: { status: 'erro_cancelamento', codigo: cStat, erros: [{ codigo: cStat, mensagem: tag(ret, 'xMotivo') ?? tag(resp, 'xMotivo') }], mensagem: `${cStat} — ${tag(ret, 'xMotivo') ?? tag(resp, 'xMotivo')}` } };
    },
    async inutiliza({ de, ate, justificativa, ano }) {
      const x = assinaXml(inutilizacaoXml({ uf, ambiente, cnpj: emit.documento, serie, de, ate, justificativa, ano }), { tag: 'infInut', ns: NS, certificado, algoritmo: 'sha1' });
      const resp = await soap('inutilizacao', x);
      const cStat = tag(resp, 'cStat');
      return { ok: cStat === '102', cStat, xMotivo: tag(resp, 'xMotivo'), protocolo: tag(resp, 'nProt') };
    },
    async status() {
      const resp = await soap('status', statusXml({ uf, ambiente }));
      return { cStat: tag(resp, 'cStat'), xMotivo: tag(resp, 'xMotivo') };
    },
    // XML e cupom saem do que está guardado na nota (notas.js), não da SEFAZ
    arquivo: async () => null,
    email: async () => ({ status: 422, json: { mensagem: 'Na NFC-e direta, mande o cupom pelo link da nota.' } }),
  };
}
