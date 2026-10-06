/**
 * NFS-e no padrão nacional, DIRETO na Sefin Nacional (sem a Focus no meio:
 * R$ 0,14 a menos por nota). A empresa assina a DPS com o próprio certificado
 * A1 e manda pela API do governo, com TLS mútuo (o mesmo certificado).
 *
 * Fala a MESMA língua do provedor (focus.js): emite/consulta/cancela/arquivo
 * devolvem { status, json } com o json no formato que notas.js já entende
 * (status 'autorizado', numero, chave_nfe, caminho_xml_nota_fiscal…). A troca
 * é por empresa (fiscal_config.emissor_nfse = 'nacional'), e só vale para o
 * modelo 'nfsen'.
 *
 * A Sefin responde na hora (síncrono): a DPS aceita volta como NFS-e
 * autorizada; a recusada volta com a lista de erros. Nada fica "processando",
 * salvo queda de rede — aí a consulta pela DPS (/dps/<id>) resolve.
 *
 * ⚠️ Leiaute DPS v1.00 (Sefin Nacional). Antes de ligar em produção para um
 * cliente: homologar na Produção Restrita com um certificado real, conferindo
 * contra o XSD da versão vigente (ver FISCAL-DIRETO.md).
 */
import { request } from 'node:https';
import { gzipSync, gunzipSync } from 'node:zlib';
import { el, assinaXml } from './assinatura.js';
import { digitos } from './regras.js';

export const NS = 'http://www.sped.fazenda.gov.br/nfse';
export const VERSAO = '1.00';
const BASE = {
  homologacao: () => process.env.NFSE_NACIONAL_URL_HOMOLOGACAO || 'https://sefin.producaorestrita.nfse.gov.br/SefinNacional',
  producao: () => process.env.NFSE_NACIONAL_URL_PRODUCAO || 'https://sefin.nfse.gov.br/SefinNacional',
};
const DANFSE = {
  homologacao: () => process.env.NFSE_DANFSE_URL_HOMOLOGACAO || 'https://adn.producaorestrita.nfse.gov.br/danfse',
  producao: () => process.env.NFSE_DANFSE_URL_PRODUCAO || 'https://adn.nfse.gov.br/danfse',
};
const TEMPO = Number(process.env.NFSE_NACIONAL_TEMPO_MS ?? 30000);
const APLICATIVO = 'ZappyCore-1';
/** A série das DPS que o Zappy Core emite direto (a da Focus é outra: os números não se cruzam). */
export const SERIE_DPS = '70000';

const dinheiro = (v) => (v === null || v === undefined ? null : Number(v).toFixed(2));
const pad = (v, n) => String(v).padStart(n, '0');

/** O Id da DPS: "DPS" + município (7) + tipo de inscrição (1 CPF, 2 CNPJ) + inscrição (14) + série (5) + número (15). */
export function idDaDps({ municipio, documento, serie, numero }) {
  const d = digitos(documento);
  return `DPS${pad(municipio, 7)}${d.length === 14 ? 2 : 1}${pad(d, 14)}${pad(serie, 5)}${pad(numero, 15)}`;
}

/**
 * A DPS em XML, a partir do documento que montaNFSeNacional já monta (o mesmo
 * que ia à Focus). Pura. `serie` e `numero` são da DPS (controle nosso).
 */
