/**
 * Notas fiscais: configuração, rascunho, emissão, retorno, cancelamento,
 * carta de correção, inutilização, devolução, pacote do contador.
 *
 * O ciclo da nota (ver migracoes/028_fiscal.sql):
 *
 *   rascunho ──emite──▶ processando ──retorno──▶ autorizada ──cancela──▶ cancelada
 *      ▲                     │                        │
 *      └──── corrige ◀── rejeitada                    └──devolução──▶ nova nota (NF-e)
 *
 * Regras que o código segue:
 *   1. A passagem para "processando" é um UPDATE condicional: dois cliques,
 *      duas abas ou o WhatsApp e o site juntos — só um emite.
 *   2. Falha de rede NÃO volta a nota para rascunho: a nota pode ter chegado ao
 *      provedor. Ela fica "processando" e a consulta decide (404 = não chegou).
 *   3. O retorno do provedor (webhook) nunca é confiado: ele só avisa que algo
 *      mudou, e a nota é CONSULTADA com o token da empresa.
 *   4. O XML autorizado é baixado e guardado (obrigação de 5 anos).
 *   5. Produção só com plano contratado e dentro da cota de notas do plano;
 *      homologação é livre (é teste, sem valor fiscal).
 */
import { gzipSync, gunzipSync } from 'node:zlib';
import { consulta, transacao, comTrava } from '../banco.js';
import { cifra, decifra } from '../cifra.js';
import { codigoIbge, confereCidade } from '../municipios.js';
import { documentoValido } from '../empresa.js';
import { geraLink, abreLink } from '../propostas.js';
import {
  MODELOS, REGIMES, digitos, cent, refDaNota, naturezasPadrao, modeloSugerido, meioFiscal, pendencias, statusDoProvedor,
  textoDoErro, prazoDeCancelamento, validaJustificativa, validaCorrecao, inscricaoEstadual, itemLista, ncmValido, cestValido,
  cepValido, cnaeValido, codigoNacionalValido, nbsValido, gtinValido, simples, validaNatureza, UNIDADES,
} from './regras.js';
import { monta, totaisDaNota, valoresDoItem } from './montagem.js';
import { provedor, salvaEmpresa, temToken, FalhaDoProvedor } from './focus.js';
import { emissorNacional, idDaDps, SERIE_DPS } from './nacional.js';
import { emissorSefaz, podeDireto as podeNfceDireto, nfeProc } from './sefaz.js';
import { danfce } from './danfce.js';
import { abreCertificado, CertificadoInvalido } from './assinatura.js';
import { zip } from './zip.js';

const COLUNAS_CONFIG = ['razao_social', 'inscricao_estadual', 'inscricao_municipal', 'regime', 'cnae', 'logradouro', 'numero', 'complemento',
  'bairro', 'cep', 'municipio', 'uf', 'codigo_municipio', 'ambiente', 'emite_nfe', 'emite_nfce', 'emite_nfse', 'nfse_padrao',
  'servico_codigo_nacional', 'servico_item_lista', 'servico_codigo_municipal', 'servico_nbs', 'iss_aliquota', 'iss_retido',
  'pis_aliquota', 'cofins_aliquota', 'informacoes_complementares', 'emite_ao_vender', 'envia_email_cliente'];

// ------------------------------------------------------------ configuração

/** A configuração fiscal, com o que vem da casa (CNPJ, nome) e se está conectada. */
export async function configDaCasa(casaId) {
  const r = (await consulta(
    `SELECT c.cnpj, c.negocio_nome, c.telefone, c.email, f.*
       FROM casa c LEFT JOIN fiscal_config f ON f.casa_id = c.id WHERE c.id = $1`, [casaId])).rows[0];
  if (!r) return null;
  const existe = !!r.casa_id;
  return {
    existe,
    documento: r.cnpj ? digitos(r.cnpj) : null,
    negocio: r.negocio_nome,
    telefone: r.telefone,
    email: r.email,
    ...Object.fromEntries(COLUNAS_CONFIG.map((k) => [k, r[k] ?? null])),
    ambiente: r.ambiente ?? 'homologacao',
    nfse_padrao: r.nfse_padrao ?? 'nacional',
    emite_nfe: !!r.emite_nfe, emite_nfce: !!r.emite_nfce, emite_nfse: !!r.emite_nfse,
    iss_retido: !!r.iss_retido, emite_ao_vender: !!r.emite_ao_vender, envia_email_cliente: r.envia_email_cliente ?? true,
    iss_aliquota: r.iss_aliquota === null || r.iss_aliquota === undefined ? null : Number(r.iss_aliquota),
    pis_aliquota: r.pis_aliquota === null || r.pis_aliquota === undefined ? null : Number(r.pis_aliquota),
    cofins_aliquota: r.cofins_aliquota === null || r.cofins_aliquota === undefined ? null : Number(r.cofins_aliquota),
    regime: r.regime === null || r.regime === undefined ? null : Number(r.regime),
    provedor_empresa_id: r.provedor_empresa_id ?? null,
    tem_token_homologacao: !!r.token_homologacao,
    tem_token_producao: !!r.token_producao,
    certificado_validade: r.certificado_validade ?? null,
    certificado_cnpj: r.certificado_cnpj ?? null,
    certificado_em: r.certificado_em ?? null,
    csc_informado: !!r.csc_informado,
    conectado_em: r.conectado_em ?? null,
    gatilhos_em: r.gatilhos_em ?? null,
    emissor_nfse: r.emissor_nfse ?? 'provedor',
    tem_certificado_direto: !!r.certificado_cifrado,
    emissor_nfce: r.emissor_nfce ?? 'provedor',
    nfce_serie_direta: Number(r.nfce_serie_direta ?? 10),
    // o próximo número do ambiente em uso (cada ambiente tem a sua sequência)
    proximo_nfce: Number((r.ambiente === 'producao' ? r.proximo_nfce : r.proximo_nfce_homologacao) ?? 1),
    tem_csc_homologacao: !!r.csc_homologacao, tem_csc_producao: !!r.csc_producao,
  };
}

/** Conectada no ambiente em que está (tem o token daquele ambiente). */
export const conectada = (cfg) => !!cfg && (cfg.ambiente === 'producao' ? cfg.tem_token_producao : cfg.tem_token_homologacao);

// forma do PDV → meio fiscal (MEIOS_FISCAIS)
const MEIO_DO_PDV = { dinheiro: 'dinheiro', pix: 'pix', debito: 'cartao_debito', credito: 'cartao_credito', caderneta: 'fiado', vale: 'credito_loja' };

const numeroOuNull = (v, min, max) => {
  const t = String(v ?? '').replace('%', '').replace(',', '.').trim();
  if (!t) return { valor: null };
  const n = Number(t);
  return Number.isFinite(n) && n >= min && n <= max ? { valor: cent(n) } : { erro: true };
};
const texto = (v, max) => { const t = String(v ?? '').replace(/\s+/g, ' ').trim(); return t ? t.slice(0, max) : null; };
const sim = (v) => ['1', 'on', 'true', 'sim'].includes(String(v ?? '').toLowerCase());

/** Valida o formulário da configuração fiscal. Todos os erros de uma vez. */
export function validaConfig(e) {
  const erros = {}; const d = {};
  d.razao_social = texto(e.razao_social, 120);
  const ie = inscricaoEstadual(e.inscricao_estadual);
  if (ie === undefined) erros.inscricao_estadual = 'Só números (2 a 14), ou ISENTO.';
  d.inscricao_estadual = ie ?? null;
  const im = texto(e.inscricao_municipal, 20);
  if (im && !/^[0-9A-Za-z./-]{1,20}$/.test(im)) erros.inscricao_municipal = 'Inscrição municipal inválida.';
  d.inscricao_municipal = im ? im.replace(/[^0-9A-Za-z]/g, '') || im : null;
  const regime = Number(e.regime);
  d.regime = REGIMES[regime] ? regime : null;
  if (e.regime && !d.regime) erros.regime = 'Escolha o regime.';
  const cnae = digitos(e.cnae);
  if (cnae && !cnaeValido(cnae)) erros.cnae = 'CNAE tem 7 dígitos (ex.: 9602501).';
  d.cnae = cnae || null;
  d.logradouro = texto(e.logradouro, 120);
  d.numero = texto(e.numero, 20);
  d.complemento = texto(e.complemento, 60);
  d.bairro = texto(e.bairro, 60);
  const cep = digitos(e.cep);
  if (cep && !cepValido(cep)) erros.cep = 'CEP tem 8 dígitos.';
  d.cep = cep || null;
  const c = confereCidade(e.municipio, e.uf);
  if (c.erro) erros[c.erro.campo === 'cidade' ? 'municipio' : 'uf'] = c.erro.texto;
  else if (c.uf === 'EX') erros.uf = 'A empresa emitente precisa estar no Brasil.';
  else { d.municipio = c.cidade; d.uf = c.uf; d.codigo_municipio = c.cidade ? codigoIbge(c.cidade, c.uf) : null; }
  d.ambiente = e.ambiente === 'producao' ? 'producao' : 'homologacao';
  d.emite_nfe = sim(e.emite_nfe); d.emite_nfce = sim(e.emite_nfce); d.emite_nfse = sim(e.emite_nfse);
  d.nfse_padrao = e.nfse_padrao === 'municipal' ? 'municipal' : 'nacional';
  const cn = digitos(e.servico_codigo_nacional);
  if (cn && !codigoNacionalValido(cn)) erros.servico_codigo_nacional = 'Código de tributação nacional tem 6 dígitos (ex.: 010701).';
  d.servico_codigo_nacional = cn || null;
  const il = String(e.servico_item_lista ?? '').trim();
  d.servico_item_lista = il ? itemLista(il) : null;
  if (il && !d.servico_item_lista) erros.servico_item_lista = 'Item da lista da LC 116, como 01.07.';
  d.servico_codigo_municipal = texto(e.servico_codigo_municipal, 20);
  const nbs = digitos(e.servico_nbs);
  if (nbs && !nbsValido(nbs)) erros.servico_nbs = 'NBS tem 9 dígitos.';
  d.servico_nbs = nbs || null;
  for (const [k, max] of [['iss_aliquota', 5], ['pis_aliquota', 10], ['cofins_aliquota', 10]]) {
    const n = numeroOuNull(e[k], 0, max);
    if (n.erro) erros[k] = `Percentual entre 0 e ${max}.`;
    d[k] = n.valor ?? null;
  }
  d.iss_retido = sim(e.iss_retido);
  d.informacoes_complementares = texto(e.informacoes_complementares, 2000);
  d.emite_ao_vender = sim(e.emite_ao_vender);
  d.envia_email_cliente = sim(e.envia_email_cliente);
  if (!d.emite_nfe && !d.emite_nfce && !d.emite_nfse) erros.emite = 'Marque pelo menos um tipo de nota.';
  return Object.keys(erros).length ? { ok: false, erros } : { ok: true, dados: d };
}

/** Grava a configuração. Ao ganhar o regime pela primeira vez, cria as naturezas padrão. */
export async function salvaConfig(casaId, d, { plano = null } = {}) {
  if (d.ambiente === 'producao' && plano && (plano.leitura || plano.emTeste)) {
    return { erros: { ambiente: 'Produção (nota com valor fiscal) só com plano contratado. No teste grátis, use homologação.' } };
  }
  const cols = COLUNAS_CONFIG;
  await consulta(
    `INSERT INTO fiscal_config (casa_id, ${cols.join(', ')}, atualizado_em)
     VALUES ($1, ${cols.map((_, i) => `$${i + 2}`).join(', ')}, now())
     ON CONFLICT (casa_id) DO UPDATE SET ${cols.map((k) => `${k} = EXCLUDED.${k}`).join(', ')}, atualizado_em = now()`,
    [casaId, ...cols.map((k) => d[k] ?? (typeof d[k] === 'boolean' ? false : null))]);
  if (d.regime) await garanteNaturezas(casaId, d.regime);
  return { ok: true };
}

