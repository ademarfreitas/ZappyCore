/**
 * Prévia do site de venda (/, /para/…, /comecar, /planos) em 127.0.0.1:8094,
 * sem banco e com a Meta falsa. Um número de WhatsApp de exemplo faz o botão
 * "Testar grátis" funcionar (5500000000000 não é de ninguém).
 *
 *   node scripts/previa-site.mjs
 */
import { spawn } from 'node:child_process';

const filho = spawn(process.execPath, ['--import', new URL('../testes/meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
  cwd: new URL('..', import.meta.url), stdio: 'inherit',
  env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, PORT: '8094', APP_URL: 'http://127.0.0.1:8094', TZ: 'America/Sao_Paulo',
    WHATSAPP_NUMERO_PUBLICO: process.env.WHATSAPP_NUMERO_PUBLICO ?? '5500000000000', CONTATO_EMAIL: 'contato@exemplo.com.br' },
});
const sai = () => { filho.kill(); process.exit(0); };
process.on('SIGINT', sai); process.on('SIGTERM', sai);
