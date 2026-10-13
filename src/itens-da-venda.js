/**
 * "vendi corte masculino e corte feminino": os itens da venda, pelo CATÁLOGO.
 *
 * O parser lê a frase sem conhecer a empresa: só reconhecia item com
 * quantidade em algarismo ("vendi 3 camisetas") e um item por venda. Quem
 * presta serviço fala "vendi um corte", "fiz corte e escova" — e o sistema
 * perguntava o preço de algo que estava cadastrado com preço.
 *
 * Aqui a frase é lida contra o cadastro de produtos e serviços da empresa:
 *   1. o trecho do que foi vendido (sem o verbo, o cliente, o valor e a forma
 *      de pagamento);
 *   2. o trecho inteiro é UM item? ("corte e barba" pode ser um serviço só);
 *   3. se não, separa por "e", vírgula, "mais", "+";
 *   4. cada parte: quantidade (algarismo ou por extenso) e o nome, que tem que
 *      existir no cadastro — exato, ou pelo começo com uma opção só.
 * Parte que não existe, ou que bate com mais de um item, volta dita: o sistema
 * não inventa preço nem escolhe por conta própria.
 */
import { candidatosDeProduto } from './estoque.js';

const POR_EXTENSO = {
  um: 1, uma: 1, dois: 2, duas: 2, tres: 3, 'três': 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10,
  onze: 11, doze: 12, 'meia duzia': 6, 'meia dúzia': 6, 'uma duzia': 12, 'uma dúzia': 12,
};
const VERBO = /^(?:eu\s+|a gente\s+|hoje\s+)?(?:vendi|vendemos|vende|fiz|fizemos|atendi|atendemos|realizei|realizamos|prestei|cobrei|servi|foi|teve|tive)\s+/i;
// daqui em diante não é mais item: cliente, valor, pagamento, data
const FIM = new RegExp([
  '\\s+(?:pro|pra|pros|pras|para|pr)\\s+', // cliente
  '\\s+(?:ao|à)\\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]',
  '\\s+(?:por|a|de|no valor de|valor)\\s+(?:r\\$\\s*)?\\d', // valor
  '\\s+r\\$\\s*\\d',
  '\\s+\\d+(?:[.,]\\d+)?\\s*(?:reais|real|conto|contos|pila)\\b',
  '\\s+\\d+(?:[.,]\\d+)?\\s*$', // número solto no fim é o valor
  '\\s+(?:no|na|em|com)\\s+(?:pix|dinheiro|cartao|cartão|debito|débito|credito|crédito|boleto)\\b',
  '\\s+(?:a|à)\\s+vista\\b', '\\s+fiado\\b', '\\s+a\\s+prazo\\b', '\\s+parcelad[oa]\\b', '\\s+em\\s+\\d+\\s*x\\b', '\\s+\\d+\\s*x\\b',
  '\\s+(?:vence|vencimento|pra pagar|para pagar|pagou|pago|paga|recebi|recebido)\\b',
  '\\s+(?:hoje|ontem|agora)\\b',
].join('|'), 'i');
const SEPARA = /\s*(?:,|;|\s+e\s+|\s+mais\s+|\s*\+\s*)\s*/i;
const ARTIGO = /^(?:o|a|os|as|de|do|da|dos|das)\s+/i;

/** O trecho da frase que diz o que foi vendido. */
export function trechoDosItens(texto) {
  let t = String(texto ?? '').replace(/\s+/g, ' ').trim();
  if (!VERBO.test(t)) return null;
  t = t.replace(VERBO, '');
  const fim = t.search(FIM);
  // o valor solto antes do pagamento ("corte masculino 20 no pix") também é valor, não parte do nome
  if (fim >= 0) t = t.slice(0, fim).replace(/\s+\d+(?:[.,]\d+)?$/, '');
  t = t.replace(/[.!?]+$/, '').trim();
  // "vendi 500 pro João": só o valor, sem item nenhum
  if (!t || /^(?:r\$\s*)?[\d.,]+(?:\s*(?:reais|real|mil|k))?$/i.test(t)) return null;
  return t;
}

/** "2 cortes", "um corte", "meia dúzia de pães" → { quantidade, nome }. */
export function quantidadeENome(parte) {
  let t = parte.trim().replace(ARTIGO, '');
  let quantidade = 1;
  const num = t.match(/^(\d+(?:[.,]\d+)?)\s+(?:x\s+)?(.+)$/i);
  if (num) {
    quantidade = Number(num[1].replace(',', '.'));
    t = num[2];
  } else {
    const baixo = t.toLowerCase();
    const palavra = Object.keys(POR_EXTENSO).sort((a, b) => b.length - a.length).find((k) => baixo.startsWith(`${k} `));
    if (palavra) { quantidade = POR_EXTENSO[palavra]; t = t.slice(palavra.length).trim(); }
  }
  t = t.replace(ARTIGO, '').trim();
  return { quantidade, nome: t };
}

/**
 * Os itens da frase, conferidos no cadastro.
 * Devolve `{ itens, faltam, ambiguos }`:
 *   itens    [{ produto, quantidade, preco, tipo }] — os que existem com uma opção só
 *   faltam   ['escova'] — ditos e não cadastrados
 *   ambiguos [{ nome, opcoes: [{ nome, preco }] }] — batem com mais de um
 * `null` quando a frase não tem trecho de itens.
 */
export async function itensDaFrase(casaId, texto) {
  const trecho = trechoDosItens(texto);
  if (!trecho) return null;
  const confere = async (parte) => {
    const { quantidade, nome } = quantidadeENome(parte);
    if (!nome || !(quantidade > 0)) return { falta: parte };
    const achados = await candidatosDeProduto(casaId, nome);
    if (achados.length === 1) return { item: { produto: achados[0].nome, quantidade, preco: achados[0].preco, tipo: achados[0].tipo } };
    if (achados.length > 1) return { ambiguo: { nome, quantidade, opcoes: achados.map((p) => ({ nome: p.nome, preco: p.preco, estoque: p.estoque })) } };
    return { falta: nome };
  };
  // o trecho inteiro pode ser um item só ("corte e barba", "pão de sal")
  const inteiro = await confere(trecho);
  if (inteiro.item) return { itens: [inteiro.item], faltam: [], ambiguos: [] };
  const partes = trecho.split(SEPARA).map((x) => x.trim()).filter(Boolean);
  if (partes.length < 2) {
    return { itens: [], faltam: inteiro.falta ? [inteiro.falta] : [], ambiguos: inteiro.ambiguo ? [inteiro.ambiguo] : [] };
  }
  const r = { itens: [], faltam: [], ambiguos: [] };
  for (const p of partes) {
    const x = await confere(p);
    if (x.item) r.itens.push(x.item);
    else if (x.ambiguo) r.ambiguos.push(x.ambiguo);
    else r.faltam.push(x.falta);
  }
  return r;
}
