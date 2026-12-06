#!/usr/bin/env node
/**
 * Troca o plano da Ademar Imports para Enterprise.
 *
 * Uso: node scripts/trocar-plano-ademar.mjs
 *
 * Este script:
 * 1. Busca a empresa pelo nome (case insensitive)
 * 2. Troca o plano para 'enterprise' com vigência de 1 ano
 * 3. Grava o histórico em plano_historico
 *
 * Requer: DATABASE_URL no .env.local (mesma do npm run migrar)
 */

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import pg from 'pg';

const { Client } = pg;

// Carrega DATABASE_URL do .env.local
const envPath = resolve(process.cwd(), '.env.local');
let envContent;
try {
  envContent = readFileSync(envPath, 'utf8');
} catch (e) {
  console.error('❌ Arquivo .env.local não encontrado. Execute este script da raiz do projeto.');
  process.exit(1);
}

const match = envContent.match(/^DATABASE_URL=(.+)$/m);
if (!match) {
  console.error('❌ DATABASE_URL não encontrada no .env.local');
  process.exit(1);
}

const DATABASE_URL = match[1].trim();

async function trocarPlano() {
  const cliente = new Client({ connectionString: DATABASE_URL });

  try {
    await cliente.connect();
    console.log('✅ Conectado ao banco de produção\n');

    // 1. Buscar a Ademar Imports
    const resultado = await cliente.query(
      'SELECT id, nome, plano, plano_ate FROM casa WHERE nome ILIKE $1 LIMIT 1',
      ['%ademar%import%']
    );

    if (resultado.rows.length === 0) {
      console.error('❌ Ademar Imports não encontrada');
      process.exit(1);
    }

    const empresa = resultado.rows[0];
    console.log(`📋 Empresa encontrada:`);
    console.log(`   ID: ${empresa.id}`);
    console.log(`   Nome: ${empresa.nome}`);
    console.log(`   Plano atual: ${empresa.plano || 'nenhum'}`);
    console.log(`   Vigência atual: ${empresa.plano_ate || 'sem vigência'}\n`);

    // 2. Atualizar para Enterprise (vigência: 1 ano a partir de hoje)
    const novaVigencia = new Date();
    novaVigencia.setFullYear(novaVigencia.getFullYear() + 1);
    const vigenciaISO = novaVigencia.toISOString().slice(0, 10);

    await cliente.query('BEGIN');

    // Atualiza a tabela casa
    await cliente.query(
      `UPDATE casa
       SET plano = $2,
           plano_ate = $3,
           plano_ciclo = $4,
           plano_desde = now()
       WHERE id = $1`,
      [empresa.id, 'enterprise', vigenciaISO, 'mensal']
    );

    // Grava o histórico
    await cliente.query(
      `INSERT INTO plano_historico (casa_id, de, para, ate, ciclo, origem)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [empresa.id, empresa.plano, 'enterprise', vigenciaISO, 'mensal', 'console-ademar-imports']
    );

    await cliente.query('COMMIT');

    console.log('✅ Plano atualizado com sucesso!');
    console.log(`   Novo plano: enterprise`);
    console.log(`   Nova vigência: ${vigenciaISO}`);
    console.log(`   Ciclo: mensal`);
    console.log(`   Origem: console-ademar-imports\n`);

    // 3. Verificar a mudança
    const verificacao = await cliente.query(
      'SELECT id, nome, plano, plano_ate, plano_ciclo FROM casa WHERE id = $1',
      [empresa.id]
    );

    console.log('🔍 Verificação:');
    console.log(`   ${JSON.stringify(verificacao.rows[0], null, 2)}`);

  } catch (erro) {
    await cliente.query('ROLLBACK').catch(() => {});
    console.error('❌ Erro:', erro.message);
    process.exit(1);
  } finally {
    await cliente.end();
  }
}

trocarPlano();