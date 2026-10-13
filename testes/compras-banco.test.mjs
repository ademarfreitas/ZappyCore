/**
 * Entrada pela NF-e de compra de ponta a ponta (servidor e banco): mandar o
 * XML, conferir, dar entrada (produto novo com o EAN e o NCM da nota, fator
 * da caixa, custo real, estoque, fornecedor com CNPJ, duplicatas como contas a
 * pagar), a mesma nota de novo (não duplica), a próxima nota do mesmo
 * fornecedor (já vem ligada), nota de outro CNPJ (avisa) e o plano sem estoque.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { nfeAmostra } from './nfe-amostra.mjs';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TELS = ['5534900008801', '5534900008802'];
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const casas = [];
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const cria = async (nome, tel, plano) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, cnpj)
      VALUES ($1,$1,'produto',false,false,$2,$3,'11222333000181') RETURNING id`, [nome, plano, `${Number(hoje.slice(0, 4)) + 1}-12-31`])).rows[0].id;
    await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dona Nota',$2,'titular',$3,now()) RETURNING id`, [c, tel, VERSAO_TERMOS])).rows[0].id;
    casas.push(c);
    return { casa: c, pessoa: p };
  };
  const loja = await cria('NF Loja Teste', TELS[0], 'empresa');
  const mei = await cria('NF Essencial Teste', TELS[1], 'essencial');

  const PORTA = 8197, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 || Buffer.alloc(32, 5).toString('base64'), TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-nf' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const sessao = async (x) => { const s = (await abreSessao(x.casa, x.pessoa, 'teste')).sessao; return { ck: `sessao=${s}`, form: createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32) }; };
  const L = await sessao(loja);
  const pega = (c, s = L) => fetch(BASE + c, { headers: { cookie: s.ck }, redirect: 'manual' });
  const posta = (c, dados, s = L) => fetch(BASE + c, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: s.ck }, body: new URLSearchParams({ form: s.form, ...dados }).toString() });
  const previaDe = (t) => t.match(/name="previa" value="([0-9a-f-]{36})"/)?.[1];

  console.log('\nmandar e conferir');
  let t = await (await pega('/estoque/nota')).text();
  confere('a tela de mandar o XML', /Entrada pela nota de compra/.test(t) && /Arraste o arquivo .xml/.test(t));
  t = await (await posta('/estoque/nota', { acao: 'ler', xml: 'isto não é xml' })).text();
  confere('arquivo errado: volta com o porquê', /Não achei a NF-e/.test(t));
  t = await (await posta('/estoque/nota', { acao: 'ler', xml: nfeAmostra() })).text();
  confere('conferência: fornecedor novo, 2 itens, custo real, duplicatas', /Conferir a nota nº 12345/.test(t) && /será cadastrado/.test(t) && /CAMISETA BASICA PRETA/.test(t)
    && /R\$ 263,00/.test(t) && /Lançar as 2 duplicatas/.test(t) && !/OUTRO CNPJ/.test(t), t.slice(t.indexOf('<main'), t.indexOf('<main') + 400));
  const previa = previaDe(t);
  confere('o XML fica no servidor: a tela leva só o id', !!previa && !/name="xml64"/.test(t) && (await consulta('SELECT count(*)::int n FROM nota_compra_previa WHERE id = $1 AND casa_id = $2', [previa, loja.casa])).rows[0].n === 1);

  console.log('\ndar entrada');
  let r = await posta('/estoque/nota', { acao: 'importar', previa, a_1: 'novo', nm_1: 'Camiseta básica preta', pr_1: '39,90', f_1: '12', a_2: 'novo', nm_2: 'Fita adesiva', pr_2: '7,90', f_2: '1', contas: 'duplicatas' });
  t = await r.text();
  confere('lançada: 2 novos, fornecedor cadastrado, 2 contas', /Nota lançada/.test(t) && /2 produtos novos/.test(t) && /cadastrado agora/.test(t) && /2 contas lançadas/.test(t), t.slice(t.indexOf('<main'), t.indexOf('<main') + 600));
  const cam = (await consulta(`SELECT estoque::float AS e, custo::float AS c, preco::float AS p, codigo_barras, ncm, unidade FROM produto WHERE casa_id = $1 AND nome ILIKE 'camiseta%'`, [loja.casa])).rows[0];
  // custo com 4 casas (custo médio, migração 060): 526 ÷ 24 = 21,9167
  confere('camiseta: 2 caixas × 12 = 24 no estoque, custo 526/24 = 21,9167, EAN e NCM da nota', cam?.e === 24 && cam.c === 21.9167 && cam.p === 39.9 && cam.codigo_barras === '7891000315507' && cam.ncm === '61091000', JSON.stringify(cam));
  const fita = (await consulta(`SELECT estoque::float AS e, custo::float AS c, codigo_barras FROM produto WHERE casa_id = $1 AND nome ILIKE 'fita%'`, [loja.casa])).rows[0];
  confere('fita: 10 un a 3,50, sem código (a nota não tinha)', fita?.e === 10 && fita.c === 3.5 && fita.codigo_barras === null);
  const forn = (await consulta(`SELECT id, nome, documento, uf FROM fornecedor WHERE casa_id = $1`, [loja.casa])).rows;
  confere('fornecedor com CNPJ e UF', forn.length === 1 && forn[0].documento === '44555666000177' && forn[0].uf === 'MG' && forn[0].nome === 'Distribuidora Norte');
  const contas = (await consulta(`SELECT valor::float AS v, data_caixa::text AS d, situacao, categoria, fornecedor_id, parcela_n FROM movimento WHERE casa_id = $1 AND tipo = 'saida' ORDER BY data_caixa`, [loja.casa])).rows;
  confere('contas a pagar = as duplicatas (mercadoria, do fornecedor, 1/2 e 2/2)', contas.length === 2 && contas[0].v === 280.5 && contas[0].d === '2026-10-31' && contas[1].d === '2026-11-30'
    && contas.every((x) => x.situacao === 'pendente' && x.categoria === 'mercadoria' && x.fornecedor_id === forn[0].id) && contas[1].parcela_n === 2, JSON.stringify(contas));
  const mov = (await consulta(`SELECT count(*)::int n FROM estoque_movimento WHERE casa_id = $1 AND tipo = 'entrada' AND nota_compra_id IS NOT NULL AND motivo LIKE 'NF-e nº 12345%'`, [loja.casa])).rows[0].n;
  confere('o histórico do estoque aponta a nota', mov === 2);

  console.log('\na mesma nota de novo');
  t = await (await posta('/estoque/nota', { acao: 'ler', xml: nfeAmostra() })).text();
  confere('a conferência avisa que já entrou e trava o botão', /já entrou no estoque/.test(t) && /type="submit" disabled/.test(t));
  t = await (await posta('/estoque/nota', { acao: 'importar', previa: previaDe(t), a_1: 'novo', nm_1: 'Camiseta básica preta', pr_1: '39,90', f_1: '12', a_2: 'pular', contas: 'duplicatas' })).text();
  confere('forçando: não duplica nada', /já tinha entrado/.test(t) && (await consulta(`SELECT estoque::float AS e FROM produto WHERE casa_id = $1 AND nome ILIKE 'camiseta%'`, [loja.casa])).rows[0].e === 24
    && (await consulta(`SELECT count(*)::int n FROM movimento WHERE casa_id = $1 AND tipo = 'saida'`, [loja.casa])).rows[0].n === 2);

  console.log('\na próxima nota do mesmo fornecedor');
  const outra = nfeAmostra({ chave: '31261011222333000181550010000123461000123457' }).replace('<nNF>12345</nNF>', '<nNF>12346</nNF>');
  t = await (await posta('/estoque/nota', { acao: 'ler', xml: outra })).text();
  confere('os itens já vêm ligados (fornecedor já cadastrado, fator 12 lembrado)', /já cadastrado/.test(t) && /ligado na nota anterior deste fornecedor/.test(t) && /name="f_1"[^>]*value="12"/.test(t)
    && /<option value="ligar" selected>/.test(t), t.match(/name="f_1"[^>]*>/)?.[0]);
  r = await posta('/estoque/nota', { acao: 'importar', previa: previaDe(t), a_1: 'ligar', p_1: 'Camiseta básica preta', f_1: '12', a_2: 'ligar', p_2: 'Fita adesiva', f_2: '1', contas: 'pago' });
  t = await r.text();
  confere('soma no mesmo produto: 24 + 24 = 48; pago à vista (1 saída baixada)', /2 somados/.test(t) && (await consulta(`SELECT estoque::float AS e FROM produto WHERE casa_id = $1 AND nome ILIKE 'camiseta%'`, [loja.casa])).rows[0].e === 48
    && (await consulta(`SELECT count(*)::int n FROM movimento WHERE casa_id = $1 AND tipo = 'saida' AND situacao = 'baixado' AND valor = 561`, [loja.casa])).rows[0].n === 1, t.slice(t.indexOf('<main'), t.indexOf('<main') + 500));

  console.log('\nconferências');
  t = await (await posta('/estoque/nota', { acao: 'ler', xml: nfeAmostra({ chave: '31261011222333000181550010000123471000123458', destCnpj: '99888777000166' }) })).text();
  confere('nota de outro CNPJ: avisa', /OUTRO CNPJ/.test(t));
  const E = await sessao(mei);
  t = await (await pega('/estoque/nota', E)).text();
  confere('Essencial (catálogo inclui estoque): a entrada pela NF-e abre', /Arraste o arquivo/.test(t));
  confere('nenhum erro no servidor', !saida.some((l) => l.startsWith('ERR') && !/SSL modes|libpq|trace-warnings|sslmode|^ERR\s*$|pg-connection-string|To prepare|If you want/.test(l)), saida.filter((l) => l.startsWith('ERR')).slice(0, 5).join(' | '));
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  if (filho) filho.kill();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch((e) => console.log('limpeza:', e.message));
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