/** Tokens do provedor, cifrados. Texto vazio mantém o que já existe. */
export async function guardaTokens(casaId, { homologacao = null, producao = null }) {
  const sets = []; const valores = [casaId];
  for (const [amb, t] of [['homologacao', homologacao], ['producao', producao]]) {
    const limpo = String(t ?? '').trim();
    if (!limpo) continue;
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(limpo)) return { erro: `O token de ${amb === 'producao' ? 'produção' : 'homologação'} não parece certo: copie do painel da Focus NFe, sem espaços.` };
    const c = cifra(limpo, 200);
    if (!c) return { erro: 'O servidor está sem chave de cifra (DESCRICAO_CHAVE_1). O token não foi guardado.' };
    valores.push(c.dado, c.versao);
    sets.push(`token_${amb} = $${valores.length - 1}, token_${amb}_chave = $${valores.length}`);
  }
  if (!sets.length) return { ok: true, nada: true };
  await consulta(`INSERT INTO fiscal_config (casa_id) VALUES ($1) ON CONFLICT (casa_id) DO NOTHING`, [casaId]);
  await consulta(`UPDATE fiscal_config SET ${sets.join(', ')}, conectado_em = COALESCE(conectado_em, now()), atualizado_em = now() WHERE casa_id = $1`, valores);
  return { ok: true };
}

async function tokenDe(casaId, ambiente) {
  const r = (await consulta(`SELECT token_${ambiente === 'producao' ? 'producao' : 'homologacao'} AS t,
      token_${ambiente === 'producao' ? 'producao' : 'homologacao'}_chave AS v FROM fiscal_config WHERE casa_id = $1`, [casaId])).rows[0];
  return r?.t ? decifra(r.t, r.v) : null;
}

/** O cliente do provedor para esta empresa e ambiente. */
export async function provedorDa(casaId, ambiente) {
  const token = await tokenDe(casaId, ambiente);
  return token ? provedor({ ambiente, token }) : null;
}

// ------------------------------------------------- NFS-e Nacional direto

/** Ligado neste servidor? (FISCAL_DIRETO=1, depois de homologar com certificado real.) */
export const diretoLigado = () => process.env.FISCAL_DIRETO === '1';

/**
 * Guarda o certificado A1 (cifrado) para a empresa emitir NFS-e direto e liga
 * o emissor nacional. Confere o arquivo e a senha antes, e que o certificado é
 * do CNPJ da empresa.
 */
export async function guardaCertificadoDireto(casaId, { certificado, senha, paraNfse = true }) {
  if (!diretoLigado()) return { erro: 'A emissão direta ainda não está ligada neste servidor.' };
  const cfg = await configDaCasa(casaId);
  const b64 = String(certificado ?? '').replace(/\s+/g, '');
  if (!b64 || !/^[A-Za-z0-9+/]+=*$/.test(b64) || b64.length > 200000) return { erro: 'Envie o arquivo .pfx (ou .p12) do certificado A1.' };
  let c;
  try { c = abreCertificado(b64, senha); } catch (e) { return { erro: e instanceof CertificadoInvalido ? e.message : 'Não deu para abrir o certificado.' }; }
  if (c.validade < new Date()) return { erro: `Este certificado venceu em ${c.validade.toLocaleDateString('pt-BR')}.` };
  if (c.cnpj && cfg?.documento && c.cnpj.slice(0, 8) !== cfg.documento.slice(0, 8)) return { erro: 'O certificado é de outro CNPJ.' };
  const arq = cifra(b64, 200000);
  const sen = cifra(String(senha), 200);
  if (!arq || !sen) return { erro: 'O servidor está sem a chave de cifra; o certificado não foi guardado.' };
  await consulta(`INSERT INTO fiscal_config (casa_id) VALUES ($1) ON CONFLICT (casa_id) DO NOTHING`, [casaId]);
  await consulta(
    `UPDATE fiscal_config SET certificado_cifrado = $2, certificado_chave = $3, certificado_senha = $4, certificado_senha_chave = $5,
            certificado_validade = $6, certificado_cnpj = COALESCE($7, certificado_cnpj), certificado_em = now(),
            emissor_nfse = CASE WHEN $8 THEN 'nacional' ELSE emissor_nfse END, atualizado_em = now()
      WHERE casa_id = $1`, [casaId, arq.dado, arq.versao, sen.dado, sen.versao, c.validade, c.cnpj, !!paraNfse]);
  return { ok: true, validade: c.validade };
}

/** Volta a NFS-e para o provedor e apaga o certificado guardado. */
export async function desligaDireto(casaId) {
  await consulta(`UPDATE fiscal_config SET emissor_nfse = 'provedor', emissor_nfce = 'provedor', certificado_cifrado = NULL, certificado_chave = NULL,
      certificado_senha = NULL, certificado_senha_chave = NULL, atualizado_em = now() WHERE casa_id = $1`, [casaId]);
}

/**
 * O emissor direto desta empresa (com o certificado — e o CSC, na NFC-e —
 * decifrados só em memória), ou null. `modelo`: 'nfsen' (Emissor Nacional) ou
 * 'nfce' (SEFAZ da UF).
 */
async function emissorDiretoDa(casaId, ambiente, modelo = 'nfsen') {
  const r = (await consulta(`SELECT c.cnpj, f.certificado_cifrado, f.certificado_chave, f.certificado_senha, f.certificado_senha_chave,
      f.csc_id_homologacao, f.csc_homologacao, f.csc_homologacao_chave, f.csc_id_producao, f.csc_producao, f.csc_producao_chave
      FROM casa c JOIN fiscal_config f ON f.casa_id = c.id WHERE c.id = $1`, [casaId])).rows[0];
  if (!r?.certificado_cifrado) return null;
  const b64 = decifra(r.certificado_cifrado, r.certificado_chave);
  const senha = decifra(r.certificado_senha, r.certificado_senha_chave);
  if (!b64 || senha === null) return null;
  const pfx = Buffer.from(b64, 'base64');
  const certificado = abreCertificado(pfx, senha);
  if (modelo !== 'nfce') return emissorNacional({ ambiente, certificado, pfx, senha, documento: digitos(r.cnpj), Falha: FalhaDoProvedor });
  const cfg = await configDaCasa(casaId);
  const prod = ambiente === 'producao';
  const csc = prod ? decifra(r.csc_producao, r.csc_producao_chave) : decifra(r.csc_homologacao, r.csc_homologacao_chave);
  return emissorSefaz({
    ambiente, emit: cfg, certificado, pfx, senha, serie: cfg.nfce_serie_direta, Falha: FalhaDoProvedor,
    cscId: prod ? r.csc_id_producao : r.csc_id_homologacao, csc,
    respTec: process.env.RESP_TEC_CNPJ ? { cnpj: process.env.RESP_TEC_CNPJ, contato: process.env.RESP_TEC_CONTATO ?? 'Zappy Core', email: process.env.RESP_TEC_EMAIL ?? '', fone: process.env.RESP_TEC_FONE ?? '' } : null,
  });
}

/**
 * Emite direto? NFS-e nacional ou NFC-e na SEFAZ, numa empresa que escolheu o
 * emissor direto (e o servidor permite). NFC-e: qualquer UF, Simples/MEI,
 * com o CSC do ambiente; fora disso, segue pela Focus.
 */
const emiteDireto = (n, cfg) => diretoLigado() && cfg.tem_certificado_direto && (
  (n.modelo === 'nfsen' && cfg.emissor_nfse === 'nacional')
  || (n.modelo === 'nfce' && cfg.emissor_nfce === 'sefaz' && podeNfceDireto(cfg) && (n.ambiente === 'producao' ? cfg.tem_csc_producao : cfg.tem_csc_homologacao)));

/** O emissor de uma nota que já saiu: a que foi direto volta ao direto (SEFAZ ou nacional); as outras, ao provedor. */
async function emissorDaNota(casaId, n) {
  if (n.emissor === 'sefaz') return emissorDiretoDa(casaId, n.ambiente, 'nfce');
  return n.dps_id ? emissorDiretoDa(casaId, n.ambiente) : provedorDa(casaId, n.ambiente);
}

/**
 * O contador de cada ambiente: homologação tem a sua numeração, separada da de
 * produção. Antes era uma só — os testes em homologação consumiam números e a
 * primeira nota de verdade saía com um buraco na sequência (migração 071).
 */
export const contadorDo = (base, ambiente) => (ambiente === 'producao' ? base : `${base}_homologacao`);

/**
 * Número da NFC-e direta: a nota rejeitada que volta a ser emitida reaproveita o
 * MESMO número (rejeição não consome número); nota nova reserva o próximo (atômico).
 */
async function reservaNfce(casaId, n, cfg) {
  if (n.emissor === 'sefaz' && n.numero && String(n.serie) === String(cfg.nfce_serie_direta)) return { numero: Number(n.numero), serie: Number(n.serie) };
  const col = contadorDo('proximo_nfce', n.ambiente);
  const numero = Number((await consulta(
    `UPDATE fiscal_config SET ${col} = ${col} + 1 WHERE casa_id = $1 RETURNING ${col} - 1 AS n`, [casaId])).rows[0].n);
  await consulta(`UPDATE nota_fiscal SET emissor = 'sefaz', numero = $3, serie = $4 WHERE casa_id = $1 AND id = $2`, [casaId, n.id, String(numero), String(cfg.nfce_serie_direta)]);
  return { numero, serie: cfg.nfce_serie_direta };
}

/** Guarda o CSC (código do QR Code da NFC-e) do ambiente, cifrado. */
export async function guardaCsc(casaId, { ambiente, id, csc }) {
  const amb = ambiente === 'producao' ? 'producao' : 'homologacao';
  const i = String(id ?? '').replace(/\D/g, '').slice(0, 6);
  const c = String(csc ?? '').trim();
  if (!i || !/^[A-Za-z0-9]{16,36}$/.test(c)) return { erro: 'Informe o identificador (ex.: 000001) e o CSC (16 a 36 letras e números) que a SEFAZ deu.' };
  const x = cifra(c, 100);
  if (!x) return { erro: 'O servidor está sem a chave de cifra; o CSC não foi guardado.' };
  await consulta(`INSERT INTO fiscal_config (casa_id) VALUES ($1) ON CONFLICT (casa_id) DO NOTHING`, [casaId]);
  await consulta(`UPDATE fiscal_config SET csc_id_${amb} = $2, csc_${amb} = $3, csc_${amb}_chave = $4, atualizado_em = now() WHERE casa_id = $1`, [casaId, i, x.dado, x.versao]);
  return { ok: true };
}

/** Liga/desliga a NFC-e direta (com a série própria). Ligar exige o certificado e o CSC do ambiente. */
export async function defineEmissorNfce(casaId, { direto, serie = null }) {
  const cfg = await configDaCasa(casaId);
  if (direto) {
    if (!diretoLigado()) return { erro: 'A emissão direta ainda não está ligada neste servidor.' };
    if (!podeNfceDireto(cfg)) return { erro: 'A NFC-e direta é para Simples Nacional e MEI (com a UF da empresa preenchida). No regime normal, a NFC-e continua pela Focus por enquanto.' };
    if (!cfg.tem_certificado_direto) return { erro: 'Envie antes o certificado A1 (seção "Emissão direta").' };
    if (!(cfg.ambiente === 'producao' ? cfg.tem_csc_producao : cfg.tem_csc_homologacao)) return { erro: 'Informe antes o CSC deste ambiente.' };
  }
  const s = serie === null || serie === '' ? null : Number(serie);
  if (s !== null && !(Number.isInteger(s) && s >= 0 && s <= 889)) return { erro: 'Série de 0 a 889.' };
  await consulta(`UPDATE fiscal_config SET emissor_nfce = $2, nfce_serie_direta = COALESCE($3, nfce_serie_direta), atualizado_em = now() WHERE casa_id = $1`,
    [casaId, direto ? 'sefaz' : 'provedor', s]);
  return { ok: true };
}