export function dpsXml(doc, { ambiente, serie, numero }) {
  const docPrest = doc.cnpj_prestador ?? doc.cpf_prestador;
  const id = idDaDps({ municipio: doc.codigo_municipio_emissora, documento: docPrest, serie, numero });
  const tomador = doc.cnpj_tomador || doc.cpf_tomador || doc.razao_social_tomador ? el('toma', [
    doc.cnpj_tomador ? el('CNPJ', doc.cnpj_tomador) : el('CPF', doc.cpf_tomador),
    el('xNome', doc.razao_social_tomador),
    doc.codigo_municipio_tomador && doc.cep_tomador && doc.logradouro_tomador ? el('end', [
      el('endNac', [el('cMun', String(doc.codigo_municipio_tomador)), el('CEP', doc.cep_tomador)]),
      el('xLgr', doc.logradouro_tomador), el('nro', doc.numero_tomador ?? 'S/N'), el('xCpl', doc.complemento_tomador), el('xBairro', doc.bairro_tomador ?? 'Centro'),
    ]) : '',
    el('email', doc.email_tomador),
  ]) : '';
  const inf = el('infDPS', [
    el('tpAmb', ambiente === 'producao' ? '1' : '2'),
    el('dhEmi', doc.data_emissao),
    el('verAplic', APLICATIVO),
    el('serie', String(serie)),
    el('nDPS', String(numero)),
    el('dCompet', String(doc.data_competencia).slice(0, 10)),
    el('tpEmit', String(doc.emitente_dps ?? 1)),
    el('cLocEmi', String(doc.codigo_municipio_emissora)),
    el('prest', [
      doc.cnpj_prestador ? el('CNPJ', doc.cnpj_prestador) : el('CPF', doc.cpf_prestador),
      el('IM', doc.inscricao_municipal_prestador),
      el('regTrib', [
        el('opSimpNac', String(doc.codigo_opcao_simples_nacional ?? 1)),
        doc.regime_tributario_simples_nacional ? el('regApTribSN', String(doc.regime_tributario_simples_nacional)) : '',
        el('regEspTrib', String(doc.regime_especial_tributacao ?? 0)),
      ]),
    ]),
    tomador,
    el('serv', [
      el('locPrest', [el('cLocPrestacao', String(doc.codigo_municipio_prestacao))]),
      el('cServ', [
        el('cTribNac', doc.codigo_tributacao_nacional_iss),
        el('cTribMun', doc.codigo_tributacao_municipal_iss),
        el('xDescServ', String(doc.descricao_servico ?? '').slice(0, 2000)),
        el('cNBS', doc.codigo_nbs),
      ]),
    ]),
    el('valores', [
      el('vServPrest', [el('vServ', dinheiro(doc.valor_servico))]),
      doc.desconto_incondicionado ? el('vDescCondIncond', [el('vDescIncond', dinheiro(doc.desconto_incondicionado))]) : '',
      el('trib', [
        el('tribMun', [
          el('tribISSQN', String(doc.tributacao_iss ?? 1)),
          el('tpRetISSQN', String(doc.tipo_retencao_iss ?? 1)),
          doc.percentual_aliquota_relativa_municipio !== undefined && doc.percentual_aliquota_relativa_municipio !== null
            ? el('pAliq', Number(doc.percentual_aliquota_relativa_municipio).toFixed(2)) : '',
        ]),
        el('totTrib', [el('indTotTrib', String(doc.indicador_total_tributacao ?? 0))]),
      ]),
    ]),
  ], { Id: id });
  return { id, xml: `<?xml version="1.0" encoding="UTF-8"?>${el('DPS', [inf], { xmlns: NS, versao: VERSAO })}` };
}

/** O pedido de cancelamento (evento 101101), para assinar. cMotivo: 1 erro na emissão, 2 serviço não prestado, 9 outros. */
export function pedidoCancelamentoXml({ chave, ambiente, documento, motivo, codigo = 1, agora = new Date() }) {
  const d = digitos(documento);
  const id = `PRE${chave}101101`;
  const inf = el('infPedReg', [
    el('tpAmb', ambiente === 'producao' ? '1' : '2'),
    el('verAplic', APLICATIVO),
    el('dhEvento', dataHora(agora)),
    d.length === 14 ? el('CNPJAutor', d) : el('CPFAutor', d),
    el('chNFSe', chave),
    el('nPedRegEvento', '1'),
    el('e101101', [el('xDesc', 'Cancelamento de NFS-e'), el('cMotivo', String(codigo)), el('xMotivo', String(motivo).slice(0, 255))]),
  ], { Id: id });
  return `<?xml version="1.0" encoding="UTF-8"?>${el('pedRegEvento', [inf], { xmlns: NS, versao: VERSAO })}`;
}

