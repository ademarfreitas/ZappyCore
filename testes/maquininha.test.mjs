/**
 * Maquininha sem banco: o que o Mercado Pago responde vira o estado certo,
 * a bandeira certa, e a configuração nunca expõe o token. As chamadas de
 * verdade (com banco e o Mercado Pago falso) estão em pdv-banco.test.mjs.
 */
import { bandeiraDoMp, estadoDoMp, resumoMaquininha, PROVEDORES } from '../src/pdv/maquininha.js';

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
confere('provedores conhecidos', Object.keys(PROVEDORES).join() === 'nenhum,simulada,mercadopago');

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
