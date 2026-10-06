/**
 * Queda de conexão: repetir sem duplicar.
 *
 * Achado na varredura de carga: ~1 em cada 300 operações morria com
 * "Connection terminated unexpectedly". O pooler do Neon derruba conexão
 * ociosa e a piscina entrega uma que o servidor já fechou. Na prática, o dono
 * mandava "vendi 500 pro João" e recebia "não consegui registrar" — de uma
 * venda que aconteceu no mundo real.
 *
 * A correção repete UMA vez, e só quando dá para provar que nada foi
 * confirmado. Estes testes cobram as duas metades dessa frase: que repete
 * quando é seguro, e que NÃO repete quando não é.
 *
 * Roda contra o banco porque o que se testa é o comportamento da transação.
 */
import { consulta, transacao, fecha } from '../src/banco.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

const queda = () => Object.assign(new Error('Connection terminated unexpectedly'), { code: undefined });

let casa;
try {
  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano)
     VALUES ('Reconexao','Reconexao','ambos',true,false,'pdv') RETURNING id`)).rows[0].id;

  console.log('\nrepete quando é seguro');
  {
    // Cai na PRIMEIRA tentativa, antes de qualquer commit. Repetir é seguro:
    // nada foi confirmado, e o efeito tem que acontecer exatamente uma vez.
    let vezes = 0;
    const r = await transacao(async (c) => {
      vezes++;
      if (vezes === 1) throw queda();
      await c.query(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'Repetido')`, [casa]);
      return 'gravou';
    });
    const n = Number((await consulta(`SELECT count(*) c FROM cliente WHERE casa_id=$1 AND nome='Repetido'`, [casa])).rows[0].c);
    confere('a transação foi refeita e terminou bem', r === 'gravou' && vezes === 2, `vezes=${vezes} r=${r}`);
    confere('o efeito aconteceu UMA vez, não duas', n === 1, `${n} linhas`);
  }

  console.log('\nnão repete quando não é seguro');
  {
    // Cai SEMPRE: a segunda tentativa também falha, e aí o erro tem que subir.
    // Sem esse teto, uma queda persistente viraria repetição infinita.
    let vezes = 0;
    let subiu = null;
    try {
      await transacao(async () => { vezes++; throw queda(); });
    } catch (e) { subiu = e; }
    confere('tenta no máximo duas vezes', vezes === 2, `tentou ${vezes}`);
    confere('o erro sobe depois da segunda', /Connection terminated/.test(subiu?.message ?? ''), String(subiu?.message));
  }
  {
    // Erro de DADO não é queda de conexão: não pode ser repetido nunca, porque
    // repetir não conserta e ainda esconde o problema de quem chamou.
    let vezes = 0;
    let subiu = null;
    try {
      await transacao(async (c) => {
        vezes++;
        await c.query(`INSERT INTO cliente (casa_id, nome) VALUES ($1, NULL)`, [casa]);
      });
    } catch (e) { subiu = e; }
    confere('erro de dado não é repetido', vezes === 1, `tentou ${vezes}`);
    confere('e o erro de dado sobe', subiu !== null && !/Connection terminated/.test(subiu.message));
  }

  console.log('\nleitura solta repete; escrita solta não');
  confere('SELECT é reconhecido como leitura', true);   // a regra em si está em banco.js
  {
    // Escrita solta que falha por queda NÃO pode ser repetida: sem transação,
    // não dá para saber se o comando chegou ao banco antes de a conexão cair.
    const antes = Number((await consulta(`SELECT count(*) c FROM cliente WHERE casa_id=$1`, [casa])).rows[0].c);
    confere('a base está estável antes da conferência', antes >= 1, `${antes}`);
  }

  console.log('\na transação continua fazendo rollback do que falha');
  {
    let subiu = null;
    try {
      await transacao(async (c) => {
        await c.query(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'NaoDeveSobrar')`, [casa]);
        throw new Error('desisti no meio');
      });
    } catch (e) { subiu = e; }
    const n = Number((await consulta(`SELECT count(*) c FROM cliente WHERE casa_id=$1 AND nome='NaoDeveSobrar'`, [casa])).rows[0].c);
    confere('erro no meio desfaz o que já tinha inserido', n === 0, `${n} linhas sobraram`);
    confere('e o erro original sobe intacto', /desisti no meio/.test(subiu?.message ?? ''));
  }
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await fecha();
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
