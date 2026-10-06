/**
 * Testa as restrições do esquema contra o banco de verdade.
 *
 * Não testa o driver: testa se o BANCO recusa o que tem que recusar. Cada
 * "recusa" aqui é uma classe de bug que nunca vai chegar em produção.
 *
 * Cria duas casas de teste e apaga tudo no fim.
 * Rodar com: npm run teste:banco
 */
import { consulta, fecha } from '../src/banco.js';

let passou = 0;
let falhou = 0;
const ok = (n) => { passou++; console.log(`  ok   ${n}`); };
const nok = (n, d) => { falhou++; console.log(`  FALHOU ${n} — ${d}`); };

/** Espera que a instrução seja RECUSADA pelo banco. */
async function recusa(nome, sql, valores = []) {
  try {
    await consulta(sql, valores);
    nok(nome, 'o banco aceitou, e não devia');
  } catch (erro) {
    if (/violates|viola/i.test(erro.message)) ok(nome);
    else nok(nome, erro.message);
  }
}

async function aceita(nome, sql, valores = []) {
  try {
    const r = await consulta(sql, valores);
    ok(nome);
    return r;
  } catch (erro) {
    nok(nome, erro.message);
    return null;
  }
}

let casaA, casaB;

try {
  const a = await consulta("INSERT INTO casa (nome) VALUES ('Teste A') RETURNING id");
  const b = await consulta("INSERT INTO casa (nome) VALUES ('Teste B') RETURNING id");
  casaA = a.rows[0].id;
  casaB = b.rows[0].id;

  const pessoaA = (await consulta(
    "INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,'Ana','55TESTE001','titular') RETURNING id",
    [casaA])).rows[0].id;

  const contaA = (await consulta(
    "INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Conta','conta','casa') RETURNING id",
    [casaA])).rows[0].id;
  const cartaoA = (await consulta(
    "INSERT INTO carteira (casa_id, nome, tipo, bolso, dia_fecha, dia_vence) VALUES ($1,'Cartão','cartao','casa',28,10) RETURNING id",
    [casaA])).rows[0].id;

  const pastaCasaA = (await consulta(
    "INSERT INTO pasta (casa_id, nome, bolso) VALUES ($1,'Pedro','casa') RETURNING id",
    [casaA])).rows[0].id;
  const pastaMeuA = (await consulta(
    "INSERT INTO pasta (casa_id, nome, bolso) VALUES ($1,'Curso','meu') RETURNING id",
    [casaA])).rows[0].id;
  const pastaB = (await consulta(
    "INSERT INTO pasta (casa_id, nome, bolso) VALUES ($1,'Outra','casa') RETURNING id",
    [casaB])).rows[0].id;

  const base = (extra = '', cols = '') =>
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria${cols})
     VALUES ($1,'saida',100,'2026-10-01','2026-10-01','casa','supermercado'${extra})`;

  console.log('\nvazamento entre casas');
  await recusa('pasta de outra casa é recusada', base(', $2', ', pasta_id'), [casaA, pastaB]);
  await recusa('carteira de outra casa é recusada', base(', $2', ', carteira_id'), [casaB, contaA]);
  await recusa('pessoa de outra casa é recusada', base(', $2', ', pagou_id'), [casaB, pessoaA]);

  console.log('\npasta vive dentro de um bolso');
  await aceita('pasta da casa em lançamento da casa', base(', $2', ', pasta_id'), [casaA, pastaCasaA]);
  await recusa('pasta pessoal em lançamento da casa é recusada', base(', $2', ', pasta_id'), [casaA, pastaMeuA]);

  console.log('\ncategoria e escopo');
  await recusa('categoria de empresa em lançamento da casa é recusada',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria)
     VALUES ($1,'saida',100,'2026-10-01','2026-10-01','casa','mercadoria')`, [casaA]);
  await aceita('categoria de empresa no bolso negócio',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria)
     VALUES ($1,'saida',100,'2026-10-01','2026-10-01','negocio','mercadoria')`, [casaA]);
  await recusa('categoria inventada é recusada',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria)
     VALUES ($1,'saida',100,'2026-10-01','2026-10-01','casa','nao_existe')`, [casaA]);

  console.log('\ntransferência');
  await aceita('transferência com destino',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria, carteira_id, carteira_destino_id)
     VALUES ($1,'transferencia',500,'2026-10-01','2026-10-10','casa','outros',$2,$3)`, [casaA, contaA, cartaoA]);
  await recusa('transferência sem destino é recusada',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria, carteira_id)
     VALUES ($1,'transferencia',500,'2026-10-01','2026-10-10','casa','outros',$2)`, [casaA, contaA]);
  await recusa('saída com destino é recusada',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria, carteira_id, carteira_destino_id)
     VALUES ($1,'saida',500,'2026-10-01','2026-10-10','casa','outros',$2,$3)`, [casaA, contaA, cartaoA]);
  await recusa('origem igual ao destino é recusada',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria, carteira_id, carteira_destino_id)
     VALUES ($1,'transferencia',500,'2026-10-01','2026-10-10','casa','outros',$2,$2)`, [casaA, contaA]);

  console.log('\noutras regras');
  await recusa('cartão sem dia de fechamento é recusado',
    "INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Ruim','cartao','casa')", [casaA]);
  await recusa('valor zero é recusado',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria)
     VALUES ($1,'saida',0,'2026-10-01','2026-10-01','casa','outros')`, [casaA]);
  await recusa('parcela 5 de 3 é recusada',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria, parcela_n, parcela_total)
     VALUES ($1,'saida',100,'2026-10-01','2026-10-01','casa','outros',5,3)`, [casaA]);
  await recusa('parcela sem total é recusada',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria, parcela_n)
     VALUES ($1,'saida',100,'2026-10-01','2026-10-01','casa','outros',1)`, [casaA]);

  console.log('\nrecorrente não duplica');
  const rec = (await consulta(
    `INSERT INTO recorrente (casa_id, rotulo, tipo, valor, periodicidade, dia, bolso, categoria, inicio)
     VALUES ($1,'Aluguel','saida',2400,'mensal',5,'casa','moradia','2026-01-05') RETURNING id`,
    [casaA])).rows[0].id;
  await aceita('primeira ocorrência entra',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria, recorrente_id)
     VALUES ($1,'saida',2400,'2026-10-05','2026-10-05','casa','moradia',$2)`, [casaA, rec]);
  await recusa('a mesma ocorrência duas vezes é recusada',
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, bolso, categoria, recorrente_id)
     VALUES ($1,'saida',2400,'2026-10-05','2026-10-05','casa','moradia',$2)`, [casaA, rec]);

  console.log('\nonboarding vira linha nas tabelas');
  {
    const { salvaCasa, casaDe, passouDoLimite } = await import('../src/casa.js');
    const tel = '55TESTE999';
    const casaId = await salvaCasa(tel, {
      titular: 'Ademar',
      negocioNome: 'Ademar imports',
      negocioTipo: 'ambos',
      mei: true,
      usaPessoal: false,
    });
    try {
      const c = (await consulta(
        'SELECT negocio_nome, negocio_tipo, mei, usa_pessoal FROM casa WHERE id = $1', [casaId])).rows[0];
      c?.negocio_nome === 'Ademar imports' ? ok('grava o nome do negócio') : nok('negócio', c?.negocio_nome);
      c?.negocio_tipo === 'ambos' && c?.mei === true ? ok('grava tipo e MEI') : nok('tipo/mei', JSON.stringify(c));
      c?.usa_pessoal === false ? ok('pessoal desligado por padrão') : nok('usa_pessoal', String(c?.usa_pessoal));

      const pessoas = (await consulta(
        'SELECT nome, papel, telefone FROM pessoa WHERE casa_id = $1', [casaId])).rows;
      pessoas.length === 1 && pessoas[0].papel === 'titular'
        ? ok('cria o titular') : nok('pessoas', `vieram ${pessoas.length}`);
      pessoas[0]?.telefone === tel ? ok('com o telefone dele') : nok('telefone', 'não bateu');

      // o dinheiro precisa de um lugar para entrar desde o primeiro dia
      const cart = (await consulta(
        "SELECT nome, bolso FROM carteira WHERE casa_id = $1", [casaId])).rows;
      cart.length === 1 && cart[0].bolso === 'negocio'
        ? ok('já nasce com uma carteira do negócio') : nok('carteira', JSON.stringify(cart));

      const achou = await casaDe(tel);
      achou?.casa_id === casaId ? ok('acha a casa pelo telefone') : nok('casaDe', 'não achou');

      const p1 = await passouDoLimite(tel, 2);
      const p2 = await passouDoLimite(tel, 2);
      const p3 = await passouDoLimite(tel, 2);
      !p1 && !p2 && p3
        ? ok('limite diário barra na terceira com limite 2')
        : nok('limite', `${p1},${p2},${p3}`);
    } finally {
      await consulta('DELETE FROM casa WHERE id = $1', [casaId]).catch(() => {});
      await consulta('DELETE FROM uso WHERE telefone = $1', [tel]).catch(() => {});
    }
  }

  console.log('\nexclusão em cascata (o runbook da LGPD)');
  const antes = (await consulta('SELECT count(*)::int n FROM movimento WHERE casa_id = $1', [casaA])).rows[0].n;
  await consulta('DELETE FROM casa WHERE id = $1', [casaA]);
  const depois = await Promise.all(
    ['movimento', 'pessoa', 'carteira', 'pasta', 'recorrente'].map(async (t) => {
      const r = await consulta(`SELECT count(*)::int n FROM ${t} WHERE casa_id = $1`, [casaA]);
      return [t, r.rows[0].n];
    }),
  );
  const sobrou = depois.filter(([, n]) => n > 0);
  if (antes > 0 && sobrou.length === 0) ok(`DELETE FROM casa levou junto ${antes} movimento(s) e tudo o mais`);
  else nok('exclusão em cascata', sobrou.map(([t, n]) => `${t}=${n}`).join(', ') || 'nada para apagar');
} catch (erro) {
  nok('erro inesperado', erro.message);
} finally {
  for (const id of [casaA, casaB]) {
    if (id) await consulta('DELETE FROM casa WHERE id = $1', [id]).catch(() => {});
  }
  await fecha();
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
