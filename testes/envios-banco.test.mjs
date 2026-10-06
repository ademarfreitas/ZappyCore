/**
 * Contagem de mensagens do WhatsApp (src/envios.js), com o servidor de verdade
 * e a Meta falsa: cada resposta sai do número configurado e é contada para a
 * empresa de quem recebeu; o uso do mês e o custo batem com a conta à mão.
 */
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { usoDoMes, envioPorEmpresa, FRANQUIA, PRECO_MENSAGEM } = await import('../src/envios.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const TEL_A = '5534900006661', TEL_B = '5534900006662';
const NUMERO = 'numero-de-teste-envios';
const casas = [];
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [[TEL_A, TEL_B]]);
  await consulta('DELETE FROM envio_mes WHERE numero_id = $1', [NUMERO]);
  for (const [nome, tel] of [['Loja Envios A', TEL_A], ['Loja Envios B', TEL_B]]) {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
      VALUES ($1,$1,'ambos',true,false,'empresa','2027-12-31') RETURNING id`, [nome])).rows[0].id;
    await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
    await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dono',$2,'titular',$3,now())`, [c, tel, VERSAO_TERMOS]);
    await consulta(`INSERT INTO conversa (telefone, estado) VALUES ($1, $2) ON CONFLICT (telefone) DO UPDATE SET estado = $2`,
      [tel, JSON.stringify({ passo: 'pronto', conta: { titular: 'Dono', negocioNome: nome } })]);
    casas.push(c);
  }
  const antes = await usoDoMes();

  const PORTA = 8198, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '',
      TZ: 'America/Sao_Paulo', PORT: String(PORTA),
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: NUMERO, APP_URL: BASE,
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
  let seq = 0;
  const meta = () => saida.filter((x) => x.startsWith('META>')).map((x) => JSON.parse(x.slice(5)));
  const zap = async (tel, texto) => {
    const n0 = meta().length;
    const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', metadata: { phone_number_id: 'outro-numero-qualquer', display_phone_number: '5534999990000' },
      contacts: [{ profile: { name: 'X' }, wa_id: tel }],
      messages: [{ from: tel, id: `wamid.env.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: texto } }] } }] }] });
    await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: ev, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(ev).digest('hex')}` } });
    for (let i = 0; i < 60; i++) {
      if (meta().length > n0) return meta().slice(n0);
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return [];
  };

  console.log('\num número só');
  let r = await zap(TEL_A, 'planos');
  confere('a resposta sai do número configurado, mesmo que a mensagem diga outro', r.length && r.every((x) => x.de === NUMERO), JSON.stringify(r.map((x) => x.de)));
  await zap(TEL_A, 'painel');
  await zap(TEL_B, 'planos');
  await new Promise((ok) => setTimeout(ok, 500));

  console.log('\ncontagem');
  const porEmpresa = await envioPorEmpresa();
  const a = porEmpresa.find((x) => x.casaId === casas[0]), b = porEmpresa.find((x) => x.casaId === casas[1]);
  const enviadasA = meta().filter((x) => x.para === TEL_A).length, enviadasB = meta().filter((x) => x.para === TEL_B).length;
  confere('cada mensagem é contada para a empresa de quem recebeu', a?.servico === enviadasA && b?.servico === enviadasB && enviadasA >= 2, `${a?.servico}/${enviadasA} ${b?.servico}/${enviadasB}`);
  const depois = await usoDoMes();
  confere('o uso do mês soma as duas empresas', depois.servico - antes.servico === enviadasA + enviadasB);
  confere('a franquia que sobra diminui junto', depois.sobra === Math.max(0, FRANQUIA - depois.servico));
  confere('custo: só o que passa da franquia, mais os modelos', depois.custo === Math.round((Math.max(0, depois.servico - FRANQUIA) + depois.modelo) * PRECO_MENSAGEM * 100) / 100);
  confere('sem erro no servidor', !saida.some((l) => l.startsWith('ERR') && /erro não tratado|TypeError|ReferenceError|contagem de envio falhou/.test(l)),
    saida.filter((l) => l.startsWith('ERR')).slice(0, 3).join(' | '));
} catch (erro) {
  confere('a suíte quebrou', false, `${erro.message}\n${erro.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (filho) filho.kill();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await consulta('DELETE FROM envio_mes WHERE numero_id = $1', [NUMERO]).catch(() => {});
  await consulta('DELETE FROM conversa WHERE telefone = ANY($1)', [[TEL_A, TEL_B]]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
setTimeout(() => process.exit(process.exitCode), 3000).unref();
