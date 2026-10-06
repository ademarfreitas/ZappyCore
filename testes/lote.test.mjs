/**
 * O lote do WhatsApp, sem rede: tudo o que o bot fala ao responder UMA
 * mensagem sai numa mensagem só (a Meta cobra cada uma), na ordem, e a
 * conversa guiada continua sabendo se a pergunta chegou.
 */
process.env.WHATSAPP_TOKEN = 'falso';
process.env.WHATSAPP_PHONE_NUMBER_ID = 'numero-teste';
process.env.DATABASE_URL = '';
const saiu = [];
globalThis.fetch = async (url, opcoes = {}) => {
  const c = JSON.parse(opcoes.body);
  saiu.push({ para: c.to, tipo: c.type, texto: c.type === 'text' ? c.text.body : c.interactive?.body?.text ?? c.template?.name });
  return new Response(JSON.stringify({ messages: [{ id: 'x' }] }), { status: 200 });
};
const { enviaTexto, enviaBotoes, enviaSaidas, comLote, comPrefixo, enviaModelo } = await import('../src/whatsapp.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 300)}`); }
};
const P = '5534999990000';

console.log('\nsem lote: como antes');
saiu.length = 0;
await enviaTexto(P, 'a'); await enviaTexto(P, 'b');
confere('cada texto sai na hora', saiu.length === 2);

console.log('\ncom lote: uma mensagem só');
saiu.length = 0;
await comLote(async () => {
  await enviaTexto(P, '✅ Venda de R$ 100,00');
  await enviaTexto(P, '⚠️ Camiseta ficou com 2 no estoque');
  await enviaTexto(P, 'Dica: mande _relatório_');
  confere('nada sai antes do fim', saiu.length === 0);
});
confere('três textos viram uma mensagem, na ordem', saiu.length === 1 && saiu[0].texto === '✅ Venda de R$ 100,00\n\n⚠️ Camiseta ficou com 2 no estoque\n\nDica: mande _relatório_', JSON.stringify(saiu));

console.log('\ntexto + botões');
saiu.length = 0;
await comLote(async () => {
  await enviaTexto(P, 'Entendi: venda de R$ 50');
  await enviaBotoes(P, 'Confirma?', [{ id: 's', titulo: 'Sim' }, { id: 'n', titulo: 'Não' }]);
});
confere('o texto vai no corpo dos botões (uma mensagem)', saiu.length === 1 && saiu[0].tipo === 'interactive' && saiu[0].texto === 'Entendi: venda de R$ 50\n\nConfirma?');
saiu.length = 0;
await comLote(async () => {
  await enviaTexto(P, 'x'.repeat(1100));
  await enviaBotoes(P, 'Confirma?', [{ id: 's', titulo: 'Sim' }]);
});
confere('texto que não cabe no corpo (1.024): sai antes, na ordem', saiu.length === 2 && saiu[0].tipo === 'text' && saiu[1].tipo === 'interactive');

console.log('\nconversa guiada (enviaSaidas)');
saiu.length = 0;
let ok = null;
await comLote(async () => {
  await enviaTexto(P, 'Oi!');
  ok = await enviaSaidas(P, [{ tipo: 'texto', corpo: 'Qual o nome do seu negócio?' }, { tipo: 'texto', corpo: 'Ex.: Doces da Ana' }]);
  confere('sai na hora (a conversa precisa saber se chegou) e devolve true', saiu.length === 1 && ok === true);
});
confere('o que estava juntado + os dois textos = uma mensagem', saiu.length === 1 && saiu[0].texto === 'Oi!\n\nQual o nome do seu negócio?\n\nEx.: Doces da Ana', JSON.stringify(saiu));
saiu.length = 0;
await enviaSaidas(P, [{ tipo: 'texto', corpo: 'Termos:' }, { tipo: 'botoes', corpo: 'Aceita?', botoes: [{ id: 'a', titulo: 'Aceito' }] }]);
confere('texto seguido de botões: uma mensagem com botões', saiu.length === 1 && saiu[0].tipo === 'interactive' && saiu[0].texto === 'Termos:\n\nAceita?');

console.log('\noutras pessoas, modelo e áudio');
saiu.length = 0;
await comLote(async () => {
  await enviaTexto(P, 'para o dono');
  await enviaTexto('5534888880000', 'para o vendedor');
});
confere('cada pessoa recebe a sua', saiu.length === 2 && saiu.some((s) => s.para === '5534888880000' && s.texto === 'para o vendedor'));
saiu.length = 0;
await comLote(async () => {
  await enviaTexto(P, 'antes');
  await enviaModelo(P, 'lembrete');
});
confere('mensagem-modelo: o texto juntado sai antes (ordem)', saiu.length === 2 && saiu[0].texto === 'antes' && saiu[1].tipo === 'template');
saiu.length = 0;
await comLote(() => comPrefixo('🎤 _vendi 500_\n\n', async () => { await enviaTexto(P, '✅ Anotei'); await enviaTexto(P, 'Dica'); }));
confere('áudio: o "🎤 entendi" vai no começo da mensagem única', saiu.length === 1 && saiu[0].texto === '🎤 _vendi 500_\n\n✅ Anotei\n\nDica');
saiu.length = 0;
await comLote(async () => { await enviaTexto(P, 'a'.repeat(3000)); await enviaTexto(P, 'b'.repeat(3000)); });
confere('passou de 4.000 letras: parte nos parágrafos, sem cortar', saiu.length === 2 && saiu[0].texto.length === 3000 && saiu[1].texto.length === 3000);

console.log('\navisos: o que vai ao WhatsApp');
const { vaiProWhatsapp, PREFERENCIAS } = await import('../src/avisos.js');
confere('importantes (padrão): só o que pede ação', vaiProWhatsapp('importantes', true) && !vaiProWhatsapp('importantes', false));
confere('todos: tudo; nenhum: nada', vaiProWhatsapp('todos', false) && !vaiProWhatsapp('nenhum', true));
confere('as três opções, a recomendada primeiro', Object.keys(PREFERENCIAS).join() === 'importantes,todos,nenhum');
const { blocoAvisos } = await import('../src/html.js');
const painelHtml = blocoAvisos({ naoLidos: 2, lista: [{ texto: '⚠️ A nota da venda #12 *não foi autorizada*.\nmotivo', link: '/fiscal/notas/x', importante: true, criado_em: new Date().toISOString(), lido_em: null }] }, 'f');
confere('painel: card de avisos com o novo, o link e "marcar como lidos" (sem os * do WhatsApp)', /Avisos · 2 novos/.test(painelHtml) && /nota da venda #12/.test(painelHtml)
  && /action="\/avisos\/lidos"/.test(painelHtml) && !/\*/.test(painelHtml.replace(/<[^>]+>/g, '')), painelHtml.slice(0, 300));
confere('sem aviso, sem card', blocoAvisos({ naoLidos: 0, lista: [] }, 'f') === '');

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
