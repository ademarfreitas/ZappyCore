/**
 * As baterias de teste COM banco, no esquema `teste` — nunca no
 * dado de produção. Roda os mesmos arquivos de `teste:banco`, na ordem, com a
 * DATABASE_URL (e a do servidor dos testes) apontando para o sandbox.
 *
 *   npm run teste:banco            (este script)
 *   npm run teste:banco -- painel  (só os arquivos com "painel" no nome)
 *
 * Para de rodar no primeiro arquivo que falhar, como o `&&` fazia.
 */
import { spawnSync } from 'node:child_process';
import { ARQUIVOS_COM_BANCO } from '../testes/lista-banco.mjs';
import { urlDoSandbox, migraSandbox } from './ambiente-teste.mjs';

const url = urlDoSandbox(undefined, 'teste');
const novas = migraSandbox(url);
if (novas) console.log(`sandbox: ${novas} migração(ões) aplicada(s)`);
// `-- painel` roda só os que têm "painel" no nome; `-- --desde login-web` retoma daquele em diante
const args = process.argv.slice(2);
const desde = args.includes('--desde') ? args[args.indexOf('--desde') + 1] : null;
const filtro = !desde ? args[0] ?? null : null;
const inicioDaLista = desde ? Math.max(0, ARQUIVOS_COM_BANCO.findIndex((a) => a.includes(desde))) : 0;
const lista = ARQUIVOS_COM_BANCO.slice(inicioDaLista).filter((a) => !filtro || a.includes(filtro));
console.log(`banco de teste: esquema teste · ${lista.length} arquivo(s)\n`);

const env = { ...process.env, DATABASE_URL: url, DATABASE_URL_SERVIDOR: url };
const inicio = Date.now();
for (const arquivo of lista) {
  console.log(`\n=== ${arquivo}`);
  const r = spawnSync(process.execPath, [`testes/${arquivo}`], { cwd: new URL('..', import.meta.url), env, stdio: 'inherit' });
  if (r.status !== 0) {
    console.log(`\nPAROU em ${arquivo} (saída ${r.status}).`);
    process.exit(r.status ?? 1);
  }
}
console.log(`\nbaterias com banco: ${lista.length} arquivo(s) passaram em ${Math.round((Date.now() - inicio) / 1000)} s (esquema teste).`);
