/**
 * PDV sem banco: as regras da venda (formas de pagamento, troco, caderneta,
 * desconto), o código de barras e quem pode usar.
 */
import { validaVendaPdv } from '../src/pdv/venda.js';
import { gtinValido, validaCadastro } from '../src/cadastro.js';
import { permissaoDaRota, acessoDoPerfil } from '../src/perfis.js';
import { PLANOS } from '../src/planos.js';
import { textoDoFechamento } from '../src/pdv/caixa.js';
import { PADRAO, recebiveisDoCartao, leEtiquetaBalanca, ehSupervisor } from '../src/pdv/config.js';
import { barrasEan, svgEan, digitoGtin } from '../src/pdv/etiquetas.js';
import { novoCodigoDeVale } from '../src/pdv/devolucao.js';
import { formasDoPdv } from '../src/fiscal/montagem.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const it = (quantidade, preco, produtoId = '00000000-0000-4000-8000-000000000001') => ({ produtoId, quantidade, preco });

console.log('\nformas de pagamento');
let v = validaVendaPdv({ itens: [it(2, 49.9), it(1, 59.9)], pagamentos: [{ forma: 'dinheiro', valor: 59.7, recebido: 100 }, { forma: 'pix', valor: 100 }] });
confere('dinheiro + Pix fecham o total; troco do dinheiro recebido', v.ok && v.total === 159.7 && v.troco === 40.3 && v.pagamentos[0].troco === 40.3, JSON.stringify(v));
v = validaVendaPdv({ itens: [it(1, 100)], pagamentos: [{ forma: 'debito', valor: 50 }, { forma: 'credito', valor: 50, parcelas: 3 }] });
confere('débito + crédito parcelado (3x)', v.ok && v.pagamentos[1].parcelas === 3 && v.pagamentos[0].parcelas === null);
v = validaVendaPdv({ itens: [it(1, 100)], pagamentos: [{ forma: 'credito', valor: 100, parcelas: 99 }] });
confere('crédito: no máximo 24x', v.ok && v.pagamentos[0].parcelas === 24);
v = validaVendaPdv({ itens: [it(1, 100)], pagamentos: [{ forma: 'pix', valor: 90 }] });
confere('formas que não fecham o total: recusa dizendo os dois valores', !v.ok && /somam R\$ 90,00.*R\$ 100,00/.test(v.erros[0]));
v = validaVendaPdv({ itens: [it(1, 100)], pagamentos: [{ forma: 'dinheiro', valor: 100, recebido: 50 }] });
confere('dinheiro recebido menor que o valor: recusa', !v.ok && /menor/.test(v.erros.join(' ')));
v = validaVendaPdv({ itens: [it(1, 100)], pagamentos: [{ forma: 'cheque', valor: 100 }] });
confere('forma desconhecida: recusa', !v.ok);

console.log('\ncaderneta (conta do cliente)');
v = validaVendaPdv({ itens: [it(1, 80)], pagamentos: [{ forma: 'caderneta', valor: 80 }] });
confere('sem cliente: recusa', !v.ok && /cliente/.test(v.erros[0]));
v = validaVendaPdv({ itens: [it(1, 80)], pagamentos: [{ forma: 'caderneta', valor: 80 }], cliente: { nome: 'Dona Maria' }, vencimento: '2026-11-10' });
confere('com cliente (novo, pelo nome) e vencimento', v.ok && v.clienteNome === 'Dona Maria' && v.vencimento === '2026-11-10');
v = validaVendaPdv({ itens: [it(1, 80)], pagamentos: [{ forma: 'dinheiro', valor: 30 }, { forma: 'caderneta', valor: 50 }], cliente: { id: '00000000-0000-4000-8000-000000000009' } });
confere('parte paga, parte na caderneta', v.ok && v.clienteId);

