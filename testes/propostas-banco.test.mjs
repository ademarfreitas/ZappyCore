/**
 * Serviços, orçamentos e faturas, contra o banco, numa empresa descartável.
 * O que mais importa: orçamento não mexe em dinheiro nem em relatório antes de
 * aprovado; aprovado vira venda pelo caminho de sempre; desfazer volta tudo.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { abreSessao } = await import('../src/acesso.js');
const { hoje } = await import('../src/data.js');
const { validaServico, salvaServico, servicoDaCasa, relServicos, catalogoParaOrcamento } = await import('../src/servicos.js');
const { validaProposta, criaProposta, atualizaProposta, listaPropostas, propostaDaCasa, enviaProposta, abreLink, aprovaProposta,
  recusaProposta, cancelaProposta, faturaDaCasa, linkDaFatura, situacaoDa } = await import('../src/propostas.js');
const { relatorio } = await import('../src/relatorios.js');
const { extratoDoMes, fluxoDeCaixa, mesDe } = await import('../src/financeiro.js');
const { desfazOperacao, gravaOperacao, novaOperacao } = await import('../src/operacoes.js');
const { payloadPix, crc16, chavePix } = await import('../src/pix.js');
const { registraRecebimento } = await import('../src/registro.js');
const { cadastraProduto, entradaDeEstoque } = await import('../src/estoque.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = hoje();
const MES = mesDe(HOJE.slice(0, 7), HOJE);
const dias = (k) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + k * 86400000).toISOString().slice(0, 10);
const form = (o) => { const p = new URLSearchParams(); for (const [k, v] of Object.entries(o)) for (const x of [].concat(v)) p.append(k, x); return p; };
const perto = (a, b) => Math.abs(a - b) < 0.011;
let casa;
let filho = null;
const TEL_DONO = '5534900007777';

try {
  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano) VALUES ('Srv','Studio Teste','servico',true,false,'pdv') RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);

  console.log('\no Pix');
  const ex = '00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***6304';
  confere('CRC igual ao do exemplo do manual do BR Code (Banco Central)', crc16(ex) === '1D3D');
  confere('reconhece CPF, CNPJ, celular, e-mail e chave aleatória',
    chavePix('529.982.247-25')?.tipo === 'cpf' && chavePix('11.222.333/0001-81')?.tipo === 'cnpj' && chavePix('+55 34 99999-8888')?.tipo === 'celular'
    && chavePix('Pix@Loja.com')?.chave === 'pix@loja.com' && chavePix('123e4567-e12b-12d1-a456-426655440000')?.tipo === 'aleatoria');
  confere('recusa chave que não é chave', chavePix('abc') === null && chavePix('123') === null);
  const pix = payloadPix({ chave: '529.982.247-25', nome: 'Stúdio Ação & Cia Ltda Com Nome Grande', cidade: 'São José dos Campos', valor: 1234.5, txid: 'V12-P1' });
  confere('o copia e cola tem valor, nome e cidade sem acento, no tamanho do padrão, e fecha o CRC',
    pix.ok && pix.payload.includes('54071234.50') && /59\d\dSTUDIO ACAO CIA LTDA COM/.test(pix.payload) && pix.payload.includes('6015SAO JOSE DOS CA')
    && pix.payload.endsWith(crc16(pix.payload.slice(0, -4))), pix.payload);

  console.log('\nserviços');
  confere('nome e preço bastam', validaServico({ nome: 'Consultoria', preco: '150' }).ok);
  confere('preço "1.500" é R$ 1.500', validaServico({ nome: 'Projeto', preco: '1.500' }).dados?.preco === 1500);
  confere('unidade fora da lista é recusada', !!validaServico({ nome: 'X', preco: '1', unidade: 'litro' }).erros?.unidade);
  const consultoria = await salvaServico(casa, validaServico({ nome: 'Consultoria', preco: '150,00', custo: '40', unidade: 'hora', duracao: '60', descricao: 'Diagnóstico do negócio' }).dados);
  const instalacao = await salvaServico(casa, validaServico({ nome: 'Instalação', preco: '300', unidade: 'visita' }).dados);
  confere('cadastra no catálogo, como item do tipo serviço', !!consultoria.id
    && (await consulta('SELECT tipo, estoque FROM produto WHERE id = $1', [consultoria.id])).rows[0].tipo === 'servico');
  confere('com o que é só de serviço ao lado', (await servicoDaCasa(casa, consultoria.id))?.unidade === 'hora' && (await servicoDaCasa(casa, consultoria.id))?.duracao === 60);
  await cadastraProduto(casa, { nome: 'Cabo HDMI', preco: 40, custo: 15 });
  await entradaDeEstoque(casa, { produto: 'Cabo HDMI', quantidade: 5 });
  const conflito = await salvaServico(casa, validaServico({ nome: 'Cabo HDMI', preco: '10' }).dados);
  confere('nome que já é de um produto é recusado', /produto chamado/.test(conflito.erros?.nome ?? ''));
  const dup = await salvaServico(casa, validaServico({ nome: 'consultoria', preco: '10' }).dados);
  confere('nem serviço repetido', /serviço chamado/.test(dup.erros?.nome ?? ''));
  await salvaServico(casa, validaServico({ nome: 'Consultoria', preco: '180', unidade: 'hora' }).dados, consultoria.id);
  confere('editar muda o preço', (await servicoDaCasa(casa, consultoria.id)).preco === 180);
  const prods = await relatorio('produtos', casa, HOJE, 'mes');
  confere('a aba Produtos não mostra serviço', !prods.linhas.some((l) => l.nome === 'Consultoria') && prods.linhas.some((l) => l.nome === 'Cabo HDMI'));
  const cat = await catalogoParaOrcamento(casa);
  confere('o catálogo do orçamento traz serviços primeiro, com a unidade', cat[0]?.tipo === 'servico' && cat.find((x) => x.nome === 'Consultoria')?.unidade === 'hora');

  console.log('\no formulário do orçamento');
  const base = { cliente: 'Maria Cliente', item_descricao: ['Consultoria', 'Instalação', 'Cabo HDMI', ''], item_qtd: ['3', '1', '2', ''], item_preco: ['180', '300', '40', ''], validade: dias(10), forma: 'parcelado', parcelas: '3', prazo_dias: '30', desconto: '40' };
  const v = validaProposta(form(base), HOJE);
  confere('itens, desconto e total', v.ok && v.dados.itens.length === 3 && v.dados.subtotal === 920 && v.dados.total === 880, JSON.stringify(v.erros ?? v.dados));
  confere('linha pela metade é erro, dizendo qual', /Linha 2/.test(validaProposta(form({ ...base, item_preco: ['180', '', '40', ''] }), HOJE).erros?.itens ?? ''));
  confere('sem item nenhum é erro', !!validaProposta(form({ cliente: 'X' }), HOJE).erros?.itens);
  confere('desconto maior que o total é erro', !!validaProposta(form({ ...base, desconto: '5000' }), HOJE).erros?.desconto);
  confere('validade no passado é erro', !!validaProposta(form({ ...base, validade: dias(-1) }), HOJE).erros?.validade);
  confere('parcelado em 13x é erro', !!validaProposta(form({ ...base, parcelas: '13' }), HOJE).erros?.parcelas);

  console.log('\norçamento não é dinheiro');
  const extratoAntes = await extratoDoMes(casa, MES, HOJE);
  const fluxoAntes = await fluxoDeCaixa(casa, MES, HOJE, '30');
  const orc = await criaProposta(casa, v.dados);
  confere('cria com número próprio (ORC 1)', orc.numero === 1);
  const orc2 = await criaProposta(casa, validaProposta(form({ cliente: 'João Balcão', item_descricao: 'Consultoria', item_qtd: '1', item_preco: '180' }), HOJE).dados);
  confere('e o próximo é o 2', orc2.numero === 2);
  confere('o cliente novo foi cadastrado', (await consulta(`SELECT 1 FROM cliente WHERE casa_id = $1 AND nome = 'Maria Cliente'`, [casa])).rowCount === 1);
  confere('nenhuma venda nasceu', (await consulta('SELECT count(*) n FROM venda WHERE casa_id = $1', [casa])).rows[0].n === '0');
  confere('nenhuma conta a receber nasceu', (await consulta('SELECT count(*) n FROM movimento WHERE casa_id = $1', [casa])).rows[0].n === '0');
  confere('o estoque não mexeu', (await consulta(`SELECT estoque FROM produto WHERE casa_id = $1 AND nome = 'Cabo HDMI'`, [casa])).rows[0].estoque == 5);
  const relV = await relatorio('vendas', casa, HOJE, 'mes');
  const relR = await relatorio('receber', casa, HOJE, 'mes');
  confere('nem vendas, nem a receber, nem extrato, nem fluxo veem o orçamento',
    relV.total.vendas === 0 && relR.linhas.length === 0 && (await extratoDoMes(casa, MES, HOJE)).linhas.length === extratoAntes.linhas.length
    && (await fluxoDeCaixa(casa, MES, HOJE, '30')).saldo === fluxoAntes.saldo);
  const p1 = await propostaDaCasa(casa, orc.id);
  confere('os itens ligam ao catálogo e levam a unidade', p1.itens[0].produtoId === consultoria.id && p1.itens[0].unidade === 'hora' && p1.itens[2].produtoId !== null);
  confere('é um rascunho', p1.status === 'rascunho' && situacaoDa(p1, HOJE) === 'rascunho');
  confere('passada a validade, aparece como expirado (sem gravar nada)', situacaoDa({ status: 'enviado', validade: dias(-1) }, HOJE) === 'expirado');

  console.log('\nenviar e o link');
  const env = await enviaProposta(casa, orc.id, HOJE);
  confere('enviar marca como enviado e gera um link', !!env.token && (await propostaDaCasa(casa, orc.id)).status === 'enviado');
  confere('o banco guarda só o hash do código', (await consulta('SELECT count(*) n FROM documento_publico WHERE token_hash = $1', [env.token])).rows[0].n === '0');
  const aberto = await abreLink(env.token, 'orcamento');
  confere('o link abre o orçamento certo', aberto?.alvoId === orc.id && aberto?.casaId === casa);
  confere('link de orçamento não abre fatura', (await abreLink(env.token, 'fatura')) === null);
  confere('código inventado não abre nada', (await abreLink('x'.repeat(32), 'orcamento')) === null && (await abreLink('../../etc', 'orcamento')) === null);
  const ed = await atualizaProposta(casa, orc.id, { ...v.dados, observacao: 'Inclui deslocamento' });
  confere('editar enquanto aguarda resposta', !!ed.id && (await propostaDaCasa(casa, orc.id)).observacao === 'Inclui deslocamento');

  console.log('\naprovar vira venda');
  const opId = novaOperacao();
  const ap = await aprovaProposta(casa, orc.id, HOJE, { nome: 'Maria Cliente', ip: '203.0.113.9', operacaoId: opId });
  await gravaOperacao({ id: opId, casaId: casa, origem: 'web', acao: 'venda', interpretacao: { intencao: 'venda', valor: ap.total, cliente: ap.cliente }, efeitos: {} });
  confere('aprovado: nasce a venda #1', ap.ok && ap.vendaNumero === 1, JSON.stringify(ap));
  const venda = (await consulta('SELECT * FROM venda WHERE id = $1', [ap.vendaId])).rows[0];
  confere('com o total do orçamento, o desconto e de onde veio', Number(venda.total) === 880 && Number(venda.desconto) === 40 && venda.proposta_id === orc.id);
  const itens = (await consulta('SELECT descricao, total, custo, produto_id FROM venda_item WHERE venda_id = $1', [ap.vendaId])).rows;
  confere('os itens da venda somam o total (o desconto se distribui)', perto(itens.reduce((s, i) => s + Number(i.total), 0), 880), JSON.stringify(itens));
  confere('o custo vem do cadastro (margem de verdade)', Number(venda.custo_total) === 3 * 40 + 2 * 15, String(venda.custo_total));
  confere('produto baixa estoque; serviço não', (await consulta(`SELECT estoque FROM produto WHERE casa_id = $1 AND nome = 'Cabo HDMI'`, [casa])).rows[0].estoque == 3);
  const contas = (await consulta(`SELECT valor, data_caixa::text AS venc, situacao, valor_baixado FROM movimento WHERE venda_id = $1 ORDER BY data_caixa`, [ap.vendaId])).rows;
  confere('3 parcelas a receber, a 1ª em 30 dias, nada pago ainda', contas.length === 3 && contas[0].venc === dias(30) && contas.every((x) => x.situacao === 'pendente' && Number(x.valor_baixado) === 0)
    && perto(contas.reduce((s, x) => s + Number(x.valor), 0), 880), JSON.stringify(contas));
  const relV2 = await relatorio('vendas', casa, HOJE, 'mes');
  confere('agora aparece em Vendas, com os itens', relV2.total.vendas === 1 && relV2.total.faturamento === 880 && /Consultoria/.test(relV2.linhas[0].itens ?? ''));
  confere('o caixa não mudou: aprovar não é receber', (await fluxoDeCaixa(casa, MES, HOJE, '30')).saldo === fluxoAntes.saldo);
  const aprovado = await propostaDaCasa(casa, orc.id);
  confere('o orçamento guarda quem aprovou, quando e a venda', aprovado.status === 'aprovado' && aprovado.respostaNome === 'Maria Cliente' && aprovado.vendaNumero === 1 && aprovado.faturas.length === 3);
  confere('aprovar de novo não cria outra venda', (await aprovaProposta(casa, orc.id, HOJE)).jaAprovado && (await consulta('SELECT count(*) n FROM venda WHERE casa_id = $1', [casa])).rows[0].n === '1');
  confere('aprovado não se edita', !!(await atualizaProposta(casa, orc.id, v.dados)).erro);

  console.log('\na fatura');
  const f1 = await faturaDaCasa(casa, aprovado.faturas[0].id);
  confere('a fatura tem cliente, parcela, vencimento, itens e o orçamento de origem',
    f1.cliente === 'Maria Cliente' && f1.parcela === '1/3' && f1.vencimento === dias(30) && f1.itens.length === 3 && f1.propostaNumero === 1 && !f1.quitada);
  const tokF = await linkDaFatura(casa, f1.id);
  confere('o link da fatura abre a fatura', (await abreLink(tokF, 'fatura'))?.alvoId === f1.id);
  // como o WhatsApp e o site fazem: o recebimento entra no Histórico com o que mudou
  const opR = novaOperacao();
  const rec = await registraRecebimento(casa, { cliente: 'Maria Cliente', valor: f1.valor, operacaoId: opR }, HOJE);
  await gravaOperacao({ id: opR, casaId: casa, origem: 'web', acao: 'recebimento', interpretacao: { intencao: 'recebimento', valor: f1.valor }, efeitos: { antes: rec.antes ?? [] } });
  confere('recebida pelo "Receber" de sempre, a fatura aparece paga', (await faturaDaCasa(casa, f1.id)).quitada);

  console.log('\nrecusar, cancelar, expirar');
  await enviaProposta(casa, orc2.id, HOJE);
  confere('o cliente recusa, com motivo', (await recusaProposta(casa, orc2.id, HOJE, { nome: 'João', motivo: 'Achei caro' })).ok
    && (await propostaDaCasa(casa, orc2.id)).motivo === 'Achei caro');
  confere('recusado não se aprova pelo link', !!(await aprovaProposta(casa, orc2.id, HOJE)).erro);
  const orc3 = await criaProposta(casa, validaProposta(form({ cliente: 'Maria Cliente', item_descricao: 'Instalação', item_qtd: '1', item_preco: '300', validade: HOJE }), HOJE).dados);
  confere('vencido, o cliente não aprova pelo link', /validade/.test((await aprovaProposta(casa, orc3.id, dias(1))).erro ?? ''));
  confere('cancelar encerra', (await cancelaProposta(casa, orc3.id)).ok && (await propostaDaCasa(casa, orc3.id)).status === 'cancelado');
  const orc4 = await criaProposta(casa, validaProposta(form({ cliente: 'Maria Cliente', item_descricao: 'Cabo HDMI', item_qtd: '10', item_preco: '40' }), HOJE).dados);
  const semEst = await aprovaProposta(casa, orc4.id, HOJE, { peloDono: true });
  confere('sem estoque não aprova, e diz do quê', semEst.semEstoque && /Cabo HDMI/.test(semEst.erro));
  confere('e nada ficou pela metade', (await consulta('SELECT count(*) n FROM venda WHERE casa_id = $1', [casa])).rows[0].n === '1'
    && (await propostaDaCasa(casa, orc4.id)).status === 'rascunho');
  const lista = await listaPropostas(casa, HOJE);
  confere('a lista resume: abertos, aprovados e conversão', lista.total.aprovados === 1 && lista.total.conversao === 50 && lista.linhas.length === 4);

  console.log('\ndesfazer a aprovação');
  const d = await desfazOperacao(casa, opId);
  confere('desfaz pelo Histórico quando nada foi pago... e com pagamento, recusa', d.ok === false && d.motivo === 'depende', JSON.stringify(d));
  // um orçamento novo, aprovado e desfeito sem pagamento
  const orc5 = await criaProposta(casa, validaProposta(form({ cliente: 'Maria Cliente', item_descricao: ['Cabo HDMI', 'Instalação'], item_qtd: ['1', '1'], item_preco: ['40', '300'] }), HOJE).dados);
  const op5 = novaOperacao();
  const ap5 = await aprovaProposta(casa, orc5.id, HOJE, { operacaoId: op5, peloDono: true });
  await gravaOperacao({ id: op5, casaId: casa, origem: 'web', acao: 'venda', interpretacao: { intencao: 'venda', valor: ap5.total }, efeitos: {} });
  const d5 = await desfazOperacao(casa, op5);
  confere('desfeito: a venda e as contas somem', d5.ok && (await consulta('SELECT count(*) n FROM venda WHERE id = $1', [ap5.vendaId])).rows[0].n === '0'
    && (await consulta('SELECT count(*) n FROM movimento WHERE venda_id = $1', [ap5.vendaId])).rows[0].n === '0');
  confere('o estoque volta', (await consulta(`SELECT estoque FROM produto WHERE casa_id = $1 AND nome = 'Cabo HDMI'`, [casa])).rows[0].estoque == 3);
  confere('e o orçamento volta a esperar resposta', (await propostaDaCasa(casa, orc5.id)).status === 'enviado');

  console.log('\nserviços vendidos');
  const rs = await relServicos(casa, { de: MES.de, ate: MES.ate });
  confere('a aba Serviços soma o que cada um vendeu', rs.linhas.find((l) => l.nome === 'Consultoria')?.vendidos === 3 && rs.linhas.find((l) => l.nome === 'Instalação')?.vendidos === 1, JSON.stringify(rs.linhas));

  // ------------------------------------------------------ pelo site de verdade
  console.log('\npelo site: o dono');
  await consulta(`UPDATE casa SET pix_chave = '52998224725', pix_cidade = 'Uberlandia', telefone = '5534988880000' WHERE id = $1`, [casa]);
  const titular = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao) VALUES ($1,'Dona Srv',$2,'titular','x') RETURNING id`, [casa, TEL_DONO])).rows[0].id;
  await consulta(`UPDATE cliente SET telefone = '5534977771111' WHERE casa_id = $1 AND nome = 'Maria Cliente'`, [casa]);
  const PORTA = 8193, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '',
      TZ: 'America/Sao_Paulo', PORT: String(PORTA),
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v',
      WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000', APP_URL: BASE,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const sessaoDe = async (pessoa) => {
    const { sessao } = await abreSessao(casa, pessoa, 'teste');
    return { ck: `sessao=${sessao}`, tok: createHash('sha256').update(`form:${sessao}`).digest('hex').slice(0, 32) };
  };
  const dono = await sessaoDe(titular);
  const pega = (c, ck = dono.ck) => fetch(BASE + c, { headers: ck ? { cookie: ck } : {}, redirect: 'manual' });
  const posta = (c, dados, { ck = dono.ck, origem = BASE } = {}) => fetch(BASE + c, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(origem ? { origin: origem } : {}), host: `127.0.0.1:${PORTA}`, ...(ck ? { cookie: ck } : {}) },
    body: form(dados).toString(),
  });
  const limpa = (h) => !/undefined|NaN|\[object/.test(h);

  const abaS = await (await pega('/servicos')).text();
  confere('a aba Serviços lista o catálogo, sem os produtos', abaS.includes('Consultoria') && abaS.includes('por hora') && !abaS.includes('Cabo HDMI') && limpa(abaS));
  const novoS = await posta('/servicos', { form: dono.tok, nome: 'Manutenção preventiva', preco: '250', unidade: 'visita', descricao: 'Limpeza e revisão' });
  confere('"+ Cadastrar serviço" pelo site', novoS.status === 303 && (await (await pega('/servicos')).text()).includes('Manutenção preventiva'));
  const lista0 = await (await pega('/orcamentos')).text();
  confere('Orçamentos lista, com o "+ Novo orçamento"', lista0.includes('ORC-0001') && lista0.includes('+ Novo orçamento') && limpa(lista0));
  const formNovo = await (await pega('/orcamentos/novo?cliente=Maria%20Cliente')).text();
  confere('o formulário vem com o cliente e o catálogo', formNovo.includes('value="Maria Cliente"') && formNovo.includes('Manutenção preventiva') && limpa(formNovo));
  const errado = await (await posta('/orcamentos', { form: dono.tok, cliente: 'Maria Cliente', item_descricao: 'Consultoria', item_qtd: '2', item_preco: '' })).text();
  confere('erro volta no formulário, dizendo a linha', /Linha 1: falta o preço/.test(errado) && errado.includes('value="Consultoria"'));
  const criado = await posta('/orcamentos', { form: dono.tok, cliente: 'Maria Cliente', item_descricao: ['Manutenção preventiva', 'Consultoria'], item_qtd: ['2', '1'], item_preco: ['250', '180'], forma: 'vista', validade: dias(7) });
  const idNovo = (criado.headers.get('location') ?? '').split('/')[2]?.split('?')[0];
  confere('salvar cria o rascunho e abre o documento', criado.status === 303 && /^[0-9a-f-]{36}$/.test(idNovo ?? ''));
  const doc = await (await pega(`/orcamentos/${idNovo}`)).text();
  confere('o documento tem a empresa, o cliente, os itens e o total', doc.includes('Studio Teste') && doc.includes('Maria Cliente') && doc.includes('2 visitas') && doc.includes('R$ 680,00') && doc.includes('Limpeza e revisão') && limpa(doc));
  const env2 = await (await posta(`/orcamentos/${idNovo}/enviar`, { form: dono.tok })).text();
  const linkPub = env2.match(/value="(http[^"]+\/o\/[A-Za-z0-9_-]+)"/)?.[1];
  confere('enviar dá o link e o WhatsApp do cliente com a mensagem', !!linkPub && env2.includes('https://wa.me/5534977771111?text=') && /aprova com um clique/.test(decodeURIComponent(env2.match(/wa\.me\/[^"]+/)?.[0] ?? '')));
  const tokPub = linkPub.split('/o/')[1];

  console.log('\npelo site: o cliente');
  const pub = await pega(`/o/${tokPub}`, null);
  const pubTxt = await pub.text();
  confere('o link abre sem login', pub.status === 200 && pubTxt.includes('ORC-0006') && pubTxt.includes('Aprovar orçamento de R$ 680,00') && !pubTxt.includes('class="nav"'));
  confere('sem vazar o endereço para fora e sem ir para busca', pub.headers.get('referrer-policy') === 'no-referrer' && /noindex/.test(pub.headers.get('x-robots-tag') ?? '') && /script-src 'nonce-/.test(pub.headers.get('content-security-policy') ?? ''));
  confere('link inventado dá 404', (await pega(`/o/${'a'.repeat(32)}`, null)).status === 404);
  confere('aprovar vindo de outro site é recusado', (await posta(`/o/${tokPub}`, { acao: 'aprovar', nome: 'X', concordo: 'sim' }, { ck: null, origem: 'https://golpe.example' })).status === 403);
  const semNome = await (await posta(`/o/${tokPub}`, { acao: 'aprovar', nome: '', concordo: 'sim' }, { ck: null, origem: 'null' })).text();
  confere('sem nome não aprova, e diz por quê', /Escreva o seu nome/.test(semNome));
  const antesMeta = saida.filter((x) => x.startsWith('META>')).length;
  const aprov = await posta(`/o/${tokPub}`, { acao: 'aprovar', nome: 'Maria Cliente', concordo: 'sim' }, { ck: null, origem: 'null' });
  confere('o cliente aprova pelo link (o navegador manda "Origin: null")', aprov.status === 303 && /feito=aprovado/.test(aprov.headers.get('location') ?? ''));
  const depois = await (await pega(`/o/${tokPub}?feito=aprovado`, null)).text();
  confere('e já vê como pagar: o QR Code e o Pix copia e cola', /Orçamento aprovado por Maria Cliente/.test(depois) && depois.includes('<svg') && /000201.*br\.gov\.bcb\.pix.*52998224725/.test(depois) && depois.includes('54066800'.slice(0, 4)));
  let aviso = null;
  for (let i = 0; i < 40 && !aviso; i++) { aviso = saida.filter((x) => x.startsWith('META>')).slice(antesMeta).map((x) => JSON.parse(x.slice(5))).find((x) => x.para === TEL_DONO); if (!aviso) await new Promise((ok) => setTimeout(ok, 150)); }
  confere('o dono é avisado no WhatsApp', /aprovou o orçamento ORC-0006/.test(aviso?.texto ?? ''), JSON.stringify(aviso));
  const vendaWeb = (await consulta('SELECT id, numero FROM venda WHERE proposta_id = $1', [idNovo])).rows[0];
  confere('virou venda', !!vendaWeb);
  const docAprov = await (await pega(`/orcamentos/${idNovo}`)).text();
  confere('para o dono: aprovado, a venda e a fatura', docAprov.includes('Aprovado por <b>Maria Cliente</b>') && docAprov.includes(`venda #${vendaWeb.numero}`) && docAprov.includes('>Fatura</a>'));

  console.log('\na fatura pelo site');
  const mov = (await consulta('SELECT id FROM movimento WHERE venda_id = $1', [vendaWeb.id])).rows[0].id;
  const fatDono = await (await pega(`/faturas/${mov}`)).text();
  confere('o dono vê a fatura com o QR', fatDono.includes('Pague com Pix: R$ 680,00') && fatDono.includes('<svg') && fatDono.includes('Enviar ao cliente') && limpa(fatDono));
  const envF = await (await posta(`/faturas/${mov}/enviar`, { form: dono.tok })).text();
  const linkF = envF.match(/value="(http[^"]+\/f\/[A-Za-z0-9_-]+)"/)?.[1];
  confere('enviar a fatura dá o link /f/', !!linkF && envF.includes('wa.me/5534977771111'));
  const fPub = await (await pega(`/f/${linkF.split('/f/')[1]}`, null)).text();
  confere('o cliente abre a fatura sem login e paga com Pix', fPub.includes('Pague com Pix: R$ 680,00') && fPub.includes('Copiar código Pix') && !fPub.includes('class="nav"'));
  await consulta(`UPDATE movimento SET valor_baixado = valor, situacao = 'baixado', baixado_em = $2 WHERE id = $1`, [mov, HOJE]);
  confere('paga, a fatura diz que está paga e some o Pix', /Fatura paga/.test(await (await pega(`/f/${linkF.split('/f/')[1]}`, null)).text()));

  console.log('\nperfis');
  const pVend = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,'Vera Vendas','5534977772222','adulto') RETURNING id`, [casa])).rows[0].id;
  const fVend = (await consulta(`INSERT INTO funcionario (casa_id, pessoa_id, nome, cargo) VALUES ($1,$2,'Vera Vendas','vendedor') RETURNING id`, [casa, pVend])).rows[0].id;
  const vend = await sessaoDe(pVend);
  const listaV = await (await pega('/orcamentos', vend.ck)).text();
  confere('a vendedora não vê os orçamentos dos outros', !listaV.includes('ORC-0001') && /Nenhum orçamento/.test(listaV));
  confere('nem abre pelo endereço', (await pega(`/orcamentos/${idNovo}`, vend.ck)).status === 404);
  const dela = await posta('/orcamentos', { form: vend.tok, cliente: 'Cliente da Vera', item_descricao: 'Consultoria', item_qtd: '1', item_preco: '180', vendedor: '' }, { ck: vend.ck });
  const idDela = (dela.headers.get('location') ?? '').split('/')[2]?.split('?')[0];
  confere('cria o dela, e sai no nome dela mesmo sem escolher', dela.status === 303 && (await propostaDaCasa(casa, idDela))?.vendedorId === fVend);
  const abaSV = await (await pega('/servicos', vend.ck)).text();
  confere('vê Serviços sem custo e sem cadastrar', abaSV.includes('Consultoria') && !abaSV.includes('Margem') && !abaSV.includes('+ Cadastrar serviço'));
  confere('não abre fatura (é do financeiro)', (await pega(`/faturas/${mov}`, vend.ck)).status === 403);
  const pEsc = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,'Edu Escritório','5534977773333','adulto') RETURNING id`, [casa])).rows[0].id;
  await consulta(`INSERT INTO funcionario (casa_id, pessoa_id, nome, cargo) VALUES ($1,$2,'Edu Escritório','escritorio')`, [casa, pEsc]);
  const esc = await sessaoDe(pEsc);
  const listaE = await (await pega('/orcamentos', esc.ck)).text();
  confere('o escritório vê todos, sem criar', listaE.includes('ORC-0001') && !listaE.includes('+ Novo orçamento'));
  confere('e o POST é recusado', (await posta('/orcamentos', { form: esc.tok, cliente: 'X', item_descricao: 'Y', item_preco: '1' }, { ck: esc.ck })).status === 403);
  confere('mas manda fatura', (await pega(`/faturas/${mov}`, esc.ck)).status === 200);

  console.log('\nlogin por código');
  confere('o login continua recusando pedido de outro site', (await posta('/entrar', { email: 'a@b.com', senha: 'x' }, { ck: null, origem: 'https://golpe.example' })).status === 403);
  confere('sem erro no servidor', !saida.some((l) => l.startsWith('ERR') && /erro não tratado|TypeError|ReferenceError/.test(l)), saida.filter((l) => l.startsWith('ERR')).slice(0, 3).join(' | '));

  await consulta('DELETE FROM casa WHERE id = $1', [casa]);
  casa = null;
} catch (erro) {
  confere('a suíte quebrou', false, `${erro.message}\n${erro.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (filho) filho.kill();
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
setTimeout(() => process.exit(process.exitCode), 3000).unref();
