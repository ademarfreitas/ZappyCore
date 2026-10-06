/**
 * Foto ou PDF → o que aquilo é e os números que importam.
 *
 * Nota fiscal, cupom, boleto, comprovante de Pix, fatura de cartão: o Claude
 * olha o documento e devolve um JSON no formato do esquema abaixo (saída
 * estruturada — não há texto livre para interpretar). Quem decide o que
 * gravar é registro-leitura.js, em código, a partir desse JSON.
 *
 * O que NUNCA sai daqui: número de cartão, CPF, chave Pix, código de barras,
 * endereço. O esquema simplesmente não tem campo para isso — o que não é
 * pedido não volta, e o que não volta não é gravado.
 *
 * Custo: uma foto de cupom é ~2 mil tokens de entrada; uma fatura em PDF,
 * ~3 mil por página. O modelo é configurável (MODELO_LEITURA) — ver README.
 */
import Anthropic from '@anthropic-ai/sdk';
import { z } from 'zod';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';

// O modelo principal (o que decide quando há dúvida) e o modelo rápido, que lê
// primeiro. Cupom, comprovante de Pix e boleto quase sempre se resolvem no
// rápido, por uma fração do custo; o principal só entra quando a leitura do
// rápido vem incompleta ou incoerente (precisaDoPrincipal). MODELO_LEITURA_RAPIDA
// = "nenhum" desliga a cascata (tudo no principal).
export const MODELO = process.env.MODELO_LEITURA ?? 'claude-opus-5-5';
export const MODELO_RAPIDO = process.env.MODELO_LEITURA_RAPIDA ?? 'claude-haiku-4-5';
// preço por milhão de tokens (US$, entrada/saída) — para gravar o uso no preço do principal
const PRECO = { 'claude-opus-5-5': [4, 20], 'claude-opus-5': [5, 25], 'claude-sonnet-5-5': [2, 10], 'claude-haiku-4-5': [1, 5] };
// modelos que aceitam effort e o fallback do servidor
const COM_EFFORT = new Set(['claude-opus-5-5', 'claude-opus-5', 'claude-sonnet-5-5']);

export const NATUREZAS = ['compra', 'venda', 'fatura_cartao', 'boleto', 'pix_enviado', 'pix_recebido', 'nao_financeiro', 'ilegivel'];
export const CATEGORIAS_NEGOCIO = ['mercadoria', 'servico_terceiro', 'pessoal_neg', 'estrutura', 'impostos', 'transporte_neg', 'marketing', 'outros_neg'];

const Item = z.object({
  data: z.string().nullable().describe('data da compra, AAAA-MM-DD'),
  descricao: z.string().describe('estabelecimento ou o que foi comprado, curto (até 40 letras)'),
  valor: z.number().describe('valor em reais, positivo'),
  tipo: z.enum(['compra', 'estorno', 'pagamento', 'encargo']).describe(
    'compra = compra comum ou parcela de compra; estorno = crédito/devolução; pagamento = pagamento da fatura anterior; encargo = juros, multa, IOF, anuidade, tarifa'),
  parcela: z.string().nullable().describe('ex.: "3/10" quando a linha é parcela'),
  categoria: z.enum(CATEGORIAS_NEGOCIO),
});

export const Leitura = z.object({
  natureza: z.enum(NATUREZAS),
  outraParte: z.string().nullable().describe(
    'compra: a loja; venda: o cliente; boleto: o beneficiário; pix_enviado: quem recebeu; pix_recebido: quem pagou; fatura_cartao: o banco/emissor'),
  valorTotal: z.number().nullable().describe('valor total em reais (fatura: total da fatura)'),
  data: z.string().nullable().describe('data de emissão, da compra ou do pagamento, AAAA-MM-DD'),
  vencimento: z.string().nullable().describe('boleto e fatura: data de vencimento, AAAA-MM-DD'),
  descricao: z.string().nullable().describe('o que foi, em até 40 letras — sem nomes de pessoas nem números de documento'),
  categoria: z.enum(CATEGORIAS_NEGOCIO).nullable(),
  itens: z.array(Item).describe('só para fatura_cartao: cada lançamento da fatura; vazio nos demais'),
});

