/**
 * O catálogo do "Pergunte-me" com banco, SEM chave de IA: as 9 perguntas do
 * dono (repor, em falta, mais vendido, quem deve há mais de 30 dias, mais
 * inadimplentes, quem paga à vista, quem paga em dia, caixa em N dias,
 * fornecedor da semana) com os números conferidos, e todas as outras
 * intenções do catálogo respondendo sem erro — com dado e sem dado.
 */
const { consulta, fecha } = await import('../src/banco.js');
const { criaProduto } = await import('../src/cadastro.js');
const { cadastraProduto } = await import('../src/estoque.js');
const { qualPergunta } = await import('../src/perguntas.js');
const { respondePergunta } = await import('../src/perguntas-dados.js');
const { acessoDoPerfil } = await import('../src/perfis.js');
const { PLANOS } = await import('../src/planos.js');
const { FERRAMENTAS, usa } = await import('../src/analista/ferramentas.js');
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); } else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 900)}`); }
};
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const dia = (n) => new Date(Date.parse(`${hoje}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const dow = new Date(Date.parse(`${hoje}T12:00:00Z`)).getUTCDay();
const fimDaSemana = dia((7 - dow) % 7); // domingo
const casas = [];

try {
  const nova = async (nome) => (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ($1,$1,'ambos',true,false,'crm','2099-12-31') RETURNING id`, [nome])).rows[0].id;
  const casa = await nova('Catálogo'), vazia = await nova('Catálogo Vazio');
  casas.push(casa, vazia);
  for (const c of casas) await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
  const cli = async (nome) => (await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,$2) RETURNING id`, [casa, nome])).rows[0].id;
  const ana = await cli('Ana Pontual'), beto = await cli('Beto Atrasado'), caio = await cli('Caio Vista'), dora = await cli('Dora Velha');
  const forn = async (nome) => (await consulta(`INSERT INTO fornecedor (casa_id, nome) VALUES ($1,$2) RETURNING id`, [casa, nome])).rows[0].id;
  const silva = await forn('Distribuidora Silva'), luz = await forn('Companhia de Luz');

  const prod = async (d) => (await criaProduto(casa, d)).produto;
  const camiseta = await prod({ nome: 'Camiseta Preta', preco: 50, custo: 20, estoque: 3, estoque_minimo: 5 });
  const meia = await prod({ nome: 'Meia Branca', preco: 10, custo: 4, estoque: 25, estoque_minimo: 2 });
  const bone = await prod({ nome: 'Boné Azul', preco: 30, custo: 10, estoque: 40 });
  const brinde = await prod({ nome: 'Chaveiro Brinde', preco: 5, custo: 8, estoque: 10 });
  const servico = (await cadastraProduto(casa, { nome: 'Ajuste de Barra', preco: 25, custo: 0, tipo: 'servico' })).produto;
  // grade: Calça Jeans P e M
  const grade = (await consulta(`INSERT INTO produto_grade (casa_id, nome, eixos) VALUES ($1,'Calça Jeans','[{"nome":"Tamanho","valores":["P","M"]}]') RETURNING id`, [casa])).rows[0].id;
  const calca = async (t, est) => {
    const p = await prod({ nome: `Calça Jeans ${t}`, preco: 120, custo: 60, estoque: est });
    await consulta(`UPDATE produto SET grade_id = $2, atributos = $3 WHERE id = $1`, [p.id, grade, JSON.stringify({ Tamanho: t })]);
    return p;
  };
  const calcaP = await calca('P', 0), calcaM = await calca('M', 5);

  let num = 0;
  const venda = async ({ data, cliente = null, pagamento = 'pix', prazo = null, itens }) => {
    const total = itens.reduce((s, i) => s + i.q * i.preco, 0);
    const custo = itens.reduce((s, i) => s + i.q * (i.p.custo ?? 0), 0);
    const v = (await consulta(`INSERT INTO venda (casa_id, numero, cliente_id, data, status, total, custo_total, forma_pagamento)
      VALUES ($1,$2,$3,$4,'confirmada',$5,$6,$7) RETURNING id`, [casa, ++num, cliente, data, total, custo, pagamento])).rows[0].id;
    for (const i of itens) {
      await consulta(`INSERT INTO venda_item (venda_id, casa_id, produto_id, descricao, quantidade, preco_unitario, custo_unitario)
        VALUES ($1,$2,$3,$4,$5,$6,$7)`, [v, casa, i.p.id, i.p.nome, i.q, i.preco, i.custo ?? i.p.custo ?? 0]);
      if (i.p.tipo !== 'servico') await consulta(`INSERT INTO estoque_movimento (casa_id, produto_id, tipo, quantidade, venda_id, criado_em) VALUES ($1,$2,'saida',$3,$4,$5::date + time '12:00')`, [casa, i.p.id, -i.q, v, data]);
    }
    // a prazo: a conta a receber com o vencimento e, se paga, quando
    if (prazo) {
      await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em, cliente_id, venda_id)
        VALUES ($1,'entrada',$2,$3,$4,$5,'negocio','venda',$6,$7,$8,$9)`,
      [casa, total, data, prazo.vence, prazo.pago ? 'baixado' : 'pendente', prazo.pago ? total : 0, prazo.pago ?? null, cliente, v]);
    } else {
      await consulta(`INSERT INTO venda_pagamento (casa_id, venda_id, forma, valor) VALUES ($1,$2,$3,$4)`, [casa, v, pagamento, total]);
      await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em, cliente_id, venda_id)
        VALUES ($1,'entrada',$2,$3,$3,'baixado','negocio','venda',$2,$3,$4,$5)`, [casa, total, data, cliente, v]);
    }
    return v;
  };
  // Meia: a campeã em quantidade (25 un) — e zera hoje
  await venda({ data: dia(-2), cliente: caio, itens: [{ p: meia, q: 15, preco: 10 }] });
  await venda({ data: dia(-1), cliente: caio, pagamento: 'dinheiro', itens: [{ p: meia, q: 10, preco: 10 }] });
  await venda({ data: dia(-3), itens: [{ p: camiseta, q: 4, preco: 50 }, { p: calcaM, q: 2, preco: 120 }, { p: calcaP, q: 3, preco: 120 }] });
  await venda({ data: dia(-4), itens: [{ p: brinde, q: 2, preco: 5 }, { p: servico, q: 2, preco: 25 }] });
  // Ana: 3 compras a prazo pagas em dia
  for (const d of [-90, -60, -30]) await venda({ data: dia(d), cliente: ana, pagamento: 'prazo', prazo: { vence: dia(d + 10), pago: dia(d + 9) }, itens: [{ p: bone, q: 1, preco: 30 }] });
  // Beto: pagou atrasado e deve 2 contas vencidas (45 e 12 dias)
  await venda({ data: dia(-100), cliente: beto, pagamento: 'prazo', prazo: { vence: dia(-90), pago: dia(-70) }, itens: [{ p: bone, q: 2, preco: 30 }] });
  await venda({ data: dia(-75), cliente: beto, pagamento: 'prazo', prazo: { vence: dia(-45) }, itens: [{ p: camiseta, q: 4, preco: 50 }] });
  await venda({ data: dia(-40), cliente: beto, pagamento: 'prazo', prazo: { vence: dia(-12) }, itens: [{ p: bone, q: 1, preco: 30 }] });
  // Dora: deve uma conta pequena há 35 dias
  await venda({ data: dia(-50), cliente: dora, pagamento: 'prazo', prazo: { vence: dia(-35) }, itens: [{ p: bone, q: 1, preco: 30 }] });
  await consulta(`UPDATE produto SET estoque = 0 WHERE id = $1`, [meia.id]);

  // contas a pagar: Silva vence esta semana (2), a luz também; uma de antes, vencida
  const pagar = (valor, data, f, cat = 'mercadoria') => consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, fornecedor_id)
    VALUES ($1,'saida',$2,$3,$3,'pendente','negocio',$4,0,$5)`, [casa, valor, data, cat, f]);
  await pagar(800, hoje, silva);
  await pagar(400, fimDaSemana, silva);
  await pagar(150, fimDaSemana, luz, 'estrutura');
  await pagar(90, dia(-5), luz, 'estrutura');
  await pagar(5000, dia(20), silva);
  await consulta('UPDATE casa SET caixa_ajuste = 2000 - (SELECT COALESCE(sum(CASE WHEN tipo = $2 THEN valor ELSE -valor END), 0) FROM movimento WHERE casa_id = $1 AND situacao = $3 AND bolso = $4), caixa_informado_em = now() WHERE id = $1',
    [casa, 'entrada', 'baixado', 'negocio']);

  const dono = acessoDoPerfil({ titular: true });
  const plano = { ...PLANOS.crm, codigo: 'crm' };
  const pergunta = async (frase, c = casa) => {
    const q = qualPergunta(frase, hoje, { semPerguntar: true });
    if (!q) return `(não entendeu: ${frase})`;
    return respondePergunta(c, q, hoje, { plano, acesso: dono });
  };

  console.log('\nas 9 perguntas do dono');
  let r = await pergunta('o que preciso repor?');
  confere('repor: a camiseta abaixo do mínimo', /Camiseta Preta/.test(r), r);
  r = await pergunta('qual produto está em falta?');
  confere('em falta: a meia e a calça P zeradas', /Em falta agora: 2 produtos/.test(r) && /Meia Branca/.test(r) && /Calça Jeans P/.test(r), r);
  confere('em falta: estima o que deixou de vender', /sem vender/.test(r) && /estimativa/.test(r), r);
  r = await pergunta('qual produto que mais vendo?');
  confere('mais vendido: a meia (25 un)', /^\*Produtos mais vendidos[^\n]*\n1\. Meia Branca — 25 un/.test(r), r);
  r = await pergunta('quem me deve há mais de 30 dias?');
  confere('mais de 30 dias: Beto e Dora, não a Ana', /Beto Atrasado/.test(r) && /Dora Velha/.test(r) && !/Ana/.test(r), r);
  r = await pergunta('quem está devendo faz mais de um mês?');
  confere('faz mais de um mês: o mesmo filtro', /há mais de 30 dias/.test(r) && /Beto Atrasado/.test(r), r);
  r = await pergunta('quais os clientes que são mais inadimplentes?');
  confere('mais inadimplentes: Beto primeiro (R$ 230 vencido)', /1\. Beto Atrasado — deve R\$ 230,00 vencido há 45 dias/.test(r), r);
  confere('mais inadimplentes: Dora em segundo, Ana fora', /2\. Dora Velha/.test(r) && !/Ana Pontual/.test(r), r);
  r = await pergunta('quais os clientes que pagam à vista?');
  confere('à vista: o Caio sempre à vista', /Sempre à vista[^]*Caio Vista/.test(r), r);
  confere('à vista: Ana e Beto compram a prazo', /a prazo ou fiado[^]*(Ana Pontual|Beto Atrasado)/.test(r) && !/Sempre à vista[^*]*Ana Pontual/.test(r), r);
  r = await pergunta('quais os clientes que pagam em dia?');
  confere('em dia: a Ana (3 de 3)', /Ana Pontual: 3 de 3 contas em dia/.test(r) && !/Beto/.test(r), r);
  r = await pergunta('como estará meu caixa em 15 dias?');
  confere('caixa em 15 dias: saldo 2000, sai 1440 (com a vencida)', /Caixa nos próximos 15 dias/.test(r) && /Saldo hoje: R\$ 2\.000,00/.test(r) && /R\$ 1\.440,00/.test(r) && /R\$ 560,00/.test(r), r);
  r = await pergunta('qual o dia mais apertado do caixa?');
  confere('dia mais apertado: aparece', /Dia mais apertado/.test(r), r);
  r = await pergunta('quanto e qual fornecedor devo pagar nesta semana?');
  confere('fornecedor da semana: Silva R$ 1.200 e a luz', /Distribuidora Silva: R\$ 1\.200,00/.test(r) && /Companhia de Luz: R\$ 150,00/.test(r), r);
  confere('fornecedor da semana: avisa a vencida de antes', /conta vencida de antes[^\n]*R\$ 90,00/.test(r) && !/5\.000/.test(r), r);

  console.log('\nas outras intenções, com dado');
  const com = {
    'quantos dias de estoque tenho?': /Para quantos dias dá o estoque/,
    'qual a curva ABC?': /Curva ABC dos produtos/,
    'vendo algo abaixo do custo?': /Chaveiro Brinde/,
    'que tamanho mais vende?': /Tamanho:\* P \(3\)/,
    'qual serviço mais faço?': /Ajuste de Barra/,
    'tenho conta atrasada?': /Contas a pagar atrasadas: R\$ 90,00/,
    'quem compra toda semana?': /Ainda não dá|Clientes que mais voltam/,
    'posso vender fiado pro Beto Atrasado?': /Não venda a prazo agora/,
    'posso vender fiado pra Ana Pontual?': /Pode vender a prazo/,
    'vendas por canal': /WhatsApp e painel/,
    'tem algo que eu deva saber?': /atenção|Nada pedindo/,
    'como cadastro um produto?': /💡|Não tenho um passo a passo/,
    'quanto vou pagar de imposto?': /Imposto de/,
    'estou perto do limite do MEI?': /Limite do MEI/,
    'o que falta pro contador?': /Fechamento de/,
  };
  for (const [f, re] of Object.entries(com)) {
    r = await pergunta(f);
    confere(f, re.test(r), r);
  }

  console.log('\nsem dado: responde, não quebra');
  const frases = ['o que ficou mais caro pra comprar?', 'quantas trocas tive?', 'a promoção funcionou?', 'qual loja vende mais?', 'quanto tem na filial?',
    'a campanha deu resultado?', 'quais minhas contas fixas?', 'o que tá esperando minha aprovação?', 'o que falta conciliar?', 'qual a DRE do mês?',
    'quanto preciso vender pra empatar?', 'o orçamento do mês estourou?', 'como vai fechar o ano?', 'o caixa fechou certo?', 'teve algo estranho no caixa?',
    'quem mais cancela no caixa?', 'quantos consertos em aberto?', 'quem estourou o limite?', 'quais clientes pagam em dia?', 'quais clientes pagam à vista?',
    'qual produto está em falta?', 'quantos dias de estoque tenho?', 'qual a curva ABC?', 'que tamanho mais vende?', 'quais os clientes mais inadimplentes?'];
  for (const c of [casa, vazia]) {
    for (const f of frases) {
      let erro = null;
      try { r = await pergunta(f, c); } catch (e) { erro = e; }
      confere(`${c === casa ? 'com dado' : 'vazia'}: ${f}`, !erro && typeof r === 'string' && r.length > 10 && !/undefined|NaN|\[object/.test(r), erro?.stack ?? r);
    }
  }

  console.log('\na IA usa as mesmas consultas');
  const ctx = { casaId: casa, hoje, plano, acesso: dono };
  for (const nome of ['em_falta', 'cobertura_estoque', 'custo_subiu', 'curva_abc', 'vendidos_no_prejuizo', 'vendas_por_grade', 'devolucoes', 'promocoes',
    'vendas_por_loja', 'vendas_por_canal', 'pagadores', 'clientes_a_vista', 'frequencia_clientes', 'campanhas', 'contas_atrasadas', 'contas_fixas',
    'aprovacoes', 'conciliacao', 'dre', 'orcado_realizado', 'projecao_ano', 'turnos_caixa', 'operadores_caixa', 'servicos', 'fiscal_ano', 'imposto_mes']) {
    const x = await usa(FERRAMENTAS, nome, ctx, {});
    confere(`ferramenta ${nome}`, x && !x.erro, JSON.stringify(x));
  }
  const cred = await usa(FERRAMENTAS, 'credito_cliente', ctx, { busca: 'beto' });
  confere('ferramenta credito_cliente: Beto nota D ou C', ['C', 'D'].includes(cred.nota), JSON.stringify(cred));
  const pg = await usa(FERRAMENTAS, 'pagadores', ctx, {});
  confere('ferramenta pagadores: Ana boa, Beto no topo dos inadimplentes', pg.bons_pagadores[0]?.nome === 'Ana Pontual' && pg.mais_inadimplentes[0]?.nome === 'Beto Atrasado', JSON.stringify(pg));

  console.log('\nperfil');
  const vendedor = acessoDoPerfil({ papel: 'vendedor' });
  r = await respondePergunta(casa, qualPergunta('quais os clientes mais inadimplentes?', hoje), hoje, { plano, acesso: vendedor });
  confere('vendedor não vê o ranking de inadimplentes', /não dá acesso/.test(r), r);
} finally {
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
