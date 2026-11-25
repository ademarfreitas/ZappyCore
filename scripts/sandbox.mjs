/**
 * O AMBIENTE DE TESTE do Zappy Core: o sistema inteiro, no navegador, sem
 * ligar nada de verdade.
 *
 *   npm run sandbox            → http://127.0.0.1:8100/sandbox
 *   npm run sandbox -- --zerar → apaga o ambiente e recomeça das empresas de demonstração
 *   npm run sandbox -- --com-ia → foto e áudio usam o Claude e a Groq de verdade (custa centavos)
 *
 * O que é de mentira, e o que é de verdade:
 *   · banco: o MESMO Neon, esquema `sandbox` — nada toca o dado de produção;
 *   · WhatsApp: simulado na página /sandbox/zap (a Meta falsa pega cada resposta);
 *   · pagamento: Asaas falso, com página de pagar por Pix/cartão ou deixar vencer;
 *   · nota fiscal: Focus falsa (autoriza na hora, rejeita o que tiver "REJEITAR");
 *   · IA de foto/áudio: desligada (sem --com-ia);
 *   · o servidor é o src/servidor.js de verdade, sem nenhum "if sandbox" dentro
 *     dele — tudo o que é simulado mora aqui fora (scripts/ não vai para produção).
 *
 * Só escuta em 127.0.0.1.
 */
import http from 'node:http';
import { spawn } from 'node:child_process';
import { createHmac, randomBytes } from 'node:crypto';
import { urlDoSandbox, migraSandbox, ESQUEMA } from './ambiente-teste.mjs';
import { iniciaAsaasFalsa } from '../testes/asaas-falsa.mjs';
import { iniciaFocusFalsa } from '../testes/focus-falsa.mjs';
import { iniciaMercadoPagoFalso } from '../testes/mercadopago-falso.mjs';

const PORTA = 8100, INTERNA = 8101, BASE = `http://127.0.0.1:${PORTA}`, SERVIDOR = `http://127.0.0.1:${INTERNA}`;
const SEGREDO_META = 'sandbox-segredo-meta', TOKEN_AVISO = 'sandbox-aviso-asaas';
const ADMIN = 'admin@zappy.test';
const argumentos = new Set(process.argv.slice(2));

// ------------------------------------------------------------------ banco de teste
const url = urlDoSandbox();
process.env.DATABASE_URL = url;
if (argumentos.has('--zerar')) {
  const pg = (await import('pg')).default;
  const { conexao } = await import('../src/banco.js');
  const c = new pg.Client({ connectionString: conexao(url).url });
  await c.connect();
  if (ESQUEMA !== 'sandbox') throw new Error('só o esquema sandbox pode ser zerado');
  await c.query('DROP SCHEMA IF EXISTS sandbox CASCADE');
  await c.end();
  console.log('sandbox zerado');
}
migraSandbox(url);

// ------------------------------------------------------------------ provedores falsos
const asaas = await iniciaAsaasFalsa(8102, { aviso: `${SERVIDOR}/api/assinatura/aviso`, token: TOKEN_AVISO, voltar: `${BASE}/assinatura?feito=pago` });
const focus = await iniciaFocusFalsa(8103);
// a maquininha Point e o Pix do Mercado Pago: o cliente "passa o cartão" (ou paga o Pix) sozinho em 4 s;
// valor terminado em ,13 é recusado
const mercadoPago = await iniciaMercadoPagoFalso(8104, { automatico: 4000, modoPdv: true });
// sem chave de cifra no .env.local, o sandbox usa uma fixa (só do sandbox): o token da maquininha precisa ser cifrado
if (!Object.keys(process.env).some((k) => /^DESCRICAO_CHAVE_\d+$/.test(k) && process.env[k])) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 7).toString('base64');
Object.assign(process.env, {
  MERCADOPAGO_API: mercadoPago.url,
  ASAAS_TOKEN: asaas.chave, ASAAS_URL: asaas.base, ASAAS_AMBIENTE: 'sandbox', ASAAS_WEBHOOK_TOKEN: TOKEN_AVISO,
  FOCUS_TOKEN_PRINCIPAL: 'PRINCIPAL', FOCUS_URL_PRODUCAO: focus.url, FOCUS_URL_HOMOLOGACAO: focus.url, FOCUS_GATILHO_SEGREDO: 'sandbox-gatilho',
  APP_URL: BASE,
  // a demonstração aberta do site (src/demo.js): http://127.0.0.1:8100/demo
  DEMO_ABERTA: '1',
});

