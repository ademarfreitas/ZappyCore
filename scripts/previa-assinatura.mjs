/**
 * Prévia da assinatura paga no navegador: uma empresa em teste, o Asaas falso
 * e a Meta falsa — nenhum dinheiro, nenhuma mensagem de verdade. Imprime o
 * link de entrada. Ao sair (Ctrl+C), apaga a empresa de demonstração.
 *
 *   node --env-file=.env.local scripts/previa-assinatura.mjs
 *
 * Na página do Asaas falso não há o que pagar: para simular o pagamento,
 * abra http://127.0.0.1:8095/__pagar (paga a cobrança em aberto e avisa).
 * Só escuta em 127.0.0.1. scripts/ não sobe para produção (.gcloudignore).
 */
import http from 'node:http';
import { spawn } from 'node:child_process';
import { iniciaAsaasFalsa } from '../testes/asaas-falsa.mjs';
import { consulta, fecha } from '../src/banco.js';
import { criaLink } from '../src/acesso.js';
import { VERSAO_TERMOS } from '../src/juridico.js';

const PORTA = 8095, BASE = `http://127.0.0.1:${PORTA}`, TEL = '5534900005560', TOKEN_AVISO = 'aviso-da-previa';
const asaas = await iniciaAsaasFalsa(8096);
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const soma = (d) => new Date(Date.parse(`${hoje}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10);

await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, teste_ate, pix_chave)
  VALUES ('Doceria Demonstração','Doceria Demonstração','ambos',true,false,'nenhum',$1,'demo@exemplo.com') RETURNING id`, [soma(2)])).rows[0].id;
await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
const pessoa = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Demonstração',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'Cliente Exemplo')`, [casa]);

const filho = spawn(process.execPath, ['--import', new URL('../testes/meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
  cwd: new URL('..', import.meta.url), stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, PORT: String(PORTA + 100), APP_URL: BASE, WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000', META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v',
    ASAAS_TOKEN: asaas.chave, ASAAS_URL: asaas.base, ASAAS_AMBIENTE: 'sandbox', ASAAS_WEBHOOK_TOKEN: TOKEN_AVISO },
});

// Na frente do servidor: /__pagar simula o cliente pagando (e o aviso do Asaas); o resto passa direto.
const INTERNO = `http://127.0.0.1:${PORTA + 100}`;
http.createServer(async (req, res) => {
  if (req.url === '/__pagar') {
    const aberta = [...asaas.cobrancas.values()].find((c) => !c.deleted && ['PENDING', 'OVERDUE'].includes(c.status));
    if (!aberta) { res.writeHead(200, { 'content-type': 'text/plain; charset=utf-8' }).end('nenhuma cobrança em aberto'); return; }
    asaas.paga(aberta.id);
    await fetch(`${INTERNO}/api/assinatura/aviso`, { method: 'POST', headers: { 'content-type': 'application/json', 'asaas-access-token': TOKEN_AVISO },
      body: JSON.stringify({ id: `evt_previa_${Date.now()}`, event: 'PAYMENT_RECEIVED', payment: { id: aberta.id } }) });
    res.writeHead(303, { location: '/assinatura?feito=pago' }).end();
    return;
  }
  const corpo = await new Promise((ok) => { const p = []; req.on('data', (x) => p.push(x)); req.on('end', () => ok(Buffer.concat(p))); });
  const r = await fetch(INTERNO + req.url, { method: req.method, headers: { ...req.headers, host: `127.0.0.1:${PORTA}` }, body: ['GET', 'HEAD'].includes(req.method) ? undefined : corpo, redirect: 'manual' });
  const cab = {};
  r.headers.forEach((v, k) => { if (k !== 'content-encoding' && k !== 'transfer-encoding' && k !== 'content-length') cab[k] = v; });
  const sc = r.headers.getSetCookie?.() ?? [];
  if (sc.length) cab['set-cookie'] = sc;
  res.writeHead(r.status, cab).end(Buffer.from(await r.arrayBuffer()));
}).listen(PORTA, '127.0.0.1');

await new Promise((ok) => setTimeout(ok, 2500));
const { token } = await criaLink({ casaId: casa, pessoaId: pessoa, telefone: TEL });
console.log(`\nprévia da assinatura: ${BASE}/entrar?t=${token}&ir=%2Fassinatura\n`);

const sai = async () => {
  filho.kill();
  await consulta('DELETE FROM pagamento WHERE casa_id = $1', [casa]).catch(() => {});
  await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await consulta('DELETE FROM conversa WHERE telefone = $1', [TEL]).catch(() => {});
  await consulta(`DELETE FROM evento_cobranca WHERE id LIKE 'evt_previa_%'`).catch(() => {});
  await asaas.fecha(); await fecha(); process.exit(0);
};
process.on('SIGINT', sai); process.on('SIGTERM', sai);
