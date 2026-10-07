/**
 * As respostas prontas de gestão com banco, SEM chave de IA: "qual produto
 * mais vendo?", "o que preciso repor?", vendedores, formas, clientes, perfis,
 * e de ponta a ponta no site e no WhatsApp (o servidor sobe sem
 * ANTHROPIC_API_KEY — é o caminho de quem ainda não ligou o analista).
 */
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { criaProduto } = await import('../src/cadastro.js');
const { qualPergunta } = await import('../src/perguntas.js');
const { respondePergunta } = await import('../src/perguntas-dados.js');
const { acessoDoPerfil } = await import('../src/perfis.js');
const { PLANOS } = await import('../src/planos.js');
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 700)}`); }
};
const TEL = '5534900007301';
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const dia = (n) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const casas = [];
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('GES','Loja Gestão','produto',false,false,'crm','2099-12-31') RETURNING id`)).rows[0].id;
  const outra = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('OUT2','Outra','produto',false,false,'crm','2099-12-31') RETURNING id`)).rows[0].id;
  casas.push(casa, outra);
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Gil Dono',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
  const func = async (nome) => (await consulta(`INSERT INTO funcionario (casa_id, nome, cargo, comissao_pct) VALUES ($1,$2,'vendedor',5) RETURNING id`, [casa, nome])).rows[0].id;
  const bruno = await func('Bruno'), carla = await func('Carla');
  const cli = async (nome) => (await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,$2) RETURNING id`, [casa, nome])).rows[0].id;
  const ana = await cli('Ana Souza'), beto = await cli('Beto Lima');
  const camiseta = (await criaProduto(casa, { nome: 'Camiseta Preta', preco: 50, custo: 20, estoque: 3, estoque_minimo: 5 })).produto;
  const bone = (await criaProduto(casa, { nome: 'Boné Azul', preco: 30, custo: 10, estoque: 40, estoque_minimo: 5 })).produto;
  const meia = (await criaProduto(casa, { nome: 'Meia Branca', preco: 10, custo: 4, estoque: 0, estoque_minimo: 2 })).produto;
  await criaProduto(casa, { nome: 'Jaqueta Parada', preco: 300, custo: 150, estoque: 4 });
  const prodOutra = (await criaProduto(outra, { nome: 'Bota Rival', preco: 999, custo: 1, estoque: 10 })).produto;

  let num = 0;
  const venda = async (c, { data, cliente = null, vendedor = null, pagamento = 'pix', status = 'confirmada', itens }) => {
    const total = itens.reduce((s, i) => s + i.q * i.preco, 0);
    const custo = itens.reduce((s, i) => s + i.q * (i.custo ?? 0), 0);
    const v = (await consulta(`INSERT INTO venda (casa_id, numero, cliente_id, data, status, total, custo_total, forma_pagamento, vendedor_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`, [c, ++num, cliente, data, status, total, custo, pagamento, vendedor])).rows[0].id;
    for (const i of itens) {
      await consulta(`INSERT INTO venda_item (venda_id, casa_id, produto_id, descricao, quantidade, preco_unitario, custo_unitario)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`, [v, c, i.p.id, i.p.nome, i.q, i.preco, i.custo ?? 0]);
      await consulta(`INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, venda_id, criado_em) VALUES ($1,$2,'saida',$3,$4,$5::date + time '12:00')`, [c, i.p.id, -i.q, v, data]);
    }
    await consulta(`INSERT INTO venda_pagamento (casa_id, venda_id, forma, valor) VALUES ($1,$2,$3,$4)`, [c, v, pagamento, total]);
    return v;
  };
  // Camiseta: 12 un (campeã em quantidade); Boné: 5 un; Meia: 20 un mas barata
  await venda(casa, { data: dia(-1), cliente: ana, vendedor: bruno, itens: [{ p: camiseta, q: 6, preco: 50, custo: 20 }] });
  await venda(casa, { data: dia(-3), cliente: ana, vendedor: bruno, pagamento: 'credito', itens: [{ p: camiseta, q: 6, preco: 50, custo: 20 }, { p: bone, q: 5, preco: 30, custo: 10 }] });
  await venda(casa, { data: dia(-2), vendedor: carla, pagamento: 'dinheiro', itens: [{ p: meia, q: 20, preco: 10, custo: 4 }] });
  // o Beto comprava todo mês e sumiu
  for (const d of [-200, -170, -140, -110]) await venda(casa, { data: dia(d), cliente: beto, vendedor: carla, itens: [{ p: bone, q: 2, preco: 30, custo: 10 }] });
  await venda(outra, { data: hoje, itens: [{ p: prodOutra, q: 50, preco: 999, custo: 1 }] });

  const plano = { ...PLANOS.crm, codigo: 'crm' };
  const dono = acessoDoPerfil({ titular: true });
  const pergunta = async (frase, acesso = dono, p = plano) => {
    const q = qualPergunta(frase, hoje, { semPerguntar: true });
    if (!q) return `(não entendeu: ${frase})`;
    return respondePergunta(casa, q, hoje, { plano: p, acesso });
  };

  console.log('\nprodutos');
  let r = await pergunta('qual produto que mais vendo?');
  confere('"qual produto que mais vendo?": Meia (20 un) e Camiseta (12 un) na frente', /Produtos mais vendidos/.test(r) && r.indexOf('Meia Branca') < r.indexOf('Camiseta Preta') && /20 un/.test(r) && !/Bota Rival/.test(r), r);
  r = await pergunta('qual produto fatura mais?');
  confere('por faturamento: Camiseta (R$ 600) passa a Meia (R$ 200)', r.indexOf('Camiseta Preta') < r.indexOf('Meia Branca') && /R\$ 600,00/.test(r), r);
  r = await pergunta('o que mais sai na loja?');
  confere('"o que mais sai" é o mesmo ranking', /Produtos mais vendidos/.test(r), r);
  r = await pergunta('qual produto dá mais lucro?');
  confere('por lucro: Camiseta (R$ 360) primeiro', /MAIS dão lucro/.test(r) && /1\. Camiseta Preta/.test(r) && /R\$ 360,00/.test(r), r);
  r = await pergunta('qual produto menos vende?');
  confere('o que menos vende: Boné primeiro, com o aviso dos parados', /MENOS venderam/.test(r) && /1\. Boné Azul/.test(r) && /parado/.test(r), r);
  r = await pergunta('quantas camisetas eu tenho?');
  confere('ficha: estoque da camiseta e o que vendeu', /Camiseta Preta/.test(r) && /Estoque: \*3\*/.test(r) && /abaixo do mínimo/.test(r) && /12 un/.test(r), r);
  r = await pergunta('quanto vendi de meia esta semana?');
  confere('vendas de um produto no período', /Meia Branca/.test(r) && /esta semana|nos últimos/.test(r), r);

  console.log('\nestoque');
  r = await pergunta('qual produto preciso repor?');
  confere('"qual produto preciso repor?": Meia zerada e Camiseta abaixo do mínimo, com quanto comprar', /Para repor/.test(r) && /Meia Branca — zerado/.test(r) && /Camiseta Preta — 3 \(mínimo 5\)/.test(r) && /comprar \d+/.test(r) && !/Boné/.test(r.split('Acabando')[0]), r);
  r = await pergunta('o que tá acabando?');
  confere('sinônimo "acabando" vai para o mesmo', /Para repor/.test(r), r);
  r = await pergunta('o que está encalhado?');
  confere('parados: Jaqueta sem venda', /Jaqueta Parada/.test(r) && !/Camiseta/.test(r) && /R\$ 600,00/.test(r), r);
  r = await pergunta('quanto vale meu estoque?');
  confere('valor do estoque pelo custo', /Valor do estoque/.test(r) && /R\$ 1\.060,00/.test(r), r);
  r = await pergunta('qual produto preciso repor?', acessoDoPerfil({ titular: true }), { ...PLANOS.essencial, codigo: 'essencial' });
  confere('Essencial: lista sem a quantidade sugerida (é do Empresa+)', /Para repor/.test(r) && !/comprar \d+/.test(r) && /Empresa\+/.test(r), r);

  console.log('\nvendas e equipe');
  r = await pergunta('qual vendedor vendeu mais este mês?');
  const mesmoMes = dia(-3).slice(0, 7) === hoje.slice(0, 7);
  if (mesmoMes) confere('vendedores: Bruno na frente', /1\. Bruno/.test(r), r);
  r = await pergunta('ranking de vendedores nos últimos 7 dias');
  confere('ranking com período dito', /1\. Bruno — R\$ 750,00/.test(r) && /Carla — R\$ 200,00/.test(r), r);
  r = await pergunta('quanto vendi no pix nos últimos 7 dias?');
  confere('forma: Pix', /Pix nos últimos 7 dias: R\$ 300,00/.test(r), r);
  r = await pergunta('como meus clientes pagam nos últimos 7 dias?');
  confere('formas: as três', /Pix/.test(r) && /Crédito/.test(r) && /Dinheiro/.test(r), r);
  r = await pergunta('qual meu ticket médio nos últimos 7 dias?');
  confere('ticket médio: R$ 950 / 3', /Ticket médio .*: R\$ 316,67/.test(r), r);
  r = await pergunta('qual o melhor dia da semana?');
  confere('dia da semana responde', /dia da semana/.test(r) && /1\./.test(r), r);
  r = await pergunta('vendi mais que no mês passado?');
  confere('comparativo responde', /Vendas este mês/.test(r) && /Período anterior/.test(r), r);
  r = await pergunta('quanto de comissão vou pagar?');
  confere('comissões do mês respondem', /Comissões de/.test(r) || /Nenhum vendedor/.test(r), r);

  console.log('\nclientes');
  r = await pergunta('quais clientes sumiram?');
  confere('clientes sumindo: Beto', /Beto Lima/.test(r) && !/Ana Souza/.test(r), r);
  r = await pergunta('o que a Ana Souza costuma comprar?');
  confere('ficha do cliente pelo nome', /Ana Souza/.test(r) && /Camiseta Preta/.test(r), r);
  r = await pergunta('quantos clientes eu tenho?');
  confere('clientes cadastrados', /Clientes cadastrados: 2/.test(r), r);

  console.log('\no resto do sistema responde sem erro');
  for (const f of ['como está minha empresa?', 'orçamentos em aberto', 'como está meu funil?', 'quais tarefas tenho?', 'quantas notas emiti este mês?',
    'qual minha receita recorrente?', 'pedidos de compra em aberto', 'quanto a maquininha vai depositar?', 'teve diferença no caixa?', 'quem faz aniversário?',
    'qual horário vende mais?', 'quanto dei de desconto?', 'quantas vendas foram canceladas?', 'qual minha margem?', 'quantos clientes novos tive este mês?',
    'quem bateu a meta?', 'qual categoria vende mais?', 'quantos produtos tenho?', 'cashback']) {
    let t = null, erro = null;
    try { t = await pergunta(f); } catch (e) { erro = e; }
    confere(`"${f}"`, !erro && typeof t === 'string' && t.length > 10 && !/não entendeu/.test(t), erro?.stack ?? t);
  }

  console.log('\nperfil');
  r = await pergunta('quanto vale meu estoque?', acessoDoPerfil({ cargo: 'vendedor' }));
  confere('vendedor não vê o valor do estoque (custo)', /não dá acesso/.test(r), r);
  r = await pergunta('qual produto que mais vendo?', acessoDoPerfil({ cargo: 'vendedor', funcionarioId: carla, permissoes: ['vendas.proprias', 'relatorios', 'produtos.ver'] }));
  confere('vendedora com relatórios vê só as próprias vendas no ranking', /Meia Branca/.test(r) && !/Camiseta Preta/.test(r), r);
  r = await pergunta('qual produto que mais vendo?', acessoDoPerfil({ cargo: 'vendedor', funcionarioId: carla }));
  confere('vendedor sem relatórios não vê o ranking', /não dá acesso/.test(r), r);

  console.log('\nde ponta a ponta, sem chave de IA');
  const PORTA = 8203, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: new URL('..', import.meta.url),
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1, TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-gestao' },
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
  const site = async (q) => (await fetch(`${BASE}/perguntar?q=${encodeURIComponent(q)}`, { headers: { cookie: `sessao=${s}` } })).text();
  let pagina = await site('qual produto que mais vendo?');
  confere('site: ranking de produtos sem IA', pagina.includes('Produtos mais vendidos') && pagina.includes('Meia Branca'), pagina.slice(pagina.indexOf('class="resp"'), pagina.indexOf('class="resp"') + 500));
  pagina = await site('produtos para repor');
  confere('site: frase sem interrogação também', pagina.includes('Para repor') && pagina.includes('Meia Branca'), pagina.slice(pagina.indexOf('class="resp"'), pagina.indexOf('class="resp"') + 500));
  pagina = await site('qual o produto que tem mais saida?');
  confere('site: outro jeito de perguntar', pagina.includes('Produtos mais vendidos'), pagina.slice(pagina.indexOf('class="resp"'), pagina.indexOf('class="resp"') + 500));
  pagina = await site('qual a previsão do tempo?');
  confere('site: o que não é da empresa recebe exemplos', /Experimente perguntar assim|Não entendi/.test(pagina) || pagina.includes('class="ajuda'), pagina.slice(pagina.indexOf('<main'), pagina.indexOf('<main') + 600));

  let seq = 0;
  const meta = () => saida.filter((x) => x.startsWith('META>')).map((x) => JSON.parse(x.slice(5)));
  const zap = async (texto) => {
    const n0 = meta().length;
    const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', metadata: { phone_number_id: 'numero-gestao', display_phone_number: '5534999990000' },
      contacts: [{ profile: { name: 'Gil' }, wa_id: TEL }],
      messages: [{ from: TEL, id: `wamid.ges.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: texto } }] } }] }] });
    await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: ev, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(ev).digest('hex')}` } });
    for (let i = 0; i < 100 && meta().length === n0; i++) await new Promise((ok) => setTimeout(ok, 100));
    return meta().slice(n0).map((m) => m.texto).join('\n');
  };
  await zap('oi');
  let resp = await zap('qual produto que mais vendo no campo?');
  confere('WhatsApp: "qual produto que mais vendo?" responde sem IA', /Produtos mais vendidos/.test(resp) && /Meia Branca/.test(resp), resp);
  resp = await zap('qual produto preciso repor?');
  confere('WhatsApp: "qual produto preciso repor?" responde sem IA', /Para repor/.test(resp) && /Meia Branca/.test(resp), resp);
  resp = await zap('oq ta encalhado no estoqe');
  confere('WhatsApp: abreviação e erro de digitação', /Jaqueta Parada/.test(resp), resp);
  resp = await zap('produtos mais vendidos da semana');
  confere('WhatsApp: consulta sem jeito de pergunta', /Produtos mais vendidos/.test(resp), resp);
  resp = await zap('vendi 2 bonés pro Beto no pix');
  confere('WhatsApp: lançamento continua lançamento', !/Produtos mais vendidos|Para repor/.test(resp) && /Beto|Bon[ée]/i.test(resp), resp);
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  if (filho) filho.kill();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await consulta('DELETE FROM conversa WHERE telefone = $1', [TEL]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
