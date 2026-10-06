/**
 * Áudio e foto, sem rede e sem banco: a transcrição, o número falado, o que
 * cada tipo de documento vira no livro e o formato do pedido ao modelo.
 */
import { limpaTranscricao, numerosFalados, valorFalado, transcreve } from '../src/voz.js';
import { planoDoRegistro, dataValida, valorValido, nomeDaParte, textoDaLeitura, textoRepetido } from '../src/registro-leitura.js';
import { leDocumento, blocoDoArquivo, Leitura, LeituraRecusada, MODELO, MODELO_RAPIDO, precisaDoPrincipal, usoEquivalente } from '../src/leitura.js';
import { interpreta } from '../src/parser.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = '2026-09-21';

console.log('\nnúmero falado');
confere('quinhentos', valorFalado(['quinhentos']) === 500);
confere('dois mil e quinhentos', valorFalado('dois mil e quinhentos'.split(' ')) === 2500);
confere('mil e duzentos e cinquenta', valorFalado('mil duzentos e cinquenta'.split(' ')) === 1250);
confere('um milhão', valorFalado(['um', 'milhão']) === 1e6);
confere('três (com acento)', valorFalado(['três']) === 3);
confere('palavra comum não é número', valorFalado(['bolo']) === null);
confere('"reais e vinte centavos"', numerosFalados('recebi trezentos reais e vinte centavos') === 'recebi 300,20');
confere('"e cinco centavos" vira ,05', numerosFalados('paguei dez e cinco centavos') === 'paguei 10,05');
confere('"vinte e cinco centavos" é 0,25', numerosFalados('paguei vinte e cinco centavos') === 'paguei 0,25');
confere('"cem e cinquenta centavos" é 100,50', numerosFalados('cem e cinquenta centavos') === '100,50');
confere('"vinte e cinco reais" continua 25', numerosFalados('vinte e cinco reais') === '25 reais');
confere('texto sem número fica igual', numerosFalados('paguei o aluguel') === 'paguei o aluguel');
confere('"e" entre palavras não some', numerosFalados('arroz e feijão') === 'arroz e feijão');
confere('algarismo continua algarismo', numerosFalados('vendi 1.200 pra Maria') === 'vendi 1.200 pra Maria');

console.log('\ntranscrição → parser');
const casos = [
  ['Vendi quinhentos reais pro João.', 'venda', 500],
  ['Paguei dois mil e quinhentos de aluguel.', 'gasto', 2500],
  ['O João me pagou trezentos.', 'recebimento', 300],
  ['Vendi três camisetas a cinquenta reais cada pro Zé!', 'venda', 150],
  ['  vendi   200   pra Ana  ', 'venda', 200],
  // pontuação que o Whisper põe nas pausas (visto numa transcrição real)
  ['Vendi, quinhentos, reis, pro João.', 'venda', 500],
  ['Paguei 1.200,50 de aluguel.', 'gasto', 1200.5],
];
for (const [falado, intencao, valor] of casos) {
  const r = interpreta(limpaTranscricao(falado));
  confere(`"${falado.trim()}" → ${intencao} ${valor}`, r.intencao === intencao && r.valor === valor, JSON.stringify(r));
}
confere('transcrição vazia fica vazia', limpaTranscricao('') === '' && limpaTranscricao(null) === '');

console.log('\ntranscrição: o pedido à Groq');
{
  const original = globalThis.fetch;
  let pedido;
  globalThis.fetch = async (url, init) => { pedido = { url, init }; return new Response(JSON.stringify({ text: 'Vendi cem pro Zé.', duration: 3.4 }), { status: 200 }); };
  const { texto: t, segundos } = await transcreve({ dados: Buffer.from('ogg'), mime: 'audio/ogg' }, 'chave-teste');
  confere('volta o texto limpo e com algarismo', t === 'Vendi 100 pro Zé', t);
  confere('volta a duração (para medir o custo)', segundos === 3.4);
  confere('manda em português, temperatura 0', pedido.init.body.get('language') === 'pt' && pedido.init.body.get('temperature') === '0');
  confere('manda o vocabulário do produto', /Pix/.test(pedido.init.body.get('prompt')));
  confere('arquivo com extensão certa', pedido.init.body.get('file').name === 'audio.ogg');
  confere('chave no cabeçalho, não na URL', pedido.init.headers.authorization === 'Bearer chave-teste' && !/chave-teste/.test(pedido.url));
  globalThis.fetch = async () => new Response('{}', { status: 429 });
  let erro = null;
  try { await transcreve({ dados: Buffer.from('x'), mime: 'audio/ogg' }, 'k'); } catch (e) { erro = e; }
  confere('recusa da Groq vira erro (não texto vazio)', erro && /429/.test(erro.message));
  let semChave = null;
  try { await transcreve({ dados: Buffer.from('x'), mime: 'audio/ogg' }, ''); } catch (e) { semChave = e; }
  confere('sem chave não chama nada', !!semChave);
  globalThis.fetch = original;
}

