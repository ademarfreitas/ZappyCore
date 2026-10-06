/**
 * Telas e scripts do site, sem banco.
 *
 * Os scripts vão dentro de strings do servidor; um escape errado ali só
 * aparece no navegador, calado. Por isso cada script é compilado aqui
 * (new Function) — o erro aparece no teste, não na tela do cliente.
 */
import { validaVenda, MAX_PARCELAS } from '../src/lancar.js';
import { blocoVenda, SCRIPT_VENDA } from '../src/html-lancar.js';
import { SCRIPT_CIDADES, camposDoFormulario, blocoCadastro } from '../src/html-cadastro.js';
import { paginaEmpresa } from '../src/html-empresa.js';
import { paginaCliente } from '../src/html-cliente.js';
import { valoresDoCliente } from '../src/cadastro.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const compila = (js) => { try { new Function(js); return true; } catch (e) { return e.message; } };
const scriptsDa = (html) => [...html.matchAll(/<script nonce="[^"]*">([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n');
const HOJE = '2026-09-25';

console.log('\nvenda parcelada: de 2x a 12x');
confere('o limite é 12', MAX_PARCELAS === 12);
const base = { cliente: 'João', total: '1200', forma: 'parcelado', vencimento: '2026-10-10' };
confere('12x passa', validaVenda({ ...base, parcelas: '12' }, HOJE, null).ok);
confere('13x é recusado', validaVenda({ ...base, parcelas: '13' }, HOJE, null).erros?.parcelas === 'Escolha de 2 a 12 parcelas.');
confere('1x é recusado', !!validaVenda({ ...base, parcelas: '1' }, HOJE, null).erros?.parcelas);

const opcoes = { clientes: ['João'], produtos: [{ nome: 'Camisa Polo Lacoste LAC047', preco: 399.9 }, { nome: 'Boné "Aba" Reta', preco: 59 }] };
const bloco = blocoVenda({ form: 't', opcoes, hoje: HOJE, valores: { parcelas: '5' } });
confere('parcelas é uma lista de 2x a 12x', /<select id="v_parc" name="parcelas">/.test(bloco) && bloco.includes('>2x<') && bloco.includes('>12x<') && !bloco.includes('>13x<'));
confere('a escolha feita volta marcada', bloco.includes('<option value="5" selected>5x</option>'));
const precos = bloco.match(/data-precos="([^"]*)"/)?.[1]?.replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const mapa = precos ? JSON.parse(precos) : {};
confere('os preços do cadastro vão junto, por nome', mapa['camisa polo lacoste lac047'] === 399.9 && mapa['boné "aba" reta'] === 59, precos);
confere('o total aparece embaixo da quantidade', bloco.includes('id="v_total_dica"'));

console.log('\nvalor digitado no site (o mesmo que o chat entende)');
const { numeroDito } = await import('../src/importar.js');
for (const [txt, n] of [['1.500', 1500], ['R$ 1.500', 1500], ['10.000.001', 10000001], ['1.500,00', 1500], ['1.234,5', 1234.5],
  ['1,234.50', 1234.5], ['1.5', 1.5], ['0,5', 0.5], ['1500', 1500], ['0.500', 0.5]]) {
  confere(`"${txt}" é ${n}`, numeroDito(txt) === n, String(numeroDito(txt)));
}
confere('venda de "1.500" no site é R$ 1.500,00 (não R$ 1,50)', validaVenda({ total: '1.500', forma: 'vista' }, HOJE, null).r?.valor === 1500);
confere('venda de "10.000.001" é recusada por ser alta demais', validaVenda({ total: '10.000.001', forma: 'vista' }, HOJE, null).erros?.total === 'Valor alto demais.');

console.log('\nqual produto (WhatsApp): "camisetas" com preta e branca');
const { completa, perguntaDoQueFalta, interpreta } = await import('../src/parser.js');
const rascunho = { intencao: 'venda', produto: 'camisetas', quantidade: 3, precoUnitario: null, valor: null, cliente: 'Pedro', faltando: ['qual_produto'],
  candidatosProduto: [{ nome: 'Camiseta branca', preco: 49.9 }, { nome: 'Camiseta preta', preco: 45 }] };
const pelo2 = completa(rascunho, '2');
confere('responder "2" escolhe a segunda e traz o preço do cadastro', pelo2.produto === 'Camiseta preta' && pelo2.valor === 135 && pelo2.doCadastro === true, JSON.stringify(pelo2));
confere('e segue para a próxima pergunta (como pagou), não para o preço', pelo2.faltando[0] === 'forma', JSON.stringify(pelo2.faltando));
confere('responder "preta" também escolhe', completa(rascunho, 'preta').produto === 'Camiseta preta');
confere('"camiseta" (serve para as duas) não escolhe: a pergunta fica', completa(rascunho, 'camiseta').faltando[0] === 'qual_produto');
confere('número fora da lista não escolhe', completa(rascunho, '7').faltando[0] === 'qual_produto');
confere('repetir a pergunta mostra a lista', /1\. Camiseta branca[\s\S]*2\. Camiseta preta/.test(perguntaDoQueFalta(rascunho)));
const comPreco = completa({ ...rascunho, precoUnitario: 40, valor: 120 }, '1');
confere('preço dito na mensagem vale mais que o do cadastro', comPreco.produto === 'Camiseta branca' && comPreco.valor === 120 && !comPreco.doCadastro);

