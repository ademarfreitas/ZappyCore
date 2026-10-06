/**
 * Testa o acesso ao painel contra o banco de verdade — é o cofre do produto.
 * Rodar com: npm run teste:banco
 */
import { consulta, fecha } from '../src/banco.js';
import {
  criaLink, entraComLink, leSessao, encerraSessao, encerraTodas, cookie,
  cookieDeSessao, cookieVazio,
} from '../src/acesso.js';
import { painel } from '../src/consultas.js';
import { paginaPainel, esc, dinheiro } from '../src/html.js';

let passou = 0, falhou = 0;
const ok = (n) => { passou++; console.log(`  ok   ${n}`); };
const nok = (n, d = '') => { falhou++; console.log(`  FALHOU ${n} — ${d}`); };
const confere = (n, c, d = '') => (c ? ok(n) : nok(n, d));

let casaId, pessoaId;
const TEL = '55TESTEPAINEL';

try {
  casaId = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei) VALUES
     ('Teste', 'Oficina de Teste', 'servico', true) RETURNING id`)).rows[0].id;
  pessoaId = (await consulta(
    `INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,'Ana',$2,'titular') RETURNING id`,
    [casaId, TEL])).rows[0].id;

  console.log('\nlink mágico');
  {
    const { token } = await criaLink({ casaId, pessoaId, telefone: TEL });
    confere('o token cru não fica no banco',
      (await consulta('SELECT 1 FROM link_magico WHERE token_hash = $1', [token])).rowCount === 0);

    const primeira = await entraComLink(token, 'teste');
    confere('o link abre a sessão', primeira?.pessoaId === pessoaId);

    const segunda = await entraComLink(token, 'teste');
    confere('o mesmo link não abre duas vezes', segunda === null);

    await encerraSessao(primeira.sessao);
  }
  confere('token inventado não entra', (await entraComLink('nao-existe', 'x')) === null);
  confere('token vazio não entra', (await entraComLink('', 'x')) === null);

  {
    const { token } = await criaLink({ casaId, pessoaId, telefone: TEL });
    await consulta("UPDATE link_magico SET expira_em = now() - interval '1 minute' WHERE usado_em IS NULL");
    confere('link vencido não entra', (await entraComLink(token, 'x')) === null);
  }

  console.log('\nsessão');
  let sessaoA, sessaoB;
  {
    const a = await criaLink({ casaId, pessoaId, telefone: TEL });
    sessaoA = (await entraComLink(a.token, 'celular')).sessao;
    const b = await criaLink({ casaId, pessoaId, telefone: TEL });
    sessaoB = (await entraComLink(b.token, 'computador')).sessao;

    const dono = await leSessao(sessaoA);
    confere('a sessão sabe de quem é', dono?.pessoaId === pessoaId);
    confere('e traz o negócio', dono?.negocio === 'Oficina de Teste', dono?.negocio);
    confere('e o teto do MEI', dono?.tetoAnual === 81000, String(dono?.tetoAnual));
    confere('sessão inventada não vale', (await leSessao('qualquer')) === null);

    await encerraSessao(sessaoA);
    confere('sair encerra só o aparelho usado', (await leSessao(sessaoA)) === null);
    confere('o outro aparelho continua dentro', (await leSessao(sessaoB)) !== null);

    const quantas = await encerraTodas(pessoaId);
    confere('sair de todos encerra o resto', quantas === 1, String(quantas));
    confere('e aí nenhum vale', (await leSessao(sessaoB)) === null);
  }

  console.log('\ncookie');
  confere('lê o valor certo entre outros',
    cookie('a=1; sessao=abc; b=2', 'sessao') === 'abc');
  confere('não confunde nome parecido',
    cookie('naosessao=x; sessao=ok', 'sessao') === 'ok');
  confere('ausente vira null', cookie('a=1', 'sessao') === null);
  confere('o cookie é HttpOnly, Secure e SameSite',
    /HttpOnly/.test(cookieDeSessao('x')) && /Secure/.test(cookieDeSessao('x')) && /SameSite=Lax/.test(cookieDeSessao('x')));
  confere('o cookie de saída expira na hora', /Max-Age=0/.test(cookieVazio()));

  console.log('\npainel com banco vazio');
  {
    const d = await painel(casaId, '2026-09-20', 81000);
    confere('resultado zero, sem quebrar', d.agora.resultado === 0);
    confere('não inventa "sobra por cem"', d.agora.sobraPorCem === null);
    confere('seis meses de tendência', d.tendencia.length === 6, String(d.tendencia.length));
    confere('nenhum devedor', d.quemDeve.length === 0);
    confere('teto zerado', d.limite.faturado === 0 && d.limite.restante === 81000);
    confere('sem projeção de estouro sem venda', d.limite.mesEstouro === null);

    const pagina = paginaPainel({
      dono: { nome: 'Ana', negocio: 'Oficina de Teste', mei: true, tetoAnual: 81000 },
      dados: d,
    });
    confere('a página sai inteira', pagina.startsWith('<!doctype html>') && pagina.includes('</html>'));
    confere('mostra o negócio', pagina.includes('Oficina de Teste'));
    confere('explica o vazio em vez de mostrar caixa em branco',
      pagina.includes('Nenhuma venda registrada neste período'), 'sem texto de estado vazio');
    confere('e ensina o que mandar no WhatsApp',
      pagina.includes('vendi 500 pro João'), 'não diz o que fazer');
    confere('não indexa em buscador', pagina.includes('noindex'));
    confere('tem o sair de todos os aparelhos', pagina.includes('tudo=1'));
  }

  console.log('\nescape de conteúdo');
  confere('nome com HTML é escapado', esc('<script>x</script>') === '&lt;script&gt;x&lt;/script&gt;');
  confere('aspas viram entidade', esc('a"b\'c').includes('&quot;'));
  {
    const d = await painel(casaId, '2026-09-20', 81000);
    const pagina = paginaPainel({
      dono: { nome: 'Ana', negocio: '<img src=x onerror=alert(1)>', mei: false, tetoAnual: 81000 },
      dados: d,
    });
    confere('nome de negócio malicioso não vira tag', !pagina.includes('<img src=x'));
  }
  confere('dinheiro formata em pt-BR', dinheiro(1234) === 'R$ 1.234', dinheiro(1234));
} catch (erro) {
  nok('erro inesperado', erro.message);
} finally {
  if (casaId) await consulta('DELETE FROM casa WHERE id = $1', [casaId]).catch(() => {});
  await fecha();
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
