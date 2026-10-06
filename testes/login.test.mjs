/**
 * Entrar pelo site: o que dá para testar sem banco — como o identificador é
 * lido (WhatsApp ou e-mail, nos formatos que as pessoas escrevem), as telas
 * de e-mail e senha, a regra da senha e o "senha" no WhatsApp.
 */
import { identificador } from '../src/login.js';
import { paginaEntrar, paginaSenha } from '../src/html-login.js';
import { validaSenha } from '../src/admin-acesso.js';
import { interpreta, completa, perguntaDoQueFalta } from '../src/parser.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const J = (x) => JSON.stringify(x);

console.log('\ntelefone: com DDD, com ou sem +55, com ou sem o nono dígito');
for (const [t, esperado] of [
  ['(34) 99999-0000', '34999990000'],
  ['34 99999 0000', '34999990000'],
  ['+55 34 99999-0000', '34999990000'],
  ['5534999990000', '34999990000'],
  ['34999990000', '34999990000'],
  ['3499990000', '3499990000'],
  ['  34 9999-0000  ', '3499990000'],
]) confere(`"${t}"`, J(identificador(t)) === J({ tipo: 'telefone', valor: esperado }), J(identificador(t)));
for (const t of ['123', '', '   ', 'abc', '9999', '3499', '349999900001234567']) {
  confere(`"${t}" não é identificador`, identificador(t) === null, J(identificador(t)));
}

console.log('\ne-mail');
for (const [t, esperado] of [
  ['ana@gmail.com', 'ana@gmail.com'],
  ['  Ana.Silva@Empresa.COM.br ', 'ana.silva@empresa.com.br'],
  ['joao+nota@x.io', 'joao+nota@x.io'],
]) confere(`"${t.trim()}"`, identificador(t)?.valor === esperado, J(identificador(t)));
for (const t of ['ana@', '@gmail.com', 'ana@gmail', 'a n a@x.com', `${'a'.repeat(120)}@x.com`]) {
  confere(`"${t.slice(0, 20)}" não é e-mail`, identificador(t) === null);
}

console.log('\nas telas: e-mail e senha');
{
  const entrar = paginaEntrar({});
  confere('a inicial pede e-mail e senha e manda para /entrar', /name="email" type="email"/.test(entrar) && /name="senha" type="password"/.test(entrar)
    && /action="\/entrar"/.test(entrar) && /autocomplete="current-password"/.test(entrar));
  confere('nada de código no WhatsApp', !/código/i.test(entrar.slice(entrar.indexOf('<main'))) && !/name="quem"/.test(entrar));
  confere('ensina o primeiro acesso: "senha" no WhatsApp', /Primeiro acesso ou esqueceu a senha\?/.test(entrar) && /Mande <b>senha<\/b>/.test(entrar));
  confere('tem link para termos e privacidade', /\/termos/.test(entrar) && /\/privacidade/.test(entrar));
  const erro = paginaEntrar({ erro: 'E-mail ou senha não conferem.', valor: 'abc<script>' });
  confere('o erro aparece', /não conferem/.test(erro));
  confere('o e-mail digitado volta escapado (e a senha nunca volta)', erro.includes('abc&lt;script&gt;') && !erro.includes('abc<script>') && !/name="senha"[^>]*value=/.test(erro));
  const primeira = paginaSenha({ conta: { email: 'ana@x.com', temSenha: false }, form: 'f' });
  confere('primeira senha: cria, sem pedir a atual', /Crie a sua senha/.test(primeira) && !/name="atual"/.test(primeira) && /value="ana@x.com"/.test(primeira));
  const trocar = paginaSenha({ conta: { email: 'ana@x.com', temSenha: true }, form: 'f' });
  confere('trocar: pede a atual', /Trocar a senha/.test(trocar) && /name="atual"/.test(trocar));
  const recup = paginaSenha({ conta: { email: 'ana@x.com', temSenha: true }, recuperacao: true, form: 'f' });
  confere('logo depois do link do WhatsApp (esqueceu): troca sem a atual', !/name="atual"/.test(recup));
  const comErro = paginaSenha({ conta: { email: '', temSenha: false }, erros: { senha: 'A senha precisa de pelo menos 12 caracteres.' }, form: 'f' });
  confere('o erro de cada campo aparece', /pelo menos 12/.test(comErro));
  for (const t of [entrar, primeira, trocar]) confere('sem script, undefined ou NaN', !/<script/.test(t) && !/undefined|NaN/.test(t));
}

console.log('\nsenha: o que serve');
{
  confere('curta não serve', /12 caracteres/.test(validaSenha('curta')));
  confere('repetida/sequência não serve', !!validaSenha('aaaaaaaaaaaaaa') && !!validaSenha('123456789012'));
  confere('com o e-mail dentro não serve', !!validaSenha('anasilva12345', 'anasilva@x.com'));
  confere('uma frase serve', validaSenha('bolo de fubá na janela', 'ana@x.com') === null);
}

console.log('\n"senha" no WhatsApp');
for (const t of ['senha', 'Esqueci a senha', 'trocar senha', 'criar senha', 'redefinir senha'])
  confere(`"${t}" pede o link da senha`, interpreta(t).intencao === 'senha', J(interpreta(t)));
confere('"vendi 50 senha" continua sendo venda', interpreta('vendi 50 senha').intencao === 'venda');

console.log('\ncadastrar o e-mail pelo WhatsApp');
{
  const r = interpreta('meu email é ana@gmail.com');
  confere('"meu email é ana@gmail.com"', r.intencao === 'email' && r.email === 'ana@gmail.com', J(r));
  confere('"email: joao@x.com.br"', interpreta('email: joao@x.com.br').email === 'joao@x.com.br');
  const sem = interpreta('meu email');
  confere('sem o endereço, pergunta', sem.faltando[0] === 'email' && /e-mail/.test(perguntaDoQueFalta(sem)));
  confere('e a resposta completa', completa(sem, 'ana@gmail.com').email === 'ana@gmail.com');
  confere('"email" não atrapalha um lançamento', interpreta('vendi 500 pro João').intencao === 'venda');
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
