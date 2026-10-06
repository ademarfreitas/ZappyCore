// Carregado com --import antes do servidor, nos testes que sobem o servidor
// de verdade: intercepta SÓ as chamadas à Meta. Nada sai para telefone real, e
// cada mensagem que o bot tentaria mandar vira uma linha "META>{json}".
const original = globalThis.fetch;
globalThis.fetch = async (url, opcoes = {}) => {
  const u = String(url);
  if (u.startsWith('https://graph.facebook.com/')) {
    let corpo = null;
    try { corpo = JSON.parse(opcoes.body ?? 'null'); } catch { corpo = opcoes.body ?? null; }
    let texto = null, botoes = null;
    if (corpo?.type === 'text') texto = corpo.text?.body;
    else if (corpo?.type === 'interactive') {
      texto = corpo.interactive?.body?.text;
      botoes = (corpo.interactive?.action?.buttons ?? []).map((b) => `${b.reply?.id}|${b.reply?.title}`);
      // lista: as linhas de todas as seções, no mesmo formato "id|título"
      for (const s of corpo.interactive?.action?.sections ?? []) for (const l of s.rows ?? []) botoes.push(`${l.id}|${l.title}`);
    } else if (corpo?.type === 'template') {
      texto = `[modelo ${corpo.template?.name}] ${JSON.stringify(corpo.template?.components ?? [])}`;
    }
    // de qual número saiu (/v25.0/<phone_number_id>/messages)
    const de = u.match(/graph\.facebook\.com\/[^/]+\/([^/]+)\/messages/)?.[1] ?? null;
    process.stdout.write(`META>${JSON.stringify({ para: corpo?.to, de, texto, botoes })}\n`);
    return new Response(JSON.stringify({ messages: [{ id: `wamid.falso.${Date.now()}` }] }), { status: 200, headers: { 'content-type': 'application/json' } });
  }
  return original(url, opcoes);
};
