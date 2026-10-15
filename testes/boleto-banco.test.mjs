/**
 * Boleto registrado de ponta a ponta, contra o banco e com o servidor de
 * verdade: convênio → boletos → remessa (CNAB 240) → retorno do banco →
 * baixa automática pelo livro de pagamentos, com juros/multa e tarifa à
 * parte; importar de novo não baixa duas vezes; mês fechado recusa a baixa
 * (ZPF01) e, reaberto, o mesmo arquivo baixa.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { recebeTitulo } = await import('../src/registro.js');
const Bo = await import('../src/cobranca/boletos.js');
const { geraRetorno, leRetorno } = await import('../src/cobranca/cnab.js');
const { codigoDaLinha, codigoValido } = await import('../src/cobranca/boleto.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
const NOME = 'Loja Boleto CNAB';
const TEL = '5534900008801';
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE negocio_nome = $1', [NOME]);
  const casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, cnpj)
    VALUES ($1,$1,'ambos',false,false,'empresa','2099-12-31','11222333000181') RETURNING id`, [NOME])).rows[0].id;
  const dono = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Rui',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
  const cli = async (nome, doc) => (await consulta(`INSERT INTO cliente (casa_id, nome, documento, endereco, cidade, uf, cep) VALUES ($1,$2,$3,'Rua A, 1','Uberlândia','MG','38400100') RETURNING id`, [casa, nome, doc])).rows[0].id;
  const conta = async (cl, valor, venc, auto = false) => (await consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, cliente_id, auto_liquida)
     VALUES ($1,'entrada',$2,'2026-10-13',$3,'pendente','negocio','venda',0,$4,$5) RETURNING id`, [casa, valor, venc, cl, auto])).rows[0].id;
  const ana = await cli('Ana Paga', '123.456.789-09');
  const bia = await cli('Bia Sem Documento', null);
  const caio = await cli('Caio Empresa', '11.444.777/0001-61');
  const dani = await cli('Dani Adiantada', '529.982.247-25');
  const mAna = await conta(ana, 150.75, '2026-11-10');
  const mBia = await conta(bia, 80, '2026-11-10');
  const mCaio = await conta(caio, 200, '2026-12-10');
  const mDani = await conta(dani, 60, '2026-11-20');
  await conta(ana, 300, '2026-11-10', true);   // parcela da maquininha: não vira boleto

  const PORTA = 8201, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '', TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-boleto' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const s = (await abreSessao(casa, dono, 'teste')).sessao;
  const cookie = `sessao=${s}`;
  const form = createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32);
  const posta = (caminho, campos) => fetch(`${BASE}${caminho}`, { method: 'POST', redirect: 'manual',
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded', origin: BASE }, body: new URLSearchParams([['form', form], ...campos]).toString() });
  const pagina = async (c) => (await fetch(`${BASE}${c}`, { headers: { cookie } })).text();
  const segue = async (r) => decodeURIComponent((r.headers.get('location') ?? '').replace(/\+/g, ' '));

  console.log('\nconvênio');
  let r = await posta('/cobranca/boletos', [['acao', 'config'], ['banco', '001'], ['agencia', '1234'], ['agencia_dv', '5'], ['conta', '56789'], ['conta_dv', 'X'], ['carteira', '17'], ['convenio', '123456'], ['juros_mes', '1'], ['multa', '2']]);
  let pg = await r.text();
  confere('convênio do BB com 6 dígitos: a tela explica', r.status === 200 && pg.includes('7 dígitos'), r.status);
  r = await posta('/cobranca/boletos', [['acao', 'config'], ['banco', '001'], ['agencia', '1234'], ['agencia_dv', '5'], ['conta', '56789'], ['conta_dv', 'X'], ['carteira', '17'], ['convenio', '1234567'], ['juros_mes', '1,5'], ['multa', '2']]);
  confere('convênio salvo', r.status === 303 && (await segue(r)).includes('Convênio salvo'));

  console.log('\nboletos');
  pg = await pagina('/cobranca/boletos');
  confere('a tela lista as contas, sem a da maquininha, e marca quem não tem CPF/CNPJ', pg.includes('Ana Paga') && pg.includes('Bia Sem Documento') && pg.includes('sem CPF/CNPJ') && (pg.match(/type="checkbox" name="conta"/g) ?? []).length === 4);
  r = await posta('/cobranca/boletos', [['acao', 'gerar'], ['conta', mAna], ['conta', mBia], ['conta', mCaio], ['conta', mDani]]);
  const msg = await segue(r);
  confere('3 boletos; a Bia fica de fora (sem documento)', msg.includes('3 boletos gerados') && msg.includes('Bia Sem Documento'), msg);
  const bs = (await consulta('SELECT id, movimento_id, sequencial, nosso_numero, linha_digitavel, codigo_barras, status FROM boleto WHERE casa_id = $1 ORDER BY sequencial', [casa])).rows;
  const bAna = bs.find((b) => b.movimento_id === mAna), bCaio = bs.find((b) => b.movimento_id === mCaio), bDani = bs.find((b) => b.movimento_id === mDani);
  confere('nosso número em sequência, com convênio, e código válido', bs.length === 3 && bAna.nosso_numero === '12345670000000001' && codigoValido(bAna.codigo_barras) && codigoDaLinha(bAna.linha_digitavel) === bAna.codigo_barras, JSON.stringify(bs.map((b) => b.nosso_numero)));
  r = await posta('/cobranca/boletos', [['acao', 'gerar'], ['conta', mAna]]);
  confere('gerar de novo a mesma conta não duplica', (await segue(r)).includes('0 boletos') && (await consulta('SELECT count(*)::int n FROM boleto WHERE casa_id = $1', [casa])).rows[0].n === 3);
  pg = await pagina(`/cobranca/boletos/${bAna.id}`);
  confere('boleto para imprimir: linha digitável, barras e instruções', pg.includes(bAna.linha_digitavel) && pg.includes('<svg') && pg.includes('multa de 2%') && pg.includes('Juros de 1,5% ao mês'));

  console.log('\nremessa');
  r = await posta('/cobranca/boletos', [['acao', 'remessa']]);
  confere('remessa gerada', (await segue(r)).includes('com 3 boletos'));
  const arq = (await consulta(`SELECT id, conteudo, nome FROM boleto_arquivo WHERE casa_id = $1 AND tipo = 'remessa'`, [casa])).rows[0];
  const dl = await fetch(`${BASE}/cobranca/boletos/arquivo/${arq.id}`, { headers: { cookie } });
  const txt = await dl.text();
  const L = txt.split('\r\n').filter(Boolean);
  confere('download: anexo, 240 posições, 3×(P,Q,R) e os trailers', dl.headers.get('content-disposition')?.includes(arq.nome) && L.every((l) => l.length === 240) && L.length === 2 + 9 + 2, `${L.length}`);
  const pAna = L.find((l) => l[13] === 'P' && l.slice(37, 57).trim() === bAna.nosso_numero);
  // juros ao dia: 150,75 × 1,5% ÷ 30 = 0,075… → R$ 0,08
  confere('P da Ana: valor 150,75 e juros de R$ 0,08 ao dia', pAna?.slice(85, 100) === '000000000015075' && pAna?.slice(126, 141) === '000000000000008', pAna);
  confere('boletos marcados como na remessa', (await consulta(`SELECT count(*)::int n FROM boleto WHERE casa_id = $1 AND status = 'remessa'`, [casa])).rows[0].n === 3);
  r = await posta('/cobranca/boletos', [['acao', 'remessa']]);
  confere('sem boleto novo, não sai remessa vazia', (await segue(r)).includes('Nenhum boleto novo'));

  console.log('\nretorno → baixa');
  const emp = { banco: '001', agencia: '1234', agenciaDv: '5', conta: '56789', contaDv: 'X', carteira: '17', convenio: '1234567', cnpj: '11222333000181', nome: NOME };
  // Dani pagou por fora antes do boleto cair
  await recebeTitulo(casa, mDani, 60, '2026-11-01');
  const ret1 = geraRetorno(emp, [
    { nossoNumero: bAna.nosso_numero, seuNumero: String(bAna.sequencial), movimento: '06', vencimento: '2026-11-10', valor: 150.75, pago: 155.0, juros: 4.25, tarifa: 2.5, dataPagamento: '2026-11-12', dataCredito: '2026-11-13' },
    { nossoNumero: bCaio.nosso_numero, seuNumero: String(bCaio.sequencial), movimento: '02', vencimento: '2026-12-10', valor: 200 },
    { nossoNumero: bDani.nosso_numero, seuNumero: String(bDani.sequencial), movimento: '06', vencimento: '2026-11-20', valor: 60, pago: 60, juros: 0, tarifa: 0, dataPagamento: '2026-11-19', dataCredito: '2026-11-19' },
    { nossoNumero: '99999990000000999', seuNumero: '999', movimento: '06', vencimento: '2026-11-20', valor: 10, pago: 10 },
  ], { nsa: 1, dia: '2026-11-19' });
  r = await posta('/cobranca/boletos', [['acao', 'retorno'], ['retorno', ret1]]);
  pg = await pagina((await segue(r)).replace(BASE, ''));
  confere('a tela mostra o resumo do retorno', pg.includes('Retorno importado: 2 boletos pagos') && pg.includes('1 registrados') && pg.includes('99999990000000999'), pg.match(/Retorno importado[^<]*/)?.[0]);
  const ma = (await consulta('SELECT situacao, valor_baixado::float AS vb, baixado_em::text AS em FROM movimento WHERE id = $1', [mAna])).rows[0];
  confere('Ana: conta baixada em 13/11 (dia do crédito), R$ 150,75', ma.situacao === 'baixado' && ma.vb === 150.75 && ma.em === '2026-11-13', JSON.stringify(ma));
  const livro = (await consulta(`SELECT valor::float, data::text, meio, operacao_id FROM movimento_baixa WHERE movimento_id = $1`, [mAna])).rows;
  confere('pelo livro de pagamentos: uma linha, meio boleto, com a operação', livro.length === 1 && livro[0].valor === 150.75 && livro[0].meio === 'boleto' && livro[0].data === '2026-11-13' && !!livro[0].operacao_id, JSON.stringify(livro));
  const juros = (await consulta(`SELECT valor::float, situacao, cliente_id FROM movimento WHERE casa_id = $1 AND categoria = 'juros_recebidos'`, [casa])).rows;
  confere('juros e multa (R$ 4,25) como receita à parte, já recebida; e a Dani: R$ 60 recebidos a mais', juros.length === 2 && juros.some((j) => j.valor === 4.25 && j.cliente_id === ana) && juros.some((j) => j.valor === 60 && j.cliente_id === dani) && juros.every((j) => j.situacao === 'baixado'), JSON.stringify(juros));
  const tarifa = (await consulta(`SELECT valor::float, situacao FROM movimento WHERE casa_id = $1 AND categoria = 'juros_tarifas' AND tipo = 'saida'`, [casa])).rows;
  confere('tarifa do banco (R$ 2,50) como despesa paga', tarifa.length === 1 && tarifa[0].valor === 2.5 && tarifa[0].situacao === 'baixado', JSON.stringify(tarifa));
  const st = Object.fromEntries((await consulta('SELECT movimento_id, status, valor_pago::float AS vp FROM boleto WHERE casa_id = $1', [casa])).rows.map((x) => [x.movimento_id, x]));
  confere('boletos: Ana pago (R$ 155), Caio registrado', st[mAna].status === 'pago' && st[mAna].vp === 155 && st[mCaio].status === 'registrado');

  const linhasAntes = (await consulta('SELECT count(*)::int n FROM movimento_baixa WHERE casa_id = $1', [casa])).rows[0].n;
  const de2 = await Bo.importaRetorno(casa, ret1, { hoje: '2026-11-19' });
  confere('importar o mesmo retorno de novo não baixa duas vezes', de2.jaBaixados === 2 && de2.pagos === 0 && (await consulta('SELECT count(*)::int n FROM movimento_baixa WHERE casa_id = $1', [casa])).rows[0].n === linhasAntes, JSON.stringify(de2));

  console.log('\nmês fechado');
  await consulta(`INSERT INTO periodo_fechado (casa_id, mes) VALUES ($1, '2026-12-01')`, [casa]);
  const ret2 = geraRetorno(emp, [{ nossoNumero: bCaio.nosso_numero, seuNumero: String(bCaio.sequencial), movimento: '06', vencimento: '2026-12-10', valor: 200, pago: 200, juros: 0, tarifa: 1.9, dataPagamento: '2026-12-10', dataCredito: '2026-12-11' }], { nsa: 2, dia: '2026-12-11' });
  let rr = await Bo.importaRetorno(casa, ret2, { hoje: '2026-12-11' });
  const mc = (await consulta('SELECT situacao FROM movimento WHERE id = $1', [mCaio])).rows[0];
  confere('pagamento em mês fechado: não baixa, diz o porquê, nada fica pela metade', rr.pagos === 0 && rr.erros.some((e) => e.includes('12/2026 está fechado')) && mc.situacao === 'pendente'
    && (await consulta(`SELECT status FROM boleto WHERE id = $1`, [bCaio.id])).rows[0].status === 'registrado'
    && (await consulta(`SELECT count(*)::int n FROM movimento WHERE casa_id = $1 AND categoria = 'juros_tarifas'`, [casa])).rows[0].n === 1, JSON.stringify(rr.erros));
  await consulta(`DELETE FROM periodo_fechado WHERE casa_id = $1`, [casa]);
  rr = await Bo.importaRetorno(casa, ret2, { hoje: '2026-12-11' });
  confere('reaberto o mês, o mesmo arquivo baixa', rr.pagos === 1 && (await consulta('SELECT situacao FROM movimento WHERE id = $1', [mCaio])).rows[0].situacao === 'baixado');

  console.log('\narquivo errado');
  rr = await Bo.importaRetorno(casa, geraRetorno({ ...emp, banco: '237' }, [], { nsa: 9 }));
  confere('retorno de outro banco é recusado', /banco 237/.test(rr.erro ?? ''), rr.erro);
  rr = await Bo.importaRetorno(casa, 'isto não é um retorno');
  confere('texto qualquer é recusado', /não é um retorno/.test(rr.erro ?? ''), rr.erro);
  confere('o parser lê o que a tela grava', leRetorno(ret1).titulos.length === 4);
} finally {
  if (filho) filho.kill();
  await consulta('DELETE FROM casa WHERE negocio_nome = $1', [NOME]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
