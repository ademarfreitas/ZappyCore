/**
 * Minha Empresa → Recebimentos e maquininha / Código de barras e balança,
 * sem banco: as telas em cada situação, quem pode e o que nunca aparece (token).
 */
import { paginaRecebimentos, paginaCodigos, navEmpresa } from '../src/html-empresa.js';
import { permissaoDaRota } from '../src/perfis.js';
import { PADRAO } from '../src/pdv/config.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 300)}`); }
};
const dono = { nome: 'Rita', negocio: 'Loja', acesso: { pode: () => true, abas: ['empresa'], titular: true } };
const sem = (h) => !/undefined|NaN|\[object Object\]/.test(h);
const cfg = { ...PADRAO, maquininha: { provedor: 'mercadopago', deviceId: 'MAQ-1', token: { dado: 'SEGREDO-CIFRADO', versao: 1 }, pixEmail: 'v@l.com' } };

console.log('\nabas');
confere('cinco abas (com certificado e parceiro), a ativa marcada', (navEmpresa('codigos').match(/<a /g) ?? []).length === 5 && /href="\/empresa\/codigos" class="on"/.test(navEmpresa('codigos')));

console.log('\nrecebimentos');
let h = paginaRecebimentos({ dono, plano: null, nonce: 'n', form: 'f', r: { pix: { chave: null }, maq: { provedor: 'nenhum', integrada: false, pixIntegrado: false, temToken: false }, cfg: PADRAO, temPdv: true, planoPdv: 'Plus' } });
confere('sem Pix e sem integração: avisa e mostra o caminho', sem(h) && /Sem chave Pix/.test(h) && /Sem integração/.test(h) && /Passo a passo/.test(h));
h = paginaRecebimentos({ dono, plano: null, nonce: 'n', form: 'f', r: { pix: { chave: 'a@b.com', cidade: 'Uberlândia' }, maq: { provedor: 'mercadopago', integrada: true, pixIntegrado: true, temToken: true, deviceId: 'MAQ-1' }, cfg, dispositivos: [{ id: 'MAQ-1', modo: 'PDV' }], temPdv: true } });
confere('Mercado Pago integrado: estado, maquininha escolhida, botão de teste — e o token nunca na tela', sem(h) && /Mercado Pago Point integrado/.test(h) && /value="MAQ-1" selected/.test(h)
  && /Testar a conexão/.test(h) && !h.includes('SEGREDO-CIFRADO') && /deixe em branco para manter/.test(h));
h = paginaRecebimentos({ dono, plano: null, nonce: 'n', form: 'f', r: { pix: { chave: 'a@b.com' }, maq: { provedor: 'mercadopago', integrada: false, pixIntegrado: true, temToken: true }, cfg, temPdv: true } });
confere('token sem maquininha: diz o que falta', /Falta escolher a maquininha/.test(h));
h = paginaRecebimentos({ dono, plano: null, nonce: 'n', form: 'f', r: { pix: { chave: 'a@b.com' }, maq: { provedor: 'nenhum' }, cfg: PADRAO, temPdv: false, planoPdv: '+Empresa Plus' } });
confere('plano sem PDV: Pix sim, maquininha trancada com o plano', /Chave Pix/.test(h) && /maquininha integrada é do PDV/.test(h) && !/name="provedor"/.test(h));
confere('taxas com vírgula', /value="1,99"/.test(paginaRecebimentos({ dono, plano: null, nonce: 'n', form: 'f', r: { pix: {}, maq: { provedor: 'nenhum' }, cfg: PADRAO, temPdv: true } })));

console.log('\ncódigo de barras');
const base = { total: 10, comCodigo: 7, internos: 2, semCodigo: [{ id: 'x', nome: 'Bolo de pote' }, { id: 'y', nome: 'Brigadeiro' }, { id: 'z', nome: 'Torta' }], balanca: PADRAO.balanca, temPdv: true };
h = paginaCodigos({ dono, plano: null, nonce: 'n', form: 'f', r: { ...base, lido: null } });
confere('números, botão de gerar para os 3 sem código, etiquetas e balança', sem(h) && /Gerar código interno para os 3 sem código/.test(h) && /Bolo de pote/.test(h) && /Imprimir etiquetas/.test(h) && /Balança/.test(h));
h = paginaCodigos({ dono, plano: null, nonce: 'n', form: 'f', r: { ...base, lido: { codigo: '789', produto: { nome: 'Camiseta', preco: 49.9, estoque: 3 } } } });
confere('leitura certa: o produto e "o leitor está funcionando"', /Camiseta/.test(h) && /R\$ 49,90/.test(h) && /leitor está funcionando/.test(h));
h = paginaCodigos({ dono, plano: null, nonce: 'n', form: 'f', r: { ...base, lido: { codigo: '123', erro: 'O código 123 não está cadastrado.', dica: 'Cadastre.' } } });
confere('leitura sem produto: o porquê', /não está cadastrado/.test(h));
h = paginaCodigos({ dono, plano: null, nonce: 'n', form: 'f', podeEditar: false, r: { ...base, temPdv: false, lido: null } });
confere('sem editar produtos, sem o botão de gerar; sem PDV, sem balança', !/Gerar código interno/.test(h) && !/Salvar a balança/.test(h));

console.log('\nquem pode');
confere('as duas telas são do dono (permissão "empresa")', permissaoDaRota('GET', '/empresa/recebimentos') === 'empresa' && permissaoDaRota('POST', '/empresa/codigos') === 'empresa');

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
