/**
 * O provedor fiscal: Focus NFe (API v2, doc.focusnfe.com.br).
 *
 * Este é o ÚNICO arquivo que sabe falar com o provedor. O resto do sistema
 * pede "emite", "consulta", "cancela" — trocar de provedor (PlugNotas,
 * NFE.io) é reescrever este arquivo, não o módulo.
 *
 * Autenticação: HTTP Basic, token como usuário e senha vazia. Cada empresa tem
 * um token por ambiente; o token PRINCIPAL da conta (FOCUS_TOKEN_PRINCIPAL)
 * só cadastra empresas — a API de empresas existe só em produção.
 *
 * Segredos: nenhum token aparece em log, erro ou resposta. O erro que sobe
 * leva status e o JSON do provedor, nunca o cabeçalho.
 */

const BASE = {
  homologacao: () => process.env.FOCUS_URL_HOMOLOGACAO || 'https://homologacao.focusnfe.com.br',
  producao: () => process.env.FOCUS_URL_PRODUCAO || 'https://api.focusnfe.com.br',
};
const TEMPO = Number(process.env.FOCUS_TEMPO_MS ?? 30000);

export class FalhaDoProvedor extends Error {
  constructor(mensagem, { status = null, corpo = null, rede = false } = {}) {
    super(mensagem);
    this.status = status;
    this.corpo = corpo;
    this.rede = rede;
  }
}

export const temToken = () => Boolean(process.env.FOCUS_TOKEN_PRINCIPAL);
const basic = (token) => `Basic ${Buffer.from(`${token}:`).toString('base64')}`;

/**
 * Uma chamada. Devolve { status, json } para 2xx e para os 4xx que a API usa
 * como resposta de negócio (400, 404, 422); lança FalhaDoProvedor para rede,
 * 401 (token), 5xx e o que não for JSON.
 */
async function chama(ambiente, token, metodo, caminho, corpo = undefined) {
  if (!token) throw new FalhaDoProvedor('sem token do provedor para este ambiente');
  const url = `${BASE[ambiente]()}/v2${caminho}`;
  let r;
  try {
    r = await fetch(url, {
      method: metodo,
      headers: { authorization: basic(token), accept: 'application/json', ...(corpo !== undefined ? { 'content-type': 'application/json' } : {}) },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(TEMPO),
    });
  } catch (e) {
    throw new FalhaDoProvedor(`provedor fora do ar ou lento (${e.name === 'TimeoutError' ? 'tempo esgotado' : e.cause?.code ?? e.name})`, { rede: true });
  }
  const texto = await r.text();
  let json = null;
  try { json = texto ? JSON.parse(texto) : {}; } catch { /* html de erro */ }
  if (r.status === 401) throw new FalhaDoProvedor('o provedor recusou o token (acesso negado)', { status: 401 });
  if (r.status >= 500 || json === null) throw new FalhaDoProvedor(`o provedor respondeu ${r.status}`, { status: r.status, corpo: json ?? texto.slice(0, 300) });
  return { status: r.status, json };
}

const q = (ref) => encodeURIComponent(ref);
/** Caminho de cada modelo na API. */
const RAIZ = { nfe: '/nfe', nfce: '/nfce', nfse: '/nfse', nfsen: '/nfsen' };

/** O cliente de UMA empresa num ambiente. */
export function provedor({ ambiente, token }) {
  const c = (m, cam, corpo) => chama(ambiente, token, m, cam, corpo);
  return {
    ambiente,
    emite: (modelo, ref, documento) => c('POST', `${RAIZ[modelo]}?ref=${q(ref)}`, documento),
    consulta: (modelo, ref) => c('GET', `${RAIZ[modelo]}/${q(ref)}${modelo === 'nfe' || modelo === 'nfce' ? '?completa=0' : ''}`),
    cancela: (modelo, ref, justificativa) => c('DELETE', `${RAIZ[modelo]}/${q(ref)}`, { justificativa }),
    cartaCorrecao: (ref, correcao) => c('POST', `/nfe/${q(ref)}/carta_correcao`, { correcao }),
    email: (modelo, ref, emails) => c('POST', `${RAIZ[modelo]}/${q(ref)}/email`, { emails }),
    inutiliza: (modelo, dados) => c('POST', `${RAIZ[modelo]}/inutilizacao`, dados),
    cnpj: (cnpj) => c('GET', `/cnpjs/${q(cnpj)}`),
    cep: (cep) => c('GET', `/ceps/${q(cep)}`),
    gatilho: (dados) => c('POST', '/hooks', dados),
    /** XML ou PDF. Caminho relativo é do provedor (com token); URL completa (S3) vai sem. */
    arquivo: async (caminho) => {
      if (!caminho) return null;
      const absoluto = /^https?:\/\//i.test(caminho);
      const url = absoluto ? caminho : `${BASE[ambiente]()}${caminho}`;
      let r;
      try {
        r = await fetch(url, { headers: absoluto ? {} : { authorization: basic(token) }, redirect: 'follow', signal: AbortSignal.timeout(TEMPO) });
      } catch (e) {
        throw new FalhaDoProvedor('não deu para baixar o arquivo do provedor', { rede: true });
      }
      if (!r.ok) throw new FalhaDoProvedor(`arquivo indisponível (${r.status})`, { status: r.status });
      return { bytes: Buffer.from(await r.arrayBuffer()), tipo: r.headers.get('content-type') ?? '' };
    },
  };
}

/**
 * Cadastro da empresa no provedor (revenda): cria ou atualiza, com certificado
 * e CSC. Sempre em produção — é onde a API de empresas existe; os tokens de
 * homologação e de produção vêm na resposta.
 */
export async function salvaEmpresa(dados, id = null) {
  const token = process.env.FOCUS_TOKEN_PRINCIPAL;
  return id ? chama('producao', token, 'PUT', `/empresas/${q(id)}`, dados) : chama('producao', token, 'POST', '/empresas', dados);
}
export async function consultaEmpresa(id) {
  return chama('producao', process.env.FOCUS_TOKEN_PRINCIPAL, 'GET', `/empresas/${q(id)}`);
}
