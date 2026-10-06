/**
 * Certificado A1 e assinatura XML (XMLDSig) — para emitir direto no governo,
 * sem provedor no meio (NFS-e Nacional hoje; NF-e/NFC-e na SEFAZ depois).
 *
 * O certificado: o .pfx (PKCS#12) é lido uma vez (node-forge, só para abrir o
 * arquivo — a assinatura é do crypto do Node) e vira chave + certificado em
 * PEM, que só existem em memória. No banco fica o .pfx CIFRADO (AES-256-GCM,
 * cifra.js) com a senha cifrada à parte; nunca em log, erro ou resposta.
 *
 * A assinatura: envelopada, C14N 1.0 sem comentários. Nós mesmos geramos o XML
 * (sem espaços, sem comentários, atributos na ordem), então a forma canônica do
 * elemento assinado é a própria serialização, mais a declaração de namespace
 * herdada do pai — é o que `canonico` faz. XML que veio de fora NÃO passa por
 * aqui (para isso seria preciso um canonicalizador completo).
 */
import { createHash, createSign, createVerify, X509Certificate } from 'node:crypto';
import forge from 'node-forge';

export class CertificadoInvalido extends Error {}

/** Abre o .pfx: { chave (PEM), certificado (PEM), base64 (o DER do certificado), cnpj, validade, nome }. */
export function abreCertificado(pfx, senha) {
  let p12;
  try {
    const der = forge.util.createBuffer(Buffer.isBuffer(pfx) ? pfx.toString('binary') : Buffer.from(String(pfx), 'base64').toString('binary'));
    p12 = forge.pkcs12.pkcs12FromAsn1(forge.asn1.fromDer(der), String(senha ?? ''));
  } catch {
    throw new CertificadoInvalido('Não deu para abrir o certificado: o arquivo não é um .pfx válido ou a senha está errada.');
  }
  const chaves = [...(p12.getBags({ bagType: forge.pki.oids.pkcs8ShroudedKeyBag })[forge.pki.oids.pkcs8ShroudedKeyBag] ?? []),
    ...(p12.getBags({ bagType: forge.pki.oids.keyBag })[forge.pki.oids.keyBag] ?? [])];
  const certs = p12.getBags({ bagType: forge.pki.oids.certBag })[forge.pki.oids.certBag] ?? [];
  if (!chaves[0]?.key || !certs.length) throw new CertificadoInvalido('O arquivo não traz a chave e o certificado (é um A1?).');
  const chave = forge.pki.privateKeyToPem(chaves[0].key);
  // o certificado da chave (não o da cadeia): o que tem o mesmo módulo
  const modulo = chaves[0].key.n.toString(16);
  const meu = certs.find((b) => b.cert?.publicKey?.n?.toString(16) === modulo)?.cert ?? certs[0].cert;
  const certificado = forge.pki.certificateToPem(meu);
  const x = new X509Certificate(certificado);
  // e-CNPJ: o CNPJ fica no nome ("EMPRESA LTDA:12345678000195") ou no OID 2.16.76.1.3.3
  const cnpj = (x.subject.match(/:(\d{14})\b/) ?? x.subjectAltName?.match(/(\d{14})/))?.[1] ?? null;
  return { chave, certificado, base64: certificado.replace(/-----[^-]+-----|\s/g, ''), cnpj, validade: new Date(x.validTo), nome: x.subject.split('\n').find((l) => l.startsWith('CN='))?.slice(3) ?? null };
}

// ------------------------------------------------------------- serialização

/** Escapa texto de elemento (C14N: &, <, > e \r). */
export const escTexto = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/\r/g, '&#xD;');
const escAttr = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;').replace(/\t/g, '&#x9;').replace(/\n/g, '&#xA;').replace(/\r/g, '&#xD;');

/**
 * Elemento: el('tag', filhos, atributos). Filhos: string (texto), array de
 * elementos, ou null/undefined/'' (o elemento inteiro some — o leiaute não
 * aceita tag vazia). Atributos saem em ordem alfabética (C14N), xmlns primeiro.
 */
export function el(nome, filhos, atributos = {}) {
  if (filhos === null || filhos === undefined || filhos === '' || (Array.isArray(filhos) && !filhos.some(Boolean))) return '';
  const at = Object.entries(atributos).filter(([, v]) => v !== null && v !== undefined)
    .sort(([a], [b]) => (a === 'xmlns' ? -1 : b === 'xmlns' ? 1 : a < b ? -1 : 1))
    .map(([k, v]) => ` ${k}="${escAttr(v)}"`).join('');
  const corpo = Array.isArray(filhos) ? filhos.filter(Boolean).join('') : escTexto(filhos);
  return `<${nome}${at}>${corpo}</${nome}>`;
}

