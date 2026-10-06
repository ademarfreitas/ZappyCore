/**
 * Contratar / mudar o plano de uma conta — até existir cobrança.
 *
 *   npm run plano -- <final-do-telefone>                        -> mostra o plano
 *   npm run plano -- <final-do-telefone> plus --ciclo mensal    -> vence daqui a 1 mês
 *   npm run plano -- <final-do-telefone> pro  --ciclo anual     -> vence daqui a 12 meses
 *   npm run plano -- <final-do-telefone> pro  --ate 2026-10-22  -> vencimento na mão
 *   npm run plano -- <final-do-telefone> premium --ciclo mensal
 *   npm run plano -- <final-do-telefone> essencial --ciclo mensal
 *   npm run plano -- <final-do-telefone> nenhum                 -> encerra: somente leitura
 *
 * Chama a mesma função que o aviso de pagamento vai chamar (definePlano).
 */
import { consulta, fecha } from '../src/banco.js';
import { definePlano, planoDaCasa } from '../src/assinatura.js';
import { PLANOS, CICLOS, frasePrazo } from '../src/planos.js';
import { hoje } from '../src/data.js';

const [final, plano] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const opcao = (nome) => { const i = process.argv.indexOf(`--${nome}`); return i > 0 ? process.argv[i + 1] : null; };
const ate = opcao('ate');
const ciclo = opcao('ciclo');

if (!final || !/^\d{4,}$/.test(final)) {
  console.log('Uso: npm run plano -- <final-do-telefone> [essencial|plus|pro|premium|nenhum] [--ciclo mensal|anual] [--ate AAAA-MM-DD]');
  process.exit(1);
}
if (ciclo && !CICLOS[ciclo]) { console.log(`Ciclo desconhecido: ${ciclo}. Use mensal ou anual.`); process.exit(1); }
const contas = (await consulta(
  `SELECT p.casa_id, k.negocio_nome FROM pessoa p JOIN casa k ON k.id = p.casa_id WHERE p.telefone LIKE $1`, [`%${final}`])).rows;
if (contas.length !== 1) { console.log(`Achei ${contas.length} contas com esse final. Parei.`); await fecha(); process.exit(1); }
const { casa_id: casa, negocio_nome: nome } = contas[0];

if (plano) {
  if (!PLANOS[plano] && plano !== 'nenhum') { console.log(`Plano desconhecido: ${plano}. Use essencial, plus, pro, premium ou nenhum.`); await fecha(); process.exit(1); }
  if (ate && !/^\d{4}-\d{2}-\d{2}$/.test(ate)) { console.log('Data em AAAA-MM-DD.'); await fecha(); process.exit(1); }
  const r = await definePlano(casa, plano, { ate, ciclo, hoje: hoje(), origem: 'comando' });
  console.log(`${nome ?? 'conta'}: ${PLANOS[r.de]?.nome ?? r.de} → ${PLANOS[r.para]?.nome ?? 'sem plano (somente leitura)'}${r.ciclo ? ` (${CICLOS[r.ciclo].nome.toLowerCase()})` : ''}${r.ate ? ` até ${r.ate}` : ' (sem vencimento)'}`);
}
const e = await planoDaCasa(casa, hoje());
const prazo = e.ate ? ` — ${frasePrazo(e.restam)} (${e.ate})` : '';
console.log(`Vale hoje: ${e.nome}${e.cicloNome ? ` · ${e.cicloNome}` : ''}${prazo}${e.emTeste ? ` (teste até ${e.testeAte})` : ''}${e.venceu ? ' — o contratado venceu' : ''}`);
await fecha();
