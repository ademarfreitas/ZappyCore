/**
 * Despesas e receitas recorrentes, e o orçamento do mês.
 *
 * Funções puras, sem banco e sem rede — dá para testar o comportamento inteiro.
 * Datas andam em texto 'AAAA-MM-DD' para não pegar fuso do servidor: o Cloud Run
 * roda em UTC e o usuário está no Brasil; Date() aqui erraria o dia.
 */

/** @typedef {{id:string, rotulo:string, valor:number, dia:number, periodicidade:'mensal'|'semanal'|'anual', bolso:string, categoria:string, inicio:string, fim?:string|null}} Recorrente */

const dias = (ano, mes) => new Date(Date.UTC(ano, mes, 0)).getUTCDate();
const dois = (n) => String(n).padStart(2, '0');

export function partes(data) {
  const [ano, mes, dia] = data.split('-').map(Number);
  return { ano, mes, dia };
}

export const monta = (ano, mes, dia) => `${ano}-${dois(mes)}-${dois(dia)}`;

/**
 * O dia da recorrência no mês pedido.
 * Dia 31 num mês de 30 cai no último dia — nunca escorrega para o mês seguinte,
 * que é o erro clássico de somar mês em cima de Date.
 */
export function diaNoMes(dia, ano, mes) {
  return monta(ano, mes, Math.min(dia, dias(ano, mes)));
}

/** As ocorrências de um recorrente dentro de uma janela, inclusive nas pontas. */
export function ocorrencias(recorrente, de, ate) {
  const saida = [];
  const inicio = recorrente.inicio;
  const fim = recorrente.fim ?? null;
  const dentro = (d) => d >= de && d <= ate && d >= inicio && (!fim || d <= fim);

  if (recorrente.periodicidade === 'semanal') {
    // dia = 0..6, domingo a sábado
    let d = new Date(`${de}T00:00:00Z`);
    while (d.getUTCDay() !== recorrente.dia) d = new Date(d.getTime() + 86400000);
    for (; ; d = new Date(d.getTime() + 7 * 86400000)) {
      const txt = d.toISOString().slice(0, 10);
      if (txt > ate) break;
      if (dentro(txt)) saida.push(txt);
    }
    return saida;
  }

  const a = partes(de);
  const b = partes(ate);
  for (let ano = a.ano; ano <= b.ano; ano++) {
    const mesDe = ano === a.ano ? a.mes : 1;
    const mesAte = ano === b.ano ? b.mes : 12;
    for (let mes = mesDe; mes <= mesAte; mes++) {
      if (recorrente.periodicidade === 'anual') {
        const m = partes(recorrente.inicio).mes;
        if (mes !== m) continue;
      }
      const d = diaNoMes(recorrente.dia, ano, mes);
      if (dentro(d)) saida.push(d);
    }
  }
  return saida;
}

/**
 * O que ainda vai sair e entrar numa janela: recorrentes mais o que já está
 * lançado com data de caixa no futuro e situação pendente.
 *
 * Um recorrente já lançado no mesmo dia não é contado duas vezes.
 */
export function previsao({ recorrentes = [], movimentos = [], de, ate, bolso = null }) {
  const doBolso = (x) => !bolso || x.bolso === bolso;

  const pendentes = movimentos.filter(
    (m) => doBolso(m) && m.situacao === 'pendente' && m.dataCaixa >= de && m.dataCaixa <= ate,
  );

  const jaLancado = new Set(
    movimentos.filter((m) => m.recorrenteId).map((m) => `${m.recorrenteId}|${m.dataCaixa}`),
  );

  const previstos = [];
  for (const r of recorrentes.filter(doBolso)) {
    for (const data of ocorrencias(r, de, ate)) {
      if (jaLancado.has(`${r.id}|${data}`)) continue;
      previstos.push({
        origem: 'recorrente',
        recorrenteId: r.id,
        rotulo: r.rotulo,
        valor: r.valor,
        tipo: r.tipo ?? 'saida',
        categoria: r.categoria,
        bolso: r.bolso,
        dataCaixa: data,
      });
    }
  }

  const itens = [
    ...pendentes.map((m) => ({ ...m, origem: 'lancado' })),
    ...previstos,
  ].sort((x, y) => x.dataCaixa.localeCompare(y.dataCaixa));

  const soma = (t) =>
    itens.filter((i) => i.tipo === t).reduce((s, i) => s + i.valor, 0);

  return { itens, totalSaida: soma('saida'), totalEntrada: soma('entrada') };
}

/**
 * "Previsão do mês", no lugar de saldo disponível: o que entra menos o que
 * ainda vai sair. Não depende de a pessoa ter lançado tudo. Ver dominio.js.
 */
export function previsaoDoMes({ receitaPrevista, previsao: p }) {
  return {
    entra: receitaPrevista,
    sai: p.totalSaida,
    sobra: receitaPrevista - p.totalSaida,
    comprometido: receitaPrevista > 0 ? p.totalSaida / receitaPrevista : 0,
  };
}

/**
 * Orçamento: aviso curto para ir junto da resposta do lançamento, sem custar
 * mensagem paga. Só fala quando passou do ponto de atenção.
 */
export function avisoDeOrcamento({ limites = [], gastoPorCategoria = {}, hoje, atencao = 0.8 }) {
  const { ano, mes } = partes(hoje);
  const totalDias = dias(ano, mes);
  const restam = totalDias - partes(hoje).dia;

  for (const limite of limites) {
    const gasto = gastoPorCategoria[limite.categoria] ?? 0;
    if (limite.valor <= 0) continue;
    const fracao = gasto / limite.valor;
    if (fracao < atencao) continue;

    const rotulo = limite.rotulo ?? limite.categoria;
    if (fracao >= 1) {
      const excedeu = gasto - limite.valor;
      return `${rotulo}: passou ${reais(excedeu)} do limite de ${reais(limite.valor)}.`;
    }
    return `${rotulo}: já usou ${Math.round(fracao * 100)}% do limite, e ${textoDias(restam)}.`;
  }
  return null;
}

function textoDias(n) {
  if (n <= 0) return 'o mês acaba hoje';
  if (n === 1) return 'falta 1 dia';
  return `faltam ${n} dias`;
}

export function reais(valor) {
  return `R$ ${valor.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}
