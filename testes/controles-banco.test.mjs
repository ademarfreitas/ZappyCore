/**
 * Frente 7 (controles e relatórios), com banco: alçada e limite de crédito em
 * todos os canais, resumo do mês narrado e os achados da auditoria de
 * 07/10/2026 que gravavam número errado.
 */
const { consulta, fecha } = await import('../src/banco.js');
const { registraVenda, registraAtraso } = await import('../src/registro.js');
const { interpreta } = await import('../src/parser.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const J = (x) => JSON.stringify(x);
const HOJE = '2026-10-12';
const casas = [];
const novaCasa = async (nome, extra = {}) => {
  const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ($1,$1,'produto',false,false,$2,'2099-12-31') RETURNING id`, [nome, extra.plano ?? 'crm'])).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
  casas.push(c);
  return c;
};
const umaLinha = async (sql, params) => (await consulta(sql, params)).rows[0];

try {
  console.log('\n(3) venda com vários itens pelo WhatsApp');
  const zap = await novaCasa('Controles Zap');
  {
    const r = await registraVenda(zap, interpreta('vendi 2 pizzas e 1 refri por 95', HOJE), HOJE);
    const v = await umaLinha('SELECT total::float AS total FROM venda WHERE casa_id = $1 AND numero = $2', [zap, r.numero]);
    confere('"2 pizzas e 1 refri por 95" grava R$ 95', v.total === 95, J(v));
    const s = await registraVenda(zap, interpreta('vendi 2 pizzas a 40 e 1 refri a 8', HOJE), HOJE);
    const itens = (await consulta(`SELECT descricao, quantidade::float AS q, preco_unitario::float AS p, i.total::float AS t FROM venda_item i JOIN venda v ON v.id = i.venda_id
      WHERE v.casa_id = $1 AND v.numero = $2 ORDER BY i.preco_unitario DESC`, [zap, s.numero])).rows;
    confere('"2 pizzas a 40 e 1 refri a 8": duas linhas, R$ 88', s.total === 88 && itens.length === 2 && itens[0].t === 80 && itens[1].t === 8, J(itens));
  }

  console.log('\ndesconto dito e quantidade fracionada fecham com o total');
  {
    const r = await registraVenda(zap, interpreta('vendi 100 menos 10 de desconto', HOJE), HOJE);
    const v = await umaLinha(`SELECT v.total::float AS total, v.desconto::float AS desconto, sum(i.total)::float AS itens FROM venda v JOIN venda_item i ON i.venda_id = v.id
      WHERE v.casa_id = $1 AND v.numero = $2 GROUP BY v.id`, [zap, r.numero]);
    confere('"100 menos 10 de desconto": total 90, desconto 10, itens somam 90', v.total === 90 && v.desconto === 10 && v.itens === 90, J(v));
    const t = await registraVenda(zap, interpreta('vendi 3 bolos por 10', HOJE), HOJE);
    const w = await umaLinha(`SELECT v.total::float AS total, sum(i.total)::float AS itens FROM venda v JOIN venda_item i ON i.venda_id = v.id
      WHERE v.casa_id = $1 AND v.numero = $2 GROUP BY v.id`, [zap, t.numero]);
    confere('"3 bolos por 10": a linha fecha em 10,00 (dava 9,99)', w.total === 10 && w.itens === 10, J(w));
  }

  console.log('\n(10) "não pagou 800 que venciam dia 20": data de hoje, vencimento dia 20');
  {
    const casa = await novaCasa('Controles Atraso');
    const hoje = '2026-10-05';
    const r = await registraAtraso(casa, { ...interpreta('Pedro não pagou 800 que venciam dia 20', hoje) }, hoje);
    const v = await umaLinha(`SELECT v.data::text AS data, m.data_fato::text AS fato, m.data_caixa::text AS venc FROM venda v JOIN movimento m ON m.venda_id = v.id WHERE v.casa_id = $1`, [casa]);
    confere('registrou', r.registrou === true, J(r));
    confere('a venda é de hoje (05/10), não de 20/09 (mês fechado)', v.data === hoje && v.fato === hoje, J(v));
    confere('o vencimento é 20/09 (já vencida)', v.venc === '2026-09-20', J(v));
    const set = await umaLinha(`SELECT count(*)::int AS n FROM venda WHERE casa_id = $1 AND data < '2026-10-01'`, [casa]);
    confere('setembro continua sem venda nova', set.n === 0, J(set));
  }

  console.log('\n(2) venda feita sem internet: entra com estoque negativo e no caixa original');
  {
    const { vendePdv, vendaOffline } = await import('../src/pdv/venda.js');
    const { abreCaixa, fechaCaixa } = await import('../src/pdv/caixa.js');
    const { criaProduto } = await import('../src/cadastro.js');
    const casa = await novaCasa('Controles Offline', { plano: 'pdv' });
    const sal = (await criaProduto(casa, { nome: 'Salgado Off', preco: 10, custo: 4, estoque: 1, estoque_minimo: 0 })).produto;
    const cx = await abreCaixa(casa, { operador: 'Ana', fundo: 0 });
    await fechaCaixa(casa, cx.id, { contado: { dinheiro: 0 } });
    const corpo = { envio: crypto.randomUUID(), itens: [{ produtoId: sal.id, quantidade: 3, preco: 10 }], pagamentos: [{ forma: 'dinheiro', valor: 30, recebido: 30 }] };
    // venda normal (online) com o caixa fechado e sem estoque: recusada
    const online = await vendePdv(casa, corpo, { sessaoId: cx.id, pessoaId: null, hoje: HOJE });
    confere('online: caixa fechado recusa', /fechado/.test(online.erro ?? ''), J(online));
    const ontem = new Date(Date.now() - 86400000);
    const off = await vendaOffline(casa, { ...corpo, offline: true, sessao: cx.id, feitaEm: ontem.toISOString() });
    confere('vendaOffline acha o caixa (fechado) e o dia da venda', off?.sessao.id === cx.id && off.sessao.fechado_em && off.dia === ontem.toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }), J(off));
    confere('sem offline: true não vale como venda offline', (await vendaOffline(casa, { ...corpo, sessao: cx.id })) === null);
    const outra = await novaCasa('Controles Offline 2', { plano: 'pdv' });
    confere('caixa de outra empresa não vale', (await vendaOffline(outra, { ...corpo, offline: true, sessao: cx.id })) === null);
    const futura = await vendaOffline(casa, { ...corpo, offline: true, sessao: cx.id, feitaEm: new Date(Date.now() + 86400000 * 3).toISOString() });
    confere('hora do aparelho no futuro: fica hoje', futura.dia === new Date().toLocaleDateString('sv-SE', { timeZone: 'America/Sao_Paulo' }), J(futura));
    const r = await vendePdv(casa, corpo, { sessaoId: cx.id, pessoaId: null, hoje: off.dia, offline: true });
    confere('offline: grava mesmo com o caixa fechado e só 1 em estoque', r.ok === true, J(r));
    const v = await umaLinha('SELECT caixa_sessao_id AS sessao_id, data::text AS data, total::float AS total FROM venda WHERE id = $1', [r.vendaId]);
    confere('no caixa original, no dia em que foi feita, R$ 30', v.sessao_id === cx.id && v.data === off.dia && v.total === 30, J(v));
    const est = await umaLinha('SELECT estoque::float AS e FROM produto WHERE id = $1', [sal.id]);
    confere('estoque fica negativo (1 - 3 = -2), à mostra', est.e === -2, J(est));
    const de = await vendePdv(casa, corpo, { sessaoId: cx.id, pessoaId: null, hoje: off.dia, offline: true });
    confere('reenviada da fila: não grava duas vezes', de.repetida === true && de.vendaId === r.vendaId, J(de));
  }

  console.log('\n(7) fechamento do caixa com vendas ao mesmo tempo');
  {
    const { vendePdv } = await import('../src/pdv/venda.js');
    const { abreCaixa, fechaCaixa } = await import('../src/pdv/caixa.js');
    const casa = await novaCasa('Controles Fechamento', { plano: 'pdv' });
    const cx = await abreCaixa(casa, { operador: 'Bia', fundo: 50 });
    const venda = () => vendePdv(casa, { envio: crypto.randomUUID(), itens: [{ descricao: 'Café', quantidade: 1, preco: 10 }], pagamentos: [{ forma: 'dinheiro', valor: 10, recebido: 10 }] },
      { sessaoId: cx.id, pessoaId: null, hoje: HOJE });
    const antes = await Promise.all([venda(), venda()]);
    // 12 vendas e o fechamento disparados juntos
    const corrida = Array.from({ length: 12 }, venda);
    corrida.splice(5, 0, fechaCaixa(casa, cx.id, { contado: { dinheiro: 0 } }));
    const res = await Promise.all(corrida);
    const fecho = res[5];
    const vendas = res.filter((_, i) => i !== 5);
    const aceitas = antes.filter((x) => x.ok).length + vendas.filter((x) => x.ok).length;
    const recusadas = vendas.filter((x) => /fechado/.test(x.erro ?? '')).length;
    confere('fechou', fecho.ok === true, J(fecho));
    confere('cada venda ou entrou ou ouviu "caixa fechado"', aceitas + recusadas === 14, J({ aceitas, recusadas }));
    const banco = await umaLinha(`SELECT count(*)::int AS n, COALESCE(sum(total), 0)::float AS t FROM venda WHERE caixa_sessao_id = $1 AND status = 'confirmada'`, [cx.id]);
    const z = await umaLinha('SELECT esperado FROM caixa_sessao WHERE id = $1', [cx.id]);
    confere('o relatório Z conta todas as vendas gravadas no caixa', z.esperado.vendas.quantas === banco.n && banco.n === aceitas && z.esperado.vendas.total === banco.t, J({ z: z.esperado.vendas, banco }));
    confere('o esperado em dinheiro = fundo + vendas', z.esperado.dinheiro === 50 + banco.t, J(z.esperado));

    console.log('\nsobra de caixa não é venda');
    const { resultado } = await import('../src/consultas.js');
    const cx2 = await abreCaixa(casa, { operador: 'Bia', fundo: 0 });
    await vendePdv(casa, { envio: crypto.randomUUID(), itens: [{ descricao: 'Bolo', quantidade: 1, preco: 30 }], pagamentos: [{ forma: 'dinheiro', valor: 30, recebido: 30 }] }, { sessaoId: cx2.id, pessoaId: null, hoje: HOJE });
    const fat0 = (await resultado(casa, '2026-01-01', '2099-12-31')).faturamento;
    const f2 = await fechaCaixa(casa, cx2.id, { contado: { dinheiro: 35 }, hoje: HOJE });
    confere('sobrou 5', f2.ok && f2.diferenca === 5, J(f2));
    const sobra = await umaLinha(`SELECT tipo, categoria, valor::float AS valor FROM movimento WHERE casa_id = $1 AND categoria = 'sobra_caixa'`, [casa]);
    confere('a sobra entra na gaveta como "sobra de caixa"', sobra?.tipo === 'entrada' && sobra.valor === 5, J(sobra));
    const fat1 = (await resultado(casa, '2026-01-01', '2099-12-31')).faturamento;
    confere('o faturamento não muda com a sobra', fat1 === fat0, J({ fat0, fat1 }));
    const nVendas = await umaLinha(`SELECT count(*)::int AS n FROM movimento WHERE casa_id = $1 AND categoria = 'venda' AND venda_id IS NULL`, [casa]);
    confere('nenhum lançamento de venda sem venda', nVendas.n === 0, J(nVendas));
  }

  console.log('\n(9) recebeu a mais: o excedente vira crédito do cliente, não venda');
  {
    const { registraRecebimento, confirmaRecebimento } = await import('../src/registro.js');
    const { resultado } = await import('../src/consultas.js');
    const { desfazOperacao, gravaOperacao, novaOperacao } = await import('../src/operacoes.js');
    const { vendePdv } = await import('../src/pdv/venda.js');
    const { abreCaixa } = await import('../src/pdv/caixa.js');
    const casa = await novaCasa('Controles Excedente', { plano: 'pdv' });
    await registraVenda(casa, interpreta('vendi 100 fiado pra Ana', HOJE), HOJE);
    const fat0 = (await resultado(casa, '2026-01-01', '2099-12-31')).faturamento;
    const vendas0 = (await umaLinha('SELECT count(*)::int AS n FROM venda WHERE casa_id = $1', [casa])).n;
    const opId = novaOperacao();
    const r = await registraRecebimento(casa, { valor: 150, cliente: 'Ana', operacaoId: opId }, HOJE);
    await gravaOperacao({ id: opId, casaId: casa, acao: 'recebimento', interpretacao: { valor: 150 }, efeitos: { antes: r.antes, credito: { valeId: r.credito.valeId, valor: r.credito.valor } } });
    confere('quitou a conta e sobraram 50 de crédito', r.quitadas === 1 && r.excedente === 50 && r.credito?.saldo === 50, J(r));
    confere('a resposta diz que ficou de crédito', /crédito/.test(confirmaRecebimento(r)) && !/venda/.test(confirmaRecebimento(r)), confirmaRecebimento(r));
    const fat1 = (await resultado(casa, '2026-01-01', '2099-12-31')).faturamento;
    const vendas1 = (await umaLinha('SELECT count(*)::int AS n FROM venda WHERE casa_id = $1', [casa])).n;
    confere('faturamento continua 100 e nenhuma venda nova', fat0 === 100 && fat1 === 100 && vendas1 === vendas0, J({ fat0, fat1, vendas0, vendas1 }));
    const caixa = await umaLinha(`SELECT COALESCE(sum(valor_baixado) FILTER (WHERE tipo = 'entrada'), 0)::float AS entrou FROM movimento WHERE casa_id = $1 AND cancelado_em IS NULL`, [casa]);
    confere('os 150 entraram no caixa', caixa.entrou === 150, J(caixa));
    const vale = await umaLinha(`SELECT v.saldo::float AS saldo, v.origem, c.nome FROM vale v JOIN cliente c ON c.id = v.cliente_id WHERE v.id = $1`, [r.credito.valeId]);
    confere('vale de crédito no nome da Ana', vale.origem === 'credito' && vale.nome === 'Ana' && vale.saldo === 50, J(vale));

    console.log('\n  desfazer o recebimento tira o crédito junto');
    const d = await desfazOperacao(casa, opId);
    const some = await umaLinha('SELECT count(*)::int AS n FROM vale WHERE id = $1', [r.credito.valeId]);
    const deve = await umaLinha(`SELECT sum(valor - valor_baixado)::float AS deve FROM movimento WHERE casa_id = $1 AND situacao = 'pendente'`, [casa]);
    confere('desfeito: o crédito some e a Ana volta a dever 100', d.ok && some.n === 0 && deve.deve === 100, J({ d: d.motivo, some, deve }));

    console.log('\n  usar o crédito no PDV: a receita entra na compra');
    const r2 = await registraRecebimento(casa, { valor: 130, cliente: 'Ana' }, HOJE);
    const cliente = (await umaLinha(`SELECT id FROM cliente WHERE casa_id = $1 AND nome = 'Ana'`, [casa])).id;
    const cx = await abreCaixa(casa, { operador: 'Ana', fundo: 0 });
    const fatAntes = (await resultado(casa, '2026-01-01', '2099-12-31')).faturamento;
    const v = await vendePdv(casa, { envio: crypto.randomUUID(), itens: [{ descricao: 'Pão', quantidade: 1, preco: 40 }], cliente: { id: cliente },
      pagamentos: [{ forma: 'vale', valor: 30, vale: r2.credito.codigo }, { forma: 'dinheiro', valor: 10, recebido: 10 }] }, { sessaoId: cx.id, pessoaId: null, hoje: HOJE });
    confere('vendeu com 30 de crédito + 10 em dinheiro', v.ok === true, J(v));
    const fatDepois = (await resultado(casa, '2026-01-01', '2099-12-31')).faturamento;
    confere('o faturamento sobe os 40 da venda (não 10)', fatDepois - fatAntes === 40, J({ fatAntes, fatDepois }));
    const saldo = await umaLinha('SELECT saldo::float AS s FROM vale WHERE id = $1', [r2.credito.valeId]);
    confere('o crédito acabou (30 - 30)', saldo.s === 0, J(saldo));
    const r3 = await registraRecebimento(casa, { valor: 0.01, cliente: 'Ana' }, HOJE);
    confere('sem conta em aberto: não vira crédito sozinho (o servidor pergunta)', r3.semConta === true && !r3.credito, J(r3));
  }

  console.log('\n(1) alçada de desconto na venda pelo WhatsApp');
  {
    const { vendaPrecisaAprovar, descontoDaVendaZap, dadosDoPedido, executaVendaAprovada } = await import('../src/alcada-venda.js');
    const { salvaAlcadas, pede, decide, registraExecutor } = await import('../src/aprovacoes.js');
    const { planoDaCasa } = await import('../src/assinatura.js');
    const { criaProduto } = await import('../src/cadastro.js');
    const casa = await novaCasa('Controles Alçada', { plano: 'crm' });
    await criaProduto(casa, { nome: 'Camiseta', preco: 50, custo: 20, estoque: 20, estoque_minimo: 0 });
    await criaProduto(casa, { nome: 'Boné', preco: 30, custo: 10, estoque: 20, estoque_minimo: 0 });
    const plano = await planoDaCasa(casa, HOJE);
    const vendedor = { perfil: 'vendedor' }, dono = { perfil: 'proprietario' };
    const d1 = await descontoDaVendaZap(casa, interpreta('vendi 2 camisetas a 30', HOJE));
    confere('"2 camisetas a 30" (cadastro 50): tabela 100, cobrado 60, 40%', d1?.tabela === 100 && d1.cobrado === 60 && d1.pct === 40, J(d1));
    // os itens do catálogo, como o servidor monta a partir da frase (itens-da-venda.js)
    const doisItens = { ...interpreta('vendi 1 camiseta e 1 boné por 72', HOJE), itens: [{ produto: 'Camiseta', quantidade: 1, preco: 50 }, { produto: 'Boné', quantidade: 1, preco: 30 }] };
    const d2 = await descontoDaVendaZap(casa, doisItens);
    confere('"camiseta e boné por 72" (cadastro 80): 10%', d2?.tabela === 80 && d2.pct === 10, J(d2));
    const d3 = await descontoDaVendaZap(casa, interpreta('vendi 100 menos 30 de desconto', HOJE));
    confere('sem item do catálogo: só o desconto dito (30 de 100 = 30%)', d3?.pct === 30, J(d3));
    confere('preço cheio: 0%', (await descontoDaVendaZap(casa, interpreta('vendi 2 camisetas a 50', HOJE)))?.pct === 0);
    confere('sem alçada configurada: não pede aprovação', (await vendaPrecisaAprovar(casa, interpreta('vendi 2 camisetas a 30', HOJE), vendedor, plano)) === null);
    await salvaAlcadas(casa, { desconto: 15, pagamento: null, cancelamento_nota: false, gerenteAprova: true });
    const r = interpreta('vendi 2 camisetas a 30', HOJE);
    const p = await vendaPrecisaAprovar(casa, r, vendedor, plano);
    confere('vendedor, 40% com alçada de 15%: precisa aprovar', p?.pct === 40 && p.limite === 15 && /40%/.test(p.descricao), J(p));
    confere('o proprietário vende direto', (await vendaPrecisaAprovar(casa, r, dono, plano)) === null);
    confere('10% (dentro da alçada): vende direto', (await vendaPrecisaAprovar(casa, doisItens, vendedor, plano)) === null);
    const essencial = await planoDaCasa(await novaCasa('Controles Alçada Ess', { plano: 'essencial' }), HOJE);
    confere('plano sem alçadas: não pede', (await vendaPrecisaAprovar(casa, r, vendedor, essencial)) === null);

    registraExecutor('desconto', executaVendaAprovada);
    const antes = (await umaLinha('SELECT count(*)::int AS n FROM venda WHERE casa_id = $1', [casa])).n;
    const a = await pede(casa, { tipo: 'desconto', valor: p.cobrado, descricao: p.descricao, dados: dadosDoPedido(r, HOJE, null) });
    confere('pedido criado, nada gravado ainda', a.ok && (await umaLinha('SELECT count(*)::int AS n FROM venda WHERE casa_id = $1', [casa])).n === antes);
    const negado = await decide(casa, { numero: a.numero }, true, { acesso: vendedor });
    confere('vendedor não aprova', !!negado.erro, J(negado));
    const ok = await decide(casa, { numero: a.numero }, true, { acesso: dono });
    const v = await umaLinha(`SELECT total::float AS total, data::text AS data, (SELECT sum(quantidade)::float FROM venda_item i WHERE i.venda_id = v.id) AS q FROM venda v WHERE casa_id = $1 ORDER BY numero DESC LIMIT 1`, [casa]);
    confere('aprovada: a venda é gravada (2 camisetas, R$ 60, na data do pedido)', ok.ok && v.total === 60 && v.q === 2 && v.data === HOJE, J({ ok, v }));
    const est = await umaLinha(`SELECT estoque::float AS e FROM produto WHERE casa_id = $1 AND nome = 'Camiseta'`, [casa]);
    confere('e baixa o estoque (20 → 18)', est.e === 18, J(est));

    console.log('\n(1) limite de crédito no orçamento pelo link e na caderneta com nome digitado');
    const { validaProposta, criaProposta, aprovaProposta } = await import('../src/propostas.js');
    const { defineLimite } = await import('../src/credito.js');
    const { vendePdv } = await import('../src/pdv/venda.js');
    const { abreCaixa } = await import('../src/pdv/caixa.js');
    await registraVenda(casa, interpreta('vendi 80 fiado pro Caio', HOJE), HOJE);
    const caio = (await umaLinha(`SELECT id FROM cliente WHERE casa_id = $1 AND nome = 'Caio'`, [casa])).id;
    await defineLimite(casa, caio, '100');
    const form = (o) => { const q = new URLSearchParams(); for (const [k, x] of Object.entries(o)) for (const y of [].concat(x)) q.append(k, y); return q; };
    const orc = await criaProposta(casa, validaProposta(form({ cliente: 'Caio', item_descricao: 'Instalação', item_qtd: '1', item_preco: '50', validade: '2026-12-31' }), HOJE).dados);
    const pelo = await aprovaProposta(casa, orc.id, HOJE, { nome: 'Caio', ip: '1.1.1.1' });
    confere('pelo link: 80 + 50 passa do limite de 100 — recusa, sem detalhe para o cliente', pelo.semCredito && !/limite/.test(pelo.erro), J(pelo));
    const st = await umaLinha('SELECT status, venda_id FROM proposta WHERE id = $1', [orc.id]);
    confere('o orçamento continua esperando, sem venda', st.status !== 'aprovado' && !st.venda_id, J(st));
    const peloDono = await aprovaProposta(casa, orc.id, HOJE, { peloDono: true });
    confere('pelo dono: recusa dizendo o limite', peloDono.semCredito && /limite/.test(peloDono.erro), J(peloDono));
    const orc2 = await criaProposta(casa, validaProposta(form({ cliente: 'Caio', item_descricao: 'Visita', item_qtd: '1', item_preco: '20', validade: '2026-12-31' }), HOJE).dados);
    confere('dentro do limite (80 + 20): aprova', (await aprovaProposta(casa, orc2.id, HOJE, { nome: 'Caio' })).ok === true);

    const cx = await abreCaixa(casa, { operador: 'Ana', fundo: 0 });
    const cad = await vendePdv(casa, { envio: crypto.randomUUID(), itens: [{ descricao: 'Pão', quantidade: 1, preco: 10 }], cliente: { nome: 'caio' },
      pagamentos: [{ forma: 'caderneta', valor: 10 }] }, { sessaoId: cx.id, pessoaId: null, hoje: HOJE });
    confere('PDV, caderneta com o nome DIGITADO: o limite vale (deve 100, limite 100)', /Caderneta recusada/.test(cad.erro ?? ''), J(cad));
    const nova = await vendePdv(casa, { envio: crypto.randomUUID(), itens: [{ descricao: 'Pão', quantidade: 1, preco: 10 }], cliente: { nome: 'Dora Nova' },
      pagamentos: [{ forma: 'caderneta', valor: 10 }] }, { sessaoId: cx.id, pessoaId: null, hoje: HOJE });
    confere('cliente novo digitado (sem limite): vende na caderneta', nova.ok === true, J(nova));
  }

  console.log('\n(2) resumo do mês narrado no WhatsApp');
  {
    const { primeiroDiaUtil, ehPrimeiroDiaUtil, dadosDoMes, textoDoResumoDoMes, mandaResumoDoMes, mesmosNumeros } = await import('../src/resumo-mes.js');
    const { criaProduto } = await import('../src/cadastro.js');
    confere('1º dia útil: 01/10/2026 (quinta), 03/08/2026 (sábado e domingo antes), 03/11/2026 (dia 2 é Finados)',
      primeiroDiaUtil('2026-10-20') === '2026-10-01' && primeiroDiaUtil('2026-08-15') === '2026-08-03' && primeiroDiaUtil('2026-11-10') === '2026-11-03'
      && ehPrimeiroDiaUtil('2026-10-01') && !ehPrimeiroDiaUtil('2026-10-02'));
    const casa = await novaCasa('Controles Resumo Mês', { plano: 'empresa' });
    const tel = '5534900007777';
    await consulta('DELETE FROM pessoa WHERE telefone = $1', [tel]);
    await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1, 'Rita Dona', $2, 'titular')`, [casa, tel]);
    const vende = (valor, cliente, dia, extra = {}) => registraVenda(casa, { intencao: 'venda', valor, cliente, aVista: true, ...extra }, dia);
    await vende(600, 'Ana', '2026-08-05'); await vende(400, 'Beto', '2026-08-20');
    await vende(700, 'Ana', '2026-09-03'); await vende(300, 'Caio', '2026-09-10'); await vende(120, 'Beto', '2026-09-25');
    await vende(800, 'Ana', '2025-09-10');
    await vende(200, 'Dora', '2026-09-01', { aVista: false, vencimentoEm: '2026-09-15' });
    const gasto = (valor, dia) => consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em)
      VALUES ($1, 'saida', $2, $3, $3, 'baixado', 'negocio', 'transporte_neg', $2, $3)`, [casa, valor, dia]);
    await gasto(100, '2026-08-10'); await gasto(700, '2026-09-10');
    await criaProduto(casa, { nome: 'Vaso Parado', preco: 50, custo: 20, estoque: 5, estoque_minimo: 0 });

    const d = await dadosDoMes(casa, '2026-10-01');
    confere('setembro: faturou 1.320 (1.120 à vista + 200 fiado), agosto 1.000, set/2025 800', d.atual.faturamento === 1320 && d.anterior.faturamento === 1000 && d.anoPassado.faturamento === 800, J(d.atual));
    confere('variação: +32% no mês e +65% no ano', d.varMes === 32 && d.varAno === 65, J({ m: d.varMes, a: d.varAno }));
    confere('margem: de 90% (900/1000) para 47% (620/1320)', d.anterior.margem === 90 && d.atual.margem === 47, J({ a: d.anterior.margem, b: d.atual.margem }));
    confere('a despesa que mais subiu: transporte e frete, +600', d.altas[0]?.dif === 600 && /Transporte/.test(d.altas[0].rotulo), J(d.altas));
    confere('os 3 clientes: Ana 700, Caio 300, Dora 200', J(d.clientes.map((c) => [c.nome, c.total])) === J([['Ana', 700], ['Caio', 300], ['Dora', 200]]), J(d.clientes));
    confere('vencidas: R$ 200 de 1 cliente; parado: Vaso (R$ 100 em estoque)', d.vencidas.valor === 200 && d.vencidas.clientes === 1 && d.parados[0]?.nome === 'Vaso Parado' && d.parados[0].parado === 100, J({ v: d.vencidas, p: d.parados }));
    const t = textoDoResumoDoMes(d);
    confere('o texto narra: faturou, % contra agosto e set/2025, margem caiu 43 pontos porque o frete subiu',
      /Setembro fechou/.test(t) && /Faturou \*R\$ 1\.320,00\* em 4 vendas, 32% a mais que agosto e 65% a mais que setembro de 2025/.test(t)
      && /margem caiu 43 pontos \(de 90% para 47%\), porque transporte e frete subiu R\$ 600,00/.test(t)
      && /Os 3 clientes que mais compraram: Ana \(R\$ 700,00\)/.test(t) && /R\$ 200,00 vencidos/.test(t) && /Vaso Parado/.test(t), t);

    const enviadas = [];
    const envia = { texto: async (para, corpo) => { enviadas.push({ para, corpo }); return true; }, modelo: async () => false };
    await consulta(`INSERT INTO uso (telefone, dia, mensagens) VALUES ($1, '2026-10-01', 1) ON CONFLICT DO NOTHING`, [tel]).catch(() => {});
    const semIa = async (x) => x;
    const r1 = await mandaResumoDoMes({ id: casa, negocio_nome: 'Loja' }, '2026-10-01', envia, { ia: semIa });
    confere('mandou para o dono pelo WhatsApp (envio falso) e deixou no painel', r1.saiu === 1 && enviadas[0]?.para === tel && /Faturou/.test(enviadas[0].corpo) && r1.aviso?.id, J(r1));
    const r2 = await mandaResumoDoMes({ id: casa, negocio_nome: 'Loja' }, '2026-10-02', envia, { ia: semIa });
    confere('uma vez por mês: no dia seguinte não repete', r2.ja === true && enviadas.length === 1, J(r2));
    // preferência "nenhum": só no painel
    await consulta(`DELETE FROM envio_diario WHERE casa_id = $1`, [casa]);
    await consulta(`UPDATE casa SET avisos_whatsapp = 'nenhum' WHERE id = $1`, [casa]);
    const r3 = await mandaResumoDoMes({ id: casa, negocio_nome: 'Loja' }, '2026-10-01', envia, { ia: semIa });
    confere('preferência "nenhum": não manda WhatsApp, fica como aviso no painel', r3.saiu === 0 && enviadas.length === 1 && r3.aviso && !r3.aviso.whatsapp, J(r3));
    // a IA reescreve o tom, mas não os números
    await consulta(`DELETE FROM envio_diario WHERE casa_id = $1`, [casa]);
    await consulta(`UPDATE casa SET avisos_whatsapp = 'importantes' WHERE id = $1`, [casa]);
    const inventa = async (x) => x.replace('1.320,00', '9.999,00');
    const r4 = await mandaResumoDoMes({ id: casa, negocio_nome: 'Loja' }, '2026-10-01', envia, { ia: inventa });
    confere('IA que muda número: vale o texto da regra', /1\.320,00/.test(r4.texto) && !/9\.999/.test(r4.texto), r4.texto);
    confere('mesmosNumeros: tom diferente com os mesmos números passa', mesmosNumeros('Faturou R$ 10,00 (5%)', 'Você faturou R$ 10,00, alta de 5%') && !mesmosNumeros('R$ 10', 'R$ 11'));
    await consulta('DELETE FROM uso WHERE telefone = $1', [tel]).catch(() => {});
  }

  console.log('\n(13) faturamento da IA = o do painel, com cashback/vale');
  {
    const { FERRAMENTAS } = await import('../src/analista/ferramentas.js');
    const { acessoDoPerfil } = await import('../src/perfis.js');
    const { resultado } = await import('../src/consultas.js');
    const { vendePdv } = await import('../src/pdv/venda.js');
    const { abreCaixa } = await import('../src/pdv/caixa.js');
    const casa = await novaCasa('Controles IA Painel', { plano: 'crm' });
    const cli = (await umaLinha(`INSERT INTO cliente (casa_id, nome) VALUES ($1, 'Lia') RETURNING id`, [casa])).id;
    await consulta(`INSERT INTO vale (casa_id, codigo, cliente_id, valor, saldo, origem) VALUES ($1, 'CASH2345', $2, 10, 10, 'cashback')`, [casa, cli]);
    const cx = await abreCaixa(casa, { operador: 'Ana', fundo: 0 });
    const v = await vendePdv(casa, { envio: crypto.randomUUID(), itens: [{ descricao: 'Kit', quantidade: 1, preco: 200 }], cliente: { id: cli },
      pagamentos: [{ forma: 'vale', valor: 10, vale: 'CASH2345' }, { forma: 'dinheiro', valor: 190, recebido: 190 }] }, { sessaoId: cx.id, pessoaId: null, hoje: HOJE });
    confere('venda de 200 com 10 de cashback', v.ok === true, J(v));
    const painel = (await resultado(casa, '2026-10-01', '2026-10-31')).faturamento;
    const ia = await FERRAMENTAS.find((f) => f.nome === 'vendas_resumo').roda({ casaId: casa, hoje: HOJE, acesso: acessoDoPerfil({ titular: true }) }, { de: '2026-10-01', ate: '2026-10-31', comparar: false });
    confere('IA e painel dizem 190 (a IA mostra o bruto 200 e os 10 de cashback à parte)', painel === 190 && ia.atual.faturamento === 190 && ia.atual.vendido_bruto === 200 && ia.atual.pago_com_vale_ou_cashback === 10, J({ painel, ia: ia.atual }));
  }

  console.log('\nnúmero da venda desfeita não é reaproveitado');
  {
    const { desfazOperacao, gravaOperacao, novaOperacao } = await import('../src/operacoes.js');
    const casa = await novaCasa('Controles Numeração');
    await registraVenda(casa, interpreta('vendi 10', HOJE), HOJE);
    const op = novaOperacao();
    const v2 = await registraVenda(casa, { ...interpreta('vendi 20', HOJE), operacaoId: op }, HOJE);
    await gravaOperacao({ id: op, casaId: casa, acao: 'venda', interpretacao: { valor: 20 } });
    const d = await desfazOperacao(casa, op);
    const v3 = await registraVenda(casa, interpreta('vendi 30', HOJE), HOJE);
    confere('venda nº 2 desfeita: a próxima é a nº 3, não outra nº 2', v2.numero === 2 && d.ok && v3.numero === 3, J({ v2: v2.numero, d: d.motivo, v3: v3.numero }));
  }

  console.log('\ndesfazer recebimento da caderneta feito no caixa');
  {
    const { desfazOperacao } = await import('../src/operacoes.js');
    const { abreCaixa, recebeNoCaixa, resumoDoCaixa } = await import('../src/pdv/caixa.js');
    const casa = await novaCasa('Controles Desfaz Caixa', { plano: 'pdv' });
    await registraVenda(casa, interpreta('vendi 50 fiado pra Maria', HOJE), HOJE);
    const maria = (await umaLinha(`SELECT id FROM cliente WHERE casa_id = $1 AND nome = 'Maria'`, [casa])).id;
    const cx = await abreCaixa(casa, { operador: 'Ana', fundo: 100 });
    const r = await recebeNoCaixa(casa, cx.id, { clienteId: maria, valor: 50, forma: 'dinheiro', hoje: HOJE });
    const antes = (await resumoDoCaixa(casa, cx.id)).esperado.dinheiro;
    const op = (await umaLinha(`SELECT id FROM operacao WHERE casa_id = $1 AND acao = 'recebimento' ORDER BY criada_em DESC LIMIT 1`, [casa])).id;
    const d = await desfazOperacao(casa, op);
    const depois = (await resumoDoCaixa(casa, cx.id)).esperado.dinheiro;
    const deve = (await umaLinha(`SELECT sum(valor - valor_baixado)::float AS d FROM movimento WHERE casa_id = $1 AND situacao = 'pendente'`, [casa])).d;
    confere('recebeu 50: esperado 150; desfeito: volta a 100 e a Maria deve 50 de novo', r.ok && antes === 150 && d.ok && depois === 100 && deve === 50, J({ r: r.erro, antes, d: d.motivo, depois, deve }));
  }
} catch (e) {
  falhou++;
  console.log('  FALHOU a suíte quebrou', e.stack ?? e.message);
} finally {
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