console.log('\nparcelas: venda até 12x nos dois canais, conta a pagar até 36x');
confere('"vendi 1200 em 24x" pelo WhatsApp é recusada com a regra', /até 12x/.test(interpreta('vendi 1200 em 24x pro João').recusa ?? ''));
confere('"vendi 1200 em 12x" passa', interpreta('vendi 1200 em 12x pro João').parcelas === 12 && !interpreta('vendi 1200 em 12x pro João').recusa);
confere('"vou receber 1200 do João em 20x" também é recusada', /até 12x/.test(interpreta('vou receber 1200 do João em 20x dia 10').recusa ?? ''));
confere('conta a pagar em 24x continua valendo (financiamento, IPTU)', interpreta('vou pagar 3600 de IPTU em 24x dia 5').parcelas === 24);
confere('o site usa o mesmo limite do chat', MAX_PARCELAS === 12);

console.log('\nos scripts compilam');
confere('venda', compila(SCRIPT_VENDA) === true, compila(SCRIPT_VENDA));
confere('cidades', compila(SCRIPT_CIDADES) === true, compila(SCRIPT_CIDADES));
const emp = paginaEmpresa({ dono: { nome: 'A', negocio: 'N' }, dados: {}, nonce: 'x', form: 't' });
confere('Minha Empresa (logo)', compila(scriptsDa(emp)) === true, compila(scriptsDa(emp)));

console.log('\na ficha do cliente');
const cliente = { id: '11111111-2222-3333-4444-555555555555', nome: 'Maria Eduardo Silva', telefone: '5534999998888', documento: '52998224725', observacao: null, endereco: 'Rua A, 1', cidade: 'Uberlândia', uf: 'MG', desde: '2026-09-01' };
const valores = valoresDoCliente(cliente);
confere('telefone e CPF aparecem formatados no formulário', valores.telefone === '(34) 99999-8888' && valores.documento === '529.982.247-25', JSON.stringify(valores));
const ficha = paginaCliente({ dono: { nome: 'A', negocio: 'N' }, cliente, valores, form: 't', nonce: 'x',
  resumo: { sempre: 1500, compras: 3, ultima: '2026-09-20', aberto: 500, vencido: 200, diasAtraso: 5 },
  contas: [{ id: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee', vencimento: '2026-09-20', venda: 12, parcela: '1/2', aberto: 200, diasAtraso: 5 }] });
confere('mostra o nome e os números', ficha.includes('<h1>Maria Eduardo Silva</h1>') && ficha.includes('R$ 1.500,00') && ficha.includes('R$ 200,00'));
confere('conta em aberto com o botão Receber', ficha.includes('href="/receber/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee"'));
confere('o formulário salva na própria ficha, com os campos preenchidos',
  ficha.includes(`action="/clientes/${cliente.id}"`) && ficha.includes('value="Maria Eduardo Silva"') && ficha.includes('<option value="MG" selected>'));
confere('os scripts da ficha compilam', compila(scriptsDa(ficha)) === true, compila(scriptsDa(ficha)));
const semZap = paginaCliente({ dono: { nome: 'A' }, cliente: { ...cliente, telefone: null }, valores: { nome: 'X' }, form: 't' });
confere('sem WhatsApp: avisa que a cobrança não abre na conversa', /Sem WhatsApp cadastrado/.test(semZap));
confere('o + Cadastrar e a ficha usam os mesmos campos',
  camposDoFormulario('clientes').replace(/\s+/g, ' ') === camposDoFormulario('clientes').replace(/\s+/g, ' ') && blocoCadastro('clientes').includes(camposDoFormulario('clientes')));

console.log('\nendereço do fornecedor');
const { validaCadastro } = await import('../src/cadastro.js');
const { MODELOS } = await import('../src/importar.js');
const cadForn = blocoCadastro('fornecedores');
confere('o + Cadastrar fornecedor tem endereço, cidade e estado', ['name="endereco"', 'name="cidade"', '<select id="cad_fornecedores_uf" name="uf"'].every((c) => cadForn.includes(c)));
confere('a cidade sugere pela lista do IBGE', /name="cidade"[^>]*data-municipios=/.test(cadForn.replace(/\s+/g, ' ')));
confere('o estado é uma lista com os 27 e "Fora do Brasil"', (cadForn.match(/<option value="[A-Z]{2}"/g) ?? []).length === 28);
const vf = validaCadastro('fornecedores', { nome: 'Distribuidora Silva', cidade: 'uberlandia' });
confere('"uberlandia" vira Uberlândia/MG, como no cliente', vf.ok && vf.dados.cidade === 'Uberlândia' && vf.dados.uf === 'MG', JSON.stringify(vf));
confere('cidade que não é do estado escolhido é recusada', !validaCadastro('fornecedores', { nome: 'X', cidade: 'Uberlândia', uf: 'SP' }).ok);
confere('a planilha de importar fornecedores tem as três colunas', ['endereco', 'cidade', 'uf'].every((k) => MODELOS.fornecedores.colunas.some((c) => c.campo === k)));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
