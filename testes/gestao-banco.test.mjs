/**
 * Gestão, onda 1, contra o banco: DRE gerencial com EBITDA (contas conferidas
 * à mão), centros de custo, consolidação do grupo, rentabilidade por cliente,
 * Command Center, crédito do cliente (limite e atraso) e duas etapas no login.
 */
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { dreGerencial, montaDre, rentabilidade, criaCentrosSugeridos, centrosDaCasa } = await import('../src/gerencial.js');
const { dadosDoComando, lancamentosDaLinha } = await import('../src/comando.js');
const { paginaComando, paginaDreGerencial } = await import('../src/html-comando.js');
const { creditoDoCliente, podeVenderAPrazo, defineLimite, score } = await import('../src/credito.js');
const { registraVenda } = await import('../src/registro.js');
const { preparaMfa, confirmaMfa, resolveDesafio, estadoMfa, mandaCodigoDoDesafio } = await import('../src/mfa.js');
const { entraComSenha, defineSenha } = await import('../src/senha.js');
const { codigo, passoDe } = await import('../src/totp.js');
const { criaEmpresa, validaEmpresa } = await import('../src/empresas.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const HOJE = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const dia = (n) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const TEL = '5534900009901';
const casas = [];
try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate) VALUES ('Gestao','Gestão Ltda','ambos',false,false,'empresa','2027-12-31') RETURNING id`)).rows[0].id;
  casas.push(casa);
  const pessoa = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dona',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const mov = (c, tipo, valor, categoria, extra = {}) => consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, cliente_id, baixado_em)
     VALUES ($1,$2,$3,$4,$5,$6,'negocio',$7,$8,$9,$10)`,
    [c, tipo, valor, extra.fato ?? HOJE, extra.caixa ?? HOJE, extra.situacao ?? 'baixado', categoria, extra.situacao === 'pendente' ? 0 : valor, extra.cliente ?? null, extra.situacao === 'pendente' ? null : (extra.baixado ?? extra.caixa ?? HOJE)]);

  console.log('\nDRE gerencial (conta feita à mão)');
  await mov(casa, 'entrada', 1000, 'venda');
  await mov(casa, 'saida', 60, 'impostos');
  await mov(casa, 'saida', 400, 'mercadoria');
  await mov(casa, 'saida', 20, 'taxas_cartao');
  await mov(casa, 'saida', 200, 'estrutura');
  await mov(casa, 'saida', 10, 'juros_tarifas');
  let d = await dreGerencial(casa, HOJE);
  const a = d.atual;
  confere('receita 1.000 − deduções 60 = receita líquida 940', a.receitaBruta === 1000 && a.deducoes === 60 && a.receitaLiquida === 940, JSON.stringify(a));
  confere('− custos variáveis 420 = margem de contribuição 520 (55,3%)', a.custosVariaveis === 420 && a.margemContribuicao === 520 && a.margemContribuicaoPct === 55.3);
  confere('− despesas fixas 200 = EBITDA 320 (34%)', a.despesasFixas === 200 && a.ebitda === 320 && a.ebitdaPct === 34);
  confere('− financeiro 10 = resultado 310', a.financeiro === 10 && a.resultado === 310);
  confere('ponto de equilíbrio: 200 ÷ 55,3% = 361,54', a.pontoEquilibrio === 361.54, a.pontoEquilibrio);
  confere('montaDre pura: entrada fora da receita (juro recebido) reduz o grupo', montaDre([{ grupo: 'financeiro', categoria: 'j', rotulo: 'J', tipo: 'entrada', total: 5 }]).financeiro === -5);

  console.log('\ncentros de custo');
  await criaCentrosSugeridos(casa);
  const { centros, mapa } = await centrosDaCasa(casa);
  confere('três centros sugeridos, categorias ligadas', centros.length === 3 && !!mapa.estrutura && !!mapa.mercadoria);
  d = await dreGerencial(casa, HOJE);
  const adm = d.centros.find((c) => c.nome === 'Administrativo');
  confere('DRE por centro: Administrativo tem estrutura 200 e juros 10', adm && adm.dre.despesasFixas === 200 && adm.dre.financeiro === 10, JSON.stringify(d.centros.map((c) => [c.nome, c.dre.despesasFixas])));
  const linhas = await lancamentosDaLinha([casa], { grupo: 'custo_variavel', de: d.periodo.de, ate: d.periodo.ate });
  confere('drill-down: os 2 lançamentos dos custos variáveis', linhas.length === 2 && linhas[0].valor === 400);

  console.log('\nconsolidação do grupo');
  const filial = (await criaEmpresa(casa, pessoa, validaEmpresa({ nome: 'Filial Gestão' }).dados, { limite: 3 })).id;
  casas.push(filial);
  await mov(filial, 'entrada', 500, 'venda');
  await mov(filial, 'saida', 100, 'mercadoria');
  const cons = await dreGerencial(casa, HOJE, { consolidar: true });
  confere('consolidado: receita 1.500, EBITDA 720, duas unidades', cons.consolidado && cons.atual.receitaBruta === 1500 && cons.atual.ebitda === 720 && cons.unidades.length === 2, JSON.stringify(cons.atual));
  confere('por unidade: a filial com 400 de margem', cons.unidades.find((u) => u.id === filial).dre.margemContribuicao === 400);

  console.log('\nrentabilidade e Command Center');
  const cliente = (await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'Cliente Bom') RETURNING id`, [casa])).rows[0].id;
  const ruim = (await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'Cliente Ruim') RETURNING id`, [casa])).rows[0].id;
  await consulta(`INSERT INTO venda (casa_id, numero, cliente_id, total, custo_total, forma_pagamento, data) VALUES ($1,1,$2,300,100,'pix',$4),($1,2,$3,100,130,'pix',$4)`, [casa, cliente, ruim, HOJE]);
  const rent = await rentabilidade(casa, HOJE, { dimensao: 'cliente' });
  confere('quem dá lucro primeiro; quem dá prejuízo aparece', rent.linhas[0].nome === 'Cliente Bom' && rent.linhas[0].margem === 200 && rent.negativos === 1);
  const cc = await dadosDoComando(casa, HOJE, { estrategico: true });
  const tela = paginaComando({ dono: { nome: 'Dona', negocio: 'Gestão Ltda', acesso: null }, plano: null, d: cc, codigo: 'mes' });
  confere('Command Center: EBITDA, margem, alertas e quem dá lucro', /EBITDA/.test(tela) && /Margem de contribuição/.test(tela) && /Quem dá lucro/.test(tela) && /Vendendo com prejuízo/.test(tela) && !/undefined|NaN/.test(tela));
  const semPlano = paginaComando({ dono: { nome: 'Dona', negocio: 'X', acesso: null }, plano: null, d: await dadosDoComando(casa, HOJE, { estrategico: false }), codigo: 'mes' });
  confere('sem o plano: EBITDA trancado, apontando o plano', /🔒/.test(semPlano) && /Empresa\+/.test(semPlano) && !/Quem dá lucro/.test(semPlano));
  confere('DRE gerencial: página com drill-down', /href="\/gerencial\/lancamentos\?p=mes&amp;grupo=receita"|href="\/gerencial\/lancamentos\?p=mes&grupo=receita"/.test(paginaDreGerencial({ dono: { nome: 'D', negocio: 'G', acesso: null }, plano: null, d, codigo: 'mes' })));

  console.log('\ncrédito do cliente');
  confere('score: sem histórico = novo; em dia = A; muito atrasado = D', score({}).nota === 'novo' && score({ pagas: 10, emDia: 10 }).nota === 'A' && score({ pagas: 1, maiorAtrasoAberto: 90, vencidasAbertas: 1 }).nota === 'D');
  await defineLimite(casa, cliente, '100,00');
  let c = await creditoDoCliente(casa, cliente, HOJE);
  confere('limite 100, nada em aberto: disponível 100', c.limite === 100 && c.emAberto === 0 && c.disponivel === 100);
  let r = await registraVenda(casa, { valor: 150, cliente: 'Cliente Bom', clienteId: cliente, descricao: 'serviço' }, HOJE);
  confere('venda a prazo de 150 com limite de 100: recusada, nada gravado', r.semCredito && /limite/.test(r.motivo) && (await creditoDoCliente(casa, cliente, HOJE)).emAberto === 0, JSON.stringify(r));
  r = await registraVenda(casa, { valor: 150, cliente: 'Cliente Bom', clienteId: cliente, aVista: true, descricao: 'serviço' }, HOJE);
  confere('à vista passa', !r.semCredito && !!r.numero, JSON.stringify(r));
  r = await registraVenda(casa, { valor: 80, cliente: 'Cliente Bom', clienteId: cliente, descricao: 'serviço' }, HOJE);
  confere('a prazo dentro do limite passa e fica em aberto', !r.semCredito && (await creditoDoCliente(casa, cliente, HOJE)).emAberto === 80, JSON.stringify(r));
  await mov(casa, 'entrada', 50, 'venda', { situacao: 'pendente', caixa: dia(-40), fato: dia(-70), cliente: ruim });
  c = await creditoDoCliente(casa, ruim, HOJE);
  confere('cliente com conta vencida há 40 dias (sem limite): trava a prazo', !podeVenderAPrazo(c, 10).ok && /vencida há 40 dias/.test(podeVenderAPrazo(c, 10).motivo) && c.nota !== 'A');
  await defineLimite(casa, cliente, '');
  confere('limite em branco: sem trava de limite', (await creditoDoCliente(casa, cliente, HOJE)).limite === null);

  console.log('\nduas etapas no login');
  await defineSenha(pessoa, { email: 'gestao.mfa@exemplo.com', senha: 'bolo de fubá na janela', confirma: 'bolo de fubá na janela' });
  const codigos = [];
  const envia = async (canal, para, cod) => { codigos.push({ canal, para, cod }); return true; };
  let e = await entraComSenha('gestao.mfa@exemplo.com', 'bolo de fubá na janela', 'teste', { envia });
  confere('sem o app: senha certa ainda não entra; o código vai no WhatsApp da pessoa', e.mfa && e.metodo === 'whatsapp' && !e.sessao && codigos.length === 1 && codigos[0].canal === 'whatsapp' && /^\d{6}$/.test(codigos[0].cod) && e.final?.length === 4, JSON.stringify({ e, codigos }));
  const mensagens = (await consulta('SELECT codigo_hash FROM mfa_desafio WHERE pessoa_id = $1', [pessoa])).rows;
  confere('no banco só o hash do código', mensagens.length === 1 && mensagens[0].codigo_hash.length === 64 && !mensagens[0].codigo_hash.includes(codigos[0].cod));
  const errado = codigos[0].cod === '000000' ? '111111' : '000000';
  confere('código errado: não entra', (await resolveDesafio(e.desafio, errado, 'teste')).motivo === 'errado');
  confere('reenviar logo em seguida: espere', (await mandaCodigoDoDesafio(e.desafio, { envia })).erro === 'espere');
  const novo = await mandaCodigoDoDesafio(e.desafio, { envia, agora: Date.now() + 31000 }).catch((x) => ({ erro: x.message }));
  const atual = codigos.at(-1).cod;
  confere('reenviar depois de 30 s: código novo; o velho deixa de valer', novo.ok && codigos.length === 2
    && (codigos[0].cod === atual || (await resolveDesafio(e.desafio, codigos[0].cod, 'teste')).motivo === 'errado'), JSON.stringify(novo));
  const ent = await resolveDesafio(e.desafio, atual, 'teste');
  confere('código certo do WhatsApp abre a sessão', ent.ok && !!ent.sessao, JSON.stringify(ent));
  confere('e não vale duas vezes', (await resolveDesafio(e.desafio, atual, 'teste')).motivo === 'expirado');
  const prep = await preparaMfa(pessoa, 'gestao.mfa@exemplo.com');
  confere('preparar: segredo e QR Code, ainda desligada', prep.ok && /<svg/.test(prep.qr) && !(await estadoMfa(pessoa)).ativo);
  confere('código errado não liga', !!(await confirmaMfa(pessoa, '000000')).erro || codigo(prep.segredo, passoDe()) === '000000');
  const p1 = passoDe();
  confere('código certo liga', (await confirmaMfa(pessoa, codigo(prep.segredo, p1))).ok && (await estadoMfa(pessoa)).ativo);
  e = await entraComSenha('gestao.mfa@exemplo.com', 'bolo de fubá na janela', 'teste');
  confere('senha certa agora pede o código (sem sessão ainda)', e.mfa && !!e.desafio && !e.sessao);
  confere('o mesmo código da ativação não vale de novo', (await resolveDesafio(e.desafio, codigo(prep.segredo, p1), 'teste')).motivo === 'errado');
  const proximo = codigo(prep.segredo, p1 + 1);
  const ok = await resolveDesafio(e.desafio, proximo, 'teste');
  confere('código do próximo passo abre a sessão', ok.ok && !!ok.sessao, JSON.stringify(ok));
  confere('o desafio é de uso único', (await resolveDesafio(e.desafio, codigo(prep.segredo, p1 + 1), 'teste')).motivo === 'expirado');
  e = await entraComSenha('gestao.mfa@exemplo.com', 'bolo de fubá na janela', 'teste', { envia });
  const antes = codigos.length;
  confere('com o app ligado: pede o app e não manda mensagem', e.metodo === 'app' && codigos.length === antes);
  const troca = await mandaCodigoDoDesafio(e.desafio, { envia });
  const ent2 = await resolveDesafio(e.desafio, codigos.at(-1).cod, 'teste');
  confere('sem o app em mãos: pede o código no WhatsApp e entra com ele', troca.ok && codigos.length === antes + 1 && ent2.ok, JSON.stringify({ troca, ent2 }));
} catch (err) {
  confere('a suíte quebrou', false, err.stack);
} finally {
  for (const c of casas.reverse()) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
