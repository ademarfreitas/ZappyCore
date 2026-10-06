/**
 * Prova o webhook sem depender da Meta: sobe o servidor, bate nele e derruba.
 * Rodar com: npm run teste
 */
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';

const PORTA = 8099;
const BASE = `http://127.0.0.1:${PORTA}`;
const VERIFY = 'token-de-teste';
const SEGREDO = 'segredo-de-teste';

const ambiente = {
  ...process.env,
  PORT: String(PORTA),
  WHATSAPP_VERIFY_TOKEN: VERIFY,
  META_APP_SECRET: SEGREDO,
  WHATSAPP_TOKEN: '', // sem token: não tenta falar com a Meta
  WHATSAPP_PHONE_NUMBER_ID: '',
  MODO: '',
};

const servidor = spawn(process.execPath, ['src/servidor.js'], { env: ambiente, stdio: 'ignore' });

let passou = 0;
let falhou = 0;

function confere(nome, condicao, detalhe = '') {
  if (condicao) {
    passou++;
    console.log(`  ok   ${nome}`);
  } else {
    falhou++;
    console.log(`  FALHOU ${nome} ${detalhe}`);
  }
}

async function esperaSubir() {
  for (let i = 0; i < 200; i++) { // até 20 s: com a máquina ocupada (testes, antivírus) a subida passa de 5 s
    try {
      const r = await fetch(`${BASE}/saude`);
      if (r.ok) return true;
    } catch {
      /* ainda subindo */
    }
    await new Promise((r) => setTimeout(r, 100));
  }
  return false;
}

function assina(corpo) {
  return 'sha256=' + createHmac('sha256', SEGREDO).update(corpo).digest('hex');
}

const eventoExemplo = (id, texto) =>
  JSON.stringify({
    object: 'whatsapp_business_account',
    entry: [
      {
        id: '000',
        changes: [
          {
            value: {
              messaging_product: 'whatsapp',
              contacts: [{ profile: { name: 'Teste' }, wa_id: '5511999999999' }],
              messages: [
                { from: '5511999999999', id, timestamp: '1', type: 'text', text: { body: texto } },
              ],
            },
            field: 'messages',
          },
        ],
      },
    ],
  });

try {
  if (!(await esperaSubir())) throw new Error('servidor não subiu');
  console.log('\nverificação (GET)');

  let r = await fetch(`${BASE}/api/whatsapp?hub.mode=subscribe&hub.verify_token=${VERIFY}&hub.challenge=12345`);
  confere('token certo devolve 200', r.status === 200, `recebeu ${r.status}`);
  confere('devolve o desafio puro', (await r.text()) === '12345');

  r = await fetch(`${BASE}/api/whatsapp?hub.mode=subscribe&hub.verify_token=errado&hub.challenge=12345`);
  confere('token errado recusa com 403', r.status === 403, `recebeu ${r.status}`);

  console.log('\nrecebimento (POST)');

  const corpo = eventoExemplo('msg-1', '45 no mercado');
  r = await fetch(`${BASE}/api/whatsapp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': assina(corpo) },
    body: corpo,
  });
  confere('assinatura válida devolve 200', r.status === 200, `recebeu ${r.status}`);

  r = await fetch(`${BASE}/api/whatsapp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': 'sha256=' + '0'.repeat(64) },
    body: corpo,
  });
  confere('assinatura inválida recusa com 401', r.status === 401, `recebeu ${r.status}`);

  r = await fetch(`${BASE}/api/whatsapp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: corpo,
  });
  confere('sem assinatura recusa com 401', r.status === 401, `recebeu ${r.status}`);

  const recibo = JSON.stringify({
    entry: [{ changes: [{ value: { statuses: [{ id: 'x', status: 'delivered' }] } }] }],
  });
  r = await fetch(`${BASE}/api/whatsapp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': assina(recibo) },
    body: recibo,
  });
  confere('recibo de entrega não quebra', r.status === 200, `recebeu ${r.status}`);

  const vazio = JSON.stringify({ lixo: true });
  r = await fetch(`${BASE}/api/whatsapp`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': assina(vazio) },
    body: vazio,
  });
  confere('corpo inesperado não quebra', r.status === 200, `recebeu ${r.status}`);
} catch (erro) {
  falhou++;
  console.error('erro no teste:', erro.message);
} finally {
  // Espera o filho morrer de fato: sair no meio disso faz o libuv
  // estourar uma asserção no Windows.
  if (servidor.exitCode === null) {
    const morreu = new Promise((r) => servidor.once('exit', r));
    servidor.kill();
    await morreu;
  }
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
