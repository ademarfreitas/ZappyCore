/**
 * Maquininha sem banco: o que o Mercado Pago responde vira o estado certo,
 * a bandeira certa, e a configuração nunca expõe o token. As chamadas de
 * verdade (com banco e o Mercado Pago falso) estão em pdv-banco.test.mjs.
 */
import { bandeiraDoMp, estadoDoMp, resumoMaquininha, credenciaisDoForm, PROVEDORES } from '../src/pdv/maquininha.js';
import { corpoDoPedidoStone, estadoDaStone, pedidoDoAvisoStone, STONE } from '../src/pdv/maquininha-stone.js';
import { corpoDoPedidoCielo, estadoDaCielo, CIELO } from '../src/pdv/maquininha-cielo.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 300)}`); }
};

console.log('\nbandeira');
confere('crédito e débito do Mercado Pago viram a nossa bandeira', bandeiraDoMp('visa') === 'visa' && bandeiraDoMp('debvisa') === 'visa' && bandeiraDoMp('master') === 'master'
  && bandeiraDoMp('debmaster') === 'master' && bandeiraDoMp('debelo') === 'elo' && bandeiraDoMp('amex') === 'amex' && bandeiraDoMp('hipercard') === 'hiper');
confere('desconhecida = outra; nada = nula', bandeiraDoMp('cabal') === 'outra' && bandeiraDoMp(null) === null);

console.log('\nestado da cobrança');
confere('na maquininha: aguardando, com a instrução', estadoDoMp({ state: 'ON_TERMINAL' }, null).estado === 'aguardando' && /cartão/.test(estadoDoMp({ state: 'ON_TERMINAL' }, null).etapa));
confere('aprovado pelo pagamento', estadoDoMp({ state: 'FINISHED' }, { status: 'approved' }).estado === 'aprovado');
confere('recusado com o motivo em português', estadoDoMp({ state: 'FINISHED' }, { status: 'rejected', status_detail: 'cc_rejected_insufficient_amount' }).motivo === 'Saldo ou limite insuficiente.');
confere('cancelada, abandonada e erro', estadoDoMp({ state: 'CANCELED' }).estado === 'cancelado' && estadoDoMp({ state: 'ABANDONED' }).estado === 'cancelado' && estadoDoMp({ state: 'ERROR' }).estado === 'erro');

console.log('\nconfiguração');
confere('sem configuração: sem integração', !resumoMaquininha({}).integrada && resumoMaquininha({}).provedor === 'nenhum');
confere('simulada: cartão e Pix integrados', resumoMaquininha({ maquininha: { provedor: 'simulada' } }).integrada && resumoMaquininha({ maquininha: { provedor: 'simulada' } }).pixIntegrado);
const mp = resumoMaquininha({ maquininha: { provedor: 'mercadopago', token: { dado: 'xx', versao: 1 } } });
confere('Mercado Pago sem maquininha escolhida: só o Pix', mp.pixIntegrado && !mp.integrada);
const mp2 = resumoMaquininha({ maquininha: { provedor: 'mercadopago', deviceId: 'MAQ-1', token: { dado: 'xx', versao: 1 } } });
confere('com token e maquininha: tudo; o resumo nunca leva o token', mp2.integrada && mp2.temToken && !JSON.stringify(mp2).includes('xx'));
confere('provedores conhecidos', Object.keys(PROVEDORES).join() === 'nenhum,simulada,mercadopago,stone,cielo');
const st = resumoMaquininha({ maquininha: { provedor: 'stone', deviceId: 'SER123', credencial: { dado: 'yy', versao: 1 }, publico: { parceiro: 'PARC1' } } });
confere('Stone com credencial e número de série: cartão integrado, Pix não (é no terminal); sem segredo no resumo', st.integrada && !st.pixIntegrado && st.parceiro === 'PARC1' && !JSON.stringify(st).includes('yy'));
confere('Stone sem número de série: não integrada', !resumoMaquininha({ maquininha: { provedor: 'stone', credencial: { dado: 'yy', versao: 1 } } }).integrada);
confere('Cielo com credencial: integrada', resumoMaquininha({ maquininha: { provedor: 'cielo', credencial: { dado: 'yy', versao: 1 } } }).integrada);