/** Reserva o próximo número da DPS (atômico) e grava o Id na nota antes de enviar. */
async function reservaDps(casaId, n, documento, municipio) {
  const col = contadorDo('proximo_dps', n.ambiente);
  const numero = Number((await consulta(
    `UPDATE fiscal_config SET ${col} = ${col} + 1 WHERE casa_id = $1 RETURNING ${col} - 1 AS n`, [casaId])).rows[0].n);
  const id = idDaDps({ municipio, documento, serie: SERIE_DPS, numero });
  await consulta('UPDATE nota_fiscal SET dps_id = $3 WHERE casa_id = $1 AND id = $2', [casaId, n.id, id]);
  return { numero, id };
}

/**
 * Conecta a empresa ao provedor pela conta de revenda (FOCUS_TOKEN_PRINCIPAL):
 * cria ou atualiza o cadastro, com o certificado A1 e o CSC. O certificado e a
 * senha passam por aqui e vão direto ao provedor — não ficam em lugar nenhum.
 */
export async function conecta(casaId, { certificado = null, senha = null, cscId = null, csc = null, base = null } = {}) {
  if (!temToken()) return { erro: 'A conexão automática não está ligada neste servidor. Cole os tokens do painel da Focus NFe.' };
  const cfg = await configDaCasa(casaId);
  const falta = [];
  if (!cfg?.existe) falta.push('a configuração fiscal');
  if (!cfg?.documento || !documentoValido(cfg.documento)) falta.push('o CNPJ (ou CPF) em Minha Empresa');
  if (!cfg?.razao_social) falta.push('a razão social');
  if (!cfg?.regime) falta.push('o regime tributário');
  if (!cfg?.logradouro || !cfg?.numero || !cfg?.bairro || !cfg?.cep || !cfg?.codigo_municipio) falta.push('o endereço completo');
  if (falta.length) return { erro: `Antes de conectar, preencha ${falta.join(', ')}.` };
  const cert = String(certificado ?? '').replace(/\s+/g, '');
  if (cert && (!/^[A-Za-z0-9+/]+=*$/.test(cert) || cert.length > 200000)) return { erro: 'O arquivo do certificado não foi lido. Envie o arquivo .pfx (ou .p12) do certificado A1.' };
  if (cert && !senha) return { erro: 'Informe a senha do certificado.' };
  if (!cert && !cfg.provedor_empresa_id) return { erro: 'Envie o certificado digital A1 (.pfx) da empresa.' };

  const doc = cfg.documento;
  const corpo = {
    nome: cfg.razao_social, nome_fantasia: cfg.negocio ?? cfg.razao_social,
    ...(doc.length === 14 ? { cnpj: doc } : { cpf: doc }),
    inscricao_estadual: cfg.inscricao_estadual && cfg.inscricao_estadual !== 'ISENTO' ? cfg.inscricao_estadual : undefined,
    inscricao_municipal: cfg.inscricao_municipal ?? undefined,
    regime_tributario: cfg.regime,
    logradouro: cfg.logradouro, numero: cfg.numero, complemento: cfg.complemento ?? undefined, bairro: cfg.bairro,
    cep: cfg.cep, municipio: cfg.municipio, uf: cfg.uf,
    telefone: cfg.telefone ? digitos(cfg.telefone).replace(/^55/, '') : undefined, email: cfg.email ?? undefined,
    enviar_email_destinatario: cfg.envia_email_cliente,
    discrimina_impostos: true,
    habilita_nfe: cfg.emite_nfe, habilita_nfce: cfg.emite_nfce,
    habilita_nfse: cfg.emite_nfse && cfg.nfse_padrao === 'municipal',
    habilita_nfsen_producao: cfg.emite_nfse && cfg.nfse_padrao === 'nacional',
    habilita_nfsen_homologacao: cfg.emite_nfse && cfg.nfse_padrao === 'nacional',
    mostrar_danfse_badge: false,
    ...(cert ? { arquivo_certificado_base64: cert, senha_certificado: String(senha), certificado_especifico: true } : {}),
    ...(csc && cscId ? (cfg.ambiente === 'producao'
      ? { csc_nfce_producao: String(csc).trim(), id_token_nfce_producao: Number(cscId) }
      : { csc_nfce_homologacao: String(csc).trim(), id_token_nfce_homologacao: Number(cscId) }) : {}),
  };
  let r;
  try { r = await salvaEmpresa(JSON.parse(JSON.stringify(corpo)), cfg.provedor_empresa_id); } catch (e) {
    return { erro: e instanceof FalhaDoProvedor ? `Não deu para falar com o emissor: ${e.message}. Tente de novo em instantes.` : 'Falha inesperada ao conectar.' };
  }
  if (r.status >= 400) return { erro: `O emissor recusou o cadastro: ${textoDoErro(r.json).original}` };
  const x = r.json;
  const tk = await guardaTokens(casaId, { homologacao: x.token_homologacao, producao: x.token_producao });
  if (tk.erro) return tk;
  await consulta(
    `UPDATE fiscal_config SET provedor_empresa_id = $2, certificado_validade = COALESCE($3::timestamptz, certificado_validade),
            certificado_cnpj = COALESCE($4, certificado_cnpj), certificado_em = CASE WHEN $5 THEN now() ELSE certificado_em END,
            csc_informado = csc_informado OR $6, conectado_em = now(), atualizado_em = now()
      WHERE casa_id = $1`,
    [casaId, String(x.id ?? cfg.provedor_empresa_id ?? ''), x.certificado_valido_ate || null, x.certificado_cnpj || null, !!cert, !!(csc && cscId)]);
  if (base) await criaGatilhos(casaId, base).catch(() => {});
  return { ok: true, validade: x.certificado_valido_ate ?? null };
}

/**
 * O provedor avisa (webhook) quando uma nota muda — um gatilho por evento e
 * por ambiente. Só com endereço público HTTPS e com o segredo configurado.
 */
export async function criaGatilhos(casaId, base) {
  const segredo = process.env.FOCUS_GATILHO_SEGREDO;
  if (!segredo || !/^https:\/\//.test(base ?? '')) return { pulou: true };
  const cfg = await configDaCasa(casaId);
  const eventos = [cfg.emite_nfe && 'nfe', cfg.emite_nfse && (cfg.nfse_padrao === 'municipal' ? 'nfse' : 'nfsen')].filter(Boolean);
  for (const ambiente of ['homologacao', 'producao']) {
    const p = await provedorDa(casaId, ambiente);
    if (!p) continue;
    for (const event of eventos) {
      await p.gatilho({ ...(cfg.documento.length === 14 ? { cnpj: cfg.documento } : { cpf: cfg.documento }), event,
        url: `${base}/api/fiscal/gatilho`, authorization: segredo, authorization_header: 'X-Zappy-Gatilho' });
    }
  }
  await consulta('UPDATE fiscal_config SET gatilhos_em = now() WHERE casa_id = $1', [casaId]);
  return { ok: true };
}

// ------------------------------------------------------------ naturezas

export async function garanteNaturezas(casaId, regime) {
  const tem = (await consulta('SELECT 1 FROM natureza_operacao WHERE casa_id = $1 LIMIT 1', [casaId])).rowCount;
  if (tem) return;
  for (const n of naturezasPadrao(regime)) {
    await consulta(
      `INSERT INTO natureza_operacao (casa_id, nome, finalidade, tipo_documento, cfop_estadual, cfop_interestadual, icms_situacao, icms_aliquota, pis_cofins_situacao, padrao)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) ON CONFLICT (casa_id, nome) DO NOTHING`,
      [casaId, n.nome, n.finalidade, n.tipo_documento, n.cfop_estadual, n.cfop_interestadual, n.icms_situacao, n.icms_aliquota ?? null, n.pis_cofins_situacao, n.padrao]);
  }
}

const naturezaDaLinha = (r) => r && ({ ...r, icms_aliquota: r.icms_aliquota === null ? null : Number(r.icms_aliquota) });

export async function naturezasDaCasa(casaId) {
  const r = await consulta('SELECT * FROM natureza_operacao WHERE casa_id = $1 AND ativa ORDER BY padrao DESC, nome', [casaId]);
  return r.rows.map(naturezaDaLinha);
}
async function naturezaDaCasa(casaId, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id ?? ''))) return null;
  return naturezaDaLinha((await consulta('SELECT * FROM natureza_operacao WHERE casa_id = $1 AND id = $2', [casaId, id])).rows[0]);
}

export async function salvaNatureza(casaId, entrada, id = null) {
  const cfg = await configDaCasa(casaId);
  const v = validaNatureza(entrada, cfg?.regime ?? 1);
  if (!v.ok) return { erros: v.erros };
  const d = v.dados;
  const padrao = sim(entrada.padrao);
  try {
    return await transacao(async (c) => {
      if (padrao) await c.query('UPDATE natureza_operacao SET padrao = false WHERE casa_id = $1 AND padrao', [casaId]);
      const campos = [d.nome, d.finalidade, d.tipo_documento, d.cfop_estadual, d.cfop_interestadual, d.icms_situacao, d.icms_aliquota, d.pis_cofins_situacao];
      if (id) {
        const r = await c.query(
          `UPDATE natureza_operacao SET nome=$3, finalidade=$4, tipo_documento=$5, cfop_estadual=$6, cfop_interestadual=$7, icms_situacao=$8,
                  icms_aliquota=$9, pis_cofins_situacao=$10, padrao = padrao OR $11 WHERE casa_id = $1 AND id = $2`, [casaId, id, ...campos, padrao]);
        if (!r.rowCount) return { erros: { _: 'Natureza não encontrada.' } };
        return { ok: true, id };
      }
      const r = await c.query(
        `INSERT INTO natureza_operacao (casa_id, nome, finalidade, tipo_documento, cfop_estadual, cfop_interestadual, icms_situacao, icms_aliquota, pis_cofins_situacao, padrao)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`, [casaId, ...campos, padrao]);
      return { ok: true, id: r.rows[0].id };
    });
  } catch (e) {
    if (e.code === '23505') return { erros: { nome: 'Já existe uma natureza com esse nome.' } };
    throw e;
  }
}

// ------------------------------------------------------------ rascunho

/** Os itens da venda com a classificação fiscal do catálogo. */
async function itensDaVenda(casaId, vendaId, cfg) {
  const r = await consulta(
    `SELECT vi.produto_id, vi.descricao, vi.quantidade, vi.preco_unitario, vi.desconto,
            p.tipo, p.sku, p.ncm, p.cest, p.origem, p.unidade, p.gtin,
            sd.codigo_nacional, sd.item_lista, sd.codigo_municipal, sd.nbs, sd.iss_aliquota, sd.descricao AS descricao_servico
       FROM venda_item vi
       LEFT JOIN produto p ON p.id = vi.produto_id AND p.casa_id = vi.casa_id
       LEFT JOIN servico_detalhe sd ON sd.produto_id = vi.produto_id
      WHERE vi.venda_id = $1 AND vi.casa_id = $2
      ORDER BY vi.id`, [vendaId, casaId]);
  // item solto (sem cadastro): serviço, se a empresa só emite nota de serviço
  const soServico = cfg.emite_nfse && !cfg.emite_nfe && !cfg.emite_nfce;
  return r.rows.map((x) => {
    const tipo = x.tipo ?? (soServico ? 'servico' : 'produto');
    return {
      produto_id: x.produto_id, tipo,
      codigo: x.sku || (x.produto_id ? x.produto_id.slice(0, 8).toUpperCase() : null),
      descricao: x.descricao, quantidade: Number(x.quantidade), valor_unitario: Number(x.preco_unitario), desconto: Number(x.desconto ?? 0),
      unidade: x.unidade ?? 'UN', ncm: x.ncm ?? null, cest: x.cest ?? null, origem: x.origem ?? 0, gtin: x.gtin ?? null,
      servico: tipo === 'servico' ? {
        codigo_nacional: x.codigo_nacional ?? cfg.servico_codigo_nacional ?? null,
        item_lista: x.item_lista ?? cfg.servico_item_lista ?? null,
        codigo_municipal: x.codigo_municipal ?? cfg.servico_codigo_municipal ?? null,
        nbs: x.nbs ?? cfg.servico_nbs ?? null,
        iss_aliquota: x.iss_aliquota === null || x.iss_aliquota === undefined ? null : Number(x.iss_aliquota),
      } : null,
    };
  });
}

