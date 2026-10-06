/**
 * O ambiente de teste: o MESMO banco Neon, outro esquema (`sandbox`).
 *
 * A URL é derivada da DATABASE_URL do .env.local (conexão direta, sem pooler,
 * + `?esquema=sandbox`) — nenhuma senha é copiada para outro arquivo. Com
 * ela, src/banco.js põe o search_path SÓ no esquema de teste: nada do que
 * roda aqui lê ou grava o dado de produção (esquema public).
 *
 * Usado por scripts/sandbox.mjs (o ambiente no navegador) e
 * scripts/testes-sandbox.mjs (as baterias de teste com banco).
 */
import { spawnSync } from 'node:child_process';

export const ESQUEMA = 'sandbox';

/** `esquema`: sandbox (o ambiente no navegador) ou teste (as baterias automáticas — separadas, para um não mexer no dado do outro). */
export function urlDoSandbox(base = process.env.DATABASE_URL, esquema = ESQUEMA) {
  if (!base) throw new Error('DATABASE_URL ausente: rode com --env-file=.env.local');
  const u = new URL(base.replace('-pooler', ''));
  if (u.searchParams.get('esquema')) return u.toString();
  u.searchParams.set('esquema', esquema);
  return u.toString();
}

/** Garante o esquema com todas as migrações (idempotente). */
export function migraSandbox(url = urlDoSandbox()) {
  const r = spawnSync(process.execPath, ['scripts/migrar.mjs'], {
    cwd: new URL('..', import.meta.url), encoding: 'utf8',
    env: { ...process.env, DATABASE_URL: url, DATABASE_URL_DIRETA: '' },
  });
  if (r.status !== 0) throw new Error(`migração do sandbox falhou:\n${r.stdout}\n${r.stderr}`);
  const aplicadas = r.stdout.match(/(\d+) aplicada/)?.[1] ?? '0';
  return Number(aplicadas);
}
