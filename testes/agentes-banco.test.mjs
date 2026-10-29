/**
 * Agentes, teto de WhatsApp e créditos de campanha contra o banco, com envio
 * falso: a mensagem proativa conta para a empresa certa e para no teto do
 * plano; o uso justo avisa; as sugestões nascem uma vez por dia, numeradas,
 * vão dentro do resumo e expiram no dia seguinte; "sim"/"não" executa uma vez
 * só e respeita o cargo; o pacote credita uma vez e o estorno tira; a campanha
 * pelo Zappy gasta crédito, devolve o que falhou e o SAIR vale para ela.
 */
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { PLANOS } = await import('../src/planos.js');
const E = await import('../src/envios.js');
const A = await import('../src/agentes.js');
const C = await import('../src/creditos.js');
const D = await import('../src/diario.js');
const { configDaCasa: configDaRegua, descadastraPorTelefone } = await import('../src/cobranca/regua.js');
const { criaCampanha } = await import('../src/crm/campanhas.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
const HOJE = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const dia = (n) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const TERCA_10H = new Date('2026-10-13T13:00:00Z');
const TEL = '5534900008811';
const NUM = 'numero-teste-agentes';
const plano = (codigo) => ({ codigo, recursos: PLANOS[codigo].recursos, limites: PLANOS[codigo].limites });
const CRM = plano('crm');
const MES = "date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date";
const usa = (casa, tipo, n) => consulta(
  `INSERT INTO envio_mes (mes, numero_id, casa_id, tipo, enviadas) VALUES (${MES}, $1, $2, $3, $4)
   ON CONFLICT (mes, numero_id, casa_id, tipo) DO UPDATE SET enviadas = $4`, [NUM, casa, tipo, n]);

const saidas = [];
let falhaNoEnvio = false;
const envia = {
  texto: async (para, t) => { if (falhaNoEnvio) return false; saidas.push({ para, t, tipo: 'texto', r: E.remetente.getStore() }); return true; },
  modelo: async (para, nome, p) => { if (falhaNoEnvio) return false; saidas.push({ para, nome, p, tipo: 'modelo', r: E.remetente.getStore() }); return true; },
};
let casa = null;
try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  await consulta('DELETE FROM envio_mes WHERE numero_id = $1', [NUM]);
  casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('Ag', 'Loja Agentes', 'ambos', false, false, 'crm', '2099-12-31') RETURNING id`)).rows[0].id;
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em)
    VALUES ($1, 'Dalva Rocha', $2, 'titular', $3, now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
  await consulta(`INSERT INTO uso (telefone, dia, mensagens) VALUES ($1, $2, 1) ON CONFLICT DO NOTHING`, [TEL, HOJE]);
  await consulta(`INSERT INTO uso (telefone, dia, mensagens) VALUES ($1, $2, 1) ON CONFLICT DO NOTHING`, [TEL, dia(1)]);

  const cliente = async (nome, telefone, ofertas) => (await consulta(
    `INSERT INTO cliente (casa_id, nome, telefone, ofertas_aceite_em) VALUES ($1, $2, $3, $4) RETURNING id`,
    [casa, nome, telefone, ofertas ? new Date() : null])).rows[0].id;
  let nv = 0;
  const venda = (cl, d, total) => consulta(
    `INSERT INTO venda (casa_id, numero, cliente_id, data, total, status, forma_pagamento) VALUES ($1, $2, $3, $4, $5, 'confirmada', 'pix')`,
    [casa, ++nv, cl, d, total]);
  // Ana e Bia compravam a cada 10 dias e pararam há 50: sumindo. Só a Ana aceitou ofertas.
  const ana = await cliente('Ana Prado', '(34) 99888-0001', true);
  const bia = await cliente('Bia Torres', '(34) 99888-0002', false);
  for (const cl of [ana, bia]) for (const n of [-70, -60, -50]) await venda(cl, dia(n), cl === ana ? 300 : 200);
  // Carla deve há 5 dias (a régua está desligada)
  const carla = await cliente('Carla Melo', '(34) 99888-0003', false);
  await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, cliente_id)
    VALUES ($1, 'entrada', 250, $2, $2, 'pendente', 'negocio', 'venda', 0, $3)`, [casa, dia(-5), carla]);

  console.log('\nquem mandou e quanto custa');
  const st = await E.comRemetente(casa, 'proativo', async () => E.remetente.getStore());
  confere('o remetente passa pela chamada assíncrona', st.casaId === casa && st.tipo === 'proativo');
  await E.contaEnvio(NUM, '5500000000000', 'proativo', casa);
  confere('a contagem cai na empresa dita, mesmo com telefone de fora', (await E.enviadasDaCasa(casa)).proativo === 1);

  console.log('\nteto das mensagens automáticas');
  await usa(casa, 'proativo', 500);                       // 500 × 0,035 = R$ 17,50 > R$ 15 do CRM
  let w = E.proativo(casa, envia, CRM);
  confere('acima do teto: não manda e diz que bloqueou', (await w.texto(TEL, 'oi')) === false && w.bloqueado && saidas.length === 0);
  await usa(casa, 'proativo', 10);
  w = E.proativo(casa, envia, CRM);
  confere('dentro do teto: manda, marcado como proativo da empresa', (await w.texto(TEL, 'oi')) === true && !w.bloqueado && saidas[0]?.r?.casaId === casa && saidas[0].r.tipo === 'proativo', JSON.stringify(saidas[0]?.r));
  confere('somente leitura: nada proativo', (await E.proativo(casa, envia, { ...CRM, leitura: true }).texto(TEL, 'oi')) === false);
  saidas.length = 0;

  console.log('\nuso justo nas respostas');
  confere('plano sem limite de WhatsApp: nunca acima', !(await E.usoJusto(casa, CRM, 299)).acima);
  await usa(casa, 'servico', 700);                        // R$ 24,50 < 30% de R$ 89,90
  let u = await E.usoJusto(casa, plano('essencial'), 89.9);
  confere('Essencial abaixo de 30% do preço: tudo bem', !u.acima && u.teto === 26.97, JSON.stringify(u));
  await usa(casa, 'servico', 800);                        // R$ 28,00
  u = await E.usoJusto(casa, plano('essencial'), 89.9);
  confere('Essencial passou de 30%: acima', u.acima && u.custo === 28, JSON.stringify(u));
  await usa(casa, 'servico', 0);

  console.log('\ncréditos');
  const pag = (id, status, codigo = 'c100') => ({ id, status, value: C.PACOTES[codigo].preco, externalReference: `pacote:${casa}:${codigo}` });
  let r = await C.aplicaPacote(pag('pay_ag_1', 'PENDING'));
  confere('pendente: registra, não credita', r.nossa && !r.creditou && (await C.saldoDeCreditos(casa)) === 0);
  r = await C.aplicaPacote(pag('pay_ag_1', 'RECEIVED'));
  confere('pago: credita 100', r.creditou === 100 && (await C.saldoDeCreditos(casa)) === 100);
  r = await C.aplicaPacote(pag('pay_ag_1', 'CONFIRMED'));
  confere('aviso repetido não credita de novo', !r.creditou && (await C.saldoDeCreditos(casa)) === 100);
  await C.aplicaPacote(pag('pay_ag_2', 'RECEIVED', 'c500'));
  r = await C.aplicaPacote(pag('pay_ag_2', 'REFUNDED', 'c500'));
  confere('estorno tira o que deu', r.estornou === 500 && (await C.saldoDeCreditos(casa)) === 100);
  r = await C.aplicaPacote(pag('pay_ag_2', 'REFUNDED', 'c500'));
  confere('estorno repetido não tira de novo', !r.estornou && (await C.saldoDeCreditos(casa)) === 100);
  confere('pacote de outra empresa (inexistente) não é nosso', !(await C.aplicaPacote({ id: 'pay_x', status: 'RECEIVED', externalReference: 'pacote:11111111-2222-3333-4444-555555555555:c100' })).nossa);
  const compras = await C.comprasDePacote(casa);
  confere('as compras aparecem na lista', compras.length === 2, JSON.stringify(compras));

  console.log('\nsugestões dentro do resumo');
  process.env.WHATSAPP_MODELO_CAMPANHA = 'campanha_teste';
  delete process.env.WHATSAPP_MODELO_COBRANCA;
  const casaRow = { id: casa, negocio_nome: 'Loja Agentes', resumo_diario: {} };
  let e = await D.mandaResumo(casaRow, HOJE, envia, { plano: CRM });
  const txt = saidas[0]?.t ?? '';
  confere('o resumo sai com o bloco de sugestões (nenhuma mensagem a mais)', e.saiu === 1 && saidas.length === 1 && txt.includes('Sugestões de hoje') && saidas[0].r?.tipo === 'proativo', txt);
  let pend = await A.propostasDoDia(casa, HOJE, { situacao: 'pendente' });
  const de = (t) => pend.find((p) => p.tipo === t);
  confere('cobrança (ligar a régua) e recuperar clientes; sem compra nem conciliação', de('cobranca')?.dados.acao === 'ligar' && de('reconquista') && !de('compra') && !de('conciliacao'), JSON.stringify(pend.map((p) => [p.numero, p.tipo])));
  confere('numeradas 1, 2', JSON.stringify(pend.map((p) => p.numero).sort()) === '[1,2]');
  confere('recuperar: as duas sumidas, pelo Zappy (tem crédito e modelo)', de('reconquista').dados.clientes.length === 2 && de('reconquista').dados.viaZappy, JSON.stringify(de('reconquista').dados));
  await A.geraPropostas(casa, HOJE, { plano: CRM });
  confere('gerar de novo no mesmo dia não duplica', (await A.propostasDoDia(casa, HOJE)).length === 2);
  confere('Essencial: só a de cobrança entra', (await A.geraPropostas(casa, HOJE, { plano: plano('essencial') })).length === 2);

  console.log('\ndecidir');
  const nCob = de('cobranca').numero, nVolta = de('reconquista').numero;
  let res = await A.decide(casa, { numeros: [nCob], sim: true }, { hoje: HOJE, acesso: { pode: (p) => p !== 'cobrar' }, pessoaId: dona });
  confere('cargo sem "cobrar": não executa e continua pendente', res[0]?.erro?.includes('permissão') && (await A.propostasDoDia(casa, HOJE, { situacao: 'pendente' })).length === 2, JSON.stringify(res));
  res = await A.decide(casa, { numeros: [nCob], sim: true }, { hoje: HOJE, pessoaId: dona, appUrl: 'https://z' });
  const regua = await configDaRegua(casa);
  confere('"sim" na cobrança liga a régua no modo aprovar', res[0]?.ok && regua.ligada && regua.modo === 'aprovar' && res[0].texto.includes('https://z/cobranca/regua'), JSON.stringify(res));
  res = await A.decide(casa, { numeros: [nCob], sim: true }, { hoje: HOJE, pessoaId: dona });
  confere('"sim" de novo: já foi decidida', res[0]?.erro && !res[0].ok, JSON.stringify(res));
  res = await A.decide(casa, { numeros: [nVolta], sim: true }, { hoje: HOJE, agora: TERCA_10H, pessoaId: dona, envia });
  const mk = saidas.filter((s) => s.tipo === 'modelo');
  confere('"sim" no recuperar: campanha criada e só quem aceitou ofertas recebe pelo Zappy', res[0]?.ok && mk.length === 1 && mk[0].para === '5534998880001' && mk[0].nome === 'campanha_teste' && mk[0].p[0] === 'Ana' && mk[0].p[1] === 'Loja Agentes' && !/\n/.test(mk[0].p[2]), JSON.stringify({ res, mk }));
  confere('marcado como marketing da empresa', mk[0]?.r?.tipo === 'marketing' && mk[0].r.casaId === casa);
  confere('gastou 1 crédito', (await C.saldoDeCreditos(casa)) === 99);
  const camp = (await consulta(`SELECT id, numero FROM campanha WHERE casa_id = $1 ORDER BY numero DESC LIMIT 1`, [casa])).rows[0];
  const env = (await consulta(`SELECT cliente_id, canal, telefone FROM campanha_envio WHERE campanha_id = $1`, [camp.id])).rows;
  confere('o envio fica marcado como do Zappy, com o telefone', env.length === 1 && env[0].cliente_id === ana && env[0].canal === 'zappy' && env[0].telefone === '5534998880001', JSON.stringify(env));
  r = await C.enviaCampanhaPeloZappy(casa, camp.id, envia, { hoje: HOJE, agora: TERCA_10H, modelo: 'campanha_teste' });
  confere('mandar de novo: ninguém faltando, nada gasto', r.codigo === 'ninguem' && (await C.saldoDeCreditos(casa)) === 99, JSON.stringify(r));

  console.log('\ncompra e recusa');
  await consulta(`INSERT INTO agente_proposta (casa_id, dia, numero, tipo, titulo, dados) VALUES ($1, $2, 3, 'compra', 'Fazer 1 pedido', $3)`,
    [casa, HOJE, JSON.stringify({ pedidos: [{ fornecedorId: null, itens: [{ produtoId: null, nome: 'Ração 10kg', quantidade: 5, custo: 60 }] }] })]);
  await consulta(`INSERT INTO agente_proposta (casa_id, dia, numero, tipo, titulo, dados) VALUES ($1, $2, 4, 'conciliacao', 'Conciliar', '{}')`, [casa, HOJE]);
  res = await A.decide(casa, { numeros: [3], sim: true }, { hoje: HOJE, pessoaId: dona, appUrl: 'https://z' });
  const ped = (await consulta(`SELECT numero, situacao, total FROM pedido_compra WHERE casa_id = $1`, [casa])).rows;
  confere('"sim" na compra cria o pedido em rascunho', res[0]?.ok && ped.length === 1 && Number(ped[0].total) === 300 && res[0].texto.includes('/compras/reposicao'), JSON.stringify({ res, ped }));
  res = await A.decide(casa, { numeros: [4, 9], sim: false }, { hoje: HOJE, pessoaId: dona });
  const p4 = (await consulta(`SELECT situacao, decidido_por FROM agente_proposta WHERE casa_id = $1 AND numero = 4 AND dia = $2`, [casa, HOJE])).rows[0];
  confere('"não": recusada, com quem decidiu; número que não existe avisa', p4.situacao === 'recusada' && p4.decidido_por === dona && res.find((x) => x.numero === 9)?.erro, JSON.stringify(res));
  confere('o texto da decisão junta tudo', A.textoDaDecisao(res).includes('*4.*') && A.textoDaDecisao(res).includes('*9.*'));

  console.log('\ncampanha pelo Zappy');
  const c2 = await criaCampanha(casa, { nome: 'Teste', mensagem: 'Oi {nome}!\nPromoção', tipo: 'relacionamento', filtro: {} });
  r = await C.enviaCampanhaPeloZappy(casa, c2.id, envia, { hoje: HOJE, agora: new Date('2026-10-11T13:00:00Z'), modelo: 'campanha_teste' });
  confere('domingo: não sai', r.codigo === 'horario');
  r = await C.enviaCampanhaPeloZappy(casa, c2.id, envia, { hoje: HOJE, agora: TERCA_10H, modelo: null });
  confere('sem o modelo aprovado: não sai', r.codigo === 'modelo');
  falhaNoEnvio = true;
  r = await C.enviaCampanhaPeloZappy(casa, c2.id, envia, { hoje: HOJE, agora: TERCA_10H, modelo: 'campanha_teste' });
  falhaNoEnvio = false;
  const linhas = (await consulta(`SELECT count(*)::int n FROM campanha_envio WHERE campanha_id = $1`, [c2.id])).rows[0].n;
  confere('o WhatsApp recusou: o crédito volta e a linha some', r.ok && r.falharam === 1 && r.enviadas === 0 && (await C.saldoDeCreditos(casa)) === 99 && linhas === 0, JSON.stringify(r));
  const ext = await C.extratoDeCreditos(casa);
  confere('o extrato mostra envio e devolução', ext.some((x) => x.motivo === 'devolucao' && x.quantidade === 1) && ext.some((x) => x.motivo === 'envio'), JSON.stringify(ext));
  await consulta(`INSERT INTO credito_campanha (casa_id, quantidade, motivo) VALUES ($1, -99, 'ajuste')`, [casa]);
  r = await C.enviaCampanhaPeloZappy(casa, c2.id, envia, { hoje: HOJE, agora: TERCA_10H, modelo: 'campanha_teste' });
  confere('sem crédito: não sai', r.codigo === 'credito' && (await C.saldoDeCreditos(casa)) === 0);
  const empresas = await descadastraPorTelefone('553498880001');
  const anaDb = (await consulta('SELECT descadastrado_em FROM cliente WHERE id = $1', [ana])).rows[0];
  confere('SAIR de quem recebeu campanha pelo Zappy descadastra', empresas.includes('Loja Agentes') && !!anaDb.descadastrado_em, JSON.stringify(empresas));

  console.log('\nno dia seguinte, sem mensagens no mês');
  await usa(casa, 'proativo', 1000);
  await consulta(`INSERT INTO agente_proposta (casa_id, dia, numero, tipo, titulo) VALUES ($1, $2, 1, 'compra', 'Antiga')`, [casa, dia(-2)]);
  saidas.length = 0;
  e = await D.mandaResumo(casaRow, dia(1), envia, { plano: CRM });
  const antiga = (await consulta(`SELECT situacao FROM agente_proposta WHERE casa_id = $1 AND dia = $2`, [casa, dia(-2)])).rows[0];
  confere('a pendente de outro dia expira', antiga?.situacao === 'expirada', JSON.stringify(antiga));
  const av = (await consulta(`SELECT texto, link FROM aviso WHERE casa_id = $1 AND tipo = 'resumo'`, [casa])).rows;
  confere('bloqueado: nada sai, o aviso fica no painel', e.saiu === 0 && e.bloqueado && saidas.length === 0 && av.length === 1 && /acabaram/.test(av[0].texto), JSON.stringify({ e, av }));
  const ja = (await consulta(`SELECT count(*)::int n FROM envio_diario WHERE casa_id = $1 AND dia = $2`, [casa, dia(1)])).rows[0].n;
  confere('e não tenta de novo no mesmo dia', ja === 1);
} catch (err) {
  falhou++;
  console.log('  ERRO', err.stack);
} finally {
  if (casa) {
    await consulta('DELETE FROM envio_mes WHERE numero_id = $1', [NUM]).catch(() => {});
    await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch((e) => console.log('limpeza:', e.message));
  }
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
