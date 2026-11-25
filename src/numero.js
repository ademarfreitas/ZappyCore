/**
 * Ler dinheiro escrito por gente.
 *
 * Isto parece trivial e não é: foi exatamente aqui que a varredura do outro
 * projeto achou os piores defeitos — "1200.50" virando 120050 e "2k" virando 2.
 * Por isso este arquivo é pequeno, isolado e tem mais teste que código.
 *
 * A regra do ponto é a que engana:
 *   "1.200"     → 1200      (ponto de milhar: 3 dígitos depois)
 *   "1200.50"   → 1200,50   (ponto decimal: 1 ou 2 dígitos depois)
 *   "1.200,50"  → 1200,50   (os dois presentes: vírgula manda)
 */

// sem "m": "3 m de tecido" é metro, e virava R$ 3 milhões
const MULTIPLICADOR = { k: 1000, mil: 1000, mi: 1e6, milhao: 1e6, milhoes: 1e6 };

const semAcento = (t) =>
  t.normalize('NFD').replace(/[̀-ͯ]/g, '');

/**
 * Extrai o primeiro valor monetário de um texto.
 * @returns {{valor:number, bruto:string, indice:number}|null}
 */
export function achaValor(texto) {
  if (!texto) return null;
  const t = semAcento(String(texto).toLowerCase());

  // número, com separadores opcionais, seguido de multiplicador opcional
  const re = /(?:r\$\s*)?(\d{1,3}(?:[.\s]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?|\d+)\s*(k|mil|mi|milhao|milhoes)?\b/g;

  let m;
  while ((m = re.exec(t)) !== null) {
    // "3x" é parcelamento, não valor; "dia 10" é data
    const depois = t.slice(m.index + m[0].length, m.index + m[0].length + 10);
    if (/^\s*x/.test(depois) && !m[2]) continue;
    // "10 vezes", "3 parcelas": também é parcelamento (antes, "em 10 vezes de 50" virava R$ 10)
    if (/^\s*(vezes|vez|parcelas?|prestac)/.test(depois) && !m[2]) continue;
    const antes = t.slice(Math.max(0, m.index - 6), m.index);
    if (/\bdia\s*$/.test(antes)) continue;

    let valor = converte(m[1], m[2]);
    if (valor === null) continue;
    // "2 mil e 300 pro João": o resto depois do "e" também é dinheiro (antes ficava 2000)
    if (m[2] === 'k' || m[2] === 'mil') {
      const resto = t.slice(m.index + m[0].length).match(/^\s+e\s+(\d{1,3})(?=\s*(?:reais|r\$)?\s*(?:$|[,.!?]|\s(?:pro|pra|para|no|na|do|da|de|em|a vista|à vista|hoje|ontem)\b))/);
      if (resto) valor = Math.round((valor + Number(resto[1])) * 100) / 100;
    }
    // "50 reais e 30 centavos", "R$ 50 e 30 centavos": os centavos ditos por
    // extenso somam ao valor (antes ficava R$ 50). Só com a palavra "centavos",
    // para "vendi 50 e 30 de troco" não virar 50,30.
    let fim = m.index + m[0].length;
    if (!m[2] && !/[.,]\d{1,2}$/.test(m[1])) {
      const cents = t.slice(fim).match(/^\s*(?:(?:reais|real)\s+)?e\s+(\d{1,2})\s*centavos?\b/);
      if (cents) { valor = Math.round((valor + Number(cents[1]) / 100) * 100) / 100; fim += cents[0].length; }
    }

    // "3x de 100", "10 vezes de 50", "3 parcelas de 200": o número é a PARCELA,
    // e o primeiro valor dito — então o total é parcelas × parcela (300, 500, 600).
    // Com o total dito antes ("vendi 300 em 3x de 100"), o total já foi achado.
    const parcelado = t.slice(Math.max(0, m.index - 24), m.index).match(/\b(\d{1,3})\s*(?:x|vezes|parcelas?|prestacoes?)\s+(?:de\s+)?(?:r\$\s*)?$/);
    if (parcelado && Number(parcelado[1]) >= 2) valor = Math.round(valor * Number(parcelado[1]) * 100) / 100;

    // O sinal vem ANTES do número e a regex não o captura. Sem isto,
    // "vendi -100" era registrado como uma venda de +100.
    if (/-\s*(?:r\$\s*)?$/.test(t.slice(Math.max(0, m.index - 4), m.index))) valor = -valor;

    return { valor, bruto: t.slice(m.index, fim).trim(), indice: m.index };
  }
  return null;
}

/** Limite do que faz sentido registrar como dinheiro. */
// Um lançamento de pequeno negócio acima de R$ 10 milhões é dedo escorregado
// ("99999999"), não venda: recusa e pede para conferir.
export const VALOR_MAXIMO = 10_000_000;

function converte(cru, sufixo) {
  let texto = cru.replace(/\s/g, '');
  const temVirgula = texto.includes(',');
  const temPonto = texto.includes('.');

  if (temVirgula && temPonto) {
    // "1.200,50" — ponto é milhar, vírgula é decimal
    texto = texto.replace(/\./g, '').replace(',', '.');
  } else if (temVirgula) {
    texto = texto.replace(',', '.');
  } else if (temPonto) {
    const partes = texto.split('.');
    const ultima = partes[partes.length - 1];
    // 3 dígitos na última parte = milhar ("1.200", "1.200.000")
    if (partes.length > 1 && ultima.length === 3) texto = partes.join('');
    // 1 ou 2 dígitos = decimal ("1200.50"), deixa como está
  }

  const n = Number(texto);
  if (!Number.isFinite(n)) return null;

  const mult = sufixo ? (MULTIPLICADOR[sufixo] ?? 1) : 1;
  return Math.round(n * mult * 100) / 100;
}

/**
 * Palavras que vêm depois de um número mas NÃO são produto.
 * Sem isto, "vendi 500 pro João" lê 500 como quantidade de "pro".
 */
const NAO_E_PRODUTO = new Set([
  'reais', 'real', 'pila', 'conto', 'contos',
  // "vendi 2 mil pro Carlos": mil é multiplicador, não produto
  'mil', 'mi', 'milhao', 'milhoes', 'k',
  'dia', 'dias', 'mes', 'meses', 'ano', 'anos', 'vez', 'vezes', 'parcela', 'parcelas',
  'pra', 'pro', 'para', 'por', 'com', 'em', 'no', 'na', 'nos', 'nas',
  'de', 'do', 'da', 'dos', 'das', 'ao', 'aos', 'cada', 'ate',
]);

// Quantidade quebrada só com unidade de medida: "1,5 kg", "1/2 kg", "0,5 l".
// Sem unidade, "49,90 camiseta" é preço — antes virava 90 camisetas.
const UNIDADE_FRACIONADA = new Set(['kg', 'kgs', 'g', 'gr', 'grama', 'gramas', 'quilo', 'quilos', 'kilo', 'kilos', 'l', 'lt', 'litro', 'litros',
  'ml', 'm', 'metro', 'metros', 'cm', 'm2', 'duzia', 'duzias', 'hora', 'horas', 'h']);

/**
 * Quantidade no começo da frase: "vendi 5 camisetas", "vendi 1,5 kg de carne",
 * "vendi 1/2 kg de queijo", "chegaram 1.000 parafusos".
 * Antes só lia inteiro, e pela metade: "1/2 kg" virava 2 kg (e a data 01/02),
 * "1,5 kg" virava 5 kg e "1.000 parafusos" virava 0.
 */
export function achaQuantidade(texto) {
  const t = semAcento(String(texto ?? '').toLowerCase());
  const m = t.match(/(?<![\d.,/])(\d{1,3}(?:\.\d{3})+|\d{1,6}(?:,\d{1,3}|\.\d{1,2})?|\d{1,2}\/\d{1,2})\s+([a-z]{2,}\d?|[glmh](?=[\s.,!?]|$))/);
  if (!m) return null;
  if (NAO_E_PRODUTO.has(m[2])) return null;
  const cru = m[1];
  let quantidade;
  if (cru.includes('/')) {
    const [a, b] = cru.split('/').map(Number);
    if (!b || a >= b) return null;              // "15/10" é data, não fração
    quantidade = a / b;
  } else if (/^\d{1,3}(?:\.\d{3})+$/.test(cru)) {
    quantidade = Number(cru.replace(/\./g, ''));
  } else {
    quantidade = Number(cru.replace(',', '.'));
  }
  if (!Number.isInteger(quantidade) && !UNIDADE_FRACIONADA.has(m[2])) return null;
  if (!(quantidade > 0)) return null;
  return { quantidade: Math.round(quantidade * 1000) / 1000, indice: m.index, bruto: cru };
}

export const MAX_PARCELAS = 36;
/**
 * Venda vai até 12x — é o que cartão e carnê praticam no comércio, e o site
 * já recusava acima disso. Conta a pagar (financiamento, IPTU) segue até 36x.
 * Um limite só para os dois canais: o chat e o formulário leem daqui.
 */
export const MAX_PARCELAS_VENDA = 12;

/** Quantas parcelas a pessoa PEDIU, mesmo que seja absurdo. */
export function parcelasPedidas(texto) {
  const t = semAcento(String(texto ?? '').toLowerCase());
  const m = t.match(/\b(?:em\s+)?(\d{1,3})\s*(?:x|vezes|parcelas?)\b/)
    ?? t.match(/\bparcelad[oa]\s+em\s+(\d{1,3})\b/);
  return m ? Number(m[1]) : null;
}

/** Parcelamento utilizável: "em 3x", "3 vezes", "parcelado em 4". */
export function achaParcelas(texto, maximo = MAX_PARCELAS) {
  const n = parcelasPedidas(texto);
  return n !== null && n >= 2 && n <= maximo ? n : null;
}

/** Dia de vencimento: "dia 10", "vence dia 5", "para o dia 20". */
export function achaDiaDeVencimento(texto) {
  const t = semAcento(String(texto ?? '').toLowerCase());
  const m = t.match(/\bdia\s+(\d{1,2})\b/);
  if (!m) return null;
  const d = Number(m[1]);
  return d >= 1 && d <= 31 ? d : null;
}
