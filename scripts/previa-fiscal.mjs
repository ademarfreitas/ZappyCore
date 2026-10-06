/**
 * Prévia do módulo fiscal no navegador: uma empresa de demonstração, a Focus
 * NFe falsa e a Meta falsa — nada sai para SEFAZ, prefeitura ou WhatsApp.
 * Imprime o link de entrada. Ao sair (Ctrl+C), apaga a empresa de demonstração.
 *
 *   node --env-file=.env.local scripts/previa-fiscal.mjs
 *
 * Só escuta em 127.0.0.1. scripts/ não sobe para produção (.gcloudignore).
 */
import { spawn } from 'node:child_process';
import { iniciaFocusFalsa } from '../testes/focus-falsa.mjs';
import { consulta, fecha } from '../src/banco.js';
import { criaLink } from '../src/acesso.js';
import { VERSAO_TERMOS } from '../src/juridico.js';
import { salvaConfig, conecta, rascunhoDaVenda, emite, sincroniza } from '../src/fiscal/notas.js';

const PORTA = 8091, BASE = `http://127.0.0.1:${PORTA}`, TEL = '5534900005559';
const focus = await iniciaFocusFalsa(8092);
process.env.FOCUS_TOKEN_PRINCIPAL = 'PRINCIPAL';
process.env.FOCUS_URL_PRODUCAO = focus.url;
process.env.FOCUS_URL_HOMOLOGACAO = focus.url;

await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, cnpj)
  VALUES ('Barbearia Demonstração','Barbearia Demonstração','ambos',true,false,'pdv','2027-12-31','11222333000181') RETURNING id`)).rows[0].id;
await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
const pessoa = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Demonstração',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
const ademar = (await consulta(`INSERT INTO cliente (casa_id, nome, documento, telefone) VALUES ($1,'Ademar Freitas','52998224725','5534988887777') RETURNING id`, [casa])).rows[0].id;
const loja = (await consulta(`INSERT INTO cliente (casa_id, nome, documento) VALUES ($1,'Distribuidora Exemplo','11444777000161') RETURNING id`, [casa])).rows[0].id;
const corte = (await consulta(`INSERT INTO produto (casa_id, nome, chave, tipo, preco) VALUES ($1,'Corte masculino','corte masculino','servico',50) RETURNING id`, [casa])).rows[0].id;
await consulta(`INSERT INTO servico_detalhe (produto_id, casa_id, unidade) VALUES ($1,$2,'servico')`, [corte, casa]);
const pomada = (await consulta(`INSERT INTO produto (casa_id, nome, chave, tipo, preco, estoque) VALUES ($1,'Pomada modeladora','pomada modeladora','produto',40,50) RETURNING id`, [casa])).rows[0].id;
let n = 1;
const venda = async (cliente, itens, forma = 'pix') => {
  const total = itens.reduce((s, i) => s + i.q * i.p, 0);
  const v = (await consulta(`INSERT INTO venda (casa_id, numero, cliente_id, total, forma_pagamento) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [casa, n++, cliente, total, forma])).rows[0];
  for (const i of itens) await consulta(`INSERT INTO venda_item (venda_id, casa_id, produto_id, descricao, quantidade, preco_unitario) VALUES ($1,$2,$3,$4,$5,$6)`, [v.id, casa, i.id, i.d, i.q, i.p]);
  await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, venda_id, cliente_id) VALUES ($1,'entrada',$2,current_date,current_date,'baixado','negocio','venda',$3,$4)`, [casa, total, v.id, cliente]);
  return v.id;
};
await salvaConfig(casa, { razao_social: 'BARBEARIA DEMONSTRACAO LTDA', regime: 4, cnae: '9602501', inscricao_municipal: '98765', inscricao_estadual: '7021234560087',
  logradouro: 'Rua Olegário Maciel', numero: '200', bairro: 'Centro', cep: '38400084', municipio: 'Uberlândia', uf: 'MG', codigo_municipio: '3170206',
  ambiente: 'homologacao', emite_nfe: true, emite_nfce: false, emite_nfse: true, nfse_padrao: 'nacional', servico_codigo_nacional: '060101', iss_retido: false,
  envia_email_cliente: true, emite_ao_vender: false });
await conecta(casa, { certificado: 'MIIKZgIBAzCCCiIGCSqGSIb3DQEH', senha: 'x' });
const v1 = await venda(ademar, [{ id: corte, d: 'Corte masculino', q: 2, p: 50 }]);
const r1 = await rascunhoDaVenda(casa, v1);
await emite(casa, r1.id, { hoje: new Date().toISOString().slice(0, 10) });
await sincroniza(casa, r1.id);
await venda(loja, [{ id: pomada, d: 'Pomada modeladora', q: 3, p: 40 }], 'boleto');
await venda(ademar, [{ id: corte, d: 'Corte masculino', q: 1, p: 50 }]);

const filho = spawn(process.execPath, ['--import', new URL('../testes/meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
  cwd: new URL('..', import.meta.url), stdio: ['ignore', 'inherit', 'inherit'],
  env: { ...process.env, PORT: String(PORTA), APP_URL: BASE, WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000', META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v' },
});
const { token } = await criaLink({ casaId: casa, pessoaId: pessoa, telefone: TEL });
console.log(`\nprévia fiscal: ${BASE}/entrar?t=${token}&ir=%2Ffiscal\n`);

const sai = async () => {
  filho.kill();
  await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await consulta('DELETE FROM conversa WHERE telefone = $1', [TEL]).catch(() => {});
  await focus.fecha(); await fecha(); process.exit(0);
};
process.on('SIGINT', sai); process.on('SIGTERM', sai);
