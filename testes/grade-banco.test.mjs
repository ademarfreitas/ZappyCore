/**
 * Grade de produto e estoque entre lojas, de ponta a ponta (servidor e banco):
 * criar a grade (as variações viram produtos com código), dar entrada na
 * matriz, novo tamanho, preço de todas; ver o estoque das duas lojas, mandar
 * da matriz para a filial, a filial receber (o produto nasce lá igual), e
 * cancelar devolvendo o estoque.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
if (!process.env.DESCRICAO_CHAVE_1) process.env.DESCRICAO_CHAVE_1 = Buffer.alloc(32, 9).toString('base64');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TELS = ['5534900007001', '5534900007002'];
const casas = [];
let filho = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const matriz = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('GR','Moda Centro','produto',false,false,'pdv','2099-12-31') RETURNING id`)).rows[0].id;
  casas.push(matriz);
  const filial = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, matriz_id)
    VALUES ('GR2','Moda Shopping','produto',false,false,'pdv',$1) RETURNING id`, [matriz])).rows[0].id;
  casas.unshift(filial);
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Gil Dona',$2,'titular',$3,now()) RETURNING id`, [matriz, TELS[0], VERSAO_TERMOS])).rows[0].id;
  const gerente = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Ivo Filial',$2,'titular',$3,now()) RETURNING id`, [filial, TELS[1], VERSAO_TERMOS])).rows[0].id;

  const PORTA = 8200, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1, TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-gr' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const sessao = async (casa, p) => { const s = (await abreSessao(casa, p, 'teste')).sessao; return { ck: `sessao=${s}`, form: createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32) }; };
  const M = await sessao(matriz, dona), F = await sessao(filial, gerente);
  const pega = (c, s = M) => fetch(BASE + c, { headers: { cookie: s.ck }, redirect: 'manual' });
  const posta = (c, dados, s = M) => fetch(BASE + c, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: s.ck }, body: (dados instanceof URLSearchParams ? dados : new URLSearchParams(dados)).toString() });
  const loc = (r) => decodeURIComponent(r.headers.get('location') ?? '');
  const variacao = async (casa, nome) => (await consulta(`SELECT id, estoque::float AS estoque, codigo_barras, atributos, preco::float AS preco FROM produto WHERE casa_id = $1 AND nome = $2`, [casa, nome])).rows[0];

  console.log('\ngrade');
  let r = await posta('/produtos/grades', { form: M.form, acao: 'criar', nome: 'Camiseta Básica', categoria: 'Roupas', preco: '59,90', custo: '25', eixo1_nome: 'Tamanho', eixo1_valores: 'P, M, G', eixo2_nome: 'Cor', eixo2_valores: 'Preta, Branca', codigos: '1' });
  const gid = loc(r).match(/grades\/([0-9a-f-]{36})/)?.[1];
  const vs = (await consulta(`SELECT nome, codigo_barras, atributos FROM produto WHERE grade_id = $1 ORDER BY nome`, [gid])).rows;
  confere('cria 6 variações, cada uma com código e atributos', r.status === 303 && vs.length === 6 && vs.every((v) => /^29\d{11}$/.test(v.codigo_barras ?? '')) && vs.some((v) => v.nome === 'Camiseta Básica M Preta' && v.atributos.Tamanho === 'M'), JSON.stringify(vs.slice(0, 2)));
  r = await posta('/produtos/grades', { form: M.form, acao: 'criar', nome: 'camiseta básica', preco: '1', eixo1_valores: 'P' });
  confere('grade com o mesmo nome: recusa', (await r.text()).includes('Já existe a grade'));
  const mp = await variacao(matriz, 'Camiseta Básica M Preta'), pb = await variacao(matriz, 'Camiseta Básica P Branca');
  r = await posta(`/produtos/grades/${gid}`, { form: M.form, acao: 'entrada', [`q_${mp.id}`]: '10', [`q_${pb.id}`]: '4', custo: '24' });
  confere('entrada na matriz: 10 M Preta e 4 P Branca', /14 peças em 2 variações/.test(loc(r)) && (await variacao(matriz, 'Camiseta Básica M Preta')).estoque === 10, loc(r));
  r = await posta(`/produtos/grades/${gid}`, { form: M.form, acao: 'valor', eixo: 'Tamanho', valor: 'GG' });
  confere('tamanho novo (GG): 2 variações a mais, com código', /2 variações novas/.test(loc(r)) && /^29/.test((await variacao(matriz, 'Camiseta Básica GG Branca'))?.codigo_barras ?? ''), loc(r));
  r = await posta(`/produtos/grades/${gid}`, { form: M.form, acao: 'preco', preco: '69,90' });
  confere('preço de todas (8)', /8 variações/.test(loc(r)) && (await variacao(matriz, 'Camiseta Básica GG Preta')).preco === 69.9);
  let t = await (await pega(`/produtos/grades/${gid}`)).text();
  confere('a tela mostra a matriz tamanho × cor e o total', t.includes('Tamanho \\ Cor') && t.includes('<th>GG</th>') && t.includes('<th>Branca</th>') && t.includes('<b>14</b>'), t.match(/class="mtz"[\s\S]{0,200}/)?.[0]);
  t = await (await pega('/produtos/grades')).text();
  confere('a lista mostra a grade', t.includes('Camiseta Básica') && t.includes('Tamanho: P, M, G, GG'));

  console.log('\nlojas e transferência');
  t = await (await pega('/estoque/lojas')).text();
  confere('o estoque das duas lojas lado a lado', t.includes('Moda Centro') && t.includes('Moda Shopping') && t.includes('Nova transferência'));
  r = await posta('/estoque/transferencias', { form: M.form, destino: filial, produto: mp.id, quantidade: '30' });
  confere('mais do que tem: recusa', /tem 10 aqui/.test(loc(r)) && (await variacao(matriz, 'Camiseta Básica M Preta')).estoque === 10, loc(r));
  r = await posta('/estoque/transferencias', { form: M.form, destino: filial, produto: mp.id, quantidade: '3', observacao: 'vitrine' });
  const t1 = (await consulta(`SELECT id, numero, situacao FROM estoque_transferencia WHERE origem_id = $1 ORDER BY numero`, [matriz])).rows[0];
  confere('envia 3: sai da matriz na hora, fica em trânsito', /nº 1 enviada para Moda Shopping/.test(loc(r)) && (await variacao(matriz, 'Camiseta Básica M Preta')).estoque === 7 && t1?.situacao === 'enviada', loc(r));
  confere('a filial ganha a tarefa de receber', (await consulta(`SELECT count(*)::int n FROM tarefa WHERE casa_id = $1 AND chave = $2 AND situacao = 'aberta'`, [filial, `transf:${t1.id}`])).rows[0].n === 1);
  r = await posta(`/estoque/transferencias/${t1.id}`, { form: M.form, acao: 'receber' });
  confere('a matriz não pode receber a que ela mesma mandou', /não encontrada para esta loja/.test(loc(r)), loc(r));
  t = await (await pega('/estoque/lojas', F)).text();
  confere('na filial: aparece em trânsito, com "Recebi"', t.includes('Em trânsito') && t.includes('value="receber"'));
  r = await posta(`/estoque/transferencias/${t1.id}`, { form: F.form, acao: 'cancelar' }, F);
  confere('a filial não pode cancelar a da matriz', /não encontrada nesta loja/.test(loc(r)));
  r = await posta(`/estoque/transferencias/${t1.id}`, { form: F.form, acao: 'receber' }, F);
  const naFilial = await variacao(filial, 'Camiseta Básica M Preta');
  confere('recebida: o produto nasce na filial igual (código, preço, atributos) com 3', /recebida/.test(loc(r)) && naFilial?.estoque === 3 && naFilial.codigo_barras === mp.codigo_barras && naFilial.preco === 69.9 && naFilial.atributos?.Cor === 'Preta', JSON.stringify(naFilial));
  confere('a tarefa da filial fecha sozinha', (await consulta(`SELECT situacao FROM tarefa WHERE casa_id = $1 AND chave = $2`, [filial, `transf:${t1.id}`])).rows[0]?.situacao === 'feita');
  r = await posta(`/estoque/transferencias/${t1.id}`, { form: F.form, acao: 'receber' }, F);
  confere('receber duas vezes: recusa', /já está recebida/.test(loc(r)) && (await variacao(filial, 'Camiseta Básica M Preta')).estoque === 3);
  r = await posta('/estoque/transferencias', { form: M.form, destino: filial, produto: pb.id, quantidade: '2' });
  const t2 = (await consulta(`SELECT id FROM estoque_transferencia WHERE origem_id = $1 AND numero = 2`, [matriz])).rows[0];
  r = await posta(`/estoque/transferencias/${t2.id}`, { form: M.form, acao: 'cancelar' });
  confere('cancelar: o estoque volta para a matriz (4)', /cancelada/.test(loc(r)) && (await variacao(matriz, 'Camiseta Básica P Branca')).estoque === 4, loc(r));
  await consulta(`UPDATE produto SET estoque_minimo = 6 WHERE id = $1`, [naFilial.id]);
  await consulta(`UPDATE produto SET estoque_minimo = 2 WHERE id = $1`, [mp.id]);
  t = await (await pega('/estoque/lojas')).text();
  confere('sugestão: mandar 3 M Preta para a filial (abaixo do mínimo)', t.includes('Sugestão: mandar daqui') && /Camiseta Básica M Preta<\/td><td data-r="Para">Moda Shopping<\/td><td data-r="Qtd" class="d">3</.test(t), t.match(/Sugestão[\s\S]{0,600}/)?.[0]);
  t = await (await pega(`/estoque/transferencias/${t1.id}`)).text();
  confere('a guia da transferência', t.includes('Transferência nº 1') && t.includes('Moda Centro → Moda Shopping') && t.includes('vitrine'));
  confere('o servidor não reclamou de nada', !saida.some((l) => l.startsWith('ERR')), saida.filter((l) => l.startsWith('ERR')).slice(0, 3).join(' | '));
} catch (e) {
  confere('a suíte quebrou', false, e.stack);
} finally {
  if (filho) filho.kill();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch((e) => console.log('limpeza:', e.message));
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
