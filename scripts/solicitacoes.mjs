/**
 * Pedidos de titular (LGPD) que chegaram pelo WhatsApp — "pedido: …",
 * exportações e exclusões. O prazo de resposta é de 15 dias.
 *
 *   npm run solicitacoes                 -> lista os abertos
 *   npm run solicitacoes -- --todas      -> lista tudo
 *   npm run solicitacoes -- --atendida <id>
 */
import { consulta, fecha } from '../src/banco.js';

const arg = process.argv.slice(2);
const i = arg.indexOf('--atendida');
if (i >= 0) {
  const id = arg[i + 1];
  // Atendida: o número inteiro deixa de ser necessário e é apagado.
  const r = await consulta(
    'UPDATE solicitacao SET atendida_em = now(), telefone = NULL WHERE id = $1 AND atendida_em IS NULL RETURNING tipo',
    [id]);
  console.log(r.rowCount ? `Marcado como atendido (${r.rows[0].tipo}). O número completo foi apagado.` : 'Não achei um pedido aberto com esse id.');
  await fecha();
  process.exit(0);
}

const todas = arg.includes('--todas');
const r = await consulta(
  `SELECT id, tipo, telefone, telefone_final, texto, criada_em::date::text AS criada, prazo::text,
          atendida_em::date::text AS atendida, (prazo - current_date) AS faltam
     FROM solicitacao ${todas ? '' : 'WHERE atendida_em IS NULL'}
    ORDER BY atendida_em NULLS FIRST, prazo`);

if (!r.rowCount) {
  console.log(todas ? 'Nenhum pedido registrado.' : 'Nenhum pedido aberto.');
} else {
  for (const s of r.rows) {
    const situacao = s.atendida ? `atendido em ${s.atendida}` : s.faltam < 0 ? `ATRASADO ${-s.faltam} dia(s)` : `faltam ${s.faltam} dia(s)`;
    console.log(`\n${s.tipo.toUpperCase()} · ${s.criada} · ${situacao}`);
    console.log(`  para responder: ${s.telefone ?? `…${s.telefone_final}`}`);
    if (s.texto) console.log(`  pedido: ${s.texto}`);
    if (!s.atendida) console.log(`  depois de responder: npm run solicitacoes -- --atendida ${s.id}`);
  }
}
await fecha();
