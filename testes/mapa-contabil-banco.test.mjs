/**
 * Mapa de contas contábil com banco de verdade: as partidas de cada tipo de
 * lançamento (à vista, a prazo, pagamento em dois meses pelo livro), a
 * conferência (débitos = créditos), o plano trocado pelo contador valendo no
 * arquivo, o código inválido recusado, o pacote com o arquivo 06 e a tela
 * pelo link do contador (a única escrita do link).
 */
import { spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';

const { consulta, fecha, transacao } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { registraBaixa } = await import('../src/baixas.js');
const MP = await import('../src/contabil/mapa.js');
const { pacoteDoMes } = await import('../src/contabil/pacote.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
const TEL = '5534900005551';
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
// dois meses fechados no passado recente: agosto e setembro do ano corrente
const ANO = hoje.slice(0, 4);
const AGO = `${ANO}-08`, SET = `${ANO}-09`;
let casa = null, filho = null;

/** Um arquivo de dentro do ZIP (o pacote usa deflate). */
function doZip(buf, nome) {
  let i = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const total = buf.readUInt16LE(i + 10);
  let p = buf.readUInt32LE(i + 16);
  for (let k = 0; k < total; k++) {
    const metodo = buf.readUInt16LE(p + 10), tam = buf.readUInt32LE(p + 20);
    const n = buf.readUInt16LE(p + 28), e = buf.readUInt16LE(p + 30), c = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    if (buf.slice(p + 46, p + 46 + n).toString('utf8') === nome) {
      const ini = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28);
      const dados = buf.slice(ini, ini + tam);
      return (metodo === 8 ? inflateRawSync(dados) : dados).toString('utf8');
    }
    p += 46 + n + e + c;
  }
  return null;
}

try {
  if (hoje.slice(0, 7) <= SET) throw new Error('o teste usa agosto e setembro já passados');
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, regime_tributario)
    VALUES ('Mapa Teste','Mapa Teste','ambos',false,false,'empresa',$1,'simples') RETURNING id`, [`${Number(ANO) + 1}-12-31`])).rows[0].id;
  const carteira = (await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio') RETURNING id`, [casa])).rows[0].id;
  const pessoa = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dona',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
  const cli = (await consulta(`INSERT INTO cliente (casa_id, nome, documento) VALUES ($1,'Cliente Prazo','52998224725') RETURNING id`, [casa])).rows[0].id;
  const forn = (await consulta(`INSERT INTO fornecedor (casa_id, nome, documento) VALUES ($1,'Atacado Bom','11222333000181') RETURNING id`, [casa])).rows[0].id;
  const mov = async (tipo, valor, fato, categoria, extra = {}) => (await consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, carteira_id, cliente_id, fornecedor_id, valor_baixado, baixado_em)
     VALUES ($1,$2,$3,$4,$5,$6,'negocio',$7,$8,$9,$10,$11,$12) RETURNING id`,
    [casa, tipo, valor, fato, extra.venc ?? fato, extra.pago ? 'baixado' : 'pendente', categoria, carteira, extra.cliente ?? null, extra.fornecedor ?? null,
      extra.pago ? valor : 0, extra.pago ? fato : null])).rows[0].id;

  // agosto: venda à vista 500; venda a prazo 1.000 (recebe 400 em agosto e 600 em setembro);
  // aluguel à vista 1.200; compra de mercadoria a prazo 800 (paga em setembro); gasto a prazo sem fornecedor 90
  await mov('entrada', 500, `${AGO}-05`, 'venda', { pago: true });
  const prazo = await mov('entrada', 1000, `${AGO}-10`, 'venda', { cliente: cli, venc: `${SET}-10` });
  await transacao((c) => registraBaixa(c, { casaId: casa, movimentoId: prazo, valor: 400, data: `${AGO}-20` }));
  await transacao((c) => registraBaixa(c, { casaId: casa, movimentoId: prazo, valor: 600, data: `${SET}-08` }));
  await mov('saida', 1200, `${AGO}-01`, 'estrutura', { pago: true });
  const compra = await mov('saida', 800, `${AGO}-12`, 'mercadoria', { fornecedor: forn, venc: `${SET}-12` });
  await transacao((c) => registraBaixa(c, { casaId: casa, movimentoId: compra, valor: 800, data: `${SET}-12` }));
  await mov('saida', 90, `${AGO}-15`, 'outros_neg', { venc: `${AGO}-30` });
  await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, carteira_id, valor_baixado, baixado_em)
    VALUES ($1,'saida',300,$2,$2,'baixado','casa','moradia',$3,300,$2)`, [casa, `${AGO}-03`, carteira]);

  console.log('\nas partidas de agosto');
  const ago = await MP.lancamentosContabeis(casa, `${AGO}-01`, `${AGO}-31`);
  const acha = (d, c, v) => ago.filter((l) => l.debito === d && l.credito === c && l.valor === v);
  confere('venda à vista: D 1.1.1.01 Caixa / C 3.1.1.01 Receita 500', acha('1.1.1.01', '3.1.1.01', 500).length === 1, JSON.stringify(ago));
  confere('venda a prazo: D 1.1.2.01 Clientes / C 3.1.1.01 Receita 1.000', acha('1.1.2.01', '3.1.1.01', 1000).length === 1);
  confere('recebimento de agosto (livro): D Caixa / C Clientes 400, com o nome do cliente', acha('1.1.1.01', '1.1.2.01', 400).length === 1 && acha('1.1.1.01', '1.1.2.01', 400)[0].historico.includes('Cliente Prazo'));
  confere('aluguel à vista: D 3.3.2.01 / C Caixa 1.200', acha('3.3.2.01', '1.1.1.01', 1200).length === 1);
  confere('compra a prazo com fornecedor: D 3.2.1.01 Mercadorias / C 2.1.1.01 Fornecedores 800', acha('3.2.1.01', '2.1.1.01', 800).length === 1);
  confere('gasto a prazo sem fornecedor: D 3.3.2.99 Outras / C 2.1.2.01 Contas a pagar', acha('3.3.2.99', '2.1.2.01', 90).length === 1);
  confere('o bolso pessoal não entra', !ago.some((l) => l.valor === 300));
  confere('6 lançamentos em agosto', ago.length === 6, ago.length);
  const saldoA = MP.saldosPorConta(ago);
  confere('conferência: débitos = créditos (a soma dos saldos é zero)', Math.abs([...saldoA.values()].reduce((s, v) => s + v, 0)) < 0.001);
  confere('saldo de clientes no fim de agosto: 1.000 − 400 = 600', saldoA.get('1.1.2.01') === 600, saldoA.get('1.1.2.01'));
  confere('caixa de agosto: 500 + 400 − 1.200 = −300', saldoA.get('1.1.1.01') === -300, saldoA.get('1.1.1.01'));

  console.log('\nsetembro: só os pagamentos, cada um no seu mês');
  const set = await MP.lancamentosContabeis(casa, `${SET}-01`, `${SET}-30`);
  confere('recebimento de 600 em setembro e pagamento de 800 ao fornecedor', set.length === 2
    && set.some((l) => l.debito === '1.1.1.01' && l.credito === '1.1.2.01' && l.valor === 600)
    && set.some((l) => l.debito === '2.1.1.01' && l.credito === '1.1.1.01' && l.valor === 800), JSON.stringify(set));

  console.log('\no contador troca o plano');
  let r = await MP.salvaMapa(casa, { conta_caixa: '1.01.01', nome_caixa: 'Bancos conta movimento', conta_venda: '3.01', conta_estrutura: 'xx!x' }, 'contador');
  confere('código inválido é recusado, e nada muda', r.erros?.estrutura && (await consulta('SELECT count(*)::int AS n FROM mapa_contabil WHERE casa_id = $1', [casa])).rows[0].n === 0, JSON.stringify(r));
  r = await MP.salvaMapa(casa, { conta_caixa: '1.01.01', nome_caixa: 'Bancos conta movimento', conta_venda: '3.01' }, 'contador');
  confere('salvou 2 trocas (caixa e venda); o resto continua padrão', r.ok && r.mudou === 2, JSON.stringify(r));
  const mapa = await MP.mapaDaCasa(casa);
  confere('o mapa mostra o que foi trocado', mapa.caixa.conta === '1.01.01' && mapa.caixa.nome === 'Bancos conta movimento' && mapa.caixa.mudou && mapa.venda.conta === '3.01' && !mapa.mercadoria.mudou);
  const ago2 = await MP.lancamentosContabeis(casa, `${AGO}-01`, `${AGO}-31`);
  confere('os lançamentos saem com as contas do contador', ago2.some((l) => l.debito === '1.01.01' && l.credito === '3.01' && l.valor === 500 && l.nomeDebito === 'Bancos conta movimento'));
  r = await MP.salvaMapa(casa, { conta_caixa: '1.1.1.01', nome_caixa: 'Caixa e bancos', conta_venda: '3.01' }, 'contador');
  confere('voltar ao padrão apaga a troca', (await MP.mapaDaCasa(casa)).caixa.mudou === false && (await consulta('SELECT count(*)::int AS n FROM mapa_contabil WHERE casa_id = $1', [casa])).rows[0].n === 1);

  console.log('\no pacote do contador');
  const pac = await pacoteDoMes(casa, AGO, hoje);
  confere('o ZIP tem os lançamentos contábeis e o plano de contas', pac.arquivos.includes('06-lancamentos-contabeis.csv') && pac.arquivos.includes('07-plano-de-contas.xlsx'), pac.arquivos.join(','));
  const csv = doZip(pac.zip, '06-lancamentos-contabeis.csv') ?? '';
  confere('o CSV: cabeçalho com débito e crédito, e a venda à vista na conta 3.01 do contador',
    /Conta débito;Nome da conta débito;Conta crédito;Nome da conta crédito;Valor/.test(csv) && /1\.1\.1\.01;Caixa e bancos;3\.01;/.test(csv), csv.slice(0, 400));
  const leia = doZip(pac.zip, 'LEIA-ME.txt') ?? '';
  confere('o LEIA-ME explica o arquivo 06', leia.includes('06-lancamentos-contabeis'));

  console.log('\nas telas (servidor)');
  const PORTA = 8200, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '', TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stdout.on('data', (b) => saida.push(...String(b).split('\n')));
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((x) => x.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const s = (await abreSessao(casa, pessoa, 'teste')).sessao;
  const ck = `sessao=${s}`, form = createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32);
  let w = await fetch(`${BASE}/contador/mapa?mes=${AGO}`, { headers: { cookie: ck }, redirect: 'manual' });
  let t = await w.text();
  confere('dono: a tela do plano, com as contas e os lançamentos do mês', w.status === 200 && t.includes('name="conta_caixa"') && t.includes('3.01') && t.includes('Cliente Prazo'));
  w = await fetch(`${BASE}/contador/mapa`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: ck },
    body: new URLSearchParams({ form, conta_mercadoria: '4.1.01', nome_mercadoria: 'CMV' }).toString() });
  confere('dono salva', w.status === 200 && (await MP.mapaDaCasa(casa)).mercadoria.conta === '4.1.01');
  // o link do contador
  const token = randomBytes(32).toString('base64url');
  await consulta(`INSERT INTO acesso_contador (casa_id, token_hash, expira_em) VALUES ($1, $2, now() + interval '1 day')`, [casa, createHash('sha256').update(token).digest('hex')]);
  w = await fetch(`${BASE}/c/${token}`, { redirect: 'manual' });
  confere('a tela do contador tem o caminho do plano de contas', (await w.text()).includes(`/c/${token}/mapa`));
  w = await fetch(`${BASE}/c/${token}/mapa`, { redirect: 'manual' });
  t = await w.text();
  const formLink = t.match(/name="form" value="([^"]+)"/)?.[1];
  confere('o contador abre o plano pelo link (noindex)', w.status === 200 && t.includes('name="conta_caixa"') && /noindex/.test(w.headers.get('x-robots-tag') ?? ''));
  const postaLink = (dados) => fetch(`${BASE}/c/${token}/mapa`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE }, body: new URLSearchParams(dados).toString() });
  w = await postaLink({ form: 'errado', conta_caixa: '9' });
  confere('sem o token do formulário do link: 403', w.status === 403);
  w = await postaLink({ form: formLink, conta_caixa: '1.1.01', nome_caixa: 'Banco do Brasil', conta_mercadoria: '4.1.01', nome_mercadoria: 'CMV' });
  const quem = (await consulta(`SELECT atualizado_por FROM mapa_contabil WHERE casa_id = $1 AND chave = 'caixa'`, [casa])).rows[0]?.atualizado_por;
  confere('o contador salva pelo link, marcado como dele', w.status === 200 && (await MP.mapaDaCasa(casa)).caixa.conta === '1.1.01' && /contador/.test(quem ?? ''), `${w.status} ${quem}`);
  w = await fetch(`${BASE}/c/${'z'.repeat(43)}/mapa`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'form=x' });
  confere('link inventado não salva', w.status === 404);
  await consulta('UPDATE acesso_contador SET revogado_em = now() WHERE casa_id = $1', [casa]);
  w = await postaLink({ form: formLink, conta_caixa: '7' });
  confere('link cancelado não salva', w.status === 404 && (await MP.mapaDaCasa(casa)).caixa.conta === '1.1.01');
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  if (filho) filho.kill();
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch((e) => console.log('limpeza:', e.message));
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
