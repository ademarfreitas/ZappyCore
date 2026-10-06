/**
 * Cifra, log sem dados e as páginas legais. Offline.
 */
import { randomBytes } from 'node:crypto';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

// chaves só deste teste, nunca as de verdade
for (const k of Object.keys(process.env)) if (/^DESCRICAO_CHAVE_/.test(k)) delete process.env[k];
const { cifra, decifra, versaoAtual } = await import('../src/cifra.js');

console.log('\ncifra da descrição');
confere('sem chave, não guarda (nunca cai para texto em claro)', cifra('aluguel') === null);
process.env.DESCRICAO_CHAVE_1 = randomBytes(32).toString('base64');
confere('com chave, versão 1', versaoAtual() === 1);
{
  let quebrou = null;
  for (let i = 0; i < 300 && !quebrou; i++) {
    const t = ['aluguel', 'conserto da geladeira', 'Pão de Açúcar', '🧾 nota 123', 'a'.repeat(1 + (i % 150))][i % 5] + ' ' + i;
    const c = cifra(t);
    if (decifra(c.dado, c.versao) !== t.trim().slice(0, 200)) quebrou = t;
    if (c.dado.toString('latin1').includes(t.slice(0, 6))) quebrou = `texto aparece: ${t}`;
  }
  confere('300 textos voltam iguais e nenhum aparece no cifrado', quebrou === null, quebrou);
}
{
  const a = cifra('aluguel'), b = cifra('aluguel');
  confere('o mesmo texto cifra diferente a cada vez (iv aleatório)', !a.dado.equals(b.dado));
  const mexido = Buffer.from(a.dado); mexido[20] ^= 1;
  confere('dado adulterado é recusado', decifra(mexido, a.versao) === null);
  process.env.DESCRICAO_CHAVE_2 = randomBytes(32).toString('base64');
  confere('chave nova passa a ser a usada', cifra('x').versao === 2);
  confere('e a linha antiga continua legível com a chave dela', decifra(a.dado, 1) === 'aluguel');
  delete process.env.DESCRICAO_CHAVE_1;
  confere('sem a chave da versão, devolve null em vez de quebrar', decifra(a.dado, 1) === null);
  process.env.DESCRICAO_CHAVE_3 = 'curta-demais';
  confere('chave com tamanho errado é ignorada', versaoAtual() === 2);
}

console.log('\nlog sem dado de ninguém');
{
  const { erroSemDados } = await import('../src/log.js');
  const casos = [
    Object.assign(new Error('duplicate key value violates unique constraint "cliente_casa_id_nome_key"'),
      { code: '23505', constraint: 'cliente_casa_id_nome_key', detail: 'Key (casa_id, nome)=(9f…, Maria da Silva) already exists.' }),
    Object.assign(new Error('invalid input syntax for type integer: "1.8"'), { code: '22P02', routine: 'pg_strtoint32_safe' }),
    new Error('Cannot read properties of undefined (reading \'Carlos Ribeiro\')'),
  ];
  const saidas = casos.map(erroSemDados);
  confere('nome de cliente não vai para o log', !saidas.some((s) => /Maria|Carlos/.test(s)), saidas.join(' | '));
  confere('valor digitado não vai para o log', !saidas.some((s) => /1\.8/.test(s)));
  confere('mas o código e a restrição vão (dá para depurar)', saidas[0].includes('23505') && saidas[0].includes('cliente_casa_id_nome_key'));
  confere('coisa que não é erro não quebra', typeof erroSemDados(null) === 'string' && typeof erroSemDados('x') === 'string');
}

console.log('\ntermos e privacidade');
{
  for (const k of ['CONTROLADOR_NOME', 'CONTROLADOR_DOCUMENTO', 'CONTATO_EMAIL']) delete process.env[k];
  const j = await import('../src/juridico.js');
  let t = j.paginaTermos(), p = j.paginaPrivacidade();
  confere('sem os dados do responsável, a página avisa que é preliminar', /Versão preliminar/.test(t) && /Versão preliminar/.test(p));
  confere('e não inventa um responsável', /responsável a definir/.test(p));
  confere('as duas páginas mostram a versão', t.includes(j.VERSAO_TERMOS) && p.includes(j.VERSAO_TERMOS));
  // o que a política afirma tem que bater com o sistema
  confere('lista quem recebe os dados: Meta, Google Cloud e Neon', ['Meta', 'Google Cloud', 'Neon'].every((x) => p.includes(x)));
  confere('diz que a descrição é cifrada', /cifrada/.test(p));
  confere('ensina a exportar e a apagar', p.includes('exportar meus dados') && p.includes('apagar meus dados'));
  confere('fala da ANPD e do prazo de 3 dias úteis', p.includes('ANPD') && /3 dias úteis/.test(p));
  confere('declara quem lê foto e áudio (Anthropic, Groq) e onde', p.includes('Anthropic') && p.includes('Groq') && /Estados Unidos/.test(p));
  confere('diz que texto escrito não passa por IA de terceiros', /Mensagens escritas não passam por inteligência artificial de terceiros/.test(p));
  confere('diz que foto e áudio não são guardados', /lidos e descartados na hora, nunca guardados/.test(p));
  confere('diz como evitar: escrever em vez de mandar foto', /Escreva o lançamento em vez de mandar a foto/.test(p));
  process.env.CONTROLADOR_NOME = 'Fulano <script>';
  process.env.CONTROLADOR_DOCUMENTO = 'CNPJ 00.000.000/0001-00';
  process.env.CONTATO_EMAIL = 'privacidade@exemplo.test';
  t = j.paginaTermos(); p = j.paginaPrivacidade();
  confere('com os dados preenchidos, some o aviso de preliminar', !/Versão preliminar/.test(t) && j.completo());
  confere('e o nome do responsável sai escapado', p.includes('Fulano &lt;script&gt;') && !p.includes('Fulano <script>'));
  confere('o e-mail vira canal de contato', p.includes('mailto:privacidade@exemplo.test'));
  const aceite = j.textoDoAceite('https://x.test');
  confere('o pedido de aceite do WhatsApp traz os dois links', aceite.includes('https://x.test/termos') && aceite.includes('https://x.test/privacidade'));
  confere('e cabe numa mensagem com botão (1.024)', aceite.length < 900, String(aceite.length));
  confere('nada de undefined nas páginas', !/undefined|NaN/.test(t + p));
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