/** Desconto da venda que não está nos itens: rateado, para o total da nota bater com o da venda. */
function rateiaDesconto(itens, totalDaVenda) {
  const soma = cent(itens.reduce((s, it) => s + valoresDoItem(it).liquido, 0));
  const falta = cent(soma - Number(totalDaVenda));
  if (falta <= 0.009 || !soma) return itens;
  let usado = 0;
  return itens.map((it, i) => {
    const liq = valoresDoItem(it).liquido;
    const parte = i === itens.length - 1 ? cent(falta - usado) : cent(falta * liq / soma);
    usado = cent(usado + parte);
    return { ...it, desconto: cent(Number(it.desconto ?? 0) + parte) };
  });
}

function destinatarioDoCliente(c) {
  if (!c) return {};
  return {
    nome: c.nome, documento: c.documento ?? null, ie: c.inscricao_estadual ?? null, email: c.email ?? null, telefone: c.telefone ?? null,
    logradouro: c.endereco ?? null, numero: c.numero ?? null, complemento: c.complemento ?? null, bairro: c.bairro ?? null,
    cep: c.cep ?? null, municipio: c.cidade ?? null, uf: c.uf ?? null,
  };
}

/**
 * A nota em digitação a partir de uma venda. Se a venda já tem nota viva do
 * mesmo modelo, devolve ela (não cria outra). `modelo` omitido = o sugerido.
 */
export async function rascunhoDaVenda(casaId, vendaId, { modelo = null, pessoaId = null, origem = 'site' } = {}) {
  if (!/^[0-9a-f-]{36}$/i.test(String(vendaId))) return { erro: 'Venda não encontrada.' };
  const cfg = await configDaCasa(casaId);
  if (!cfg?.existe) return { erro: 'Configure a nota fiscal antes (Notas Fiscais → Configurar).', semConfig: true };
  const v = (await consulta(
    `SELECT id, numero, data::text AS data, total, forma_pagamento, cliente_id, status FROM venda WHERE id = $1 AND casa_id = $2`,
    [vendaId, casaId])).rows[0];
  if (!v || v.status !== 'confirmada') return { erro: 'Venda não encontrada.' };
  const cli = v.cliente_id ? (await consulta('SELECT * FROM cliente WHERE id = $1 AND casa_id = $2', [v.cliente_id, casaId])).rows[0] : null;
  let itens = rateiaDesconto(await itensDaVenda(casaId, vendaId, cfg), v.total);
  const destinatario = destinatarioDoCliente(cli);
  const escolhido = modelo && MODELOS[modelo] ? modelo : modeloSugerido({ itens, destinatario, config: cfg });
  // o modelo decide o tipo do item solto
  itens = itens.map((it) => (it.produto_id ? it : { ...it, tipo: MODELOS[escolhido].servico ? 'servico' : 'produto',
    servico: MODELOS[escolhido].servico ? (it.servico ?? { codigo_nacional: cfg.servico_codigo_nacional, item_lista: cfg.servico_item_lista,
      codigo_municipal: cfg.servico_codigo_municipal, nbs: cfg.servico_nbs, iss_aliquota: null }) : null }));

  const viva = (await consulta(
    `SELECT id FROM nota_fiscal WHERE casa_id = $1 AND venda_id = $2 AND modelo = $3 AND nota_origem_id IS NULL
        AND status IN ('rascunho', 'processando', 'autorizada')`, [casaId, vendaId, escolhido])).rows[0];
  if (viva) return { id: viva.id, existia: true };

  const parcelas = (await consulta(
    `SELECT data_caixa::text AS vencimento, valor FROM movimento WHERE venda_id = $1 AND casa_id = $2 AND tipo = 'entrada' ORDER BY data_caixa, parcela_n NULLS FIRST`,
    [vendaId, casaId])).rows.map((p) => ({ vencimento: p.vencimento, valor: Number(p.valor) }));
  const aPrazo = parcelas.some((p) => p.vencimento > v.data);
  // venda do PDV: uma linha por forma de pagamento (dinheiro, Pix, cartão com bandeira e autorização, vale…)
  const formas = (await consulta(
    'SELECT forma, valor::float AS valor, parcelas, bandeira, autorizacao FROM venda_pagamento WHERE venda_id = $1 AND casa_id = $2 ORDER BY criado_em',
    [vendaId, casaId])).rows.map((f) => ({ meio: MEIO_DO_PDV[f.forma], valor: f.valor, a_prazo: f.forma === 'caderneta' || (f.forma === 'credito' && f.parcelas > 1), bandeira: f.bandeira, autorizacao: f.autorizacao }));
  const natureza = MODELOS[escolhido].produto ? (await consulta('SELECT id FROM natureza_operacao WHERE casa_id = $1 AND padrao AND ativa', [casaId])).rows[0] : null;
  const dados = {
    versao: 1, origem,
    destinatario,
    itens,
    pagamento: { meio: meioFiscal(v.forma_pagamento, aPrazo), a_prazo: aPrazo, formas: formas.length ? formas : undefined, parcelas: aPrazo ? parcelas : [], numero_fatura: String(v.numero) },
    presencial: true,
    servico: MODELOS[escolhido].servico ? { discriminacao: null, iss_retido: cfg.iss_retido, iss_aliquota: null, competencia: v.data, municipio_prestacao: null } : null,
    observacoes: null,
  };
  return criaNota(casaId, { modelo: escolhido, ambiente: cfg.ambiente, vendaId, clienteId: v.cliente_id, naturezaId: natureza?.id ?? null, dados, pessoaId });
}

