/**
 * PDV de ponta a ponta (servidor e banco): um turno inteiro — abrir o caixa,
 * vender por código de barras com pagamento dividido, a mesma venda mandada
 * duas vezes (grava uma), caderneta, falta de estoque, Pix, recibo, sangria,
 * cancelar, fechar às cegas e o relatório Z; e quem não pode.
 */
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { criaProduto } = await import('../src/cadastro.js');
const { iniciaMercadoPagoFalso, TOKEN_FALSO } = await import('./mercadopago-falso.mjs');
// o token da maquininha é cifrado: sem chave no ambiente, uma de teste (o servidor recebe a mesma)
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');
const mpf = await iniciaMercadoPagoFalso(0);

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TELS = ['5534900006601', '5534900006602'];
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const casas = [];
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const cria = async (nome, tel, plano) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, pix_chave, pix_cidade)
      VALUES ($1,$1,'produto',false,false,$2,$3,'loja@pdv.exemplo','Uberlândia') RETURNING id`, [nome, plano, `${Number(hoje.slice(0, 4)) + 1}-12-31`])).rows[0].id;
    await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Lia Dona',$2,'titular',$3,now()) RETURNING id`, [c, tel, VERSAO_TERMOS])).rows[0].id;
    casas.push(c);
    return { casa: c, pessoa: p };
  };
  const loja = await cria('PDV Loja Teste', TELS[0], 'pdv');
  const mei = await cria('PDV Essencial Teste', TELS[1], 'essencial');
  const cam = (await criaProduto(loja.casa, { nome: 'Camiseta PDV', preco: 50, custo: 20, estoque: 10, estoque_minimo: 2, codigo_barras: '7891000000014' })).produto;
  const bone = (await criaProduto(loja.casa, { nome: 'Boné PDV', preco: 30, custo: 10, estoque: 1, estoque_minimo: 0 })).produto;
  await consulta(`INSERT INTO cliente (casa_id, nome, telefone) VALUES ($1, 'Dona Maria', '34999990000')`, [loja.casa]);
  const maria = (await consulta(`SELECT id FROM cliente WHERE casa_id = $1 AND nome = 'Dona Maria'`, [loja.casa])).rows[0].id;

  const PORTA = 8195, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '', MERCADOPAGO_API: mpf.url, TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-pdv' },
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
  const pega = (c, s = L) => fetch(BASE + c, { headers: { cookie: s.ck }, redirect: 'manual' });
  const posta = (c, dados, s = L) => fetch(BASE + c, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: s.ck }, body: new URLSearchParams(dados).toString() });
  const vende = (corpo, s = L, form = s.form) => fetch(`${BASE}/pdv/venda`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-form': form, origin: BASE, cookie: s.ck }, body: JSON.stringify(corpo) });

  console.log('\nabrir o caixa');
  let r = await pega('/pdv');
  let t = await r.text();
  confere('sem caixa aberto: a tela de abrir, com o fundo de troco', r.status === 200 && /Abrir o caixa/.test(t) && /name="fundo"/.test(t));
  r = await posta('/pdv/abrir', { form: L.form, operador: 'Lia', fundo: '100,00' });
  confere('abre: volta para o PDV', r.status === 303 && r.headers.get('location') === '/pdv');
  r = await pega('/pdv');
  t = await r.text();
  confere('a tela de venda: caixa nº 1, catálogo com o código de barras, CSP só para o próprio servidor', /Caixa nº 1/.test(t) && t.includes('"cb":"7891000000014"')
    && /connect-src 'self'/.test(r.headers.get('content-security-policy') ?? '') && !/connect-src 'none'/.test(r.headers.get('content-security-policy') ?? ''));
  const sess = (await consulta('SELECT id FROM caixa_sessao WHERE casa_id = $1 AND fechado_em IS NULL', [loja.casa])).rows[0].id;

  console.log('\nvender');
  r = await vende({ itens: [{ produtoId: cam.id, quantidade: 2, preco: 50 }] , pagamentos: [{ forma: 'pix', valor: 100 }] }, L, 'errado');
  confere('sem o token no cabeçalho: 403', r.status === 403);
  const envio = randomUUID();
  const corpo = { envio, itens: [{ produtoId: cam.id, quantidade: 2, preco: 50 }, { descricao: 'Embrulho presente', quantidade: 1, preco: 5 }], desconto: 5,
    pagamentos: [{ forma: 'dinheiro', valor: 40, recebido: 50 }, { forma: 'pix', valor: 60 }] };
  r = await vende(corpo);
  let j = await r.json();
  confere('venda com desconto, item avulso e dinheiro + Pix', r.status === 200 && j.ok && j.total === 100 && j.troco === 10, JSON.stringify(j));
  const v1 = j.vendaId;
  const repetida = await (await vende(corpo)).json();
  confere('a MESMA venda de novo (fila sem internet / clique duplo): devolve a mesma, não grava outra', repetida.repetida === true && repetida.vendaId === v1
    && Number((await consulta('SELECT count(*) FROM venda WHERE casa_id = $1', [loja.casa])).rows[0].count) === 1);
  confere('estoque baixou uma vez só (10 → 8)', Number((await consulta('SELECT estoque FROM produto WHERE id = $1', [cam.id])).rows[0].estoque) === 8);
  const pags = (await consulta('SELECT forma, valor::float, recebido::float, troco::float FROM venda_pagamento WHERE venda_id = $1 ORDER BY forma', [v1])).rows;
  confere('formas gravadas: dinheiro (recebido 50, troco 10) e Pix', pags.length === 2 && pags[0].forma === 'dinheiro' && pags[0].troco === 10 && pags[0].recebido === 50);
  const movs = (await consulta(`SELECT situacao, valor::float FROM movimento WHERE venda_id = $1`, [v1])).rows;
  confere('o dinheiro entrou no caixa (um lançamento por forma, já baixado)', movs.length === 2 && movs.every((m) => m.situacao === 'baixado'));
  const itens = (await consulta('SELECT descricao, desconto::float FROM venda_item WHERE venda_id = $1 ORDER BY descricao', [v1])).rows;
  confere('o desconto se reparte pelos itens (fecha com o total)', Math.abs(itens.reduce((s, i) => s + i.desconto, 0) - 5) < 0.001);

  r = await vende({ envio: randomUUID(), itens: [{ produtoId: bone.id, quantidade: 1, preco: 30 }], pagamentos: [{ forma: 'caderneta', valor: 30 }] });
  j = await r.json();
  confere('caderneta sem cliente: recusa', r.status === 422 && /cliente/.test(j.erro));
  r = await vende({ envio: randomUUID(), itens: [{ produtoId: bone.id, quantidade: 1, preco: 30 }], pagamentos: [{ forma: 'caderneta', valor: 30 }], cliente: { id: maria }, vencimento: '2026-12-10' });
  j = await r.json();
  const caderneta = (await consulta(`SELECT situacao, data_caixa::text AS venc, cliente_id FROM movimento WHERE venda_id = $1`, [j.vendaId])).rows[0];
  confere('na caderneta da Dona Maria: conta a receber com o vencimento', j.ok && caderneta?.situacao === 'pendente' && caderneta.venc === '2026-12-10' && caderneta.cliente_id === maria);
  r = await vende({ envio: randomUUID(), itens: [{ produtoId: bone.id, quantidade: 1, preco: 30 }], pagamentos: [{ forma: 'debito', valor: 30 }] });
  j = await r.json();
  confere('sem estoque (o boné acabou): recusa e não grava nada', r.status === 422 && /estoque/i.test(j.erro) && Number((await consulta('SELECT count(*) FROM venda WHERE casa_id = $1', [loja.casa])).rows[0].count) === 2);

  console.log('\nPix e recibo');
  j = await (await fetch(`${BASE}/pdv/pix?valor=59.90`, { headers: { cookie: L.ck } })).json();
  confere('Pix com o valor, da chave da empresa', j.ok && /5405\d*59\.90|540559\.90/.test(j.payload) && j.payload.includes('loja@pdv.exemplo') && j.svg.startsWith('<svg'));
  t = await (await pega(`/pdv/recibo/${v1}`)).text();
  confere('recibo: itens, desconto, total, formas, troco e "não é documento fiscal"', /Camiseta PDV/.test(t) && /Desconto/.test(t) && /R\$ 100,00/.test(t) && /Troco/.test(t) && /Não é documento fiscal/.test(t) && /wa\.me/.test(t));

  console.log('\nmaquininha, devolução e vale-troca');
  const { definePin, aprovacao, liquidaRecebiveis } = await import('../src/pdv/config.js');
  const calca = (await criaProduto(loja.casa, { nome: 'Calça PDV', preco: 100, custo: 40, estoque: 5, estoque_minimo: 0 })).produto;
  r = await vende({ envio: randomUUID(), itens: [{ produtoId: calca.id, quantidade: 1, preco: 100 }], pagamentos: [{ forma: 'credito', valor: 100, parcelas: 2, bandeira: 'visa', autorizacao: 'AUT77' }], cliente: { id: maria } });
  j = await r.json();
  confere('crédito 2x na Visa: vende', r.status === 200 && j.ok, JSON.stringify(j));
  const vCard = j.vendaId;
  const pg = (await consulta('SELECT bandeira, autorizacao, taxa::float AS taxa FROM venda_pagamento WHERE venda_id = $1', [vCard])).rows[0];
  confere('o pagamento guarda bandeira, autorização e a taxa', pg?.bandeira === 'visa' && pg.autorizacao === 'AUT77' && pg.taxa > 0, JSON.stringify(pg));
  const rec = (await consulta(`SELECT m.tipo, m.categoria, m.valor::float AS valor, m.situacao FROM movimento m JOIN carteira c ON c.id = m.carteira_id
     WHERE m.casa_id = $1 AND c.papel = 'maquininha' AND m.auto_liquida AND m.cancelado_em IS NULL ORDER BY m.data_caixa, m.tipo`, [loja.casa])).rows;
  confere('na conta da maquininha: dois recebíveis a cair e as taxas, pendentes', rec.filter((x) => x.tipo === 'entrada').length === 2
    && rec.some((x) => x.categoria === 'taxas_cartao') && rec.every((x) => x.situacao === 'pendente'), JSON.stringify(rec));
  confere('cartão com cliente: quem deve as parcelas é a operadora, não a Dona Maria',
    Number((await consulta(`SELECT count(*) FROM movimento WHERE venda_id = $1 AND auto_liquida AND cliente_id IS NOT NULL`, [vCard])).rows[0].count) === 0
    && (await consulta('SELECT cliente_id FROM venda WHERE id = $1', [vCard])).rows[0].cliente_id === maria);
  confere('quando cai, dá baixa sozinho', (await liquidaRecebiveis('2099-12-31', loja.casa)) >= 3);

  r = await pega(`/pdv/devolucao?venda=${vCard}`);
  t = await r.text();
  const item = (await consulta('SELECT id FROM venda_item WHERE venda_id = $1', [vCard])).rows[0].id;
  confere('a tela da devolução mostra a venda', r.status === 200 && t.includes('Calça PDV'));
  r = await posta('/pdv/devolucao', { form: L.form, venda: vCard, [`q_${item}`]: '1', reembolso: 'vale', motivo: 'tamanho' });
  confere('devolve em vale-troca', r.status === 303 && /\/pdv\/devolucao\/[0-9a-f-]{36}/.test(r.headers.get('location') ?? ''), await r.text().catch(() => ''));
  confere('a calça voltou para o estoque (4 → 5)', Number((await consulta('SELECT estoque FROM produto WHERE id = $1', [calca.id])).rows[0].estoque) === 5);
  const vale = (await consulta('SELECT codigo, saldo::float AS saldo FROM vale WHERE casa_id = $1', [loja.casa])).rows[0];
  confere('o vale nasce com R$ 100', vale?.saldo === 100 && /^[A-Z0-9]{8}$/.test(vale.codigo));
  r = await pega(`/pdv/vale?codigo=${vale.codigo}`);
  j = await r.json();
  confere('o PDV acha o vale pelo código', j.ok && j.saldo === 100);
  r = await vende({ envio: randomUUID(), itens: [{ produtoId: calca.id, quantidade: 1, preco: 100 }], pagamentos: [{ forma: 'vale', valor: 60, vale: vale.codigo }, { forma: 'pix', valor: 40 }] });
  j = await r.json();
  confere('paga parte com o vale', r.status === 200 && j.ok, JSON.stringify(j));
  confere('o vale fica com R$ 40', (await consulta('SELECT saldo::float AS s FROM vale WHERE codigo = $1 AND casa_id = $2', [vale.codigo, loja.casa])).rows[0].s === 40);
  r = await vende({ envio: randomUUID(), itens: [{ produtoId: calca.id, quantidade: 1, preco: 100 }], pagamentos: [{ forma: 'vale', valor: 100, vale: vale.codigo }] });
  confere('vale não paga mais do que tem', r.status === 422);

  const vendedor = { perfil: 'vendedor', titular: false };
  confere('sem PIN criado: o vendedor não dá desconto grande', !!(await aprovacao(loja.casa, vendedor, { acao: 'desconto' })).erro);
  confere('PIN fraco é recusado', !!(await definePin(loja.casa, '12')).erro);
  await definePin(loja.casa, '4826');
  confere('com PIN: pede, recusa o errado e aceita o certo',
    (await aprovacao(loja.casa, vendedor, { acao: 'cancelar' })).precisa
    && (await aprovacao(loja.casa, vendedor, { acao: 'cancelar', pin: '1111' })).errado
    && (await aprovacao(loja.casa, vendedor, { acao: 'cancelar', pin: '4826' })).ok);

  console.log('\nsangria, cancelamento e fechamento');
  r = await posta('/pdv/movimento', { form: L.form, tipo: 'sangria', valor: '1000' });
  t = await r.text();
  confere('sangria maior que a gaveta: recusa', /Não há tudo isso na gaveta/.test(t));
  r = await posta('/pdv/movimento', { form: L.form, tipo: 'sangria', valor: '50', motivo: 'cofre' });
  confere('sangria de R$ 50', /Sangria registrada/.test(await r.text()));
  r = await posta(`/pdv/vendas/${v1}/cancelar`, { form: L.form });
  confere('cancelar a venda do turno: volta o estoque (8 → 10)', r.status === 303 && /feito=cancelada/.test(r.headers.get('location'))
    && Number((await consulta('SELECT estoque FROM produto WHERE id = $1', [cam.id])).rows[0].estoque) === 10);
  confere('fica registrado no caixa', (await consulta(`SELECT count(*)::int n FROM caixa_operacao WHERE sessao_id = $1 AND tipo = 'cancelamento'`, [sess])).rows[0].n === 1);
  t = await (await pega('/pdv/fechar')).text();
  confere('fechamento cego: pede o contado sem mostrar o esperado', /name="dinheiro"/.test(t) && !/esperado na gaveta/i.test(t));
  // esperado: fundo 100 + dinheiro 0 (a venda em dinheiro foi cancelada) − sangria 50 = 50; contado 45 → falta 5
  r = await posta('/pdv/fechar', { form: L.form, dinheiro: '45,00', pix: '', observacao: 'conferido' });
  t = await r.text();
  confere('relatório Z: esperado R$ 50,00, contado R$ 45,00, faltou R$ 5,00', /Relatório de fechamento/.test(t) && /R\$ 50,00/.test(t) && /Faltou R\$ 5,00/.test(t), t.slice(t.indexOf('Dinheiro esperado') - 50, t.indexOf('Dinheiro esperado') + 400));
  const fechado = (await consulta('SELECT fechado_em, diferenca::float FROM caixa_sessao WHERE id = $1', [sess])).rows[0];
  confere('caixa fechado com a diferença gravada', !!fechado.fechado_em && fechado.diferenca === -5);
  r = await vende({ envio: randomUUID(), itens: [{ produtoId: cam.id, quantidade: 1, preco: 50 }], pagamentos: [{ forma: 'pix', valor: 50 }] });
  confere('com o caixa fechado, não vende (409)', r.status === 409);
  const avisoCaixa = (await consulta(`SELECT texto, importante, whatsapp FROM aviso WHERE casa_id = $1 AND tipo = 'caixa_fechado' ORDER BY criado_em DESC LIMIT 1`, [loja.casa])).rows[0];
  confere('o resumo do fechamento fica nos avisos do painel', /Caixa 1 fechado/.test(avisoCaixa?.texto ?? '') && /Faltou R\$ 5,00/.test(avisoCaixa.texto));
  confere('diferença pequena (R$ 5): não gasta mensagem no WhatsApp', avisoCaixa && !avisoCaixa.importante && !avisoCaixa.whatsapp
    && !saida.some((l) => l.startsWith('META>') && /Caixa 1 fechado/.test(l)));

  console.log('\nmaquininha integrada (Mercado Pago falso) e Pix com confirmação');
  r = await posta('/pdv/abrir', { form: L.form, operador: 'Lia', fundo: '0' });
  const sess2 = (await consulta('SELECT id FROM caixa_sessao WHERE casa_id = $1 AND fechado_em IS NULL', [loja.casa])).rows[0]?.id;
  confere('abre outro caixa', !!sess2);
  r = await posta('/pdv/config', { form: L.form, acao: 'maquininha', provedor: 'mercadopago', token: TOKEN_FALSO, device: 'MAQ-1', pix_email: 'loja@pdv.exemplo' });
  t = await r.text();
  const cfgMq = (await consulta(`SELECT pdv_config->'maquininha' AS m FROM casa WHERE id = $1`, [loja.casa])).rows[0].m;
  confere('salva: token cifrado (nunca em claro), maquininha no modo PDV', /Maquininha salva/.test(t) && /modo PDV/.test(t) && cfgMq.token?.dado && !JSON.stringify(cfgMq).includes(TOKEN_FALSO)
    && !t.includes(TOKEN_FALSO) && mpf.dispositivos.get('MAQ-1').operating_mode === 'PDV', t.match(/class="aviso"[^<]*</g));
  t = await (await pega('/pdv')).text();
  confere('a tela de venda sabe que o cartão e o Pix estão integrados', /"cartao":true,"pix":true/.test(t) && /Cobrar em outra maquininha|cobrar em outra maquininha/.test(t));
  const tenis = (await criaProduto(loja.casa, { nome: 'Tênis PDV', preco: 200, custo: 80, estoque: 10, estoque_minimo: 0 })).produto;
  const pj = (c, corpo) => fetch(BASE + c, { method: 'POST', headers: { 'content-type': 'application/json', 'x-form': L.form, origin: BASE, cookie: L.ck }, body: JSON.stringify(corpo) });
  const estado = async (id) => (await pega(`/pdv/maquininha/${id}`)).json();
  r = await pj('/pdv/maquininha', { forma: 'credito', valor: 200, parcelas: 3 });
  j = await r.json();
  const intencao = [...mpf.intencoes.values()].pop();
  confere('crédito 3x vai para a maquininha: R$ 200 em centavos, parcelado, com a referência', j.ok && j.estado === 'aguardando' && intencao.amount === 20000
    && intencao.payment.type === 'credit_card' && intencao.payment.installments === 3 && intencao.additional_info.external_reference === `ZC-${j.id}`, JSON.stringify(j));
  const cob1 = j.id;
  confere('enquanto o cliente não passa o cartão: aguardando, com a instrução', (await estado(cob1)).estado === 'aguardando');
  r = await vende({ envio: randomUUID(), itens: [{ produtoId: tenis.id, quantidade: 1, preco: 200 }], pagamentos: [{ forma: 'credito', valor: 200, parcelas: 3, cobranca: cob1 }] });
  confere('vender com a cobrança ainda não aprovada: recusa', r.status === 422 && /não foi aprovada/.test((await r.json()).erro));
  mpf.passa(intencao.id, { bandeira: 'visa' });
  const ap = await estado(cob1);
  confere('passou o cartão: aprovado, Visa, autorização e final do cartão', ap.estado === 'aprovado' && ap.bandeira === 'visa' && /^\d+$/.test(ap.autorizacao ?? '') && ap.final === '1234', JSON.stringify(ap));
  r = await vende({ envio: randomUUID(), itens: [{ produtoId: tenis.id, quantidade: 1, preco: 150 }], pagamentos: [{ forma: 'credito', valor: 150, cobranca: cob1 }] });
  confere('valor diferente do aprovado: recusa', r.status === 422 && /não bate/.test((await r.json()).erro));
  r = await vende({ envio: randomUUID(), itens: [{ produtoId: tenis.id, quantidade: 1, preco: 200 }], pagamentos: [{ forma: 'credito', valor: 200, parcelas: 1, bandeira: 'elo', cobranca: cob1 }] });
  j = await r.json();
  const vCred = j.vendaId;
  const vp = (await consulta('SELECT bandeira, autorizacao, parcelas, cobranca_id FROM venda_pagamento WHERE venda_id = $1', [vCred])).rows[0];
  confere('vende: bandeira, autorização e parcelas são as da maquininha (não as da tela)', j.ok && vp?.bandeira === 'visa' && vp.autorizacao === ap.autorizacao && vp.parcelas === 3 && vp.cobranca_id === cob1, JSON.stringify(vp));
  r = await vende({ envio: randomUUID(), itens: [{ produtoId: tenis.id, quantidade: 1, preco: 200 }], pagamentos: [{ forma: 'credito', valor: 200, cobranca: cob1 }] });
  confere('a mesma aprovação não paga outra venda', r.status === 422 && /já pagou outra venda/.test((await r.json()).erro));
  // recusado e cancelado
  j = await (await pj('/pdv/maquininha', { forma: 'debito', valor: 50 })).json();
  mpf.passa([...mpf.intencoes.values()].pop().id, { recusa: true });
  const rec2 = await estado(j.id);
  confere('cartão recusado: o motivo em português', rec2.estado === 'recusado' && /limite insuficiente/.test(rec2.motivo), JSON.stringify(rec2));
  j = await (await pj('/pdv/maquininha', { forma: 'debito', valor: 30 })).json();
  r = await pj(`/pdv/maquininha/${j.id}/cancelar`, {});
  confere('cancelar a cobrança: cancela na maquininha', (await r.json()).ok && [...mpf.intencoes.values()].pop().state === 'CANCELED' && (await estado(j.id)).estado === 'cancelado');
  // Pix dinâmico
  j = await (await pj('/pdv/maquininha', { forma: 'pix', valor: 40 })).json();
  const pixPg = [...mpf.pagamentos.values()].pop();
  confere('Pix: QR do Mercado Pago (copia e cola e o desenho), com chave de idempotência', j.ok && j.pix?.copia?.startsWith('000201') && /<svg/.test(j.pix.svg)
    && mpf.pedidos.some((p) => p.caminho === '/v1/payments' && p.cabecalhos['x-idempotency-key'] === j.id && p.corpo.payer.email === 'loja@pdv.exemplo'));
  confere('Pix ainda não pago: aguardando', (await estado(j.id)).estado === 'aguardando');
  mpf.pagaPix(pixPg.id);
  confere('Pix pago: aprovado sozinho', (await estado(j.id)).estado === 'aprovado');
  r = await vende({ envio: randomUUID(), itens: [{ descricao: 'Meia', quantidade: 1, preco: 40 }], pagamentos: [{ forma: 'pix', valor: 40, cobranca: j.id }] });
  confere('vende no Pix confirmado', r.status === 200 && (await r.json()).ok);
  // cancelar a venda paga na maquininha: estorno pelo provedor
  r = await posta(`/pdv/vendas/${vCred}/cancelar`, { form: L.form });
  const pgCred = mpf.pagamentos.get(String((await consulta('SELECT pagamento_ext FROM pdv_cobranca WHERE id = $1', [cob1])).rows[0].pagamento_ext));
  confere('cancelar a venda estorna no cartão (Mercado Pago) e marca a cobrança', /feito=estornada/.test(r.headers.get('location') ?? '') && pgCred?.status === 'refunded'
    && (await consulta('SELECT estado FROM pdv_cobranca WHERE id = $1', [cob1])).rows[0].estado === 'estornado', r.headers.get('location'));
  // maquininha simulada (treino): ,13 é recusado
  await posta('/pdv/config', { form: L.form, acao: 'maquininha', provedor: 'simulada' });
  j = await (await pj('/pdv/maquininha', { forma: 'debito', valor: 10.13 })).json();
  await new Promise((ok) => setTimeout(ok, 3200));
  confere('simulada: aprova em 3 s; valor terminado em ,13 é recusado', (await estado(j.id)).estado === 'recusado');

  console.log('\nimpressão automática e gaveta');
  r = await pega('/pdv');
  const cspTela = r.headers.get('content-security-policy') ?? '';
  confere('tela do PDV: fala com o Zappy Agente (só 127.0.0.1/localhost) e abre o cupom num quadro', /connect-src 'self' http:\/\/127\.0\.0\.1:17890 http:\/\/localhost:17890/.test(cspTela) && /frame-src 'self'/.test(cspTela), cspTela);
  t = await r.text();
  confere('a tela leva a regra de impressão e o botão de abrir a gaveta', /"impressao":\{"modo":"automatica"/.test(t) && /id="abre-gaveta"/.test(t) && /"agente":17890/.test(t));
  // venda nova em dinheiro com troco (a primeira foi cancelada lá em cima)
  const vc = (await (await vende({ envio: randomUUID(), itens: [{ produtoId: cam.id, quantidade: 1, preco: 50 }], pagamentos: [{ forma: 'dinheiro', valor: 50, recebido: 60 }] })).json()).vendaId;
  r = await pega(`/pdv/cupom/${vc}?auto=1`);
  t = await r.text();
  confere('cupom da venda (sem NFC-e: recibo), imprime sozinho, pode abrir num quadro do próprio site', r.status === 200 && /NÃO É DOCUMENTO FISCAL/.test(t) && /window\.print/.test(t)
    && /frame-ancestors 'self'/.test(r.headers.get('content-security-policy') ?? '') && /Troco R\$/.test(t), `${r.status} ${t.slice(0, 200)} ${saida.filter((l) => /ERR|erro/i.test(l)).slice(-3).join(' | ')}`);
  j = await (await pega(`/pdv/cupom/${vc}/escpos`)).json();
  const bytes = Buffer.from(j.dados, 'base64');
  confere('ESC/POS da venda com dinheiro: gaveta abre (pulso) e corta', j.tipo === 'recibo' && j.gaveta === true && bytes[0] === 0x1b && bytes.indexOf(Buffer.from([0x1b, 0x70, 0, 25, 250])) > 0 && bytes.indexOf(Buffer.from([0x1d, 0x56])) > 0);
  const soPix = await (await vende({ envio: randomUUID(), itens: [{ produtoId: cam.id, quantidade: 1, preco: 50 }], pagamentos: [{ forma: 'pix', valor: 50 }] })).json();
  j = await (await pega(`/pdv/cupom/${soPix.vendaId}/escpos`)).json();
  confere('venda só no Pix: a gaveta NÃO abre', soPix.dinheiro === false && j.gaveta === false && Buffer.from(j.dados, 'base64').indexOf(Buffer.from([0x1b, 0x70])) < 0);
  r = await fetch(`${BASE}/pdv/gaveta`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-form': L.form, origin: BASE, cookie: L.ck }, body: JSON.stringify({ motivo: 'troco' }) });
  j = await r.json();
  const aud = (await consulta(`SELECT acao, depois FROM auditoria WHERE casa_id = $1 AND entidade = 'gaveta' ORDER BY criado_em DESC LIMIT 1`, [loja.casa])).rows[0];
  confere('abrir a gaveta sem venda: fica na auditoria (motivo e caixa)', j.ok && aud?.acao === 'abriu' && aud.depois.motivo === 'troco' && aud.depois.caixa >= 1, JSON.stringify(aud));
  r = await pega('/pdv/impressora');
  t = await r.text();
  confere('página Impressora e gaveta: agente, navegador (atalho do Chrome) e configuração', /Zappy Agente/.test(t) && /--kiosk-printing/.test(t) && /name="imp_modo"/.test(t));
  r = await posta('/pdv/impressora', { form: L.form, imp_modo: 'perguntar', imp_vias: '2', imp_largura: '58', imp_gaveta: 'sempre', imp_qr: 'texto', limite_gaveta: '50,00' });
  const cfgImp = (await consulta('SELECT pdv_config FROM casa WHERE id = $1', [loja.casa])).rows[0].pdv_config;
  confere('salvar a impressão (dono): modo, vias, papel, gaveta, QR e limite da sangria', r.status === 200 && cfgImp.impressao.modo === 'perguntar' && cfgImp.impressao.vias === 2
    && cfgImp.impressao.largura === 58 && cfgImp.impressao.gaveta === 'sempre' && cfgImp.impressao.qrNativo === false && cfgImp.limiteGaveta === 50, JSON.stringify(cfgImp));
  j = await (await vende({ envio: randomUUID(), itens: [{ produtoId: cam.id, quantidade: 1, preco: 50 }], pagamentos: [{ forma: 'dinheiro', valor: 50, recebido: 50 }] })).json();
  confere('gaveta acima do limite (R$ 50): a venda volta com o alerta de sangria', j.ok && j.alertaSangria && j.alertaSangria.limite === 50 && j.alertaSangria.naGaveta > 50, JSON.stringify(j.alertaSangria));
  console.log('\nabrir sem internet (service worker)');
  r = await fetch(`${BASE}/pdv/sw.js`);
  t = await r.text();
  confere('o service worker sai sem login, com escopo /pdv, e só guarda a tela /pdv', r.status === 200 && /javascript/.test(r.headers.get('content-type') ?? '') && r.headers.get('service-worker-allowed') === '/pdv'
    && /caches\.open/.test(t) && /u\.pathname !== '\/pdv'/.test(t) && /r\.redirected/.test(t));
  confere('a tela do PDV permite o service worker (worker-src) e o registra', /worker-src 'self'/.test(cspTela) && /serviceWorker\.register\('\/pdv\/sw\.js'/.test((await (await pega('/pdv')).text())));
  r = await pega('/pdv/agente/instalar.ps1');
  confere('o instalador do agente baixa do próprio PDV', r.status === 200 && /attachment/.test(r.headers.get('content-disposition') ?? '') && /Register-ScheduledTask/.test(await r.text()));

  console.log('\nplano');
  const E = await sessao(mei);
  t = await (await pega('/pdv', E)).text();
  confere('Essencial: a tela do recurso trancado, com o plano que tem', !/Abrir o caixa/.test(t) && /PDV/.test(t) && /Empresa\+ PDV/.test(t));
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  if (filho) filho.kill();
  await mpf.fecha();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch((e) => console.log('limpeza:', e.message));
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
