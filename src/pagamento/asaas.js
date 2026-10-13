/**
 * O provedor de cobrança da assinatura do Zappy Core: Asaas (API v3,
 * docs.asaas.com).
 *
 * Este é o ÚNICO arquivo que sabe falar com o Asaas. O resto pede "cria o
 * cliente", "cria a assinatura", "como está a cobrança" — trocar de provedor é
 * reescrever este arquivo, não a assinatura.
 *
 * Autenticação: a chave da API no cabeçalho `access_token` (ASAAS_TOKEN).
 * Ambiente: ASAAS_AMBIENTE = sandbox (padrão) | producao. ASAAS_URL troca a
 * base (testes, com a falsa). O Asaas exige User-Agent nas contas novas.
 *
 * Segredos: a chave não aparece em log, erro nem resposta. O erro que sobe leva
 * o status e a lista de erros do provedor, nunca o cabeçalho.
 */

const BASE = { sandbox: 'https://api-sandbox.asaas.com', producao: 'https://api.asaas.com' };
const TEMPO = Number(process.env.ASAAS_TEMPO_MS ?? 20000);

export class FalhaDaCobranca extends Error {
  constructor(mensagem, { status = null, erros = null, rede = false } = {}) {
    super(mensagem);
    this.status = status;
    this.erros = erros;
    this.rede = rede;
  }
}

export const ambiente = () => (process.env.ASAAS_AMBIENTE === 'producao' ? 'producao' : 'sandbox');
export const cobrancaLigada = () => Boolean(process.env.ASAAS_TOKEN);
const base = () => process.env.ASAAS_URL || BASE[ambiente()];

/** Os ciclos daqui nos do Asaas. */
export const CICLO_DO_PROVEDOR = { mensal: 'MONTHLY', anual: 'YEARLY' };

/**
 * Uma chamada. Devolve o JSON para 2xx; 400/404 viram FalhaDaCobranca com os
 * erros do provedor (`errors[].description`, que é texto para gente); 401,
 * 5xx, rede e resposta que não é JSON também.
 */
async function chama(metodo, caminho, corpo = undefined) {
  const token = process.env.ASAAS_TOKEN;
  if (!token) throw new FalhaDaCobranca('pagamento online ainda não configurado');
  let r;
  try {
    r = await fetch(`${base()}/v3${caminho}`, {
      method: metodo,
      headers: {
        access_token: token,
        accept: 'application/json',
        'user-agent': 'ZappyCore/1.0',
        ...(corpo !== undefined ? { 'content-type': 'application/json' } : {}),
      },
      body: corpo !== undefined ? JSON.stringify(corpo) : undefined,
      signal: AbortSignal.timeout(TEMPO),
    });
  } catch (e) {
    throw new FalhaDaCobranca(`o sistema de pagamento não respondeu (${e.name === 'TimeoutError' ? 'tempo esgotado' : e.cause?.code ?? e.name})`, { rede: true });
  }
  const texto = await r.text();
  let json = null;
  try { json = texto ? JSON.parse(texto) : {}; } catch { /* html de erro */ }
  if (r.status === 401) throw new FalhaDaCobranca('o sistema de pagamento recusou a chave (acesso negado)', { status: 401 });
  if (r.status >= 200 && r.status < 300 && json !== null) return json;
  const erros = Array.isArray(json?.errors) ? json.errors.map((e) => String(e.description ?? e.code ?? '').slice(0, 200)).filter(Boolean) : null;
  throw new FalhaDaCobranca(erros?.[0] ?? `o sistema de pagamento respondeu ${r.status}`, { status: r.status, erros });
}

const q = encodeURIComponent;

export const criaCliente = (dados) => chama('POST', '/customers', dados);
export const atualizaCliente = (id, dados) => chama('PUT', `/customers/${q(id)}`, dados);
export const criaAssinatura = (dados) => chama('POST', '/subscriptions', dados);
export const assinatura = (id) => chama('GET', `/subscriptions/${q(id)}`);
export const atualizaAssinatura = (id, dados) => chama('PUT', `/subscriptions/${q(id)}`, dados);
export const removeAssinatura = (id) => chama('DELETE', `/subscriptions/${q(id)}`);
export const cobranca = (id) => chama('GET', `/payments/${q(id)}`);
/**
 * O Pix de uma cobrança em aberto: { payload (copia e cola), encodedImage, expirationDate }.
 * É o que vai no aviso do atraso — pagar sem sair da tela libera o plano na hora.
 */
export const pixDaCobranca = (id) => chama('GET', `/payments/${q(id)}/pixQrCode`);
/** Cobrança avulsa (fora da assinatura) — a diferença de quem sobe de plano no meio do período. */
export const criaCobranca = (dados) => chama('POST', '/payments', dados);
/** As cobranças da assinatura, da mais nova para a mais velha (o provedor devolve em páginas; 20 bastam). */
export async function cobrancasDaAssinatura(id) {
  const r = await chama('GET', `/subscriptions/${q(id)}/payments?limit=20`);
  return (r.data ?? []).slice().sort((a, b) => String(b.dueDate).localeCompare(String(a.dueDate)));
}

/** Status de cobrança que querem dizer "o dinheiro entrou". */
export const PAGA = new Set(['CONFIRMED', 'RECEIVED', 'RECEIVED_IN_CASH']);
/** Status que querem dizer "o dinheiro voltou" (estorno, chargeback). */
export const DEVOLVIDA = new Set(['REFUNDED', 'REFUND_REQUESTED', 'CHARGEBACK_REQUESTED', 'CHARGEBACK_DISPUTE', 'AWAITING_CHARGEBACK_REVERSAL']);
/** Dos devolvidos, os que tiram o plano: o estorno feito e a contestação aberta (pedido de estorno ainda não é dinheiro de volta). */
export const TIRA_O_PLANO = new Set(['REFUNDED', 'CHARGEBACK_REQUESTED', 'CHARGEBACK_DISPUTE', 'AWAITING_CHARGEBACK_REVERSAL']);
/** O Asaas não emite cobrança abaixo disto (R$). */
export const COBRANCA_MINIMA = 5;
