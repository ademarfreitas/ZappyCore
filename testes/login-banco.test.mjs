/**
 * Entrar pelo site, contra o banco: pedir código, errar, expirar, usar duas
 * vezes, varrer números e entrar de verdade (a sessão é a mesma do link
 * mágico). Numa casa descartável.
 */
import { consulta, fecha } from '../src/banco.js';
import { pedeCodigo, confereCodigo, quemE, identificador, guardaEmail, limpaCodigos } from '../src/login.js';
import { leSessao, encerraTodas } from '../src/acesso.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const TEL = '5534988887777';
let casa, pessoa;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal)
     VALUES ('Login','Teste Login','ambos',true,false) RETURNING id`)).rows[0].id;
  pessoa = (await consulta(
    `INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,'Ana',$2,'titular') RETURNING id`, [casa, TEL])).rows[0].id;

  console.log('\nachar a pessoa pelo que ela digitou');
  confere('pelo número com DDD e nono dígito', (await quemE(identificador('(34) 98888-7777')))?.id === pessoa);
  confere('pelo número com +55', (await quemE(identificador('+55 34 98888-7777')))?.id === pessoa);
  confere('pelo número SEM o nono dígito', (await quemE(identificador('34 8888-7777')))?.id === pessoa);
  confere('número de outra pessoa não acha', await quemE(identificador('11 91234-5678')) === null);
  const e = await guardaEmail(pessoa, ' Ana@Empresa.com ');
  confere('guarda o e-mail em minúsculas', e.ok && e.email === 'ana@empresa.com');
  confere('acha pelo e-mail, sem ligar para maiúsculas', (await quemE(identificador('ANA@empresa.com')))?.id === pessoa);
  const outraCasa = (await consulta(`INSERT INTO casa (nome) VALUES ('Outra') RETURNING id`)).rows[0].id;
  const outra = (await consulta(
    `INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,'Outro','5511900000001','titular') RETURNING id`, [outraCasa])).rows[0].id;
  const dup = await guardaEmail(outra, 'ana@empresa.com');
  confere('o mesmo e-mail em dois cadastros é recusado', !dup.ok && dup.motivo === 'ja_usado', JSON.stringify(dup));
  await consulta('DELETE FROM casa WHERE id = $1', [outraCasa]);

  console.log('\npedir o código');
  const p1 = await pedeCodigo('34988887777');
  confere('nasce com 6 dígitos e um id', /^\d{6}$/.test(p1.codigo ?? '') && !!p1.id, JSON.stringify({ ...p1, codigo: '***' }));
  const guardado = (await consulta('SELECT codigo_hash, expira_em > now() AS vale, usado_em, tentativas FROM codigo_acesso WHERE id = $1', [p1.id])).rows[0];
  confere('o banco guarda só o hash', !guardado.codigo_hash.includes(p1.codigo) && guardado.codigo_hash.length === 64);
  confere('vale por enquanto, sem uso e sem tentativa', guardado.vale && !guardado.usado_em && guardado.tentativas === 0);
  const fantasma = await pedeCodigo('11 98765-4321');
  confere('número que não existe: mesma resposta, sem código', fantasma.valido && fantasma.id === null && fantasma.codigo === null, JSON.stringify(fantasma));
  confere('texto que não é número nem e-mail é recusado', (await pedeCodigo('abc')).valido === false);

  console.log('\nerrar, expirar e reusar');
  const errado = await confereCodigo(p1.id, '000000' === p1.codigo ? '111111' : '000000', 'teste');
  confere('código errado não entra e conta a tentativa', !errado.ok && errado.motivo === 'errado' && errado.restam === 4, JSON.stringify(errado));
  confere('id inventado não entra', !(await confereCodigo('11111111-1111-1111-1111-111111111111', '123456', 'x')).ok);
  confere('id que não é uuid não entra', !(await confereCodigo('../../etc/passwd', '123456', 'x')).ok);
  confere('código de 5 dígitos não entra', !(await confereCodigo(p1.id, '12345', 'x')).ok);

  const certo = await confereCodigo(p1.id, p1.codigo, 'Chrome no Windows');
  confere('o código certo abre a sessão', certo.ok && !!certo.sessao, JSON.stringify({ ok: certo.ok }));
  const dono = await leSessao(certo.sessao);
  confere('a sessão é a mesma do link mágico (casa, pessoa e nome)', dono?.casaId === casa && dono?.pessoaId === pessoa && dono?.nome === 'Ana', JSON.stringify(dono));
  confere('o mesmo código não entra duas vezes', !(await confereCodigo(p1.id, p1.codigo, 'x')).ok);
  confere('"sair de todos" derruba a sessão', await encerraTodas(pessoa) >= 1 && await leSessao(certo.sessao) === null);

  const p2 = await pedeCodigo('ana@empresa.com');
  confere('pedir pelo e-mail também manda para o WhatsApp da pessoa', !!p2.codigo && p2.pessoa.telefone === TEL);
  await consulta("UPDATE codigo_acesso SET expira_em = now() - interval '1 minute' WHERE id = $1", [p2.id]);
  confere('código expirado não entra', !(await confereCodigo(p2.id, p2.codigo, 'x')).ok);

  console.log('\nforça bruta e enxurrada de pedidos');
  const p3 = await pedeCodigo('34988887777');
  const chutes = [];
  for (let i = 0; i < 6; i++) chutes.push(await confereCodigo(p3.id, String(i).repeat(6) === p3.codigo ? '999999' : String(i).repeat(6), 'x'));
  confere('cinco erros queimam o código', chutes[4].motivo === 'queimado' && chutes[5].motivo === 'invalido', JSON.stringify(chutes.map((c) => c.motivo)));
  confere('e depois nem o código certo entra', !(await confereCodigo(p3.id, p3.codigo, 'x')).ok);
  const enxurrada = [];
  for (let i = 0; i < 3; i++) enxurrada.push(await pedeCodigo('34988887777'));
  confere('o quarto pedido em 15 minutos não manda código novo', enxurrada.at(-1).codigo === null && enxurrada.at(-1).demais === true, JSON.stringify(enxurrada.map((x) => !!x.codigo)));

  console.log('\nlimpeza');
  await consulta("UPDATE codigo_acesso SET expira_em = now() - interval '2 days' WHERE pessoa_id = $1", [pessoa]);
  await limpaCodigos();
  confere('código velho some do banco', Number((await consulta('SELECT count(*) n FROM codigo_acesso WHERE pessoa_id = $1', [pessoa])).rows[0].n) === 0);

  await consulta('DELETE FROM casa WHERE id = $1', [casa]);
  confere('apagar a conta apaga os códigos', Number((await consulta('SELECT count(*) n FROM codigo_acesso WHERE casa_id = $1', [casa])).rows[0].n) === 0);
  casa = null;
} catch (erro) {
  confere('a suíte quebrou', false, `${erro.message}\n${erro.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
