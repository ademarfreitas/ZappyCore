/**
 * Usuário do banco só para o app: lê e grava dados, NÃO mexe em tabela.
 *
 * Hoje o app conecta como o dono do banco — o mesmo que cria e apaga tabelas.
 * Uma injeção de SQL com esse usuário pode dar DROP TABLE. Com este, o pior
 * caso é o que a própria aplicação já faz.
 *
 *   · cria o papel `app_financas` (ou troca a senha, se a URL guardada sumiu)
 *   · dá SELECT/INSERT/UPDATE/DELETE nas tabelas, e o mesmo nas que vierem
 *   · TESTA antes de guardar: consegue ler, consegue gravar, é recusado no DDL
 *   · guarda a URL no Secret Manager como DATABASE_URL_APP
 *
 * A senha é gerada aqui e nunca é impressa. O .env.local continua com o dono:
 * é ele que roda migração e teste.
 *
 * Rodar com: npm run usuario-app
 */
import { randomBytes } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import pg from 'pg';

const PAPEL = 'app_financas';
const SEGREDO = 'DATABASE_URL_APP';
const PROJETO = 'financas-da-casa-2026';

const gcloud = (args, entrada) => execFileSync('gcloud', args, {
  env: { ...process.env, CLOUDSDK_ACTIVE_CONFIG_NAME: 'financas' },
  input: entrada, stdio: ['pipe', 'pipe', 'pipe'], shell: process.platform === 'win32',
}).toString().trim();

const projeto = gcloud(['config', 'get-value', 'project']);
if (projeto !== PROJETO) {
  console.log(`PAREI. Projeto alcançado: ${projeto} — esperado: ${PROJETO}. Nada foi feito.`);
  process.exit(1);
}

const dono = process.env.DATABASE_URL;
if (!dono) { console.log('DATABASE_URL ausente.'); process.exit(1); }
const direta = dono.replace('-pooler', '');

let temSegredo = true;
try { gcloud(['secrets', 'describe', SEGREDO, '--format=value(name)']); } catch { temSegredo = false; }

const adm = new pg.Client({ connectionString: direta });
await adm.connect();
const existe = (await adm.query('SELECT 1 FROM pg_roles WHERE rolname = $1', [PAPEL])).rowCount > 0;
const banco = (await adm.query('SELECT current_database() AS d')).rows[0].d;
const donoDasTabelas = (await adm.query('SELECT current_user AS u')).rows[0].u;

// Só letras e números: entra no SQL sem precisar escapar nada.
const novaSenha = () => randomBytes(48).toString('base64').replace(/[^A-Za-z0-9]/g, '').slice(0, 40);
let senha = null;
if (!existe) {
  senha = novaSenha();
  await adm.query(`CREATE ROLE ${PAPEL} LOGIN PASSWORD '${senha}' NOSUPERUSER NOCREATEDB NOCREATEROLE`);
  console.log(`papel ${PAPEL} criado`);
} else if (!temSegredo) {
  senha = novaSenha();
  await adm.query(`ALTER ROLE ${PAPEL} PASSWORD '${senha}'`);
  console.log(`papel ${PAPEL} já existia, sem URL guardada — senha trocada`);
} else {
  console.log(`papel ${PAPEL} e ${SEGREDO} já existem`);
}

// Permissões: sempre reaplicadas (idempotente), incluindo as tabelas futuras.
await adm.query(`
  GRANT CONNECT ON DATABASE "${banco}" TO ${PAPEL};
  GRANT USAGE ON SCHEMA public TO ${PAPEL};
  REVOKE CREATE ON SCHEMA public FROM ${PAPEL};
  GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO ${PAPEL};
  GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO ${PAPEL};
  ALTER DEFAULT PRIVILEGES FOR ROLE ${donoDasTabelas} IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${PAPEL};
  ALTER DEFAULT PRIVILEGES FOR ROLE ${donoDasTabelas} IN SCHEMA public GRANT USAGE, SELECT ON SEQUENCES TO ${PAPEL};
`);
// a tabela de controle das migrações é do dono, não do app
await adm.query(`REVOKE ALL ON TABLE migracao FROM ${PAPEL}`).catch(() => {});
console.log('permissões aplicadas: ler e gravar dados, nada de estrutura');
await adm.end();

if (!senha) process.exit(0);

// A URL do app: a mesma do pooler, com o usuário e a senha novos.
const u = new URL(dono);
u.username = PAPEL;
u.password = senha;
const urlApp = u.toString();

// TESTA ANTES DE GUARDAR — pelo pooler, que é por onde o app vai passar.
const app = new pg.Client({ connectionString: urlApp });
await app.connect();
const falhas = [];
try {
  await app.query('SELECT count(*) FROM casa');
  await app.query('SELECT count(*) FROM conta'); // a view também
  await app.query('BEGIN');
  const id = (await app.query("INSERT INTO casa (nome) VALUES ('teste de permissão') RETURNING id")).rows[0].id;
  await app.query('UPDATE casa SET nome = nome WHERE id = $1', [id]);
  await app.query('DELETE FROM casa WHERE id = $1', [id]);
  await app.query('ROLLBACK');
} catch (e) {
  falhas.push(`ler/gravar: ${e.code ?? e.message}`);
  await app.query('ROLLBACK').catch(() => {});
}
for (const [nome, sql] of [
  ['criar tabela', 'CREATE TABLE teste_ddl_proibido (id int)'],
  ['apagar tabela', 'DROP TABLE casa'],
  ['alterar tabela', 'ALTER TABLE casa ADD COLUMN teste_ddl int'],
  ['mexer nas migrações', 'DELETE FROM migracao'],
]) {
  try {
    await app.query(sql);
    falhas.push(`${nome}: PERMITIDO — não deveria`);
  } catch (e) {
    if (e.code !== '42501' && e.code !== '42P01') falhas.push(`${nome}: recusado com código inesperado ${e.code}`);
  }
}
await app.end();

if (falhas.length) {
  console.log('PAREI. O usuário novo não se comportou como deveria — nada foi guardado:');
  for (const f of falhas) console.log(`  · ${f}`);
  process.exit(1);
}
console.log('testado: lê e grava; criar, alterar e apagar tabela são recusados');

gcloud(temSegredo
  ? ['secrets', 'versions', 'add', SEGREDO, '--data-file=-']
  : ['secrets', 'create', SEGREDO, '--replication-policy=automatic', '--data-file=-'], urlApp);
console.log(`${SEGREDO} guardada no Secret Manager`);
