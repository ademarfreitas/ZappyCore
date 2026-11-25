/**
 * Ajuda dos testes do ambiente do contador que sobem o servidor de verdade:
 * sobeServidor() e um navegador mínimo (cookie + token do formulário).
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';

export async function sobeServidor(porta) {
  const base = `http://127.0.0.1:${porta}`;
  const saida = [];
  const filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: {
      PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '', TZ: 'America/Sao_Paulo', PORT: String(porta), APP_URL: base,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000',
      WHATSAPP_NUMERO_PUBLICO: '5534999990000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stdout.on('data', (b) => saida.push(...String(b).split('\n')));
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').map((l) => `ERR ${l}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  return { filho, base, saida };
}

/** Um "navegador": GET/POST com o cookie e o token do formulário já postos. */
export function navegador(base, { cookie, form, ip = '10.1.1.1' }) {
  const cab = (extra = {}) => ({ cookie, 'x-forwarded-for': ip, ...extra });
  return {
    pega: (c) => fetch(base + c, { redirect: 'manual', headers: cab() }),
    posta: (c, dados = {}, { origem = base, semForm = false } = {}) => fetch(base + c, {
      method: 'POST', redirect: 'manual', headers: cab({ 'content-type': 'application/x-www-form-urlencoded', origin: origem }),
      body: (() => { const p = new URLSearchParams(); if (!semForm) p.append('form', form); for (const [k, v] of Object.entries(dados)) for (const x of [].concat(v)) p.append(k, x); return p.toString(); })(),
    }),
  };
}

export const formDoEscritorio = (token, tokenDoFormulario) => tokenDoFormulario(token);
export const formDaEmpresa = (sessao) => createHash('sha256').update(`form:${sessao}`).digest('hex').slice(0, 32);