console.log('\nvalidação do que o modelo devolve');
confere('data válida', dataValida('2026-09-10') === '2026-09-10');
confere('31 de fevereiro não existe', dataValida('2026-02-31') === null);
confere('formato brasileiro recusado', dataValida('10/09/2026') === null);
confere('valor com centavos arredonda', valorValido(12.345) === 12.35);
confere('valor zero, negativo ou texto recusado', [0, -5, 'abc', NaN, null].every((v) => valorValido(v) === null));
confere('valor absurdo recusado', valorValido(50_000_000) === null);
confere('nome de empresa limpo', nomeDaParte('SUPERMERCADO BOM PRECO LTDA') === 'Supermercado Bom Preco', nomeDaParte('SUPERMERCADO BOM PRECO LTDA'));
confere('"de/da" minúsculo', nomeDaParte('POSTO DA ESQUINA ME') === 'Posto da Esquina', nomeDaParte('POSTO DA ESQUINA ME'));
confere('nome misto fica como veio', nomeDaParte('Padaria do Zé') === 'Padaria do Zé');
confere('só número não é nome', nomeDaParte('12345678000199') === null);
confere('vazio é null', nomeDaParte(null) === null && nomeDaParte('  ') === null);

console.log('\no que cada documento vira');
const base = { outraParte: null, valorTotal: null, data: null, vencimento: null, descricao: null, categoria: null, itens: [] };
{
  const p = planoDoRegistro({ ...base, natureza: 'compra', outraParte: 'POSTO SHELL LTDA', valorTotal: 187.4, data: '2026-09-20', descricao: 'gasolina', categoria: 'transporte_neg' }, HOJE);
  const g = p.lancamentos?.[0];
  confere('cupom → 1 gasto pago na data do cupom', p.tipo === 'gastos' && p.lancamentos.length === 1 && g.pago && g.dataFato === '2026-09-20' && g.dataCaixa === '2026-09-20');
  confere('cupom: fornecedor e categoria', g.fornecedor === 'Posto Shell' && g.categoria === 'transporte_neg' && g.valor === 187.4);
}
{
  const p = planoDoRegistro({ ...base, natureza: 'compra', valorTotal: 50, data: '2027-01-01' }, HOJE);
  confere('data no futuro vira hoje', p.lancamentos[0].dataFato === HOJE);
  const q = planoDoRegistro({ ...base, natureza: 'compra', valorTotal: 50 }, HOJE);
  confere('sem categoria → outros', q.lancamentos[0].categoria === 'outros_neg');
}
{
  const p = planoDoRegistro({ ...base, natureza: 'boleto', outraParte: 'ENEL', valorTotal: 312.9, vencimento: '2026-10-05', descricao: 'conta de luz', categoria: 'estrutura' }, HOJE);
  const g = p.lancamentos[0];
  confere('boleto → conta a pagar no vencimento, em aberto', !g.pago && g.dataCaixa === '2026-10-05' && g.valor === 312.9);
}
{
  const p = planoDoRegistro({ ...base, natureza: 'pix_enviado', outraParte: 'Maria Silva', valorTotal: 80, data: '2026-09-21' }, HOJE);
  confere('Pix enviado → gasto pago', p.tipo === 'gastos' && p.lancamentos[0].pago && p.lancamentos[0].fornecedor === 'Maria Silva');
}
{
  const p = planoDoRegistro({ ...base, natureza: 'pix_recebido', outraParte: 'João', valorTotal: 300, data: '2026-09-21' }, HOJE);
  confere('Pix recebido → recebimento do João', p.tipo === 'recebimento' && p.cliente === 'João' && p.valor === 300);
}
{
  const p = planoDoRegistro({ ...base, natureza: 'venda', outraParte: 'Loja X', valorTotal: 1200, data: '2026-09-15', vencimento: '2026-10-15' }, HOJE);
  confere('nota de venda com vencimento → a receber', p.tipo === 'venda' && p.vencimento === '2026-10-15');
  const q = planoDoRegistro({ ...base, natureza: 'venda', valorTotal: 90, data: '2026-09-15', vencimento: '2026-09-01' }, HOJE);
  confere('vencimento antes da emissão é ignorado', q.vencimento === null);
}
confere('não financeiro → nada', planoDoRegistro({ ...base, natureza: 'nao_financeiro' }, HOJE).motivo === 'nao_financeiro');
confere('ilegível → nada', planoDoRegistro({ ...base, natureza: 'ilegivel' }, HOJE).motivo === 'ilegivel');
confere('sem valor → nada (nunca inventa)', planoDoRegistro({ ...base, natureza: 'compra', valorTotal: null }, HOJE).tipo === 'nada');
confere('natureza desconhecida → nada', planoDoRegistro({ ...base, natureza: 'xyz' }, HOJE).tipo === 'nada');
confere('leitura nula → nada', planoDoRegistro(null, HOJE).tipo === 'nada');

