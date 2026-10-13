/**
 * Custo e devolução (frente 2 da auditoria de 07/10/2026), direto nas funções:
 *   1. custo médio ponderado com 4 casas, kardex, desfazer a entrada, custo
 *      gravado no item da venda (PDV e WhatsApp);
 *   2. CMV no resultado no lugar da compra de mercadoria; valoração do estoque;
 *      margem do resumo diário sem o "100%" do que não tem custo;
 *   3. devolução como dedução da receita (DRE, gerencial, Simples, MEI);
 *   4. reembolso na forma original (dinheiro, dividida, cartão, caderneta,
 *      vale-troca, cashback);
 *   5. vale-troca e cashback no relatório do caixa (o que a loja deve).
 * Os números estão escritos no próprio teste para conferir à mão.
 */
import { randomUUID } from 'node:crypto';
const { consulta, transacao, fecha } = await import('../src/banco.js');
const { criaProduto } = await import('../src/cadastro.js');
const { custoMedioDepois, entradaDeEstoque, kardex } = await import('../src/estoque.js');
const { marcaOperacao, gravaOperacao, desfazOperacao, novaOperacao } = await import('../src/operacoes.js');
const { abreCaixa, resumoDoCaixa, fechaCaixa } = await import('../src/pdv/caixa.js');
const { vendePdv } = await import('../src/pdv/venda.js');
const { devolve, planoDoReembolso } = await import('../src/pdv/devolucao.js');
const { liquidaRecebiveis } = await import('../src/pdv/config.js');
const { credita } = await import('../src/crm/cashback.js');
const { registraVenda } = await import('../src/registro.js');
const { cmvDoPeriodo, devolucoesDoPeriodo, valoracaoDoEstoque } = await import('../src/cmv.js');
const { resultadoDoPeriodo } = await import('../src/resultado.js');
const { relDre } = await import('../src/relatorios.js');
const { dreGerencial } = await import('../src/gerencial.js');
const { fechamentoDoMes, resumoDoAno } = await import('../src/contabil/apuracao.js');
const { dadosDoDia, textoDaMargem } = await import('../src/diario.js');
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const amanha = new Date(Date.parse(`${hoje}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
const [ano, mes] = hoje.split('-').map(Number);
const chave = hoje.slice(0, 7);
const de = `${chave}-01`;
const ate = `${chave}-${String(new Date(Date.UTC(ano, mes, 0)).getUTCDate()).padStart(2, '0')}`;
const mesPassado = new Date(Date.UTC(ano, mes - 2, 15)).toISOString().slice(0, 10);
const casas = [];
const num = async (sql, p) => Number(Object.values((await consulta(sql, p)).rows[0] ?? { x: null })[0]);

async function novaCasa(nome, tipo = 'produto') {
  const id = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ($1, $1, $2, true, false, 'crm', '2099-12-31') RETURNING id`, [nome, tipo])).rows[0].id;
  casas.push(id);
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1, 'Caixa', 'dinheiro', 'negocio')`, [id]);
  return id;
}

try {
  console.log('\nregras puras');
  confere('custo médio: 10 a R$ 2 + 10 a R$ 4 = R$ 3', custoMedioDepois({ saldo: 10, custo: 2 }, 10, 4) === 3);
  confere('custo médio: saldo zerado → o custo da entrada', custoMedioDepois({ saldo: 0, custo: 9 }, 5, 1.2345) === 1.2345);
  confere('custo médio: 4 casas (3 a R$ 0,01 + 1 a R$ 0,02 = R$ 0,0125)', custoMedioDepois({ saldo: 3, custo: 0.01 }, 1, 0.02) === 0.0125);
  confere('custo médio: entrada sem custo não muda', custoMedioDepois({ saldo: 10, custo: 3 }, 5, null) === 3);
  let pl = planoDoReembolso(50, [{ forma: 'dinheiro', valor: 60 }, { forma: 'debito', valor: 40 }]);
  confere('dividida 60 dinheiro + 40 débito, devolve 50: 30 em dinheiro e 20 no débito', JSON.stringify(pl) === JSON.stringify([{ destino: 'dinheiro', valor: 30 }, { destino: 'debito', valor: 20 }]), JSON.stringify(pl));
  pl = planoDoReembolso(50, [{ forma: 'dinheiro', valor: 60 }, { forma: 'debito', valor: 40 }], 'pix');
  confere('escolha Pix: o dinheiro volta em Pix, o cartão continua no cartão', JSON.stringify(pl) === JSON.stringify([{ destino: 'pix', valor: 30 }, { destino: 'debito', valor: 20 }]), JSON.stringify(pl));
  pl = planoDoReembolso(50, [{ forma: 'dinheiro', valor: 60 }, { forma: 'debito', valor: 40 }], 'vale');
  confere('escolha vale-troca: tudo em vale (troca)', JSON.stringify(pl) === JSON.stringify([{ destino: 'vale', valor: 50 }]), JSON.stringify(pl));
  pl = planoDoReembolso(10, [{ forma: 'vale', valor: 10, origemVale: 'cashback' }, { forma: 'pix', valor: 10 }, { forma: 'caderneta', valor: 10 }], 'dinheiro');
  confere('cashback volta cashback, caderneta abate, Pix pela escolha (3,33 + 3,33 + 3,34)', JSON.stringify(pl) === JSON.stringify([{ destino: 'cashback', valor: 3.33 }, { destino: 'dinheiro', valor: 3.33 }, { destino: 'caderneta', valor: 3.34 }]), JSON.stringify(pl));
  confere('margem: só serviço sem custo → "sem custo cadastrado"', textoDaMargem({ margem: null, semCusto: 50 }) === ' · margem: sem custo cadastrado');
  confere('margem: parte sem custo é dita', textoDaMargem({ margem: 40, semCusto: 50 }).includes('40%') && textoDaMargem({ margem: 40, semCusto: 50 }).includes('R$ 50,00 sem custo cadastrado'), textoDaMargem({ margem: 40, semCusto: 50 }));

  // ------------------------------------------------------------------ loja A
  const A = await novaCasa('Loja Custo Teste');
  console.log('\n1. custo médio e kardex');
  const caneta = (await criaProduto(A, { nome: 'Caneta Custo', preco: 10, custo: 2, estoque: 10, estoque_minimo: 0 })).produto;
  await entradaDeEstoque(A, { produto: 'Caneta Custo', quantidade: 10, custoUnitario: 4 });
  const custo = () => num('SELECT custo::float FROM produto WHERE id = $1', [caneta.id]);
  const saldo = () => num('SELECT estoque::float FROM produto WHERE id = $1', [caneta.id]);
  confere('10 a R$ 2 + 10 a R$ 4: custo médio R$ 3,0000, saldo 20', (await custo()) === 3 && (await saldo()) === 20);
  let k = await kardex(A, caneta.id);
  confere('kardex da entrada: custo da unidade 4, médio antes 2 e depois 3, estoque vale R$ 60', k.linhas[0].custo_unitario === 4 && k.linhas[0].custo_anterior === 2 && k.linhas[0].custo_medio === 3 && k.linhas[0].valorEstoque === 60 && k.produto.valor === 60, JSON.stringify(k.linhas[0]));

  // entrada pelo Histórico (operação) e desfazer: volta o custo de antes
  const op = novaOperacao();
  await transacao(async (c) => {
    await entradaDeEstoque(A, { produto: 'Caneta Custo', quantidade: 10, custoUnitario: 6 }, c);
    await marcaOperacao(c, A, op);
  });
  await gravaOperacao({ id: op, casaId: A, origem: 'web', acao: 'entrada', interpretacao: {} });
  confere('mais 10 a R$ 6: (20 × 3 + 10 × 6) ÷ 30 = R$ 4', (await custo()) === 4 && (await saldo()) === 30);
  const dz = await desfazOperacao(A, op);
  confere('desfazer a entrada: saldo 20 e o custo volta a R$ 3', dz.ok && (await custo()) === 3 && (await saldo()) === 20, JSON.stringify(dz));
  await entradaDeEstoque(A, { produto: 'Caneta Custo', quantidade: 20, custoUnitario: 3 });
  confere('mais 20 a R$ 3: custo R$ 3, saldo 40', (await custo()) === 3 && (await saldo()) === 40);

  console.log('\nvendas: o custo do momento no item');
  const cx = await abreCaixa(A, { operador: 'Teste', fundo: 0 });
  const ctx = { sessaoId: cx.id, pessoaId: null, vendedorId: null, acesso: null, hoje, crm: false };
  const it = (q) => ({ produtoId: caneta.id, descricao: caneta.nome, quantidade: q, preco: 10, precoTabela: 10 });
  const pdv = async (q, pagamentos, extra = {}) => { const r = await vendePdv(A, { envio: randomUUID(), itens: [it(q)], pagamentos, ...extra }, ctx); if (!r.ok) throw new Error(JSON.stringify(r)); return r.vendaId; };
  const s1 = await pdv(5, [{ forma: 'dinheiro', valor: 50 }]);
  confere('PDV: o item grava custo R$ 3 e a venda, custo total R$ 15', (await num('SELECT custo_unitario::float FROM venda_item WHERE venda_id = $1', [s1])) === 3 && (await num('SELECT custo_total::float FROM venda WHERE id = $1', [s1])) === 15);
  k = await kardex(A, caneta.id);
  confere('kardex da venda: saída de 5 pelo custo médio R$ 3, saldo 35', k.linhas[0].tipo === 'saida' && k.linhas[0].movimento === -5 && k.linhas[0].custo_unitario === 3 && k.linhas[0].saldo === 35, JSON.stringify(k.linhas[0]));
  const w = await registraVenda(A, { produto: 'Caneta Custo', quantidade: 2, valor: 20, precoUnitario: 10 }, hoje);
  const s2 = (await consulta('SELECT id FROM venda WHERE casa_id = $1 AND numero = $2', [A, w.numero])).rows[0]?.id;
  confere('WhatsApp: o item grava custo R$ 3', s2 && (await num('SELECT custo_unitario::float FROM venda_item WHERE venda_id = $1', [s2])) === 3, JSON.stringify(w).slice(0, 200));
  const s3 = await pdv(4, [{ forma: 'dinheiro', valor: 24 }, { forma: 'debito', valor: 16, bandeira: 'visa' }]);
  const s4 = await pdv(2, [{ forma: 'credito', valor: 20, parcelas: 2, bandeira: 'visa' }]);
  const s5 = await pdv(3, [{ forma: 'caderneta', valor: 30 }], { cliente: { nome: 'Ana Custo' } });
  const ana = (await consulta('SELECT cliente_id FROM venda WHERE id = $1', [s5])).rows[0].cliente_id;
  // compra de mercadoria de R$ 5.000: vira estoque, não custo
  await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em)
    VALUES ($1, 'saida', 5000, $2, $2, 'baixado', 'negocio', 'mercadoria', 5000, $2)`, [A, hoje]);
  let r = await resultadoDoPeriodo(A, de, ate);
  confere('CMV antes das devoluções: 16 canetas × R$ 3 = R$ 48', (await cmvDoPeriodo(A, de, ate)) === 48 && r.cmv === 48, r.cmv);
  confere('compra de R$ 5.000 com vendas de R$ 160: custo é o CMV (R$ 48), não a compra; lucro bruto R$ 112', r.faturamento === 160 && r.custos === 48 && r.lucroBruto === 112, JSON.stringify({ f: r.faturamento, c: r.custos, l: r.lucroBruto }));

  console.log('\n4. devoluções na forma original');
  const item = async (v) => (await consulta('SELECT id FROM venda_item WHERE venda_id = $1', [v])).rows[0].id;
  const dev = async (v, q, reembolso = 'original') => { const x = await devolve(A, { vendaId: v, itens: [{ id: await item(v), quantidade: q }], reembolso }, ctx); if (!x.ok) throw new Error(JSON.stringify(x)); return x; };
  const reembolsos = () => consulta(`SELECT c.papel, m.valor::float AS valor FROM movimento m LEFT JOIN carteira c ON c.id = m.carteira_id
      WHERE m.casa_id = $1 AND m.categoria = 'reembolso' AND m.cancelado_em IS NULL ORDER BY m.criado_em`, [A]).then((x) => x.rows);
  let d = await dev(s1, 1);
  confere('dinheiro: R$ 10 saem da gaveta como reembolso (não despesa)', d.reembolso === 'dinheiro' && JSON.stringify(await reembolsos()) === JSON.stringify([{ papel: 'gaveta', valor: 10 }]), JSON.stringify(await reembolsos()));
  confere('o estoque volta pelo custo médio vigente (R$ 3) e o item devolvido leva o custo da venda', (await custo()) === 3
    && (await num('SELECT custo_unitario::float FROM devolucao_item WHERE devolucao_id = $1', [d.id])) === 3);

  const taxaDebito = () => num(`SELECT valor::float FROM movimento WHERE venda_id = $1 AND categoria = 'taxas_cartao' AND cancelado_em IS NULL`, [s3]);
  const taxaAntes = await taxaDebito();
  d = await dev(s3, 2);
  const parcDeb = await num(`SELECT valor::float FROM movimento WHERE venda_id = $1 AND auto_liquida AND tipo = 'entrada' AND cancelado_em IS NULL`, [s3]);
  confere('dividida (24 dinheiro + 16 débito), devolve 20: R$ 12 em dinheiro e R$ 8 abatidos do débito a receber (16 → 8)',
    d.reembolso === 'misto' && JSON.stringify(d.formas.map((f) => [f.forma, f.valor]).sort()) === JSON.stringify([['debito', 8], ['dinheiro', 12]]) && parcDeb === 8, JSON.stringify({ f: d.formas, parcDeb }));
  confere('a taxa do débito cai pela metade', Math.abs((await taxaDebito()) - Math.round(taxaAntes * 50) / 100) < 0.011, `${taxaAntes} → ${await taxaDebito()}`);

  d = await dev(s4, 1);
  const parcelas = (await consulta(`SELECT valor::float AS valor, cancelado_em IS NOT NULL AS cancelada FROM movimento WHERE venda_id = $1 AND auto_liquida AND tipo = 'entrada' ORDER BY data_caixa`, [s4])).rows;
  confere('crédito 2x de R$ 10, devolve 10: a 2ª parcela (ainda não caiu) é abatida; nenhum dinheiro sai', d.reembolso === 'credito'
    && parcelas[0].valor === 10 && !parcelas[0].cancelada && parcelas[1].cancelada && (await reembolsos()).length === 2, JSON.stringify(parcelas));
  confere('a taxa da parcela estornada some', (await num(`SELECT count(*) FROM movimento WHERE venda_id = $1 AND categoria = 'taxas_cartao' AND cancelado_em IS NULL`, [s4])) === 1);

  d = await dev(s5, 1);
  confere('caderneta de R$ 30, devolve 10: a dívida da Ana cai para R$ 20 e não sai dinheiro', d.reembolso === 'caderneta'
    && (await num(`SELECT sum(valor - valor_baixado)::float FROM movimento WHERE cliente_id = $1 AND situacao = 'pendente' AND cancelado_em IS NULL`, [ana])) === 20
    && (await reembolsos()).length === 2);

  d = await dev(s2, 1, 'vale');
  confere('venda do WhatsApp em dinheiro, cliente quer trocar: vale-troca de R$ 10', d.reembolso === 'vale' && d.vale?.valor === 10, JSON.stringify(d));
  const s6 = await pdv(1, [{ forma: 'vale', valor: 10, vale: d.vale.codigo }]);
  confere('o vale paga a próxima compra (saldo 0)', (await num('SELECT saldo::float FROM vale WHERE casa_id = $1 AND codigo = $2', [A, d.vale.codigo])) === 0);

  await transacao((c) => credita(c, A, { clienteId: ana, valor: 10, hoje, dias: 90 }));
  const cb = (await consulta(`SELECT codigo FROM vale WHERE casa_id = $1 AND cliente_id = $2 AND origem = 'cashback'`, [A, ana])).rows[0].codigo;
  const s7 = await pdv(2, [{ forma: 'vale', valor: 10, vale: cb }, { forma: 'pix', valor: 10 }], { cliente: { id: ana } });
  d = await dev(s7, 2);
  confere('paga com 10 de cashback + 10 Pix, devolve tudo: R$ 10 voltam ao cashback e R$ 10 saem em Pix',
    JSON.stringify(d.formas.map((f) => [f.forma, f.valor]).sort()) === JSON.stringify([['cashback', 10], ['pix', 10]])
    && (await num(`SELECT saldo::float FROM vale WHERE casa_id = $1 AND codigo = $2`, [A, cb])) === 10
    && (await reembolsos()).some((x) => x.papel === 'banco' && x.valor === 10), JSON.stringify(d.formas));

  console.log('\n2 e 3. CMV e devolução no resultado');
  // receita bruta: 160 + vale-troca 10 + Pix 10 da s7 (o cashback não é receita) = 180;
  // devoluções que deduzem: 10 + 20 + 10 + 10 + 10 + 10 (Pix; o cashback não) = 70
  r = await resultadoDoPeriodo(A, de, ate);
  confere('devoluções do mês: R$ 70 (a parte em cashback não deduz)', (await devolucoesDoPeriodo(A, de, ate)) === 70 && r.devolucoes === 70, r.devolucoes);
  confere('CMV: 19 vendidas − 8 devolvidas = 11 × R$ 3 = R$ 33', (await cmvDoPeriodo(A, de, ate)) === 33 && r.cmv === 33, r.cmv);
  confere('faturamento líquido R$ 110 (180 − 70), custo R$ 33, lucro bruto R$ 77', r.receitaBruta === 180 && r.faturamento === 110 && r.custos === 33 && r.lucroBruto === 77,
    JSON.stringify({ rb: r.receitaBruta, f: r.faturamento, c: r.custos, l: r.lucroBruto }));
  const taxas = await num(`SELECT COALESCE(sum(valor), 0)::float FROM movimento WHERE casa_id = $1 AND categoria = 'taxas_cartao' AND cancelado_em IS NULL`, [A]);
  confere('o reembolso não é despesa: as despesas são só as taxas do cartão', Math.abs(r.despesas - taxas) < 0.005 && !r.categorias.some((x) => x.id === 'reembolso'), `${r.despesas} vs ${taxas}`);
  const g = (await dreGerencial(A, hoje)).atual;
  confere('DRE gerencial: receita bruta 180 − deduções 70 = receita líquida 110; CMV nos custos variáveis', g.receitaBruta === 180 && g.deducoes === 70 && g.receitaLiquida === 110
    && g.grupos.custo_variavel.categorias.some((x) => x.id === 'cmv' && x.total === 33) && !g.grupos.custo_variavel.categorias.some((x) => x.id === 'mercadoria'), JSON.stringify({ rb: g.receitaBruta, d: g.deducoes }));
  const dre = await relDre(A, hoje);
  confere('DRE da tela: faturamento 180, devoluções 70, receita líquida 110, e a compra de R$ 5.000 aparece como estoque', dre.atual.faturamento === 180 && dre.atual.devolucoes === 70
    && dre.atual.receitaLiquida === 110 && dre.atual.compraParaEstoque === 5000, JSON.stringify(dre.atual));
  const val = await valoracaoDoEstoque(A);
  confere('valoração do estoque: 29 canetas × R$ 3 = R$ 87', (await saldo()) === 29 && val.total === 87, `${await saldo()} · ${val.total}`);

  console.log('\nSimples e MEI');
  const f = await fechamentoDoMes(A, chave);
  // vendas pelo total: 50 + 20 + 40 + 20 + 30 + 10 + 20 = 190; devoluções (todas as formas) 80
  confere('apuração do mês: vendas 190 − devoluções 80 = receita bruta 110 (revenda 110)', f.receitas.bruta === 190 && f.receitas.devolucoes === 80 && f.receitas.total === 110 && f.receitas.porNatureza.revenda === 110, JSON.stringify(f.receitas).slice(0, 300));
  const anoR = await resumoDoAno(A, ano);
  confere('teto do MEI conta a receita líquida das devoluções (R$ 110)', anoR.receitas.total === 110 && anoR.mei?.receita === 110, JSON.stringify(anoR.mei));
  // Simples: a venda do mês passado de 1.000 com devolução de 100 → RBT12 de 900 (proporcional a 1 mês: × 12)
  await consulta(`UPDATE casa SET regime_tributario = 'simples' WHERE id = $1`, [A]);
  await consulta(`INSERT INTO venda (casa_id, numero, data, status, total, custo_total) VALUES ($1, 900, $2, 'confirmada', 1000, 0)`, [A, mesPassado]);
  await consulta(`INSERT INTO devolucao (casa_id, numero, valor, reembolso, data) VALUES ($1, 900, 100, 'dinheiro', $2)`, [A, mesPassado]);
  const fs = await fechamentoDoMes(A, chave);
  confere('Simples: RBT12 líquido das devoluções (900 × 12 = 10.800) e DAS sobre a receita líquida (110)', fs.simples?.rbt12 === 10800 && fs.simples.linhas[0]?.receita === 110, JSON.stringify(fs.simples));

  console.log('\n5. vales no caixa');
  let z = await resumoDoCaixa(A, cx.id);
  confere('devoluções do turno: 6 (a dividida conta uma vez)', z.devolucoes.quantas === 6, z.devolucoes.quantas);
  confere('gaveta: 50 + 24 − 10 − 12 = R$ 52', z.esperado.dinheiro === 52, z.esperado.dinheiro);
  confere('vale-troca: R$ 10 emitido e R$ 10 usado no turno; cashback R$ 10 devolvido e R$ 10 usado', z.vales.troca.emitido === 10 && z.vales.troca.usado === 10 && z.vales.cashback.emitido === 10 && z.vales.cashback.usado === 10, JSON.stringify(z.vales));
  confere('a loja deve R$ 0 em vale-troca e R$ 10 em cashback', z.vales.emAberto.troca === 0 && z.vales.emAberto.cashback === 10, JSON.stringify(z.vales.emAberto));
  const fz = await fechaCaixa(A, cx.id, { contado: { dinheiro: 52 }, hoje });
  await transacao((c) => credita(c, A, { clienteId: ana, valor: 5, hoje, dias: 90 }));
  z = await resumoDoCaixa(A, cx.id);
  confere('Z fechado guarda o que a loja devia no fechamento (cashback dado depois não muda o Z)', fz.ok && z.vales.emAberto.cashback === 10, JSON.stringify(z.vales.emAberto));

  console.log('\nmargem do resumo diário');
  const dia = await dadosDoDia(A, amanha);
  // itens com custo: 190 vendidos, custo 19 × 3 = 57 (menos a venda direta de 1.000 do mês passado, fora do dia)
  confere('loja: margem do dia sobre o que tem custo: (190 − 57) ÷ 190 = 70%', dia.dia.margem === 70 && !dia.dia.semCusto, JSON.stringify(dia.dia));
  const B = await novaCasa('Serviço Custo Teste', 'servico');
  await registraVenda(B, { valor: 50 }, hoje);
  const diaB = await dadosDoDia(B, amanha);
  confere('serviço sem custo: margem "sem custo cadastrado", não 100%', diaB.dia.margem === null && diaB.dia.semCusto === 50 && textoDaMargem(diaB.dia) === ' · margem: sem custo cadastrado', JSON.stringify(diaB.dia));
  await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em)
    VALUES ($1, 'saida', 300, $2, $2, 'baixado', 'negocio', 'mercadoria', 300, $2)`, [B, hoje]);
  const rB = await resultadoDoPeriodo(B, de, ate);
  confere('quem não controla estoque: a compra de insumo continua custo (R$ 300)', rB.custos === 300 && rB.cmv === null, JSON.stringify({ c: rB.custos, cmv: rB.cmv }));

  console.log('\n4 casas na venda');
  const C = await novaCasa('Ferragem Custo Teste');
  await entradaDeEstoque(C, { produto: 'Arruela Custo', quantidade: 1000, custoUnitario: 0.015 });
  const arr = (await consulta(`SELECT id, custo::float AS custo FROM produto WHERE casa_id = $1`, [C])).rows[0];
  await consulta('UPDATE produto SET preco = 0.05 WHERE id = $1', [arr.id]);
  const cxC = await abreCaixa(C, { operador: 'Teste', fundo: 0 });
  const vC = await vendePdv(C, { envio: randomUUID(), itens: [{ produtoId: arr.id, descricao: 'Arruela', quantidade: 100, preco: 0.05, precoTabela: 0.05 }], pagamentos: [{ forma: 'dinheiro', valor: 5 }] },
    { ...ctx, sessaoId: cxC.id });
  confere('arruela de R$ 0,015 fica R$ 0,0150 (não R$ 0,02), no produto e no item vendido; 100 custam R$ 1,50', arr.custo === 0.015
    && (await num('SELECT custo_unitario::float FROM venda_item WHERE venda_id = $1', [vC.vendaId])) === 0.015
    && (await cmvDoPeriodo(C, de, ate)) === 1.5, `${arr.custo}`);

  console.log('\ncartão que já caiu');
  const vD = await vendePdv(C, { envio: randomUUID(), itens: [{ produtoId: arr.id, descricao: 'Arruela', quantidade: 200, preco: 0.05, precoTabela: 0.05 }], pagamentos: [{ forma: 'debito', valor: 10, bandeira: 'visa' }] },
    { ...ctx, sessaoId: cxC.id });
  await liquidaRecebiveis('2099-12-31', C);
  const iD = (await consulta('SELECT id FROM venda_item WHERE venda_id = $1', [vD.vendaId])).rows[0].id;
  const dD = await devolve(C, { vendaId: vD.vendaId, itens: [{ id: iD, quantidade: 100 }], reembolso: 'original' }, { ...ctx, sessaoId: cxC.id });
  const saiu = (await consulta(`SELECT c.papel, m.valor::float AS valor FROM movimento m JOIN carteira c ON c.id = m.carteira_id WHERE m.casa_id = $1 AND m.categoria = 'reembolso'`, [C])).rows;
  confere('débito já depositado, devolve R$ 5: o estorno sai da conta da maquininha (reembolso, fora da DRE)', dD.ok && dD.reembolso === 'debito'
    && JSON.stringify(saiu) === JSON.stringify([{ papel: 'maquininha', valor: 5 }])
    && (await num(`SELECT count(*) FROM devolucao_abatimento WHERE casa_id = $1`, [C])) === 0, JSON.stringify({ dD, saiu }).slice(0, 300));
} catch (e) {
  confere('a suíte quebrou', false, e.stack);
} finally {
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch((e) => console.log('limpeza:', e.message));
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