console.log('\ncredenciais de Stone e Cielo');
confere('Stone: Secret Key tem de começar com sk_', !!credenciaisDoForm('stone', { stone_chave: 'abc', stone_parceiro: 'PARCEIRO1' }).erro);
confere('Stone: chave e parceiro certos', credenciaisDoForm('stone', { stone_chave: 'sk_teste1234567', stone_parceiro: 'PARCEIRO1' }).cred?.chave === 'sk_teste1234567');
confere('Stone: em branco mantém o guardado', credenciaisDoForm('stone', { stone_chave: '', stone_parceiro: '' }, { chave: 'sk_antiga12345', parceiro: 'PARC99' }).cred?.parceiro === 'PARC99');
confere('Cielo: precisa das três credenciais', !!credenciaisDoForm('cielo', { cielo_client: 'cli123456', cielo_token: '' }).erro
  && credenciaisDoForm('cielo', { cielo_client: 'cli123456', cielo_token: 'tok123456', cielo_merchant: 'mer123456', cielo_ambiente: 'sandbox' }).cred?.ambiente === 'sandbox');

console.log('\nStone (Connect 2.0)');
const ped = corpoDoPedidoStone({ valor: 123.45, forma: 'credito', parcelas: 3, serial: '6C582505', ref: 'ZC-1', empresa: 'Loja X' });
confere('pedido direto: centavos, aberto, na maquininha certa, crédito 3x do lojista', ped.items[0].amount === 12345 && ped.closed === false
  && ped.poi_payment_settings.devices_serial_number[0] === '6C582505' && ped.poi_payment_settings.payment_setup.type === 'credit'
  && ped.poi_payment_settings.payment_setup.installments === 3 && ped.poi_payment_settings.payment_setup.installment_type === 'merchant' && ped.customer.name === 'Loja X');
confere('débito: 1 parcela', corpoDoPedidoStone({ valor: 10, forma: 'debito', serial: 'S', ref: 'R' }).poi_payment_settings.payment_setup.type === 'debit');
const pago = estadoDaStone({ status: 'paid', closed: true, charges: [{ id: 'ch_1', status: 'paid', metadata: { scheme_name: 'MasterCard', authorization_code: 'M21111' }, last_transaction: { card: { last_four_digits: '4321' } } }] });
confere('pago: bandeira, autorização e final do cartão', pago.estado === 'aprovado' && pago.bandeira === 'master' && pago.autorizacao === 'M21111' && pago.final === '4321' && pago.pagamento === 'ch_1', JSON.stringify(pago));
confere('pendente, cancelado e falhou', estadoDaStone({ status: 'pending', charges: [] }).estado === 'aguardando' && estadoDaStone({ status: 'canceled' }).estado === 'cancelado' && estadoDaStone({ status: 'failed' }).estado === 'recusado');
confere('o aviso da Stone traz o id do pedido em data.order.id', pedidoDoAvisoStone({ type: 'charge.paid', data: { order: { id: 'or_abc123' } } }) === 'or_abc123' && pedidoDoAvisoStone({ data: { order: { id: '../x' } } }) === null);
// o adaptador com um fetch falso: o que vai para a Stone
const chamadas = [];
const fetchStone = async (url, op) => {
  chamadas.push({ url, metodo: op.method, cab: op.headers, corpo: op.body ? JSON.parse(op.body) : null });
  if (op.method === 'POST') return new Response(JSON.stringify({ id: 'or_novo1', status: 'pending', closed: false }), { status: 200 });
  if (op.method === 'GET') return new Response(JSON.stringify({ id: 'or_novo1', status: 'paid', closed: false, charges: [{ id: 'ch_9', status: 'paid', metadata: { scheme_name: 'Visa', authorization_code: 'A1' } }] }), { status: 200 });
  return new Response('{}', { status: 200 });
};
const credSt = { chave: 'sk_teste1234567', parceiro: 'PARC1', serial: '6C582505' };
const criado = await STONE.cria(credSt, { valor: 50, forma: 'debito', ref: 'ZC-9' }, { fetch: fetchStone });
confere('cria: POST /core/v5/orders com Basic (chave + ":") e ServiceRefererName', criado.ext === 'or_novo1' && /\/core\/v5\/orders$/.test(chamadas[0].url) && chamadas[0].metodo === 'POST'
  && chamadas[0].cab.authorization === `Basic ${Buffer.from('sk_teste1234567:').toString('base64')}` && chamadas[0].cab.ServiceRefererName === 'PARC1' && chamadas[0].corpo.items[0].amount === 5000, JSON.stringify(chamadas[0]));