/** A forma canônica do elemento `id` dentro de `xml`, com o namespace herdado. */
export function canonico(xml, tag, ns) {
  const ini = xml.indexOf(`<${tag} `);
  const fim = xml.indexOf(`</${tag}>`, ini);
  if (ini < 0 || fim < 0) throw new Error(`elemento ${tag} não encontrado`);
  const trecho = xml.slice(ini, fim + tag.length + 3);
  return /^<[^>]*\sxmlns="/.test(trecho) ? trecho : trecho.replace(`<${tag} `, `<${tag} xmlns="${ns}" `);
}

const DSIG = 'http://www.w3.org/2000/09/xmldsig#';
const ALG = {
  sha256: { digest: 'http://www.w3.org/2001/04/xmlenc#sha256', assinatura: 'http://www.w3.org/2001/04/xmldsig-more#rsa-sha256' },
  sha1: { digest: 'http://www.w3.org/2000/09/xmldsig#sha1', assinatura: 'http://www.w3.org/2000/09/xmldsig#rsa-sha1' },
};
const C14N = 'http://www.w3.org/TR/2001/REC-xml-c14n-20010315';

/**
 * Assina o elemento `tag` (que tem o atributo Id) e põe a <Signature> logo
 * depois dele, dentro do pai. `algoritmo`: 'sha256' (NFS-e Nacional) ou 'sha1'
 * (NF-e/NFC-e 4.00).
 */
export function assinaXml(xml, { tag, ns, certificado, algoritmo = 'sha256' }) {
  const alvo = canonico(xml, tag, ns);
  const id = alvo.match(/\sId="([^"]+)"/)?.[1];
  if (!id) throw new Error(`${tag} sem Id`);
  const a = ALG[algoritmo];
  const digest = createHash(algoritmo).update(alvo, 'utf8').digest('base64');
  const signedInfo = (comNs) => `<SignedInfo${comNs ? ` xmlns="${DSIG}"` : ''}><CanonicalizationMethod Algorithm="${C14N}"></CanonicalizationMethod>`
    + `<SignatureMethod Algorithm="${a.assinatura}"></SignatureMethod><Reference URI="#${id}"><Transforms>`
    + `<Transform Algorithm="http://www.w3.org/2000/09/xmldsig#enveloped-signature"></Transform><Transform Algorithm="${C14N}"></Transform></Transforms>`
    + `<DigestMethod Algorithm="${a.digest}"></DigestMethod><DigestValue>${digest}</DigestValue></Reference></SignedInfo>`;
  const valor = createSign(algoritmo === 'sha1' ? 'RSA-SHA1' : 'RSA-SHA256').update(signedInfo(true), 'utf8').sign(certificado.chave, 'base64');
  const assinatura = `<Signature xmlns="${DSIG}">${signedInfo(false)}<SignatureValue>${valor}</SignatureValue>`
    + `<KeyInfo><X509Data><X509Certificate>${certificado.base64}</X509Certificate></X509Data></KeyInfo></Signature>`;
  const fim = xml.indexOf(`</${tag}>`) + tag.length + 3;
  return xml.slice(0, fim) + assinatura + xml.slice(fim);
}

/** Confere a assinatura que nós mesmos fizemos (testes e autoverificação antes de enviar). */
export function confereAssinatura(xml, { tag, ns, algoritmo = 'sha256' }) {
  const semAssinatura = xml.replace(/<Signature xmlns="[^"]+">[\s\S]*<\/Signature>/, '');
  const digest = createHash(algoritmo).update(canonico(semAssinatura, tag, ns), 'utf8').digest('base64');
  const si = xml.match(/<SignedInfo>[\s\S]*<\/SignedInfo>/)?.[0];
  const valor = xml.match(/<SignatureValue>([^<]+)<\/SignatureValue>/)?.[1];
  const cert = xml.match(/<X509Certificate>([^<]+)<\/X509Certificate>/)?.[1];
  if (!si || !valor || !cert || !si.includes(`<DigestValue>${digest}</DigestValue>`)) return false;
  const pem = `-----BEGIN CERTIFICATE-----\n${cert.match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  return createVerify(algoritmo === 'sha1' ? 'RSA-SHA1' : 'RSA-SHA256').update(si.replace('<SignedInfo>', `<SignedInfo xmlns="${DSIG}">`), 'utf8')
    .verify(new X509Certificate(pem).publicKey, valor, 'base64');
}
