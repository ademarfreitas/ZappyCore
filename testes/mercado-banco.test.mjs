/**
 * Ir ao mercado, de ponta a ponta (servidor, banco e Asaas de mentira):
 * Minha assinatura (página, formulário, CSRF, documento, pagar), o aviso do
 * Asaas (token no cabeçalho), conta somente leitura assinando, primeiros
 * passos no painel, indicação vinda da primeira mensagem do WhatsApp até a
 * recompensa, "planos"/"indicar" no WhatsApp, depoimento publicado no site
 * e o lembrete do fim do teste.
 */
import { spawn } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { iniciaAsaasFalsa } from './asaas-falsa.mjs';

const falsa = await iniciaAsaasFalsa();
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { codigoDaCasa } = await import('../src/indicacao.js');
const { salvaDepoimento } = await import('../src/depoimentos.js');
const { mandaLembretes, pendentes } = await import('../src/lembretes.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TELS = ['5534900009901', '5534900009902', '5534900009903', '5534900009904'];
const TOKEN_AVISO = 'token-do-aviso-de-teste-123456789';
const CPF = '52998224725';
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const soma = (d) => new Date(Date.parse(`${hoje}T12:00:00Z`) + d * 86400000).toISOString().slice(0, 10);
const casas = [];
let filho = null;
const DEP = 'Depoimento de teste do mercado — pode apagar';

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  await consulta('DELETE FROM conversa WHERE telefone = ANY($1)', [TELS]);
  await consulta('DELETE FROM depoimento WHERE texto = $1', [DEP]);
  const cria = async (nome, tel, { teste = soma(3), plano = 'nenhum', ate = null } = {}) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, teste_ate)
      VALUES ($1,$1,'ambos',true,false,$2,$3,$4) RETURNING id`, [nome, plano, ate, teste])).rows[0].id;
    await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Rita Dona',$2,'titular',$3,now()) RETURNING id`,
      [c, tel, VERSAO_TERMOS])).rows[0].id;
    await consulta(`INSERT INTO conversa (telefone, estado) VALUES ($1, $2) ON CONFLICT (telefone) DO UPDATE SET estado = $2`,
      [tel, JSON.stringify({ passo: 'pronto', conta: { titular: 'Rita Dona', negocioNome: nome } })]);
    casas.push(c);
    return { casa: c, pessoa: p };
  };
  const rita = await cria('Mercado Rita Doces', TELS[0]);
  const leitura = await cria('Mercado Somente Leitura', TELS[1], { teste: soma(-4) });

  const PORTA = 8197, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '',
      TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-mercado',
      ASAAS_TOKEN: falsa.chave, ASAAS_URL: falsa.base, ASAAS_AMBIENTE: 'sandbox', ASAAS_WEBHOOK_TOKEN: TOKEN_AVISO,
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
  const posta = (c, dados, ck = '') => fetch(BASE + c, { method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: ck }, body: new URLSearchParams(dados).toString() });
  const aviso = (corpo, token = TOKEN_AVISO) => fetch(`${BASE}/api/assinatura/aviso`, { method: 'POST', body: JSON.stringify(corpo),
    headers: { 'content-type': 'application/json', ...(token ? { 'asaas-access-token': token } : {}) } });
  const sessao = async (x) => {
    const s = (await abreSessao(x.casa, x.pessoa, 'teste')).sessao;
    return { ck: `sessao=${s}`, form: createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32) };
  };

  console.log('\nminha assinatura');
  const r1 = await sessao(rita);
  let r = await pega('/assinatura', r1.ck);
  let t = await r.text();
  confere('a página abre para o dono, com CSP e sem cache', r.status === 200 && /Minha assinatura/.test(t) && /default-src 'none'/.test(r.headers.get('content-security-policy') ?? '')
    && /no-store/.test(r.headers.get('cache-control')));
  confere('pede CPF/CNPJ (a empresa não tem) e mostra os 4 planos e os 2 ciclos', /CPF ou CNPJ de quem paga/.test(t) && (t.match(/name="plano" value=/g) ?? []).length === 4 && (t.match(/name="ciclo" value=/g) ?? []).length === 2);
  const cod = await codigoDaCasa(rita.casa);
  confere('indique e ganhe: código e link da empresa', t.includes(cod) && t.includes(`${BASE}/?ref=${cod}`));
  r = await pega('/assinatura?plano=pdv&ciclo=anual', r1.ck);
  t = await r.text();
  confere('?plano=pdv&ciclo=anual já vem marcado', /value="pdv" checked/.test(t) && /value="anual" checked/.test(t));
  r = await posta('/assinatura', { form: 'errado', plano: 'empresa', ciclo: 'mensal', documento: CPF }, r1.ck);
  confere('formulário sem o token certo: 403, nada no provedor', r.status === 403 && falsa.pedidos.length === 0);
  r = await posta('/assinatura', { form: r1.form, plano: 'empresa', ciclo: 'mensal', documento: '111.111.111-11' }, r1.ck);
  t = await r.text();
  confere('CPF inválido: a página volta com o erro e o plano escolhido', r.status === 200 && /inválido/.test(t) && /value="empresa" checked/.test(t));
  r = await posta('/assinatura', { form: r1.form, plano: 'empresa', ciclo: 'mensal', documento: '529.982.247-25' }, r1.ck);
  confere('contratou: volta para a página com o aviso', r.status === 303 && r.headers.get('location') === '/assinatura?feito=abrir#pagar');
  t = await (await pega('/assinatura?feito=abrir', r1.ck)).text();
  const sub = [...falsa.assinaturas.values()][0];
  const pay = falsa.abertasDe(sub.id)[0];
  confere('"Pagar agora" leva à fatura do provedor (link comum, nova aba)', t.includes(`href="${pay.invoiceUrl}"`) && /Pagar agora/.test(t) && /noopener/.test(t) && /Aguardando o primeiro pagamento/.test(t));
  confere('o CPF ficou salvo na empresa', (await consulta('SELECT cnpj FROM casa WHERE id = $1', [rita.casa])).rows[0].cnpj === CPF);

  console.log('\naviso do Asaas');
  falsa.paga(pay.id);
  const evento = { id: `evt_teste_mercado_${Date.now()}`, event: 'PAYMENT_RECEIVED', payment: { object: 'payment', id: pay.id } };
  confere('sem o token: 401', (await aviso(evento, null)).status === 401);
  confere('token errado: 401', (await aviso(evento, 'outro')).status === 401);
  confere('corpo que não é JSON: 400', (await fetch(`${BASE}/api/assinatura/aviso`, { method: 'POST', body: '{x', headers: { 'asaas-access-token': TOKEN_AVISO } })).status === 400);
  r = await aviso(evento);
  confere('token certo: 200 {received:true}', r.status === 200 && (await r.json()).received === true);
  const casaRita = (await consulta('SELECT plano, plano_ate::text FROM casa WHERE id = $1', [rita.casa])).rows[0];
  confere('o plano virou Empresa+ até daqui a um mês', casaRita.plano === 'empresa' && casaRita.plano_ate > soma(27));
  confere('aviso repetido: 200 e nada muda', (await aviso(evento)).status === 200 && (await consulta('SELECT count(*) FROM plano_historico WHERE casa_id = $1 AND origem = $2', [rita.casa, 'pagamento'])).rows[0].count === '1');
  t = await (await pega('/assinatura', r1.ck)).text();
  confere('a página mostra ativa, a próxima cobrança e o pagamento na lista', /selo bom">Ativa/.test(t) && /Próxima cobrança/.test(t) && /Paga em/.test(t) && !/CPF ou CNPJ de quem paga/.test(t));
  r = await posta('/assinatura/atualizar', { form: r1.form }, r1.ck);
  confere('"Atualizar" sem nada novo: volta dizendo que aguarda', r.status === 303 && /feito=aguardando/.test(r.headers.get('location')));

  console.log('\nsomente leitura assina');
  const l1 = await sessao(leitura);
  r = await posta('/vender', { form: l1.form }, l1.ck);
  confere('lançar está trancado (somente leitura)', r.status === 403);
  r = await posta('/assinatura', { form: l1.form, plano: 'essencial', ciclo: 'mensal', documento: '11222333000181' }, l1.ck);
  confere('mas assinar passa', r.status === 303 && /feito=abrir/.test(r.headers.get('location') ?? ''), r.status);
  t = await (await pega('/painel', l1.ck)).text();
  confere('o aviso de somente leitura leva à assinatura', /href="\/assinatura">escolha um plano/.test(t));

  console.log('\nprimeiros passos');
  t = await (await pega('/painel', r1.ck)).text();
  confere('conta nova: a lista aparece, com a venda como primeiro passo', /Primeiros passos · \d de \d/.test(t) && /(Registre sua|faça a) primeira venda/.test(t));
  const itemEmpresa = t.match(/<li class="(ok)?">(?:(?!<\/li>)[^])*?Complete os dados da empresa/)?.[1];
  confere('dados da empresa ainda não contam (só CPF, sem contato)', /Complete os dados da empresa/.test(t) && itemEmpresa === undefined);
  confere('o selo do plano leva o dono à assinatura', /class="plano[^"]*" href="\/assinatura"/.test(t));
  r = await posta('/painel/passos/ocultar', { form: 'errado' }, r1.ck);
  confere('fechar sem o token: 403', r.status === 403);
  r = await posta('/painel/passos/ocultar', { form: r1.form }, r1.ck);
  t = await (await pega('/painel', r1.ck)).text();
  confere('"Não mostrar mais": some do painel', r.status === 303 && !/Primeiros passos/.test(t));

  console.log('\nindicação pelo WhatsApp');
  let seq = 0;
  const meta = () => saida.filter((x) => x.startsWith('META>')).map((x) => JSON.parse(x.slice(5)));
  const zap = async (tel, texto) => {
    const n0 = meta().length;
    const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', metadata: { phone_number_id: 'numero-mercado', display_phone_number: '5534999990000' },
      contacts: [{ profile: { name: 'X' }, wa_id: tel }],
      messages: [{ from: tel, id: `wamid.merc.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: texto } }] } }] }] });
    await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: ev, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(ev).digest('hex')}` } });
    for (let i = 0; i < 80; i++) {
      if (meta().length > n0) return meta().slice(n0);
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return [];
  };
  const NOVO = TELS[2];
  await zap(NOVO, `Oi! Quero testar o Zappy Core. Indicação: ${cod}`);
  const est = (await consulta('SELECT estado FROM conversa WHERE telefone = $1', [NOVO])).rows[0]?.estado;
  confere('a primeira mensagem guarda o código na conversa', (typeof est === 'string' ? JSON.parse(est) : est)?.indicacao === cod);
  for (const m of ['aceito', 'Bruna', 'Salão da Bruna', 'presto serviços', 'sou mei', 'não']) {
    const casaNova = (await consulta('SELECT casa_id FROM pessoa WHERE telefone = $1', [NOVO])).rows[0];
    if (casaNova) break;
    await zap(NOVO, m);
  }
  const nova = (await consulta('SELECT c.id, c.indicada_por FROM casa c JOIN pessoa p ON p.casa_id = c.id WHERE p.telefone = $1', [NOVO])).rows[0];
  if (nova) casas.push(nova.id);
  confere('cadastro feito: a empresa nova fica ligada a quem indicou', nova?.indicada_por === rita.casa, JSON.stringify(nova));
  let resp = await zap(TELS[0], 'indicar');
  confere('"indicar" no WhatsApp: link e código', resp.some((m) => m.texto?.includes(`${BASE}/?ref=${cod}`) && m.texto.includes('1 empresa chegou')), JSON.stringify(resp));
  resp = await zap(TELS[0], 'planos');
  confere('"planos" do dono: a assinatura e o link que já entra logado', resp.some((m) => /Assinatura \*Empresa\+\* \(mensal\) ativa/.test(m.texto ?? '') && /\/entrar\?t=[^&]+&ir=%2Fassinatura/.test(m.texto ?? '')), JSON.stringify(resp));

  console.log('\ndepoimento no site');
  confere('depoimento sem consentimento é recusado', !!(await salvaDepoimento({ nome: 'Ana', texto: DEP, consentimento: '' })).erros?.consentimento);
  await salvaDepoimento({ nome: 'Ana Teste', empresa: 'Salão da Ana', cidade: 'Uberlândia/MG', texto: DEP, consentimento: 'WhatsApp 27/09/2026', publicado: '1', ordem: '-999' });
  t = await (await pega('/')).text();
  confere('publicado: aparece no site', t.includes(DEP) && /O que dizem os clientes/.test(t));
  await consulta('UPDATE depoimento SET publicado = false WHERE texto = $1', [DEP]);
  t = await (await pega('/')).text();
  confere('rascunho: não aparece', !t.includes(DEP));

  console.log('\nlembrete do fim do teste');
  const fim = await cria('Mercado Fim do Teste', TELS[3], { teste: soma(2) });
  await consulta('INSERT INTO uso (telefone, dia, mensagens) VALUES ($1, $2, 3) ON CONFLICT DO NOTHING', [TELS[3], hoje]);
  const mandados = [];
  const envia = { texto: async (para, corpo) => { mandados.push({ para, corpo }); return true; }, modelo: async (para, nome, p) => { mandados.push({ para, nome, p }); return true; } };
  const alvo = (await pendentes(hoje)).find((x) => x.casa_id === fim.casa);
  confere('quem termina em 2 dias entra na lista (e quem já assinou, não)', alvo?.tipo === 'teste_2_dias' && !(await pendentes(hoje)).some((x) => x.casa_id === rita.casa));
  // só a nossa: os outros pendentes do banco (clientes reais) não podem receber nada no teste
  const soNosso = { texto: (p, c) => (p === TELS[3] ? envia.texto(p, c) : Promise.resolve(false)), modelo: (p, n, x) => (p === TELS[3] ? envia.modelo(p, n, x) : Promise.resolve(false)) };
  confere('fora do horário comercial: não manda', (await mandaLembretes(hoje, soNosso, { hora: 22 })).fora === true && mandados.length === 0);
  await mandaLembretes(hoje, soNosso, { hora: 10 });
  confere('manda a mensagem livre (escreveu hoje: dentro da janela)', mandados.length === 1 && /termina em 2 dias/.test(mandados[0].corpo) && /planos/.test(mandados[0].corpo));
  await mandaLembretes(hoje, soNosso, { hora: 11 });
  confere('não manda duas vezes', mandados.length === 1);
  const outros = (await consulta('SELECT count(*) FROM lembrete_enviado WHERE casa_id <> ALL($1::uuid[])', [casas])).rows[0].count;
  confere('nenhum cliente real ficou marcado como lembrado pelo teste', outros === '0', outros);
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  if (filho) filho.kill();
  await consulta('DELETE FROM depoimento WHERE texto = $1', [DEP]).catch(() => {});
  for (const c of casas) {
    await consulta('DELETE FROM pagamento WHERE casa_id = $1', [c]).catch(() => {});
    await consulta('DELETE FROM casa WHERE id = $1', [c]).catch((e) => console.log('limpeza:', e.message));
  }
  await consulta('DELETE FROM conversa WHERE telefone = ANY($1)', [TELS]).catch(() => {});
  await consulta(`DELETE FROM evento_cobranca WHERE id LIKE 'evt_teste_%'`).catch(() => {});
  await falsa.fecha();
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
