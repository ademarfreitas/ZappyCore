/**
 * A conta do escritório (ambiente do contador), sem banco: validação do
 * cadastro, senha, códigos de recuperação, cookie da sessão, checagem de
 * Origin, IP do último hop, e a tabela de rotas (nenhuma rota de empresa sem
 * escopo, nenhuma outra com :casa).
 */
import { validaCadastro, ERRO_DE_ENTRADA } from '../src/escritorio/conta.js';
import { normalizaCodigo, sorteiaCodigos, hashDoCodigo, QUANTOS_CODIGOS } from '../src/escritorio/mfa.js';
import { cookieDoEscritorio, cookieDoEscritorioVazio, tokenDoFormulario, origemDoSite, ipDoCliente, acimaDoLimite } from '../src/escritorio/sessao.js';
import { ROTAS, achaRota, problemasDaTabela, existeComOutroMetodo } from '../src/escritorio/rotas.js';
import { ESCOPOS, ESCOPOS_PADRAO, escopoValido, normalizaEscopos } from '../src/escritorio/escopos.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};

const BOM = {
  nome: 'Contas Certas Ltda', documento: '11.222.333/0001-81', crc_uf: 'mg', crc_numero: '1mg123456/o-1', telefone: '(34) 3333-4444',
  usuario_nome: 'Ana Souza', email: ' Ana@ContasCertas.com.br ', senha: 'uma frase longa e boa', confirma: 'uma frase longa e boa', termos: 'sim',
};

console.log('\nvalidação do cadastro');
let v = validaCadastro(BOM);
confere('cadastro bom passa e normaliza', !v.erros && v.dados.documento === '11222333000181' && v.dados.crcUf === 'MG' && v.dados.email === 'ana@contascertas.com.br' && v.dados.crcNumero === '1MG123456/O-1', JSON.stringify(v));
confere('CPF de contador autônomo vale', !validaCadastro({ ...BOM, documento: '111.444.777-35' }).erros);
confere('CNPJ inválido', !!validaCadastro({ ...BOM, documento: '11222333000199' }).erros?.documento);
confere('CRC: UF e número obrigatórios', !!validaCadastro({ ...BOM, crc_uf: 'XX' }).erros?.crc_uf && !!validaCadastro({ ...BOM, crc_numero: '1' }).erros?.crc_numero);
confere('e-mail inválido', !!validaCadastro({ ...BOM, email: 'ana' }).erros?.email);
confere('senha curta, igual ao e-mail e diferente da confirmação', !!validaCadastro({ ...BOM, senha: 'curta', confirma: 'curta' }).erros?.senha
  && !!validaCadastro({ ...BOM, email: 'ana.souza@x.com.br', senha: 'ana.souza12345', confirma: 'ana.souza12345' }).erros?.senha
  && !!validaCadastro({ ...BOM, confirma: 'outra frase longa e boa' }).erros?.confirma);
confere('sem aceite dos termos não cria', !!validaCadastro({ ...BOM, termos: '' }).erros?.termos);
confere('nome e usuário obrigatórios', !!validaCadastro({ ...BOM, nome: 'A' }).erros?.nome && !!validaCadastro({ ...BOM, usuario_nome: '' }).erros?.usuario_nome);
confere('a mensagem de entrada é uma só (não diz se o e-mail existe nem se está travada)', !/não existe|travad[ao] por muitas/i.test(ERRO_DE_ENTRADA) && ERRO_DE_ENTRADA.length > 20);

console.log('\ncódigos de recuperação');
const cods = sorteiaCodigos();
confere('10 códigos no formato XXXXX-XXXXX, todos diferentes', cods.length === QUANTOS_CODIGOS && cods.every((c) => /^[A-Z2-9]{5}-[A-Z2-9]{5}$/.test(c)) && new Set(cods).size === 10, cods.join(' '));
confere('normaliza: minúsculas, traço e espaço', normalizaCodigo(' abcde-fghjk ') === 'ABCDEFGHJK');
confere('hash amarrado ao usuário e ao código (traço e caixa não importam)', hashDoCodigo('u1', 'abcde-fghjk') === hashDoCodigo('u1', 'ABCDEFGHJK')
  && hashDoCodigo('u1', 'ABCDEFGHJK') !== hashDoCodigo('u2', 'ABCDEFGHJK') && /^[0-9a-f]{64}$/.test(hashDoCodigo('u1', 'ABCDEFGHJK')));

