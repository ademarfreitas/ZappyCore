/**
 * O alerta de LIMITE na carteira do contador: o que todo escritório confere à
 * mão e quase nenhum sistema avisa antes.
 *
 *   MEI      R$ 81.000 no ano (LC 123, art. 18-A). Até 20% acima, desenquadra a
 *            partir de 1º de janeiro seguinte e paga a diferença; mais de 20%,
 *            o desenquadramento volta para 1º de janeiro do próprio ano.
 *   Simples  sublimite de R$ 3,6 milhões no ano (ICMS e ISS saem do DAS; até 20%
 *            acima, a partir do ano seguinte; mais de 20%, já no mês seguinte) e
 *            teto de R$ 4,8 milhões (exclusão; mais de 20% acima, no mês seguinte).
 *
 * A conta é sobre a RECEITA BRUTA DO ANO-CALENDÁRIO até o mês (vendas
 * confirmadas menos devoluções), não sobre o RBT12, que serve à alíquota.
 * "No ritmo" projeta o ano pela média dos meses já passados. Referência:
 * o contador confirma (início de atividade no ano muda o limite do MEI).
 */
import { consulta } from '../banco.js';
import { MEI, situacaoMei, SUBLIMITE_SIMPLES, TETO_SIMPLES } from './regras.js';

const cent = (v) => Math.round(Number(v) * 100) / 100;
const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** A receita bruta do ano até o fim do mês da chave (vendas confirmadas − devoluções). */
export async function receitaDoAnoAte(casaId, chave) {
  const ano = chave.slice(0, 4);
  const [a, m] = chave.split('-').map(Number);
  const fim = new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10);
  const r = (await consulta(
    `SELECT (SELECT COALESCE(sum(total), 0) FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data BETWEEN $2::date AND $3::date)
          - (SELECT COALESCE(sum(valor), 0) FROM devolucao WHERE casa_id = $1 AND data BETWEEN $2::date AND $3::date) AS t`,
    [casaId, `${ano}-01-01`, fim])).rows[0];
  return cent(r.t);
}

/**
 * O alerta (puro). { nivel: 'ok'|'atencao'|'urgente', texto } ou null quando não
 * há o que dizer. `mes` = número do mês da chave (1 a 12), para o ritmo.
 */
export function alertaDeLimite({ regime, receitaAno, mes }) {
  const ritmo = mes > 0 ? cent((receitaAno / mes) * 12) : receitaAno;
  if (regime === 'mei') {
    const s = situacaoMei(receitaAno, 12);
    if (s.nivel === 'excesso_acima_20') return { nivel: 'urgente', texto: `MEI passou mais de 20% do limite (${reais(receitaAno)} de ${reais(MEI.limiteAnual)}): o desenquadramento volta a 1º de janeiro deste ano.` };
    if (s.nivel === 'excesso_ate_20') return { nivel: 'urgente', texto: `MEI acima do limite (${reais(receitaAno)} de ${reais(MEI.limiteAnual)}), mas até 20%: sai do MEI em 1º de janeiro e paga o DAS complementar sobre o excesso.` };
    if (s.nivel === 'perto') return { nivel: 'atencao', texto: `MEI usou ${s.usado.toLocaleString('pt-BR')}% do limite do ano (${reais(receitaAno)}).` };
    if (ritmo > MEI.limiteAnual) return { nivel: 'atencao', texto: `No ritmo atual o MEI fecha o ano com ${reais(ritmo)}, acima do limite de ${reais(MEI.limiteAnual)}.` };
    return null;
  }
  if (regime === 'simples') {
    const vinte = 1 + MEI.tolerancia;
    if (receitaAno > TETO_SIMPLES * vinte) return { nivel: 'urgente', texto: `Receita do ano (${reais(receitaAno)}) passou o teto do Simples em mais de 20%: exclusão já no mês seguinte.` };
    if (receitaAno > TETO_SIMPLES) return { nivel: 'urgente', texto: `Receita do ano (${reais(receitaAno)}) passou o teto de ${reais(TETO_SIMPLES)}: exclusão do Simples a partir de janeiro.` };
    if (receitaAno > SUBLIMITE_SIMPLES * vinte) return { nivel: 'urgente', texto: `Receita do ano (${reais(receitaAno)}) passou o sublimite em mais de 20%: ICMS e ISS fora do DAS já no mês seguinte.` };
    if (receitaAno > SUBLIMITE_SIMPLES) return { nivel: 'urgente', texto: `Receita do ano (${reais(receitaAno)}) passou o sublimite de ${reais(SUBLIMITE_SIMPLES)}: ICMS e ISS fora do DAS a partir de janeiro.` };
    if (receitaAno >= SUBLIMITE_SIMPLES * 0.8) return { nivel: 'atencao', texto: `Receita do ano em ${reais(receitaAno)}: ${Math.round((receitaAno / SUBLIMITE_SIMPLES) * 100)}% do sublimite de ${reais(SUBLIMITE_SIMPLES)}.` };
    if (ritmo > SUBLIMITE_SIMPLES) return { nivel: 'atencao', texto: `No ritmo atual a empresa fecha o ano com ${reais(ritmo)}, acima do sublimite de ${reais(SUBLIMITE_SIMPLES)}.` };
    return null;
  }
  return null;
}

/** O alerta de uma empresa num mês (com a consulta). */
export async function alertaDaEmpresa(casaId, regime, chave) {
  if (regime !== 'mei' && regime !== 'simples') return null;
  const receitaAno = await receitaDoAnoAte(casaId, chave);
  return alertaDeLimite({ regime, receitaAno, mes: Number(chave.slice(5, 7)) });
}