function dataHora(agora) {
  const sp = new Date(agora.getTime() - 3 * 3600000);
  return `${sp.toISOString().slice(0, 19)}-03:00`;
}

const comprime = (xml) => gzipSync(Buffer.from(xml, 'utf8')).toString('base64');
const descomprime = (b64) => gunzipSync(Buffer.from(b64, 'base64')).toString('utf8');
const tag = (xml, t) => xml.match(new RegExp(`<${t}>([^<]*)</${t}>`))?.[1] ?? null;

/**
 * Uma chamada HTTPS com o certificado da empresa (TLS mútuo). Em teste
 * (URL http://), vai sem TLS — é o falso local.
 */
function transporte({ pfx, senha }) {
  return (metodo, url, corpo) => new Promise((ok, falha) => {
    const u = new URL(url);
    const dados = corpo === undefined ? null : Buffer.from(JSON.stringify(corpo));
    const opcoes = { method: metodo, headers: { accept: 'application/json', ...(dados ? { 'content-type': 'application/json', 'content-length': dados.length } : {}) }, timeout: TEMPO };
    const pedir = u.protocol === 'http:' ? import('node:http').then((m) => m.request) : Promise.resolve(request);
    pedir.then((req) => {
      const r = req(u, u.protocol === 'http:' ? opcoes : { ...opcoes, pfx, passphrase: senha }, (res) => {
        const partes = [];
        res.on('data', (c) => partes.push(c));
        res.on('end', () => ok({ status: res.statusCode, corpo: Buffer.concat(partes), tipo: res.headers['content-type'] ?? '' }));
      });
      r.on('timeout', () => r.destroy(new Error('tempo esgotado')));
      r.on('error', falha);
      if (dados) r.write(dados);
      r.end();
    }, falha);
  });
}

/** Os erros da Sefin no formato que textoDoErro (notas.js) entende. */
const errosDe = (j) => (j?.erros ?? j?.Erros ?? []).map((e) => ({ codigo: e.codigo ?? e.Codigo, mensagem: [e.descricao ?? e.Descricao, e.complemento ?? e.Complemento].filter(Boolean).join(' — ') }));

/**
 * O emissor de UMA empresa num ambiente. `certificado`: o que abreCertificado
 * devolve; `pfx`/`senha`: o arquivo original (para o TLS). O número da DPS
 * é reservado e gravado por quem chama ANTES do envio (notas.js), para dar para
 * conferir pela DPS se a rede cair no meio. `Falha`: a FalhaDoProvedor de quem chama.
 */
