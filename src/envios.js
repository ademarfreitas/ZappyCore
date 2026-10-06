/**
 * Quantas mensagens o WhatsApp mandou no mês, e para qual empresa.
 *
 * A Meta cobra cada resposta (desde 01/10/2026, R$ 0,035 no Brasil) e dá
 * 1.000 mensagens de serviço grátis por mês por número. Daqui sai o custo real
 * — do número e de cada empresa —, não de estimativa. `servico` = resposta
 * dentro da janela de 24 h (a que tem franquia); `modelo` = mensagem-modelo
 * (código de login), cobrada à parte.
 *
 * Um número só (26/09/2026): a distribuição entre vários números foi
 * desenhada e testada, mas não entrou — ver SETUP-META.md, seção 9.
 */
import { consulta, temBanco } from './banco.js';

export const FRANQUIA = 1000;
export const PRECO_MENSAGEM = 0.035; // R$ por mensagem de serviço no Brasil (01/10/2026)
const ZERO = '00000000-0000-0000-0000-000000000000';
const MES = "date_trunc('month', now() AT TIME ZONE 'America/Sao_Paulo')::date";

/** Conta uma mensagem enviada (número, mês, empresa, tipo). Falhar aqui não derruba o envio. */
export async function contaEnvio(numeroId, telefone, tipo) {
  if (!numeroId || !temBanco()) return;
  await consulta(
    `INSERT INTO envio_mes (mes, numero_id, casa_id, tipo, enviadas)
     VALUES (${MES}, $1, COALESCE((SELECT casa_id FROM pessoa WHERE telefone = $2 LIMIT 1), $4::uuid), $3, 1)
     ON CONFLICT (mes, numero_id, casa_id, tipo) DO UPDATE SET enviadas = envio_mes.enviadas + 1`,
    [numeroId, telefone, tipo, ZERO]);
}

/** O mês do número: mensagens de serviço, modelos, quanto sobra da franquia e o custo até agora. */
export async function usoDoMes(mes = null) {
  if (!temBanco()) return { servico: 0, modelo: 0, sobra: FRANQUIA, custo: 0 };
  const r = (await consulta(
    `SELECT COALESCE(SUM(enviadas) FILTER (WHERE tipo = 'servico'), 0) AS servico,
            COALESCE(SUM(enviadas) FILTER (WHERE tipo = 'modelo'), 0) AS modelo
       FROM envio_mes WHERE mes = COALESCE($1::date, ${MES})`, [mes])).rows[0];
  const servico = Number(r.servico), modelo = Number(r.modelo);
  return {
    servico, modelo, sobra: Math.max(0, FRANQUIA - servico),
    custo: Math.round((Math.max(0, servico - FRANQUIA) + modelo) * PRECO_MENSAGEM * 100) / 100,
  };
}

/** Mensagens de cada empresa no mês — a base do custo de WhatsApp por cliente. */
export async function envioPorEmpresa(mes = null) {
  if (!temBanco()) return [];
  return (await consulta(
    `SELECT e.casa_id, c.negocio_nome AS empresa,
            SUM(e.enviadas) FILTER (WHERE e.tipo = 'servico') AS servico,
            SUM(e.enviadas) FILTER (WHERE e.tipo = 'modelo') AS modelo
       FROM envio_mes e LEFT JOIN casa c ON c.id = e.casa_id
      WHERE e.mes = COALESCE($1::date, ${MES})
      GROUP BY 1, 2 ORDER BY 3 DESC NULLS LAST`, [mes])).rows
    .map((x) => ({ casaId: x.casa_id === ZERO ? null : x.casa_id, empresa: x.empresa ?? '(cadastrando)',
      servico: Number(x.servico ?? 0), modelo: Number(x.modelo ?? 0) }));
}