console.log('\nfatura de cartão');
const fatura = {
  ...base, natureza: 'fatura_cartao', outraParte: 'NUBANK', valorTotal: 391.5, vencimento: '2026-10-10', data: '2026-09-19',
  itens: [
    { data: '2026-09-02', descricao: 'Posto Shell', valor: 150, tipo: 'compra', parcela: null, categoria: 'transporte_neg' },
    { data: '2026-09-05', descricao: 'Kalunga', valor: 200, tipo: 'compra', parcela: '2/5', categoria: 'estrutura' },
    { data: '2026-09-08', descricao: 'Estorno Kalunga', valor: 20, tipo: 'estorno', parcela: null, categoria: 'outros_neg' },
    { data: '2026-09-09', descricao: 'Pagamento recebido', valor: 500, tipo: 'pagamento', parcela: null, categoria: 'outros_neg' },
    { data: '2026-09-30', descricao: 'IOF', valor: 1.5, tipo: 'encargo', parcela: null, categoria: 'outros_neg' },
    { data: null, descricao: 'Anuidade', valor: 60, tipo: 'encargo', parcela: null, categoria: 'outros_neg' },
    { data: '2026-09-10', descricao: 'Ilegível', valor: null, tipo: 'compra', parcela: null, categoria: 'outros_neg' },
  ],
};
{
  const p = planoDoRegistro(fatura, HOJE);
  confere('só compras e encargos viram gasto', p.tipo === 'gastos' && p.lancamentos.length === 4, String(p.lancamentos?.length));
  confere('todos vencem no dia da fatura', p.lancamentos.every((g) => g.dataCaixa === '2026-10-10'));
  confere('fatura a vencer: em aberto', p.lancamentos.every((g) => !g.pago));
  confere('data da compra preservada', p.lancamentos[0].dataFato === '2026-09-02');
  confere('parcela aparece na descrição', p.lancamentos[1].descricao === 'Kalunga (2/5)');
  confere('encargo vai para impostos e taxas', p.lancamentos[2].categoria === 'impostos' && p.lancamentos[3].categoria === 'impostos');
  confere('item sem data usa a data da fatura', p.lancamentos[3].dataFato === '2026-09-19');
  confere('estorno e pagamento separados, não somados', p.estornos === 20 && p.pagamentos === 1);
  confere('item sem valor contado como inválido', p.invalidos === 1);
  confere('nenhum gasto carrega fornecedor (fatura não cria 40 fornecedores)', p.lancamentos.every((g) => g.fornecedor === null));
  const vencida = planoDoRegistro({ ...fatura, vencimento: '2026-09-10' }, HOJE);
  confere('fatura já vencida: marcada como paga', vencida.lancamentos.every((g) => g.pago));
  confere('fatura sem compras → nada', planoDoRegistro({ ...fatura, itens: [fatura.itens[3]] }, HOJE).motivo === 'fatura_vazia');
}

