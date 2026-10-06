/**
 * O relatório que sai no próprio WhatsApp.
 *
 * Diferente do painel: aqui a pessoa não clica, não navega e não filtra — ela
 * lê de cima a baixo em cinco segundos. Então é curto, na mesma linguagem, e
 * termina com o que fazer.
 *
 * Função pura: recebe os dados da consulta, devolve texto.
 */

const MESES = [
  'janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro',
];

export const dinheiro = (v) =>
  `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;

export function textoDoRelatorio({ dono, dados }) {
  const { agora, antes, emAberto, quemDeve, limite, hoje } = dados;
  const mes = MESES[Number(hoje.slice(5, 7)) - 1];
  const titulo = `*${dono.negocio ?? dono.nome}* · ${mes}`;

  const semNada =
    agora.faturamento === 0 && agora.custos === 0 && agora.despesas === 0 &&
    emAberto.aReceber === 0 && emAberto.vencidoReceber === 0 && emAberto.aPagar === 0;

  if (semNada) {
    return [
      titulo,
      '',
      'Ainda não registrei nenhuma venda nem gasto deste mês.',
      '',
      'Manda assim que acontecer:',
      '_vendi 500 pro João_',
      '_paguei 120 de material_',
    ].join('\n');
  }

  const p = [titulo, ''];

  // 1. Ganhou quanto
  // negativo não é "ganhou R$ -630"
  p.push(agora.resultado >= 0 ? `*Você ganhou ${dinheiro(agora.resultado)}*` : `*Você ficou ${dinheiro(-agora.resultado)} no vermelho*`);
  if (antes.resultado !== 0) {
    const melhorou = agora.resultado >= antes.resultado;
    p.push(`No mês passado ${dinheiro(antes.resultado)}. ${melhorou ? 'Melhorou.' : 'Caiu.'}`);
  }

  // 2. Para onde foi
  if (agora.faturamento > 0) {
    p.push('');
    p.push(`Vendeu ${dinheiro(agora.faturamento)}`);
    if (agora.custos > 0) p.push(`− Custos ${dinheiro(agora.custos)}`);
    if (agora.despesas > 0) p.push(`− Contas do negócio ${dinheiro(agora.despesas)}`);
    if (agora.sobraPorCem !== null) {
      p.push('');
      p.push(agora.sobraPorCem >= 0
        ? `De cada R$ 100 vendidos, R$ ${agora.sobraPorCem} ficaram com você.`
        : `De cada R$ 100 vendidos, faltaram R$ ${-agora.sobraPorCem} para pagar as contas.`);
    }
  }

  // 3. Quem deve — com a decisão junto
  if (emAberto.vencidoReceber > 0) {
    p.push('');
    p.push(`*Te devem ${dinheiro(emAberto.vencidoReceber)}*`);
    for (const d of quemDeve.slice(0, 5)) {
      const dias = `${d.dias} ${d.dias === 1 ? 'dia' : 'dias'}`;
      p.push(`${d.cliente} — ${dinheiro(d.deve)}, ${dias}${d.acao === 'ligar' ? ' (hora de ligar)' : ''}`);
    }
  }

  // 4. Vai sobrar
  if (emAberto.aReceber > 0 || emAberto.aPagar > 0) {
    p.push('');
    p.push('*Próximos 30 dias*');
    p.push(`Entra ${dinheiro(emAberto.aReceber + emAberto.vencidoReceber)} · Sai ${dinheiro(emAberto.aPagar + emAberto.vencidoPagar)}`);
    p.push(emAberto.sobraPrevista >= 0 ? `Deve sobrar ${dinheiro(emAberto.sobraPrevista)}` : `Vai faltar ${dinheiro(-emAberto.sobraPrevista)}`);
    if (emAberto.aReceberDepois > 0) {
      p.push(`Mais ${dinheiro(emAberto.aReceberDepois)} em parcelas que vencem depois disso.`);
    }
  }

  // 5. Teto do MEI
  if (dono.mei && limite.faturado > 0) {
    p.push('');
    p.push(`*Limite do MEI:* ${dinheiro(limite.faturado)} de ${dinheiro(limite.teto)}`);
    if (limite.estourou) p.push('Você já passou do limite. Fale com o seu contador.');
    else if (limite.mesEstouro) p.push(`No ritmo atual, passa do limite em ${MESES[limite.mesEstouro - 1]}.`);
  }

  p.push('');
  p.push('Para ver tudo com detalhe, manda _painel_.');
  return p.join('\n');
}