console.log('\ncarrinho e desconto');
v = validaVendaPdv({ itens: [it(3, 10)], desconto: 5, pagamentos: [{ forma: 'pix', valor: 25 }] });
confere('desconto sai do total', v.ok && v.bruto === 30 && v.total === 25);
confere('desconto maior que a venda: recusa', !validaVendaPdv({ itens: [it(1, 10)], desconto: 20, pagamentos: [{ forma: 'pix', valor: 10 }] }).ok);
confere('carrinho vazio: recusa', !validaVendaPdv({ itens: [], pagamentos: [{ forma: 'pix', valor: 10 }] }).ok);
confere('item avulso sem descrição: recusa; com descrição: aceita', !validaVendaPdv({ itens: [{ quantidade: 1, preco: 10 }], pagamentos: [{ forma: 'pix', valor: 10 }] }).ok
  && validaVendaPdv({ itens: [{ descricao: 'Embrulho', quantidade: 1, preco: 10 }], pagamentos: [{ forma: 'pix', valor: 10 }] }).ok);
confere('quantidade fracionada (balança): 0,350 kg', validaVendaPdv({ itens: [it(0.35, 40)], pagamentos: [{ forma: 'dinheiro', valor: 14 }] }).ok);

console.log('\ncódigo de barras');
confere('EAN-13 com dígito certo / errado', gtinValido('7891000315507') && !gtinValido('7891000315508'));
confere('EAN-8 e tamanhos inválidos', gtinValido('96385074') && !gtinValido('1234567') && !gtinValido('abc'));
confere('cadastro de produto aceita o código e recusa o errado', validaCadastro('produtos', { nome: 'X', preco: '1', custo: '1', codigo_barras: '7891000000014' }).dados?.codigo_barras === '7891000000014'
  && !!validaCadastro('produtos', { nome: 'X', preco: '1', custo: '1', codigo_barras: '7891000000015' }).erros?.codigo_barras);

console.log('\nquem usa');
confere('/pdv e /pdv/* exigem lançar venda', permissaoDaRota('GET', '/pdv') === 'vendas.lancar' && permissaoDaRota('POST', '/pdv/venda') === 'vendas.lancar');
confere('o vendedor tem a aba PDV', acessoDoPerfil({ cargo: 'vendedor' }).abas.includes('pdv'));
confere('PDV no Empresa+ PDV e no CRM; não no Essencial nem no Empresa+', ['pdv', 'crm'].every((k) => PLANOS[k].recursos.has('pdv')) && !PLANOS.essencial.recursos.has('pdv') && !PLANOS.empresa.recursos.has('pdv'));

console.log('\ndesconto por item, preço mexido e vale');
v = validaVendaPdv({ itens: [{ ...it(2, 50), desconto: 10 }], pagamentos: [{ forma: 'pix', valor: 90 }] });
confere('desconto no item sai do total e conta no %', v.ok && v.total === 90 && v.pctDesconto === 10, JSON.stringify(v));
v = validaVendaPdv({ itens: [{ ...it(1, 80), precoTabela: 100 }], pagamentos: [{ forma: 'pix', valor: 80 }] });
confere('preço abaixo da tabela conta como 20% de desconto', v.ok && v.total === 80 && v.pctDesconto === 20);
confere('desconto do item maior que o item: recusa', !validaVendaPdv({ itens: [{ ...it(1, 10), desconto: 11 }], pagamentos: [{ forma: 'pix', valor: 1 }] }).ok);
v = validaVendaPdv({ itens: [it(1, 100)], pagamentos: [{ forma: 'vale', valor: 100, vale: 'ab12-cd34' }] });
confere('vale: código limpo e em maiúsculas', v.ok && v.pagamentos[0].vale === 'AB12CD34');
confere('vale sem código: recusa', !validaVendaPdv({ itens: [it(1, 100)], pagamentos: [{ forma: 'vale', valor: 100 }] }).ok);
v = validaVendaPdv({ itens: [it(1, 100)], pagamentos: [{ forma: 'credito', valor: 100, bandeira: 'elo', autorizacao: '123456' }] });
confere('cartão guarda bandeira e autorização; bandeira estranha vira nula', v.ok && v.pagamentos[0].bandeira === 'elo' && v.pagamentos[0].autorizacao === '123456'
  && validaVendaPdv({ itens: [it(1, 100)], pagamentos: [{ forma: 'debito', valor: 100, bandeira: 'xyz' }] }).pagamentos[0].bandeira === null);
const codigoVale = novoCodigoDeVale();
confere('código de vale: 8 letras/números', /^[A-Z0-9]{8}$/.test(codigoVale));

