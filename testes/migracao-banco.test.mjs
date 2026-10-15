/**
 * Migração de outro sistema, com banco de verdade e os arquivos de exemplo de
 * cada formato (testes/migracao/): o sistema e o tipo descobertos pelos
 * títulos, a tradução das colunas, a prévia sem gravar, o relatório, o
 * estoque inicial, as contas em aberto (e só elas), casar cliente por
 * CPF/CNPJ → telefone → nome, migrar de novo sem duplicar, o lead ganho que
 * não se funde com um cliente de outro telefone e a tela de ponta a ponta.
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

const { consulta, fecha, transacao } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const M = await import('../src/migracao.js');
const { casaCadastro } = await import('../src/casar.js');
const { importa } = await import('../src/importar.js');
const { criaOportunidade, moveEtapa } = await import('../src/crm/funil.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const arq = (nome) => readFileSync(new URL(`migracao/${nome}`, import.meta.url), 'utf8');
const TEL = '5534900006661';
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
let casa = null, filho = null;
const conta = async (t) => Number((await consulta(`SELECT count(*) AS n FROM ${t} WHERE casa_id = $1`, [casa])).rows[0].n);

try {
  console.log('\nreconhece o sistema e o tipo pelos títulos');
  const casos = [
    ['bling-contatos.csv', {}, 'bling', 'clientes'],
    ['bling-contatos.csv', { tipo: 'fornecedores' }, 'bling', 'fornecedores'],
    ['bling-produtos.csv', {}, 'bling', 'produtos'],
    ['bling-contas-receber.csv', { tipo: 'receber' }, 'bling', 'receber'],
    ['marketup-produtos.csv', {}, 'marketup', 'produtos'],
    ['marketup-clientes.csv', {}, 'marketup', 'clientes'],
    ['gestaoclick-produtos.csv', {}, 'gestaoclick', 'produtos'],
    ['gestaoclick-clientes.csv', {}, 'gestaoclick', 'clientes'],
    ['gestaoclick-contas-pagar.csv', {}, 'gestaoclick', 'pagar'],
    ['generica-clientes.csv', {}, 'generica', 'clientes'],
    ['generica-receber.csv', {}, 'generica', 'receber'],
  ];
  for (const [f, op, sis, tipo] of casos) {
    const r = M.leMigracao(arq(f), op);
    confere(`${f}${op.tipo ? ` (${op.tipo})` : ''}: ${sis} · ${tipo}`, r.sistema === sis && r.tipo === tipo, JSON.stringify({ e: r.erro, s: r.sistema, t: r.tipo }));
  }
  confere('contas do Bling sem dizer se é receber ou pagar: pergunta (o modelo chama os dois de "Cliente")',
    /receber ou a pagar/.test(M.leMigracao(arq('bling-contas-receber.csv')).erro ?? ''));
  confere('arquivo sem títulos conhecidos: recusa com o porquê', /não reconheci as colunas/.test(M.leMigracao('a;b;c\n1;2;3').erro ?? ''));

  console.log('\ntradução das colunas');
  let l = M.leMigracao(arq('bling-contatos.csv'));
  const maria = l.linhas.find((x) => x.nome === 'Maria Souza');
  confere('Bling: Celular vira o WhatsApp, CNPJ / CPF vira documento, endereço junta número e bairro',
    maria?.telefone === '34 99911-2233' && maria.documento === '52998224725' && maria.endereco === 'Rua das Flores, 120, Sala 2, Centro' && maria.cidade === 'Uberlândia', JSON.stringify(maria));
  confere('Bling: fornecedor e inativo ficam fora da lista de clientes, com o porquê',
    l.linhas.length === 2 && l.ignoradas.some((x) => x.linha === 4 && /fornecedor/.test(x.motivo)) && l.ignoradas.some((x) => x.linha === 5 && /inativo/.test(x.motivo)), JSON.stringify(l.ignoradas));
  l = M.leMigracao(arq('bling-produtos.csv'));
  confere('Bling produtos: Descrição, Preço, Preço de custo, Estoque, GTIN/EAN', JSON.stringify(l.linhas[0]) === JSON.stringify({ linha: 2, nome: 'Ração Premium 10kg', preco: 189.9, custo: 120, estoque: 12, estoque_minimo: 3, codigo_barras: '7891000315507' }), JSON.stringify(l.linhas[0]));
  l = M.leMigracao(arq('marketup-produtos.csv'));
  confere('MarketUP: PREÇO VENDA VAREJO e QUANTIDADE EM ESTOQUE (5,5 kg)', l.linhas[0].preco === 9.5 && l.linhas[1].estoque === 5.5 && l.linhas[0].codigo_barras === '7894900011517');
  l = M.leMigracao(arq('gestaoclick-contas-pagar.csv'));
  confere('GestãoClick a pagar: só as em aberto; a paga fica de fora; categoria pelo plano de contas',
    l.linhas.length === 2 && l.ignoradas[0]?.linha === 3 && l.linhas[0].categoria === 'estrutura' && l.linhas[1].categoria === 'mercadoria' && l.linhas[0].valor === 2500, JSON.stringify(l));
  l = M.leMigracao(arq('bling-contas-receber.csv'), { tipo: 'receber' });
  confere('Bling a receber: parcial entra pelo saldo (1.200 − 200 = 1.000); liquidada fica de fora',
    l.linhas.length === 3 && l.linhas.find((x) => x.linha === 3)?.valor === 1000 && l.ignoradas.some((x) => x.linha === 4 && /liquidado/.test(x.motivo)), JSON.stringify(l));
  confere('datas: 31/12/26, 2026-12-31 e dia que não existe', M.dataDita('31/12/26') === '2026-12-31' && M.dataDita('2026-12-31') === '2026-12-31' && M.dataDita('31/02/2026') === null);

  // a empresa
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate)
    VALUES ('Migração Teste','Migração Teste','ambos',false,false,'empresa',$1) RETURNING id`, [`${Number(hoje.slice(0, 4)) + 1}-12-31`])).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const pessoa = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dono',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
  // a base que já existe: uma Maria com o mesmo CPF (outro jeito de escrever o nome),
  // um Carlos com o telefone do arquivo, e uma Maria Souza de OUTRO telefone
  await consulta(`INSERT INTO cliente (casa_id, nome, documento, telefone) VALUES
    ($1, 'Maria S. (antiga)', '52998224725', NULL),
    ($1, 'Carlos P.', NULL, '5531988887777'),
    ($1, 'Maria Souza', NULL, '5534980001111')`, [casa]);

  console.log('\ncasar cliente: CPF/CNPJ → telefone → nome');
  await transacao(async (c) => {
    let r = await casaCadastro(c, 'cliente', casa, { nome: 'Maria Souza', documento: '529.982.247-25', telefone: '34 99911-2233' });
    confere('pelo CPF, mesmo com outro nome e outro telefone', r.por === 'documento' && r.achado.nome === 'Maria S. (antiga)', JSON.stringify(r));
    r = await casaCadastro(c, 'cliente', casa, { nome: 'Carlos Pereira', telefone: '(31) 98888-7777' });
    confere('pelo telefone (com e sem 55)', r.por === 'telefone' && r.achado.nome === 'Carlos P.');
    r = await casaCadastro(c, 'cliente', casa, { nome: 'maria souza' });
    confere('pelo nome, quando nada contradiz', r.por === 'nome' && r.achado.nome === 'Maria Souza');
    r = await casaCadastro(c, 'cliente', casa, { nome: 'Maria Souza', telefone: '34 97777-0000' });
    confere('mesmo nome, outro telefone: não funde, entra como "Maria Souza (2)"', !r.achado && r.homonimo && r.nomeLivre === 'Maria Souza (2)', JSON.stringify(r));
  });

  console.log('\nprévia e gravação: clientes do Bling');
  l = M.leMigracao(arq('bling-contatos.csv'));
  const antes = await conta('cliente');
  let p = await M.previaDaMigracao(casa, l);
  confere('prévia não grava nada', await conta('cliente') === antes);
  confere('prévia: Maria atualiza (pelo CPF), Padaria entra, 2 de fora',
    p.atualizados.length === 1 && /CPF/.test(p.atualizados[0].motivo) && p.novos.length === 1 && p.novos[0].nome === 'Padaria Pão Quente Ltda' && p.ignorados.length === 2, JSON.stringify(p));
  let g = await M.gravaMigracao(casa, l, { hoje });
  confere('gravou: 1 entrou, 1 atualizado', g.gravado.criados === 1 && g.gravado.atualizados === 1 && await conta('cliente') === antes + 1, JSON.stringify(g.gravado));
  const mariaDb = (await consulta(`SELECT nome, telefone, cidade FROM cliente WHERE casa_id = $1 AND documento = '52998224725'`, [casa])).rows;
  confere('a Maria antiga ganhou o telefone e a cidade, sem trocar o nome e sem virar duas', mariaDb.length === 1 && mariaDb[0].nome === 'Maria S. (antiga)' && mariaDb[0].telefone === '5534999112233' && mariaDb[0].cidade === 'Uberlândia', JSON.stringify(mariaDb));
  g = await M.gravaMigracao(casa, M.leMigracao(arq('bling-contatos.csv')), { hoje });
  confere('migrar de novo não duplica', g.gravado.criados === 0 && await conta('cliente') === antes + 1);
  l = M.leMigracao(arq('gestaoclick-clientes.csv'));
  p = await M.previaDaMigracao(casa, l);
  confere('GestãoClick: "Maria Souza" do mesmo telefone atualiza a Maria Souza certa', p.atualizados[0]?.motivo.includes('telefone'), JSON.stringify(p));
  g = await M.gravaMigracao(casa, M.leMigracao(arq('marketup-clientes.csv')), { hoje });
  confere('MarketUP: o Carlos do telefone é atualizado com o CPF', g.gravado.atualizados === 1
    && (await consulta(`SELECT documento FROM cliente WHERE casa_id = $1 AND nome = 'Carlos P.'`, [casa])).rows[0].documento === '39053344705');
  const forn = await M.gravaMigracao(casa, M.leMigracao(arq('bling-contatos.csv'), { tipo: 'fornecedores' }), { hoje });
  confere('Bling como fornecedores: só a Distribuidora entra', forn.gravado.criados === 1 && forn.novos[0]?.nome === 'Distribuidora Silva', JSON.stringify(forn.novos));

  console.log('\nprodutos e estoque inicial');
  g = await M.gravaMigracao(casa, M.leMigracao(arq('bling-produtos.csv')), { hoje });
  const prod = (await consulta(`SELECT nome, preco::float, custo::float, estoque::float, codigo_barras FROM produto WHERE casa_id = $1 ORDER BY nome`, [casa])).rows;
  confere('Bling: 2 produtos (o inativo fica fora) com preço, custo e código de barras', prod.length === 2 && prod.find((x) => /Ração/.test(x.nome))?.codigo_barras === '7891000315507' && g.ignorados.length === 1, JSON.stringify(prod));
  confere('estoque inicial: 12 rações e 30 coleiras, como contagem no histórico', prod.find((x) => /Ração/.test(x.nome)).estoque === 12 && prod.find((x) => /Coleira/.test(x.nome)).estoque === 30
    && (await consulta(`SELECT count(*)::int AS n FROM estoque_movimento WHERE casa_id = $1 AND motivo LIKE 'estoque inicial%'`, [casa])).rows[0].n === 2);
  await consulta(`UPDATE produto SET estoque = 7 WHERE casa_id = $1 AND nome LIKE 'Ração%'`, [casa]);
  p = await M.previaDaMigracao(casa, M.leMigracao(arq('bling-produtos.csv')));
  confere('migrar de novo: atualiza, e diz que o estoque fica como está', p.atualizados.length === 2 && p.atualizados.some((x) => /estoque fica 7/.test(x.motivo)), JSON.stringify(p.atualizados));
  g = await M.gravaMigracao(casa, M.leMigracao(arq('marketup-produtos.csv')), { hoje });
  confere('MarketUP: estoque fracionado (5,5 kg) entra', (await consulta(`SELECT estoque::float AS e FROM produto WHERE casa_id = $1 AND nome = 'Pão de Queijo kg'`, [casa])).rows[0]?.e === 5.5);

  console.log('\ncontas em aberto');
  l = M.leMigracao(arq('bling-contas-receber.csv'), { tipo: 'receber' });
  p = await M.previaDaMigracao(casa, l);
  confere('prévia a receber: 3 contas, R$ 1.449,90 em aberto, a liquidada de fora', p.novos.length === 3 && p.totalEmAberto === 1449.9 && p.ignorados.length === 1, JSON.stringify({ n: p.novos.length, t: p.totalEmAberto }));
  confere('prévia: a conta da Maria vai para a Maria antiga (CPF), o "Cliente Novo" vai ser criado',
    /Maria S\. \(antiga\).*CPF/.test(p.novos.find((x) => x.linha === 2)?.motivo ?? '') && /cliente novo/.test(p.novos.find((x) => x.linha === 5)?.motivo ?? ''), JSON.stringify(p.novos.map((x) => x.motivo)));
  const clientesAntes = await conta('cliente');
  g = await M.gravaMigracao(casa, l, { hoje });
  const rec = (await consulta(`SELECT m.valor::float AS valor, m.data_caixa::text AS venc, m.situacao, m.categoria, c.nome FROM movimento m LEFT JOIN cliente c ON c.id = m.cliente_id
    WHERE m.casa_id = $1 AND m.tipo = 'entrada' ORDER BY m.data_caixa`, [casa])).rows;
  confere('3 contas a receber pendentes, com o saldo e o vencimento', rec.length === 3 && rec.every((x) => x.situacao === 'pendente' && x.categoria === 'venda')
    && rec[0].valor === 350 && rec[0].venc === '2026-11-10' && rec[0].nome === 'Maria S. (antiga)' && rec[1].valor === 1000, JSON.stringify(rec));
  confere('o cliente que não existia foi criado (1 novo)', g.gravado.pessoas === 1 && await conta('cliente') === clientesAntes + 1);
  g = await M.gravaMigracao(casa, M.leMigracao(arq('bling-contas-receber.csv'), { tipo: 'receber' }), { hoje });
  confere('migrar as contas de novo não duplica', g.gravado.criadas === 0 && g.ignorados.filter((x) => /já está/.test(x.motivo)).length === 3, JSON.stringify(g.ignorados));
  g = await M.gravaMigracao(casa, M.leMigracao(arq('gestaoclick-contas-pagar.csv')), { hoje });
  const pag = (await consulta(`SELECT m.valor::float AS valor, m.categoria, f.nome FROM movimento m LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
    WHERE m.casa_id = $1 AND m.tipo = 'saida' AND m.situacao = 'pendente' ORDER BY m.valor`, [casa])).rows;
  confere('a pagar: 1.800 da Distribuidora Silva (a que já existia) e 2.500 de aluguel', pag.length === 2 && pag[0].nome === 'Distribuidora Silva' && pag[1].categoria === 'estrutura'
    && (await consulta(`SELECT count(*)::int AS n FROM fornecedor WHERE casa_id = $1 AND nome = 'Distribuidora Silva'`, [casa])).rows[0].n === 1, JSON.stringify(pag));

  console.log('\nimportação de sempre e lead ganho');
  const r = await importa(casa, 'clientes', [{ linha: 2, nome: 'Maria Souza', telefone: '5534966665555' }]);
  confere('importar "Maria Souza" de outro telefone: entra como "Maria Souza (2)", com aviso', r.criados === 1 && r.avisos.some((a) => /Maria Souza \(2\)/.test(a.motivo)), JSON.stringify(r));
  const o = await criaOportunidade(casa, { titulo: 'Lead homônimo', contatoNome: 'Maria Souza', contatoTel: '5534955554444', etapa: 'contato', valor: 0 }, { pessoaId: pessoa });
  const oid = o.id;
  const ganho = await moveEtapa(casa, oid, 'ganho', { pessoaId: pessoa });
  const novaMaria = (await consulta('SELECT nome, telefone FROM cliente WHERE id = $1', [ganho.clienteId])).rows[0];
  confere('lead ganho com o nome de uma cliente antiga e outro telefone: não funde (vira "Maria Souza (3)")',
    ganho.virouCliente && novaMaria?.nome === 'Maria Souza (3)' && novaMaria.telefone === '5534955554444', JSON.stringify({ ganho, novaMaria }));
  const o2 = await criaOportunidade(casa, { titulo: 'Lead do mesmo telefone', contatoNome: 'Mari', contatoTel: '5534980001111', etapa: 'contato', valor: 0 }, { pessoaId: pessoa });
  const g2 = await moveEtapa(casa, o2.id, 'ganho', { pessoaId: pessoa });
  confere('lead ganho com o telefone de uma cliente: é ela', (await consulta('SELECT nome FROM cliente WHERE id = $1', [g2.clienteId])).rows[0]?.nome === 'Maria Souza');

  console.log('\na tela (servidor)');
  const PORTA = 8199, BASE = `http://127.0.0.1:${PORTA}`;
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
  const posta = (dados) => fetch(`${BASE}/migrar`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: ck }, body: new URLSearchParams(dados).toString() });
  let w = await fetch(`${BASE}/migrar`, { headers: { cookie: ck }, redirect: 'manual' });
  let t = await w.text();
  confere('GET /migrar: a tela com os sistemas e o campo do arquivo', w.status === 200 && t.includes('Bling') && t.includes('GestãoClick') && t.includes('data-arquivo'));
  confere('sem sessão: não mostra a tela (pede para entrar)', !(await (await fetch(`${BASE}/migrar`, { redirect: 'manual' })).text()).includes('data-arquivo'));
  const csv = arq('gestaoclick-produtos.csv');
  const prodAntes = await conta('produto');
  w = await posta({ form, acao: 'previa', sistema: 'auto', tipo: 'auto', csv });
  t = await w.text();
  confere('prévia pela tela: mostra o que vai entrar, sem gravar', w.status === 200 && t.includes('Parafuso 6mm') && t.includes('Gravar 1') && await conta('produto') === prodAntes);
  w = await posta({ form, acao: 'gravar', sistema: 'gestaoclick', tipo: 'produtos', csv });
  t = await w.text();
  confere('gravar pela tela: relatório e o produto no banco', w.status === 200 && t.includes('relatório') && await conta('produto') === prodAntes + 1);
  w = await posta({ form: 'errado', acao: 'gravar', csv });
  confere('token do formulário errado: 403', w.status === 403);
  w = await posta({ form, acao: 'previa', csv: 'x;y\n1;2' });
  confere('arquivo que não é de nada: diz o porquê', (await w.text()).includes('não reconheci as colunas'));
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
