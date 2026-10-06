/**
 * Lembrete do fim do teste grátis, pelo WhatsApp: dois dias antes, no último
 * dia e no dia seguinte ao fim. É o que mais converte teste em assinatura — e
 * a pessoa não é pega de surpresa pela conta somente leitura.
 *
 * Regras:
 *   · só para quem está no teste SEM plano pago valendo e sem assinatura viva;
 *   · cada lembrete sai uma vez (lembrete_enviado: grava ANTES de mandar, e
 *     apaga se não saiu — duas instâncias do servidor não mandam em dobro);
 *   · fora da janela de 24 h a Meta só aceita mensagem-modelo aprovada
 *     (WHATSAPP_MODELO_LEMBRETE, com {{1}} nome, {{2}} prazo). Sem o modelo,
 *     só tenta a mensagem livre com quem escreveu hoje ou ontem (dentro da
 *     janela, provavelmente) — ninguém recebe cobrança de mensagem que falha;
 *   · horário comercial (9h às 20h de Brasília): lembrete de madrugada irrita.
 */
import { consulta } from './banco.js';
import { PLANOS, PLANO_DO_TESTE } from './planos.js';

const dia = 86400000;
const soma = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * dia).toISOString().slice(0, 10);
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;

export const TIPOS = {
  teste_2_dias: { desloca: 2, prazo: (fim) => `termina em 2 dias (${ddmm(fim)})` },
  teste_hoje: { desloca: 0, prazo: () => 'termina hoje' },
  teste_acabou: { desloca: -1, prazo: () => 'terminou ontem' },
};

/** O texto livre (dentro da janela de 24 h). */
export function textoDoLembrete(tipo, nome, fim) {
  const oi = `Oi, ${nome}!`;
  const plus = PLANOS[PLANO_DO_TESTE].nome;
  if (tipo === 'teste_acabou') {
    return `${oi} Seu teste grátis do Zappy Core terminou ontem. Nada foi apagado: você ainda vê o painel e exporta tudo.\n\n` +
      `Para voltar a lançar, assine um plano — a partir de R$ ${PLANOS.essencial.mensal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês. Mande *planos* que eu te mando o link.`;
  }
  return `${oi} Seu teste grátis do ${plus} ${TIPOS[tipo].prazo(fim)}.\n\n` +
    'Depois dele a conta fica somente leitura (nada é apagado). Para continuar lançando sem parar, mande *planos* e assine em 1 minuto — Pix, boleto ou cartão.';
}

/** Quem deve receber hoje, de cada tipo. */
export async function pendentes(hoje) {
  const r = await consulta(
    `SELECT c.id AS casa_id, c.teste_ate::text AS fim, p.telefone, split_part(p.nome, ' ', 1) AS nome,
            EXISTS (SELECT 1 FROM uso u WHERE u.telefone = p.telefone AND u.dia >= $1::date - 1) AS na_janela
       FROM casa c
       JOIN LATERAL (SELECT telefone, nome FROM pessoa WHERE casa_id = c.id AND papel = 'titular' AND telefone IS NOT NULL
                      ORDER BY entrou_em NULLS LAST LIMIT 1) p ON true
      WHERE c.teste_ate = ANY($2::date[])
        AND NOT (c.plano IN ('essencial', 'empresa', 'pdv', 'crm') AND (c.plano_ate IS NULL OR c.plano_ate >= $1::date))
        AND NOT EXISTS (SELECT 1 FROM assinatura a WHERE a.casa_id = c.id AND a.status IN ('ativa', 'aguardando'))`,
    [hoje, Object.values(TIPOS).map((t) => soma(hoje, t.desloca))]);
  return r.rows.map((x) => ({ ...x, tipo: Object.keys(TIPOS).find((k) => soma(hoje, TIPOS[k].desloca) === x.fim) }));
}

/**
 * Manda os lembretes do dia. `envia` = { texto(para, corpo), modelo(para, nome, params) }.
 * Devolve quantos saíram e quantos ficaram para depois.
 */
export async function mandaLembretes(hoje, envia, { hora = null } = {}) {
  const h = hora ?? Number(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }));
  if (h < 9 || h >= 20) return { fora: true, saiu: 0 };
  const modelo = process.env.WHATSAPP_MODELO_LEMBRETE || null;
  let saiu = 0, adiado = 0;
  for (const x of await pendentes(hoje)) {
    if (!x.tipo) continue;
    if (!modelo && !x.na_janela) { adiado++; continue; }
    const novo = (await consulta(
      'INSERT INTO lembrete_enviado (casa_id, tipo, referencia) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING casa_id',
      [x.casa_id, x.tipo, x.fim])).rowCount;
    if (!novo) continue;
    const nome = x.nome || 'tudo bem';
    let ok = false;
    try {
      ok = modelo
        ? await envia.modelo(x.telefone, modelo, [nome, x.tipo === 'teste_acabou' ? 'terminou ontem' : TIPOS[x.tipo].prazo(x.fim)])
        : await envia.texto(x.telefone, textoDoLembrete(x.tipo, nome, x.fim));
    } catch { ok = false; }
    if (ok) saiu++;
    else {
      adiado++;
      await consulta('DELETE FROM lembrete_enviado WHERE casa_id = $1 AND tipo = $2 AND referencia = $3', [x.casa_id, x.tipo, x.fim]);
    }
  }
  return { saiu, adiado };
}
