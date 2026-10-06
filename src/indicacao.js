/**
 * Indique e ganhe: cada empresa tem um código; quem chega pelo link dela e
 * PAGA a primeira mensalidade dá à indicadora DIAS_DA_INDICACAO dias de plano.
 *
 * O caminho do código: link `/?ref=CODIGO` → botão "Testar grátis" →
 * /comecar → WhatsApp com "Indicação: CODIGO" na primeira mensagem → a conversa
 * guarda o código e, quando o cadastro grava a empresa, `registraIndicacao`.
 *
 * Contra abuso: uma recompensa por indicada (a chave da tabela é a indicada),
 * ninguém indica a si mesmo, só conta indicação feita no cadastro, e a
 * recompensa só nasce com dinheiro de verdade entrando (primeiro pagamento).
 */
import { randomInt } from 'node:crypto';
import { consulta } from './banco.js';

export const DIAS_DA_INDICACAO = 30;
// sem 0/O, 1/I/L: o código é lido em voz alta e digitado
const LETRAS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

export const novoCodigo = () => Array.from({ length: 6 }, () => LETRAS[randomInt(LETRAS.length)]).join('');

/** "Oi! Quero testar o Zappy Core. Indicação: AB12CD" → "AB12CD" */
export function codigoDoTexto(texto) {
  const m = String(texto ?? '').match(/indica[cç][aã]o\s*:?\s*([A-Za-z0-9]{4,12})\b/i);
  return m ? m[1].toUpperCase() : null;
}

/** O código da empresa (nasce na primeira vez que alguém pede). */
export async function codigoDaCasa(casaId) {
  const tem = (await consulta('SELECT codigo_indicacao FROM casa WHERE id = $1', [casaId])).rows[0];
  if (!tem) return null;
  if (tem.codigo_indicacao) return tem.codigo_indicacao;
  for (let i = 0; i < 8; i++) {
    try {
      const r = await consulta(
        'UPDATE casa SET codigo_indicacao = $2 WHERE id = $1 AND codigo_indicacao IS NULL RETURNING codigo_indicacao', [casaId, novoCodigo()]);
      if (r.rowCount) return r.rows[0].codigo_indicacao;
      return (await consulta('SELECT codigo_indicacao FROM casa WHERE id = $1', [casaId])).rows[0]?.codigo_indicacao ?? null;
    } catch (e) {
      if (e.code !== '23505') throw e; // código repetido: sorteia outro
    }
  }
  throw new Error('não consegui gerar um código de indicação');
}

/** No cadastro: liga a empresa nova a quem indicou. Código que não existe (ou é dela mesma) não faz nada. */
export async function registraIndicacao(casaId, codigo) {
  if (!codigo || !/^[A-Z0-9]{4,12}$/.test(codigo)) return false;
  const r = await consulta(
    `UPDATE casa SET indicada_por = i.id
       FROM casa i
      WHERE casa.id = $1 AND casa.indicada_por IS NULL AND i.codigo_indicacao = $2 AND i.id <> casa.id
      RETURNING i.id`, [casaId, codigo]);
  return r.rowCount > 0;
}

/**
 * Primeiro pagamento da indicada: nasce a recompensa (pendente até virar dias
 * de plano, em aplicaCreditos). Devolve o id da indicadora quando nasceu agora.
 */
export async function recompensaDoPrimeiroPagamento(indicadaId, pagamentoId) {
  const r = await consulta(
    `INSERT INTO indicacao_recompensa (indicada_id, indicadora_id, pagamento_id, dias, status)
     SELECT id, indicada_por, $2, $3, 'pendente' FROM casa WHERE id = $1 AND indicada_por IS NOT NULL
     ON CONFLICT (indicada_id) DO NOTHING
     RETURNING indicadora_id`, [indicadaId, pagamentoId, DIAS_DA_INDICACAO]);
  return r.rows[0]?.indicadora_id ?? null;
}

/** Para a página e o WhatsApp: o código, o link e quanto já rendeu. */
export async function resumoDaIndicacao(casaId, base = '') {
  const codigo = await codigoDaCasa(casaId);
  const r = (await consulta(
    `SELECT (SELECT count(*) FROM casa WHERE indicada_por = $1)::int AS indicadas,
            (SELECT count(*) FROM indicacao_recompensa WHERE indicadora_id = $1)::int AS pagantes,
            (SELECT COALESCE(sum(dias), 0) FROM indicacao_recompensa WHERE indicadora_id = $1 AND status = 'aplicada')::int AS dias_ganhos,
            (SELECT COALESCE(sum(dias), 0) FROM indicacao_recompensa WHERE indicadora_id = $1 AND status = 'pendente')::int AS dias_esperando`,
    [casaId])).rows[0];
  return { codigo, link: codigo ? `${base}/?ref=${codigo}` : null, ...r, dias: DIAS_DA_INDICACAO };
}

export function textoDaIndicacao(x) {
  const linhas = [
    '*Indique o Zappy Core e ganhe um mês* 🎁',
    `Cada empresa que começar pelo seu link e pagar a primeira mensalidade te dá *${x.dias} dias* de plano grátis.`,
    '',
    `Seu link: ${x.link}`,
    `Seu código: *${x.codigo}*`,
  ];
  if (x.indicadas) linhas.push('', `Até agora: ${x.indicadas} ${x.indicadas === 1 ? 'empresa chegou' : 'empresas chegaram'} pelo seu link, ${x.pagantes} ${x.pagantes === 1 ? 'já assinou' : 'já assinaram'}.`);
  if (x.dias_esperando) linhas.push(`Você tem ${x.dias_esperando} dias esperando: entram no seu plano quando você assinar.`);
  return linhas.join('\n');
}
