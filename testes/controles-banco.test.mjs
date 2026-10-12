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
} catch (e) {
  falhou++;
  console.log('  FALHOU a suíte quebrou', e.stack ?? e.message);
} finally {
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
