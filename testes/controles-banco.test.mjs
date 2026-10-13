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
} catch (e) {
  falhou++;
  console.log('  FALHOU a suíte quebrou', e.stack ?? e.message);
} finally {
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