console.log('\nrespostas');
{
  const p = planoDoRegistro(fatura, HOJE);
  const t = textoDaLeitura({ ...p, hoje: HOJE, total: 411.5, repetidos: 1, somaRepetidos: 150, criados: { movimentos: ['a', 'b', 'c'], vendas: [] } });
  confere('fatura: conta quantos anotou e quantos já tinha', /\*3\* gastos/.test(t) && /1 já estavam lançados/.test(t), t);
  confere('fatura: avisa estorno fora', /Estornos de R\$ 20,00/.test(t));
  const cupom = planoDoRegistro({ ...base, natureza: 'compra', outraParte: 'Posto Shell', valorTotal: 187.4, data: '2026-09-20', descricao: 'gasolina' }, HOJE);
  const tc = textoDaLeitura({ ...cupom, criados: { movimentos: ['a'], vendas: [] } });
  confere('cupom: diz valor, o quê e a data', /R\$ 187,40/.test(tc) && /gasolina/.test(tc) && /20\/09/.test(tc), tc);
  confere('repetido: explica e oferece lançar mesmo assim', /já está anotado/.test(textoRepetido(cupom)) && /mesmo assim/.test(textoRepetido(cupom)));
  const soma = textoDaLeitura({ ...p, hoje: HOJE, totalLido: 999, total: 411.5, repetidos: 0, somaRepetidos: 0, criados: { movimentos: ['a'], vendas: [] } });
  confere('fatura: avisa quando a soma não bate com o total', /não bate/.test(soma));
  const ok = textoDaLeitura({ ...p, hoje: HOJE, totalLido: 391.5, total: 411.5, repetidos: 0, somaRepetidos: 0, criados: { movimentos: ['a'], vendas: [] } });
  confere('fatura: não avisa quando bate', !/não bate/.test(ok), ok);
}

console.log('\no pedido ao modelo');
{
  const chamadas = [];
  const falso = (saida, stop = 'end_turn') => ({ beta: { messages: { parse: async (p) => { chamadas.push(p); return { stop_reason: stop, parsed_output: saida, usage: { input_tokens: 1 } }; } } } });
  const jpg = { dados: Buffer.from([0xff, 0xd8, 0xff]), mime: 'image/jpeg' };
  const r1 = await leDocumento(jpg, { hoje: HOJE, negocio: 'Doces da Ana', legenda: 'fatura do nubank' }, falso({ ...base, natureza: 'compra', valorTotal: 10, data: '2026-09-20' }));
  const { leitura } = r1;
  const p = chamadas[0];
  confere('devolve a leitura estruturada', leitura.natureza === 'compra');
  confere(`cupom claro: só o rápido (${MODELO_RAPIDO}) leu — uma chamada`, chamadas.length === 1 && p.model === MODELO_RAPIDO && r1.cascata === 'rapido', JSON.stringify(chamadas.map((c) => c.model)));
  confere('rápido (Haiku) sem effort nem fallback do servidor (não aceita)', !p.output_config?.effort && !p.fallbacks);
  confere('uso gravado no preço do principal: Haiku = 1/4 do Opus 5.5', r1.uso.input_tokens === 0 || r1.uso.input_tokens === Math.round(1 / 4));
  confere('as instruções vão em cache', p.system?.[0]?.cache_control?.type === 'ephemeral');
  confere('saída estruturada (esquema, não texto livre)', !!p.output_config?.format);
  // leitura duvidosa no rápido: o principal decide (com effort baixo e o fallback de recusa)
  chamadas.length = 0;
  const r2 = await leDocumento(jpg, { hoje: HOJE }, falso({ ...base, natureza: 'ilegivel', valorTotal: null }));
  const q = chamadas[1];
  confere(`ilegível no rápido: o principal (${MODELO}) lê de novo`, chamadas.length === 2 && q.model === MODELO && r2.cascata === 'principal');
  confere('principal com effort baixo e fallback de recusa', q.output_config?.effort === 'low' && q.fallbacks === 'default' && q.betas.includes('server-side-fallback-2026-07-01'));
  confere('quando sobe, o uso soma as duas leituras', r2.uso.input_tokens === 1);
  chamadas.length = 0;
  confere('imagem vai em base64', p.messages[0].content[0].type === 'image' && p.messages[0].content[0].source.data === jpg.dados.toString('base64'));
  confere('o nome do negócio vai no pedido (separa venda de compra)', /Doces da Ana/.test(p.messages[0].content[1].text));
  confere('a data de hoje vai no pedido (ano da fatura)', p.messages[0].content[1].text.includes(HOJE));
  confere('a legenda vai no pedido', /nubank/.test(p.messages[0].content[1].text));
  confere('PDF vai como documento', blocoDoArquivo({ dados: Buffer.from('%PDF'), mime: 'application/pdf' }).type === 'document');
  confere('tipo de imagem estranho vira jpeg', blocoDoArquivo({ dados: Buffer.from('x'), mime: 'image/heic' }).source.media_type === 'image/jpeg');
  let recusa = null;
  try { await leDocumento(jpg, { hoje: HOJE }, falso(null, 'refusal')); } catch (e) { recusa = e; }
  confere('recusa vira LeituraRecusada', recusa instanceof LeituraRecusada);
  let vazio = null;
  try { await leDocumento(jpg, { hoje: HOJE }, falso(null, 'max_tokens')); } catch (e) { vazio = e; }
  confere('sem saída vira erro, nunca lançamento', vazio && !(vazio instanceof LeituraRecusada));
}

