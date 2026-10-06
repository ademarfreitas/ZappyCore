/**
 * Planos de ponta a ponta (servidor de verdade, Meta falsa): a conta sem plano
 * ativo fica SOMENTE LEITURA — vê e exporta, não lança — e cada módulo abre só
 * no plano que o tem (Essencial: serviços, orçamento, fatura; Pro: equipe).
 */
import { spawn } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { abreSessao } = await import('../src/acesso.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const TEL_L = '5534900004441', TEL_E = '5534900004442', TEL_P = '5534900004443';
const casas = {};
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [[TEL_L, TEL_E, TEL_P]]);
  const cria = async (nome, tel, plano, extra = '') => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano${extra ? ', teste_ate, plano_ate' : ''})
      VALUES ($1,$1,'ambos',true,false,$2${extra ? `, ${extra}` : ''}) RETURNING id`, [nome, plano])).rows[0].id;
    await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dono',$2,'titular',$3,now()) RETURNING id`, [c, tel, VERSAO_TERMOS])).rows[0].id;
    await consulta(`INSERT INTO conversa (telefone, estado) VALUES ($1, $2) ON CONFLICT (telefone) DO UPDATE SET estado = $2`,
      [tel, JSON.stringify({ passo: 'pronto', conta: { titular: 'Dono', negocioNome: nome } })]);
    return { casa: c, pessoa: p };
  };
  // teste acabou ontem, nunca contratou
  casas.leitura = await cria('Loja Sem Plano', TEL_L, 'nenhum', "current_date - 1, NULL");
  casas.essencial = await cria('Autônomo Essencial', TEL_E, 'essencial');
  casas.plus = await cria('Loja Plus', TEL_P, 'empresa');
  await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em)
    VALUES ($1, 'entrada', 300, current_date - 10, current_date - 10, 'baixado', 'negocio', 'venda', 300, current_date - 10)`, [casas.leitura.casa]);

  const PORTA = 8196, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '',
      TZ: 'America/Sao_Paulo', PORT: String(PORTA),
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000', APP_URL: BASE,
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
  const zap = async (tel, texto) => {
    const antes = saida.filter((x) => x.startsWith('META>')).length;
    const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', contacts: [{ profile: { name: 'X' }, wa_id: tel }],
      messages: [{ from: tel, id: `wamid.pl.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: texto } }] } }] }] });
    await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: ev, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(ev).digest('hex')}` } });
    for (let i = 0; i < 60; i++) {
      const novas = saida.filter((x) => x.startsWith('META>')).slice(antes).map((x) => JSON.parse(x.slice(5))).filter((x) => x.para === tel);
      if (novas.length) return novas.map((x) => x.texto ?? '').join('\n');
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return '';
  };
  const sessao = async ({ casa, pessoa }) => {
    const { sessao: s } = await abreSessao(casa, pessoa, 'teste');
    return { ck: `sessao=${s}`, tok: createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32) };
  };
  const pega = (c, ck) => fetch(BASE + c, { headers: { cookie: ck }, redirect: 'manual' });
  const posta = (c, dados, ck) => fetch(BASE + c, { method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, host: `127.0.0.1:${PORTA}`, cookie: ck }, body: new URLSearchParams(dados).toString() });
  const vendas = async (c) => Number((await consulta('SELECT count(*) n FROM venda WHERE casa_id = $1', [c])).rows[0].n);

  console.log('\nsem plano ativo: somente leitura (WhatsApp)');
  let r = await zap(TEL_L, 'vendi 50 no pix');
  confere('lançar é recusado, dizendo o porquê e o que ainda dá para fazer', /somente leitura/.test(r) && /nada foi apagado/.test(r) && /_planos_/.test(r), r);
  confere('e nada foi gravado', await vendas(casas.leitura.casa) === 0);
  r = await zap(TEL_L, 'paguei 30 de material');
  confere('gasto também não', /somente leitura/.test(r) && !(await consulta(`SELECT 1 FROM movimento WHERE casa_id = $1 AND tipo = 'saida'`, [casas.leitura.casa])).rowCount);
  r = await zap(TEL_L, 'planos');
  confere('"planos" responde, e diz que está somente leitura', /Essencial/.test(r) && /somente leitura/.test(r) && !/Pessoal/.test(r), r);
  r = await zap(TEL_L, 'painel');
  confere('o link do painel continua saindo', /entrar\?t=/.test(r), r);

  console.log('\nsem plano ativo: somente leitura (site)');
  const sL = await sessao(casas.leitura);
  const painel = await pega('/painel', sL.ck);
  const painelTxt = await painel.text();
  confere('o painel abre, com a faixa de somente leitura', painel.status === 200 && /class="so-leitura"/.test(painelTxt) && /escolha um plano/.test(painelTxt));
  confere('os relatórios abrem', (await pega('/relatorios/vendas', sL.ck)).status === 200);
  confere('exportar continua (é direito, não recurso)', (await pega('/exportar.json', sL.ck)).status === 200);
  const venda = await posta('/vender', { form: sL.tok, total: '80', forma: 'vista', envio: `e${Date.now()}` }, sL.ck);
  confere('registrar venda pelo site: recusado com a explicação', venda.status === 403 && /somente leitura/.test(await venda.text()) && await vendas(casas.leitura.casa) === 0);
  confere('ajustar os dados da empresa continua', (await posta('/empresa', { form: sL.tok, negocio_nome: 'Loja Sem Plano' }, sL.ck)).status !== 403);
  const planos = await (await pega('/planos', sL.ck)).text();
  confere('a página de planos mostra o cartão "Somente leitura" e os quatro planos', /Somente leitura/.test(planos) && /ainda não tem um plano ativo/.test(planos)
    && ['Essencial', 'Empresa+', 'Empresa+ PDV', 'Empresa+ CRM'].every((n) => planos.includes(n)) && !planos.includes('>Pessoal<') && !/teste grátis/i.test(planos));

  console.log('\nmódulos por plano');
  const sE = await sessao(casas.essencial);
  confere('Essencial abre Serviços, Orçamentos, Estoque e Minha Equipe', (await pega('/servicos', sE.ck)).status === 200 && (await pega('/orcamentos', sE.ck)).status === 200
    && /Adicionar usuário/.test(await (await pega('/equipe', sE.ck)).text()) && !/está no <b>/.test(await (await pega('/estoque', sE.ck)).text()));
  const pdvE = await (await pega('/pdv', sE.ck)).text();
  confere('Essencial: PDV trancado, apontando o Empresa+ PDV', /Empresa\+ PDV/.test(pdvE) && /PDV: frente de caixa/.test(pdvE));
  const contE = await (await pega('/contador', sE.ck)).text();
  confere('Essencial: Contador e impostos trancado, apontando o Empresa+', /Contador e impostos/.test(contE) && /Empresa\+/.test(contE));
  r = await zap(TEL_E, 'vendi 120 no pix');
  confere('Essencial lança pelo WhatsApp normalmente', /Anotei/.test(r) && await vendas(casas.essencial.casa) === 1, r);
  const sP = await sessao(casas.plus);
  confere('Empresa+: contador abre; PDV trancado (é do Empresa+ PDV)', !/está no <b>/.test(await (await pega('/contador', sP.ck)).text())
    && /Empresa\+ PDV/.test(await (await pega('/pdv', sP.ck)).text()));
  await consulta(`UPDATE casa SET plano = 'pdv' WHERE id = $1`, [casas.plus.casa]);
  confere('virou Empresa+ PDV: o PDV abre na hora (o plano é lido a cada página)', !/está no <b>/.test(await (await pega('/pdv', sP.ck)).text()));

  confere('sem erro no servidor', !saida.some((l) => l.startsWith('ERR') && /erro não tratado|TypeError|ReferenceError/.test(l)), saida.filter((l) => l.startsWith('ERR')).slice(0, 3).join(' | '));
} catch (erro) {
  confere('a suíte quebrou', false, `${erro.message}\n${erro.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (filho) filho.kill();
  for (const x of Object.values(casas)) await consulta('DELETE FROM casa WHERE id = $1', [x.casa]).catch(() => {});
  await consulta('DELETE FROM conversa WHERE telefone = ANY($1)', [[TEL_L, TEL_E, TEL_P]]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
setTimeout(() => process.exit(process.exitCode), 3000).unref();
