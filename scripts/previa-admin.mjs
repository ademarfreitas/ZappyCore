/**
 * Prévia do console (/admin) no navegador: sobe o servidor em 127.0.0.1:8093
 * com a Meta falsa (nada sai para WhatsApp) e um administrador TEMPORÁRIO,
 * com senha gerada aqui. Ao sair (Ctrl+C), o administrador temporário é apagado.
 *
 *   node --env-file=.env.local scripts/previa-admin.mjs
 *
 * Os dados são os do banco (clientes reais). Só escuta em 127.0.0.1.
 */
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { hashDeSenha } from '../src/admin-acesso.js';
import { consulta, fecha } from '../src/banco.js';

const EMAIL = 'previa-admin@zappy.test';
const senha = randomBytes(12).toString('base64url');
await consulta('DELETE FROM admin_usuario WHERE email = $1', [EMAIL]);
await consulta('INSERT INTO admin_usuario (email, senha_hash, senha_em) VALUES ($1, $2, now())', [EMAIL, await hashDeSenha(senha)]);
const filho = spawn(process.execPath, ['--import', new URL('../testes/meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
  cwd: new URL('..', import.meta.url), stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, PORT: '8093', APP_URL: 'http://127.0.0.1:8093', ADMIN_EMAILS: EMAIL, WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000' },
});
console.log(`\nprévia do console: http://127.0.0.1:8093/admin/entrar\n  e-mail: ${EMAIL}\n  senha:  ${senha}\n`);
const sai = async () => { filho.kill(); await consulta('DELETE FROM admin_usuario WHERE email = $1', [EMAIL]).catch(() => {}); await fecha(); process.exit(0); };
process.on('SIGINT', sai); process.on('SIGTERM', sai);
