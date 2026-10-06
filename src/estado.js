/**
 * Onde a conversa e o dedupe moram.
 *
 * Com DATABASE_URL, no Postgres. Sem ele, em memória — assim os testes rodam
 * sem banco e o serviço sobe mesmo se o banco estiver fora do ar.
 */
import { consulta, temBanco } from './banco.js';

const conversasNaMemoria = new Map();
const vistasNaMemoria = new Set();
const LIMITE_MEMORIA = 500;

export async function carregaConversa(telefone) {
  if (!temBanco()) return conversasNaMemoria.get(telefone) ?? null;
  try {
    const r = await consulta('SELECT estado FROM conversa WHERE telefone = $1', [telefone]);
    return r.rows[0]?.estado ?? null;
  } catch (erro) {
    console.error('banco fora do ar ao ler conversa, usando memória:', erro.message);
    return conversasNaMemoria.get(telefone) ?? null;
  }
}

export async function salvaConversa(telefone, estado) {
  conversasNaMemoria.set(telefone, estado);
  if (!temBanco()) return;
  try {
    await consulta(
      `INSERT INTO conversa (telefone, estado, atualizada_em) VALUES ($1, $2, now())
       ON CONFLICT (telefone) DO UPDATE SET estado = $2, atualizada_em = now()`,
      [telefone, JSON.stringify(estado)],
    );
  } catch (erro) {
    console.error('não consegui gravar a conversa:', erro.message);
  }
}

/**
 * Marca a mensagem como vista e diz se ela JÁ tinha sido vista.
 *
 * O INSERT com ON CONFLICT DO NOTHING é o teste e a marcação na mesma operação
 * — se fossem dois passos, duas entregas simultâneas da Meta passariam as duas
 * e o mesmo gasto entraria duas vezes.
 */
export async function jaProcessada(id) {
  if (!id) return false;

  if (!temBanco()) {
    if (vistasNaMemoria.has(id)) return true;
    vistasNaMemoria.add(id);
    if (vistasNaMemoria.size > LIMITE_MEMORIA) {
      vistasNaMemoria.delete(vistasNaMemoria.values().next().value);
    }
    return false;
  }

  try {
    const r = await consulta(
      'INSERT INTO mensagem_vista (id) VALUES ($1) ON CONFLICT (id) DO NOTHING',
      [id],
    );
    return r.rowCount === 0;
  } catch (erro) {
    console.error('dedupe caiu para a memória:', erro.message);
    if (vistasNaMemoria.has(id)) return true;
    vistasNaMemoria.add(id);
    return false;
  }
}

/** Limpeza do que envelhece. Chamada de vez em quando, sem segurar resposta. */
export async function limpaVelhos() {
  if (!temBanco()) return;
  try {
    await consulta("DELETE FROM mensagem_vista WHERE vista_em < now() - interval '7 days'");
    await consulta("DELETE FROM conversa WHERE atualizada_em < now() - interval '30 days'");
    // a mensagem original do diário some em 90 dias; o registro estruturado fica
    await consulta("UPDATE operacao SET privado_cifrado = NULL, privado_chave = NULL WHERE criada_em < now() - interval '90 days' AND privado_cifrado IS NOT NULL");
  } catch (erro) {
    console.error('limpeza falhou:', erro.message);
  }
}
