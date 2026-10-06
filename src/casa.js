/**
 * Grava a casa quando o onboarding termina.
 *
 * Até aqui tudo vivia num blob de conversa; daqui em diante vira linha nas
 * tabelas de verdade — casa, pessoa, pasta — que é o que o resto do produto lê.
 */
import { transacao, consulta, temBanco } from './banco.js';
import { nacional, variacoes } from './telefone.js';

/** A casa já existe para este telefone? */
export async function casaDe(telefone) {
  if (!temBanco()) return null;
  const r = await consulta(
    `SELECT p.casa_id, p.id AS pessoa_id, p.nome, p.papel
       FROM pessoa p WHERE p.telefone = $1`,
    [telefone],
  );
  if (r.rows[0]) return r.rows[0];
  // Quem foi adicionado pela Minha Equipe teve o número DIGITADO, com ou sem o
  // nono dígito; o WhatsApp manda o número do jeito dele. Achando por uma das
  // formas, o cadastro passa a usar a do WhatsApp — e o resto do sistema
  // (termos, conversa, login) segue comparando o número exato.
  const nac = nacional(`+${telefone}`);
  if (!nac) return null;
  const formas = variacoes(nac).map((v) => `55${v}`).filter((f) => f !== telefone);
  const achados = (await consulta(
    `SELECT p.casa_id, p.id AS pessoa_id, p.nome, p.papel FROM pessoa p WHERE p.telefone = ANY($1)`, [formas])).rows;
  if (achados.length !== 1) return null;
  await consulta('UPDATE pessoa SET telefone = $2 WHERE id = $1', [achados[0].pessoa_id, telefone]);
  await consulta('UPDATE funcionario SET telefone = $2 WHERE pessoa_id = $1', [achados[0].pessoa_id, telefone]).catch(() => {});
  return achados[0];
}

/**
 * Cria casa, titular, membros e pastas numa transação só.
 * Se qualquer parte falhar, nada fica pela metade.
 */
/**
 * Grava o cadastro. É IDEMPOTENTE de propósito: quem já tem casa e refaz o
 * onboarding atualiza a que existe, em vez de esbarrar na unicidade do telefone.
 *
 * A primeira versão só inseria, e quem refizesse o cadastro recebia
 * "tudo pronto" enquanto nada era gravado — o erro morria num catch.
 */
export async function salvaCasa(telefone, conta) {
  if (!temBanco()) return null;

  return transacao(async (c) => {
    const jaTem = (await c.query(
      'SELECT id, casa_id FROM pessoa WHERE telefone = $1', [telefone],
    )).rows[0];

    let casaId;
    if (jaTem) {
      casaId = jaTem.casa_id;
      await c.query(
        `UPDATE casa SET nome = $2, negocio_nome = $2, negocio_tipo = $3,
                mei = $4, usa_pessoal = $5
          WHERE id = $1`,
        [casaId, conta.negocioNome, conta.negocioTipo, conta.mei, conta.usaPessoal],
      );
      await c.query(
        `UPDATE pessoa SET nome = $2, entrou_em = COALESCE(entrou_em, now()),
                termos_versao = COALESCE($3, termos_versao), termos_em = COALESCE($4::timestamptz, termos_em)
          WHERE id = $1`,
        [jaTem.id, conta.titular, conta.termosVersao ?? null, conta.termosEm ?? null],
      );
    } else {
      casaId = (await c.query(
        `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal)
         VALUES ($1, $1, $2, $3, $4) RETURNING id`,
        [conta.negocioNome, conta.negocioTipo, conta.mei, conta.usaPessoal],
      )).rows[0].id;

      await c.query(
        `INSERT INTO pessoa (casa_id, nome, telefone, papel, entrou_em, termos_versao, termos_em)
         VALUES ($1, $2, $3, 'titular', now(), $4, $5::timestamptz)`,
        [casaId, conta.titular, telefone, conta.termosVersao ?? null, conta.termosEm ?? null],
      );
    }

    // o aceite do titular também fica na casa (quando e em que versão)
    if (conta.termosVersao) {
      await c.query('UPDATE casa SET termos_versao = $2, termos_em = $3::timestamptz WHERE id = $1',
        [casaId, conta.termosVersao, conta.termosEm]);
    }

    // Uma carteira para o dinheiro do negócio ter onde entrar. Se já houver
    // uma, não cria outra — senão cada refazer do cadastro somaria carteiras.
    const temCarteira = (await c.query(
      "SELECT 1 FROM carteira WHERE casa_id = $1 AND bolso = 'negocio' LIMIT 1", [casaId],
    )).rowCount;
    if (!temCarteira) {
      await c.query(
        `INSERT INTO carteira (casa_id, nome, tipo, bolso)
         VALUES ($1, 'Caixa', 'dinheiro', 'negocio')`,
        [casaId],
      );
    }

    return casaId;
  });
}

/**
 * Conta a mensagem do dia e diz se passou do limite.
 * O UPDATE devolve o total já somado, então é uma ida só ao banco.
 */
export async function passouDoLimite(telefone, limite = 200) {
  return (await contaMensagem(telefone, limite)).acima;
}

/**
 * Conta a mensagem do dia. `primeira`: é a mensagem que passou do limite —
 * a única que recebe aviso (depois disso, silêncio, para não gastar mensagem
 * com quem está em laço). Sem o aviso, o bot simplesmente parava de responder.
 */
export async function contaMensagem(telefone, limite = 200) {
  if (!temBanco()) return { acima: false, primeira: false };
  try {
    const r = await consulta(
      `INSERT INTO uso (telefone, dia, mensagens) VALUES ($1, current_date, 1)
       ON CONFLICT (telefone, dia) DO UPDATE SET mensagens = uso.mensagens + 1
       RETURNING mensagens`,
      [telefone],
    );
    const total = r.rows[0].mensagens;
    if (total === limite + 1) console.warn(`limite diário atingido por …${telefone.slice(-4)}`);
    return { acima: total > limite, primeira: total === limite + 1 };
  } catch (erro) {
    console.error('não consegui contar o uso:', erro.message);
    return { acima: false, primeira: false }; // na dúvida, atende
  }
}
