/**
 * Quem é este cliente (ou fornecedor)? Uma regra só, para a importação, a
 * migração de outro sistema e o lead ganho no CRM.
 *
 * Antes cada caminho casava pelo NOME e só: duas "Maria Souza" diferentes
 * (CPFs diferentes, WhatsApps diferentes) viravam uma, e a dívida de uma ia
 * para a outra. A ordem agora é a da confiança no dado:
 *
 *   1. CPF/CNPJ — é a pessoa, sem dúvida;
 *   2. telefone — um WhatsApp é de um cliente só (a cobrança abre por ele);
 *   3. nome (sem acento, sem caixa) — mas SÓ se o cadastro achado não
 *      contradiz: se ele tem outro CPF ou outro telefone, é outra pessoa com
 *      o mesmo nome, e não se funde.
 *
 * Outra pessoa com o mesmo nome entra com o nome marcado ("Maria Souza (2)"):
 * a tabela não aceita dois nomes iguais na mesma empresa, e é melhor o dono
 * ver os dois e renomear do que ter um sumido dentro do outro.
 */
import { semAcentoSql, tabelaSegura } from './banco.js';
import { paraWhats, nacional, variacoes } from './telefone.js';

const TABELAS = new Set(['cliente', 'fornecedor']);
const so = (t) => String(t ?? '').replace(/\D/g, '');

/** Todas as formas em que um telefone pode estar guardado (com/sem 55, com/sem o nono dígito). */
export function formasDoTelefone(telefone) {
  const tel = paraWhats(telefone);
  if (!tel) return [];
  const nac = nacional(`+${tel}`);
  return [...new Set([tel, ...(nac ? variacoes(nac).flatMap((v) => [v, `55${v}`]) : [])])];
}

/** O mesmo telefone, escrito de jeitos diferentes? */
export function mesmoTelefone(a, b) {
  const fa = formasDoTelefone(a);
  return fa.length > 0 && formasDoTelefone(b).some((x) => fa.includes(x));
}

/**
 * Procura o cadastro. Devolve:
 *   { achado: {id, nome, documento, telefone}, por: 'documento' | 'telefone' | 'nome' }
 *   { achado: null, nomeLivre }               — é novo; `nomeLivre` é o nome com que pode entrar
 *   { achado: null, nomeLivre, homonimo }     — há um com o mesmo nome, mas é outra pessoa
 */
export async function casaCadastro(c, tabela, casaId, { nome, documento = null, telefone = null }) {
  if (!TABELAS.has(tabela)) throw new Error('tabela inválida');
  const doc = so(documento) || null;
  const formas = formasDoTelefone(telefone);
  const col = 'id, nome, documento, telefone';

  if (doc) {
    const r = (await c.query(`SELECT ${col} FROM ${tabelaSegura(tabela)} WHERE casa_id = $1 AND documento = $2 ORDER BY criado_em LIMIT 1`, [casaId, doc])).rows[0];
    if (r) return { achado: r, por: 'documento' };
  }
  if (formas.length) {
    const r = (await c.query(`SELECT ${col} FROM ${tabelaSegura(tabela)} WHERE casa_id = $1 AND telefone = ANY($2::text[]) ORDER BY criado_em LIMIT 1`, [casaId, formas])).rows[0];
    // achado pelo telefone, mas com OUTRO CPF: não é a mesma pessoa (número que trocou de dono)
    if (r && !(doc && r.documento && r.documento !== doc)) return { achado: r, por: 'telefone' };
  }
  const limpo = String(nome ?? '').replace(/\s+/g, ' ').trim();
  const r = (await c.query(
    `SELECT ${col} FROM ${tabelaSegura(tabela)} WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')} ORDER BY criado_em LIMIT 1`,
    [casaId, limpo])).rows[0];
  if (r) {
    const outroDoc = doc && r.documento && r.documento !== doc;
    const outroTel = formas.length && r.telefone && !mesmoTelefone(r.telefone, telefone);
    if (!outroDoc && !outroTel) return { achado: r, por: 'nome' };
    return { achado: null, nomeLivre: await nomeLivre(c, tabela, casaId, limpo), homonimo: { ...r, motivo: outroDoc ? 'documento' : 'telefone' } };
  }
  return { achado: null, nomeLivre: limpo };
}

/** "Maria Souza" já existe → "Maria Souza (2)", "(3)"… o primeiro que estiver livre. */
async function nomeLivre(c, tabela, casaId, nome) {
  for (let n = 2; n < 100; n++) {
    const tenta = `${nome.slice(0, 190)} (${n})`;
    const ja = await c.query(`SELECT 1 FROM ${tabelaSegura(tabela)} WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')}`, [casaId, tenta]);
    if (!ja.rowCount) return tenta;
  }
  throw new Error('nomes repetidos demais');
}
