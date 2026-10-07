/**
 * O analista com banco: cada ferramenta devolve os números certos da empresa
 * (e só dela), e de ponta a ponta — site e WhatsApp — com uma API do Claude
 * falsa (ANTHROPIC_BASE_URL) que pede uma consulta e responde com o número
 * que a consulta devolveu. Confere a cota e a memória curta do WhatsApp.
 */
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { createHash, createHmac } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { criaProduto } = await import('../src/cadastro.js');
const { FERRAMENTAS, usa } = await import('../src/analista/ferramentas.js');
const { acessoDoPerfil } = await import('../src/perfis.js');
const { PLANOS } = await import('../src/planos.js');
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
const TEL = '5534900007101';
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const dia = (n) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const casas = [];
let filho = null, falsa = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('ANA','Loja Analista','produto',false,false,'crm','2099-12-31') RETURNING id`)).rows[0].id;
  const outra = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('OUT','Outra Loja','produto',false,false,'crm','2099-12-31') RETURNING id`)).rows[0].id;
  casas.push(casa, outra);
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Lia Dona',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
  const func = async (nome) => (await consulta(`INSERT INTO funcionario (casa_id, nome, cargo) VALUES ($1,$2,'vendedor') RETURNING id`, [casa, nome])).rows[0].id;
  const bruno = await func('Bruno'), carla = await func('Carla');
  const ana = (await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'Ana Souza') RETURNING id`, [casa])).rows[0].id;
  const camisa = (await criaProduto(casa, { nome: 'Camisa Azul', preco: 50, custo: 20, estoque: 10, estoque_minimo: 2, categoria: 'Roupas' })).produto;
  const calca = (await criaProduto(casa, { nome: 'Calça Jeans', preco: 120, estoque: 0, estoque_minimo: 1, categoria: 'Roupas' })).produto;
  await criaProduto(casa, { nome: 'Bota Parada', preco: 200, custo: 90, estoque: 5 });
  // a outra empresa vende muito: nada dela pode aparecer
  const prodOutra = (await criaProduto(outra, { nome: 'Camisa Azul', preco: 999, custo: 1, estoque: 10 })).produto;

  let num = 0;
  const venda = async (c, { data, cliente = null, vendedor = null, forma = null, status = 'confirmada', itens, pagamento = null }) => {
    const total = itens.reduce((s, i) => s + i.q * i.preco, 0);
    const custo = itens.reduce((s, i) => s + i.q * (i.custo ?? 0), 0);
    const v = (await consulta(`INSERT INTO venda (casa_id, numero, cliente_id, data, status, total, custo_total, forma_pagamento, vendedor_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [c, ++num, cliente, data, status, total, custo, forma, vendedor])).rows[0].id;
    for (const i of itens) await consulta(`INSERT INTO venda_item (venda_id, casa_id, produto_id, descricao, quantidade, preco_unitario, custo_unitario)
      VALUES ($1,$2,$3,$4,$5,$6,$7)`, [v, c, i.p.id, i.p.nome, i.q, i.preco, i.custo ?? 0]);
    if (pagamento) await consulta(`INSERT INTO venda_pagamento (casa_id, venda_id, forma, valor) VALUES ($1,$2,$3,$4)`, [c, v, pagamento, total]);
    return v;
  };
  await venda(casa, { data: dia(-1), cliente: ana, vendedor: bruno, pagamento: 'pix', itens: [{ p: camisa, q: 2, preco: 50, custo: 20 }] });
  await venda(casa, { data: hoje, vendedor: carla, forma: 'dinheiro', itens: [{ p: calca, q: 1, preco: 120 }] });
  await venda(casa, { data: dia(-2), status: 'cancelada', itens: [{ p: camisa, q: 1, preco: 80 }] });
  await venda(casa, { data: dia(-9), cliente: ana, vendedor: bruno, forma: 'pix', itens: [{ p: camisa, q: 1, preco: 50, custo: 20 }] });
  await venda(outra, { data: hoje, forma: 'pix', itens: [{ p: prodOutra, q: 10, preco: 999, custo: 1 }] });
  // conta vencida da Ana e uma conta a pagar
  const mov = (tipo, valor, data, categoria, cliente = null) => consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, cliente_id)
     VALUES ($1,$2,$3,$4,$4,'pendente','negocio',$5,0,$6)`, [casa, tipo, valor, data, categoria, cliente]);
  await mov('entrada', 300, dia(-10), 'venda', ana);
  await mov('saida', 450, dia(5), 'estrutura');
  await consulta('UPDATE casa SET caixa_ajuste = 1000 - (SELECT 0), caixa_informado_em = now() WHERE id = $1', [casa]);

  const ctx = { casaId: casa, hoje, plano: { ...PLANOS.crm, codigo: 'crm' }, acesso: acessoDoPerfil({ titular: true }) };
  const roda = (nome, entrada = {}) => usa(FERRAMENTAS, nome, ctx, entrada);
  const de = dia(-6);

  console.log('\nferramentas');
  let r = await roda('vendas_resumo', { de, ate: hoje });
  confere('resumo: 2 vendas, R$ 220, ticket R$ 110', r.atual.vendas === 2 && r.atual.faturamento === 220 && r.atual.ticket_medio === 110, JSON.stringify(r.atual));
  confere('resumo: cancelada à parte', r.atual.canceladas.vendas === 1 && r.atual.canceladas.valor === 80);
  confere('resumo: lucro e margem só dos itens com custo', r.atual.lucro_bruto_dos_itens_com_custo === 60 && r.atual.margem_bruta_pct === 60);
  confere('resumo: compara com a semana anterior (R$ 50, +340%)', r.anterior.faturamento === 50 && r.variacao_pct.faturamento === 340 && r.diferenca_faturamento === 170, JSON.stringify(r.anterior));

  r = await roda('vendas_por', { de, ate: hoje, por: 'produto' });
  confere('por produto: Calça na frente, participação calculada', r.itens[0].nome === 'Calça Jeans' && r.itens[0].participacao_pct === 54.5 && r.total_do_periodo === 220, JSON.stringify(r));
  confere('por produto: lucro só com custo', r.itens[1].lucro_bruto === 60 && r.itens[0].lucro_bruto === undefined);
  r = await roda('vendas_por', { de, ate: hoje, por: 'vendedor' });
  confere('por vendedor', r.itens[0].nome === 'Carla' && r.itens[1].nome === 'Bruno' && r.itens[1].faturamento === 100, JSON.stringify(r.itens));
  r = await roda('vendas_por', { de, ate: hoje, por: 'forma_pagamento' });
  confere('por forma: do PDV e da venda comum', r.itens.some((x) => x.nome === 'Pix' && x.faturamento === 100) && r.itens.some((x) => x.nome === 'Dinheiro' && x.faturamento === 120), JSON.stringify(r.itens));
  r = await roda('vendas_por', { de: dia(-30), ate: hoje, por: 'dia' });
  confere('por dia: em ordem de data', r.itens.map((x) => x.nome).join() === [dia(-9), dia(-1), hoje].join(), JSON.stringify(r.itens));
  r = await roda('vendas_por', { por: 'nada' });
  confere('dimensão inválida vira erro', !!r.erro);

  r = await roda('produto', { busca: 'camisa' });
  confere('produto: só o da empresa, com vendido em 30 dias', r.produtos.length === 1 && r.produtos[0].vendido_30_dias.quantidade === 3 && r.produtos[0].vendido_30_dias.faturamento === 150 && r.produtos[0].margem_pct === 60, JSON.stringify(r));
  r = await roda('cliente', { busca: 'ana' });
  confere('cliente: compras, total e vencido', r.clientes[0].compras === 2 && r.clientes[0].total_comprado === 150 && r.clientes[0].vencido === 300, JSON.stringify(r.clientes?.[0]));
  r = await roda('contas', { lado: 'receber', quais: 'vencidas' });
  confere('contas a receber vencidas', r.total === 300 && r.lista[0].quem === 'Ana Souza' && r.lista[0].dias_de_atraso === 10, JSON.stringify(r));
  r = await roda('caixa');
  confere('caixa: a pagar em 7 dias', r.a_pagar.proximos_7_dias === 450 && r.a_receber.vencido === 300, JSON.stringify(r));
  r = await roda('estoque');
  confere('estoque: Calça zerada para repor, Bota parada', r.repor.some((x) => x.nome === 'Calça Jeans') && r.parados_sem_venda_30_dias.some((x) => x.nome === 'Bota Parada'), JSON.stringify(r));
  r = await roda('clientes');
  confere('clientes do CRM', r.clientes === 1 && r.maiores_clientes[0].nome === 'Ana Souza', JSON.stringify(r).slice(0, 300));
  r = await roda('resultado_mensal', { meses: 3 });
  confere('série mensal com o mês atual', r.meses.length === 3 && r.meses.at(-1).mes === hoje.slice(0, 7));
  for (const n of ['pdv', 'maquininha', 'resultado']) {
    r = await roda(n, { de, ate: hoje });
    confere(`${n} responde sem erro`, r && !r.erro, JSON.stringify(r).slice(0, 300));
  }
  r = await roda('calcular', { expressao: '220 - 50' });
  confere('calcular', r.resultado === 170);
  r = await roda('alertas');
  confere('alertas responde (lista)', Array.isArray(r.alertas) && Array.isArray(r.tarefas_abertas));
  r = await usa(FERRAMENTAS, 'produto', { ...ctx, acesso: acessoDoPerfil({ cargo: 'vendedor' }) }, { busca: 'camisa' });
  confere('vendedor não vê custo nem margem', r.produtos[0].custo === undefined && r.produtos[0].margem_pct === undefined, JSON.stringify(r.produtos[0]));

  console.log('\nde ponta a ponta (API falsa)');
  const pedidos = [];
  const PORTA_API = 8201;
  falsa = createServer((req, res) => {
    let corpo = '';
    req.on('data', (b) => { corpo += b; });
    req.on('end', () => {
      const p = JSON.parse(corpo);
      pedidos.push(p);
      const ultima = p.messages.at(-1);
      let resposta;
      const resultado = Array.isArray(ultima.content) ? ultima.content.find((b) => b.type === 'tool_result') : null;
      if (resultado) {
        const dados = JSON.parse(resultado.content);
        const fat = dados.atual.faturamento.toLocaleString('pt-BR', { minimumFractionDigits: 2 });
        resposta = { stop_reason: 'end_turn', content: [{ type: 'text', text: `Nos últimos 7 dias você vendeu *R$ ${fat}*.\n• Ticket médio R$ ${dados.atual.ticket_medio.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}` }] };
      } else {
        resposta = { stop_reason: 'tool_use', content: [{ type: 'tool_use', id: `tu_${pedidos.length}`, name: 'vendas_resumo', input: { de, ate: hoje } }] };
      }
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ id: `msg_${pedidos.length}`, type: 'message', role: 'assistant', model: p.model, usage: { input_tokens: 1000, output_tokens: 50 }, ...resposta }));
    });
  });
  await new Promise((ok) => falsa.listen(PORTA_API, '127.0.0.1', ok));

  const PORTA = 8202, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1, TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-analista',
      ANTHROPIC_API_KEY: 'chave-de-teste', ANTHROPIC_BASE_URL: `http://127.0.0.1:${PORTA_API}` },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const s = (await abreSessao(casa, dona, 'teste')).sessao;
  const pagina = await (await fetch(`${BASE}/perguntar?q=${encodeURIComponent('por que vendi mais esta semana?')}`, { headers: { cookie: `sessao=${s}` } })).text();
  confere('site: a resposta do analista com o número do banco', pagina.includes('R$ 220,00') && pagina.includes('Analista com IA') && pagina.includes('conferidos'), pagina.slice(pagina.indexOf('class="resp"'), pagina.indexOf('class="resp"') + 600));
  confere('site: a API recebeu as ferramentas e o nome da loja', pedidos[0].tools.some((t) => t.name === 'vendas_por') && pedidos[0].system.includes('Loja Analista'));
  const pagina2 = await (await fetch(`${BASE}/perguntar?q=${encodeURIComponent('quanto vendi hoje?')}`, { headers: { cookie: `sessao=${s}` } })).text();
  confere('site: pergunta simples continua na regra (sem API)', pedidos.length === 2 && !pagina2.includes('Analista com IA'), pedidos.length);
  let uso = (await consulta('SELECT perguntas, tokens_entrada FROM uso_ia WHERE casa_id = $1', [casa])).rows[0];
  confere('uso: 1 pergunta e os tokens contados', uso?.perguntas === 1 && Number(uso.tokens_entrada) === 2000, JSON.stringify(uso));

  let seq = 0;
  const meta = () => saida.filter((x) => x.startsWith('META>')).map((x) => JSON.parse(x.slice(5)));
  const zap = async (texto) => {
    const n0 = meta().length;
    const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', metadata: { phone_number_id: 'numero-analista', display_phone_number: '5534999990000' },
      contacts: [{ profile: { name: 'Lia' }, wa_id: TEL }],
      messages: [{ from: TEL, id: `wamid.ana.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: texto } }] } }] }] });
    await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: ev, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(ev).digest('hex')}` } });
    for (let i = 0; i < 100 && meta().length === n0; i++) await new Promise((ok) => setTimeout(ok, 100));
    return meta().slice(n0).map((m) => m.texto).join('\n');
  };
  await zap('oi'); // o primeiro contato é a saudação
  let resp = await zap('qual vendedor vendeu mais esta semana?');
  confere('WhatsApp: o analista responde', resp.includes('R$ 220,00'), resp);
  const antes = pedidos.length;
  resp = await zap('e na semana anterior?');
  const primeiro = pedidos[antes];
  confere('WhatsApp: continuação leva a conversa anterior', resp.includes('R$ 220,00') && primeiro.messages.length === 3 && /qual vendedor/.test(primeiro.messages[0].content), JSON.stringify(primeiro?.messages?.slice(0, 2)));
  resp = await zap('blablá xyz');
  confere('WhatsApp: na conversa com o analista, o resto vai para ele também', resp.includes('R$ 220,00'), resp);

  await consulta('UPDATE uso_ia SET perguntas = 600 WHERE casa_id = $1', [casa]);
  const n = pedidos.length;
  resp = await zap('por que caiu?');
  confere('WhatsApp: cota cheia avisa e não chama a API', /600 perguntas/.test(resp) && pedidos.length === n, resp);
  uso = (await consulta('SELECT perguntas FROM uso_ia WHERE casa_id = $1', [casa])).rows[0];
  confere('cota não conta pergunta não feita', uso.perguntas === 600);
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  if (filho) filho.kill();
  if (falsa) falsa.close();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await consulta('DELETE FROM conversa WHERE telefone = $1', [TEL]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
