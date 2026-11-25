/**
 * Transição do login do contador (ambiente do contador, etapa 1).
 *
 * Cada parceiro tipo contador que já tem e-mail e senha (migração 074) ganha o
 * seu usuário admin no escritório correspondente (migração 076), com o MESMO
 * hash de senha. Não tem segunda etapa: no primeiro acesso em /escritorio/entrar
 * o sistema obriga a ativar o app autenticador. Idempotente: roda de novo sem
 * duplicar. Não escreve segredo nenhum no terminal.
 *
 * Rodar com: node --env-file=.env.local scripts/escritorio-converte-parceiros.mjs
 * (escritório de produção: pedir OK antes; teste/sandbox: ?esquema= na DATABASE_URL)
 */
import { converteTodosOsParceiros } from '../src/escritorio/conta.js';
import { fecha } from '../src/banco.js';

const t = await converteTodosOsParceiros();
console.log(`usuários criados: ${t.criados} · já existiam: ${t.jaExistiam} · sem escritório ou sem login: ${t.falhas}`);
await fecha();
