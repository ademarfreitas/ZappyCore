/**
 * PDV, segunda leva, de ponta a ponta (servidor e banco): o vendedor da venda
 * diferente de quem opera o caixa, e as promoções automáticas — criadas na
 * tela, aplicadas no carrinho, recalculadas no servidor, sem PIN, com a venda
 * que chega da fila depois de a promoção acabar, e no relatório.
 */
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { criaProduto } = await import('../src/cadastro.js');
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TELS = ['5534900006701', '5534900006702', '5534900006703'];
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const casas = [];
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('PDV2','PDV2 Loja','produto',false,false,'pdv','2099-12-31') RETURNING id`)).rows[0].id;
  casas.push(casa);
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Lia Dona',$2,'titular',$3,now()) RETURNING id`, [casa, TELS[0], VERSAO_TERMOS])).rows[0].id;
  const caixaP = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Rui Caixa',$2,'adulto',$3,now()) RETURNING id`, [casa, TELS[1], VERSAO_TERMOS])).rows[0].id;
  const rui = (await consulta(`INSERT INTO funcionario (casa_id, nome, telefone, cargo, pessoa_id) VALUES ($1,'Rui Caixa',$2,'vendedor',$3) RETURNING id`, [casa, TELS[1], caixaP])).rows[0].id;
  const vera = (await consulta(`INSERT INTO funcionario (casa_id, nome, telefone, cargo) VALUES ($1,'Vera Vendas',$2,'vendedor') RETURNING id`, [casa, TELS[2]])).rows[0].id;
  // outra empresa com um funcionário: o id dele não pode virar vendedor aqui
  const outra = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano) VALUES ('Outra','Outra','produto',false,false,'pdv') RETURNING id`)).rows[0].id;
  casas.push(outra);
  const intruso = (await consulta(`INSERT INTO funcionario (casa_id, nome, cargo) VALUES ($1,'Intruso','vendedor') RETURNING id`, [outra])).rows[0].id;

  const cam = (await criaProduto(casa, { nome: 'Camiseta P2', preco: 50, custo: 20, estoque: 100, estoque_minimo: 0, codigo_barras: '7891000000021' })).produto;
  await consulta(`UPDATE produto SET categoria = 'Roupas' WHERE id = $1`, [cam.id]);
  const bone = (await criaProduto(casa, { nome: 'Boné P2', preco: 40, custo: 10, estoque: 100, estoque_minimo: 0 })).produto;

  const PORTA = 8197, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1, TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-pdv2' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const sessao = async (p) => { const s = (await abreSessao(casa, p, 'teste')).sessao; return { ck: `sessao=${s}`, form: createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32) }; };
  const L = await sessao(dona), R = await sessao(caixaP);
  const pega = (c, s = L) => fetch(BASE + c, { headers: { cookie: s.ck }, redirect: 'manual' });
  const posta = (c, dados, s = L) => fetch(BASE + c, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: s.ck }, body: new URLSearchParams(dados).toString() });
  const vende = (corpo, s = L) => fetch(`${BASE}/pdv/venda`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-form': s.form, origin: BASE, cookie: s.ck }, body: JSON.stringify({ envio: randomUUID(), ...corpo }) }).then((r) => r.json());
  const item = (p, q, extra = {}) => ({ produtoId: p.id, descricao: p.nome, quantidade: q, preco: p.preco, precoTabela: p.preco, ...extra });

  // os dois abrem o caixa
  for (const s of [L, R]) await posta('/pdv/abrir', { form: s.form, fundo: '100,00', operador: s === L ? 'Lia' : 'Rui' }, s);
  confere('os dois caixas abertos', (await consulta('SELECT count(*)::int n FROM caixa_sessao WHERE casa_id = $1 AND fechado_em IS NULL', [casa])).rows[0].n === 2);

  console.log('\nvendedor ≠ operador');
  let t = await (await pega('/pdv')).text();
  confere('a tela tem o botão Vendedor (F3) e a equipe que vende', /id="bt-vend"/.test(t) && /Vera Vendas/.test(t) && /F3/.test(t));
  let r = await vende({ itens: [item(bone, 1)], pagamentos: [{ forma: 'dinheiro', valor: 40 }], vendedorId: vera });
  let v = (await consulta('SELECT vendedor_id, caixa_sessao_id FROM venda WHERE id = $1', [r.vendaId])).rows[0];
  confere('a venda é da Vera, no caixa da Lia', r.ok && v.vendedor_id === vera, JSON.stringify(r));
  r = await vende({ itens: [item(bone, 1)], pagamentos: [{ forma: 'dinheiro', valor: 40 }] }, R);
  confere('sem escolher: vale quem opera o caixa (Rui)', r.ok && (await consulta('SELECT vendedor_id FROM venda WHERE id = $1', [r.vendaId])).rows[0].vendedor_id === rui);
  r = await vende({ itens: [item(bone, 1)], pagamentos: [{ forma: 'dinheiro', valor: 40 }], vendedorId: intruso }, R);
  confere('funcionário de outra empresa: ignorado, fica o operador', r.ok && (await consulta('SELECT vendedor_id FROM venda WHERE id = $1', [r.vendaId])).rows[0].vendedor_id === rui);

  console.log('\npromoções');
  confere('o operador (vendedor) não mexe nas promoções', (await pega('/pdv/promocoes', R)).status === 403);
  let resp = await posta('/pdv/promocoes', { form: L.form, acao: 'criar', nome: 'Leve 3 pague 2', tipo: 'leve_pague', produto: cam.id, leve: '3', pague: '2' });
  t = await resp.text();
  confere('a dona cria "leve 3 pague 2" na tela', resp.status === 200 && /Promoção criada/.test(t) && /Leve 3 pague 2/.test(t), t.slice(0, 300));
  await posta('/pdv/promocoes', { form: L.form, acao: 'criar', nome: '10% roupas', tipo: 'percentual', categoria: 'Roupas', percentual: '10' });
  const promo = (await consulta(`SELECT id FROM promocao WHERE casa_id = $1 AND nome = 'Leve 3 pague 2'`, [casa])).rows[0].id;
  t = await (await pega('/pdv')).text();
  confere('o PDV recebe as promoções e o motor', /Leve 3 pague 2/.test(t) && /aplicaPromocoes/.test(t));

  r = await vende({ itens: [item(cam, 3, { promo: 50, promocaoId: promo })], pagamentos: [{ forma: 'dinheiro', valor: 100 }] }, R);
  const vi = r.ok ? (await consulta('SELECT promocao_id, desconto_promocao::float AS dp, desconto::float AS d FROM venda_item WHERE venda_id = $1', [r.vendaId])).rows[0] : null;
  confere('3 camisetas a R$ 100: a de maior desconto (leve 3) vale, sem pedir o PIN ao vendedor', r.ok && vi?.promocao_id === promo && vi.dp === 50 && vi.d === 50, JSON.stringify(r));
  r = await vende({ itens: [item(cam, 3, { promo: 150, promocaoId: promo })], pagamentos: [{ forma: 'dinheiro', valor: 0.01 }] }, R);
  confere('promoção inventada no navegador: o servidor recalcula e recusa o pagamento', !r.ok && /somam/.test(r.erro ?? ''), JSON.stringify(r));
  r = await vende({ itens: [item(cam, 1, { promo: 5, promocaoId: promo })], pagamentos: [{ forma: 'dinheiro', valor: 45 }] }, R);
  const vi2 = r.ok ? (await consulta('SELECT promocao_id, desconto_promocao::float AS dp FROM venda_item WHERE venda_id = $1', [r.vendaId])).rows[0] : null;
  confere('1 camiseta: vale o 10% da categoria (o declarado errado é ignorado)', r.ok && vi2?.dp === 5 && vi2.promocao_id !== promo, JSON.stringify(r));
  r = await vende({ itens: [item(cam, 3, { preco: 45, promo: 0 })], pagamentos: [{ forma: 'dinheiro', valor: 135 }] });
  confere('preço mexido à mão: sem promoção', r.ok && (await consulta('SELECT desconto_promocao::float AS dp FROM venda_item WHERE venda_id = $1', [r.vendaId])).rows[0].dp === 0, JSON.stringify(r));

  // a venda que estava na fila sem internet chega depois de a promoção acabar
  await posta('/pdv/promocoes', { form: L.form, acao: 'encerrar', id: promo });
  r = await vende({ itens: [item(cam, 3, { promo: 50, promocaoId: promo })], pagamentos: [{ forma: 'dinheiro', valor: 100 }] }, R);
  confere('venda da fila: a promoção que acabou de encerrar ainda vale para ela', r.ok, JSON.stringify(r));
  await consulta(`UPDATE promocao SET encerrada_em = now() - interval '10 days' WHERE id = $1`, [promo]);
  r = await vende({ itens: [item(cam, 3, { promo: 50, promocaoId: promo })], pagamentos: [{ forma: 'dinheiro', valor: 100 }] }, R);
  confere('encerrada há 10 dias: não vale mais', !r.ok, JSON.stringify(r));

  console.log('\nrelatório e auditoria');
  t = await (await pega(`/pdv/relatorio?de=${hoje}&ate=${hoje}`)).text();
  confere('o relatório mostra quem vendeu e o que cada promoção custou', /Por vendedor/.test(t) && /Vera Vendas/.test(t) && /Rui Caixa/.test(t) && /<h2>Promoções<\/h2>/.test(t) && /Leve 3 pague 2/.test(t));
  t = await (await pega('/pdv/promocoes')).text();
  confere('a lista mostra vendas e desconto dado de cada uma', /encerrada/.test(t) && /R\$ 100,00/.test(t), t.match(/Leve 3 pague 2[\s\S]{0,400}/)?.[0]);
  confere('criar e encerrar ficam na auditoria', (await consulta(`SELECT count(*)::int n FROM auditoria WHERE casa_id = $1 AND entidade = 'promocao'`, [casa])).rows[0].n === 3);
} catch (e) {
  confere('a suíte quebrou', false, e.stack);
} finally {
  if (filho) filho.kill();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