const visto = await STONE.consulta(credSt, { ext_id: 'or_novo1' }, { fetch: fetchStone });
confere('consulta: GET do pedido e, pago, fecha o pedido (PATCH …/closed paid)', visto.estado === 'aprovado' && visto.bandeira === 'visa'
  && chamadas.some((c) => c.metodo === 'PATCH' && /\/orders\/or_novo1\/closed$/.test(c.url) && c.corpo.status === 'paid'));
let estornou = null;
try { await STONE.estorna(credSt, {}); estornou = true; } catch (e) { estornou = e.amigavel ? false : null; }
confere('estorno: a Stone não tem pela API (falha amigável — o operador estorna na maquininha)', estornou === false);

console.log('\nCielo LIO (integração remota)');
const pc = corpoDoPedidoCielo({ valor: 19.9, ref: 'ZC-2' });
confere('pedido: DRAFT, preço e item em centavos', pc.status === 'DRAFT' && pc.price === 1990 && pc.items[0].unit_price === 1990 && pc.items[0].quantity === 1 && pc.number === 'ZC-2');
const pagoC = estadoDaCielo({ status: 'PAID', remaining: 0, transactions: [{ id: 't1', authorization_code: '123456', card: { brand: 'VISA', last: 42 } }] });
confere('pago: autorização, bandeira e final (com zero à esquerda)', pagoC.estado === 'aprovado' && pagoC.bandeira === 'visa' && pagoC.autorizacao === '123456' && pagoC.final === '0042', JSON.stringify(pagoC));
confere('ENTERED aguarda; CANCELED cancela; REJECTED recusa; PAID com saldo a pagar ainda aguarda',
  estadoDaCielo({ status: 'ENTERED' }).estado === 'aguardando' && estadoDaCielo({ status: 'CANCELED' }).estado === 'cancelado' && estadoDaCielo({ status: 'REJECTED' }).estado === 'recusado'
  && estadoDaCielo({ status: 'PAID', remaining: 500, transactions: [{ authorization_code: '1' }] }).estado === 'aguardando');
const chC = [];
const fetchCielo = async (url, op) => {
  chC.push({ url, metodo: op.method, cab: op.headers });
  if (op.method === 'POST') return new Response(JSON.stringify({ id: 'ord-1' }), { status: 201 });
  return new Response('', { status: 200 });
};
const credC = { clientId: 'cli123456', accessToken: 'tok123456', merchantId: 'mer123456', ambiente: 'sandbox' };
const salvoApi = process.env.CIELO_API;
delete process.env.CIELO_API;
const cc = await CIELO.cria(credC, { valor: 10, forma: 'credito', ref: 'ZC-3' }, { fetch: fetchCielo });
confere('cria: POST /orders na base do sandbox, com client-id, access-token e merchant-id; depois PUT ?operation=PLACE', cc.ext === 'ord-1'
  && chC[0].url === 'https://api.cielo.com.br/sandbox-lio/order-management/v1/orders' && chC[0].cab['client-id'] === 'cli123456' && chC[0].cab['access-token'] === 'tok123456' && chC[0].cab['merchant-id'] === 'mer123456'
  && chC[1].metodo === 'PUT' && chC[1].url.endsWith('/orders/ord-1?operation=PLACE'), JSON.stringify(chC));
if (salvoApi !== undefined) process.env.CIELO_API = salvoApi;

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
