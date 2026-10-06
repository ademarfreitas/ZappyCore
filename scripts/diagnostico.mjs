/**
 * Checa tudo que precisa estar de pé para uma mensagem ir e voltar.
 * Não altera nada, não imprime segredo.
 *
 * Rodar com: npm run diagnostico
 */
const URL_SERVICO = process.env.SERVICO_URL
  ?? 'https://financas-262049991504.southamerica-east1.run.app';
const G = process.env.GRAPH_VERSAO ?? 'v25.0';
const TOKEN = process.env.WHATSAPP_TOKEN;
const PHONE_ID = process.env.WHATSAPP_PHONE_NUMBER_ID;
const WABA = process.env.WHATSAPP_WABA_ID;

let problemas = 0;
const ok = (t, d = '') => console.log(`  ok    ${t}${d ? ' — ' + d : ''}`);
const erro = (t, d = '') => { problemas++; console.log(`  ERRO  ${t}${d ? ' — ' + d : ''}`); };
const aviso = (t, d = '') => console.log(`  !     ${t}${d ? ' — ' + d : ''}`);

async function graph(caminho) {
  const r = await fetch(`https://graph.facebook.com/${G}/${caminho}`, {
    headers: { authorization: `Bearer ${TOKEN}` },
  });
  const corpo = await r.json();
  if (!r.ok) throw new Error(corpo?.error?.message ?? `HTTP ${r.status}`);
  return corpo;
}

console.log('\nvariáveis');
for (const [nome, valor] of [
  ['WHATSAPP_TOKEN', TOKEN],
  ['WHATSAPP_PHONE_NUMBER_ID', PHONE_ID],
  ['WHATSAPP_WABA_ID', WABA],
  ['WHATSAPP_VERIFY_TOKEN', process.env.WHATSAPP_VERIFY_TOKEN],
  ['META_APP_SECRET', process.env.META_APP_SECRET],
  ['DATABASE_URL', process.env.DATABASE_URL],
]) {
  valor ? ok(nome) : erro(nome, 'vazio');
}

console.log('\ntoken da Meta');
try {
  const r = await fetch(
    `https://graph.facebook.com/${G}/debug_token?input_token=${TOKEN}&access_token=${TOKEN}`,
  );
  const corpo = await r.json();
  if (corpo.error) {
    erro('token inválido', corpo.error.message);
    if (corpo.error.code === 190) {
      console.log('        → é o token temporário de 24h. Gere o permanente:');
      console.log('          business.facebook.com → Usuários do sistema → Gerar novo token');
      console.log('          permissões: whatsapp_business_messaging + whatsapp_business_management');
      console.log('          expiração: nunca. Depois: npm run segredos && npm run publicar');
    }
  } else {
    const d = corpo.data;
    if (!d.is_valid) erro('token marcado como inválido');
    else if (d.expires_at === 0) ok('token permanente', 'não expira');
    else {
      const quando = new Date(d.expires_at * 1000);
      const horas = Math.round((quando - Date.now()) / 3.6e6);
      if (horas < 0) erro('token expirado', quando.toLocaleString('pt-BR'));
      else aviso('token TEMPORÁRIO', `expira em ${horas}h — troque pelo permanente`);
    }
  }
} catch (e) {
  erro('não consegui checar o token', e.message);
}

console.log('\nnúmero e assinatura');
try {
  const n = await graph(`${PHONE_ID}?fields=display_phone_number,verified_name`);
  ok('número de teste', `${n.display_phone_number} (${n.verified_name})`);
} catch (e) {
  erro('não li o número', e.message);
}
try {
  const s = await graph(`${WABA}/subscribed_apps`);
  const apps = (s.data ?? []).map((a) => a.whatsapp_business_api_data?.name).filter(Boolean);
  const proprios = apps.filter((a) => !a.includes('DevX'));
  if (proprios.length) ok('app assinado na WABA', proprios.join(', '));
  else erro('nenhum app seu assinado na WABA', 'as mensagens não chegam no webhook');
} catch (e) {
  erro('não li as assinaturas', e.message);
}

console.log('\nserviço publicado');
try {
  const r = await fetch(`${URL_SERVICO}/saude`);
  r.ok ? ok('respondendo', URL_SERVICO) : erro('/saude devolveu', String(r.status));
} catch (e) {
  erro('serviço fora do ar', e.message);
}
try {
  const vt = process.env.WHATSAPP_VERIFY_TOKEN ?? '';
  const r = await fetch(
    `${URL_SERVICO}/api/whatsapp?hub.mode=subscribe&hub.verify_token=${encodeURIComponent(vt)}&hub.challenge=PING`,
  );
  const corpo = await r.text();
  corpo === 'PING' ? ok('verificação do webhook') : erro('verificação falhou', `devolveu ${r.status}`);
} catch (e) {
  erro('não alcancei o webhook', e.message);
}

console.log('\nbanco');
if (!process.env.DATABASE_URL) erro('sem DATABASE_URL');
else {
  try {
    const { consulta, fecha } = await import('../src/banco.js');
    const r = await consulta(
      `SELECT count(*)::int n FROM information_schema.tables WHERE table_schema='public'`,
    );
    ok('conectado', `${r.rows[0].n} tabelas`);
    const c = await consulta('SELECT count(*)::int n FROM conversa');
    ok('conversas guardadas', String(c.rows[0].n));
    await fecha();
  } catch (e) {
    erro('banco inacessível', e.message);
  }
}

console.log(problemas ? `\n${problemas} problema(s).\n` : '\nTudo de pé.\n');
process.exitCode = problemas ? 1 : 0;
