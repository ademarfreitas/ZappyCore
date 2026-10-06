/**
 * Correções da AUDITORIA-2026-10-05.md contra o banco (a cobrança — achados 1
 * e 3 — está em assinatura-banco): duas etapas não desligam pelo "preparar",
 * senha nova derruba as outras sessões, reajuste e webhook não rodam em dobro,
 * conciliação confere o valor e não casa um lançamento duas vezes, o PDV mede o
 * desconto pelo preço do cadastro e trava o PIN do gerente depois de 5 erros.
 */
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { preparaMfa, confirmaMfa, estadoMfa } = await import('../src/mfa.js');
const { codigo, passoDe } = await import('../src/totp.js');
const { abreSessao, leSessao } = await import('../src/acesso.js');
const { defineSenha } = await import('../src/senha.js');
const C = await import('../src/contratos.js');
const API = await import('../src/api-publica.js');
const B = await import('../src/conciliacao.js');
const { vendePdv } = await import('../src/pdv/venda.js');
const { definePin, aprovacao } = await import('../src/pdv/config.js');
const K = await import('../src/comissoes.js');
const { creditoDoCliente, podeVenderAPrazo, defineRegraDeAtraso, regraDeAtraso } = await import('../src/credito.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const HOJE = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const dia = (n) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const TEL = '5534900009931';
let casa = null;
try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  await consulta(`DELETE FROM pessoa WHERE lower(email) = 'auditoria.teste@exemplo.com'`);
  casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate) VALUES ('Aud','Auditoria','ambos',false,false,'crm','2027-12-31') RETURNING id`)).rows[0].id;
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dona',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;

  console.log('\nduas etapas (achado 2)');
  const prep = await preparaMfa(dona, 'auditoria.teste@exemplo.com');
  const p1 = passoDe();
  await confirmaMfa(dona, codigo(prep.segredo, p1));
  confere('ligada', (await estadoMfa(dona)).ativo);
  const de2 = await preparaMfa(dona, 'auditoria.teste@exemplo.com');
  confere('"preparar" com as duas etapas ligadas é recusado e não desliga', !!de2.erro && (await estadoMfa(dona)).ativo, JSON.stringify(de2));

  console.log('\nsenha nova (achado 11)');
  const s1 = await abreSessao(casa, dona, 'notebook', 'senha');
  const s2 = await abreSessao(casa, dona, 'celular perdido', 'senha');
  const r = await defineSenha(dona, { email: 'auditoria.teste@exemplo.com', senha: 'Montanha-Azul-2026', confirma: 'Montanha-Azul-2026' }, { pelaRecuperacao: true, manterSessao: s1.sessao });
  confere('trocou a senha: a sessão de quem trocou continua', r.ok && !!(await leSessao(s1.sessao)), JSON.stringify(r));
  confere('e as outras sessões caem', (await leSessao(s2.sessao)) === null);

  console.log('\nreajuste em dobro (achado 4)');
  const v = C.validaContrato({ rotulo: 'Manutenção', tipo: 'entrada', valor: '1.000,00', dia: '10', inicio: dia(-400), indice: 'fixo', pct: '10' });
  const ct = await C.criaContrato(casa, v.dados, dona);
  const [a, b] = await Promise.all([C.aplicaReajustes(casa, HOJE), C.aplicaReajustes(casa, HOJE)]);
  const depois = (await C.contratosDaCasa(casa)).find((x) => x.id === ct.id);
  confere('dois jobs ao mesmo tempo: reajusta UMA vez (1.000 → 1.100)', depois.valor === 1100 && depois.reajustes.length === 1 && a.feitos.length + b.feitos.length === 1,
    JSON.stringify({ valor: depois.valor, n: depois.reajustes.length, a: a.feitos.length, b: b.feitos.length }));

  console.log('\nwebhook em dobro (achado 4)');
  await API.criaWebhook(casa, { url: 'https://exemplo.dev/aud', eventos: ['cliente.criado'] }, dona, { confere: async () => true });
  await API.disparaEvento(casa, 'cliente.criado', { id: 'x', nome: 'Teste' });
  const recebidos = [];
  const enviar = async (url, o) => { recebidos.push(o.body); await new Promise((ok) => setTimeout(ok, 50)); return { status: 200 }; };
  await Promise.all([API.entregaFila({ enviar }), API.entregaFila({ enviar })]);
  confere('duas entregas ao mesmo tempo: o evento sai uma vez', recebidos.filter((x) => /"Teste"/.test(x)).length === 1, recebidos.length);

  console.log('\nconciliação (achado 5)');
  const mov = (valor, situacao = 'pendente') => consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em)
     VALUES ($1,'saida',$2,$3,$3,$4,'negocio','estrutura',$5,$6) RETURNING id`,
    [casa, valor, HOJE, situacao, situacao === 'pendente' ? 0 : valor, situacao === 'pendente' ? null : HOJE]).then((x) => x.rows[0].id);
  const grande = await mov(1000);
  const cinquenta = await mov(50);
  const d = HOJE.replace(/-/g, '');
  await B.importaExtrato(casa, `<OFX><BANKID>1<ACCTID>9<STMTTRN><DTPOSTED>${d}<TRNAMT>-100.00<FITID>A1<MEMO>X</STMTTRN><STMTTRN><DTPOSTED>${d}<TRNAMT>-50.00<FITID>A2<MEMO>Y</STMTTRN><STMTTRN><DTPOSTED>${d}<TRNAMT>-50.00<FITID>A3<MEMO>Z</STMTTRN></OFX>`);
  const linhas = (await B.pendentesComSugestao(casa)).linhas;
  const cem = linhas.find((l) => l.valor === -100);
  const x1 = await B.concilia(casa, cem.id, { movimentoId: grande });
  confere('R$ 100 do extrato não quita a conta de R$ 1.000', !!x1.erro && /não bate/.test(x1.erro)
    && (await consulta('SELECT situacao FROM movimento WHERE id = $1', [grande])).rows[0].situacao === 'pendente', JSON.stringify(x1));
  const au = await B.conciliaAutomatico(casa);
  const ligadas = (await consulta('SELECT count(*)::int n FROM extrato_bancario WHERE movimento_id = $1', [cinquenta])).rows[0].n;
  confere('dois R$ 50 no extrato e um só lançamento: casa uma linha, a outra fica pendente', au.feitas === 1 && ligadas === 1, JSON.stringify({ au, ligadas }));
  const outra = (await consulta(`SELECT id FROM extrato_bancario WHERE casa_id = $1 AND valor = -50 AND situacao = 'pendente'`, [casa])).rows[0];
  const x2 = await B.concilia(casa, outra.id, { movimentoId: cinquenta });
  confere('ligar à mão o mesmo lançamento à segunda linha: recusado', !!x2.erro && /já foi conciliado/.test(x2.erro), JSON.stringify(x2));

  console.log('\nPDV (achados 6 e 7)');
  const prod = (await consulta(`INSERT INTO produto (casa_id, nome, chave, tipo, preco, custo, estoque) VALUES ($1,'Perfume','perfume','produto',100,40,10) RETURNING id`, [casa])).rows[0].id;
  await definePin(casa, '4826');
  const vendedor = { perfil: 'vendedor', titular: false };
  const pedido = { itens: [{ produtoId: prod, quantidade: 1, preco: 50, precoTabela: 50 }], pagamentos: [{ forma: 'pix', valor: 50 }] };
  const pv = await vendePdv(casa, pedido, { acesso: vendedor, hoje: HOJE, pessoaId: dona });
  confere('preço de tabela mentido pelo navegador (50): o desconto de 50% é medido pelo cadastro (100) e pede o gerente', pv.precisaAprovacao === true, JSON.stringify(pv));
  let ultimo = null;
  for (let i = 0; i < 5; i++) ultimo = await aprovacao(casa, vendedor, { acao: 'cancelar', pin: '0000' });
  confere('5 PINs errados: trava', !!ultimo.erro && /travado/.test(ultimo.erro), JSON.stringify(ultimo));
  const travado = await aprovacao(casa, vendedor, { acao: 'cancelar', pin: '4826' });
  confere('travado: nem o PIN certo passa (por 15 minutos)', !!travado.erro && !travado.ok);
  await consulta(`UPDATE casa SET pdv_config = pdv_config - 'pinTravadoAte' WHERE id = $1`, [casa]);
  confere('destravado: o PIN certo passa', (await aprovacao(casa, vendedor, { acao: 'cancelar', pin: '4826' })).ok === true);

  console.log('\ncomissão lançada no meio do mês (achado 8)');
  const vend = (await consulta(`INSERT INTO funcionario (casa_id, nome, telefone, cargo, comissao_pct, comissao_base) VALUES ($1,'Vera','5534900009932','vendedor',10,'venda') RETURNING id`, [casa])).rows[0].id;
  const mes = HOJE.slice(0, 7);
  const venda = async (n, total) => (await consulta(`INSERT INTO venda (casa_id, numero, total, custo_total, forma_pagamento, data, vendedor_id) VALUES ($1,$2,$3,0,'pix',$4,$5) RETURNING id`, [casa, n, total, HOJE, vend])).rows[0].id;
  const recebe = (vendaId, valor) => consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em, venda_id)
    VALUES ($1,'entrada',$2,$3,$3,'baixado','negocio','venda',$2,$3,$4)`, [casa, valor, HOJE, vendaId]);
  await recebe(await venda(901, 1000), 1000);
  const l1 = await K.lancaComissoes(casa, mes);
  await recebe(await venda(902, 500), 500);
  const [l2, l3] = await Promise.all([K.lancaComissoes(casa, mes), K.lancaComissoes(casa, mes)]);
  const contas = (await consulta(`SELECT valor::float AS v FROM movimento WHERE casa_id = $1 AND categoria = 'comissoes' ORDER BY v DESC`, [casa])).rows.map((x) => x.v);
  confere('lançou 100; recebeu mais 500: lança só a diferença (50), uma vez', l1.lancadas === 1 && l2.lancadas + l3.lancadas === 1 && contas.join(',') === '100,50', JSON.stringify(contas));
  const cm = (await K.comissoesDoMes(casa, mes)).linhas.find((x) => x.id === vend);
  confere('o mês mostra lançada = comissão (150)', cm.lancada === 150 && cm.comissao === 150, JSON.stringify(cm));

  console.log('\nwebhook para dentro (achado 9)');
  confere('IPs internos reconhecidos', ['10.1.2.3', '172.20.0.1', '192.168.0.9', '127.0.0.1', '169.254.169.254', '100.64.0.1', '::1', 'fd00::1', '::ffff:10.0.0.1'].every(API.ipInterno)
    && !API.ipInterno('8.8.8.8') && !API.ipInterno('2804:14c::1'));
  const r1 = await API.destinoPublico('https://interno.exemplo.dev/x', { resolve: async () => [{ address: '8.8.8.8' }, { address: '10.0.0.5' }] });
  const r2 = await API.destinoPublico('https://ok.exemplo.dev/x', { resolve: async () => [{ address: '8.8.8.8' }] });
  confere('nome que aponta (também) para IP interno é recusado; público passa', r1 === false && r2 === true);
  confere('IP literal interno e metadata recusados na criação', !!(await API.criaWebhook(casa, { url: 'https://172.16.0.1/x', eventos: ['cliente.criado'] })).erro
    && !!(await API.criaWebhook(casa, { url: 'https://169.254.169.254/computeMetadata', eventos: ['cliente.criado'] })).erro);
  const envios = [];
  await API.disparaEvento(casa, 'cliente.criado', { id: 'y', nome: 'Segundo' });
  await API.entregaFila({ enviar: async (url, o) => { envios.push(o); return { status: 200 }; } });
  const h = envios.find((o) => /Segundo/.test(o.body))?.headers ?? {};
  confere('envio sem seguir redirecionamento, com momento e assinatura v2', envios.find((o) => /Segundo/.test(o.body))?.redirect === 'manual' && /^\d{10}$/.test(h['x-zappy-momento'] ?? '') && /^[0-9a-f]{64}$/.test(h['x-zappy-assinatura-v2'] ?? ''), JSON.stringify(h));

  console.log('\ncontrato com cliente de outra empresa (achado 10)');
  const outraCasa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano) VALUES ('Outra','Outra','ambos',false,false,'crm') RETURNING id`)).rows[0].id;
  try {
    const alheio = (await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'Cliente Alheio') RETURNING id`, [outraCasa])).rows[0].id;
    const vc = C.validaContrato({ rotulo: 'Pega', tipo: 'entrada', valor: '100', dia: '5', inicio: HOJE, cliente: alheio });
    const rc = await C.criaContrato(casa, vc.dados, dona);
    confere('cliente de outra empresa: recusado', !!rc.erro && !(await C.contratosDaCasa(casa)).some((x) => x.cliente === 'Cliente Alheio'), JSON.stringify(rc));
    const vs = C.validaContrato({ rotulo: 'Cat', tipo: 'saida', valor: '100', dia: '5', inicio: HOJE, categoria: 'nao_existe' });
    confere('categoria que não existe: recusada', !!(await C.criaContrato(casa, vs.dados, dona)).erro);
  } finally {
    await consulta('DELETE FROM casa WHERE id = $1', [outraCasa]).catch(() => {});
  }
  confere('aniversário do contrato: 31/01 continua 31/01; 29/02 vira 28/02 e volta no bissexto',
    C.proximoAniversario('2025-01-31', '2025-01-31') === '2026-01-31' && C.proximoAniversario('2024-02-29', '2024-02-29') === '2025-02-28'
    && C.proximoAniversario('2024-02-29', '2027-02-28') === '2028-02-29');

  console.log('\nregra de atraso configurável (achado 12)');
  const devedor = (await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'Devedor') RETURNING id`, [casa])).rows[0].id;
  await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, cliente_id, valor_baixado)
    VALUES ($1,'entrada',200,$2,$2,'pendente','negocio','venda',$3,0)`, [casa, dia(-45), devedor]);
  let cr = await creditoDoCliente(casa, devedor, HOJE);
  confere('padrão: trava (conta vencida há 45 dias)', cr.regraAtraso === 'travar' && !podeVenderAPrazo(cr, 50).ok);
  await defineRegraDeAtraso(casa, 'livre', dona);
  cr = await creditoDoCliente(casa, devedor, HOJE);
  confere('empresa escolheu não travar: passa', cr.regraAtraso === 'livre' && podeVenderAPrazo(cr, 50).ok);
  await consulta(`UPDATE cliente SET limite_credito = 100 WHERE id = $1`, [devedor]);
  cr = await creditoDoCliente(casa, devedor, HOJE);
  confere('mas o limite definido continua valendo', !podeVenderAPrazo(cr, 50).ok);
  const { salvaAlcadas, alcadasDaCasa } = await import('../src/aprovacoes.js');
  await salvaAlcadas(casa, { pagamento: 1000, desconto: null, cancelamento_nota: false, gerenteAprova: true }, dona);
  confere('salvar as alçadas não apaga a regra de atraso', (await regraDeAtraso(casa)) === 'livre' && (await alcadasDaCasa(casa)).pagamento === 1000);
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  if (casa) {
    await consulta('DELETE FROM webhook_envio WHERE webhook_id IN (SELECT id FROM webhook WHERE casa_id = $1)', [casa]).catch(() => {});
    await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch((e) => console.log('limpeza:', e.message));
  }
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
