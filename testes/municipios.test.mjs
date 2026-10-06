/**
 * Cidade e estado do cliente, sem banco.
 *
 * O que importa aqui é que o mesmo lugar vire UMA cidade, com o nome do IBGE,
 * não importa como foi digitado — e que o erro diga o que conferir.
 */
import { confereCidade, ESTADOS, FORA, JS_MUNICIPIOS, VERSAO_MUNICIPIOS } from '../src/municipios.js';
import { validaCadastro } from '../src/cadastro.js';
import { blocoCadastro, SCRIPT_CIDADES } from '../src/html-cadastro.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const mesmo = (r, cidade, uf) => r.cidade === cidade && r.uf === uf && !r.erro;

console.log('\na lista do IBGE');
confere('27 unidades da federação', Object.keys(ESTADOS).length === 27);
confere('Minas Gerais está lá', ESTADOS.MG === 'Minas Gerais');
confere('o arquivo do navegador define window.MUNICIPIOS', JS_MUNICIPIOS.startsWith('window.MUNICIPIOS={'));
confere('a versão existe (entra na URL do cache)', /^[0-9a-f]{10}$/.test(VERSAO_MUNICIPIOS));

console.log('\no nome vira o oficial');
confere('com estado', mesmo(confereCidade('Uberlândia', 'MG'), 'Uberlândia', 'MG'));
confere('sem acento e em minúscula', mesmo(confereCidade('uberlandia', 'MG'), 'Uberlândia', 'MG'));
confere('em maiúscula', mesmo(confereCidade('UBERLÂNDIA', 'mg'), 'Uberlândia', 'MG'));
confere('cidade única sem estado: o estado vem sozinho', mesmo(confereCidade('Uberlândia', ''), 'Uberlândia', 'MG'));
confere('"Cidade — UF" da lista de sugestões', mesmo(confereCidade('Uberlândia — MG', ''), 'Uberlândia', 'MG'));
confere('"Cidade - UF" digitado', mesmo(confereCidade('uberlandia - mg', ''), 'Uberlândia', 'MG'));
confere('"Cidade/UF"', mesmo(confereCidade('Campinas/SP', null), 'Campinas', 'SP'));
confere('"Cidade (UF)"', mesmo(confereCidade('Campinas (SP)', null), 'Campinas', 'SP'));
confere('apóstrofo e acento: Olho d\'Água do Borges', mesmo(confereCidade("olho d agua do borges", 'RN'), "Olho d'Água do Borges", 'RN'));
confere('hífen no nome não vira estado: Xique-Xique', mesmo(confereCidade('Xique-Xique', 'BA'), 'Xique-Xique', 'BA'));
confere('espaço sobrando', mesmo(confereCidade('  São   Paulo ', 'SP'), 'São Paulo', 'SP'));

console.log('\no erro diz o que conferir');
const errada = confereCidade('Uberlândia', 'SP');
confere('cidade de outro estado aponta o certo', errada.erro?.campo === 'cidade' && /MG/.test(errada.erro.texto), JSON.stringify(errada));
const duas = confereCidade('Bom Jesus', '');
confere('nome em vários estados pede o estado', duas.erro?.campo === 'uf' && /mais de um estado/.test(duas.erro.texto), JSON.stringify(duas));
confere('com o estado, Bom Jesus resolve', mesmo(confereCidade('Bom Jesus', 'RS'), 'Bom Jesus', 'RS'));
const inventada = confereCidade('Cidadelândia do Nada', 'MG');
confere('cidade que não existe no estado', inventada.erro?.campo === 'cidade', JSON.stringify(inventada));
confere('estado que não existe', confereCidade('Uberlândia', 'XX').erro?.campo === 'uf');
confere('cidade dizendo um estado e o campo outro', confereCidade('Uberlândia - MG', 'SP').erro?.campo === 'uf');

console.log('\nopcional e fora do Brasil');
confere('sem cidade e sem estado: nada', mesmo(confereCidade('', ''), null, null));
confere('só o estado vale', mesmo(confereCidade('', 'MG'), null, 'MG'));
confere('fora do Brasil: cidade livre', mesmo(confereCidade('Milano', FORA), 'Milano', 'EX'));

console.log('\no formulário de cliente');
const ok = validaCadastro('clientes', { nome: 'Maria Souza', telefone: '11 99999-8888', endereco: 'Rua das Flores, 120', cidade: 'uberlandia', uf: '' });
confere('grava cidade oficial e o estado deduzido', ok.ok && ok.dados.cidade === 'Uberlândia' && ok.dados.uf === 'MG', JSON.stringify(ok));
confere('guarda o endereço', ok.dados?.endereco === 'Rua das Flores, 120');
const ruim = validaCadastro('clientes', { nome: 'Maria', telefone: '11 99999-8888', cidade: 'Bom Jesus', uf: '' });
confere('erro de cidade volta no campo certo', !ruim.ok && ruim.erros.uf, JSON.stringify(ruim));
const junto = validaCadastro('clientes', { nome: '', telefone: '', cidade: 'Nenhumlugar', uf: 'MG' });
confere('todos os erros de uma vez (nome, whatsapp e cidade)', !junto.ok && junto.erros.nome && junto.erros.telefone && junto.erros.cidade);
const forn = validaCadastro('fornecedores', { nome: 'Distribuidora' });
confere('fornecedor tem cidade e estado opcionais, como o cliente', forn.ok && forn.dados.cidade === null && forn.dados.uf === null);

const h = blocoCadastro('clientes', { valores: { uf: 'MG' } });
confere('a tela tem o endereço, a cidade com lista e o estado', h.includes('name="endereco"') && h.includes('list="cad_clientes_cidade_lista"') && h.includes('<select id="cad_clientes_uf"'));
confere('o estado escolhido volta selecionado', h.includes('<option value="MG" selected>'));
confere('tem "Fora do Brasil"', h.includes('Fora do Brasil'));
confere('o script carrega com o nonce da página', SCRIPT_CIDADES.includes('s.nonce=nonce'));
// a regra que separa "Cidade — UF" roda no navegador: testa a expressão como
// ela sai no HTML (um \s mal escapado dentro da string já quebrou isto uma vez)
const expr = SCRIPT_CIDADES.match(/cid\.value\.match\((\/.+\/)\);/)?.[1];
const rx = expr ? new Function(`return ${expr}`)() : null;
const m = rx && 'Uberlândia — MG'.match(rx);
confere('a sugestão "Uberlândia — MG" se separa em cidade e estado', m?.[1] === 'Uberlândia' && m?.[2] === 'MG', String(expr));
confere('e cidade com hífen não se separa', rx && !'Xique-Xique'.match(rx));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