async function criaNota(casaId, { modelo, ambiente, vendaId = null, clienteId = null, naturezaId = null, notaOrigemId = null, dados, pessoaId = null }) {
  const id = (await consulta('SELECT gen_random_uuid() AS id')).rows[0].id;
  try {
    await consulta(
      `INSERT INTO nota_fiscal (id, casa_id, modelo, ambiente, ref, venda_id, cliente_id, natureza_id, nota_origem_id, dados, valor_total, criado_por)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [id, casaId, modelo, ambiente, refDaNota(id), vendaId, clienteId, naturezaId, notaOrigemId, dados, totaisDaNota(dados).total, pessoaId]);
  } catch (e) {
    // duas abas criando o mesmo rascunho: fica o que chegou primeiro
    if (e.code === '23505' && vendaId) {
      const viva = (await consulta(`SELECT id FROM nota_fiscal WHERE casa_id = $1 AND venda_id = $2 AND modelo = $3 AND nota_origem_id IS NULL
        AND status IN ('rascunho','processando','autorizada')`, [casaId, vendaId, modelo])).rows[0];
      if (viva) return { id: viva.id, existia: true };
    }
    throw e;
  }
  await evento(casaId, id, 'rascunho', true, `Nota em digitação criada (${MODELOS[modelo].nome}).`, null, pessoaId);
  return { id };
}

async function evento(casaId, notaId, tipo, sucesso, textoDoEvento, detalhe = null, pessoaId = null) {
  await consulta(
    'INSERT INTO nota_evento (nota_id, casa_id, tipo, sucesso, texto, detalhe, pessoa_id) VALUES ($1,$2,$3,$4,$5,$6,$7)',
    [notaId, casaId, tipo, sucesso, String(textoDoEvento ?? '').slice(0, 2000) || null, detalhe, pessoaId]);
}

const COLUNAS_NOTA = `n.id, n.casa_id, n.modelo, n.ambiente, n.ref, n.status, n.venda_id, n.cliente_id, n.natureza_id, n.nota_origem_id, n.dados,
  n.valor_total, n.numero, n.serie, n.chave, n.dps_id, n.protocolo, n.codigo_verificacao, n.status_provedor, n.mensagem, n.erros, n.caminho_xml,
  n.caminho_pdf, n.url_consulta, n.caminho_xml_cancelamento, (n.xml IS NOT NULL) AS tem_xml, n.emitida_em, n.enviada_em, n.cancelada_em,
  n.justificativa, n.cce_sequencia, n.avisado_em, n.emissor, (n.xml_contingencia IS NOT NULL) AS em_contingencia, n.contingencia_em, n.criado_em, n.atualizado_em, v.numero AS venda_numero, o.numero AS origem_numero, o.chave AS origem_chave`;

function daLinha(r) {
  if (!r) return null;
  return { ...r, valor_total: Number(r.valor_total) };
}

export async function notaDaCasa(casaId, id, { comEventos = false } = {}) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id ?? ''))) return null;
  const n = daLinha((await consulta(
    `SELECT ${COLUNAS_NOTA} FROM nota_fiscal n LEFT JOIN venda v ON v.id = n.venda_id LEFT JOIN nota_fiscal o ON o.id = n.nota_origem_id
      WHERE n.casa_id = $1 AND n.id = $2`, [casaId, id])).rows[0]);
  if (n && comEventos) {
    n.eventos = (await consulta('SELECT tipo, sucesso, texto, criado_em FROM nota_evento WHERE nota_id = $1 ORDER BY criado_em, id', [id])).rows;
  }
  return n;
}

/** Salva o que foi editado na nota em digitação (e, se pedido, no cadastro). */
export async function atualizaRascunho(casaId, id, { dados, naturezaId = undefined, atualizaCadastro = false }) {
  const n = await notaDaCasa(casaId, id);
  if (!n) return { erro: 'Nota não encontrada.' };
  if (!['rascunho', 'rejeitada'].includes(n.status)) return { erro: 'Só a nota em digitação ou rejeitada pode ser alterada.' };
  const nat = naturezaId === undefined ? n.natureza_id : (naturezaId ? (await naturezaDaCasa(casaId, naturezaId))?.id ?? null : null);
  await consulta(`UPDATE nota_fiscal SET dados = $3, natureza_id = $4, valor_total = $5, atualizado_em = now() WHERE casa_id = $1 AND id = $2`,
    [casaId, id, dados, nat, totaisDaNota(dados).total]);
  if (atualizaCadastro) await levaParaOCadastro(casaId, n, dados);
  return { ok: true };
}

/** O que foi corrigido na nota vai para a ficha do cliente e do produto — a próxima já sai certa. */
async function levaParaOCadastro(casaId, n, dados) {
  const d = dados.destinatario ?? {};
  if (n.cliente_id) {
    await consulta(
      `UPDATE cliente SET documento = COALESCE($3, documento), inscricao_estadual = $4, email = COALESCE($5, email),
              endereco = COALESCE($6, endereco), numero = COALESCE($7, numero), complemento = COALESCE($8, complemento),
              bairro = COALESCE($9, bairro), cep = COALESCE($10, cep), cidade = COALESCE($11, cidade), uf = COALESCE($12, uf)
        WHERE casa_id = $1 AND id = $2`,
      [casaId, n.cliente_id, digitos(d.documento) || null, d.ie || null, d.email || null, d.logradouro || null, d.numero || null,
        d.complemento || null, d.bairro || null, digitos(d.cep) || null, d.municipio || null, d.uf || null]);
  }
  for (const it of dados.itens ?? []) {
    if (!it.produto_id) continue;
    if (it.tipo === 'servico' && it.servico) {
      await consulta(
        `INSERT INTO servico_detalhe (produto_id, casa_id, codigo_nacional, item_lista, codigo_municipal, nbs, iss_aliquota)
         VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (produto_id) DO UPDATE SET codigo_nacional = COALESCE(EXCLUDED.codigo_nacional, servico_detalhe.codigo_nacional),
           item_lista = COALESCE(EXCLUDED.item_lista, servico_detalhe.item_lista), codigo_municipal = COALESCE(EXCLUDED.codigo_municipal, servico_detalhe.codigo_municipal),
           nbs = COALESCE(EXCLUDED.nbs, servico_detalhe.nbs), iss_aliquota = COALESCE(EXCLUDED.iss_aliquota, servico_detalhe.iss_aliquota)`,
        [it.produto_id, casaId, it.servico.codigo_nacional || null, it.servico.item_lista || null, it.servico.codigo_municipal || null,
          it.servico.nbs || null, it.servico.iss_aliquota ?? null]).catch(() => {});
    } else if (it.tipo !== 'servico') {
      await consulta(
        `UPDATE produto SET ncm = COALESCE($3, ncm), cest = COALESCE($4, cest), origem = COALESCE($5, origem), unidade = COALESCE($6, unidade),
                gtin = COALESCE($7, gtin) WHERE casa_id = $1 AND id = $2`,
        [casaId, it.produto_id, ncmValido(it.ncm) ? digitos(it.ncm) : null, cestValido(it.cest) ? digitos(it.cest) : null,
          Number.isInteger(Number(it.origem)) ? Number(it.origem) : null, UNIDADES.includes(it.unidade) ? it.unidade : null,
          gtinValido(it.gtin) ? digitos(it.gtin) : null]).catch(() => {});
    }
  }
}

/** Lê o formulário da nota em digitação para o formato `dados`. */
export function dadosDoFormulario(campos, anterior) {
  const um = (k) => String(campos.get(k) ?? '').replace(/\s+/g, ' ').trim();
  const d0 = anterior.destinatario ?? {};
  const cid = confereCidade(um('municipio'), um('uf'));
  const destinatario = {
    nome: um('dest_nome').slice(0, 120) || null,
    documento: digitos(um('dest_documento')) || null,
    ie: inscricaoEstadual(um('dest_ie')) || null,
    email: um('dest_email').toLowerCase().slice(0, 120) || null,
    telefone: d0.telefone ?? null,
    logradouro: um('dest_logradouro').slice(0, 120) || null,
    numero: um('dest_numero').slice(0, 20) || null,
    complemento: um('dest_complemento').slice(0, 60) || null,
    bairro: um('dest_bairro').slice(0, 60) || null,
    cep: digitos(um('dest_cep')) || null,
    municipio: cid.erro ? (um('municipio') || null) : cid.cidade,
    uf: cid.erro ? (um('uf') || null) : cid.uf,
  };
  const itens = (anterior.itens ?? []).map((it, i) => {
    const k = (c) => um(`item_${i}_${c}`);
    const q = Number(k('quantidade').replace(/\./g, '').replace(',', '.'));
    const vu = Number(k('valor_unitario').replace(/\./g, '').replace(',', '.'));
    const desc = Number((k('desconto') || '0').replace(/\./g, '').replace(',', '.'));
    const novo = {
      ...it,
      descricao: k('descricao').slice(0, 120) || it.descricao,
      quantidade: Number.isFinite(q) && q > 0 ? q : it.quantidade,
      valor_unitario: Number.isFinite(vu) && vu >= 0 ? cent(vu) : it.valor_unitario,
      desconto: Number.isFinite(desc) && desc >= 0 ? cent(desc) : it.desconto,
    };
    if (it.tipo === 'servico') {
      const al = k('iss_aliquota').replace(',', '.');
      novo.servico = {
        ...(it.servico ?? {}),
        codigo_nacional: digitos(k('codigo_nacional')) || null,
        item_lista: itemLista(k('item_lista')) ?? (k('item_lista') || null),
        codigo_municipal: k('codigo_municipal') || null,
        nbs: digitos(k('nbs')) || null,
        iss_aliquota: al === '' ? null : Number(al),
      };
    } else {
      Object.assign(novo, {
        ncm: digitos(k('ncm')) || null, cest: digitos(k('cest')) || null, gtin: digitos(k('gtin')) || null,
        unidade: UNIDADES.includes(k('unidade').toUpperCase()) ? k('unidade').toUpperCase() : it.unidade ?? 'UN',
        origem: /^[0-8]$/.test(k('origem')) ? Number(k('origem')) : it.origem ?? 0,
        cfop: /^[1235-7][0-9]{3}$/.test(k('cfop')) ? k('cfop') : null,
      });
    }
    return novo;
  });
  const servico = anterior.servico ? {
    ...anterior.servico,
    discriminacao: um('servico_discriminacao').slice(0, 1000) || null,
    iss_retido: sim(campos.get('servico_iss_retido')),
    iss_aliquota: um('servico_iss_aliquota') === '' ? null : Number(um('servico_iss_aliquota').replace(',', '.')),
  } : null;
  return { ...anterior, destinatario, itens, servico, observacoes: um('observacoes').slice(0, 1000) || null };
}

/** As pendências de uma nota agora (com a configuração e a natureza atuais). */
export async function pendenciasDa(casaId, n) {
  const cfg = await configDaCasa(casaId);
  const natureza = n.natureza_id ? await naturezaDaCasa(casaId, n.natureza_id) : null;
  return pendencias({ modelo: n.modelo, config: cfg, dados: { ...n.dados, valorTotal: n.valor_total }, natureza, conectado: conectada(cfg) || emiteDireto(n, cfg),
    documentoEmitente: cfg?.documento });
}

// ------------------------------------------------------------ cota

/** Quantas notas de produção a empresa já emitiu no mês (autorizadas, canceladas e em processamento). */
export async function usoDoMes(casaId, hoje) {
  const r = await consulta(
    `SELECT count(*) AS n FROM nota_fiscal WHERE casa_id = $1 AND ambiente = 'producao' AND status IN ('processando', 'autorizada', 'cancelada')
        AND date_trunc('month', COALESCE(emitida_em, atualizado_em) AT TIME ZONE 'America/Sao_Paulo') = date_trunc('month', $2::date)`,
    [casaId, hoje]);
  return Number(r.rows[0].n);
}

// ------------------------------------------------------------ emissão

/**
 * Emite. Devolve { ok, status } ou { erro, pendencias }.
 * `plano`: o plano efetivo (produção exige plano contratado e cota).
 */
export async function emite(casaId, id, { pessoaId = null, plano = null, hoje, agora = new Date() } = {}) {
  return comTrava(`nota:${id}`, async () => {
    const n = await notaDaCasa(casaId, id);
    if (!n) return { erro: 'Nota não encontrada.' };
    if (!['rascunho', 'rejeitada'].includes(n.status)) return { erro: n.status === 'processando' ? 'Esta nota já está sendo processada.' : 'Esta nota já foi emitida.' };
    const cfg = await configDaCasa(casaId);
    if (n.ambiente !== cfg.ambiente) {
      // mudou o ambiente depois do rascunho: a nota segue o ambiente atual
      await consulta('UPDATE nota_fiscal SET ambiente = $3 WHERE casa_id = $1 AND id = $2', [casaId, id, cfg.ambiente]);
      n.ambiente = cfg.ambiente;
    }
    if (n.ambiente === 'producao') {
      if (plano?.leitura) return { erro: 'Sua conta está somente leitura. Para emitir nota, contrate um plano.' };
      if (plano?.emTeste) return { erro: 'No teste grátis a nota sai só em homologação (sem valor fiscal). Contrate um plano para emitir em produção.' };
      const max = plano?.limites?.notas ?? Infinity;
      if (max !== Infinity && await usoDoMes(casaId, hoje) >= max) {
        return { erro: `O seu plano inclui ${max} notas por mês, e elas já foram usadas. Para emitir mais, mude de plano (mande _planos_).`, cota: true };
      }
    }
    const natureza = n.natureza_id ? await naturezaDaCasa(casaId, n.natureza_id) : null;
    const pend = pendencias({ modelo: n.modelo, config: cfg, dados: { ...n.dados, valorTotal: n.valor_total }, natureza, conectado: conectada(cfg) || emiteDireto(n, cfg),
      documentoEmitente: cfg.documento });
    if (pend.length) return { erro: 'Faltam dados para emitir.', pendencias: pend };

    const documento = monta({ nota: n, config: cfg, documento: cfg.documento, natureza, agora });
    const direto = emiteDireto(n, cfg);
    let p;
    try { p = direto ? await emissorDiretoDa(casaId, n.ambiente, n.modelo) : await provedorDa(casaId, n.ambiente); } catch (e) {
      return { erro: e instanceof CertificadoInvalido ? `Certificado guardado não abriu: ${e.message} Envie de novo em Notas Fiscais → Configurar.` : 'Não deu para preparar o emissor.' };
    }
    if (!p) return { erro: direto ? 'O certificado guardado não pôde ser lido. Envie de novo em Notas Fiscais → Configurar.' : 'Empresa sem conexão com o emissor neste ambiente.' };
    // só um emite: a troca de estado é condicional. Em produção, a cota é conferida
    // de novo DENTRO da mesma trava da empresa — duas notas ao mesmo tempo não passam da cota
    const maxCota = n.ambiente === 'producao' ? (plano?.limites?.notas ?? Infinity) : Infinity;
    const troca = await transacao(async (c) => {
      if (maxCota !== Infinity) {
        await c.query('SELECT pg_advisory_xact_lock(hashtext($1))', [`cota-notas:${casaId}`]);
        const usadas = Number((await c.query(
          `SELECT count(*) AS n FROM nota_fiscal WHERE casa_id = $1 AND ambiente = 'producao' AND status IN ('processando', 'autorizada', 'cancelada')
              AND date_trunc('month', COALESCE(emitida_em, atualizado_em) AT TIME ZONE 'America/Sao_Paulo') = date_trunc('month', $2::date)`, [casaId, hoje])).rows[0].n);
        if (usadas >= maxCota) return 'cota';
      }
      const u = await c.query(
        `UPDATE nota_fiscal SET status = 'processando', mensagem = NULL, erros = NULL, enviada_em = now(), atualizado_em = now(), dps_id = NULL
          WHERE casa_id = $1 AND id = $2 AND status IN ('rascunho', 'rejeitada')`, [casaId, id]);
      return u.rowCount ? 'ok' : 'ocupada';
    });
    if (troca === 'cota') return { erro: `O seu plano inclui ${maxCota} notas por mês, e elas já foram usadas. Para emitir mais, mude de plano (mande _planos_).`, cota: true };
    if (troca !== 'ok') return { erro: 'Esta nota já está sendo processada.' };
    // direto: o número da DPS é nosso; reservado e gravado ANTES de enviar
    const dps = direto && n.modelo === 'nfsen' ? await reservaDps(casaId, n, cfg.documento, cfg.codigo_municipio) : null;
    // NFC-e direta: série própria e número nosso, gravados antes do envio (a rejeitada reaproveita o dela)
    const nfce = direto && n.modelo === 'nfce' ? await reservaNfce(casaId, n, cfg) : null;
    // saiu do direto para a Focus depois de uma rejeição: o número era nosso, não vale lá
    if (!direto && n.emissor === 'sefaz') await consulta('UPDATE nota_fiscal SET emissor = NULL, numero = NULL, serie = NULL WHERE casa_id = $1 AND id = $2', [casaId, id]);

    let r;
    try {
      r = await p.emite(n.modelo, n.ref, documento, dps ? { numero: dps.numero } : nfce ? { numero: nfce.numero, idNota: n.id } : undefined);
    } catch (e) {
      const msg = e instanceof FalhaDoProvedor ? e.message : 'falha inesperada';
      await consulta(`UPDATE nota_fiscal SET mensagem = $3, atualizado_em = now() WHERE id = $1 AND casa_id = $2`,
        [id, casaId, `Sem resposta do emissor (${msg}). A situação é conferida sozinha em instantes.`]);
      await evento(casaId, id, 'emissao', false, `Envio sem resposta: ${msg}`, null, pessoaId);
      return { ok: true, status: 'processando', semResposta: true };
    }
    await evento(casaId, id, 'emissao', r.status < 400, r.status < 400 ? 'Enviada ao emissor.' : 'O emissor recusou o envio.', { status: r.status }, pessoaId);
    // NFC-e direta sem SEFAZ: saiu em CONTINGÊNCIA offline. O cupom já vale e é
    // impresso; a nota fica "processando" até ser transmitida (job de paradas).
    if (r.json?.status === 'contingencia' && r.json.xml_contingencia) {
      await consulta(`UPDATE nota_fiscal SET xml_contingencia = $3, contingencia_em = now(), chave = $4, numero = $5, serie = $6, url_consulta = $7,
              caminho_pdf = $8, mensagem = $9, atualizado_em = now() WHERE id = $1 AND casa_id = $2`,
        [id, casaId, gzipSync(Buffer.from(JSON.stringify({ contingencia: r.json.xml_contingencia, normal: r.json.xml_normal ?? null }), 'utf8')), r.json.chave_nfe, r.json.numero, r.json.serie, r.json.url, r.json.caminho_danfe, r.json.mensagem_sefaz]);
      await evento(casaId, id, 'emissao', true, 'Emitida em contingência offline (SEFAZ indisponível). Será transmitida sozinha.', null, pessoaId);
      return { ok: true, status: 'processando', contingencia: true };
    }
    if (r.status >= 400) {
      // já existe com esta ref (reenvio após queda): consulta em vez de recusar
      if (r.json?.codigo === 'already_processed' || r.json?.codigo === 'pending_operation' || /j[aá] existe/i.test(r.json?.mensagem ?? '')) {
        if (r.json?.chave_nfe) await consulta('UPDATE nota_fiscal SET chave = $3 WHERE id = $1 AND casa_id = $2 AND chave IS NULL', [id, casaId, r.json.chave_nfe]);
        const s = await sincroniza(casaId, id);
        return { ok: true, status: s.nota?.status ?? 'processando' };
      }
      const t = textoDoErro(r.json);
      await consulta(`UPDATE nota_fiscal SET status = 'rejeitada', mensagem = $3, erros = $4, atualizado_em = now() WHERE id = $1 AND casa_id = $2`,
        [id, casaId, `${t.texto}\n\n${t.original}`.slice(0, 2000), JSON.stringify(r.json?.erros ?? [])]);
      return { ok: false, status: 'rejeitada', erro: t.texto, original: t.original };
    }
    const x = await aplicaRetorno(casaId, id, r.json);
    return { ok: true, status: x.status };
  });
}

/**
 * Aplica o que o provedor disse sobre a nota. Devolve { status, mudou, antes }.
 * Guarda o XML quando autoriza e quando cancela.
 */
async function aplicaRetorno(casaId, id, j) {
  const n = await notaDaCasa(casaId, id);
  const novo = statusDoProvedor(j?.status) ?? n.status;
  const campos = {
    status_provedor: j?.status ?? null,
    numero: j?.numero ? String(j.numero) : n.numero,
    serie: j?.serie ? String(j.serie) : n.serie,
    chave: j?.chave_nfe ? digitos(j.chave_nfe) : n.chave,
    protocolo: j?.protocolo ? String(j.protocolo) : n.protocolo,
    codigo_verificacao: j?.codigo_verificacao ?? n.codigo_verificacao,
    caminho_xml: j?.caminho_xml_nota_fiscal ?? n.caminho_xml,
    caminho_pdf: j?.caminho_danfe ?? j?.url_danfse ?? n.caminho_pdf,
    url_consulta: j?.url ?? j?.qrcode_url ?? j?.url_consulta_nf ?? n.url_consulta,
    caminho_xml_cancelamento: j?.caminho_xml_cancelamento ?? n.caminho_xml_cancelamento,
  };
  let mensagem = n.mensagem;
  let erros = n.erros;
  if (novo === 'rejeitada' || novo === 'denegada') {
    const t = textoDoErro(j);
    mensagem = `${t.texto}\n\n${t.original}`.slice(0, 2000);
    erros = j?.erros ?? null;
  } else if (novo === 'autorizada' || novo === 'processando') {
    mensagem = novo === 'autorizada' ? (j?.mensagem_sefaz ?? null) : n.mensagem;
    erros = null;
  }
  const emitida = novo === 'autorizada' && !n.emitida_em ? new Date() : null;
  // autorizada sem número (não deveria): o número é obrigatório; fica processando
  const status = novo === 'autorizada' && !campos.numero ? 'processando' : novo;
  await consulta(
    `UPDATE nota_fiscal SET status = $3, status_provedor = $4, numero = $5, serie = $6, chave = $7, protocolo = $8, codigo_verificacao = $9,
            caminho_xml = $10, caminho_pdf = $11, url_consulta = $12, caminho_xml_cancelamento = $13, mensagem = $14, erros = $15,
            emitida_em = COALESCE(emitida_em, $16), cancelada_em = CASE WHEN $3 = 'cancelada' THEN COALESCE(cancelada_em, now()) ELSE cancelada_em END,
            atualizado_em = now()
      WHERE casa_id = $1 AND id = $2`,
    [casaId, id, status, campos.status_provedor, campos.numero, campos.serie, campos.chave, campos.protocolo, campos.codigo_verificacao,
      campos.caminho_xml, campos.caminho_pdf, campos.url_consulta, campos.caminho_xml_cancelamento, mensagem,
      erros ? JSON.stringify(erros) : null, emitida]);
  if (status !== n.status) {
    const txt = { autorizada: `Autorizada: nº ${campos.numero}${campos.serie ? `, série ${campos.serie}` : ''}.`, rejeitada: mensagem, denegada: mensagem,
      cancelada: 'Cancelamento homologado.', processando: 'Em processamento.' }[status];
    await evento(casaId, id, 'retorno', !['rejeitada', 'denegada'].includes(status), txt, { status_provedor: j?.status ?? null, status_sefaz: j?.status_sefaz ?? null });
  }
  // direto: o XML autorizado já veio na resposta
  if (status === 'autorizada' && j?.xml) await consulta('UPDATE nota_fiscal SET xml = $3 WHERE id = $1 AND casa_id = $2 AND xml IS NULL', [id, casaId, gzipSync(Buffer.from(j.xml, 'utf8'))]);
  if (status === 'autorizada' || status === 'cancelada') await guardaXml(casaId, id).catch(() => {});
  return { status, mudou: status !== n.status, antes: n.status };
}

/** Baixa e guarda o XML (autorização e cancelamento), comprimido. */
async function guardaXml(casaId, id) {
  const n = (await consulta('SELECT ambiente, status, dps_id, caminho_xml, caminho_xml_cancelamento, xml IS NOT NULL AS tem, xml_cancelamento IS NOT NULL AS tem_c FROM nota_fiscal WHERE id = $1 AND casa_id = $2', [id, casaId])).rows[0];
  if (!n) return;
  const p = await emissorDaNota(casaId, n).catch(() => null);
  if (!p) return;
  if (!n.tem && n.caminho_xml) {
    const a = await p.arquivo(n.caminho_xml);
    if (a?.bytes?.length) await consulta('UPDATE nota_fiscal SET xml = $3 WHERE id = $1 AND casa_id = $2', [id, casaId, gzipSync(a.bytes)]);
  }
  if (n.status === 'cancelada' && !n.tem_c && n.caminho_xml_cancelamento) {
    const a = await p.arquivo(n.caminho_xml_cancelamento);
    if (a?.bytes?.length) await consulta('UPDATE nota_fiscal SET xml_cancelamento = $3 WHERE id = $1 AND casa_id = $2', [id, casaId, gzipSync(a.bytes)]);
  }
}

/** Consulta a nota no provedor e aplica. 404 numa nota "processando" = o envio não chegou. */
export async function sincroniza(casaId, id) {
  const n = await notaDaCasa(casaId, id);
  if (!n) return { erro: 'Nota não encontrada.' };
  if (['rascunho', 'descartada'].includes(n.status)) return { nota: n, mudou: false };
  const p = await emissorDaNota(casaId, n).catch(() => null);
  if (!p) return { nota: n, mudou: false, erro: 'Empresa sem conexão com o emissor neste ambiente.' };
  // NFC-e em contingência: transmitir (não consultar — a SEFAZ ainda não a conhece)
  if (n.em_contingencia && p.sefaz) return transmiteContingencia(casaId, n, p);
  let r;
  try { r = await p.consulta(n.modelo, p.direto ? (n.chave ?? n.dps_id) : n.ref); } catch (e) {
    return { nota: n, mudou: false, erro: e instanceof FalhaDoProvedor ? e.message : 'falha na consulta' };
  }
  if (r.status === 404) {
    if (n.status === 'processando' && Date.now() - new Date(n.enviada_em ?? n.atualizado_em).getTime() > 60000) {
      await consulta(`UPDATE nota_fiscal SET status = 'rejeitada', mensagem = $3, atualizado_em = now() WHERE id = $1 AND casa_id = $2 AND status = 'processando'`,
        [id, casaId, 'O envio não chegou ao emissor. Nada foi emitido — emita de novo.']);
      await evento(casaId, id, 'retorno', false, 'O emissor não recebeu a nota.');
      return { nota: await notaDaCasa(casaId, id), mudou: true, antes: 'processando' };
    }
    return { nota: n, mudou: false };
  }
  if (r.status >= 400) return { nota: n, mudou: false, erro: textoDoErro(r.json).texto };
  const x = await aplicaRetorno(casaId, id, r.json);
  return { nota: await notaDaCasa(casaId, id), mudou: x.mudou, antes: x.antes };
}

/**
 * Transmite a NFC-e que saiu em contingência. Autorizada: vira a nota normal
 * (o XML de contingência sai). Duplicidade (204/539): a SEFAZ JÁ tinha a mesma
 * nota pela emissão normal (a resposta se perdeu na rede) — vale a online, com a
 * chave de tpEmis 1, e a de contingência é descartada. Rejeitada: a nota fica
 * rejeitada para corrigir (o cupom impresso precisa ser substituído).
 */
async function transmiteContingencia(casaId, n, p) {
  const x = (await consulta('SELECT xml_contingencia FROM nota_fiscal WHERE id = $1 AND casa_id = $2', [n.id, casaId])).rows[0];
  if (!x?.xml_contingencia) return { nota: n, mudou: false };
  const guardado = JSON.parse(gunzipSync(x.xml_contingencia).toString('utf8'));
  const xml = guardado.contingencia;
  let r;
  try { r = await p.transmiteContingencia(xml); } catch (e) {
    return { nota: n, mudou: false, erro: e instanceof FalhaDoProvedor ? e.message : 'falha na transmissão' };
  }
  const limpa = () => consulta('UPDATE nota_fiscal SET xml_contingencia = NULL WHERE id = $1 AND casa_id = $2', [n.id, casaId]);
  if (r.json?.status === 'autorizado') {
    await limpa();
    await evento(casaId, n.id, 'retorno', true, 'Contingência transmitida e autorizada.');
    const a = await aplicaRetorno(casaId, n.id, r.json);
    return { nota: await notaDaCasa(casaId, n.id), mudou: a.mudou, antes: a.antes };
  }
  if (r.json?.codigo === 'already_processed') {
    const online = chaveOnline(n.chave);
    const c = await p.consulta(n.modelo, online).catch(() => null);
    if (c?.json?.status === 'autorizado') {
      await limpa();
      await consulta(`UPDATE nota_fiscal SET chave = $3, url_consulta = $4 WHERE id = $1 AND casa_id = $2`, [n.id, casaId, online, guardado.normal?.match(/<qrCode>([^<]+)<\/qrCode>/)?.[1] ?? null]);
      // o XML da nota online: a que nós assinamos (guardada junto) + o protocolo da consulta
      if (guardado.normal && c.json.prot) c.json.xml = nfeProc(guardado.normal, c.json.prot);
      await evento(casaId, n.id, 'retorno', true, 'A SEFAZ já tinha esta nota pela emissão normal (a resposta tinha se perdido). Vale a nota online; a de contingência foi descartada.');
      const a = await aplicaRetorno(casaId, n.id, c.json);
      return { nota: await notaDaCasa(casaId, n.id), mudou: a.mudou, antes: a.antes };
    }
  }
  if (r.status >= 400) {
    const t = textoDoErro(r.json);
    await limpa();
    await consulta(`UPDATE nota_fiscal SET status = 'rejeitada', mensagem = $3, erros = $4, atualizado_em = now() WHERE id = $1 AND casa_id = $2`,
      [n.id, casaId, `Contingência recusada pela SEFAZ: ${t.texto}\n\n${t.original}`.slice(0, 2000), JSON.stringify(r.json?.erros ?? [])]);
    await evento(casaId, n.id, 'retorno', false, `Contingência recusada: ${t.original}`);
    return { nota: await notaDaCasa(casaId, n.id), mudou: true, antes: n.status };
  }
  return { nota: n, mudou: false };
}

/** A chave da emissão normal (tpEmis 1) da mesma nota que saiu em contingência (tpEmis 9). */
function chaveOnline(chave) {
  const base = `${chave.slice(0, 34)}1${chave.slice(35, 43)}`;
  let soma = 0, peso = 2;
  for (let i = base.length - 1; i >= 0; i--) { soma += Number(base[i]) * peso; peso = peso === 9 ? 2 : peso + 1; }
  const resto = soma % 11;
  return base + (resto < 2 ? 0 : 11 - resto);
}

/** Webhook: a ref diz qual nota; o dado vem da CONSULTA, não do corpo do aviso. */
export async function notaPorRef(ref) {
  if (!/^[A-Za-z0-9]{8,50}$/.test(String(ref ?? ''))) return null;
  return (await consulta('SELECT id, casa_id FROM nota_fiscal WHERE ref = $1', [ref])).rows[0] ?? null;
}

/** As notas paradas em "processando" — para a conferência periódica. */
export async function paradasEmProcessamento(limite = 10) {
  return (await consulta(
    `SELECT id, casa_id FROM nota_fiscal WHERE status = 'processando' AND atualizado_em < now() - interval '20 seconds'
      ORDER BY atualizado_em LIMIT $1`, [limite])).rows;
}

/** Marca que o dono já foi avisado desta mudança (um aviso só, mesmo com webhook repetido). */
export async function marcaAvisado(casaId, id) {
  return (await consulta('UPDATE nota_fiscal SET avisado_em = now() WHERE id = $1 AND casa_id = $2 AND avisado_em IS NULL', [id, casaId])).rowCount > 0;
}

// ------------------------------------------------------------ depois de autorizada

/** A hora da autorização no protocolo da SEFAZ (dhRecbto do nfeProc guardado), ou null. */
export async function autorizadaNaSefazEm(casaId, id) {
  const x = (await consulta('SELECT xml FROM nota_fiscal WHERE id = $1 AND casa_id = $2', [id, casaId])).rows[0]?.xml;
  if (!x) return null;
  let xml;
  try { xml = gunzipSync(x).toString('utf8'); } catch { return null; }
  const prot = xml.slice(xml.indexOf('<protNFe'));
  const m = prot.match(/<dhRecbto>([^<]+)<\/dhRecbto>/);
  const t = m ? Date.parse(m[1]) : NaN;
  return Number.isFinite(t) ? new Date(t) : null;
}

export async function cancela(casaId, id, justificativa, { pessoaId = null, agora = new Date() } = {}) {
  const j = validaJustificativa(justificativa);
  if (j.erro) return { erro: j.erro };
  return comTrava(`nota:${id}`, async () => {
    const n = await notaDaCasa(casaId, id);
    if (!n) return { erro: 'Nota não encontrada.' };
    if (n.em_contingencia) return { erro: 'Esta NFC-e saiu em contingência e ainda não foi transmitida. Assim que a SEFAZ autorizar (em minutos), dá para cancelar.' };
    // o prazo conta da hora da AUTORIZAÇÃO na SEFAZ (dhRecbto do protocolo), não
    // de quando o nosso servidor ficou sabendo — o aviso do provedor ou a
    // contingência transmitida depois chegam minutos (ou horas) mais tarde
    const prazo = prazoDeCancelamento({ ...n, emitida_em: (await autorizadaNaSefazEm(casaId, n.id)) ?? n.emitida_em }, agora);
    if (!prazo.pode) return { erro: prazo.texto };
    const p = await emissorDaNota(casaId, n).catch(() => null);
    if (!p) return { erro: 'Empresa sem conexão com o emissor.' };
    let r;
    try { r = await p.cancela(n.modelo, p.direto ? n.chave : n.ref, j.texto, { protocolo: n.protocolo }); } catch (e) { return { erro: `Sem resposta do emissor: ${e.message}. Tente de novo.` }; }
    if (r.status >= 400 || (r.json?.status && r.json.status !== 'cancelado')) {
      const t = textoDoErro(r.json);
      await evento(casaId, id, 'cancelamento', false, `${t.texto} (${t.original})`, null, pessoaId);
      return { erro: `O cancelamento não foi aceito: ${t.original}` };
    }
    await consulta('UPDATE nota_fiscal SET justificativa = $3 WHERE id = $1 AND casa_id = $2', [id, casaId, j.texto]);
    await evento(casaId, id, 'cancelamento', true, `Cancelada: ${j.texto}`, null, pessoaId);
    // direto: o XML do evento vem na resposta (não há onde baixar depois)
    if (r.json?.xml_cancelamento) await consulta('UPDATE nota_fiscal SET xml_cancelamento = $3 WHERE id = $1 AND casa_id = $2', [id, casaId, gzipSync(Buffer.from(r.json.xml_cancelamento, 'utf8'))]);
    await aplicaRetorno(casaId, id, { ...r.json, status: 'cancelado' });
    return { ok: true, aviso: prazo.aviso ?? null };
  });
}

export async function cartaDeCorrecao(casaId, id, correcao, { pessoaId = null } = {}) {
  const c = validaCorrecao(correcao);
  if (c.erro) return { erro: c.erro };
  const n = await notaDaCasa(casaId, id);
  if (!n) return { erro: 'Nota não encontrada.' };
  if (n.modelo !== 'nfe') return { erro: 'Carta de correção só existe para NF-e.' };
  if (n.status !== 'autorizada') return { erro: 'Só nota autorizada recebe carta de correção.' };
  if (n.cce_sequencia >= 20) return { erro: 'Esta nota já tem 20 cartas de correção, o máximo permitido.' };
  const p = await provedorDa(casaId, n.ambiente);
  let r;
  try { r = await p.cartaCorrecao(n.ref, c.texto); } catch (e) { return { erro: `Sem resposta do emissor: ${e.message}.` }; }
  if (r.status >= 400 || (r.json?.status && r.json.status !== 'autorizado')) {
    const t = textoDoErro(r.json);
    await evento(casaId, id, 'cce', false, t.original, null, pessoaId);
    return { erro: `A carta de correção não foi aceita: ${t.original}` };
  }
  await consulta('UPDATE nota_fiscal SET cce_sequencia = cce_sequencia + 1, atualizado_em = now() WHERE id = $1 AND casa_id = $2', [id, casaId]);
  await evento(casaId, id, 'cce', true, `Carta de correção nº ${n.cce_sequencia + 1}: ${c.texto}`,
    { caminho_xml: r.json?.caminho_xml_carta_correcao ?? null, caminho_pdf: r.json?.caminho_pdf_carta_correcao ?? null }, pessoaId);
  return { ok: true, sequencia: n.cce_sequencia + 1 };
}

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
export async function enviaPorEmail(casaId, id, texto, { pessoaId = null } = {}) {
  const emails = [...new Set(String(texto ?? '').split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean))];
  if (!emails.length || emails.some((e) => !EMAIL.test(e))) return { erro: 'Confira os e-mails (separe com vírgula).' };
  if (emails.length > 10) return { erro: 'No máximo 10 e-mails por vez.' };
  const n = await notaDaCasa(casaId, id);
  if (!n || n.status !== 'autorizada') return { erro: 'Só nota autorizada pode ser enviada.' };
  const p = await emissorDaNota(casaId, n).catch(() => null);
  let r;
  try { r = await p.email(n.modelo, n.ref, emails); } catch (e) { return { erro: `Sem resposta do emissor: ${e.message}.` }; }
  if (r.status >= 400) return { erro: `O envio não foi aceito: ${textoDoErro(r.json).original}` };
  await evento(casaId, id, 'email', true, `Enviada por e-mail para ${emails.join(', ')}.`, null, pessoaId);
  return { ok: true, emails };
}

export async function inutiliza(casaId, entrada, { pessoaId = null } = {}) {
  const modelo = entrada.modelo === 'nfce' ? 'nfce' : 'nfe';
  const serie = Number(entrada.serie), ini = Number(entrada.numero_inicial), fim = Number(entrada.numero_final || entrada.numero_inicial);
  if (!Number.isInteger(serie) || serie < 0 || serie > 999) return { erro: 'Série inválida.' };
  if (!Number.isInteger(ini) || ini < 1 || !Number.isInteger(fim) || fim < ini || fim - ini >= 10000) return { erro: 'Faixa de números inválida.' };
  const j = validaJustificativa(entrada.justificativa);
  if (j.erro) return { erro: j.erro };
  const cfg = await configDaCasa(casaId);
  if (!cfg?.documento || cfg.documento.length !== 14) return { erro: 'Inutilização precisa do CNPJ da empresa.' };
  // número já usado por nota desta empresa não pode ser inutilizado — nem o da
  // nota em processamento ou emitida em contingência (já foi entregue ao cliente
  // e vai ser transmitida: inutilizar o número dela a deixaria sem valor)
  const usada = (await consulta(
    `SELECT numero, status, xml_contingencia IS NOT NULL AS contingencia FROM nota_fiscal WHERE casa_id = $1 AND modelo = $2 AND ambiente = $3 AND COALESCE(serie, '1') = $4
        AND numero ~ '^[0-9]+$' AND numero::bigint BETWEEN $5 AND $6 AND status IN ('autorizada', 'cancelada', 'denegada', 'processando') LIMIT 1`,
    [casaId, modelo, cfg.ambiente, String(serie), ini, fim])).rows[0];
  if (usada?.contingencia) return { erro: `O número ${usada.numero} é de uma NFC-e emitida em contingência que ainda vai ser transmitida. Não dá para inutilizar.` };
  if (usada?.status === 'processando') return { erro: `O número ${usada.numero} é de uma nota em processamento na SEFAZ. Espere a resposta antes de inutilizar.` };
  if (usada) return { erro: `O número ${usada.numero} já é de uma nota emitida. Inutilização é só para número que foi pulado.` };
  const p = await provedorDa(casaId, cfg.ambiente);
  if (!p) return { erro: 'Empresa sem conexão com o emissor.' };
  let r;
  try { r = await p.inutiliza(modelo, { cnpj: cfg.documento, serie: String(serie), numero_inicial: String(ini), numero_final: String(fim), justificativa: j.texto }); }
  catch (e) { return { erro: `Sem resposta do emissor: ${e.message}.` }; }
  const ok = r.status < 400 && r.json?.status === 'autorizado';
  await consulta(
    `INSERT INTO nota_inutilizacao (casa_id, modelo, ambiente, serie, numero_inicial, numero_final, justificativa, sucesso, protocolo, mensagem, pessoa_id)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
    [casaId, modelo, cfg.ambiente, serie, ini, fim, j.texto, ok, r.json?.protocolo_sefaz ? String(r.json.protocolo_sefaz) : null,
      String(r.json?.mensagem_sefaz ?? r.json?.mensagem ?? '').slice(0, 500) || null, pessoaId]);
  return ok ? { ok: true, protocolo: r.json.protocolo_sefaz } : { erro: `A SEFAZ não aceitou: ${textoDoErro(r.json).original}` };
}

export async function inutilizacoesDaCasa(casaId) {
  return (await consulta('SELECT * FROM nota_inutilizacao WHERE casa_id = $1 ORDER BY criado_em DESC LIMIT 50', [casaId])).rows;
}

/** Descarta a nota em digitação (ou rejeitada que não vai mais sair). Não apaga: fica no histórico. */
export async function descarta(casaId, id, { pessoaId = null } = {}) {
  const r = await consulta(`UPDATE nota_fiscal SET status = 'descartada', atualizado_em = now() WHERE casa_id = $1 AND id = $2 AND status IN ('rascunho', 'rejeitada')`, [casaId, id]);
  if (!r.rowCount) return { erro: 'Só nota em digitação ou rejeitada pode ser descartada.' };
  await evento(casaId, id, 'descarte', true, 'Descartada.', null, pessoaId);
  return { ok: true };
}

/** Devolução: uma NF-e nova, com a natureza de devolução e a chave da nota de origem. */
export async function devolucao(casaId, id, { pessoaId = null } = {}) {
  const n = await notaDaCasa(casaId, id);
  if (!n) return { erro: 'Nota não encontrada.' };
  if (!['nfe', 'nfce'].includes(n.modelo) || n.status !== 'autorizada') return { erro: 'Devolução é feita sobre NF-e ou NFC-e autorizada.' };
  // uma devolução por nota: a segunda saía com a quantidade cheia de novo (devolvia
  // duas vezes o que foi vendido uma). A em digitação ou rejeitada se edita.
  const ja = (await consulta(
    `SELECT id, numero, status FROM nota_fiscal WHERE casa_id = $1 AND nota_origem_id = $2 AND status NOT IN ('descartada', 'cancelada', 'denegada') LIMIT 1`, [casaId, n.id])).rows[0];
  if (ja) return { erro: ja.status === 'autorizada' ? `Esta nota já tem a NF-e de devolução nº ${ja.numero}.` : 'Esta nota já tem uma NF-e de devolução em andamento. Abra e termine a que existe.', jaExiste: ja.id };
  const nat = (await consulta('SELECT id FROM natureza_operacao WHERE casa_id = $1 AND finalidade = 4 AND ativa ORDER BY padrao DESC, nome LIMIT 1', [casaId])).rows[0];
  if (!nat) return { erro: 'Crie uma natureza de operação de devolução (finalidade Devolução) antes.' };
  const cfg = await configDaCasa(casaId);
  const dados = { ...n.dados, origem: 'site', pagamento: { meio: 'outros', a_prazo: false, parcelas: [] },
    referencia: { chave: n.chave, modelo: n.modelo, numero: n.numero }, observacoes: `Devolução referente à ${MODELOS[n.modelo].nome} nº ${n.numero}.` };
  return criaNota(casaId, { modelo: 'nfe', ambiente: cfg.ambiente, vendaId: n.venda_id, clienteId: n.cliente_id, naturezaId: nat.id, notaOrigemId: n.id, dados, pessoaId });
}

// ------------------------------------------------------------ listas

/** Lista do mês (ou filtrada), com totais. */
export async function listaNotas(casaId, { mes, status = null, modelo = null } = {}) {
  const r = await consulta(
    `SELECT ${COLUNAS_NOTA} FROM nota_fiscal n LEFT JOIN venda v ON v.id = n.venda_id LEFT JOIN nota_fiscal o ON o.id = n.nota_origem_id
      WHERE n.casa_id = $1 AND to_char(n.criado_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') = $2
        AND ($3::text IS NULL OR n.status = $3) AND ($4::text IS NULL OR n.modelo = $4) AND n.status <> 'descartada'
      ORDER BY n.criado_em DESC LIMIT 500`, [casaId, mes, status, modelo]);
  const linhas = r.rows.map(daLinha);
  const soma = (f) => cent(linhas.filter(f).reduce((s, n) => s + n.valor_total, 0));
  return {
    linhas,
    total: {
      autorizadas: linhas.filter((n) => n.status === 'autorizada').length,
      valorAutorizado: soma((n) => n.status === 'autorizada'),
      pendentes: linhas.filter((n) => ['rascunho', 'rejeitada', 'processando'].includes(n.status)).length,
      canceladas: linhas.filter((n) => n.status === 'cancelada').length,
    },
  };
}

/** A situação fiscal de cada venda (para a lista de vendas). */
export async function notasDasVendas(casaId, vendaIds) {
  if (!vendaIds.length) return {};
  const r = await consulta(
    `SELECT DISTINCT ON (venda_id) venda_id, id, modelo, status, numero FROM nota_fiscal
      WHERE casa_id = $1 AND venda_id = ANY($2::uuid[]) AND nota_origem_id IS NULL AND status <> 'descartada'
      ORDER BY venda_id, CASE status WHEN 'autorizada' THEN 0 WHEN 'processando' THEN 1 WHEN 'rascunho' THEN 2 WHEN 'rejeitada' THEN 3 ELSE 4 END, criado_em DESC`,
    [casaId, vendaIds]);
  return Object.fromEntries(r.rows.map((x) => [x.venda_id, x]));
}

/** A última venda (ou a de número N) — para "emitir nota" no WhatsApp. */
export async function vendaParaNota(casaId, numero = null) {
  const r = await consulta(
    `SELECT id, numero, total FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND ($2::int IS NULL OR numero = $2)
      ORDER BY criado_em DESC LIMIT 1`, [casaId, numero]);
  return r.rows[0] ? { ...r.rows[0], total: Number(r.rows[0].total) } : null;
}

// ------------------------------------------------------------ arquivos e links

/** PDF (DANFE/DANFSe) ou XML da nota. O XML sai do banco quando já foi guardado. */
export async function arquivoDaNota(casaId, id, tipo) {
  const n = (await consulta(`SELECT ambiente, status, modelo, chave, dps_id, numero, caminho_pdf, caminho_xml, xml, emissor, xml_contingencia, protocolo, emitida_em
      FROM nota_fiscal WHERE id = $1 AND casa_id = $2`, [id, casaId])).rows[0];
  // a NFC-e em contingência já vale como documento: o cupom imprime antes da transmissão
  const contingencia = n?.emissor === 'sefaz' && n.xml_contingencia && n.status === 'processando';
  if (!n || (!['autorizada', 'cancelada'].includes(n.status) && !contingencia)) return null;
  // o número vem do provedor: vai para um cabeçalho HTTP, então só letras e números
  const nome = `${MODELOS[n.modelo].nome.replace(/[^A-Za-z]/g, '')}-${String(n.numero).replace(/[^0-9A-Za-z]/g, '')}`;
  if (tipo === 'xml' && n.xml) return { bytes: gunzipSync(n.xml), tipo: 'application/xml', nome: `${nome}.xml` };
  // NFC-e direta: o cupom (DANFE NFC-e) é montado aqui, do XML guardado
  if (n.emissor === 'sefaz' && tipo !== 'xml') {
    const xml = contingencia ? JSON.parse(gunzipSync(n.xml_contingencia).toString('utf8')).contingencia : n.xml ? gunzipSync(n.xml).toString('utf8') : null;
    if (!xml) return null;
    return { bytes: Buffer.from(danfce(xml, { contingencia, cancelada: n.status === 'cancelada' }), 'utf8'), tipo: 'text/html; charset=utf-8', nome: `${nome}.html` };
  }
  const p = await emissorDaNota(casaId, n).catch(() => null);
  if (!p) return null;
  const a = await p.arquivo(tipo === 'xml' ? n.caminho_xml : n.caminho_pdf);
  if (!a) return null;
  const html = /html/i.test(a.tipo);
  return { bytes: a.bytes, tipo: tipo === 'xml' ? 'application/xml' : html ? 'text/html; charset=utf-8' : 'application/pdf', nome: `${nome}.${tipo === 'xml' ? 'xml' : html ? 'html' : 'pdf'}` };
}

/** Link para o cliente baixar a nota (90 dias). */
export async function linkDaNota(casaId, id) {
  const n = await notaDaCasa(casaId, id);
  if (!n || n.status !== 'autorizada') return null;
  return geraLink(casaId, 'nota', id, 90);
}
export async function abreLinkDaNota(token) {
  const x = await abreLink(token, 'nota');
  if (!x) return null;
  const n = await notaDaCasa(x.casaId, x.alvoId);
  return n && ['autorizada', 'cancelada'].includes(n.status) ? n : null;
}

// ------------------------------------------------------------ contador

const csv = (v) => { const s = String(v ?? ''); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/** O pacote do mês: todos os XMLs (autorizados e cancelamentos) e o resumo. */
export async function pacoteDoContador(casaId, mes) {
  const { arquivos, quantas } = await arquivosDasNotas(casaId, mes);
  return { zip: zip(arquivos), quantas };
}

/** Os XMLs autorizados e cancelados do mês (produção) e o resumo em CSV — o pacote do contador usa os mesmos. */
export async function arquivosDasNotas(casaId, mes) {
  const r = await consulta(
    `SELECT id, modelo, ambiente, status, numero, serie, chave, valor_total, emitida_em, cancelada_em, xml, xml_cancelamento, dados->'destinatario' AS dest
       FROM nota_fiscal WHERE casa_id = $1 AND status IN ('autorizada', 'cancelada') AND ambiente = 'producao'
        AND to_char(emitida_em AT TIME ZONE 'America/Sao_Paulo', 'YYYY-MM') = $2 ORDER BY emitida_em`, [casaId, mes]);
  const arquivos = [];
  const linhas = [['Modelo', 'Número', 'Série', 'Emissão', 'Situação', 'Cliente', 'CPF/CNPJ', 'Valor', 'Chave'].join(';')];
  for (const n of r.rows) {
    const pasta = MODELOS[n.modelo].nome.replace(/[^A-Za-z]/g, '');
    let xml = n.xml ? gunzipSync(n.xml) : null;
    if (!xml) { await guardaXml(casaId, n.id).catch(() => {}); const y = (await consulta('SELECT xml FROM nota_fiscal WHERE id = $1', [n.id])).rows[0]; xml = y?.xml ? gunzipSync(y.xml) : null; }
    if (xml) arquivos.push({ nome: `${pasta}/${n.chave || n.numero}.xml`, dados: xml });
    if (n.xml_cancelamento) arquivos.push({ nome: `${pasta}/${n.chave || n.numero}-cancelamento.xml`, dados: gunzipSync(n.xml_cancelamento) });
    linhas.push([MODELOS[n.modelo].nome, n.numero, n.serie ?? '', new Date(n.emitida_em).toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }), n.status,
      n.dest?.nome ?? '', n.dest?.documento ?? '', String(Number(n.valor_total).toFixed(2)).replace('.', ','), n.chave ?? ''].map(csv).join(';'));
  }
  arquivos.push({ nome: `resumo-${mes}.csv`, dados: `﻿${linhas.join('\r\n')}\r\n` });
  return { arquivos, quantas: r.rowCount };
}

export { simples };
