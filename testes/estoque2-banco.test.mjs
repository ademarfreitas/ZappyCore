/**
 * Estoque e compras de ponta a ponta (banco, e o servidor para a nota de
 * compra e a devolução):
 *
 *   · depósitos: a venda do PDV baixa PELO ID e do depósito do caixa;
 *     transferência entre depósitos leva o lote;
 *   · lote e validade: a venda consome o que vence primeiro (o vencido fica),
 *     o cancelamento devolve ao lote, os alertas de 30 dias e de vencidos;
 *   · grade: SKU, código e preço da variação; o PDV vende a variação; o
 *     relatório soma o modelo;
 *   · transferência entre lojas: em trânsito conta no grupo e na sugestão,
 *     o recebimento leva custo e lote;
 *   · pedido de compra: estados válidos, a sugestão desconta o pedido aberto;
 *   · nota × pedido × recebimento: divergências, só entra o que chegou, o
 *     pedido anda; o XML fica no servidor (hash); o custo não se edita sem
 *     permissão; frete rateado; lote da nota;
 *   · devolução ao fornecedor: crédito (que abate da próxima nota) ou conta a receber.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { nfeAmostra } from './nfe-amostra.mjs';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { criaDeposito, depositosDaCasa, desativaDeposito, transfereEntreDepositos, estoquePorDeposito } = await import('../src/deposito.js');
const { entradaComLote, alertasDeValidade } = await import('../src/lote.js');
const { abreCaixa } = await import('../src/pdv/caixa.js');
const { vendePdv, cancelaVendaPdv, catalogoPdv } = await import('../src/pdv/venda.js');
const { validaGrade, criaGrade, editaVariacao, entradaNaGrade } = await import('../src/grade.js');
const { relEstoque } = await import('../src/relatorios.js');
const { enviaTransferencia, recebeTransferencia, estoqueDasLojas } = await import('../src/transferencia.js');
const { sugestoes, criaPedido, mudaSituacao, pedidoDaCasa } = await import('../src/reposicao.js');
const { criaDevolucao, validaDevolucao } = await import('../src/compras/devolucao.js');
const { atualizaTarefas } = await import('../src/tarefas.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TELS = ['5534900008851', '5534900008852', '5534900008853', '5534900008854'];
const hoje = new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' });
const dias = (n) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const casas = [];
let filho = null;
const um = async (sql, p) => (await consulta(sql, p)).rows[0];
const lote = async (produto, nome, deposito = null) => Number((await um(`SELECT COALESCE(sum(quantidade), 0)::float AS q FROM estoque_lote WHERE produto_id = $1 AND lote = $2 AND deposito_id IS NOT DISTINCT FROM $3`, [produto, nome, deposito])).q);
const estoque = async (produto) => Number((await um('SELECT estoque::float AS e FROM produto WHERE id = $1', [produto])).e);
const produto = async (casa, nome, extra = {}) => (await um(
  `INSERT INTO produto (casa_id, nome, chave, tipo, preco, custo, estoque, estoque_minimo, codigo_barras, fornecedor_id) VALUES ($1, $2, $3, 'produto', $4, $5, $6, $7, $8, $9) RETURNING id`,
  [casa, nome, nome.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, ''), extra.preco ?? 10, extra.custo ?? 0, extra.estoque ?? 0, extra.minimo ?? null, extra.cb ?? null, extra.fornecedor ?? null])).id;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const cria = async (nome, tel, matriz = null) => {
    const c = (await um(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, cnpj, matriz_id)
      VALUES ($1,$1,'produto',false,false,'empresa',$2,'11222333000181',$3) RETURNING id`, [nome, `${Number(hoje.slice(0, 4)) + 1}-12-31`, matriz])).id;
    await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
    const p = (await um(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dona Estoque',$2,'titular',$3,now()) RETURNING id`, [c, tel, VERSAO_TERMOS])).id;
    casas.push(c);
    return { casa: c, pessoa: p };
  };
  const A = await cria('Estoque2 Loja', TELS[0]);
  const F = await cria('Estoque2 Filial', TELS[1], A.casa);
  casas.reverse(); // a filial sai antes da matriz na limpeza

  // ------------------------------------------------------------------ depósitos e lotes
  console.log('\ndepósitos e lote/validade');
  const leite = await produto(A.casa, 'Leite Integral', { preco: 6, custo: 3 });
  const leiteZero = await produto(A.casa, 'Leite Integral Zero', { preco: 7, custo: 4, estoque: 50 });
  const dep = await criaDeposito(A.casa, 'Fundos');
  const deps = await depositosDaCasa(A.casa);
  confere('o primeiro depósito extra cria o principal junto ("Loja" + "Fundos")', dep.ok && deps.length === 2 && deps[0].principal && deps[0].nome === 'Loja', JSON.stringify(deps));
  await entradaComLote(A.casa, { produtoId: leite, quantidade: '10', lote: 'L-NOV', validade: dias(20), custo: '3,00' });
  await entradaComLote(A.casa, { produtoId: leite, quantidade: '10', lote: 'L-DEZ', validade: dias(60) });
  await entradaComLote(A.casa, { produtoId: leite, quantidade: '5', lote: 'L-VENC', validade: dias(-5) });
  const e4 = await entradaComLote(A.casa, { produtoId: leite, quantidade: '8', lote: 'L-FUN', validade: dias(90), depositoId: dep.id });
  const pd = await estoquePorDeposito(A.casa);
  const lin = pd.linhas.find((l) => l.id === leite);
  confere('entradas com lote: total 33, Loja 25, Fundos 8, controla lote ligado', e4.ok && lin.estoque === 33 && lin.em[deps[0].id] === 25 && lin.em[dep.id] === 8
    && (await um('SELECT controla_lote FROM produto WHERE id = $1', [leite])).controla_lote, JSON.stringify(lin));
  const al = await alertasDeValidade(A.casa, hoje);
  confere('alertas: 1 vencido com saldo (5 × R$ 3 = R$ 15) e 1 vencendo em 30 dias (L-NOV)', al.total.vencidos === 1 && al.vencidos[0].lote === 'L-VENC' && al.total.valorVencido === 15
    && al.total.vencendo === 1 && al.vencendo[0].lote === 'L-NOV', JSON.stringify(al.total));
  await atualizaTarefas(A.casa, hoje);
  const tv = (await consulta(`SELECT titulo, nivel, link FROM tarefa WHERE casa_id = $1 AND origem = 'validade' ORDER BY nivel DESC`, [A.casa])).rows;
  confere('viram tarefas: vencido (vermelho) e vencendo (âmbar), com link para os lotes', tv.length === 2 && tv.some((t) => t.nivel === 'vermelho' && /vencido/.test(t.titulo)) && tv.every((t) => t.link === '/estoque/lotes'), JSON.stringify(tv));

  const cx = await abreCaixa(A.casa, { pessoaId: A.pessoa, operador: 'Ana', fundo: 0 });
  const v1 = await vendePdv(A.casa, { itens: [{ produtoId: leite, descricao: 'Leite Integral', quantidade: 12, preco: 6 }], pagamentos: [{ forma: 'dinheiro', valor: 72, recebido: 72 }] }, { hoje, sessaoId: cx.id });
  confere('venda de 12 pelo id: sai L-NOV (10) e L-DEZ (2); o vencido fica', v1.ok && await lote(leite, 'L-NOV') === 0 && await lote(leite, 'L-DEZ') === 8 && await lote(leite, 'L-VENC') === 5, JSON.stringify(v1));
  confere('o produto de nome parecido não foi tocado (baixa pelo id)', await estoque(leiteZero) === 50 && await estoque(leite) === 21);
  const outraPessoa = (await um(`INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,'Bia',$2,'adulto') RETURNING id`, [A.casa, TELS[2]])).id;
  const cx2 = await abreCaixa(A.casa, { pessoaId: outraPessoa, operador: 'Bia', fundo: 0, depositoId: dep.id });
  const v2 = await vendePdv(A.casa, { itens: [{ produtoId: leite, descricao: 'Leite', quantidade: 9, preco: 6 }], pagamentos: [{ forma: 'dinheiro', valor: 54, recebido: 54 }] }, { hoje, sessaoId: cx2.id });
  confere('caixa dos Fundos: 9 não passa (o depósito tem 8, mesmo a empresa tendo 21)', !v2.ok && /tem 8/.test(v2.erro ?? ''), JSON.stringify(v2));
  const v3 = await vendePdv(A.casa, { itens: [{ produtoId: leite, descricao: 'Leite', quantidade: 3, preco: 6 }], pagamentos: [{ forma: 'dinheiro', valor: 18, recebido: 18 }] }, { hoje, sessaoId: cx2.id });
  const pd2 = (await estoquePorDeposito(A.casa)).linhas.find((l) => l.id === leite);
  confere('3 vendidos nos Fundos: Fundos 5 (lote L-FUN 5), Loja continua 13', v3.ok && pd2.em[dep.id] === 5 && pd2.em[deps[0].id] === 13 && await lote(leite, 'L-FUN', dep.id) === 5, JSON.stringify(pd2.em));
  const canc = await cancelaVendaPdv(A.casa, v1.vendaId);
  confere('cancelar a venda devolve aos lotes de onde saiu (L-NOV 10, L-DEZ 10)', canc.ok && await lote(leite, 'L-NOV') === 10 && await lote(leite, 'L-DEZ') === 10 && await estoque(leite) === 30, JSON.stringify(canc));
  const tr = await transfereEntreDepositos(A.casa, { produtoId: leite, de: null, para: dep.id, quantidade: '4', hoje });
  confere('transferir 4 da Loja para os Fundos: leva o lote que vence primeiro (L-NOV), o total não muda', tr.ok && await lote(leite, 'L-NOV') === 6 && await lote(leite, 'L-NOV', dep.id) === 4 && await estoque(leite) === 30);
  confere('depósito com mercadoria não se desativa', /ainda tem mercadoria/.test((await desativaDeposito(A.casa, dep.id)).erro ?? ''));

  // ------------------------------------------------------------------ grade
  console.log('\ngrade');
  const g = await criaGrade(A.casa, validaGrade({ nome: 'Camisa Polo', preco: '80', custo: '30', eixo1_nome: 'Tamanho', eixo1_valores: 'M, GG', eixo2_nome: 'Cor', eixo2_valores: 'Azul', codigos: '1' }).dados);
  const vs = (await consulta('SELECT id, nome, sku, codigo_barras FROM produto WHERE grade_id = $1 ORDER BY nome', [g.id])).rows;
  const gg = vs.find((x) => / GG /.test(x.nome)), m = vs.find((x) => / M /.test(x.nome));
  confere('cada variação nasce com SKU próprio e código de barras', vs.length === 2 && gg.sku === 'CAMPOL-GG-AZUL' && m.sku === 'CAMPOL-M-AZUL' && vs.every((x) => x.codigo_barras), JSON.stringify(vs));
  const ed = await editaVariacao(A.casa, g.id, gg.id, { sku: 'polo-gg-az', codigo: '7890000000017', preco: '89,90' });
  const ggDepois = await um('SELECT sku, codigo_barras, preco::float AS preco FROM produto WHERE id = $1', [gg.id]);
  confere('a GG ganha SKU, código e preço próprios (89,90; a M continua 80)', ed.ok && ggDepois.sku === 'POLO-GG-AZ' && ggDepois.codigo_barras === '7890000000017' && ggDepois.preco === 89.9
    && (await um('SELECT preco::float AS p FROM produto WHERE id = $1', [m.id])).p === 80, JSON.stringify(ggDepois));
  confere('SKU repetido é recusado', /já é de outro/.test((await editaVariacao(A.casa, g.id, m.id, { sku: 'POLO-GG-AZ' })).erro ?? ''));
  await entradaNaGrade(A.casa, g.id, { [gg.id]: '5', [m.id]: '7' });
  const cat = await catalogoPdv(A.casa);
  confere('o PDV acha a variação pelo código de barras dela', cat.find((x) => x.cb === '7890000000017')?.id === gg.id);
  const vg = await vendePdv(A.casa, { itens: [{ produtoId: gg.id, descricao: 'Camisa Polo GG Azul', quantidade: 2, preco: 89.9 }], pagamentos: [{ forma: 'dinheiro', valor: 179.8, recebido: 179.8 }] }, { hoje, sessaoId: cx.id });
  confere('vendeu 2 GG: só a GG baixa (3), a M fica 7', vg.ok && await estoque(gg.id) === 3 && await estoque(m.id) === 7, JSON.stringify(vg));
  const rel = await relEstoque(A.casa, hoje);
  const rg = rel.grades.find((x) => x.id === g.id);
  confere('relatório de estoque: o modelo soma 10 peças em 2 variações (e abre por variação)', rg?.estoque === 10 && rg.variacoes === 2 && rel.linhas.filter((l) => l.gradeId === g.id).length === 2, JSON.stringify(rg));

  // ------------------------------------------------------------------ transferência entre lojas
  console.log('\ntransferência entre lojas');
  const racaoA = await produto(A.casa, 'Ração 10kg', { preco: 90, cb: '7891112223334' });
  await entradaComLote(A.casa, { produtoId: racaoA, quantidade: '10', lote: 'R1', validade: dias(120), custo: '50' });
  const racaoF = await produto(F.casa, 'Ração 10kg', { preco: 90, custo: 40, minimo: 8, cb: '7891112223334' });
  confere('sugestão na filial antes: pedir 8 (mínimo 8, estoque 0)', (await sugestoes(F.casa, hoje)).linhas.find((l) => l.id === racaoF)?.quantidade === 8);
  const env = await enviaTransferencia(A.casa, { destino: { id: F.casa, nome: 'Estoque2 Filial' }, itens: [{ produtoId: racaoA, quantidade: 6 }] });
  const grupo = (await estoqueDasLojas(A.casa)).produtos.find((p) => p.codigo === '7891112223334');
  confere('enviou 6: a matriz fica com 4, e o grupo continua com 10 (6 na estrada)', env.ok && await estoque(racaoA) === 4 && grupo?.total === 10 && grupo.transito === 6, JSON.stringify(grupo));
  const sF = (await sugestoes(F.casa, hoje)).linhas.find((l) => l.id === racaoF);
  confere('sugestão na filial desconta o que está chegando: 8 − 6 = 2', sF?.quantidade === 2 && sF.transito === 6, JSON.stringify(sF));
  const rec = await recebeTransferencia(F.casa, env.id);
  const rf = await um('SELECT estoque::float AS e, custo::float AS c, controla_lote FROM produto WHERE id = $1', [racaoF]);
  confere('recebida: a filial tem 6, o custo vem da origem (50) e o lote R1 vai junto', rec.ok && rf.e === 6 && rf.c === 50 && rf.controla_lote && await lote(racaoF, 'R1') === 6, JSON.stringify(rf));

  // ------------------------------------------------------------------ pedido de compra
  console.log('\npedido de compra');
  const forn = (await um(`INSERT INTO fornecedor (casa_id, nome, documento, telefone, prazo_entrega_dias) VALUES ($1, 'Distribuidora Norte', '44555666000177', '3133334444', 7) RETURNING id`, [A.casa])).id;
  const cam = await produto(A.casa, 'Camiseta Básica Preta', { preco: 39.9, custo: 20, minimo: 30, cb: '7891000315507', fornecedor: forn });
  confere('sugestão: 30 camisetas (mínimo 30, nada a caminho)', (await sugestoes(A.casa, hoje)).linhas.find((l) => l.id === cam)?.quantidade === 30);
  const ped = await criaPedido(A.casa, { fornecedorId: forn, itens: [{ produtoId: cam, nome: 'Camiseta Básica Preta', quantidade: 30, custo: 20 }] });
  confere('com o pedido em rascunho, a sugestão não pede de novo', ped.ok && !(await sugestoes(A.casa, hoje)).linhas.some((l) => l.id === cam));
  confere('rascunho não vai direto para recebido', /não pode ir para recebido/.test((await mudaSituacao(A.casa, ped.id, 'recebido')).erro ?? ''));
  confere('rascunho → enviado', (await mudaSituacao(A.casa, ped.id, 'enviado')).ok && (await pedidoDaCasa(A.casa, ped.id)).situacao === 'enviado');

  // ------------------------------------------------------------------ servidor
  const PORTA = 8199, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 || Buffer.alloc(32, 5).toString('base64'), TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-e2' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const sessao = async (casa, pessoa) => { const s = (await abreSessao(casa, pessoa, 'teste')).sessao; return { ck: `sessao=${s}`, form: createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32) }; };
  const L = await sessao(A.casa, A.pessoa);
  // o escritório desta loja: movimenta estoque, mas NÃO mexe em custo nem lança no financeiro
  const pEsc = (await um(`INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,'Edu Escritório',$2,'adulto') RETURNING id`, [A.casa, TELS[3]])).id;
  await consulta(`INSERT INTO funcionario (casa_id, pessoa_id, nome, telefone, cargo) VALUES ($1,$2,'Edu Escritório',$3,'escritorio')`, [A.casa, pEsc, TELS[3]]);
  await consulta(`INSERT INTO perfil_casa (casa_id, cargo, permissoes) VALUES ($1, 'escritorio', $2)`, [A.casa, ['painel', 'estoque.ver', 'estoque.movimentar', 'produtos.ver', 'fornecedores.ver']]);
  const E = await sessao(A.casa, pEsc);
  const pega = (c, s = L) => fetch(BASE + c, { headers: { cookie: s.ck }, redirect: 'manual' });
  const posta = (c, dados, s = L) => fetch(BASE + c, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: s.ck },
    body: (dados instanceof URLSearchParams ? new URLSearchParams([['form', s.form], ...dados]) : new URLSearchParams({ form: s.form, ...dados })).toString() });
  const previaDe = (t) => t.match(/name="previa" value="([0-9a-f-]{36})"/)?.[1];

  console.log('\nnota × pedido × recebimento');
  let t = await (await posta('/estoque/nota', { acao: 'ler', xml: nfeAmostra() })).text();
  confere('a conferência já casa com o pedido nº 1 e mostra a divergência', /Pedido nº 1 · enviado/.test(t) && /pedido 30, a nota cobra 24/.test(t) && /pedido a 20, a nota sai a 21[.,]92/.test(t), t.slice(t.indexOf('Pedido de compra'), t.indexOf('Pedido de compra') + 600));
  let r = await posta('/estoque/nota', { acao: 'importar', previa: previaDe(t), pedido: ped.id, a_1: 'ligar', p_1: 'Camiseta Básica Preta', f_1: '12', rc_1: '1', a_2: 'novo', nm_2: 'Fita adesiva', pr_2: '7,90', f_2: '1', contas: 'nao' });
  t = await r.text();
  const n1 = await um(`SELECT id, divergencias, pedido_compra_id, xml_sha256 FROM nota_compra WHERE casa_id = $1 AND numero = '12345'`, [A.casa]);
  // estoque zerado: o custo médio passa a ser o da entrada, 526 ÷ 24 = 21,91666… → 21,9167 (4 casas, custo.js)
  confere('chegou 1 das 2 caixas: entram só 12 camisetas, custo 21,9167', await estoque(cam) === 12 && (await um('SELECT custo::float AS c FROM produto WHERE id = $1', [cam])).c === 21.9167);
  const pe1 = await pedidoDaCasa(A.casa, ped.id);
  confere('o pedido fica "parcial" com 12 recebidos de 30', pe1.situacao === 'parcial' && pe1.itens[0].recebido === 12 && n1.pedido_compra_id === ped.id, JSON.stringify(pe1.itens));
  const it1 = await um(`SELECT quantidade_nota::float AS qn, quantidade_pedida::float AS qp, recebido::float AS rc, divergencia FROM nota_compra_item WHERE nota_compra_id = $1 AND produto_id = $2`, [n1.id, cam]);
  confere('as três vias do item ficam gravadas: pedido 30, nota 24, chegou 12', it1.qp === 30 && it1.qn === 24 && it1.rc === 12 && /chegaram 12/.test(it1.divergencia), JSON.stringify(it1));
  confere('4 divergências (quantidade, preço, faltou; a fita não estava no pedido) e o hash do XML', n1.divergencias === 4 && /^[0-9a-f]{64}$/.test(n1.xml_sha256), JSON.stringify(n1));
  confere('a tela do fim mostra o que cobrar do fornecedor', /chegou parte/.test(t) && /4 divergências para cobrar/.test(t), t.slice(t.indexOf('<main'), t.indexOf('<main') + 700));
  confere('o XML lido some do servidor depois da entrada', !(await um('SELECT count(*)::int n FROM nota_compra_previa WHERE casa_id = $1', [A.casa])).n);

  console.log('\no XML não volta do navegador');
  const x2 = nfeAmostra({ chave: '31261011222333000181550010000123471000123458' }).replace('<nNF>12345</nNF>', '<nNF>12347</nNF>');
  t = await (await posta('/estoque/nota', { acao: 'importar', previa: '00000000-0000-4000-8000-000000000001', a_1: 'ligar', p_1: 'Camiseta Básica Preta', f_1: '12', a_2: 'pular', contas: 'nao' })).text();
  confere('id inventado: "a nota se perdeu"', /se perdeu/.test(t));
  t = await (await posta('/estoque/nota', { acao: 'ler', xml: x2 })).text();
  const pv2 = previaDe(t);
  await consulta('UPDATE nota_compra_previa SET xml = $2 WHERE id = $1', [pv2, gzipSync(Buffer.from(x2.replace('<qCom>2.0000</qCom>', '<qCom>200.0000</qCom>'), 'utf8'))]);
  t = await (await posta('/estoque/nota', { acao: 'importar', previa: pv2, a_1: 'ligar', p_1: 'Camiseta Básica Preta', f_1: '12', a_2: 'pular', contas: 'nao' })).text();
  confere('XML mexido depois de lido: o hash não confere e nada entra', /não confere/.test(t) && await estoque(cam) === 12);
  const Fl = await sessao(F.casa, F.pessoa);
  t = await (await posta('/estoque/nota', { acao: 'ler', xml: nfeAmostra({ chave: '31261011222333000181550010000123481000123459' }) }, Fl)).text();
  t = await (await posta('/estoque/nota', { acao: 'importar', previa: previaDe(t), a_1: 'ligar', p_1: 'Camiseta Básica Preta', f_1: '12', a_2: 'pular', contas: 'nao' })).text();
  confere('a prévia de outra empresa não serve aqui', /se perdeu/.test(t));

  console.log('\nfrete rateado e custo sem permissão');
  // frete só no total da nota (20): reparte 18,61 na camiseta e 1,39 na fita
  const x3 = nfeAmostra({ chave: '31261011222333000181550010000123491000123450' }).replace('<nNF>12345</nNF>', '<nNF>12349</nNF>').replace('<vFrete>20.00</vFrete><vDesc>10.00</vDesc></prod>', '<vDesc>10.00</vDesc></prod>');
  t = await (await posta('/estoque/nota', { acao: 'ler', xml: x3 }, E)).text();
  confere('o escritório vê o rateio, mas não o campo de corrigir custo nem o de frete à parte', /R\$ 20,00 de frete\/seguro\/despesas só no total/.test(t) && !/name="cu_1"/.test(t) && !/name="despesas"/.test(t) && /Pedido nº 1 · chegou parte/.test(t));
  r = await posta('/estoque/nota', { acao: 'importar', previa: previaDe(t), pedido: ped.id, a_1: 'ligar', p_1: 'Camiseta Básica Preta', f_1: '12', cu_1: '1,00', despesas: '100', a_2: 'pular', contas: 'duplicatas' }, E);
  t = await r.text();
  // (480 − 10 + 24 IPI + 12 ST + 18,61 de frete rateado) ÷ 24 = 21,85875 — o "1,00" e os 100 de frete à parte foram ignorados.
  // Custo médio com as 12 que já estavam: (12 × 21,9167 + 24 × 21,85875) ÷ 36 = 21,87807… → 21,8781
  confere('custo forçado sem permissão é ignorado: médio com o da nota e o frete rateado (21,8781)', /Nota lançada/.test(t) && (await um('SELECT custo::float AS c FROM produto WHERE id = $1', [cam])).c === 21.8781 && await estoque(cam) === 36, t.slice(t.indexOf('<main'), t.indexOf('<main') + 400));
  confere('sem financeiro.lancar, nenhuma conta a pagar (mesmo pedindo as duplicatas)', !(await um(`SELECT count(*)::int n FROM movimento WHERE casa_id = $1 AND tipo = 'saida'`, [A.casa])).n);
  const pe2 = await pedidoDaCasa(A.casa, ped.id);
  confere('chegou o resto: o pedido vira "recebido" (12 + 24 ≥ 30)', pe2.situacao === 'recebido' && pe2.itens[0].recebido === 36, JSON.stringify(pe2));
  confere('pedido recebido não se cancela', /não pode ir para cancelado/.test((await mudaSituacao(A.casa, ped.id, 'cancelado')).erro ?? ''));

  console.log('\nfrete pago à parte, lote da nota');
  const x4 = nfeAmostra({ chave: '31261011222333000181550010000123501000123451' }).replace('<nNF>12345</nNF>', '<nNF>12350</nNF>')
    .replace('<cEANTrib>7891000315507</cEANTrib>', '<cEANTrib>7891000315507</cEANTrib><rastro><nLote>LT-77</nLote><qLote>2.000</qLote><dVal>2027-03-31</dVal></rastro>');
  t = await (await posta('/estoque/nota', { acao: 'ler', xml: x4 })).text();
  confere('sem pedido aberto do fornecedor; o lote e a validade da nota já vêm preenchidos', /Nenhum pedido de compra aberto/.test(t) && /name="lt_1" value="LT-77"/.test(t) && /name="vl_1" value="31\/03\/2027"/.test(t));
  r = await posta('/estoque/nota', { acao: 'importar', previa: previaDe(t), a_1: 'ligar', p_1: 'Camiseta Básica Preta', f_1: '12', lt_1: 'LT-77', vl_1: '31/03/2027', despesas: '50,50', a_2: 'pular', contas: 'nao' });
  t = await r.text();
  // os 50,50 do frete à parte: 47,00 na camiseta (470/505) → (526 + 47) ÷ 24 = 23,875 na entrada;
  // médio com as 36: (36 × 21,8781 + 24 × 23,875) ÷ 60 = 22,67686 → 22,6769
  confere('o frete pago à parte (dono) entra no custo, proporcional: entrada 23,875, médio 22,6769', (await um('SELECT custo::float AS c FROM produto WHERE id = $1', [cam])).c === 22.6769
    && (await um(`SELECT custo_unitario::float AS c FROM estoque_movimento WHERE produto_id = $1 ORDER BY criado_em DESC, id DESC LIMIT 1`, [cam])).c === 23.875, (await um('SELECT custo FROM produto WHERE id = $1', [cam])).custo);
  confere('o lote LT-77 (vence 31/03/2027) entrou com 24', await lote(cam, 'LT-77') === 24 && (await um(`SELECT validade::text AS v FROM estoque_lote WHERE produto_id = $1 AND lote = 'LT-77'`, [cam])).v === '2027-03-31');
  const n4 = await um(`SELECT id FROM nota_compra WHERE casa_id = $1 AND numero = '12350'`, [A.casa]);

  console.log('\ndevolução ao fornecedor');
  const vd = validaDevolucao({ fornecedor: forn, nota: n4.id, destino: 'credito', produto: [cam], quantidade: ['30'] });
  confere('não devolve mais do que a nota deu entrada', /deu entrada em 24/.test((await criaDevolucao(A.casa, vd.dados ?? vd, { hoje })).erro ?? ''));
  r = await posta('/compras/devolucao', new URLSearchParams([['fornecedor', forn], ['nota', n4.id], ['produto', 'Camiseta Básica Preta'], ['quantidade', '2'], ['lote', 'LT-77'],
    ['produto', ''], ['quantidade', ''], ['lote', ''], ['destino', 'credito'], ['motivo', 'com defeito']]));
  confere('devolução pela tela: 2 camisetas do lote LT-77 viram crédito', r.status === 303 && /cr%C3%A9dito/.test(r.headers.get('location') ?? ''), `${r.status} ${r.headers.get('location')}`);
  const cred = await um('SELECT sum(valor)::float AS s FROM fornecedor_credito WHERE casa_id = $1 AND fornecedor_id = $2', [A.casa, forn]);
  confere('crédito = 2 × 23,875 (o custo da nota) = R$ 47,75; o lote e o estoque baixam', cred.s === 47.75 && await lote(cam, 'LT-77') === 22 && await estoque(cam) === 58, JSON.stringify(cred));
  // a saída pelo custo da nota tira essa parte do médio: (60 × 22,6769 − 2 × 23,875) ÷ 58 = 22,63559 → 22,6356
  const kd = await um(`SELECT custo_unitario::float AS u, custo_anterior::float AS a, custo_medio::float AS m FROM estoque_movimento WHERE produto_id = $1 AND tipo = 'saida' ORDER BY criado_em DESC, id DESC LIMIT 1`, [cam]);
  confere('devolução ao fornecedor recalcula o custo médio do que fica: 22,6356 (kardex 23,875 · 22,6769 → 22,6356)',
    (await um('SELECT custo::float AS c FROM produto WHERE id = $1', [cam])).c === 22.6356 && kd.u === 23.875 && kd.a === 22.6769 && kd.m === 22.6356, JSON.stringify(kd));
  const fita = (await um(`SELECT id FROM produto WHERE casa_id = $1 AND nome ILIKE 'fita%'`, [A.casa])).id;
  const dr = await criaDevolucao(A.casa, validaDevolucao({ fornecedor: forn, destino: 'receber', vencimento: dias(30), produto: [fita], quantidade: ['3'], motivo: 'veio a mais' }), { hoje });
  const mr = await um(`SELECT tipo, valor::float AS v, situacao, categoria, fornecedor_id, data_caixa::text AS d FROM movimento WHERE casa_id = $1 AND categoria = 'devolucao_compra'`, [A.casa]);
  confere('devolver 3 fitas (custo 3,50) para receber: conta a receber de R$ 10,50 do fornecedor, fora do DRE', dr.ok && dr.valor === 10.5 && mr?.tipo === 'entrada' && mr.situacao === 'pendente' && mr.v === 10.5 && mr.fornecedor_id === forn && mr.d === dias(30), JSON.stringify(mr));
  t = await (await posta('/compras/devolucao', new URLSearchParams([['fornecedor', forn], ['produto', 'Fita adesiva'], ['quantidade', '1'], ['destino', 'receber']]), E)).text();
  confere('sem financeiro.lancar, o escritório não lança conta a receber', /Escolha o que fazer com o valor/.test(t));
  const x5 = nfeAmostra({ chave: '31261011222333000181550010000123511000123452' }).replace('<nNF>12345</nNF>', '<nNF>12351</nNF>');
  t = await (await posta('/estoque/nota', { acao: 'ler', xml: x5 })).text();
  confere('a próxima nota oferece abater o crédito de R$ 47,75', /Abater o crédito de R\$ 47,75/.test(t));
  r = await posta('/estoque/nota', { acao: 'importar', previa: previaDe(t), a_1: 'ligar', p_1: 'Camiseta Básica Preta', f_1: '12', a_2: 'pular', contas: 'pago', credito: '1' });
  t = await r.text();
  confere('pago à vista com o crédito abatido: 561 − 47,75 = 513,25; o crédito zera', (await um(`SELECT count(*)::int n FROM movimento WHERE casa_id = $1 AND tipo = 'saida' AND valor = 513.25 AND situacao = 'baixado'`, [A.casa])).n === 1
    && (await um('SELECT sum(valor)::float AS s FROM fornecedor_credito WHERE casa_id = $1', [A.casa])).s === 0, t.slice(t.indexOf('<main'), t.indexOf('<main') + 400));

  console.log('\ntelas');
  t = await (await pega('/estoque/depositos')).text();
  confere('depósitos: Loja e Fundos lado a lado', /<th class="d">Loja<\/th><th class="d">Fundos<\/th>/.test(t) && /Leite Integral/.test(t));
  t = await (await pega('/estoque/lotes')).text();
  confere('lotes: vencidos e vencendo, com o valor parado', /Vencidos com saldo/.test(t) && /L-VENC/.test(t) && /R\$ 15,00 parados/.test(t));
  t = await (await pega('/compras/devolucao')).text();
  confere('devolução: as últimas, com o que virou cada uma', /Últimas devoluções/.test(t) && /a receber/.test(t) && /crédito/.test(t));
  t = await (await pega('/estoque/lotes', E)).text();
  confere('o escritório vê os lotes, sem o campo de custo', /Entrada com lote/.test(t) && !/name="custo"/.test(t));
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