const INSTRUCOES = `Você lê documentos financeiros brasileiros enviados por microempresários e autônomos pelo WhatsApp e devolve só os dados pedidos no esquema.

Natureza:
- compra: nota fiscal, cupom fiscal, NFC-e, recibo ou nota de serviço em que o negócio do usuário é quem COMPROU.
- venda: nota fiscal ou recibo emitido PELO negócio do usuário para um cliente (o emitente é o próprio negócio).
- fatura_cartao: fatura/extrato de cartão de crédito.
- boleto: boleto bancário ou conta a pagar (luz, água, internet, aluguel) ainda não paga.
- pix_enviado / pix_recebido: comprovante de Pix, TED ou transferência — enviado pelo usuário, ou recebido por ele. Comprovante de pagamento de boleto conta como pix_enviado.
- nao_financeiro: a imagem não é documento financeiro.
- ilegivel: é documento financeiro, mas não dá para ler valor com segurança.

Regras:
- Valores em reais, número com ponto decimal (1234.56). Nunca invente: se não dá para ler, use null (ou ilegivel se for o valor principal).
- Datas em AAAA-MM-DD. Quando o documento omite o ano (comum em fatura), deduza pela data do documento e pela data de hoje informada.
- Categorias: mercadoria (mercadoria para revenda e insumo), servico_terceiro, pessoal_neg (salário, pró-labore), estrutura (aluguel, luz, água, internet, telefone, manutenção), impostos (impostos, taxas, tarifas, juros, multa, anuidade), transporte_neg (combustível, frete, aplicativo de transporte), marketing, outros_neg.
- Fatura de cartão: liste TODOS os lançamentos da fatura em itens, inclusive de todas as páginas. Parcela de compra antiga entra como compra com o campo parcela preenchido e o valor DA PARCELA. valorTotal é o total a pagar da fatura.
- Não copie número de cartão, CPF, CNPJ, chave Pix, código de barras, linha digitável nem endereço para nenhum campo.`;

let cliente = null;
const api = () => (cliente ??= new Anthropic());

export const temLeitura = () => !!process.env.ANTHROPIC_API_KEY;

/** O bloco do documento como a API espera. */
export function blocoDoArquivo({ dados, mime }) {
  const data = dados.toString('base64');
  if (mime === 'application/pdf') return { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } };
  const tipo = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(mime) ? mime : 'image/jpeg';
  return { type: 'image', source: { type: 'base64', media_type: tipo, data } };
}

export class LeituraRecusada extends Error {}

/**
 * Lê o documento. `contexto`: { hoje, negocio, legenda } — o nome do negócio é
 * o que separa "nota que eu emiti" de "nota que eu recebi"; a legenda é o que
 * a pessoa escreveu junto da foto ("fatura do nubank").
 */
/**
 * A leitura do modelo rápido precisa do principal? Pura (o teste chama direto).
 * Sobe quando: ilegível; documento financeiro sem valor; valor ou data
 * absurdos; fatura sem itens ou com itens que não fecham com o total (±5%).
 */
export function precisaDoPrincipal(l) {
  if (!l || l.natureza === 'ilegivel') return 'ilegível no rápido';
  if (l.natureza === 'nao_financeiro') return null;
  if (!(l.valorTotal > 0)) return 'sem valor';
  if (l.valorTotal > 1_000_000) return 'valor fora do normal';
  const dataOk = (d) => d === null || (/^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(`${d}T12:00:00Z`)));
  if (!dataOk(l.data) || !dataOk(l.vencimento)) return 'data inválida';
  if (l.natureza === 'fatura_cartao') {
    if (!l.itens?.length) return 'fatura sem itens';
    const soma = l.itens.reduce((s, i) => s + (i.tipo === 'estorno' || i.tipo === 'pagamento' ? -i.valor : i.valor), 0);
    if (Math.abs(soma - l.valorTotal) > Math.max(1, l.valorTotal * 0.05)) return 'itens não fecham com o total';
  }
  return null;
}

