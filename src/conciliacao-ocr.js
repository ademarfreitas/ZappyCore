/**
 * Conciliação Inteligente via OCR de Recibos/Comprovantes
 *
 * Extrai dados de fotos de recibos brasileiros via Claude Vision,
 * valida contra schema Zod, busca candidato em movimento por valor ±R$0,50
 * e data ±2 dias, e retorna sugestão de conciliação com score de confiança.
 *
 * Fluxo: foto → Claude Vision → JSON estruturado → match em movimento → sugestão
 * Score ≥ 90: auto-concilia (se configurado). Score < 90: apresenta ao dono.
 *
 * Custo: Haiku Vision ~R$0,005/foto, Sonnet Vision ~R$0,02/foto (documentos complexos).
 * Quota: inclusa no limite de uso_ia existente.
 */
import Anthropic from '@anthropic-ai/sdk';
import { consulta, transacao } from './banco.js';
import { audita } from './auditoria.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

/** Prompt estruturado para extração de recibos brasileiros. */
const PROMPT_OCR = `Extraia os seguintes campos deste comprovante/recibo brasileiro.
Retorne APENAS um objeto JSON válido, sem texto adicional.
Se não conseguir ler algum campo, retorne null.

{
  "valor_total": number,        // valor total em reais (ex: 45.90)
  "data": string | null,        // data no formato YYYY-MM-DD
  "estabelecimento": string | null,  // nome do estabelecimento
  "cnpj": string | null,        // CNPJ se visível (apenas dígitos)
  "forma_pagamento": string | null,  // "pix", "cartao_credito", "cartao_debito", "dinheiro", "boleto"
  "itens": [                    // lista de itens se visível
    { "descricao": string, "quantidade": number, "valor_unitario": number }
  ] | null
}`;

/** Validação leve do resultado OCR (sem Zod para evitar dependência extra). */
function validaResultadoOcr(raw) {
 if (!raw || typeof raw !== 'object') return { ok: false, erro: 'Resultado inválido.' };
 if (typeof raw.valor_total !== 'number' || raw.valor_total <= 0) return { ok: false, erro: 'Valor total inválido ou não detectado.' };
 const resultado = {
 valor_total: cent(raw.valor_total),
 data: raw.data && /^\d{4}-\d{2}-\d{2}$/.test(raw.data) ? raw.data : null,
 estabelecimento: raw.estabelecimento ? String(raw.estabelecimento).trim().slice(0, 200) : null,
 cnpj: raw.cnpj ? String(raw.cnpj).replace(/\D/g, '').slice(0, 14) : null,
 forma_pagamento: raw.forma_pagamento ? String(raw.forma_pagamento).toLowerCase().trim() : null,
 itens: Array.isArray(raw.itens) ? raw.itens.filter((i) => i && typeof i.descricao === 'string').slice(0, 50) : null,
 };
 return { ok: true, resultado };
}

/**
 * Extrai dados de uma imagem de recibo via Claude Vision.
 * @param {Buffer|string} imagem - Buffer da imagem ou base64
 * @param {object} opts - { modelo: 'haiku'|'sonnet' }
 * @returns {{ ok, resultado?, erro? }}
 */
export async function extraiRecibo(imagem, opts = {}) {
 const apiKey = process.env.ANTHROPIC_API_KEY;
 if (!apiKey) return { ok: false, erro: 'ANTHROPIC_API_KEY não configurada.' };

 const modelo = opts.modelo === 'sonnet'
 ? (process.env.MODELO_ANALISTA ?? 'claude-sonnet-5-5')
 : (process.env.MODELO_LEITURA_RAPIDA ?? 'claude-haiku-4-5');

 try {
 const client = new Anthropic({ apiKey });
 const imageSource = Buffer.isBuffer(imagem)
 ? { type: 'base64', media_type: 'image/jpeg', data: imagem.toString('base64') }
 : { type: 'base64', media_type: 'image/jpeg', data: imagem };

 const response = await client.messages.create({
 model: modelo,
 max_tokens: 800,
 messages: [{
 role: 'user',
 content: [
 { type: 'image', source: imageSource },
 { type: 'text', text: PROMPT_OCR },
 ],
 }],
 });

 const texto = response.content?.find((b) => b.type === 'text')?.text;
 if (!texto) return { ok: false, erro: 'Claude não retornou texto.' };

 // Extrai JSON da resposta (pode ter texto antes/depois)
 const jsonMatch = texto.match(/\{[\s\S]*\}/);
 if (!jsonMatch) return { ok: false, erro: 'JSON não encontrado na resposta.' };

 const raw = JSON.parse(jsonMatch[0]);
 return validaResultadoOcr(raw);
 } catch (err) {
 return { ok: false, erro: `Erro na API: ${err.message}` };
 }
}

/**
 * Busca candidato de conciliação em movimento por valor e data.
 * @returns {{ score, movimento?, tipo_match }}
 */
