/**
 * Fumaça do ambiente de teste: com `npm run sandbox` no ar, percorre a jornada
 * que mais importa para o negócio — o teste acaba, o lembrete chega, a dona
 * pede "planos", assina, paga no Asaas simulado e volta a lançar.
 *
 *   node testes/sandbox-jornada.mjs      (sem banco: fala só com o sandbox, porta 8100)
 */
const BASE = 'http://127.0.0.1:8100';
const TEL = '5534900000104'; // Doceria da Bia
let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
let cookie = '';
const pega = async (url, opcoes = {}) => {
  const r = await fetch(url.startsWith('http') ? url : BASE + url, { redirect: 'manual', ...opcoes, headers: { cookie, origin: BASE, ...(opcoes.headers ?? {}) } });
  const sc = r.headers.getSetCookie?.() ?? [];
  for (const c of sc) if (c.startsWith('sessao=')) cookie = c.split(';')[0];
  return r;
};
const posta = (url, dados) => pega(url, { method: 'POST', body: new URLSearchParams(dados).toString(), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
const segue = async (url) => { let r = await pega(url); for (let i = 0; i < 5 && [301, 302, 303].includes(r.status); i++) r = await pega(r.headers.get('location')); return r; };
const conversa = async () => (await (await pega(`/sandbox/zap?tel=${TEL}`)).text());
const zap = (texto) => posta('/sandbox/zap', { tel: TEL, texto });

try {
  const inicio = await pega('/sandbox');
  const casa = (await inicio.text()).match(/Doceria da Bia<\/h2>[^]*?name="casa" value="([0-9a-f-]{36})"/)?.[1];
  confere('o sandbox está no ar, com a Doceria da Bia', inicio.status === 200 && !!casa);
  await posta('/sandbox/tempo', { casa, acao: 'teste_hoje' });
  await posta('/sandbox/lembretes', {});
  let t = await conversa();
  confere('o lembrete do último dia chegou no WhatsApp da Bia', /termina hoje/.test(t), t.slice(-800));

  await posta('/sandbox/tempo', { casa, acao: 'expira' });
  await zap('vendi 30 pra Luciana no pix');
  t = await conversa();
  confere('teste acabou: lançar responde "somente leitura", sem perder nada', /somente leitura/.test(t) && /nada foi apagado/i.test(t), t.slice(-600));

  await zap('planos');
  t = await conversa();
  // o link mais novo (cada link entra uma vez só)
  const link = [...t.matchAll(/href="(http:\/\/127\.0\.0\.1:8100\/entrar\?t=[^"]+ir=%2Fassinatura)"/g)].at(-1)?.[1]?.replaceAll('&amp;', '&');
  confere('"planos" devolve o link que já entra logado', !!link, t.slice(-600));

  let r = await segue(link);
  let pagina = await r.text();
  confere('o link abre Minha assinatura da Doceria', /Minha assinatura/.test(pagina) && /Doceria da Bia/.test(pagina));
  const form = pagina.match(/name="form" value="([0-9a-f]{32})"/)?.[1];
  r = await posta('/assinatura', { form, plano: 'essencial', ciclo: 'mensal', documento: '529.982.247-25' });
  confere('assinar o Essencial: volta com "Pagar agora"', r.status === 303);
  pagina = await (await pega('/assinatura?feito=abrir')).text();
  const fatura = pagina.match(/id="pagar" href="([^"]+)"/)?.[1];
  confere('"Pagar agora" leva ao Asaas simulado', /^http:\/\/127\.0\.0\.1:8102\/i\/pay_/.test(fatura ?? ''), fatura);
  const checkout = await (await fetch(fatura)).text();
  confere('a página de pagamento diz que é simulada e mostra R$ 29,90', /SIMULADO/.test(checkout) && /29,90/.test(checkout));
  r = await fetch(`${fatura}/pix`, { method: 'POST', redirect: 'manual' });
  confere('pagou com Pix: volta para o Zappy', r.status === 303 && /\/assinatura\?feito=pago/.test(r.headers.get('location')));
  pagina = await (await pega('/assinatura?feito=pago')).text();
  confere('assinatura ativa, pagamento Pix na lista', /selo bom">Ativa/.test(pagina) && /Pix/.test(pagina) && /Paga em/.test(pagina));

  await zap('vendi 30 pra Luciana no pix');
  t = await conversa();
  confere('e a Bia volta a lançar pelo WhatsApp', /R\$ 30,00/.test(t.split('vendi 30 pra Luciana no pix').pop()), t.slice(-500));
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
