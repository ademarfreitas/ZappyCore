/**
 * Nota de voz → texto, e o texto segue o caminho de sempre (parser.js).
 *
 * Whisper na Groq: ~US$ 0,04 por hora de áudio — uma nota de 15 segundos sai
 * por menos de um décimo de centavo. O áudio vai, a transcrição volta, nada fica
 * guardado lá nem aqui.
 *
 * O `prompt` puxa o reconhecimento para o vocabulário do produto: sem ele,
 * "Pix" vira "peixe" e "boleto", "bolero".
 */
const URL_GROQ = 'https://api.groq.com/openai/v1/audio/transcriptions';
const MODELO = process.env.MODELO_VOZ ?? 'whisper-large-v3-turbo';
const VOCABULARIO = 'Vendi, paguei, recebi, comprei, reais, Pix, boleto, fiado, parcelado, estoque, fornecedor, cliente, relatório, painel.';

const EXTENSAO = { 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/aac': 'm4a', 'audio/amr': 'amr', 'audio/wav': 'wav', 'audio/webm': 'webm' };

export const temVoz = () => !!process.env.GROQ_API_KEY;

/** { texto, segundos } — o texto pode vir vazio (áudio mudo ou só barulho). */
export async function transcreve({ dados, mime }, chave = process.env.GROQ_API_KEY) {
  if (!chave) throw new Error('sem GROQ_API_KEY');
  const form = new FormData();
  form.append('file', new Blob([dados], { type: mime || 'audio/ogg' }), `audio.${EXTENSAO[mime] ?? 'ogg'}`);
  form.append('model', MODELO);
  form.append('language', 'pt');
  form.append('temperature', '0');
  form.append('response_format', 'verbose_json'); // traz a duração: é o que a Groq cobra
  form.append('prompt', VOCABULARIO);

  const r = await fetch(URL_GROQ, { method: 'POST', headers: { authorization: `Bearer ${chave}` }, body: form });
  if (!r.ok) throw new Error(`transcrição recusada (${r.status})`);
  const j = await r.json();
  return { texto: limpaTranscricao(j.text), segundos: Number(j.duration) || 0 };
}

/**
 * Whisper escreve número por extenso às vezes ("quinhentos reais") e põe
 * pontuação de frase ("Vendi 500 pro João."). O parser só lê algarismo:
 * aqui sai o ponto final e o número falado vira algarismo.
 */
export function limpaTranscricao(t) {
  const limpo = String(t ?? '')
    // Whisper pontua pausa com vírgula ("Vendi, quinhentos, reais"): fora de
    // número (1.200,50), vírgula e ponto e vírgula só atrapalham o parser
    .replace(/(?<!\d)[,;]|[,;](?!\d)/g, ' ')
    .replace(/\breis\b/gi, 'reais')
    .replace(/\s+/g, ' ').trim().replace(/[.!?]+$/, '').trim();
  return numerosFalados(limpo);
}

// ------------------------------------------------------------ número falado

const UNIDADE = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16,
  dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50,
  sessenta: 60, setenta: 70, oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200,
  trezentos: 300, trezentas: 300, quatrocentos: 400, quatrocentas: 400, quinhentos: 500, quinhentas: 500,
  seiscentos: 600, seiscentas: 600, setecentos: 700, setecentas: 700, oitocentos: 800, oitocentas: 800,
  novecentos: 900, novecentas: 900,
};
const ESCALA = { mil: 1000, milhao: 1e6, milhoes: 1e6 };
const chave = (p) => p.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const ehNumero = (p) => chave(p) in UNIDADE || chave(p) in ESCALA;
const DEZENA = new Set(['vinte', 'trinta', 'quarenta', 'cinquenta', 'sessenta', 'setenta', 'oitenta', 'noventa']);

/**
 * "dez e cinco centavos": o "e" separa reais de centavos (10,05). Mas "vinte e
 * cinco centavos" é um número só (0,25) — dezena + unidade é como se fala 25.
 */
function eSeparaCentavos(partes, j) {
  let k = j + 1;
  while (k < partes.length && ehNumero(partes[k])) k++;
  if (chave(partes[k] ?? '') !== 'centavos') return false;
  const antes = chave(partes[j - 1]);
  const depois = partes.slice(j + 1, k).map(chave);
  return !(DEZENA.has(antes) && depois.length === 1 && UNIDADE[depois[0]] < 10);
}

/** "dois mil e quinhentos" → 2500. Devolve null se a sequência não for número. */
export function valorFalado(palavras) {
  let total = 0, grupo = 0, viu = false;
  for (const p of palavras) {
    const k = chave(p);
    if (k === 'e') continue;
    if (k in UNIDADE) { grupo += UNIDADE[k]; viu = true; } else if (k in ESCALA) { total += (grupo || 1) * ESCALA[k]; grupo = 0; viu = true; } else return null;
  }
  return viu ? total + grupo : null;
}

/**
 * Troca número por extenso por algarismo, e "X reais e Y centavos" por "X,YY".
 * "um"/"uma" soltos também viram 1 ("vendi um bolo" → "vendi 1 bolo"), o que o
 * parser já entende como quantidade.
 */
export function numerosFalados(texto) {
  const partes = texto.split(' ');
  const saida = [];
  for (let i = 0; i < partes.length;) {
    if (!ehNumero(partes[i])) { saida.push(partes[i]); i++; continue; }
    // junta a sequência: número (e número)*
    let j = i + 1;
    while (j < partes.length && (ehNumero(partes[j])
      || (chave(partes[j]) === 'e' && j + 1 < partes.length && ehNumero(partes[j + 1]) && !eSeparaCentavos(partes, j)))) j++;
    const v = valorFalado(partes.slice(i, j));
    saida.push(v === null ? partes.slice(i, j).join(' ') : String(v));
    i = j;
  }
  return saida.join(' ')
    .replace(/\b(\d+) reais e (\d{1,2}) centavos\b/gi, (_, r, c) => `${r},${c.padStart(2, '0')}`)
    .replace(/\b(\d+) e (\d{1,2}) centavos\b/gi, (_, r, c) => `${r},${c.padStart(2, '0')}`)
    .replace(/(^|\s)(\d{1,2}) centavos\b/gi, (_, a, c) => `${a}0,${c.padStart(2, '0')}`);
}
