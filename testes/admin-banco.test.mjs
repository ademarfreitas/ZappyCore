/**
 * Console do Zappy Core de ponta a ponta (servidor e banco de verdade):
 * convite e senha, entrar, trava por tentativas, e-mail fora da lista, sessão
 * de cliente que não abre o console, as telas com dados reais, planilha, ficha,
 * acessos, sair e sessão vencida.
 */
import { spawn } from 'node:child_process';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { convida, hashDeSenha } = await import('../src/admin-acesso.js');
const { abreSessao } = await import('../src/acesso.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const ADMIN = 'admin-teste@zappy.test', FORA = 'fora-da-lista@zappy.test';
const SENHA = 'cavalo correto bateria grampo';
const TELS = ['5534900007701', '5534900007702', '5534900007703'];
const casas = [];
let filho = null;

try {
  await consulta('DELETE FROM admin_usuario WHERE email = ANY($1)', [[ADMIN, FORA]]);
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
  const soma = (d) => new Date(Date.parse(`${hoje}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
  const cria = async (nome, tel, campos) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, plano_ciclo, teste_ate, criada_em)
      VALUES ($1,$1,'ambos',true,false,$2,$3,$4,$5, now() - make_interval(days => $6)) RETURNING id`,
    [nome, campos.plano, campos.ate ?? null, campos.ciclo ?? null, campos.teste ?? null, campos.idade ?? 40])).rows[0].id;
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Ana Titular',$2,'titular',$3,now()) RETURNING id`, [c, tel, VERSAO_TERMOS])).rows[0].id;
    casas.push(c);
    return { casa: c, pessoa: p };
  };
  const pagante = await cria('Console Pagante Ltda', TELS[0], { plano: 'pdv', ate: soma(2), ciclo: 'mensal' });
  const emTeste = await cria('Console Teste Parado', TELS[1], { plano: 'nenhum', teste: soma(1), idade: 5 });
  await cria('Console Vencido', TELS[2], { plano: 'empresa', ate: soma(-5), ciclo: 'anual' });
  // uso do pagante: 3 dias com mensagens e envios no mês
  // os três dias no mês corrente (a tela conta o mês): nos dias 1 e 2, para a frente
  for (const d of (Number(hoje.slice(8, 10)) >= 3 ? [0, -1, -2] : [0, 1, 2])) await consulta('INSERT INTO uso (telefone, dia, mensagens) VALUES ($1, $2, 7) ON CONFLICT DO NOTHING', [TELS[0], soma(d)]);
  await consulta(`INSERT INTO envio_mes (mes, numero_id, casa_id, tipo, enviadas) VALUES (date_trunc('month', $1::date)::date, 'numero-console', $2, 'servico', 33)
    ON CONFLICT DO NOTHING`, [hoje, pagante.casa]);

  const PORTA = 8199, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '',
      TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000',
      ADMIN_EMAILS: `${ADMIN}, outro@zappy.test`,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const pega = (c, ck = '') => fetch(BASE + c, { headers: { cookie: ck }, redirect: 'manual' });
  const posta = (c, dados, ck = '', origem = BASE) => fetch(BASE + c, { method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: origem, host: `127.0.0.1:${PORTA}`, cookie: ck }, body: new URLSearchParams(dados).toString() });
  const cookieDe = (r) => (r.headers.get('set-cookie') ?? '').split(';')[0];

  console.log('\nsem sessão');
  let r = await pega('/admin');
  confere('/admin sem sessão vai para /admin/entrar', r.status === 303 && r.headers.get('location') === '/admin/entrar');
  r = await pega('/admin/entrar');
  confere('a tela de entrar: noindex, sem cache, referrer same-origin', r.status === 200 && /noindex/.test(r.headers.get('x-robots-tag')) && r.headers.get('referrer-policy') === 'same-origin'
    && /no-store/.test(r.headers.get('cache-control')));
  const cliente = await abreSessao(pagante.casa, pagante.pessoa, 'teste');
  r = await pega('/admin', `sessao=${cliente.sessao}`);
  confere('sessão de CLIENTE não abre o console', r.status === 303 && r.headers.get('location') === '/admin/entrar');

  console.log('\nconvite e senha');
  const token = await convida(ADMIN);
  let txt = await (await pega(`/admin/senha?t=${token}`)).text();
  confere('o convite abre a tela com o e-mail', txt.includes(ADMIN) && /Definir a senha/.test(txt));
  r = await posta('/admin/senha', { t: token, senha: SENHA, senha2: 'outra coisa qualquer' });
  confere('senhas diferentes: recusado', r.status === 400 && /não são iguais/.test(await r.text()));
  r = await posta('/admin/senha', { t: token, senha: 'curta', senha2: 'curta' });
  let corpo = await r.text();
  confere('senha fraca: recusada', /pelo menos 12/.test(corpo), `${r.status} ${corpo.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').slice(-300)}`);
  r = await posta('/admin/senha', { t: token, senha: SENHA, senha2: SENHA }, '', 'https://site-de-fora.com');
  confere('formulário vindo de outro site: 403', r.status === 403);
  r = await posta('/admin/senha', { t: token, senha: SENHA, senha2: SENHA });
  corpo = await r.text();
  confere('senha salva', r.status === 200 && /Senha salva/.test(corpo), `${r.status} ${corpo.replace(/<[^>]+>/g, ' ').replace(/ +/g, ' ').slice(-300)} | ${saida.filter((l) => l.startsWith('ERR')).slice(-3).join(' | ')}`);
  const guardado = (await consulta('SELECT senha_hash FROM admin_usuario WHERE email = $1', [ADMIN])).rows[0].senha_hash;
  confere('no banco: só o scrypt, nunca a senha', /^scrypt\$/.test(guardado) && !guardado.includes('cavalo'));
  r = await posta('/admin/senha', { t: token, senha: SENHA, senha2: SENHA });
  confere('o convite não vale duas vezes', r.status === 400);

  console.log('\nentrar');
  r = await posta('/admin/entrar', { email: ADMIN, senha: 'senha errada mesmo' });
  const erroSenha = await r.text();
  r = await posta('/admin/entrar', { email: 'ninguem@zappy.test', senha: 'senha errada mesmo' });
  const erroEmail = await r.text();
  confere('senha errada e e-mail desconhecido: a mesma mensagem', r.status === 401 && /E-mail ou senha incorretos/.test(erroSenha) && /E-mail ou senha incorretos/.test(erroEmail));
  r = await posta('/admin/entrar', { email: ADMIN.toUpperCase(), senha: SENHA });
  const ck = cookieDe(r);
  confere('entra (e-mail em qualquer caixa): cookie só de /admin, HttpOnly, Strict', r.status === 303 && r.headers.get('location') === '/admin'
    && /^zadmin=/.test(ck) && /Path=\/admin/.test(r.headers.get('set-cookie')) && /HttpOnly/.test(r.headers.get('set-cookie')) && /SameSite=Strict/.test(r.headers.get('set-cookie')));
  confere('a entrada vai para o log sem o e-mail', saida.some((l) => l.includes('console: entrada de administrador')) && !saida.some((l) => l.includes(ADMIN)));

  console.log('\nas telas');
  txt = await (await pega('/admin', ck)).text();
  confere('visão geral: indicadores e triagem', /Receita recorrente \(MRR\)/.test(txt) && /Triagem de hoje/.test(txt) && /Ciclo de vida/.test(txt));
  confere('contas de teste ficam fora por padrão', !txt.includes('Console Pagante Ltda'));
  txt = await (await pega('/admin?teste=1', ck)).text();
  confere('com contas de teste: renovar o pagante, onboarding do parado, recuperar o vencido', txt.includes('Console Pagante Ltda') && /Renovar/.test(txt)
    && txt.includes('Console Teste Parado') && /Onboarding/.test(txt) && txt.includes('Console Vencido') && /Recuperar/.test(txt));
  confere('botão WhatsApp com a mensagem pronta', txt.includes(`wa.me/${TELS[0]}?text=`));
  txt = await (await pega('/admin/clientes?teste=1&fase=nunca_usou', ck)).text();
  confere('filtro por fase: só quem nunca usou', txt.includes('Console Teste Parado') && !txt.includes('Console Pagante Ltda'));
  txt = await (await pega('/admin/clientes?teste=1&q=pagante', ck)).text();
  confere('busca: mensal, R$ 259,00, 21 recebidas e 33 respostas do bot', txt.includes('Console Pagante Ltda') && /Mensal/.test(txt) && txt.includes('R$ 259,00')
    && txt.includes('21 recebidas') && txt.includes('33 respostas do bot'));
  txt = await (await pega(`/admin/clientes?teste=1&de=${soma(-60)}&ate=${hoje}&grao=semana`, ck)).text();
  confere('painel de crescimento: período personalizado, semanal, 4 gráficos e coortes', /Crescimento de clientes/.test(txt) && /visão semanal/.test(txt)
    && (txt.match(/<svg viewBox/g) ?? []).length === 4 && /Coortes: retenção por uso/.test(txt) && /Novos cadastros/.test(txt));
  confere('nenhum "undefined" na tela', !/undefined|NaN/.test(txt) && !/undefined|NaN/.test(await (await pega('/admin?teste=1', ck)).text()));
  r = await pega('/admin/clientes.csv?teste=1&q=console', ck);
  const csv = await r.text();
  confere('planilha: cabeçalho, 3 clientes, ponto e vírgula', /text\/csv/.test(r.headers.get('content-type')) && /Empresa;Titular;Telefone/.test(csv) && csv.trim().split('\r\n').length === 4);
  txt = await (await pega(`/admin/clientes/${pagante.casa}`, ck)).text();
  confere('ficha: saúde, módulos, uso do plano, 6 meses', txt.includes('Console Pagante Ltda') && /Saúde: \d+\/100/.test(txt) && /Uso do plano/.test(txt) && /Últimos 6 meses/.test(txt));
  confere('ficha de cliente que não existe: 404', (await pega('/admin/clientes/00000000-0000-4000-8000-000000000000', ck)).status === 404);
  r = await posta('/admin', {}, ck);
  confere('POST em tela do console: 405', r.status === 405);

  console.log('\nassinatura e custos');
  txt = await (await pega(`/admin/clientes/${pagante.casa}`, ck)).text();
  const formTok = txt.match(/name="form" value="([0-9a-f]{32})"/)?.[1];
  confere('ficha: o que rende e custa, e o formulário de assinatura', /O que este cliente rende e custa/.test(txt) && /Salvar assinatura/.test(txt));
  r = await posta(`/admin/clientes/${pagante.casa}/assinatura`, { form: 'errado', plano: 'pdv', ciclo: 'anual', ate: '' }, ck);
  confere('assinatura sem o token do formulário: 403', r.status === 403);
  r = await posta(`/admin/clientes/${pagante.casa}/assinatura`, { form: formTok, plano: 'crm', ciclo: 'anual', ate: '' }, ck);
  const assin = (await consulta('SELECT plano, plano_ciclo, plano_ate::text FROM casa WHERE id = $1', [pagante.casa])).rows[0];
  const hist = (await consulta(`SELECT origem FROM plano_historico WHERE casa_id = $1 ORDER BY criado_em DESC LIMIT 1`, [pagante.casa])).rows[0];
  confere('assinatura: Empresa+ CRM anual, vence em 12 meses, no histórico com origem "console"', r.status === 303 && assin.plano === 'crm' && assin.plano_ciclo === 'anual'
    && assin.plano_ate.slice(0, 4) === String(Number(hoje.slice(0, 4)) + 1) && hist?.origem === 'console', JSON.stringify(assin));
  txt = await (await pega('/admin/clientes?teste=1&q=pagante', ck)).text();
  confere('a lista mostra "Anual" e a receita de 1/12 (2.990/12 = 249,17)', /Anual/.test(txt) && txt.includes('R$ 249,17'));
  r = await pega('/admin/clientes.csv?teste=1&q=pagante', ck);
  const csv2 = await r.text();
  confere('planilha: custo item a item (WhatsApp, Claude, Groq, notas, fixo) e cobrança', /Custo IA foto \(Claude\)/.test(csv2) && /Custo IA áudio \(Groq\)/.test(csv2)
    && /Custo fixo rateado/.test(csv2) && /;Anual;/.test(csv2));
  txt = await (await pega('/admin/custos', ck)).text();
  confere('aba Custos: por plano, por fornecedor, 6 meses, fixos e premissas', /Por plano: receita, custo e margem/.test(txt) && /Por fornecedor/.test(txt)
    && /Anthropic \(Claude\)/.test(txt) && /Groq \(Whisper\)/.test(txt) && /Custo variável nos últimos 6 meses/.test(txt) && /Premissas de preço/.test(txt));
  const par = Object.fromEntries((await consulta('SELECT chave, valor FROM admin_parametro')).rows.map((x) => [x.chave, x.valor]));
  r = await posta('/admin/custos/premissas', { form: formTok, cambio_usd: '999' }, ck);
  confere('premissa fora do limite: recusada e nada muda', /Entre 1 e 20/.test(await r.text())
    && (await consulta("SELECT valor FROM admin_parametro WHERE chave = 'cambio_usd'")).rows[0].valor === par.cambio_usd);
  r = await posta('/admin/custos/premissas', { form: formTok, ...par }, ck);
  confere('premissas salvas (os mesmos valores de antes)', r.status === 303);
  r = await posta('/admin/custos/fixos', { form: formTok, nome: 'Teste fixo console', fornecedor: 'Fornecedor teste', valor_mensal: '1.234,50' }, ck);
  const fixo = (await consulta("SELECT id, valor_mensal FROM admin_custo_fixo WHERE nome = 'Teste fixo console'")).rows[0];
  confere('custo fixo cadastrado (1.234,50)', r.status === 303 && Number(fixo?.valor_mensal) === 1234.5);
  txt = await (await pega('/admin/custos', ck)).text();
  confere('o fixo aparece em fornecedores e no total', /Teste fixo console \(fixo\)/.test(txt) && txt.includes('R$ 1.234,50'));
  r = await posta(`/admin/custos/fixos/${fixo.id}`, { form: formTok, nome: 'Teste fixo console', fornecedor: '', valor_mensal: '10', ativo: '0', acao: 'salvar' }, ck);
  confere('custo fixo pausado', (await consulta('SELECT ativo, valor_mensal FROM admin_custo_fixo WHERE id = $1', [fixo.id])).rows[0].ativo === false);
  r = await posta(`/admin/custos/fixos/${fixo.id}`, { form: formTok, acao: 'remover' }, ck);
  confere('custo fixo removido', !(await consulta('SELECT 1 FROM admin_custo_fixo WHERE id = $1', [fixo.id])).rowCount);

  console.log('\ntrava e lista');
  for (let i = 0; i < 5; i++) r = await posta('/admin/entrar', { email: ADMIN, senha: `errada numero ${i}` });
  confere('5 erros: conta travada, com o motivo', /travada/.test(await r.text()));
  r = await posta('/admin/entrar', { email: ADMIN, senha: SENHA });
  confere('travada: nem a senha certa entra', r.status === 401 && /travada/.test(await r.text()));
  await consulta('UPDATE admin_usuario SET bloqueado_ate = NULL, tentativas = 0 WHERE email = $1', [ADMIN]);
  await consulta('INSERT INTO admin_usuario (email, senha_hash, senha_em) VALUES ($1, $2, now())', [FORA, await hashDeSenha(SENHA)]);
  r = await posta('/admin/entrar', { email: FORA, senha: SENHA });
  confere('admin no banco mas fora de ADMIN_EMAILS: não entra (mesma mensagem)', r.status === 401 && /E-mail ou senha incorretos/.test(await r.text()));
  txt = await (await pega('/admin/acessos', ck)).text();
  confere('acessos: entrou, senha errada, travado, fora da lista — sem IP', /Entrou/.test(txt) && /Senha errada/.test(txt) && /Travado/.test(txt) && /Fora da lista/.test(txt) && !/127\.0\.0\.1/.test(txt));

  console.log('\nsair e sessão vencida');
  txt = await (await pega('/admin', ck)).text();
  const form = txt.match(/name="form" value="([0-9a-f]{32})"/)?.[1];
  r = await posta('/admin/sair', { form: 'errado' }, ck);
  confere('sair sem o token do formulário: 403', r.status === 403);
  r = await posta('/admin/sair', { form }, ck);
  confere('sair: apaga o cookie e volta para entrar', r.status === 303 && /Max-Age=0/.test(r.headers.get('set-cookie')));
  confere('a sessão encerrada não abre mais', (await pega('/admin', ck)).status === 303);
  r = await posta('/admin/entrar', { email: ADMIN, senha: SENHA });
  const ck2 = cookieDe(r);
  await consulta(`UPDATE admin_sessao SET expira_em = now() - interval '1 minute' WHERE admin_id = (SELECT id FROM admin_usuario WHERE email = $1)`, [ADMIN]);
  confere('sessão com mais de 12 h: pede para entrar de novo', (await pega('/admin', ck2)).status === 303);
  confere('sem erro no servidor', !saida.some((l) => l.startsWith('ERR') && /erro não tratado|TypeError|ReferenceError/.test(l)), saida.filter((l) => l.startsWith('ERR')).slice(0, 3).join(' | '));
} catch (erro) {
  confere('a suíte quebrou', false, `${erro.message}\n${erro.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (filho) filho.kill();
  await consulta('DELETE FROM admin_usuario WHERE email = ANY($1)', [[ADMIN, FORA]]).catch(() => {});
  await consulta("DELETE FROM admin_custo_fixo WHERE nome = 'Teste fixo console'").catch(() => {});
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await consulta('DELETE FROM uso WHERE telefone = ANY($1)', [TELS]).catch(() => {});
  await consulta("DELETE FROM envio_mes WHERE numero_id = 'numero-console'").catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
setTimeout(() => process.exit(process.exitCode), 3000).unref();