console.log('\nmaquininha (recebíveis e taxas)');
let rc = recebiveisDoCartao(PADRAO, { forma: 'debito', valor: 100 }, '2026-10-02');
confere('débito: 1,99% e cai no dia seguinte', rc.taxa === 1.99 && rc.parcelas.length === 1 && rc.parcelas[0].dia === '2026-10-03');
rc = recebiveisDoCartao(PADRAO, { forma: 'credito', valor: 100, parcelas: 3 }, '2026-10-02');
confere('crédito 3x: taxa do parcelado, três recebíveis de 30 em 30 dias que somam o valor',
  rc.pct === 4.99 && rc.parcelas.length === 3 && Math.abs(rc.parcelas.reduce((s, x) => s + x.bruto, 0) - 100) < 0.001
  && Math.abs(rc.parcelas.reduce((s, x) => s + x.taxa, 0) - 4.99) < 0.001 && rc.parcelas[2].dia === '2026-12-31', JSON.stringify(rc));
rc = recebiveisDoCartao(PADRAO, { forma: 'credito', valor: 100 }, '2026-10-02');
confere('crédito à vista: 3,49% em 30 dias', rc.taxa === 3.49 && rc.parcelas[0].dia === '2026-11-01');

console.log('\nbalança e etiquetas');
confere('etiqueta de preço: 2 + 00123 + 01290 → R$ 12,90', JSON.stringify(leEtiquetaBalanca('2001230012907', PADRAO.balanca)) === JSON.stringify({ codigo: '00123', preco: 12.9 }));
confere('etiqueta de peso: 0,350 kg', leEtiquetaBalanca('2001230003508', { ...PADRAO.balanca, tipo: 'peso' })?.peso === 0.35);
confere('EAN comum não é etiqueta de balança', leEtiquetaBalanca('7891000315507', PADRAO.balanca) === null);
confere('dígito verificador', digitoGtin('789100031550') === '7' && gtinValido(`290000000001${digitoGtin('290000000001')}`));
const be = barrasEan('7891000315507');
confere('EAN-13 tem 95 módulos e começa/termina com a guarda', be?.barras.length === 95 && be.barras.startsWith('101') && be.barras.endsWith('101'));
confere('EAN-8 tem 67 módulos', barrasEan('96385074')?.barras.length === 67);
confere('SVG com os números e sem nada além de barras', /<svg/.test(svgEan('7891000315507')) && /789100/.test(svgEan('7891000315507')) && svgEan('abc') === null);

console.log('\naprovação do gerente');
confere('titular, proprietário e gerente aprovam; vendedor não', ehSupervisor({ titular: true }) && ehSupervisor({ perfil: 'gerente' }) && !ehSupervisor({ perfil: 'vendedor' }));

console.log('\nNFC-e: uma linha por forma');
const fl = formasDoPdv([{ meio: 'dinheiro', valor: 50 }, { meio: 'cartao_credito', valor: 50, bandeira: 'visa', autorizacao: 'A1' }, { meio: 'outros', valor: 10 }], 110);
confere('dinheiro 01, crédito 03 com bandeira e não integrado, outros 99 com descrição',
  fl[0].forma_pagamento === '01' && fl[1].forma_pagamento === '03' && fl[1].tipo_integracao === 2 && fl[1].bandeira_operadora === '01'
  && fl[1].numero_autorizacao === 'A1' && fl[2].forma_pagamento === '99' && !!fl[2].descricao_pagamento, JSON.stringify(fl));

console.log('\nfechamento no WhatsApp');
const r = { sessao: { numero: 3, operador: 'Ana' }, vendas: { quantas: 12, total: 1530 }, porForma: { dinheiro: 400, pix: 800, debito: 200, credito: 130, caderneta: 0 }, sangrias: { valor: 300 }, cancelamentos: { quantas: 1, valor: 45 } };
const t = textoDoFechamento(r, -5);
confere('resumo: vendas, formas com valor, sangria, cancelamento e a falta', /Caixa 3 fechado/.test(t) && /12 vendas/.test(t) && /Pix: R\$ 800,00/.test(t) && !/Caderneta/.test(t) && /Sangrias/.test(t) && /Faltou R\$ 5,00/.test(t));
confere('bateu', /bateu/.test(textoDoFechamento(r, 0)));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