export async function buscaCandidatoConciliacao(casaId, dadosOcr) {
 if (!dadosOcr.valor_total || dadosOcr.valor_total <= 0) return { score: 0, tipo_match: 'sem_valor' };

 const toleranciaValor = 0.50; // R$ 0,50
 const toleranciaDias = 2;

 // Busca movimentos de saída pendentes com valor próximo
 let query = `SELECT id, valor::float, data_fato::text, data_caixa::text, categoria, descricao, situacao
 FROM movimento WHERE casa_id = $1 AND tipo = 'saida' AND cancelado_em IS NULL
 AND ABS(valor - $2) <= $3`;
 const params = [casaId, dadosOcr.valor_total, toleranciaValor];

 if (dadosOcr.data) {
 query += ` AND ABS(EXTRACT(EPOCH FROM (data_fato::date - $4::date))) <= $5 * 86400`;
 params.push(dadosOcr.data, toleranciaDias);
 }

 query += ' ORDER BY data_fato DESC LIMIT 5';
 const candidatos = (await consulta(query, params)).rows;

 if (!candidatos.length) return { score: 0, tipo_match: 'sem_candidato' };

 // Calcula score para cada candidato
 let melhorScore = 0;
 let melhorCandidato = null;

 for (const c of candidatos) {
 let score = 0;
 // Match exato de valor: +50 pontos
 if (Math.abs(c.valor - dadosOcr.valor_total) < 0.01) score += 50;
 else score += 30; // valor próximo

 // Match de data: +30 pontos
 if (dadosOcr.data && c.data_fato === dadosOcr.data) score += 30;
 else if (dadosOcr.data) {
 const diffDias = Math.abs(new Date(c.data_fato).getTime() - new Date(dadosOcr.data).getTime()) / 86400000;
 if (diffDias <= 1) score += 20;
 else if (diffDias <= 2) score += 10;
 }

 // Match de estabelecimento na descrição: +15 pontos
 if (dadosOcr.estabelecimento && c.descricao &&
 c.descricao.toLowerCase().includes(dadosOcr.estabelecimento.toLowerCase().slice(0, 20))) {
 score += 15;
 }

 // Match de forma de pagamento na categoria: +5 pontos
 if (dadosOcr.forma_pagamento && c.categoria &&
 c.categoria.toLowerCase().includes(dadosOcr.forma_pagamento.slice(0, 5))) {
 score += 5;
 }

 if (score > melhorScore) {
 melhorScore = score;
 melhorCandidato = c;
 }
 }

 return {
 score: melhorScore,
 movimento: melhorCandidato,
 tipo_match: melhorScore >= 90 ? 'auto' : melhorScore >= 60 ? 'sugestao' : 'incerto',
 };
}

/**
 * Processa foto de recibo completa: OCR + match + sugestão.
 * @returns {{ ok, dados_ocr, candidato, acao_sugerida }}
 */
export async function processaFotoRecibo(casaId, imagem, opts = {}) {
 const ocr = await extraiRecibo(imagem, opts);
 if (!ocr.ok) return { ok: false, erro: ocr.erro };

 const candidato = await buscaCandidatoConciliacao(casaId, ocr.resultado);

 let acaoSugerida = 'revisar';
 if (candidato.score >= 90 && opts.autoConciliar) acaoSugerida = 'auto_conciliar';
 else if (candidato.score >= 60) acaoSugerida = 'confirmar';

 return {
 ok: true,
 dados_ocr: ocr.resultado,
 candidato: candidato.movimento,
 score: candidato.score,
 tipo_match: candidato.tipo_match,
 acao_sugerida: acaoSugerida,
 };
}

/** Texto formatado para WhatsApp com resultado da conciliação OCR. */
export function textoDaConciliacaoOcr(resultado) {
 if (!resultado.ok) return `❌ Não consegui ler o recibo: ${resultado.erro}`;
 const d = resultado.dados_ocr;
 let txt = `📸 *Recibo lido:*\n`;
 txt += `• Valor: R$ ${d.valor_total.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}\n`;
 if (d.data) txt += `• Data: ${d.data.split('-').reverse().join('/')}\n`;
 if (d.estabelecimento) txt += `• Local: ${d.estabelecimento}\n`;
 if (d.forma_pagamento) txt += `• Pagamento: ${d.forma_pagamento}\n`;

 if (resultado.score >= 90) {
 txt += `\n✅ *Match automático* (${resultado.score}%): encontrei o lançamento correspondente.`;
 } else if (resultado.score >= 60) {
 txt += `\n🔍 *Sugestão* (${resultado.score}%): pode ser o lançamento "${resultado.candidato?.descricao || '?'}". Confirma?`;
 } else {
 txt += `\n⚠️ Não encontrei um lançamento correspondente. Deseja criar um novo lançamento?`;
 }
 return txt;
}