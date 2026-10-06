/**
 * Horizontes 2 e 3 contra o banco: orçamento × realizado, tarefas (Control
 * Tower), alçadas e aprovações, auditoria, contratos com reajuste, comissões,
 * projeção de 12 meses, "como foi o mês", conciliação OFX, API e webhooks,
 * reposição e pedido de compra — e as telas renderizando.
 */
import { createHmac } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { acessoDoPerfil } = await import('../src/perfis.js');
const O = await import('../src/orcamento-gerencial.js');
const T = await import('../src/tarefas.js');
const A = await import('../src/aprovacoes.js');
const { trilha } = await import('../src/auditoria.js');
const C = await import('../src/contratos.js');
const K = await import('../src/comissoes.js');
const { projecao12 } = await import('../src/projecao12.js');
const { comoFoiOMes, textoDoMes } = await import('../src/copiloto.js');
const B = await import('../src/conciliacao.js');
const API = await import('../src/api-publica.js');
const R = await import('../src/reposicao.js');
const H = await import('../src/html-gestao2.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const HOJE = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const dia = (n) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const ANO = Number(HOJE.slice(0, 4)), MES = Number(HOJE.slice(5, 7));
const TEL = '5534900009911', TEL_V = '5534900009912';
let casa = null;
try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [[TEL, TEL_V]]);
  casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate) VALUES ('G2','Gestão Dois','ambos',false,false,'crm','2027-12-31') RETURNING id`)).rows[0].id;
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dona',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const vendedora = (await consulta(`INSERT INTO funcionario (casa_id, nome, telefone, cargo) VALUES ($1,'Vera',$2,'vendedor') RETURNING id`, [casa, TEL_V])).rows[0].id;
  const mov = (tipo, valor, categoria, extra = {}) => consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em, venda_id, cliente_id)
     VALUES ($1,$2,$3,$4,$5,$6,'negocio',$7,$8,$9,$10,$11) RETURNING id`,
    [casa, tipo, valor, extra.fato ?? HOJE, extra.caixa ?? extra.fato ?? HOJE, extra.situacao ?? 'baixado', categoria,
      extra.situacao === 'pendente' ? 0 : valor, extra.situacao === 'pendente' ? null : (extra.baixado ?? extra.caixa ?? extra.fato ?? HOJE), extra.venda ?? null, extra.cliente ?? null]).then((r) => r.rows[0].id);

  console.log('\norçamento × realizado');
  const mesAnoPassado = `${ANO - 1}-${String(MES).padStart(2, '0')}-10`;
  await mov('entrada', 1000, 'venda', { fato: mesAnoPassado });
  await mov('saida', 300, 'estrutura', { fato: mesAnoPassado });
  await O.geraOrcamento(casa, ANO, { receita: 10, despesa_fixa: 0 });
  await mov('entrada', 1000, 'venda');
  await mov('saida', 450, 'estrutura');
  let r = await O.orcadoRealizado(casa, ANO, { mes: MES });
  const rec = r.linhas.find((l) => l.categoria === 'venda'), est = r.linhas.find((l) => l.categoria === 'estrutura');
  confere('orçado do ano passado +10%: receita 1.100; realizado 1.000 (−9,1%, âmbar)', rec.orcado === 1100 && rec.realizado === 1000 && rec.desvioPct === -9.1 && rec.cor === 'ambar', JSON.stringify(rec));
  confere('estrutura 300 orçada, 450 realizada: estourou (vermelho)', est.orcado === 300 && est.realizado === 450 && est.cor === 'vermelho' && r.estouradas.some((e) => e.categoria === 'estrutura'));
  await O.defineOrcado(casa, ANO, MES, 'estrutura', '500,00');
  r = await O.orcadoRealizado(casa, ANO, { mes: MES });
  confere('ajustar o valor do mês: verde', r.linhas.find((l) => l.categoria === 'estrutura').cor === 'verde');

  console.log('\ntarefas (Control Tower)');
  const prod = (await consulta(`INSERT INTO produto (casa_id, nome, chave, tipo, preco, custo, estoque, estoque_minimo) VALUES ($1,'Ração 10kg','racao 10kg','produto',100,60,3,2) RETURNING id`, [casa])).rows[0].id;
  const v1 = (await consulta(`INSERT INTO venda (casa_id, numero, total, custo_total, forma_pagamento, data, vendedor_id) VALUES ($1,1,3000,1800,'pix',$2,$3) RETURNING id`, [casa, dia(-5), vendedora])).rows[0].id;
  await consulta(`INSERT INTO venda_item (venda_id, casa_id, produto_id, descricao, quantidade, preco_unitario) VALUES ($1,$2,$3,'Ração',30,100)`, [v1, casa, prod]);
  await T.atualizaTarefas(casa, HOJE, { acoes: [{ titulo: 'Cobrar Ana — R$ 200', texto: 'Venceu há 9 dias', nivel: 'vermelho' }], estouradas: [{ categoria: 'estrutura', rotulo: 'Estrutura', desvioPct: 50, orcado: 300, realizado: 450 }] });
  let ts = await T.tarefasDaCasa(casa);
  confere('regras abrem tarefas: cobrança, estoque acabando, orçamento estourado', ts.some((t) => /Cobrar Ana/.test(t.titulo)) && ts.some((t) => /Repor Ração 10kg: acaba em 3 dias/.test(t.titulo)) && ts.some((t) => /Orçamento estourado/.test(t.titulo)), ts.map((t) => t.titulo).join(' | '));
  await T.atualizaTarefas(casa, HOJE, { acoes: [{ titulo: 'Cobrar Ana — R$ 200', nivel: 'vermelho' }] });
  confere('rodar de novo não duplica', (await T.tarefasDaCasa(casa)).length === ts.length);
  const tCob = ts.find((t) => /Cobrar Ana/.test(t.titulo));
  await T.atribui(casa, tCob.id, { responsavelId: vendedora, prazo: dia(2) });
  ts = await T.tarefasDaCasa(casa);
  const tA = ts.find((t) => t.id === tCob.id);
  confere('atribuída: responsável com WhatsApp e prazo; texto pede "feito N"', tA.responsavel === 'Vera' && tA.responsavel_tel === TEL_V && new RegExp(`feito ${tA.numero}`).test(T.textoDaTarefa(tA, 'Gestão Dois')));
  const fe = await T.conclui(casa, { numero: tA.numero }, { pessoaId: dona });
  confere('"feito N" conclui', fe.ok && !(await T.tarefasDaCasa(casa)).some((t) => t.id === tCob.id));

  console.log('\nalçadas e aprovações');
  const donaAc = acessoDoPerfil({ titular: true }), vendAc = acessoDoPerfil({ cargo: 'vendedor' }), gerAc = acessoDoPerfil({ cargo: 'gerente' });
  confere('validação das alçadas', A.validaAlcadas({ pagamento: '5.000,00', desconto: '10', cancelamento_nota: 'on' }).dados.pagamento === 5000 && !!A.validaAlcadas({ pagamento: 'abc' }).erro);
  await A.salvaAlcadas(casa, { pagamento: 5000, desconto: 10, cancelamento_nota: true, gerenteAprova: false }, dona);
  const alc = await A.alcadasDaCasa(casa);
  confere('acima de 5.000, quem não aprova precisa de aprovação; a dona não', A.precisa(alc, vendAc, 'pagamento', 7000) && !A.precisa(alc, vendAc, 'pagamento', 4000) && !A.precisa(alc, donaAc, 'pagamento', 9999));
  confere('gerente sem permissão de aprovar (configurado): também precisa', A.precisa(alc, gerAc, 'pagamento', 7000) && A.precisa(alc, gerAc, 'cancelamento_nota'));
  let executou = null;
  A.registraExecutor('pagamento', async (cid, d) => { executou = d; return { ok: true }; });
  const ped = await A.pede(casa, { tipo: 'pagamento', valor: 7000, descricao: 'Pagar aluguel', dados: { tituloId: 'x', valor: 7000 } }, dona);
  confere('pedido numerado; texto pede "aprovar N"', ped.numero >= 1 && /aprovar \d+/.test(A.textoDoPedido({ ...ped, descricao: 'Pagar aluguel', valor: 7000 })));
  let d = await A.decide(casa, { numero: ped.numero }, true, { pessoaId: dona, acesso: vendAc });
  confere('vendedor não aprova', !!d.erro && !executou);
  d = await A.decide(casa, { numero: ped.numero }, true, { pessoaId: dona, acesso: donaAc });
  confere('a dona aprova: executa com os dados pedidos', d.ok && executou?.valor === 7000 && (await A.aprovacoesDaCasa(casa))[0].situacao === 'executada');
  d = await A.decide(casa, { numero: ped.numero }, true, { pessoaId: dona, acesso: donaAc });
  confere('não decide duas vezes', !!d.erro);

  console.log('\nauditoria');
  const aud = await trilha(casa);
  confere('alçadas e aprovação ficaram na trilha (com antes e depois)', aud.some((x) => x.entidade === 'alcadas' && x.depois?.pagamento === 5000) && aud.some((x) => x.entidade === 'aprovacao' && x.acao === 'aprovou'));

  console.log('\ncontratos');
  const cli = (await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'Clínica Sorriso') RETURNING id`, [casa])).rows[0].id;
  const v = C.validaContrato({ rotulo: 'Manutenção mensal', tipo: 'entrada', valor: '1.000,00', dia: '10', inicio: dia(-400), indice: 'ipca', cliente: cli });
  confere('validação', !v.erros && v.dados.valor === 1000 && !!C.validaContrato({ rotulo: 'x' }).erros);
  const ct = await C.criaContrato(casa, v.dados, dona);
  const mrr = await C.receitaRecorrente(casa, HOJE);
  confere('receita recorrente: 1.000/mês', mrr.mrr === 1000 && mrr.contratos === 1);
  const rj = await C.aplicaReajustes(casa, HOJE, { pctDe: async () => 4.5 });
  const depois = (await C.contratosDaCasa(casa))[0];
  confere('reajuste vencido: +4,5% → 1.045, histórico e próximo em um ano', rj.feitos.length === 1 && depois.valor === 1045 && depois.reajustes.length === 1 && depois.proximo_reajuste > HOJE, JSON.stringify(depois));
  const semIndice = await C.criaContrato(casa, { ...v.dados, rotulo: 'Outro', inicio: dia(-380) }, dona);
  const rj2 = await C.aplicaReajustes(casa, HOJE, { pctDe: async () => null });
  confere('sem o índice disponível: não reajusta sozinho', rj2.feitos.length === 0 && rj2.pendentes.length === 1);
  confere('índice: acumulado de 12 variações mensais', C.acumulado(Array(12).fill('0.5')) === 6.168);

  console.log('\ncomissões');
  await K.defineRegra(casa, vendedora, { pct: '5', base: 'venda' }, dona);
  await K.defineMeta(casa, vendedora, HOJE.slice(0, 7), '5.000');
  await mov('entrada', 3000, 'venda', { venda: v1, fato: dia(-5), baixado: HOJE });
  let cm = await K.comissoesDoMes(casa, HOJE.slice(0, 7));
  const vera = cm.linhas.find((l) => l.nome === 'Vera');
  const mesmoMes = dia(-5).slice(0, 7) === HOJE.slice(0, 7);
  confere('5% sobre o RECEBIDO (3.000) = 150; meta 5.000', vera && vera.comissao === 150 && vera.meta === 5000 && (!mesmoMes || vera.metaPct === 60), JSON.stringify(vera));
  confere('sobre a margem: 5% de (3.000 × 40%) = 60', K.calcula({ pct: 5, base: 'margem', recebido: 3000, margemRecebida: 1200 }) === 60);
  let lc = await K.lancaComissoes(casa, HOJE.slice(0, 7), { pessoaId: dona });
  const lc2 = await K.lancaComissoes(casa, HOJE.slice(0, 7), { pessoaId: dona });
  confere('lançar vira conta a pagar uma vez só', lc.lancadas === 1 && lc2.lancadas === 0
    && (await consulta(`SELECT count(*)::int n FROM movimento WHERE casa_id = $1 AND categoria = 'comissoes'`, [casa])).rows[0].n === 1);

  console.log('\nprojeção e copiloto');
  const p = await projecao12(casa, HOJE, { preco: 10 });
  confere('projeção: 12 meses, base e cenário; preço +10% aumenta o EBITDA', p.base.linhas.length === 12 && p.cenario.ebitda >= p.base.ebitda);
  const cm2 = await comoFoiOMes(casa, HOJE, { acoes: [{ titulo: 'Cobrar Ana', texto: 'x' }] });
  const txt = textoDoMes(cm2);
  confere('como foi o mês: o quê, por quê e o que fazer', /Como foi o mês/.test(txt) && /O que fazer agora/.test(txt) && !/undefined|NaN/.test(txt), txt);

  console.log('\nconciliação bancária');
  const pend = await mov('saida', 89.9, 'estrutura', { situacao: 'pendente', caixa: dia(-1) });
  const ofx = `<OFX><BANKACCTFROM><BANKID>0341<ACCTID>777</BANKACCTFROM><STMTTRN><DTPOSTED>${dia(-1).replace(/-/g, '')}<TRNAMT>-89.90<FITID>F1<MEMO>CONTA LUZ</STMTTRN><STMTTRN><DTPOSTED>${HOJE.replace(/-/g, '')}<TRNAMT>-12.34<FITID>F2<MEMO>TARIFA</STMTTRN></OFX>`;
  let im = await B.importaExtrato(casa, ofx);
  const im2 = await B.importaExtrato(casa, ofx);
  confere('importa 2 linhas; de novo, 0 (FITID)', im.novas === 2 && im2.novas === 0 && im2.repetidas === 2);
  let pc = await B.pendentesComSugestao(casa);
  const luz = pc.linhas.find((l) => l.valor === -89.9), tarifa = pc.linhas.find((l) => l.valor === -12.34);
  confere('sugere o lançamento em aberto de mesmo valor; a tarifa fica sem par', luz.sugestao?.id === pend && !tarifa.sugestao);
  const au = await B.conciliaAutomatico(casa, { pessoaId: dona });
  confere('conciliar as exatas: dá baixa na conta em aberto', au.feitas === 1 && (await consulta('SELECT situacao FROM movimento WHERE id = $1', [pend])).rows[0].situacao === 'baixado');
  const nt = await B.concilia(casa, tarifa.id, { categoria: 'juros_tarifas', pessoaId: dona });
  confere('linha sem par: cria o lançamento já pago', nt.ok && (await consulta(`SELECT categoria, situacao FROM movimento WHERE id = $1`, [nt.movimentoId])).rows[0].categoria === 'juros_tarifas');

  console.log('\nAPI e webhooks');
  const ch = await API.criaChave(casa, { nome: 'Loja virtual', escrita: true }, dona);
  confere('a chave aparece uma vez; no banco só o hash', /^zc_/.test(ch.token) && !(await consulta('SELECT token_hash FROM api_chave WHERE casa_id = $1', [casa])).rows[0].token_hash.includes(ch.token));
  const k = await API.autentica(`Bearer ${ch.token}`);
  confere('autentica pela chave; chave errada não', k?.casa_id === casa && (await API.autentica('Bearer zc_errada_errada_errada_errada_errada')) === null);
  let resp = await API.respondeApi(k, 'GET', '/api/v1/vendas', new URLSearchParams(`de=${dia(-30)}&ate=${HOJE}`), null, { hoje: HOJE });
  confere('GET /vendas devolve a venda', resp.status === 200 && resp.corpo.dados.length === 1 && resp.corpo.dados[0].total === 3000);
  resp = await API.respondeApi(k, 'GET', '/api/v1/dre', new URLSearchParams(), null, { hoje: HOJE });
  confere('GET /dre devolve EBITDA e margem', resp.status === 200 && 'ebitda' in resp.corpo && 'margemContribuicao' in resp.corpo);
  const wh = await API.criaWebhook(casa, { url: 'https://exemplo.dev/zappy', eventos: ['cliente.criado'] }, dona, { confere: async () => true });
  confere('webhook: URL interna é recusada', !!(await API.criaWebhook(casa, { url: 'https://127.0.0.1/x', eventos: ['cliente.criado'] })).erro && wh.ok);
  resp = await API.respondeApi(k, 'POST', '/api/v1/clientes', new URLSearchParams(), { nome: 'Cliente da API', telefone: '(34) 99999-0000' }, { hoje: HOJE });
  confere('POST /clientes com chave de escrita cria', resp.status === 201 && resp.corpo.nome === 'Cliente da API');
  const recebidos = [];
  const ent = await API.entregaFila({ enviar: async (url, o) => { recebidos.push({ url, o }); return { status: 200 }; } });
  const assinatura = createHmac('sha256', wh.segredo).update(recebidos[0]?.o.body ?? '').digest('hex');
  confere('o evento cliente.criado é entregue, assinado com o segredo', ent.entregues >= 1 && recebidos[0].url === 'https://exemplo.dev/zappy' && recebidos[0].o.headers['x-zappy-assinatura'] === assinatura, JSON.stringify(ent));
  const so = await API.criaChave(casa, { nome: 'Leitura' }, dona);
  resp = await API.respondeApi(await API.autentica(`Bearer ${so.token}`), 'POST', '/api/v1/clientes', new URLSearchParams(), { nome: 'X' }, { hoje: HOJE });
  confere('chave só de leitura não cria', resp.status === 403);

  console.log('\nreposição e pedido de compra');
  const s = await R.sugestoes(casa, HOJE);
  const sr = s.linhas.find((l) => l.id === prod);
  confere('sugestão: 30 vendidos em 60 dias × (7 + 30) + 2 − 3 = 18', sr && sr.quantidade === 18, JSON.stringify(sr));
  const pedido = await R.criaPedido(casa, { itens: [{ produtoId: prod, nome: 'Ração 10kg', quantidade: 18, custo: 60 }] });
  confere('pedido nº 1, total 1.080', pedido.ok && pedido.numero === 1 && (await R.pedidoDaCasa(casa, pedido.id)).total == 1080);
  const div = R.confereComNota([{ produtoId: prod, nome: 'Ração', quantidade: 18, custo: 60 }], [{ produtoId: prod, nome: 'Ração', quantidade: 15, custo: 66 }]);
  confere('conferência com a NF-e: quantidade e preço divergentes', div.some((x) => x.tipo === 'quantidade') && div.some((x) => x.tipo === 'preco'));

  console.log('\nas telas');
  const dono = { nome: 'Dona', negocio: 'Gestão Dois', acesso: donaAc };
  const telas = [
    H.paginaOrcamento({ dono, plano: null, r, ano: ANO, mes: MES, acumulado: false, form: 'f' }),
    H.paginaProjecao({ dono, plano: null, p, c: { preco: 10 } }),
    H.paginaMes({ dono, plano: null, texto: txt, r: cm2, form: 'f' }),
    H.paginaTarefas({ dono, plano: null, tarefas: await T.tarefasDaCasa(casa), equipe: [{ id: vendedora, nome: 'Vera' }], form: 'f' }),
    H.paginaAprovacoes({ dono, plano: null, lista: await A.aprovacoesDaCasa(casa), alcadas: alc, podeDecidir: true, form: 'f' }),
    H.paginaAuditoria({ dono, plano: null, linhas: await trilha(casa), entidade: null, entidades: ['alcadas'] }),
    H.paginaContratos({ dono, plano: null, contratos: await C.contratosDaCasa(casa), mrr, clientes: [], fornecedores: [], form: 'f' }),
    H.paginaComissoes({ dono, plano: null, c: await K.comissoesDoMes(casa, HOJE.slice(0, 7)), form: 'f' }),
    H.paginaConciliacao({ dono, plano: null, p: await B.pendentesComSugestao(casa), categorias: [{ id: 'estrutura', rotulo: 'Estrutura' }], form: 'f', nonce: 'n' }),
    H.paginaIntegracoes({ dono, plano: null, chaves: await API.chavesDaCasa(casa), webhooks: await API.webhooksDaCasa(casa), eventos: API.EVENTOS, form: 'f' }),
    H.paginaReposicao({ dono, plano: null, s, pedidos: await R.pedidosDaCasa(casa), form: 'f' }),
  ];
  confere('as 11 telas renderizam, sem undefined/NaN', telas.every((t) => t.length > 500 && !/undefined|NaN|\[object Object\]/.test(t.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, ''))),
    telas.map((t, i) => (/undefined|NaN|\[object Object\]/.test(t.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<script[\s\S]*?<\/script>/g, '')) ? i : null)).filter((x) => x !== null).join(','));
  confere('integrações: o token completo nunca aparece na lista', !telas[9].includes(ch.token));
} catch (e) {
  confere('a suíte quebrou', false, e.stack);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
