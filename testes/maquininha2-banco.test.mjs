/**
 * Stone e Cielo no PDV de ponta a ponta (servidor, banco e as duas operadoras
 * de mentira): configurar com as credenciais cifradas, cobrar, o aviso da
 * Stone antecipar a aprovação, vender, cancelar a venda com o estorno
 * falhando — e a mesma aprovação NÃO pagar uma segunda venda (achado 12 da
 * auditoria de 07/10).
 */
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { criaProduto } = await import('../src/cadastro.js');
const { iniciaAdquirentesFalsos, STONE_FALSA, CIELO_FALSA } = await import('./adquirentes-falso.mjs');
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');
const fake = await iniciaAdquirentesFalsos(0);

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TELS = ['5534900006411'];
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const casas = [];
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('MAQ2','Loja Maquininhas','produto',false,false,'pdv',$1) RETURNING id`, [`${Number(hoje.slice(0, 4)) + 1}-12-31`])).rows[0].id;
  casas.push(casa);
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Bia Dona',$2,'titular',$3,now()) RETURNING id`, [casa, TELS[0], VERSAO_TERMOS])).rows[0].id;
  const prod = (await criaProduto(casa, { nome: 'Item Maq', preco: 80, custo: 30, estoque: 100, estoque_minimo: 0 })).produto;

  const PORTA = 8201, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1, STONE_API: fake.url, CIELO_API: fake.url, TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-maq2' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const s = (await abreSessao(casa, dona, 'teste')).sessao;
  const L = { ck: `sessao=${s}`, form: createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32) };
  const pega = (c) => fetch(BASE + c, { headers: { cookie: L.ck }, redirect: 'manual' });
  const posta = (c, dados) => fetch(BASE + c, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: L.ck }, body: new URLSearchParams(dados).toString() });
  const pj = (c, corpo) => fetch(BASE + c, { method: 'POST', headers: { 'content-type': 'application/json', 'x-form': L.form, origin: BASE, cookie: L.ck }, body: JSON.stringify(corpo) });
  const vende = (corpo) => pj('/pdv/venda', { envio: randomUUID(), ...corpo });
  const estado = async (id) => (await pega(`/pdv/maquininha/${id}`)).json();
  const item = { produtoId: prod.id, descricao: prod.nome, quantidade: 1, preco: 80, precoTabela: 80 };
  await posta('/pdv/abrir', { form: L.form, fundo: '0', operador: 'Bia' });

  console.log('\nStone');
  let r = await posta('/pdv/config', { form: L.form, acao: 'maquininha', provedor: 'stone', stone_chave: 'sk_errada', stone_parceiro: STONE_FALSA.parceiro, stone_serial: '6C582505' });
  let t = await r.text();
  confere('chave que não é da Stone: recusa', /não parece uma Secret Key/.test(t));
  r = await posta('/pdv/config', { form: L.form, acao: 'maquininha', provedor: 'stone', stone_chave: STONE_FALSA.chave, stone_parceiro: STONE_FALSA.parceiro, stone_serial: '6C582505' });
  t = await r.text();
  const cfg = (await consulta(`SELECT pdv_config->'maquininha' AS m FROM casa WHERE id = $1`, [casa])).rows[0].m;
  confere('salva: a chave cifrada (nunca em claro, nem na tela)', /Maquininha salva/.test(t) && cfg.credencial?.dado && !JSON.stringify(cfg).includes(STONE_FALSA.chave) && !t.includes(STONE_FALSA.chave) && cfg.deviceId === '6C582505');
  t = await (await pega('/pdv')).text();
  confere('a tela de venda sabe que o cartão está integrado à Stone', /"cartao":true,"pix":false/.test(t) && t.includes('maquininha Stone'));
  let j = await (await pj('/pdv/maquininha', { forma: 'debito', valor: 80 })).json();
  const cobS = j.id;
  const pedS = [...fake.stone.values()].pop();
  confere('a cobrança vira pedido direto para a maquininha: R$ 80 em centavos, débito, no número de série', j.ok && pedS?.amount === 8000
    && pedS.poi_payment_settings.devices_serial_number[0] === '6C582505' && pedS.poi_payment_settings.payment_setup.type === 'debit', JSON.stringify(j));
  confere('antes de pagar: aguardando', (await estado(cobS)).estado === 'aguardando');
  fake.pagaStone(pedS.id, { bandeira: 'MasterCard', final: '5555' });
  const getsAntes = fake.pedidos.filter((p) => p.metodo === 'GET' && p.caminho.includes(pedS.id)).length;
  const logo = await estado(cobS);
  confere('pago, mas a Stone pede consulta espaçada: dentro de 10 s, sem chamar a Stone de novo', logo.estado === 'aguardando'
    && fake.pedidos.filter((p) => p.metodo === 'GET' && p.caminho.includes(pedS.id)).length === getsAntes);
  r = await fetch(`${BASE}/pdv/maquininha/aviso/stone`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'charge.paid', data: { order: { id: pedS.id }, status: 'paid' } }) });
  const ap = await estado(cobS);
  confere('o aviso da Stone (webhook) faz consultar na hora: aprovado, Master, autorização e final', r.status === 200 && ap.estado === 'aprovado' && ap.bandeira === 'master' && /^A\d+$/.test(ap.autorizacao ?? '') && ap.final === '5555', JSON.stringify(ap));
  confere('pago: o pedido foi fechado na Stone (PATCH …/closed paid)', fake.pedidos.some((p) => p.metodo === 'PATCH' && p.caminho === `/core/v5/orders/${pedS.id}/closed` && p.corpo?.status === 'paid'));
  r = await fetch(`${BASE}/pdv/maquininha/aviso/stone`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'charge.paid', data: { order: { id: 'or_de_outro' }, status: 'paid' } }) });
  confere('aviso de pedido que não é nosso: 200 e nada muda', r.status === 200);

  r = await vende({ itens: [item], pagamentos: [{ forma: 'debito', valor: 80, cobranca: cobS }] });
  j = await r.json();
  const venda1 = j.vendaId;
  const vp = (await consulta('SELECT bandeira, autorizacao FROM venda_pagamento WHERE venda_id = $1', [venda1])).rows[0];
  confere('vende com a aprovação da Stone: bandeira e autorização da maquininha', j.ok && vp?.bandeira === 'master' && vp.autorizacao === ap.autorizacao, JSON.stringify(j));

  console.log('\nachado 12: venda cancelada com estorno falhando');
  r = await posta(`/pdv/vendas/${venda1}/cancelar`, { form: L.form });
  const loc = decodeURIComponent(r.headers.get('location') ?? '');
  const cobDepois = (await consulta('SELECT estado, venda_id, usada_em FROM pdv_cobranca WHERE id = $1', [cobS])).rows[0];
  confere('cancela a venda; o estorno na Stone não sai pela API e o operador é avisado', r.status === 303 && /Venda cancelada/.test(loc) && /estorno na maquininha/.test(loc), loc);
  confere('a cobrança continua aprovada, solta da venda, mas marcada como usada', cobDepois.estado === 'aprovado' && cobDepois.venda_id === null && !!cobDepois.usada_em, JSON.stringify(cobDepois));
  r = await vende({ itens: [item], pagamentos: [{ forma: 'debito', valor: 80, cobranca: cobS }] });
  j = await r.json();
  confere('a mesma aprovação NÃO paga uma segunda venda', r.status === 422 && /já pagou uma venda que foi cancelada/.test(j.erro ?? ''), JSON.stringify(j));
  confere('e nenhuma venda nova foi gravada', (await consulta(`SELECT count(*)::int n FROM venda WHERE casa_id = $1`, [casa])).rows[0].n === 0);
  confere('a tela de acompanhar mostra a cobrança como usada', (await estado(cobS)).usada === true);

  console.log('\nCielo LIO');
  r = await posta('/pdv/config', { form: L.form, acao: 'maquininha', provedor: 'cielo', cielo_client: CIELO_FALSA.clientId, cielo_token: CIELO_FALSA.accessToken, cielo_merchant: CIELO_FALSA.merchantId, cielo_ambiente: 'sandbox' });
  t = await r.text();
  const cfgC = (await consulta(`SELECT pdv_config->'maquininha' AS m FROM casa WHERE id = $1`, [casa])).rows[0].m;
  confere('salva a Cielo: credenciais cifradas, a da Stone some', /Maquininha salva/.test(t) && !JSON.stringify(cfgC).includes(CIELO_FALSA.accessToken) && !JSON.stringify(cfgC).includes(CIELO_FALSA.clientId) && cfgC.publico?.merchantId === CIELO_FALSA.merchantId && cfgC.deviceId === null);
  j = await (await pj('/pdv/maquininha', { forma: 'credito', valor: 80 })).json();
  const cobC = j.id;
  const pedC = [...fake.cielo.values()].pop();
  confere('a cobrança vira pedido na Cielo (DRAFT → PLACE): R$ 80 em centavos, liberado para a LIO', j.ok && pedC?.price === 8000 && pedC.status === 'ENTERED' && pedC.number === `ZC-${cobC}`
    && fake.pedidos.some((p) => p.metodo === 'PUT' && p.busca === '?operation=PLACE'), JSON.stringify(j));
  confere('na LIO, sem pagar: aguardando', (await estado(cobC)).estado === 'aguardando');
  fake.pagaCielo(pedC.id, { bandeira: 'MASTERCARD' });
  const apC = await estado(cobC);
  confere('pago na LIO: aprovado, Master, autorização e final 0007; o pedido é fechado', apC.estado === 'aprovado' && apC.bandeira === 'master' && apC.final === '0007' && pedC.status === 'CLOSED', JSON.stringify(apC));
  r = await vende({ itens: [item], pagamentos: [{ forma: 'credito', valor: 80, cobranca: cobC }] });
  confere('vende com a aprovação da Cielo', r.status === 200 && (await r.json()).ok);
  j = await (await pj('/pdv/maquininha', { forma: 'debito', valor: 30 })).json();
  const pedC2 = [...fake.cielo.values()].pop();
  r = await pj(`/pdv/maquininha/${j.id}/cancelar`, {});
  confere('cancelar a cobrança não paga: cancela o pedido na Cielo', (await r.json()).ok && pedC2.status === 'CANCELED' && (await estado(j.id)).estado === 'cancelado');
  confere('o servidor não reclamou de nada', !saida.some((l) => l.startsWith('ERR')), saida.filter((l) => l.startsWith('ERR')).slice(0, 3).join(' | '));
} catch (e) {
  confere('a suíte quebrou', false, e.stack);
} finally {
  if (filho) filho.kill();
  await fake.fecha();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