console.log('\nquando o rápido precisa do principal');
{
  const b = { natureza: 'compra', outraParte: 'Loja', valorTotal: 50, data: '2026-09-20', vencimento: null, descricao: 'x', categoria: 'mercadoria', itens: [] };
  confere('cupom completo: não precisa', precisaDoPrincipal(b) === null);
  confere('não é financeiro: não precisa', precisaDoPrincipal({ ...b, natureza: 'nao_financeiro', valorTotal: null }) === null);
  confere('ilegível, sem valor, valor absurdo, data inválida: precisa', !!precisaDoPrincipal({ ...b, natureza: 'ilegivel' }) && !!precisaDoPrincipal({ ...b, valorTotal: null })
    && !!precisaDoPrincipal({ ...b, valorTotal: 5e6 }) && !!precisaDoPrincipal({ ...b, data: '2026-02-31x' }));
  const fat = { ...b, natureza: 'fatura_cartao', valorTotal: 300, itens: [{ valor: 200, tipo: 'compra' }, { valor: 100, tipo: 'compra' }] };
  confere('fatura que fecha: não precisa; sem itens ou que não fecha: precisa', precisaDoPrincipal(fat) === null && !!precisaDoPrincipal({ ...fat, itens: [] })
    && !!precisaDoPrincipal({ ...fat, itens: [{ valor: 100, tipo: 'compra' }] }));
  confere('preço equivalente: Haiku → Opus 5.5 = 1/4; principal = igual; cache entra na conta',
    usoEquivalente({ input_tokens: 4000, output_tokens: 800 }, 'claude-haiku-4-5', 'claude-opus-5-5').input_tokens === 1000
    && usoEquivalente({ input_tokens: 4000, output_tokens: 800 }, 'claude-opus-5-5', 'claude-opus-5-5').output_tokens === 800
    && usoEquivalente({ input_tokens: 100, cache_read_input_tokens: 300, output_tokens: 0 }, 'claude-opus-5-5', 'claude-opus-5-5').input_tokens === 400);
}

console.log('\no esquema não pede dado sensível');
{
  const campos = JSON.stringify(Object.keys(Leitura.shape)) + JSON.stringify(Object.keys(Leitura.shape.itens.element.shape));
  confere('sem campo de cartão, CPF, chave Pix ou código de barras', !/cart|cpf|cnpj|chave|barra|linha|endere|numero/i.test(campos), campos);
}

console.log(`\n${passou} ok, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