const { consulta } = await import('../src/banco.js');
const { criaLink } = await import('../src/acesso.js');
const { convida } = await import('../src/admin-acesso.js');
const { mandaLembretes } = await import('../src/lembretes.js');
const { hoje: hojeNoBrasil } = await import('../src/data.js');
const { semeia, PERSONAS } = await import('./sandbox-semente.mjs');
const hoje = () => hojeNoBrasil();

const semeado = (await consulta('SELECT count(*)::int n FROM pessoa WHERE telefone = ANY($1)', [PERSONAS.map((p) => p.tel)])).rows[0].n;
if (!semeado) {
  console.log('criando as empresas de demonstração…');
  await semeia({ hoje: hoje(), asaas });
}

// ------------------------------------------------------------------ o servidor de verdade
const env = { ...process.env };
for (const k of ['DATABASE_URL_SERVIDOR', 'DATABASE_URL_DIRETA', 'WHATSAPP_MODELO_CODIGO', 'WHATSAPP_MODELO_LEMBRETE', 'LEMBRETES', 'WHATSAPP_WABA_ID']) delete env[k];
if (!argumentos.has('--com-ia')) { delete env.ANTHROPIC_API_KEY; delete env.GROQ_API_KEY; }
Object.assign(env, {
  PORT: String(INTERNA), DATABASE_URL: url, APP_URL: BASE,
  WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'sandbox', META_APP_SECRET: SEGREDO_META, WHATSAPP_VERIFY_TOKEN: 'sandbox',
  WHATSAPP_NUMERO_PUBLICO: '5500000000000', FISCAL_DISPONIVEL: '1', ADMIN_EMAILS: ADMIN, CODIGO_NA_TELA: '1', TZ: 'America/Sao_Paulo',
});
const filho = spawn(process.execPath, ['--import', new URL('../testes/meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
  cwd: new URL('..', import.meta.url), env, stdio: ['ignore', 'pipe', 'inherit'],
});

// ------------------------------------------------------------------ o WhatsApp simulado
/** telefone → [{ de: 'eu'|'bot', texto, botoes, quando }] */
const conversas = new Map();
const guarda = (tel, m) => { if (!conversas.has(tel)) conversas.set(tel, []); conversas.get(tel).push({ ...m, quando: new Date() }); };
let saidas = 0;
let buf = '';
filho.stdout.on('data', (b) => {
  buf += String(b);
  const linhas = buf.split('\n');
  buf = linhas.pop();
  for (const l of linhas) {
    if (l.startsWith('META>')) {
      try { const m = JSON.parse(l.slice(5)); guarda(m.para, { de: 'bot', texto: m.texto, botoes: m.botoes }); saidas++; } catch { /* linha quebrada */ }
    } else if (l.trim()) console.log(`  servidor · ${l}`);
  }
});

let seq = 0;
async function mandaAoBot(tel, mensagem) {
  const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { phone_number_id: 'sandbox', display_phone_number: '5500000000000' },
    contacts: [{ profile: { name: 'Teste' }, wa_id: tel }],
    messages: [{ from: tel, id: `wamid.sandbox.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), ...mensagem }] } }] }] });
  const antes = saidas;
  await fetch(`${SERVIDOR}/api/whatsapp`, { method: 'POST', body: ev,
    headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', SEGREDO_META).update(ev).digest('hex')}` } });
  // espera a resposta chegar e parar de chegar (o bot pode mandar mais de uma)
  let ultima = Date.now();
  for (let i = 0; i < 120; i++) {
    await new Promise((ok) => setTimeout(ok, 100));
    if (saidas > antes && Date.now() - ultima > 900) break;
    if (saidas !== antes) ultima = Date.now();
  }
}

