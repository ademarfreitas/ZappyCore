/**
 * Um link de entrada, sem passar pelo WhatsApp — para testar o site.
 *
 *   npm run entrar -- <final-do-telefone>              -> link do site publicado
 *   npm run entrar -- <final-do-telefone> --local      -> link do servidor local (npm run dev)
 *   npm run entrar -- <final-do-telefone> --ir /relatorios/fornecedores
 *
 * É o MESMO link mágico que o bot manda quando você pede "painel": uso único,
 * 10 minutos, preso a esta conta. Não existe atalho escondido no servidor —
 * quem roda isto é você, com acesso ao banco.
 */
import { consulta, fecha } from '../src/banco.js';
import { criaLink } from '../src/acesso.js';

const args = process.argv.slice(2);
const final = args.find((a) => /^\d{4,}$/.test(a));
const local = args.includes('--local');
const i = args.indexOf('--ir');
const ir = i >= 0 ? args[i + 1] : null;

if (!final) {
  console.log('Uso: npm run entrar -- <final-do-telefone> [--local] [--ir /caminho]');
  process.exit(1);
}

const base = local ? 'http://127.0.0.1:8080' : (process.env.APP_URL ?? 'https://financas-262049991504.southamerica-east1.run.app');
const contas = (await consulta(
  `SELECT p.id, p.casa_id, p.nome, p.telefone, k.negocio_nome
     FROM pessoa p JOIN casa k ON k.id = p.casa_id
    WHERE p.telefone LIKE $1 ORDER BY p.criada_em`, [`%${final}`])).rows;

if (!contas.length) {
  console.log(`Nenhuma conta com telefone terminando em ${final}.`);
} else if (contas.length > 1) {
  console.log('Mais de uma conta com esse final. Use mais dígitos:');
  for (const c of contas) console.log(`  …${c.telefone.slice(-6)} · ${c.negocio_nome ?? c.nome}`);
} else {
  const c = contas[0];
  const { token, minutos } = await criaLink({ casaId: c.casa_id, pessoaId: c.id, telefone: c.telefone });
  const destino = ir ? `&ir=${encodeURIComponent(ir)}` : '';
  console.log(`\n${c.negocio_nome ?? c.nome} · …${c.telefone.slice(-4)}`);
  console.log(`\n${base}/entrar?t=${token}${destino}\n`);
  console.log(`Abre uma vez só e vale ${minutos} minutos. Depois de entrar, a sessão dura 7 dias neste navegador.`);
}
await fecha();
