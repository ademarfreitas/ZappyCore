import { consulta, fecha } from '../src/banco.js';
import {
  registraVenda, registraGasto, registraRecebimento,
  confirmaVenda, confirmaRecebimento,
} from '../src/registro.js';
import { interpreta } from '../src/parser.js';
import { hoje } from '../src/data.js';

let passou = 0, falhou = 0;
const ok = (n) => { passou++; console.log(`  ok   ${n}`); };
const nok = (n, d = '') => { falhou++; console.log(`  FALHOU ${n} — ${d}`); };
const confere = (n, c, d = '') => (c ? ok(n) : nok(n, d));

const HOJE = '2026-09-20';
let casaId;

console.log('\ndata no fuso do usuário');
{
  // 22h em São Paulo é 01h do dia seguinte em UTC
  const noite = new Date('2026-09-20T01:30:00Z');
  confere('venda das 22h fica no dia 19, não no 20',
    hoje(noite) === '2026-09-19', hoje(noite));
  confere('e de manhã bate com o UTC',
    hoje(new Date('2026-09-20T14:00:00Z')) === '2026-09-20');
}

console.log('\nfuso do banco');
{
  // A view `conta` usa current_date para decidir o que está vencido. Em UTC,
  // uma conta que vence hoje apareceria vencida a partir das 21h de Brasília.
  const r = await consulta(
    "SELECT current_setting('TimeZone') AS tz, current_date::text AS d");
  confere('a sessão do banco é São Paulo',
    r.rows[0].tz === 'America/Sao_Paulo', r.rows[0].tz);
  confere('e o current_date bate com o da aplicação',
    r.rows[0].d === hoje(), `banco ${r.rows[0].d} · app ${hoje()}`);
}