// ------------------------------------------------------------------ páginas do ambiente
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dataBR = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(2, 4)}` : '—');
const ESTILO = `*{box-sizing:border-box}body{margin:0;font:14.5px system-ui,-apple-system,Segoe UI,sans-serif;background:#EEF1F5;color:#15181D}
a{color:#1D4E89}.faixa{background:#FFF4D6;color:#6B4E00;padding:8px 16px;font-size:13px;text-align:center;border-bottom:1px solid #EBD9AE}
main{max-width:1100px;margin:0 auto;padding:22px 16px 48px}h1{font-size:24px;margin:6px 0 2px}h2{font-size:16px;margin:0 0 10px}
.sub{color:#5B6470;font-size:13.5px}.grade{display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:14px;margin-top:16px}
.cx{background:#fff;border:1px solid #DFE4EA;border-radius:12px;padding:16px}.cx p{margin:6px 0;font-size:13px;color:#3F454C;line-height:1.5}
.acoes{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.acoes form{margin:0}
.bt,button{display:inline-flex;align-items:center;font:inherit;font-size:13px;font-weight:600;padding:7px 11px;border-radius:8px;border:1px solid #CBD3DE;background:#fff;color:#15181D;cursor:pointer;text-decoration:none}
.bt.forte,button.forte{background:#16805C;border-color:#16805C;color:#fff}.selo{display:inline-block;font-size:11.5px;font-weight:600;border-radius:99px;padding:2px 9px;background:#EFF2F7;color:#1D4E89}
.selo.teste{background:#EAF5F0;color:#0B5C42}.selo.leitura{background:#FDF1EB;color:#A8380A}
.ok{background:#EAF5F0;border:1px solid #CFE6DC;color:#0B5C42;border-radius:9px;padding:10px 14px;margin-top:14px}
table{border-collapse:collapse;width:100%;font-size:13px}td{padding:6px 4px;border-bottom:1px solid #F0F1F3;vertical-align:top}`;

function moldura(titulo, corpo) {
  return `<!doctype html><html lang="pt-BR"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(titulo)} · Ambiente de teste</title><meta name="robots" content="noindex"><style>${ESTILO}</style>
<div class="faixa">🧪 <b>Ambiente de teste</b> — WhatsApp, pagamento e nota fiscal são simulados. Nada sai para ninguém; nenhum dinheiro de verdade.</div>${corpo}</html>`;
}
const responde = (res, corpo, status = 200) => res.writeHead(status, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }).end(corpo);
const vai = (res, para) => res.writeHead(303, { location: para, 'cache-control': 'no-store' }).end();

async function situacao() {
  return (await consulta(
    `SELECT c.id, c.negocio_nome, c.plano, c.plano_ate::text, c.plano_ciclo, c.teste_ate::text, p.telefone, p.nome AS titular,
            (SELECT status FROM assinatura a WHERE a.casa_id = c.id) AS assinatura,
            (SELECT count(*)::int FROM venda v WHERE v.casa_id = c.id) AS vendas
       FROM casa c JOIN pessoa p ON p.casa_id = c.id AND p.papel = 'titular'
      ORDER BY c.criada_em`)).rows;
}

function seloDo(c) {
  const h = hoje();
  const pago = c.plano !== 'nenhum' && (!c.plano_ate || c.plano_ate >= h);
  if (pago) return `<span class="selo">${esc(c.plano)} ${esc(c.plano_ciclo ?? '')} até ${dataBR(c.plano_ate)}</span>`;
  if (c.teste_ate && c.teste_ate >= h) return `<span class="selo teste">teste grátis até ${dataBR(c.teste_ate)}</span>`;
  return '<span class="selo leitura">somente leitura</span>';
}

async function paginaInicio(res, aviso = null) {
  const casas = await situacao();
  const papel = Object.fromEntries(PERSONAS.map((p) => [p.tel, p.papel]));
  const cartoes = casas.map((c) => `<div class="cx">
    <h2>${esc(c.negocio_nome)}</h2>${seloDo(c)}${c.assinatura ? ` <span class="selo">assinatura: ${esc(c.assinatura)}</span>` : ''}
    <p>${esc(papel[c.telefone] ?? 'Empresa criada por você no teste.')}</p>
    <p class="sub">${esc(c.titular)} · ${c.vendas} vendas · WhatsApp …${esc(String(c.telefone).slice(-4))}</p>
    <div class="acoes">
      <a class="bt forte" href="/sandbox/zap?tel=${esc(c.telefone)}">💬 WhatsApp</a>
      <a class="bt" href="/sandbox/entrar?tel=${esc(c.telefone)}">Painel</a>
      <a class="bt" href="/sandbox/entrar?tel=${esc(c.telefone)}&ir=/assinatura">Assinatura</a>
    </div>
    <div class="acoes">
      <form method="post" action="/sandbox/tempo"><input type="hidden" name="casa" value="${esc(c.id)}"><button name="acao" value="teste_2">Teste acaba em 2 dias</button></form>
      <form method="post" action="/sandbox/tempo"><input type="hidden" name="casa" value="${esc(c.id)}"><button name="acao" value="teste_hoje">Acaba hoje</button></form>
      <form method="post" action="/sandbox/tempo"><input type="hidden" name="casa" value="${esc(c.id)}"><button name="acao" value="expira">Vencer tudo</button></form>
    </div></div>`).join('');
  responde(res, moldura('Início', `<main>
    <h1>Zappy Core · ambiente de teste</h1>
    <div class="sub">O sistema de verdade, com o mundo de fora simulado. Roteiro do que testar: <b>TESTES-BETA.md</b>.</div>
    ${aviso ? `<div class="ok">${esc(aviso)}</div>` : ''}
    <div class="grade">
      <div class="cx"><h2>Começar do zero</h2><p>Como um cliente novo: o site, o botão "Testar grátis" e o cadastro pelo WhatsApp.</p>
        <div class="acoes"><a class="bt forte" href="/">Abrir o site</a><a class="bt" href="/sandbox/novo">Número novo no WhatsApp</a></div></div>
      <div class="cx"><h2>Rotinas automáticas</h2><p>O lembrete do fim do teste roda de hora em hora em produção. Aqui, na hora que você quiser.</p>
        <div class="acoes"><form method="post" action="/sandbox/lembretes"><button class="forte">Mandar os lembretes de hoje</button></form></div></div>
      <div class="cx"><h2>Console do dono</h2><p>Clientes, custos, crescimento e depoimentos. Na primeira vez, defina uma senha (vale só aqui).</p>
        <div class="acoes"><a class="bt forte" href="/sandbox/admin">Abrir o console</a></div></div>
    </div>
    <h2 style="margin-top:26px">Empresas de demonstração</h2>
    <div class="grade">${cartoes}</div>
    <p class="sub" style="margin-top:22px">Recomeçar do zero: pare e rode <code>npm run sandbox -- --zerar</code>.</p>
  </main>`));
}

/** Texto do WhatsApp → HTML: *negrito*, _itálico_ e links — a formatação nunca entra no link (token tem "_"). */
function linkavel(texto) {
  const formata = (t) => esc(t).replace(/\*([^*\n]+)\*/g, '<b>$1</b>').replace(/(^|[\s(])_([^_\n]+)_(?=[\s.,!?)]|$)/g, '$1<i>$2</i>').replace(/\n/g, '<br>');
  return String(texto ?? '').split(/(https?:\/\/[^\s]+)/g).map((parte, i) => (i % 2
    ? `<a href="${esc(parte)}">${esc(parte.length > 60 ? `${parte.slice(0, 57)}…` : parte)}</a>`
    : formata(parte))).join('');
}

function paginaZap(res, tel, sugestao = '') {
  const msgs = conversas.get(tel) ?? [];
  const bolhas = msgs.map((m) => `<div class="b ${m.de}">${linkavel(m.texto ?? '')}
    ${m.botoes?.length ? `<div class="bts">${m.botoes.map((b) => { const [id, ...t] = b.split('|'); return `<form method="post" action="/sandbox/zap"><input type="hidden" name="tel" value="${esc(tel)}"><input type="hidden" name="id" value="${esc(id)}"><input type="hidden" name="titulo" value="${esc(t.join('|'))}"><button>${esc(t.join('|'))}</button></form>`; }).join('')}</div>` : ''}
    <span class="h">${m.quando.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' })}</span></div>`).join('');
  const atalhos = ['vendi 2 bolos pra Ana, 60 reais no pix', 'paguei 150 de luz', 'quem me deve?', 'painel', 'planos', 'indicar', 'quanto vendi hoje?', 'desfazer'];
  responde(res, moldura('WhatsApp', `<style>
    .tela{max-width:520px;margin:18px auto;background:#ECE5DD;border-radius:16px;overflow:hidden;border:1px solid #D5CFC7}
    .cab{background:#075E54;color:#fff;padding:12px 16px;display:flex;justify-content:space-between;align-items:center}
    .cab a{color:#fff;font-size:13px}.msgs{padding:14px;display:flex;flex-direction:column;gap:8px;min-height:340px;max-height:62vh;overflow-y:auto}
    .b{max-width:85%;padding:8px 10px 18px;border-radius:9px;position:relative;font-size:14px;line-height:1.45;word-wrap:break-word;box-shadow:0 1px 1px rgba(0,0,0,.08)}
    .b.eu{align-self:flex-end;background:#DCF8C6}.b.bot{align-self:flex-start;background:#fff}.b .h{position:absolute;right:8px;bottom:3px;font-size:10.5px;color:#8A9199}
    .bts{display:flex;flex-direction:column;gap:4px;margin-top:8px}.bts button{width:100%;justify-content:center;color:#075E54;border-color:#D5E4DF}
    .envia{display:flex;gap:8px;padding:10px;background:#F0F0F0}.envia input{flex:1;font:inherit;font-size:15px;padding:10px 12px;border-radius:20px;border:1px solid #D0D5DD}
    .envia button{border-radius:20px;background:#075E54;color:#fff;border:0}.atalhos{max-width:520px;margin:0 auto;display:flex;flex-wrap:wrap;gap:6px}
    .atalhos button{font-weight:500;font-size:12.5px}</style>
    <main style="padding-top:0"><div class="tela"><div class="cab"><b>Zappy Core</b><span><a href="/sandbox/zap?tel=${esc(tel)}">atualizar</a> · <a href="/sandbox">voltar</a></span></div>
    <div class="msgs">${bolhas || '<div class="sub" style="text-align:center;margin-top:120px">Nenhuma mensagem ainda. Diga "oi".</div>'}<span id="fim"></span></div>
    <form class="envia" method="post" action="/sandbox/zap"><input type="hidden" name="tel" value="${esc(tel)}">
      <input name="texto" value="${esc(sugestao)}" placeholder="Mensagem" autocomplete="off" autofocus><button>Enviar</button></form></div>
    <div class="atalhos">${atalhos.map((a) => `<form method="post" action="/sandbox/zap"><input type="hidden" name="tel" value="${esc(tel)}"><input type="hidden" name="texto" value="${esc(a)}"><button>${esc(a)}</button></form>`).join('')}</div>
    <p class="sub" style="text-align:center">Número simulado …${esc(tel.slice(-4))}. Os links que o bot manda abrem aqui mesmo, já logado. Foto e áudio: só com <code>--com-ia</code>.</p></main>`));
}

async function campos(req) {
  const p = [];
  for await (const x of req) p.push(x);
  return new URLSearchParams(Buffer.concat(p).toString('utf8'));
}
const telValido = (t) => /^55\d{10,11}$/.test(String(t ?? ''));

async function trataSandbox(req, res, u) {
  const c = u.pathname;
  if (c === '/sandbox' || c === '/sandbox/') return paginaInicio(res, u.searchParams.get('feito'));
  if (c === '/sandbox/zap' && req.method === 'GET') {
    const tel = u.searchParams.get('tel');
    if (!telValido(tel)) return vai(res, '/sandbox');
    return paginaZap(res, tel, u.searchParams.get('texto') ?? '');
  }
  if (c === '/sandbox/zap' && req.method === 'POST') {
    const f = await campos(req);
    const tel = f.get('tel');
    if (!telValido(tel)) return vai(res, '/sandbox');
    if (f.get('id')) {
      guarda(tel, { de: 'eu', texto: `▸ ${f.get('titulo') ?? f.get('id')}` });
      await mandaAoBot(tel, { type: 'interactive', interactive: { type: 'button_reply', button_reply: { id: f.get('id'), title: f.get('titulo') ?? '' } } });
    } else if ((f.get('texto') ?? '').trim()) {
      guarda(tel, { de: 'eu', texto: f.get('texto').trim().slice(0, 1000) });
      await mandaAoBot(tel, { type: 'text', text: { body: f.get('texto').trim().slice(0, 1000) } });
    }
    return vai(res, `/sandbox/zap?tel=${tel}#fim`);
  }
  if (c === '/sandbox/novo') {
    const tel = `55349${String(Date.now()).slice(-8)}`;
    return vai(res, `/sandbox/zap?tel=${tel}&texto=${encodeURIComponent(u.searchParams.get('texto') ?? 'Oi! Quero testar o Zappy Core.')}`);
  }
  if (c === '/sandbox/entrar') {
    const tel = u.searchParams.get('tel');
    const quem = (await consulta('SELECT casa_id, id FROM pessoa WHERE telefone = $1', [tel])).rows[0];
    if (!quem) return vai(res, '/sandbox');
    const { token } = await criaLink({ casaId: quem.casa_id, pessoaId: quem.id, telefone: tel });
    const ir = /^\/[a-z/]*$/.test(u.searchParams.get('ir') ?? '') ? u.searchParams.get('ir') : '/painel';
    return vai(res, `/entrar?t=${token}&ir=${encodeURIComponent(ir)}`);
  }
  if (c === '/sandbox/admin') return vai(res, `/admin/senha?t=${await convida(ADMIN)}`);
  if (c === '/sandbox/tempo' && req.method === 'POST') {
    const f = await campos(req);
    const casa = f.get('casa'), acao = f.get('acao');
    const h = hoje();
    const soma = (n) => new Date(Date.parse(`${h}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
    if (acao === 'teste_2') await consulta("UPDATE casa SET teste_ate = $2, plano = 'nenhum', plano_ate = NULL WHERE id = $1", [casa, soma(2)]);
    if (acao === 'teste_hoje') await consulta("UPDATE casa SET teste_ate = $2, plano = 'nenhum', plano_ate = NULL WHERE id = $1", [casa, h]);
    if (acao === 'expira') await consulta('UPDATE casa SET teste_ate = LEAST(teste_ate, $2), plano_ate = LEAST(COALESCE(plano_ate, $2), $2) WHERE id = $1', [casa, soma(-1)]);
    // cenário novo: os lembretes podem sair de novo (em produção, cada um sai uma vez só)
    await consulta('DELETE FROM lembrete_enviado WHERE casa_id = $1', [casa]);
    // quem "mexeu no tempo" também escreveu hoje: o lembrete pode sair sem modelo aprovado
    await consulta(`INSERT INTO uso (telefone, dia, mensagens) SELECT telefone, $2, 1 FROM pessoa WHERE casa_id = $1 AND papel = 'titular'
                     ON CONFLICT DO NOTHING`, [casa, h]);
    return vai(res, '/sandbox?feito=Data+ajustada.');
  }
  if (c === '/sandbox/lembretes' && req.method === 'POST') {
    const envia = {
      texto: async (para, corpo) => { guarda(para, { de: 'bot', texto: corpo }); return true; },
      modelo: async (para, nome, p) => { guarda(para, { de: 'bot', texto: `[modelo ${nome}] ${p.join(' · ')}` }); return true; },
    };
    const r = await mandaLembretes(hoje(), envia, { hora: 10 });
    return vai(res, `/sandbox?feito=${encodeURIComponent(`Lembretes: ${r.saiu} enviado(s), ${r.adiado} adiado(s). Veja no WhatsApp de cada empresa.`)}`);
  }
  return false;
}

// ------------------------------------------------------------------ a porta da frente
http.createServer(async (req, res) => {
  try {
    const u = new URL(req.url, BASE);
    if (u.pathname.startsWith('/sandbox')) { if ((await trataSandbox(req, res, u)) !== false) return; }
    // "Testar grátis" do site: em vez do wa.me, o WhatsApp simulado (com a indicação, se houver)
    if (u.pathname === '/comecar') {
      const ref = u.searchParams.get('ref');
      return vai(res, `/sandbox/novo?texto=${encodeURIComponent(`Oi! Quero testar o Zappy Core.${ref ? ` Indicação: ${ref.toUpperCase()}` : ''}`)}`);
    }
    // http.request (e não fetch): o fetch troca o Host pelo do destino, e a trava
    // de "mesma origem" do servidor recusaria todo POST vindo do navegador
    await new Promise((ok, falha) => {
      const ida = http.request({ host: '127.0.0.1', port: INTERNA, method: req.method, path: req.url, headers: { ...req.headers, host: `127.0.0.1:${PORTA}` } }, (volta) => {
        res.writeHead(volta.statusCode, volta.headers);
        volta.pipe(res);
        volta.on('end', ok);
      });
      ida.on('error', falha);
      req.pipe(ida);
    });
  } catch (e) {
    console.error('sandbox:', e.message);
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' }).end('o servidor ainda está subindo — recarregue em instantes');
  }
}).listen(PORTA, '127.0.0.1', () => {
  console.log(`\n🧪 ambiente de teste: ${BASE}/sandbox\n   (banco: esquema ${ESQUEMA} · WhatsApp, Asaas e Focus simulados${argumentos.has('--com-ia') ? ' · IA de verdade' : ' · IA desligada'})\n`);
});

const sai = async () => { filho.kill(); await asaas.fecha().catch(() => {}); process.exit(0); };
process.on('SIGINT', sai); process.on('SIGTERM', sai);
