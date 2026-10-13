/**
 * Regras de negócio do Plano Empresa.
 *
 * Tudo aqui é função pura: entra dado, sai número. Sem banco, sem rede.
 * O que o banco já calcula (lucro, margem, markup de produto) não é repetido
 * aqui — estas funções servem à conversa e às simulações, antes de gravar.
 */
import { paraWhats } from './telefone.js';

const cent = (n) => Math.round(n * 100) / 100;

export const reais = (v) =>
  `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ------------------------------------------------------------- preço

/** Lucro, margem e markup de um par preço/custo. */
export function indicadores(preco, custo) {
  return {
    lucro: cent(preco - custo),
    margem: preco > 0 ? cent(((preco - custo) / preco) * 100) : null,
    markup: custo > 0 ? cent(((preco - custo) / custo) * 100) : null,
  };
}

/**
 * Preço a partir do custo e da margem desejada (seção 17).
 * Margem é sobre o PREÇO, não sobre o custo — é a confusão mais comum de quem
 * vende: 40% de margem em custo 40 dá 66,67, não 56.
 */
export function precoPorMargem(custo, margemDesejada) {
  if (margemDesejada >= 100) return null; // impossível: margem de 100% exigiria preço infinito
  const preco = cent(custo / (1 - margemDesejada / 100));
  return { preco, ...indicadores(preco, custo) };
}

// ------------------------------------------------------------- venda

/** Totais de uma venda a partir dos itens e do desconto do documento. */
export function totaisDaVenda(itens, descontoDocumento = 0) {
  const bruto = itens.reduce((s, i) => s + i.quantidade * i.precoUnitario, 0);
  const descontoItens = itens.reduce((s, i) => s + (i.desconto ?? 0), 0);
  const total = cent(bruto - descontoItens - descontoDocumento);
  const custo = cent(itens.reduce((s, i) => s + i.quantidade * (i.custoUnitario ?? 0), 0));
  const lucro = cent(total - custo);
  return {
    bruto: cent(bruto),
    desconto: cent(descontoItens + descontoDocumento),
    total,
    custo,
    lucro,
    margem: total > 0 ? cent((lucro / total) * 100) : null,
  };
}

/**
 * Divide um total em parcelas.
 * A sobra de arredondamento vai para a ÚLTIMA — senão a soma das parcelas não
 * fecha com a venda, e o cliente descobre isso antes de você.
 */
export function parcelas(total, quantas, primeiroVencimento) {
  if (quantas < 1) return [];
  const base = Math.floor((total * 100) / quantas) / 100;
  const saida = [];
  let somado = 0;
  for (let n = 1; n <= quantas; n++) {
    const valor = n === quantas ? cent(total - somado) : base;
    somado = cent(somado + valor);
    saida.push({ n, de: quantas, valor, vencimento: somaMeses(primeiroVencimento, n - 1) });
  }
  return saida;
}

/** Soma meses a 'AAAA-MM-DD' sem escorregar de mês (31 em fevereiro → 28). */
export function somaMeses(data, meses) {
  const [a, m, d] = data.split('-').map(Number);
  const alvo = m - 1 + meses;
  const ano = a + Math.floor(alvo / 12);
  const mes = (alvo % 12 + 12) % 12;
  const ultimo = new Date(Date.UTC(ano, mes + 1, 0)).getUTCDate();
  const dia = Math.min(d, ultimo);
  return `${ano}-${String(mes + 1).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

// -------------------------------------------------- contas e inadimplência

/**
 * Situação de uma conta. Calculada, nunca gravada — guardar exigiria uma
 * rotina diária e ficaria errada entre execuções.
 *
 * "Em atraso" e "parcial" são fatos ORTOGONAIS: uma conta pode ser os dois.
 */
export function situacaoDaConta(conta, hoje) {
  const saldo = cent(conta.valor - (conta.valorBaixado ?? 0));
  const parcial = (conta.valorBaixado ?? 0) > 0 && saldo > 0;
  let situacao;
  if (conta.canceladoEm) situacao = 'cancelado';
  else if (saldo <= 0) situacao = 'pago';
  else if (conta.dataCaixa < hoje) situacao = 'em_atraso';
  else if (conta.dataCaixa === hoje) situacao = 'vence_hoje';
  else situacao = 'a_vencer';
  return { situacao, parcial, saldo, diasAtraso: diasEntre(conta.dataCaixa, hoje) };
}

export function diasEntre(de, ate) {
  const ms = Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`);
  return Math.max(0, Math.round(ms / 86400000));
}

/**
 * Quem está devendo, agrupado por cliente e ordenado pelo maior atraso.
 * Filtros da seção 9: valor mínimo e dias de atraso.
 */
export function inadimplencia(contas, hoje, filtros = {}) {
  const { valorMinimo = 0, diasMinimos = 1, diasMaximos = Infinity, clienteId = null } = filtros;

  const vencidas = contas
    .map((c) => ({ ...c, ...situacaoDaConta(c, hoje) }))
    .filter((c) => c.tipo === 'entrada' && c.situacao === 'em_atraso')
    .filter((c) => c.diasAtraso >= diasMinimos && c.diasAtraso <= diasMaximos)
    .filter((c) => !clienteId || c.clienteId === clienteId);

  const porCliente = new Map();
  for (const c of vencidas) {
    const chave = c.clienteId ?? 'sem_cliente';
    const atual = porCliente.get(chave) ?? {
      clienteId: c.clienteId ?? null,
      cliente: c.cliente ?? 'Sem cliente',
      vencido: 0,
      contas: 0,
      diasAtraso: 0,
    };
    atual.vencido = cent(atual.vencido + c.saldo);
    atual.contas += 1;
    atual.diasAtraso = Math.max(atual.diasAtraso, c.diasAtraso);
    porCliente.set(chave, atual);
  }

  const lista = [...porCliente.values()]
    .filter((x) => x.vencido >= valorMinimo)
    .sort((a, b) => b.diasAtraso - a.diasAtraso || b.vencido - a.vencido);

  return {
    clientes: lista.length,
    totalVencido: cent(lista.reduce((s, x) => s + x.vencido, 0)),
    lista,
  };
}

/** Texto de cobrança pronto para copiar (seção 10). Firme e sem constranger. */
/**
 * O link que abre a cobrança no WhatsApp com a mensagem pronta.
 *
 * Com o telefone do cliente, abre a conversa certa. SEM o telefone — que é o
 * caso de todo mundo até o dono começar a cadastrar — abre o WhatsApp com a
 * mensagem escrita e o dono escolhe o contato. Funciona nos dois, e é melhor
 * do que esconder o botão: o cliente já está na agenda do telefone dele.
 *
 * Nunca envia sozinho. Quem aperta "enviar" é o dono — cobrança automática é
 * problema de relacionamento e, no CDC, problema jurídico.
 */
export function linkDeCobranca({ telefone, mensagem }) {
  // Normaliza aqui TAMBÉM, e não só na gravação: telefone que entrou por
  // outro caminho (importação, correção no banco) sairia sem o código do país
  // e o wa.me abriria a conversa errada — calado, que é o pior jeito de errar.
  const destino = paraWhats(telefone) ?? '';
  return `https://wa.me/${destino}?text=${encodeURIComponent(mensagem)}`;
}

/**
 * O fecho de toda cobrança, num lugar só.
 *
 * Existiam duas cópias — uma aqui e outra no relatório de inadimplentes — e
 * elas já tinham começado a divergir. Mensagem de cobrança é a voz do negócio
 * falando com o cliente dele: não pode mudar conforme o botão que foi clicado.
 */
export const fechoDaCobranca = (negocio) =>
  'Por favor envie o comprovante de pagamento para que a gente possa dar baixa no sistema.\n\n' +
  `Agradecemos,\n${negocio}`;

const dataBR = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const prazo = (vencimento, diasAtraso, diasAteVencer = null) => (diasAtraso > 0
  ? `venceu em ${dataBR(vencimento)}, há ${diasAtraso} ${diasAtraso === 1 ? 'dia' : 'dias'}`
  : diasAteVencer === 0 ? `vence hoje (${dataBR(vencimento)})` : `vence em ${dataBR(vencimento)}`);
/** "venceu em 10/10/2026, há 3 dias" · "vence hoje (13/10/2026)" — a régua manda isso na mensagem-modelo. */
export { prazo as prazoDaCobranca };

/**
 * A mensagem de cobrança.
 *
 * `itens` é o que está em aberto, um por conta. Cobrar sem dizer DE QUE se
 * trata é o jeito mais rápido de o cliente responder "que valor?" e a cobrança
 * virar discussão — ainda mais com quem compra várias vezes.
 *
 * O total aparece UMA vez só, e só quando há mais de uma conta: com uma conta
 * só, o valor já está na frase, e repetir logo abaixo parece cobrança dobrada.
 *
 * `pix` (a chave da empresa, já com o tipo: "CNPJ 11.222…") entra antes do
 * fecho: quem tem a chave na mão paga na hora. `fecho` troca o pedido de
 * comprovante quando a mensagem sai pelo Zappy (cobrança automática): a
 * resposta cairia no Zappy, não com o dono.
 */
export function textoCobranca({ cliente, valor, vencimento, diasAtraso, negocio, itens = null, pix = null, fecho = null }) {
  const lista = Array.isArray(itens) ? itens : [];
  const abertura = `Oi, ${cliente}! Tudo bem?\n\n`;
  const fim = (pix ? `Para pagar por Pix, a chave é: ${pix}\n\n` : '') + (fecho ?? fechoDaCobranca(negocio));

  if (lista.length > 1) {
    const linhas = lista.map((x) => {
      const oque = x.oQueE ? `${x.oQueE}\n  ` : '';
      return `• ${oque}${reais(x.valor)} — ${prazo(x.vencimento, x.diasAtraso, x.diasAteVencer)}`;
    }).join('\n');
    const soma = lista.reduce((s, x) => s + Number(x.valor), 0);
    return abertura +
      'Passando para lembrar dos valores que estão em aberto:\n\n' +
      `${linhas}\n\n` +
      `Total: ${reais(cent(soma))}\n\n` +
      fim;
  }

  const uma = lista[0] ?? null;
  const oque = uma?.oQueE ? `\nReferente a: ${uma.oQueE}.\n` : '';
  return abertura +
    `Passando para lembrar do valor de ${reais(uma?.valor ?? valor)}, que ${prazo(uma?.vencimento ?? vencimento, uma?.diasAtraso ?? diasAtraso, uma?.diasAteVencer)}.\n${oque}\n` +
    fim;
}

// --------------------------------------------------------------- DRE

/**
 * DRE gerencial (seção 13). Gerencial, não contábil.
 * A classificação vem da CATEGORIA, não de cada lançamento — o usuário nunca
 * precisa saber a diferença entre custo e despesa.
 */
export function dre(movimentos, tipoPorCategoria) {
  const soma = (t) =>
    cent(
      movimentos
        .filter((m) => m.tipo !== 'transferencia')
        .filter((m) => tipoPorCategoria[m.categoria] === t)
        .reduce((s, m) => s + m.valor, 0),
    );

  const faturamento = soma('receita');
  const custos = soma('custo');
  const lucroBruto = cent(faturamento - custos);
  const despesas = soma('despesa');
  const resultado = cent(lucroBruto - despesas);
  const pct = (v) => (faturamento > 0 ? cent((v / faturamento) * 100) : null);

  return {
    faturamento,
    custos,
    lucroBruto,
    despesas,
    resultado,
    margemBruta: pct(lucroBruto),
    margemLiquida: pct(resultado),
    /** "De cada R$ 100 vendidos, sobram R$ X" — mais claro que percentual. */
    sobraPorCem: faturamento > 0 ? cent((resultado / faturamento) * 100) : null,
  };
}

/** Variação contra o período anterior, para os alertas da seção 19. */
export function variacao(atual, anterior) {
  if (!anterior) return null;
  return cent(((atual - anterior) / Math.abs(anterior)) * 100);
}

// ------------------------------------------------------------- metas

export function progressoDaMeta(meta, realizado) {
  const pct = meta > 0 ? cent((realizado / meta) * 100) : null;
  return { meta, realizado, percentual: pct, restante: cent(Math.max(0, meta - realizado)) };
}

// ------------------------------------------------------------ estoque

/** Produtos no mínimo ou abaixo (seção 4). */
export function estoqueBaixo(produtos) {
  return produtos
    .filter((p) => p.tipo === 'produto' && p.ativo && p.estoqueMinimo != null)
    .filter((p) => p.estoque <= p.estoqueMinimo)
    .sort((a, b) => a.estoque - b.estoque);
}