export function emissorNacional({ ambiente, certificado, pfx, senha, documento, serie = SERIE_DPS, Falha = Error, chama = null }) {
  const http = chama ?? transporte({ pfx, senha });
  const base = BASE[ambiente]();
  const pede = async (metodo, caminho, corpo) => {
    let r;
    try { r = await http(metodo, `${base}${caminho}`, corpo); } catch (e) {
      throw Object.assign(new Falha(`emissor nacional fora do ar ou lento (${e.message})`), { rede: true });
    }
    let json = null;
    try { json = JSON.parse(r.corpo.toString('utf8') || '{}'); } catch { /* não é JSON */ }
    if (r.status === 401 || r.status === 403) throw Object.assign(new Falha('o emissor nacional recusou o certificado (acesso negado)'), { status: r.status });
    if (r.status >= 500 || json === null) throw Object.assign(new Falha(`o emissor nacional respondeu ${r.status}`), { status: r.status });
    return { status: r.status, json };
  };
  /** A NFS-e autorizada (XML) no formato do provedor. */
  const autorizada = (chave, xmlNfse) => ({
    status: 'autorizado',
    numero: tag(xmlNfse, 'nNFSe'),
    chave_nfe: chave,
    codigo_verificacao: chave?.slice(-9) ?? null,
    caminho_xml_nota_fiscal: `nacional:xml:${chave}`,
    url_danfse: `nacional:pdf:${chave}`,
    url: `https://www.nfse.gov.br/ConsultaPublica/?tpc=1&chave=${chave}`,
    xml: xmlNfse,
  });
  return {
    ambiente,
    direto: true,
    async emite(modelo, ref, doc, { numero } = {}) {
      if (modelo !== 'nfsen') throw new Falha('o emissor nacional só emite NFS-e (padrão nacional)');
      if (!numero) throw new Falha('sem o número da DPS');
      const { id, xml } = dpsXml(doc, { ambiente, serie, numero });
      const assinado = assinaXml(xml, { tag: 'infDPS', ns: NS, certificado, algoritmo: 'sha256' });
      const r = await pede('POST', '/nfse', { dpsXmlGZipB64: comprime(assinado) });
      if (r.status === 201 || r.status === 200) {
        const xmlNfse = r.json.nfseXmlGZipB64 ? descomprime(r.json.nfseXmlGZipB64) : '';
        return { status: 201, json: { ...autorizada(r.json.chaveAcesso, xmlNfse), id_dps: id } };
      }
      return { status: r.status, json: { status: 'erro_autorizacao', codigo: errosDe(r.json)[0]?.codigo, erros: errosDe(r.json), mensagem: errosDe(r.json).map((e) => e.mensagem).join('; '), id_dps: id } };
    },
    /** Pela chave de acesso (autorizada) ou pelo Id da DPS (enviada sem resposta). */
    async consulta(modelo, ref) {
      let chave = ref;
      if (/^DPS\d{42}$/.test(String(ref ?? ''))) {
        const d = await pede('GET', `/dps/${ref}`);
        chave = d.status === 200 ? d.json.chaveAcesso : null;
      }
      if (!chave || !/^\d{50}$/.test(chave)) return { status: 404, json: { status: 'nao_encontrado' } };
      const r = await pede('GET', `/nfse/${chave}`);
      if (r.status !== 200) return { status: r.status, json: { status: 'nao_encontrado' } };
      const xmlNfse = descomprime(r.json.nfseXmlGZipB64);
      return { status: 200, json: /<cStat>(?:102|103)</.test(xmlNfse) || /cancelad/i.test(r.json.situacao ?? '') ? { status: 'cancelado', chave_nfe: chave } : autorizada(chave, xmlNfse) };
    },
    async cancela(modelo, chave, justificativa) {
      const xml = pedidoCancelamentoXml({ chave, ambiente, documento, motivo: justificativa });
      const assinado = assinaXml(xml, { tag: 'infPedReg', ns: NS, certificado, algoritmo: 'sha256' });
      const r = await pede('POST', `/nfse/${chave}/eventos`, { pedidoRegistroEventoXmlGZipB64: comprime(assinado) });
      if (r.status === 201 || r.status === 200) {
        return { status: 200, json: { status: 'cancelado', xml_cancelamento: r.json.eventoXmlGZipB64 ? descomprime(r.json.eventoXmlGZipB64) : null } };
      }
      return { status: r.status, json: { status: 'erro_cancelamento', erros: errosDe(r.json), mensagem: errosDe(r.json).map((e) => e.mensagem).join('; ') } };
    },
    /** XML e PDF (DANFSe) da nota: "nacional:xml:<chave>" / "nacional:pdf:<chave>". */
    async arquivo(caminho) {
      const [, tipo, chave] = String(caminho ?? '').split(':');
      if (!chave) return null;
      if (tipo === 'xml') {
        const r = await pede('GET', `/nfse/${chave}`);
        if (r.status !== 200) throw new Falha(`arquivo indisponível (${r.status})`);
        return { bytes: Buffer.from(descomprime(r.json.nfseXmlGZipB64), 'utf8'), tipo: 'application/xml' };
      }
      if (tipo === 'pdf') {
        let r;
        try { r = await http('GET', `${DANFSE[ambiente]()}/${chave}`); } catch { throw new Falha('não deu para baixar o DANFSe'); }
        if (r.status !== 200) throw new Falha(`DANFSe indisponível (${r.status})`);
        return { bytes: r.corpo, tipo: r.tipo || 'application/pdf' };
      }
      return null;
    },
    email: async () => ({ status: 422, json: { mensagem: 'No emissor nacional, mande o PDF pelo link da nota.' } }),
  };
}