try {
  casaId = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei) VALUES
     ('T','Teste Registro','ambos',true) RETURNING id`)).rows[0].id;
  await consulta(
    `INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`,
    [casaId]);

  console.log('\nvenda a prazo');
  {
    const r = interpreta('vendi 800 pro Carlos');
    const x = await registraVenda(casaId, r, HOJE);
    confere('grava a venda', x.numero === 1 && x.total === 800);
    confere('não é à vista', x.aVista === false);

    const mov = (await consulta(
      `SELECT situacao, carteira_id, valor, data_caixa FROM movimento WHERE casa_id=$1`,
      [casaId])).rows;
    confere('gera uma conta a receber', mov.length === 1 && mov[0].situacao === 'pendente');
    // este é o teste que pega o bug da carteira inexistente
    confere('a conta fica ligada a uma carteira', mov[0].carteira_id !== null,
      'carteira_id veio nulo');
    confere('vence em 30 dias por padrão', mov[0].data_caixa === '2026-10-20', mov[0].data_caixa);
    confere('a confirmação diz o cliente e o prazo',
      confirmaVenda(x).includes('Carlos') && confirmaVenda(x).includes('20/10'));
  }

  console.log('\nmaiúscula não cria cliente novo');
  {
    await registraVenda(casaId, interpreta('vendi 200 pro carlos'), HOJE);
    const c = (await consulta('SELECT nome FROM cliente WHERE casa_id=$1', [casaId])).rows;
    confere('"carlos" e "Carlos" são o mesmo cliente', c.length === 1, c.map((x) => x.nome).join(','));
    confere('e guarda o primeiro jeito escrito', c[0].nome === 'Carlos', c[0].nome);
  }

  console.log('\nvenda à vista e parcelada');
  {
    const x = await registraVenda(casaId, interpreta('vendi 300'), HOJE);
    confere('sem cliente é à vista', x.aVista === true);
    const m = (await consulta(
      `SELECT situacao, valor_baixado FROM movimento WHERE casa_id=$1 AND valor=300`,
      [casaId])).rows[0];
    confere('já entra baixada', m.situacao === 'baixado' && Number(m.valor_baixado) === 300);
  }
  {
    const x = await registraVenda(casaId, interpreta('vendi 900 pra Ana em 3x'), HOJE);
    confere('gera três parcelas', x.partes.length === 3);
    confere('de 300 cada', x.partes.every((p) => p.valor === 300), JSON.stringify(x.partes.map((p) => p.valor)));
    const n = (await consulta(
      `SELECT count(*)::int n FROM movimento WHERE casa_id=$1 AND parcela_total=3`, [casaId])).rows[0].n;
    confere('e três linhas no banco', n === 3, String(n));
  }
  {
    const r = interpreta('Vendi 500 cervejas longneck para o João');
    r.precoUnitario = 10; r.valor = 5000; r.faltando = [];
    const x = await registraVenda(casaId, r, HOJE);
    confere('a venda com quantidade fecha em 5.000', x.total === 5000);
    const item = (await consulta(
      `SELECT descricao, quantidade, preco_unitario FROM venda_item vi
        JOIN venda v ON v.id=vi.venda_id WHERE v.casa_id=$1 AND vi.quantidade=500`,
      [casaId])).rows[0];
    confere('guarda o produto e a quantidade', item?.descricao === 'cervejas longneck');
    confere('e o preço por unidade', Number(item?.preco_unitario) === 10);
  }

  console.log('\ngasto');
  {
    const x = await registraGasto(casaId, interpreta('paguei 120 de material'), HOJE);
    confere('à vista quando não tem prazo', x.aVista === true);
    const m = (await consulta(
      `SELECT situacao, fornecedor_id FROM movimento WHERE casa_id=$1 AND tipo='saida'`,
      [casaId])).rows[0];
    confere('entra baixado', m.situacao === 'baixado');
    confere('sem fornecedor fica nulo', m.fornecedor_id === null);
  }
  {
    await registraGasto(casaId, interpreta('paguei 500 de material para Fornecedor Bom'), HOJE);
    const f = (await consulta('SELECT nome FROM fornecedor WHERE casa_id=$1', [casaId])).rows;
    confere('cria o fornecedor', f.length === 1 && f[0].nome === 'Fornecedor Bom', f[0]?.nome);
  }

  console.log('\nrecebimento');
  {
    const parcial = await registraRecebimento(casaId, interpreta('o Carlos me pagou 300'));
    confere('baixa parcial não quita', parcial.quitadas === 0, String(parcial.quitadas));
    confere('e diz quanto ainda falta', parcial.aindaDeve === 700, String(parcial.aindaDeve));
    confere('a confirmação avisa do resto', confirmaRecebimento(parcial).includes('falta'));

    const resto = await registraRecebimento(casaId, { cliente: 'Carlos', valor: 700 });
    confere('o resto quita as duas contas', resto.quitadas === 2, String(resto.quitadas));
    confere('e zera o que ele deve', resto.aindaDeve === 0, String(resto.aindaDeve));
    confere('a confirmação diz quitada', confirmaRecebimento(resto).includes('quitada'));
  }
  {
    const x = await registraRecebimento(casaId, { cliente: 'Ninguém', valor: 100 });
    confere('cliente que não existe é avisado', x.semCliente === true);
    confere('e a mensagem diz o nome', confirmaRecebimento(x).includes('Ninguém'));
  }

  console.log('\no painel enxerga o que foi registrado');
  {
    const { painel } = await import('../src/consultas.js');
    const d = await painel(casaId, HOJE, 81000);
    confere('faturamento somado', d.agora.faturamento === 800 + 200 + 300 + 900 + 5000,
      String(d.agora.faturamento));
    confere('despesa somada', d.agora.despesas === 620, String(d.agora.despesas));
    confere('o teto do MEI acompanha', d.limite.faturado === 7200, String(d.limite.faturado));
  }
} catch (erro) {
  nok('erro inesperado', erro.message);
} finally {
  if (casaId) await consulta('DELETE FROM casa WHERE id = $1', [casaId]).catch(() => {});
  await fecha();
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
