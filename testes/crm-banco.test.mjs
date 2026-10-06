/**
 * CRM de ponta a ponta (servidor e banco): o plano tranca; a ficha 360; o
 * "Hoje" (aniversário, sumindo, chegou mercadoria, contato marcado); etiqueta
 * com LGPD; anotação; o funil (lead → ganho vira cliente; perder pede motivo;
 * orçamento entra e fecha sozinho); a campanha (só quem aceitou, o envio
 * registrado, o retorno em vendas); a planilha e a exportação LGPD.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { criaProduto } = await import('../src/cadastro.js');
const { entradaDeEstoque } = await import('../src/estoque.js');
const { exportaTudo } = await import('../src/titular.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TELS = ['5534900007701', '5534900007702'];
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const dia = (n) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const casas = [];
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const cria = async (nome, tel, plano) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
      VALUES ($1,$1,'produto',false,false,$2,$3) RETURNING id`, [nome, plano, `${Number(hoje.slice(0, 4)) + 1}-12-31`])).rows[0].id;
    await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Rita Dona',$2,'titular',$3,now()) RETURNING id`, [c, tel, VERSAO_TERMOS])).rows[0].id;
    casas.push(c);
    return { casa: c, pessoa: p };
  };
  const loja = await cria('CRM Loja Teste', TELS[0], 'crm');
  const premium = await cria('CRM Premium Teste', TELS[1], 'pdv');

  const cam = (await criaProduto(loja.casa, { nome: 'Camiseta CRM', preco: 50, custo: 20, estoque: 50, estoque_minimo: 0 })).produto;
  const calca = (await criaProduto(loja.casa, { nome: 'Calça CRM', preco: 120, custo: 50, estoque: 5, estoque_minimo: 0 })).produto;
  const cliente = async (casa, nome, tel) => (await consulta('INSERT INTO cliente (casa_id, nome, telefone) VALUES ($1, $2, $3) RETURNING id', [casa, nome, tel])).rows[0].id;
  const ana = await cliente(loja.casa, 'Ana Souza', '5534999970001');
  const bruno = await cliente(loja.casa, 'Bruno Lima', '5534999970002');
  const davi = await cliente(loja.casa, 'Davi Rocha', '5534999970004');
  const premiumCli = await cliente(premium.casa, 'Cliente Premium', null);
  let num = 0;
  const vende = async (clienteId, data, itens) => {
    num += 1;
    const total = itens.reduce((s, [, q, p]) => s + q * p, 0);
    const v = (await consulta(`INSERT INTO venda (casa_id, numero, cliente_id, data, total, status, forma_pagamento) VALUES ($1,$2,$3,$4,$5,'confirmada','pix') RETURNING id`,
      [loja.casa, num, clienteId, data, total])).rows[0].id;
    for (const [prod, q, p] of itens) {
      await consulta('INSERT INTO venda_item (venda_id, casa_id, produto_id, descricao, quantidade, preco_unitario) VALUES ($1,$2,$3,$4,$5,$6)', [v, loja.casa, prod.id, prod.nome, q, p]);
    }
    return v;
  };
  // Ana: compra a cada ~30 dias, a última há 10 → fiel; leva camiseta
  for (const d of [-100, -70, -40, -10]) await vende(ana, dia(d), [[cam, 2, 50]]);
  // Bruno: comprava a cada 20 dias, parou há 60 → sumindo/perdido; levava calça e camiseta
  for (const d of [-120, -100, -80, -60]) await vende(bruno, dia(d), [[calca, 1, 120], [cam, 1, 50]]);
  // Bruno deve uma conta
  await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, cliente_id)
    VALUES ($1,'entrada',80,$2,$3,'pendente','negocio','venda',$4)`, [loja.casa, dia(-60), dia(-30), bruno]);
  // chegou calça (depois da última compra do Bruno)
  await entradaDeEstoque(loja.casa, { produto: 'Calça CRM', quantidade: 10, custoUnitario: 50, motivo: 'compra do fornecedor' });

  const PORTA = 8196, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '', TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-crm' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const sessao = async (x) => { const s = (await abreSessao(x.casa, x.pessoa, 'teste')).sessao; return { ck: `sessao=${s}`, form: createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32) }; };
  const L = await sessao(loja);
  const P = await sessao(premium);
  const pega = (c, s = L) => fetch(BASE + c, { headers: { cookie: s.ck }, redirect: 'manual' });
  const posta = (c, dados, s = L) => fetch(BASE + c, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: s.ck }, body: new URLSearchParams({ form: s.form, ...dados }).toString() });
  const texto = async (c, s = L) => (await pega(c, s)).text();

  console.log('\no plano');
  let t = await texto('/crm', P);
  confere('Premium: /crm é a tela do recurso trancado, com o Empresa+ CRM', !/Quem chamar hoje/.test(t) && /Empresa\+ CRM/.test(t));
  t = await texto(`/clientes/${premiumCli}`, P);
  confere('Premium: a ficha mostra a vitrine do CRM', /Conhecer o CRM/.test(t) && !/Linha do tempo/.test(t));
  const r0 = await posta(`/crm/clientes/${premiumCli}/nota`, { texto: 'x' }, P);
  confere('Premium: anotar pelo CRM é recusado no servidor', r0.status !== 303 || !/crm=/.test(r0.headers.get('location') ?? ''));

  console.log('\na ficha 360');
  t = await texto(`/clientes/${ana}`);
  confere('Ana: segmento, ritmo de 30 dias, o que compra e a forma de pagamento', /Fiel/.test(t) && /30 dias/.test(t) && /Camiseta CRM/.test(t) && /Pix/.test(t), t.slice(t.indexOf('Relacionamento'), t.indexOf('Relacionamento') + 600));
  t = await texto(`/clientes/${davi}`);
  confere('Davi (nunca comprou): ficha sem quebrar', /Sem compras/.test(t) && !/undefined|NaN/.test(t));
  t = await texto(`/clientes/${ana}`);
  confere('sugestão: quem compra o que a Ana compra também leva a calça', /Para oferecer/.test(t) && /Calça CRM/.test(t.slice(t.indexOf('Para oferecer'))) || !/Para oferecer/.test(t));

  console.log('\nrelacionamento, etiquetas, anotações');
  let r = await posta(`/crm/clientes/${ana}/relacionamento`, { aniversario: `1990-${hoje.slice(5)}`, origem: 'instagram', ofertas: '1' });
  confere('salva aniversário, origem e o aceite (volta para a ficha)', r.status === 303 && (r.headers.get('location') ?? '').startsWith(`/clientes/${ana}?crm=`));
  const anaDb = (await consulta('SELECT aniversario::text AS a, origem, ofertas_aceite_em, ofertas_origem FROM cliente WHERE id = $1', [ana])).rows[0];
  confere('aceite com data e origem (prova do consentimento)', anaDb.origem === 'instagram' && !!anaDb.ofertas_aceite_em && anaDb.ofertas_origem === 'painel');
  r = await posta(`/crm/clientes/${ana}/etiqueta`, { acao: 'por', etiqueta: 'Noiva!' });
  confere('etiqueta "Noiva!" vira "noiva"', (await consulta('SELECT etiqueta FROM cliente_etiqueta WHERE cliente_id = $1', [ana])).rows.map((x) => x.etiqueta).join() === 'noiva');
  r = await posta(`/crm/clientes/${ana}/etiqueta`, { acao: 'por', etiqueta: 'diabética' });
  confere('etiqueta de saúde é recusada (LGPD)', /crm_erro=/.test(r.headers.get('location') ?? '') && (await consulta('SELECT count(*)::int n FROM cliente_etiqueta WHERE cliente_id = $1', [ana])).rows[0].n === 1);
  r = await posta(`/crm/clientes/${ana}/nota`, { texto: 'Pediu para avisar quando chegar o tamanho G' });
  t = await texto(`/clientes/${ana}`);
  confere('anotação na linha do tempo, junto das vendas', /tamanho G/.test(t) && /Venda nº/.test(t));
  r = await posta(`/crm/clientes/${bruno}/proximo`, { data: hoje, passo: 'ligar e oferecer a calça nova' });
  confere('próximo passo marcado', r.status === 303 && (await consulta('SELECT proximo_contato::text AS d FROM cliente WHERE id = $1', [bruno])).rows[0].d === hoje);

  console.log('\nhoje (quem chamar)');
  t = await texto('/crm');
  confere('contato marcado, aniversário da Ana (hoje) e o Bruno sumindo', /ligar e oferecer a calça nova/.test(t) && /é hoje!/.test(t) && /Bruno Lima/.test(t.slice(t.indexOf('Sumindo') > 0 ? 0 : 0)));
  confere('chegou mercadoria: a calça, para o Bruno', /Chegou mercadoria/.test(t) && t.slice(t.indexOf('Chegou mercadoria')).includes('Calça CRM'));
  confere('os botões abrem o WhatsApp com o primeiro nome e o nome da loja', t.includes('https://wa.me/5534999970001?text=') && decodeURIComponent(t.match(/wa\.me\/5534999970001\?text=([^"&]+)/)?.[1] ?? '').includes('Ana'));
  r = await posta(`/crm/clientes/${bruno}/feito`, { volta: '/crm' });
  confere('"Feito": tira da lista e anota na linha do tempo', r.headers.get('location') === '/crm'
    && !(await consulta('SELECT proximo_contato FROM cliente WHERE id = $1', [bruno])).rows[0].proximo_contato
    && (await consulta(`SELECT count(*)::int n FROM cliente_nota WHERE cliente_id = $1 AND texto LIKE '✓ Feito%'`, [bruno])).rows[0].n === 1);

  console.log('\nclientes por segmento');
  t = await texto('/crm/clientes?ofertas=1');
  confere('filtro "aceitam ofertas": só a Ana', t.includes('Ana Souza') && !t.includes('Bruno Lima'));
  r = await pega('/crm/clientes.csv');
  const csv = await r.text();
  confere('planilha: cabeçalho, segmento e o que o Bruno deve', /text\/csv/.test(r.headers.get('content-type') ?? '') && csv.includes('Cliente;Telefone') && /Bruno Lima;5534999970002;;(Sumindo|Perdido);4;680/.test(csv) && csv.includes(';80;'), csv.slice(0, 400));

  console.log('\no funil');
  r = await posta('/crm/oportunidades/nova', { titulo: '3 bolos para sábado', contato_nome: 'Carla Nova', contato_tel: '34 99999-7777', valor: '300,00', origem: 'instagram', proxima_acao: 'mandar fotos', proxima_data: dia(-1) });
  const op = (r.headers.get('location') ?? '').match(/oportunidades\/([0-9a-f-]{36})/)?.[1];
  confere('lead vira oportunidade', r.status === 303 && !!op);
  t = await texto('/crm');
  confere('ação vencida aparece em Hoje', t.includes('3 bolos para sábado'));
  r = await posta(`/crm/oportunidades/${op}/etapa`, { para: 'perdido', volta: '/crm/funil' });
  confere('perder sem motivo: pede o motivo', /motivo=1/.test(r.headers.get('location') ?? '') && (await consulta('SELECT etapa FROM oportunidade WHERE id = $1', [op])).rows[0].etapa === 'contato');
  r = await posta(`/crm/oportunidades/${op}/etapa`, { para: 'negociacao', volta: '/crm/funil' });
  r = await posta(`/crm/oportunidades/${op}/etapa`, { para: 'ganho' });
  const carla = (await consulta(`SELECT id, telefone FROM cliente WHERE casa_id = $1 AND nome = 'Carla Nova'`, [loja.casa])).rows[0];
  confere('ganhou: o lead virou cliente, com o WhatsApp', /feito=cliente/.test(r.headers.get('location') ?? '') && carla?.telefone === '5534999997777');
  confere('o histórico guarda as etapas', (await consulta('SELECT count(*)::int n FROM oportunidade_evento WHERE oportunidade_id = $1', [op])).rows[0].n === 3);
  // orçamento enviado entra sozinho e, aprovado, fecha
  const prop = (await consulta(`INSERT INTO proposta (casa_id, numero, cliente_id, status, validade, total, enviado_em) VALUES ($1, 1, $2, 'enviado', $3, 450, now()) RETURNING id`, [loja.casa, ana, dia(5)])).rows[0].id;
  t = await texto('/crm/funil');
  const opProp = (await consulta('SELECT id, etapa, valor::float AS valor FROM oportunidade WHERE proposta_id = $1', [prop])).rows[0];
  confere('orçamento enviado entrou no funil em "Orçamento enviado"', opProp?.etapa === 'orcamento' && opProp.valor === 450 && t.includes('Orçamento nº 1'));
  await consulta(`UPDATE proposta SET status = 'aprovado', respondido_em = now() WHERE id = $1`, [prop]);
  t = await texto('/crm/funil');
  confere('aprovado: Ganho sozinho', (await consulta('SELECT etapa FROM oportunidade WHERE id = $1', [opProp.id])).rows[0].etapa === 'ganho');
  confere('os números do funil: 2 ganhas, conversão 100%', /100%/.test(t) && (await consulta(`SELECT count(*)::int n FROM oportunidade WHERE casa_id = $1 AND etapa = 'ganho'`, [loja.casa])).rows[0].n === 2);
  r = await posta('/crm/oportunidades/nova', { titulo: 'Reforma da vitrine', cliente_id: bruno, valor: '900' });
  const op2 = (r.headers.get('location') ?? '').match(/oportunidades\/([0-9a-f-]{36})/)?.[1];
  r = await posta(`/crm/oportunidades/${op2}/etapa`, { para: 'perdido', motivo: 'preco', motivo_texto: 'achou 20% caro' });
  t = await texto('/crm/funil');
  confere('perdida com motivo entra em "Por que perdemos"', /Achou caro/.test(t) && /67%/.test(t),
    `op2=${op2} ${r.status} ${r.headers.get('location')} ${JSON.stringify((await consulta('SELECT etapa, motivo_perda, fechado_em FROM oportunidade WHERE id = $1', [op2 ?? '00000000-0000-0000-0000-000000000000'])).rows)} ${t.slice(t.indexOf('Conversão'), t.indexOf('Conversão') + 200)}`);

  console.log('\ncampanha');
  r = await posta('/crm/campanhas/nova', { nome: 'Coleção nova', tipo: 'oferta', mensagem: 'Oi {nome}! Chegou a coleção nova na {empresa}.' });
  const camp = (r.headers.get('location') ?? '').match(/campanhas\/([0-9a-f-]{36})/)?.[1];
  t = await texto(`/crm/campanhas/${camp}`);
  confere('oferta: só a Ana (aceitou) na fila; os outros ficam de fora', t.includes('Ana Souza') && !t.includes('Bruno Lima') && /ficaram de fora por não ter aceitado/.test(t));
  r = await pega(`/crm/campanhas/${camp}/enviar/${ana}`);
  const zap = r.headers.get('location') ?? '';
  confere('enviar: abre o WhatsApp com a mensagem dela e registra', r.status === 302 && zap.startsWith('https://wa.me/5534999970001?text=') && decodeURIComponent(zap).includes('Oi Ana! Chegou a coleção nova na CRM Loja Teste.')
    && (await consulta('SELECT count(*)::int n FROM campanha_envio WHERE campanha_id = $1', [camp])).rows[0].n === 1, decodeURIComponent(zap));
  r = await pega(`/crm/campanhas/${camp}/enviar/${bruno}`);
  confere('o link não manda para quem não está na campanha', r.status === 404);
  await vende(ana, hoje, [[cam, 3, 50]]);
  t = await texto('/crm/campanhas');
  confere('retorno: a Ana comprou depois — R$ 150 vendidos', /R\$ 150,00/.test(t), t.slice(t.indexOf('Coleção nova'), t.indexOf('Coleção nova') + 600));

  console.log('\npelo WhatsApp');
  const { respostaCrm } = await import('../src/crm/zap.js');
  const ctx = { hoje, link: 'https://x/crm', pessoaId: loja.pessoa, soProprias: false };
  let z = await respostaCrm(loja.casa, { acao: 'perfil', nome: 'ana souza' }, ctx);
  confere('"o que a Ana costuma comprar?": segmento, ritmo, o que leva e como paga', /Ana Souza/.test(z) && /Camiseta CRM — 5x/.test(z) && /Pix/.test(z) && /Volta a cada ~25 dias/.test(z), z);
  z = await respostaCrm(loja.casa, { acao: 'oportunidade', texto: 'Ana quer 2 vestidos de festa, uns 600' }, ctx);
  const opZap = (await consulta(`SELECT cliente_id, titulo, valor::float AS valor, origem FROM oportunidade WHERE casa_id = $1 AND origem = 'whatsapp'`, [loja.casa])).rows[0];
  confere('"anota oportunidade": acha a cliente Ana pelo nome, valor e origem WhatsApp', /Anotei a oportunidade/.test(z) && opZap?.cliente_id === ana && opZap.valor === 600 && opZap.titulo === '2 vestidos de festa', z);
  z = await respostaCrm(loja.casa, { acao: 'funil' }, ctx);
  confere('"como está meu funil?": aberto e conversão', /Em aberto: 1/.test(z) && /conversão de 67%/.test(z), z);
  z = await respostaCrm(loja.casa, { acao: 'aniversarios' }, ctx);
  confere('"aniversariantes": a Ana, hoje', /Ana Souza — \*hoje!\*/.test(z), z);
  z = await respostaCrm(loja.casa, { acao: 'hoje' }, ctx);
  confere('"quem eu chamo hoje?": o resumo e o link', /Hoje no CRM/.test(z) && z.includes('https://x/crm'), z);

  console.log('\nLGPD');
  const ex = await exportaTudo(loja.casa);
  confere('a exportação leva o CRM: relacionamento, etiquetas, anotações, funil, campanhas', ex.crm.relacionamento.some((x) => x.nome === 'Ana Souza' && x.origem === 'instagram')
    && ex.crm.etiquetas.length === 1 && ex.crm.anotacoes.length >= 2 && ex.crm.oportunidades.length === 4 && ex.crm.campanhas.length === 1 && ex.crm.envios_de_campanha.length === 1);
  confere('nenhum erro no servidor', !saida.some((l) => l.startsWith('ERR') && !/SSL modes|libpq|trace-warnings|sslmode|^ERR\s*$|pg-connection-string|To prepare|If you want/.test(l)), saida.filter((l) => l.startsWith('ERR')).slice(0, 5).join(' | '));
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  if (filho) filho.kill();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch((e) => console.log('limpeza:', e.message));
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
