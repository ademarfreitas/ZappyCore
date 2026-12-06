/**
 * Roda as migrações pendentes, em ordem, uma transação cada.
 * Usa a conexão DIRETA (sem pooler), porque o pooler engasga com DDL.
 *
 * Rodar com: npm run migrar
 */
import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';
import { conexao } from '../src/banco.js';

const PASTA = path.join(import.meta.dirname, '..', 'migracoes');

/**
 * A conexão direta é a mesma do pooler sem o "-pooler" no servidor, então é
 * derivada, não guardada. Guardar as duas criava uma cópia que sai de sincronia
 * — e sumia toda vez que o .env.local era salvo por fora.
 * DATABASE_URL_DIRETA ainda funciona, para quem quiser apontar para outro lugar.
 */
function urlDireta() {
  if (process.env.DATABASE_URL_DIRETA) return process.env.DATABASE_URL_DIRETA;
  const base = process.env.DATABASE_URL;
  if (!base) return null;
  return base.replace('-pooler', '');
}

// ?esquema=sandbox (ambiente de teste): tudo é criado nesse esquema, nunca no public
const { url, esquema } = conexao(urlDireta() ?? undefined);

if (!url) {
  console.error('DATABASE_URL ausente. Preencha o .env.local.');
  process.exit(1);
}
if (url.includes('-pooler')) {
  console.warn('AVISO: usando a conexão com pooler. DDL pode falhar.');
}

const cliente = new pg.Client({ connectionString: url });
await cliente.connect();
if (esquema) {
  await cliente.query(`CREATE SCHEMA IF NOT EXISTS ${esquema}`);
  await cliente.query(`SET search_path TO ${esquema}`);
}

const alvo = new URL(url);
console.log(`banco: ${alvo.pathname.slice(1)} em ${alvo.hostname.split('.').slice(1, 2)}${esquema ? ` · esquema ${esquema}` : ''}\n`);

await cliente.query(`
  CREATE TABLE IF NOT EXISTS migracao (
    arquivo  text PRIMARY KEY,
    rodada_em timestamptz NOT NULL DEFAULT now()
  )
`);

const { rows } = await cliente.query('SELECT arquivo FROM migracao');
const jaRodou = new Set(rows.map((r) => r.arquivo));

const arquivos = fs.readdirSync(PASTA).filter((f) => f.endsWith('.sql')).sort();
let aplicadas = 0;

for (const arquivo of arquivos) {
  if (jaRodou.has(arquivo)) {
    console.log(`  --   ${arquivo} (já rodou)`);
    continue;
  }
  const sql = fs.readFileSync(path.join(PASTA, arquivo), 'utf8');
  // CREATE INDEX CONCURRENTLY não pode rodar dentro de transação;
  // nesses casos, executa o SQL direto e registra a migração em seguida.
  const semTransacao = /CREATE\s+INDEX\s+CONCURRENTLY/i.test(sql);
  try {
    if (semTransacao) {
      await cliente.query(sql);
      await cliente.query('INSERT INTO migracao (arquivo) VALUES ($1)', [arquivo]);
    } else {
      await cliente.query('BEGIN');
      await cliente.query(sql);
      await cliente.query('INSERT INTO migracao (arquivo) VALUES ($1)', [arquivo]);
      await cliente.query('COMMIT');
    }
    console.log(`  ok   ${arquivo}`);
    aplicadas++;
  } catch (erro) {
    if (!semTransacao) await cliente.query('ROLLBACK');
    console.error(`\n  FALHOU ${arquivo}`);
    console.error(`  ${erro.message}`);
    if (erro.position) {
      const ate = sql.slice(0, Number(erro.position));
      console.error(`  linha ${ate.split('\n').length}`);
    }
    await cliente.end();
    process.exit(1);
  }
}

console.log(`\n${aplicadas} aplicada(s), ${arquivos.length - aplicadas} já estava(m) no banco.`);

const { rows: tabelas } = await cliente.query(
  `SELECT table_name FROM information_schema.tables
   WHERE table_schema = $1 ORDER BY table_name`, [esquema ?? 'public'],
);
console.log(`tabelas: ${tabelas.map((t) => t.table_name).join(', ')}`);

await cliente.end();