console.log('\nsessão: cookie, origem, IP, limite');
const ck = cookieDoEscritorio('tok');
confere('cookie: HttpOnly, Secure, SameSite=Strict, só do /escritorio, 12 h', /HttpOnly/.test(ck) && /Secure/.test(ck) && /SameSite=Strict/.test(ck) && /Path=\/escritorio(;|$)/.test(ck) && /Max-Age=43200/.test(ck), ck);
confere('cookie vazio zera', /Max-Age=0/.test(cookieDoEscritorioVazio()));
confere('token do formulário: 32 caracteres, amarrado à sessão', tokenDoFormulario('a') !== tokenDoFormulario('b') && tokenDoFormulario('a').length === 32 && tokenDoFormulario('a') === tokenDoFormulario('a'));
const req = (h, ip = '9.9.9.9') => ({ headers: h, socket: { remoteAddress: ip } });
confere('POST: só com Origin do próprio site', origemDoSite(req({ origin: 'https://x.com', host: 'x.com' })) && !origemDoSite(req({ host: 'x.com' }))
  && !origemDoSite(req({ origin: 'null', host: 'x.com' })) && !origemDoSite(req({ origin: 'https://evil.com', host: 'x.com' })) && !origemDoSite(req({ origin: 'lixo', host: 'x.com' })));
confere('IP: vale a última entrada do X-Forwarded-For (as anteriores o cliente escreve)', ipDoCliente(req({ 'x-forwarded-for': '1.1.1.1, 2.2.2.2, 3.3.3.3' })) === '3.3.3.3'
  && ipDoCliente(req({})) === '9.9.9.9');
const chave = `t:${Math.random()}`;
let acima = false;
for (let i = 0; i < 6; i++) acima = acimaDoLimite(chave, 5, 1);
confere('limite: o sexto pedido passa do teto de 5', acima && !acimaDoLimite(`${chave}x`, 5, 1));

console.log('\nescopos');
confere('lista fechada de 5 escopos (fiscal desde a 079); padrão ver + pacote', ESCOPOS.join() === 'ver,pacote,fiscal,mapa,fechar' && ESCOPOS_PADRAO.join() === 'ver,pacote' && ESCOPOS.every(escopoValido) && !escopoValido('reabrir') && !escopoValido(undefined));
confere('normaliza escopos de formulário: descarta o inválido, sem repetição, na ordem', normalizaEscopos(['fechar', 'reabrir', 'ver', 'ver']).join() === 'ver,fechar' && normalizaEscopos(undefined).length === 0 && normalizaEscopos('pacote').join() === 'pacote');

console.log('\na tabela de rotas');
confere('a tabela de verdade não tem problema', problemasDaTabela().length === 0, problemasDaTabela().join(' | '));
confere('acha a rota por método e caminho; 405 quando é outro método', achaRota('GET', '/escritorio/entrar')?.rota.id === 'entrar' && achaRota('POST', '/escritorio/entrar')?.rota.id === 'entra'
  && !achaRota('DELETE', '/escritorio/entrar') && existeComOutroMetodo('DELETE', '/escritorio/entrar') && !achaRota('GET', '/escritorio/qualquer-coisa'));
confere('o início é /escritorio e não casa com prefixo', achaRota('GET', '/escritorio')?.rota.id === 'inicio' && !achaRota('GET', '/escritorioX'));
const falsa = [
  { id: 'a', metodo: 'GET', padrao: '/escritorio/empresas/:casa/x', nivel: 'empresa' },
  { id: 'b', metodo: 'GET', padrao: '/escritorio/empresas/:casa/y', nivel: 'empresa', escopo: 'reabrir' },
  { id: 'c', metodo: 'GET', padrao: '/escritorio/z', nivel: 'empresa', escopo: 'ver' },
  { id: 'd', metodo: 'GET', padrao: '/escritorio/empresas/:casa/w', nivel: 'usuario' },
  { id: 'e', metodo: 'GET', padrao: '/escritorio/q', nivel: 'usuario', escopo: 'ver' },
  { id: 'f', metodo: 'GET', padrao: '/escritorio/q', nivel: 'inventado' },
];
const probs = problemasDaTabela(falsa);
confere('o conferidor pega: empresa sem escopo, escopo inválido, empresa sem :casa, :casa fora de empresa, escopo fora de empresa, nível, repetida', probs.length >= 7, probs.join(' | '));
const boa = [{ id: 'p', metodo: 'GET', padrao: '/escritorio/empresas/:casa/pacote.zip', nivel: 'empresa', escopo: 'pacote' }];
const u = '0a1b2c3d-0000-4000-8000-0123456789ab';
confere('a rota de empresa extrai o uuid; padrão sem uuid válido não casa', problemasDaTabela(boa).length === 0 && achaRota('GET', `/escritorio/empresas/${u.toUpperCase()}/pacote.zip`, boa)?.casa === u
  && !achaRota('GET', '/escritorio/empresas/1/pacote.zip', boa) && !achaRota('GET', `/escritorio/empresas/${u}/pacoteXzip`, boa));
confere('as rotas da conta (nível publica/senha/usuario) são as que existem', ROTAS.filter((r) => r.nivel !== 'empresa').length >= 14);

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
