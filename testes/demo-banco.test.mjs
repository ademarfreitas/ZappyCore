/**
 * Demonstração aberta (src/demo.js), com o servidor de verdade:
 *   · /demo só existe com DEMO_ABERTA=1; a primeira visita monta a empresa de
 *     exemplo e a página tenta de novo até abrir o painel;
 *   · as telas principais abrem com dados (90 dias de movimento);
 *   · nada grava: formulário, assinatura, senha e conta respondem 403;
 *   · "sair de todos os aparelhos" na demo não derruba os outros visitantes;
 *   · nenhuma mensagem do WhatsApp sai para os telefones 5500…;
 *   · a montagem do dia seguinte troca a velha sem deixar a demo vazia.
 */
import { spawn } from 'node:child_process';
const { consulta, fecha } = await import('../src/banco.js');
const { demoPronta, esperaMontagem, ehTelefoneDeDemo, NEGOCIO_DEMO } = await import('../src/demo.js');
const { hoje: hojeNoBrasil } = await import('../src/data.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const dia = 86400000;
const soma = (h, n) => new Date(Date.parse(`${h}T12:00:00Z`) + n * dia).toISOString().slice(0, 10);
let filho = null;

const sobe = async (porta, extra = {}) => {
  const saida = [];
  const p = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '',
      TZ: 'America/Sao_Paulo', PORT: String(porta),
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-demo', APP_URL: `http://127.0.0.1:${porta}`,
      ...extra,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  p.stdout.on('data', (b) => saida.push(...String(b).split('\n')));
  p.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  return { p, saida };
};

try {
  await consulta('DELETE FROM casa WHERE demo');

  console.log('\nsem DEMO_ABERTA, /demo leva à página inicial');
  {
    const s = await sobe(8211);
    const r = await fetch('http://127.0.0.1:8211/demo', { redirect: 'manual' });
    confere('/demo → 302 para /', r.status === 302 && r.headers.get('location') === '/', `${r.status}`);
    const site = await (await fetch('http://127.0.0.1:8211/')).text();
    confere('o site não mostra o botão da demonstração', !site.includes('href="/demo"'));
    s.p.kill();
  }

  const PORTA = 8210, BASE = `http://127.0.0.1:${PORTA}`;
  const s = await sobe(PORTA, { DEMO_ABERTA: '1' });
  filho = s.p;

  console.log('\na primeira visita monta a demonstração');
  const site = await (await fetch(`${BASE}/`)).text();
  confere('o site mostra "Ver a demonstração"', site.includes('href="/demo"'));
  const t0 = Date.now();
  let r = await fetch(`${BASE}/demo`, { redirect: 'manual' });
  const primeira = await r.text();
  const segurou = Date.now() - t0;
  // no Cloud Run o processador só anda durante a requisição: a primeira visita
  // fica aberta enquanto monta (até 25 s); montagem rápida já entra de uma vez
  confere('a primeira visita espera a montagem: entra direto ou "Preparando…" depois de ~25 s',
    (r.status === 302 && segurou < 26000) || (r.status === 200 && primeira.includes('Preparando') && primeira.includes('http-equiv="refresh"') && segurou > 20000), `${r.status} ${segurou} ms`);
  let cookie = r.status === 302 ? r.headers.get('set-cookie')?.split(';')[0] : null;
  for (let i = 0; i < 120 && !cookie; i++) {
    await new Promise((ok) => setTimeout(ok, 1000));
    r = await fetch(`${BASE}/demo`, { redirect: 'manual' });
    if (r.status === 302) cookie = r.headers.get('set-cookie')?.split(';')[0];
    else await r.text();
  }
  confere('depois de montada, /demo abre o painel com uma sessão', !!cookie && r.headers.get('location') === '/painel');
  confere('a sessão do visitante é curta (1 dia)', /Max-Age=86400/i.test(r.headers.get('set-cookie') ?? ''), r.headers.get('set-cookie'));

  const demo = (await consulta(`SELECT id, demo_dia::text AS dia, plano FROM casa WHERE demo AND demo_pronta_em IS NOT NULL`)).rows;
  confere('uma demonstração pronta, de hoje, no plano CRM', demo.length === 1 && demo[0].dia === hojeNoBrasil() && demo[0].plano === 'crm', JSON.stringify(demo));
  const casaId = demo[0]?.id;
  const tels = (await consulta(`SELECT telefone FROM pessoa WHERE casa_id = $1 UNION ALL SELECT telefone FROM cliente WHERE casa_id = $1 AND telefone IS NOT NULL`, [casaId])).rows;
  confere('todo telefone da demonstração é 5500… (não existe)', tels.length > 5 && tels.every((t) => ehTelefoneDeDemo(t.telefone)), JSON.stringify(tels.slice(0, 3)));
  const mov = (await consulta(`SELECT count(*)::int n, min(data_caixa)::text de FROM movimento WHERE casa_id = $1 AND tipo = 'entrada'`, [casaId])).rows[0];
  confere('centenas de vendas, desde 90 dias atrás', mov.n > 300 && mov.de <= soma(hojeNoBrasil(), -85), JSON.stringify(mov));

  console.log('\nas telas abrem, com o aviso de demonstração');
  const get = (c, caminho) => fetch(`${BASE}${caminho}`, { headers: { cookie: c }, redirect: 'manual' });
  for (const caminho of ['/painel', '/vendas', '/clientes', '/produtos', '/estoque', '/financeiro', '/relatorios', '/crm', '/pdv']) {
    const x = await get(cookie, caminho);
    const t = await x.text();
    confere(`${caminho} abre`, x.status === 200 && !t.includes('Somente leitura</') && !t.includes('Você precisa entrar'), `${x.status}`);
    if (caminho === '/painel') {
      confere('o painel diz que é demonstração e o nome da empresa', t.includes('Demonstração.') && t.includes(NEGOCIO_DEMO));
      confere('sem o aviso de "somente leitura" de conta sem plano', !t.includes('A conta ainda não tem um plano ativo'));
    }
  }

  console.log('\nnada grava');
  for (const [m, caminho] of [['POST', '/empresa'], ['POST', '/lancar'], ['POST', '/assinatura'], ['GET', '/assinatura'], ['GET', '/conta/senha'], ['POST', '/conta/senha'], ['POST', '/pdv/venda']]) {
    const x = await fetch(`${BASE}${caminho}`, { method: m, headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', origin: BASE }, body: m === 'POST' ? 'nome=X' : undefined, redirect: 'manual' });
    const t = await x.text();
    confere(`${m} ${caminho} → 403 "nada é gravado"`, x.status === 403 && t.includes('nada é gravado'), `${x.status}`);
  }
  const nome = (await consulta('SELECT negocio_nome FROM casa WHERE id = $1', [casaId])).rows[0].negocio_nome;
  confere('o nome da empresa não mudou', nome === NEGOCIO_DEMO);

  console.log('\nsair');
  r = await fetch(`${BASE}/demo`, { redirect: 'manual' });
  const outro = r.headers.get('set-cookie')?.split(';')[0];
  await (await get(cookie, '/sair?tudo=1')).text();
  confere('quem saiu, saiu', (await get(cookie, '/painel')).status !== 200 || !(await (await get(cookie, '/painel')).text()).includes('Demonstração.'));
  const t2 = await (await get(outro, '/painel')).text();
  confere('"sair de todos" na demo não derruba o outro visitante', t2.includes('Demonstração.'));

  console.log('\nWhatsApp');
  const metas = s.saida.filter((x) => x.startsWith('META>')).map((x) => JSON.parse(x.slice(5)));
  confere('nada foi mandado à Meta para números da demonstração', !metas.some((m) => ehTelefoneDeDemo(m.to)), `${metas.length}`);
  {
    let chamou = 0;
    const antes = globalThis.fetch;
    globalThis.fetch = async () => { chamou++; return new Response('{}', { status: 200 }); };
    process.env.WHATSAPP_TOKEN = 'falso'; process.env.WHATSAPP_PHONE_NUMBER_ID = 'x';
    const { enviaTexto } = await import('../src/whatsapp.js');
    const ok = await enviaTexto('5500900000001', 'oi');
    globalThis.fetch = antes;
    confere('enviaTexto para 5500… não chama a Meta', ok === true && chamou === 0, `${chamou}`);
  }

  console.log('\no dia seguinte');
  const amanha = soma(hojeNoBrasil(), 1);
  const enquanto = await demoPronta(amanha);
  confere('enquanto monta a de amanhã, a de hoje continua servindo', enquanto === casaId);
  await esperaMontagem();
  const depois = (await consulta(`SELECT id, demo_dia::text AS dia FROM casa WHERE demo`)).rows;
  confere('pronta a nova, a velha é apagada (só uma fica)', depois.length === 1 && depois[0].dia === amanha && depois[0].id !== casaId, JSON.stringify(depois));
  confere('e o visitante da velha cai fora (sessão apagada junto)', !(await (await get(outro, '/painel')).text()).includes('Demonstração.'));
} catch (e) {
  falhou++;
  console.log('  FALHOU (exceção)', e);
} finally {
  filho?.kill();
  await consulta('DELETE FROM casa WHERE demo').catch(() => {});
  await fecha();
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
