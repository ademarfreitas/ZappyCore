/**
 * Baixa da Meta o áudio, a foto ou o PDF que a pessoa mandou.
 *
 * O webhook só traz o id da mídia. São duas idas: o id vira uma URL
 * temporária (vale minutos) e a URL devolve o arquivo — as duas com o token.
 *
 * O arquivo nunca vai para disco nem para o banco: fica na memória só o tempo
 * de ser lido e some. É o que a política de privacidade promete.
 */
const GRAPH = process.env.GRAPH_VERSAO ?? 'v25.0';

// WhatsApp já limita (foto 5 MB, áudio 16 MB, documento 100 MB); aqui o
// limite é o do que faz sentido ler — e o que a leitura aceita.
export const LIMITE_BYTES = {
  audio: 3_000_000, // ~3 minutos de nota de voz
  image: 5_000_000, // limite de imagem da API de leitura
  document: 10_000_000,
};

export class MidiaGrande extends Error {}

/** { dados: Buffer, mime } — lança MidiaGrande se passar do limite. */
export async function baixaMidia(id, tipo, token = process.env.WHATSAPP_TOKEN) {
  if (!token) throw new Error('sem WHATSAPP_TOKEN para baixar mídia');
  const limite = LIMITE_BYTES[tipo] ?? LIMITE_BYTES.document;
  const auth = { authorization: `Bearer ${token}` };

  const meta = await fetch(`https://graph.facebook.com/${GRAPH}/${encodeURIComponent(id)}`, { headers: auth });
  if (!meta.ok) throw new Error(`Meta não achou a mídia (${meta.status})`);
  const info = await meta.json();
  if (Number(info.file_size) > limite) throw new MidiaGrande();

  const arq = await fetch(info.url, { headers: auth });
  if (!arq.ok) throw new Error(`download da mídia falhou (${arq.status})`);
  const dados = Buffer.from(await arq.arrayBuffer());
  if (dados.length > limite) throw new MidiaGrande();
  return { dados, mime: String(info.mime_type ?? arq.headers.get('content-type') ?? '').split(';')[0].trim() };
}
