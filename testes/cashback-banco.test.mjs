/**
 * Cashback e reconquista de ponta a ponta (servidor e banco): a venda com
 * cliente ganha crédito, o PDV usa o crédito como vale, cancelar e devolver
 * estornam, o plano sem CRM não dá, e o bônus de volta abre o WhatsApp do dono
 * com o aviso — uma vez a cada 60 dias — e mede quem voltou.
 */
import { spawn } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { criaProduto } = await import('../src/cadastro.js');
const { permissaoDaRota } = await import('../src/perfis.js');
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TELS = ['5534900006801', '5534900006802', '5534900006803'];
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const diasAtras = (n) => new Date(Date.parse(`${hoje}T12:00:00Z`) - n * 86400000).toISOString().slice(0, 10);
const casas = [];
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, cashback)
    VALUES ('CB','Pet da Lia','produto',false,false,'crm','2099-12-31', '{"ligado":true,"pct":5,"validade":30,"bonus":10,"bonusValidade":15}') RETURNING id`)).rows[0].id;
  casas.push(casa);
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Lia Dona',$2,'titular',$3,now()) RETURNING id`, [casa, TELS[0], VERSAO_TERMOS])).rows[0].id;
  const ana = (await consulta(`INSERT INTO cliente (casa_id, nome, telefone) VALUES ($1,'Ana Souza','34999990001') RETURNING id`, [casa])).rows[0].id;
  const beto = (await consulta(`INSERT INTO cliente (casa_id, nome, telefone) VALUES ($1,'Beto Lima','34999990002') RETURNING id`, [casa])).rows[0].id;
  const caio = (await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'Caio Sem Fone') RETURNING id`, [casa])).rows[0].id;
  // o Beto comprava todo mês e sumiu há 140 dias (perdido)
  for (const [k, d] of [200, 170, 140].entries()) {
    await consulta(`INSERT INTO venda (casa_id, numero, cliente_id, data, status, total, custo_total) VALUES ($1, $2, $3, $4, 'confirmada', 300, 100)`, [casa, 9001 + k, beto, diasAtras(d)]);
  }
  const racao = (await criaProduto(casa, { nome: 'Ração CB', preco: 50, custo: 20, estoque: 100, estoque_minimo: 0 })).produto;

  const PORTA = 8198, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1, TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-cb' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const s = (await abreSessao(casa, dona, 'teste')).sessao;
  const L = { ck: `sessao=${s}`, form: createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32) };
  const pega = (c) => fetch(BASE + c, { headers: { cookie: L.ck }, redirect: 'manual' });
  const posta = (c, dados) => fetch(BASE + c, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: L.ck }, body: new URLSearchParams(dados).toString() });
  const vende = (corpo) => fetch(`${BASE}/pdv/venda`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-form': L.form, origin: BASE, cookie: L.ck }, body: JSON.stringify({ envio: randomUUID(), ...corpo }) }).then((r) => r.json());
  const item = (q) => ({ produtoId: racao.id, descricao: racao.nome, quantidade: q, preco: 50, precoTabela: 50 });
  const saldo = async (cli) => (await consulta(`SELECT saldo::float AS s FROM vale WHERE casa_id = $1 AND cliente_id = $2 AND origem = 'cashback'`, [casa, cli])).rows[0]?.s ?? 0;
  await posta('/pdv/abrir', { form: L.form, fundo: '100,00', operador: 'Lia' });

  console.log('\nganhar e usar no caixa');
  let r = await vende({ itens: [item(4)], cliente: { id: ana }, pagamentos: [{ forma: 'dinheiro', valor: 200 }] });
  confere('R$ 200 com a Ana: ganha R$ 10 (5%)', r.ok && r.cashback?.ganhou === 10 && r.cashback.saldo === 10 && /^[A-Z0-9]{8}$/.test(r.cashback.codigo ?? ''), JSON.stringify(r));
  const codigo = r.cashback?.codigo;
  let t = await (await pega(`/pdv/recibo/${r.vendaId}`)).text();
  confere('o recibo (e o WhatsApp dele) mostra o cashback e o código', t.includes('CASHBACK') && t.includes(codigo) && t.includes('ganhou'));
  t = await (await pega('/pdv')).text();
  confere('o PDV já conhece o código da Ana (preenche o vale sozinho)', t.includes(`"cb":"${codigo}"`));
  r = await vende({ itens: [item(1)], pagamentos: [{ forma: 'dinheiro', valor: 50 }] });
  confere('venda sem cliente: sem cashback', r.ok && !r.cashback);
  r = await vende({ itens: [item(2)], cliente: { id: ana }, pagamentos: [{ forma: 'vale', vale: codigo, valor: 10 }, { forma: 'pix', valor: 90 }] });
  confere('usa os R$ 10 e ganha 5% só dos R$ 90 pagos na hora', r.ok && r.cashback?.ganhou === 4.5 && (await saldo(ana)) === 4.5, JSON.stringify(r));
  const segunda = r.vendaId;

  console.log('\ncancelar e devolver');
  r = await posta(`/pdv/vendas/${segunda}/cancelar`, { form: L.form });
  confere('cancelar: os R$ 10 usados voltam e os R$ 4,50 ganhos saem', r.status === 303 && (await saldo(ana)) === 10, await saldo(ana));
  r = await vende({ itens: [item(2)], cliente: { id: ana }, pagamentos: [{ forma: 'dinheiro', valor: 100 }] });
  confere('mais R$ 100: saldo R$ 15', r.ok && (await saldo(ana)) === 15);
  const vi = (await consulta('SELECT id FROM venda_item WHERE venda_id = $1', [r.vendaId])).rows[0].id;
  r = await posta('/pdv/devolucao', { form: L.form, venda: r.vendaId, [`q_${vi}`]: '1', reembolso: 'dinheiro', motivo: 'teste' });
  confere('devolve metade da venda: sai metade do cashback dela (R$ 2,50)', r.status === 303 && (await saldo(ana)) === 12.5, await saldo(ana));
  const mov = (await consulta(`SELECT tipo, count(*)::int n FROM cashback_movimento WHERE casa_id = $1 AND cliente_id = $2 GROUP BY tipo ORDER BY tipo`, [casa, ana])).rows;
  confere('o extrato registra créditos e estornos', JSON.stringify(mov) === JSON.stringify([{ tipo: 'credito', n: 3 }, { tipo: 'estorno', n: 2 }]), JSON.stringify(mov));

  console.log('\nregra e plano');
  await consulta(`UPDATE vale SET validade = $2 WHERE casa_id = $1 AND cliente_id = $3 AND origem = 'cashback'`, [casa, diasAtras(1), ana]);
  r = await vende({ itens: [item(1)], cliente: { id: ana }, pagamentos: [{ forma: 'dinheiro', valor: 50 }] });
  confere('saldo vencido não soma: recomeça com o crédito novo', r.ok && r.cashback?.saldo === 2.5 && r.cashback.validade > hoje, JSON.stringify(r.cashback));
  await consulta(`UPDATE casa SET plano = 'pdv' WHERE id = $1`, [casa]);
  r = await vende({ itens: [item(1)], cliente: { id: ana }, pagamentos: [{ forma: 'dinheiro', valor: 50 }] });
  confere('plano sem CRM: não dá cashback', r.ok && !r.cashback, JSON.stringify(r));
  await consulta(`UPDATE casa SET plano = 'crm' WHERE id = $1`, [casa]);

  console.log('\nreconquista');
  t = await (await pega('/crm')).text();
  confere('CRM → Hoje: o Beto aparece para reconquistar, com o botão do bônus', t.includes('Reconquistar') && t.includes('Beto Lima') && t.includes(`/crm/clientes/${beto}/bonus`) && t.includes('Dar R$ 10 e avisar'));
  r = await posta(`/crm/clientes/${beto}/bonus`, { form: L.form, volta: '/crm' });
  const destino = r.headers.get('location') ?? '';
  confere('bônus: abre o WhatsApp do dono com o aviso para o Beto', r.status === 303 && destino.startsWith('https://wa.me/5534999990002') && decodeURIComponent(destino).includes('R$ 10,00') && decodeURIComponent(destino).includes('Oi Beto'), destino);
  confere('o crédito do Beto existe, vale 15 dias, e ficou anotado na ficha', (await saldo(beto)) === 10
    && (await consulta(`SELECT validade::text v FROM vale WHERE cliente_id = $1 AND origem = 'cashback'`, [beto])).rows[0].v === new Date(Date.parse(`${hoje}T12:00:00Z`) + 15 * 86400000).toISOString().slice(0, 10)
    && (await consulta(`SELECT count(*)::int n FROM cliente_nota WHERE cliente_id = $1 AND texto LIKE '%Bônus de volta%'`, [beto])).rows[0].n === 1);
  r = await posta(`/crm/clientes/${beto}/bonus`, { form: L.form, volta: '/crm' });
  confere('segundo bônus no mesmo mês: recusa', r.status === 303 && /60 dias/.test(decodeURIComponent(r.headers.get('location') ?? '')) && (await saldo(beto)) === 10);
  r = await posta(`/crm/clientes/${caio}/bonus`, { form: L.form, volta: '/crm' });
  confere('cliente sem WhatsApp: pede o telefone antes', /telefone/.test(decodeURIComponent(r.headers.get('location') ?? '')) && (await saldo(caio)) === 0);
  t = await (await pega('/crm')).text();
  confere('com saldo, a mensagem do Beto passa a lembrar o crédito', t.includes('tem R$ 10,00 de cashback'));
  r = await vende({ itens: [item(3)], cliente: { id: beto }, pagamentos: [{ forma: 'pix', valor: 150 }] });
  t = await (await pega('/crm/cashback')).text();
  confere('Cashback: a regra e quem voltou com o bônus (1 de 1)', t.includes('Voltaram com o bônus') && t.includes('100%') && t.includes('1 de 1 compraram'), t.match(/Voltaram[\s\S]{0,300}/)?.[0]);
  r = await posta('/crm/cashback', { form: L.form, pct: '2', validade: '60', bonus: '0', bonusValidade: '15' });
  confere('desligar (sem marcar): salva e desliga', r.status === 303 && (await consulta('SELECT cashback FROM casa WHERE id = $1', [casa])).rows[0].cashback.ligado === false);
  r = await vende({ itens: [item(1)], cliente: { id: ana }, pagamentos: [{ forma: 'dinheiro', valor: 50 }] });
  confere('desligado: venda sem cashback', r.ok && !r.cashback);
  confere('mudar a regra é de quem cuida da empresa', permissaoDaRota('POST', '/crm/cashback') === 'empresa' && permissaoDaRota('POST', `/crm/clientes/${beto}/bonus`) === 'clientes.editar');
  confere('o servidor não reclamou de nada', !saida.some((l) => l.startsWith('ERR')), saida.filter((l) => l.startsWith('ERR')).slice(0, 3).join(' | '));
} catch (e) {
  confere('a suíte quebrou', false, e.stack);
} finally {
  if (filho) filho.kill();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