/** O uso no preço do modelo principal (a conta de custo do console usa o preço do principal). */
export function usoEquivalente(uso, modelo, principal = MODELO) {
  const [pe, ps] = PRECO[modelo] ?? PRECO[principal] ?? [1, 1];
  const [qe, qs] = PRECO[principal] ?? [pe, ps];
  // soma como uso-ia.js (tokensDe): as iterações (fallback do servidor) e a entrada em cache
  const it = Array.isArray(uso?.iterations) && uso.iterations.length ? uso.iterations : [uso ?? {}];
  const ent = it.reduce((s, u) => s + (u.input_tokens ?? 0) + (u.cache_creation_input_tokens ?? 0) + (u.cache_read_input_tokens ?? 0), 0);
  const sai = it.reduce((s, u) => s + (u.output_tokens ?? 0), 0);
  return { input_tokens: Math.round(ent * (pe / qe)), output_tokens: Math.round(sai * (ps / qs)) };
}

async function pergunta(clienteApi, modelo, arquivo, pedido) {
  const comEffort = COM_EFFORT.has(modelo);
  const resposta = await clienteApi.beta.messages.parse({
    model: modelo,
    max_tokens: 16000,
    // se o classificador de segurança recusar (raro num cupom), a própria API
    // refaz no modelo recomendado em vez de devolver a recusa
    ...(comEffort ? { betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default' } : {}),
    // esforço baixo: ler um cupom não pede raciocínio longo, e pensamento é token pago
    output_config: { format: betaZodOutputFormat(Leitura), ...(comEffort ? { effort: 'low' } : {}) },
    // as instruções são iguais em toda leitura: ficam em cache (entrada repetida custa ~10%)
    system: [{ type: 'text', text: INSTRUCOES, cache_control: { type: 'ephemeral' } }],
    messages: [{ role: 'user', content: [blocoDoArquivo(arquivo), { type: 'text', text: pedido }] }],
  });
  if (resposta.stop_reason === 'refusal') throw new LeituraRecusada('recusado');
  if (!resposta.parsed_output) throw new Error(`leitura sem saída (${resposta.stop_reason})`);
  return resposta;
}

export async function leDocumento(arquivo, { hoje, negocio, legenda } = {}, clienteApi = api()) {
  const pedido = [
    `Hoje é ${hoje}.`,
    negocio ? `O negócio do usuário se chama "${negocio}".` : 'O usuário não informou o nome do negócio.',
    legenda ? `O usuário escreveu junto: "${String(legenda).slice(0, 200)}"` : '',
    'Leia o documento e preencha o esquema.',
  ].filter(Boolean).join('\n');

  // 1) o rápido lê primeiro (se ligado e diferente do principal)
  const rapido = MODELO_RAPIDO && MODELO_RAPIDO !== 'nenhum' && MODELO_RAPIDO !== MODELO ? MODELO_RAPIDO : null;
  let gasto = { input_tokens: 0, output_tokens: 0 };
  if (rapido) {
    try {
      const r = await pergunta(clienteApi, rapido, arquivo, pedido);
      gasto = usoEquivalente(r.usage, rapido);
      const motivo = precisaDoPrincipal(r.parsed_output);
      if (!motivo) return { leitura: r.parsed_output, uso: gasto, modelo: rapido, cascata: 'rapido' };
    } catch (e) {
      // recusa ou erro no rápido: o principal tenta (ele tem o fallback do servidor)
      if (!(e instanceof LeituraRecusada) && !(e instanceof Anthropic.APIError) && !/leitura sem saída/.test(e.message)) throw e;
    }
  }
  // 2) o principal decide
  const r = await pergunta(clienteApi, MODELO, arquivo, pedido);
  const u = usoEquivalente(r.usage, MODELO);
  return { leitura: r.parsed_output, uso: { input_tokens: gasto.input_tokens + u.input_tokens, output_tokens: gasto.output_tokens + u.output_tokens }, modelo: MODELO, cascata: rapido ? 'principal' : 'so-principal' };
}
