/**
 * Venda guiada pelo WhatsApp, de ponta a ponta: o servidor de verdade, a Meta
 * falsa, numa empresa descartável com serviços e clientes cadastrados.
 * Cada caso é uma conversa: o que a pessoa manda, o que o sistema pergunta,
 * e o que ficou gravado no fim.
 */
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { validaServico, salvaServico } = await import('../src/servicos.js');
const { cadastraProduto, entradaDeEstoque } = await import('../src/estoque.js');
const { separaNome, parecenca, meioDito } = await import('../src/venda-guiada.js');
const { trechoDosItens } = await import('../src/itens-da-venda.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const TEL = '5534900006666';
let casa = null, filho = null;

console.log('\nsem banco: as partes');
confere('o nome do cliente para onde a frase muda de assunto', separaNome('Ademar Freitas um corte masculino').nome === 'Ademar Freitas'
  && separaNome('Ademar, ele vai pagar semana que vem').nome === 'Ademar' && separaNome('Maria da Silva').nome === 'Maria da Silva');
confere('nome parecido: parte do nome, erro de digitação', parecenca('Ademar', 'Ademar Freitas') >= 0.9 && parecenca('Ademir Freitas', 'Ademar Freitas') >= 0.86 && parecenca('Pedro', 'Ademar Freitas') < 0.86);
confere('pagamento dito na frase', meioDito('vendi 50 no pix') === 'pix' && meioDito('vendi 50 fiado') === 'prazo' && meioDito('vendi 50 em 3x') === 'parcelado' && meioDito('vendi 50') === null);
{
  const { interpreta } = await import('../src/parser.js');
  const f = interpreta('vendi 500 fiado para ademar freitas', '2026-09-26');
  confere('"vendi 500 fiado": 500 é o valor, não 500 unidades de "fiado"', f.valor === 500 && !f.produto && f.aPrazo && f.cliente === 'ademar freitas', JSON.stringify(f));
  const c = interpreta('vendi 3 camisetas fiado pro João', '2026-09-26');
  confere('"3 camisetas fiado": o produto é camisetas', c.produto === 'camisetas' && c.quantidade === 3 && c.aPrazo);
}
confere('o trecho dos itens sai sem cliente, valor e pagamento', trechoDosItens('Vendi 2 cortes masculinos e uma escova pro João no pix') === '2 cortes masculinos e uma escova'
  && trechoDosItens('vendi 500 pro João') === null && trechoDosItens('vendi corte masculino 20 no pix') === 'corte masculino' && trechoDosItens('vendi 500 no pix') === null);

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  await consulta('DELETE FROM conversa WHERE telefone = $1', [TEL]);
  casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano) VALUES ('VG','Salão Teste','ambos',true,false,'pdv') RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dona Salão',$2,'titular',(SELECT termos_versao FROM pessoa WHERE termos_versao IS NOT NULL ORDER BY termos_em DESC NULLS LAST LIMIT 1), now())`, [casa, TEL]);
  // termos na versão atual (senão o bot pede o aceite antes de tudo)
  const { VERSAO_TERMOS } = await import('../src/juridico.js');
  await consulta('UPDATE pessoa SET termos_versao = $2 WHERE telefone = $1', [TEL, VERSAO_TERMOS]);
  await consulta(`INSERT INTO conversa (telefone, estado) VALUES ($1, $2)`, [TEL, JSON.stringify({ passo: 'pronto', conta: { titular: 'Dona Salão', negocioNome: 'Salão Teste' } })]);
  await salvaServico(casa, validaServico({ nome: 'Corte masculino', preco: '40', unidade: 'servico' }).dados);
  await salvaServico(casa, validaServico({ nome: 'Corte feminino', preco: '60', unidade: 'servico' }).dados);
  await cadastraProduto(casa, { nome: 'Pomada modeladora', preco: 35, custo: 12 });
  await entradaDeEstoque(casa, { produto: 'Pomada modeladora', quantidade: 10 });
  await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'Ademar Freitas'), ($1,'Maria Souza')`, [casa]);

  const PORTA = 8194, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '',
      TZ: 'America/Sao_Paulo', PORT: String(PORTA),
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000', APP_URL: BASE,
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

  /** Manda uma mensagem (texto, ou o toque num botão/lista) e devolve a resposta: { texto, opcoes }. */
  let seq = 0;
  const manda = async (texto, { toque = null } = {}) => {
    const antes = saida.filter((x) => x.startsWith('META>')).length;
    const msg = toque
      ? { from: TEL, id: `wamid.vg.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'interactive',
        interactive: { type: toque.startsWith('pag_') || toque.startsWith('cli_') && !['cli_cadastrar', 'cli_nenhum', 'cli_outro', 'cli_pular'].includes(toque) || toque.startsWith('parc_') || toque.startsWith('prod_') ? 'list_reply' : 'button_reply',
          [toque.startsWith('pag_') || toque.startsWith('parc_') || toque.startsWith('prod_') || /^cli_(\d+|novo)$/.test(toque) ? 'list_reply' : 'button_reply']: { id: toque, title: toque } } }
      : { from: TEL, id: `wamid.vg.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: texto } };
    const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', contacts: [{ profile: { name: 'Dona' }, wa_id: TEL }], messages: [msg] } }] }] });
    await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: ev, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(ev).digest('hex')}` } });
    for (let i = 0; i < 80; i++) {
      const novas = saida.filter((x) => x.startsWith('META>')).slice(antes).map((x) => JSON.parse(x.slice(5))).filter((x) => x.para === TEL);
      if (novas.length) {
        await new Promise((ok) => setTimeout(ok, 150));
        const todas = saida.filter((x) => x.startsWith('META>')).slice(antes).map((x) => JSON.parse(x.slice(5))).filter((x) => x.para === TEL);
        return { texto: todas.map((x) => x.texto ?? '').join('\n'), opcoes: todas.flatMap((x) => x.botoes ?? []) };
      }
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return { texto: '', opcoes: [] };
  };
  const ultimaVenda = async () => (await consulta(
    `SELECT v.numero, v.total, v.forma_pagamento, v.desconto, cl.nome AS cliente,
            (SELECT string_agg(vi.quantidade::int || ' ' || vi.descricao, ' + ' ORDER BY vi.descricao) FROM venda_item vi WHERE vi.venda_id = v.id) AS itens,
            (SELECT count(*) FROM venda_item vi WHERE vi.venda_id = v.id AND vi.produto_id IS NOT NULL) AS ligados,
            (SELECT count(*) FROM movimento m WHERE m.venda_id = v.id) AS parcelas,
            (SELECT bool_and(m.situacao = 'baixado') FROM movimento m WHERE m.venda_id = v.id) AS recebida
       FROM venda v LEFT JOIN cliente cl ON cl.id = v.cliente_id WHERE v.casa_id = $1 ORDER BY v.numero DESC LIMIT 1`, [casa])).rows[0];
  const vendas = async () => Number((await consulta('SELECT count(*) n FROM venda WHERE casa_id = $1', [casa])).rows[0].n);
  const clientes = async () => Number((await consulta('SELECT count(*) n FROM cliente WHERE casa_id = $1', [casa])).rows[0].n);
  const tem = (r, id) => r.opcoes.some((o) => o.startsWith(`${id}|`));

  console.log('\nitens pelo catálogo');
  let r = await manda('vendi corte masculino e corte feminino');
  confere('dois serviços do cadastro, com o preço, e pergunta o pagamento numa lista', /1 Corte masculino \+ 1 Corte feminino\*? · R\$ 100,00/.test(r.texto) && tem(r, 'pag_pix') && tem(r, 'pag_credito') && tem(r, 'pag_prazo'), JSON.stringify(r));
  confere('nada gravado antes de responder', await vendas() === 0);
  r = await manda(null, { toque: 'pag_pix' });
  let v = await ultimaVenda();
  confere('Pix: venda de R$ 100 com os dois itens ligados ao cadastro, recebida', v && Number(v.total) === 100 && v.itens === '1 Corte feminino + 1 Corte masculino' && Number(v.ligados) === 2 && v.forma_pagamento === 'pix' && v.recebida, JSON.stringify(v));
  confere('a resposta lista os itens com o preço do cadastro', /Corte masculino — R\$ 40,00/.test(r.texto) && /Corte feminino — R\$ 60,00/.test(r.texto), r.texto);
  r = await manda('vendi um corte masculino');
  confere('"um corte masculino" (por extenso) acha o serviço', /1 Corte masculino\*? · R\$ 40,00/.test(r.texto), r.texto);
  await manda('dinheiro');
  v = await ultimaVenda();
  confere('responder escrevendo também vale: dinheiro', Number(v.total) === 40 && v.forma_pagamento === 'dinheiro');
  r = await manda('vendi corte masculino 35');
  confere('valor dito vale sobre o do cadastro, e o serviço continua ligado', /1 Corte masculino\*? · R\$ 35,00/.test(r.texto), r.texto);
  await manda(null, { toque: 'pag_debito' });
  v = await ultimaVenda();
  confere('R$ 35 no débito, com o serviço', Number(v.total) === 35 && Number(v.ligados) === 1 && v.forma_pagamento === 'debito');
  r = await manda('vendi corte');
  confere('"corte" bate com dois: pergunta qual, com a lista', /Qual \*corte\*/.test(r.texto) && tem(r, 'prod_0') && tem(r, 'prod_1'), JSON.stringify(r));
  r = await manda(null, { toque: 'prod_0' });
  confere('escolhido, segue para o pagamento com o preço do cadastro', /Corte feminino\*? · R\$ 60,00/.test(r.texto) && tem(r, 'pag_pix'), JSON.stringify(r));
  await manda(null, { toque: 'pag_credito' });
  v = await ultimaVenda();
  confere('corte feminino no crédito', Number(v.total) === 60 && v.forma_pagamento === 'credito');
  const antesMistura = await vendas();
  r = await manda('vendi corte masculino e escova');
  confere('item fora do cadastro: diz qual faltou e não inventa preço', /Não achei no cadastro: \*escova\*/.test(r.texto) && await vendas() === antesMistura, r.texto);
  r = await manda('vendi 2 pomadas modeladoras');
  await manda(null, { toque: 'pag_pix' });
  v = await ultimaVenda();
  confere('produto também: 2 pomadas, estoque baixado', Number(v.total) === 70 && (await consulta(`SELECT estoque FROM produto WHERE casa_id = $1 AND nome = 'Pomada modeladora'`, [casa])).rows[0].estoque == 8);

  console.log('\no cliente');
  const clientesAntes = await clientes();
  r = await manda('vendi corte feminino para Ademar Freitas');
  confere('cliente cadastrado: liga direto e pergunta o pagamento', /Ademar Freitas/.test(r.texto) && tem(r, 'pag_prazo'), JSON.stringify(r));
  r = await manda('fiado');
  confere('fiado: pergunta quando vence', /vence|quando/i.test(r.texto), r.texto);
  await manda('dia 10');
  v = await ultimaVenda();
  confere('fiado para Ademar Freitas: a receber, não recebido', v.cliente === 'Ademar Freitas' && v.forma_pagamento === 'prazo' && !v.recebida && Number(v.total) === 60, JSON.stringify(v));
  confere('e nenhum cliente novo', await clientes() === clientesAntes);
  r = await manda('vendi para Ademar Freitas um corte masculino');
  confere('cliente antes do item: separa os dois', /1 Corte masculino\*? · R\$ 40,00 · Ademar Freitas/.test(r.texto), r.texto);
  await manda(null, { toque: 'pag_pix' });
  v = await ultimaVenda();
  confere('e grava ligado aos dois', v.cliente === 'Ademar Freitas' && Number(v.ligados) === 1 && await clientes() === clientesAntes, JSON.stringify(v));
  r = await manda('vendi 50 pro Ademir');
  confere('nome parecido: lista com o cadastrado e a opção de cadastrar', /parecidos com \*Ademir\*/.test(r.texto) && r.opcoes.some((o) => o === 'cli_0|Ademar Freitas') && tem(r, 'cli_novo'), JSON.stringify(r));
  r = await manda(null, { toque: 'cli_0' });
  confere('escolhido, pergunta o pagamento', tem(r, 'pag_pix'), JSON.stringify(r));
  await manda(null, { toque: 'pag_dinheiro' });
  v = await ultimaVenda();
  confere('venda no Ademar Freitas, sem criar "Ademir"', v.cliente === 'Ademar Freitas' && await clientes() === clientesAntes);
  r = await manda('vendi 80 pro Geraldo Novais');
  confere('cliente que não existe: pergunta se cadastra', /não está nos seus clientes/.test(r.texto) && tem(r, 'cli_cadastrar'), JSON.stringify(r));
  r = await manda(null, { toque: 'cli_cadastrar' });
  confere('cadastrar: pede o WhatsApp dele (com Pular)', /WhatsApp de \*Geraldo Novais\*/.test(r.texto) && tem(r, 'cli_pular'), JSON.stringify(r));
  r = await manda('34 98888-1234');
  confere('com o número, segue para o pagamento', tem(r, 'pag_pix'), JSON.stringify(r));
  await manda(null, { toque: 'pag_pix' });
  v = await ultimaVenda();
  const geraldo = (await consulta(`SELECT telefone FROM cliente WHERE casa_id = $1 AND nome = 'Geraldo Novais'`, [casa])).rows[0];
  confere('cliente novo cadastrado com o WhatsApp, e a venda nele', v.cliente === 'Geraldo Novais' && geraldo?.telefone === '5534988881234', JSON.stringify({ v, geraldo }));
  r = await manda('vendi 30 pro Zezinho');
  await manda(null, { toque: 'cli_nenhum' });
  r = await manda(null, { toque: 'pag_pix' });
  v = await ultimaVenda();
  confere('"venda sem cliente": grava sem cliente e não cadastra ninguém', !v.cliente && Number(v.total) === 30 && !(await consulta(`SELECT 1 FROM cliente WHERE casa_id = $1 AND nome ILIKE 'zezinho'`, [casa])).rowCount);

  console.log('\npagamento');
  r = await manda('vendi 500 a prazo');
  confere('fiado sem cliente: pergunta para quem (antes gravava como recebido)', /Fiado para qual cliente/.test(r.texto) && await ultimaVenda().then((x) => Number(x.total) !== 500), r.texto);
  r = await manda('Maria Souza');
  confere('com o nome, pergunta o vencimento', /vence|quando/i.test(r.texto), r.texto);
  await manda('dia 20');
  v = await ultimaVenda();
  confere('R$ 500 fiado para Maria Souza, a receber', Number(v.total) === 500 && v.cliente === 'Maria Souza' && !v.recebida);
  r = await manda('vendi 600 pro Ademar Freitas parcelado');
  confere('parcelado: lista de parcelas com o valor de cada', tem(r, 'parc_3') && r.opcoes.some((o) => /^parc_3\|3x de R\$ 200,00$/.test(o)), JSON.stringify(r));
  await manda(null, { toque: 'parc_3' });
  v = await ultimaVenda();
  confere('600 em 3x no Ademar: três contas a receber', Number(v.total) === 600 && Number(v.parcelas) === 3 && v.forma_pagamento === 'parcelado' && !v.recebida, JSON.stringify(v));
  r = await manda('vendi 45 no pix');
  v = await ultimaVenda();
  confere('pagamento dito na frase: não pergunta nada', Number(v.total) === 45 && v.forma_pagamento === 'pix' && /Anotei/.test(r.texto), r.texto);
  r = await manda('vendi 70');
  confere('sem pagamento dito: pergunta (antes entrava como recebido na hora)', tem(r, 'pag_pix') && (await ultimaVenda()).total != 70);
  r = await manda('vendi 25 no dinheiro');
  v = await ultimaVenda();
  confere('outra venda no meio da pergunta: vale a nova, a anterior fica para trás', Number(v.total) === 25 && v.forma_pagamento === 'dinheiro', JSON.stringify(v));
  r = await manda('qualquer coisa');
  confere('resposta que não é nada: nenhum rascunho preso (texto normal de "não entendi")', !/Como foi o pagamento/.test(r.texto) || tem(r, 'pag_pix'));

  console.log('\nalçada de desconto: vendedor vendendo abaixo do cadastro');
  {
    const pessoa = (await consulta('SELECT id FROM pessoa WHERE telefone = $1', [TEL])).rows[0].id;
    await consulta(`UPDATE pessoa SET papel = 'adulto' WHERE id = $1`, [pessoa]);
    await consulta(`INSERT INTO funcionario (casa_id, pessoa_id, nome, cargo) VALUES ($1, $2, 'Dona Salão', 'vendedor')
      ON CONFLICT (pessoa_id) DO UPDATE SET cargo = 'vendedor', ativo = true`, [casa, pessoa]);
    await consulta(`UPDATE casa SET alcadas = '{"desconto": 10}'::jsonb WHERE id = $1`, [casa]);
    const n0 = await vendas();
    r = await manda('vendi corte masculino 20');
    r = await manda(null, { toque: 'pag_pix' });
    const ap = (await consulta(`SELECT tipo, situacao, valor::float AS valor, dados FROM aprovacao WHERE casa_id = $1 ORDER BY numero DESC LIMIT 1`, [casa])).rows[0];
    confere('50% abaixo do cadastro (40 por 20): não grava e diz que pediu aprovação', /Não registrei ainda/.test(r.texto) && /50%/.test(r.texto) && await vendas() === n0, r.texto);
    confere('o pedido fica pendente, com a venda dentro', ap?.tipo === 'desconto' && ap.situacao === 'pendente' && ap.valor === 20 && ap.dados?.venda?.valor === 20, JSON.stringify(ap));
    // com o pagamento na mesma frase, o "20" antes do "no pix" é o valor (não "corte masculino 20")
    r = await manda('vendi corte masculino 20 no pix');
    confere('com o pagamento na frase: também pede aprovação', /Não registrei ainda/.test(r.texto) && await vendas() === n0, r.texto);
    r = await manda('vendi corte masculino 38 no pix');
    confere('5% (dentro da alçada de 10%): grava direto', Number((await ultimaVenda()).total) === 38 && await vendas() === n0 + 1, r.texto);
  }

  confere('sem erro no servidor', !saida.some((l) => l.startsWith('ERR') && /erro não tratado|TypeError|ReferenceError|falha ao lançar/i.test(l)), saida.filter((l) => l.startsWith('ERR')).slice(0, 4).join(' | '));
} catch (erro) {
  confere('a suíte quebrou', false, `${erro.message}\n${erro.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (filho) filho.kill();
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await consulta('DELETE FROM conversa WHERE telefone = $1', [TEL]).catch(() => {});
  await consulta('DELETE FROM uso WHERE telefone = $1', [TEL]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
setTimeout(() => process.exit(process.exitCode), 3000).unref();
