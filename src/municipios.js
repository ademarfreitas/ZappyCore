/**
 * Estados e municípios do Brasil, para o endereço do cliente.
 *
 * A lista é a do IBGE (src/dados/municipios.json, baixada da API de
 * localidades) e fica DENTRO do sistema: o site roda com connect-src 'none',
 * então o navegador não consulta serviço externo, e o servidor também não
 * depende de o IBGE estar no ar para validar um cadastro.
 *
 * A cidade é sempre gravada com o nome oficial. Quem digita "uberlandia",
 * "UBERLÂNDIA" ou "Uberlândia - MG" grava "Uberlândia" em MG — senão o mesmo
 * lugar vira três cidades no relatório.
 */
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';

const BRUTO = readFileSync(new URL('./dados/municipios.json', import.meta.url), 'utf8');
const DADOS = JSON.parse(BRUTO);

/** { MG: 'Minas Gerais', … }, em ordem de sigla. */
export const ESTADOS = DADOS.estados;
/** Quem mora fora do Brasil: sem lista de cidades, sem conferência. */
export const FORA = 'EX';

const chave = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// "sao paulo" -> [{ nome: 'São Paulo', uf: 'SP' }]; "bom jesus" tem vários estados
const INDICE = new Map();
for (const [uf, nomes] of Object.entries(DADOS.municipios)) {
  for (const nome of nomes) {
    const k = chave(nome);
    if (!INDICE.has(k)) INDICE.set(k, []);
    INDICE.get(k).push({ nome, uf });
  }
}

/**
 * O estado como a planilha traz: "MG", "mg", "Minas Gerais", "minas gerais",
 * "Fora do Brasil". Devolve a sigla (ou EX), o texto como veio quando não
 * reconhece (confereCidade diz o erro), ou null se veio vazio.
 */
export function siglaDoEstado(texto) {
  const t = String(texto ?? '').trim();
  if (!t) return null;
  if (/^[A-Za-z]{2}$/.test(t)) return t.toUpperCase();
  const k = chave(t);
  if (k === 'fora do brasil' || k === 'exterior') return FORA;
  const achado = Object.entries(ESTADOS).find(([, nome]) => chave(nome) === k);
  return achado ? achado[0] : t;
}

/** "Uberlândia - MG", "Uberlândia/MG", "Uberlândia (MG)", "Uberlândia — MG" */
function separaUf(texto) {
  const m = String(texto).trim().match(/^(.+?)\s*(?:[-–—/,]\s*|\(\s*)([A-Za-z]{2})\s*\)?$/);
  // só separa se o que sobra for mesmo uma cidade: nome com hífen no fim
  // ("Xique-Xique") não pode virar cidade "Xique" no estado "XI"
  if (m && ESTADOS[m[2].toUpperCase()] && INDICE.has(chave(m[1]))) return { cidade: m[1], uf: m[2].toUpperCase() };
  return { cidade: String(texto).trim(), uf: null };
}

/**
 * Confere cidade e estado juntos. Devolve `{ cidade, uf }` com o nome oficial,
 * ou `{ erro: { campo, texto } }` dizendo o que conferir.
 * Sem cidade e sem estado: `{ cidade: null, uf: null }` (os dois são opcionais).
 */
export function confereCidade(cidadeDigitada, ufDigitada) {
  let uf = String(ufDigitada ?? '').trim().toUpperCase() || null;
  if (uf && uf !== FORA && !ESTADOS[uf]) return { erro: { campo: 'uf', texto: 'Escolha um estado da lista.' } };

  const bruto = String(cidadeDigitada ?? '').replace(/\s+/g, ' ').trim();
  if (!bruto) return { cidade: null, uf };
  if (uf === FORA) return { cidade: bruto.slice(0, 80), uf };

  const s = separaUf(bruto);
  if (s.uf && uf && s.uf !== uf) {
    return { erro: { campo: 'uf', texto: `A cidade diz ${s.uf}, mas o estado escolhido é ${uf}. Qual é o certo?` } };
  }
  uf = uf ?? s.uf;
  const achadas = INDICE.get(chave(s.cidade)) ?? [];

  if (uf) {
    const certa = achadas.find((c) => c.uf === uf);
    if (certa) return { cidade: certa.nome, uf };
    const outros = [...new Set(achadas.map((c) => c.uf))];
    return { erro: { campo: 'cidade', texto: outros.length
      ? `${achadas[0].nome} não fica em ${ESTADOS[uf]}. Existe em: ${outros.join(', ')}.`
      : `Não achei "${s.cidade}" em ${ESTADOS[uf]}. Confira o nome — a lista é a do IBGE.` } };
  }
  if (achadas.length === 1) return { cidade: achadas[0].nome, uf: achadas[0].uf };
  if (achadas.length > 1) {
    return { erro: { campo: 'uf', texto: `Existe ${achadas[0].nome} em mais de um estado (${achadas.map((c) => c.uf).join(', ')}). Escolha o estado.` } };
  }
  return { erro: { campo: 'cidade', texto: `Não achei "${s.cidade}". Confira o nome ou escolha o estado — se for fora do Brasil, escolha "Fora do Brasil".` } };
}

// Código IBGE de 7 dígitos, que a nota fiscal exige (src/dados/municipios-ibge.json,
// mesma fonte e mesmos nomes da lista acima). Só o servidor usa; o navegador não baixa.
let IBGE = null;
/** "Uberlândia", "MG" → "3170206". null se não achar. Aceita o nome sem acento. */
export function codigoIbge(cidade, uf) {
  const u = String(uf ?? '').trim().toUpperCase();
  const c = String(cidade ?? '').trim();
  if (!c || !ESTADOS[u]) return null;
  IBGE ??= JSON.parse(readFileSync(new URL('./dados/municipios-ibge.json', import.meta.url), 'utf8')).codigos;
  const direto = IBGE[u]?.[c];
  if (direto) return String(direto);
  const achada = (INDICE.get(chave(c)) ?? []).find((x) => x.uf === u);
  return achada ? String(IBGE[u][achada.nome]) : null;
}

/**
 * O arquivo que o navegador baixa uma vez (e guarda): a lista por estado.
 * A versão entra na URL, então lista nova é arquivo novo, sem cache velho.
 */
export const JS_MUNICIPIOS = `window.MUNICIPIOS=${JSON.stringify(DADOS.municipios)};`;
export const VERSAO_MUNICIPIOS = createHash('sha256').update(BRUTO).digest('hex').slice(0, 10);
