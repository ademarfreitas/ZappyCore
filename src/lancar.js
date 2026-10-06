/**
 * Lançar pelo site: venda e recebimento.
 *
 * O site é o MESMO sistema do WhatsApp, não outro: a venda daqui passa pelo
 * mesmo `registraVenda`, baixa o mesmo estoque, entra no mesmo diário e se
 * desfaz pelo mesmo Histórico. O que muda é só a porta de entrada — aqui um
 * formulário, lá uma frase. Por isso este módulo só TRADUZ o formulário para o
 * formato que o parser produziria de "vendi 3 camisetas pro João a prazo".
 */
import { consulta } from './banco.js';
import { numeroDito } from './importar.js';
import { MAX_PARCELAS_VENDA } from './numero.js';
import { decifra } from './cifra.js';
import { CATEGORIA } from './relatorios.js';
import { vendedoresDaCasa, funcionarioDaPessoa } from './equipe.js';

const cent = (v) => Math.round(Number(v) * 100) / 100;
const dataValida = (t) => /^\d{4}-\d{2}-\d{2}$/.test(String(t ?? '')) && !Number.isNaN(Date.parse(`${t}T12:00:00Z`));
const soma = (iso, n) => new Date(Date.parse(`${iso}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

/** Parcelado vai de 2x a 12x — o mesmo limite do chat (numero.js). */
export const MAX_PARCELAS = MAX_PARCELAS_VENDA;

export const FORMAS = [
  ['vista', 'Recebi na hora'],
  ['prazo', 'Vai pagar depois'],
  ['parcelado', 'Parcelado'],
];

/**
 * Do formulário para o formato do `registraVenda`. Devolve `{ ok, r, data }` ou
 * `{ ok: false, erros }` com TODOS os problemas de uma vez.
 *
 * `precoDoCadastro`: o preço do produto cadastrado, quando existe. Como no chat
 * ("vendi 3 camisetas pro João" basta), preço em branco usa o do cadastro.
 */
export function validaVenda(e, hoje, precoDoCadastro = null, vendedores = null) {
  const erros = {};
  const t = (k) => String(e?.[k] ?? '').replace(/\s+/g, ' ').trim();
  const cliente = t('cliente').slice(0, 80) || null;
  const produto = t('produto').slice(0, 80) || null;
  const forma = t('forma');

  const qtdBruta = numeroDito(t('quantidade'));
  const quantidade = qtdBruta ?? (produto ? 1 : null);
  if (qtdBruta === undefined || (quantidade !== null && !(quantidade > 0))) erros.quantidade = 'Quantidade precisa ser um número maior que zero.';

  const precoBruto = numeroDito(t('preco'));
  if (precoBruto === undefined || (precoBruto !== null && precoBruto < 0)) erros.preco = 'Preço precisa ser um número.';
  const preco = precoBruto ?? (produto ? precoDoCadastro : null);

  const totalBruto = numeroDito(t('total'));
  if (totalBruto === undefined) erros.total = 'Valor precisa ser um número.';

  let valor = null;
  if (produto && preco !== null && preco !== undefined && quantidade) valor = cent(preco * quantidade);
  else if (totalBruto) valor = cent(totalBruto);
  if (!erros.preco && !erros.total && !erros.quantidade && !(valor > 0)) {
    if (produto) erros.preco = precoDoCadastro === null
      ? 'Esse produto não tem preço no cadastro: informe o preço.'
      : 'Informe o preço.';
    else erros.total = 'Informe o produto ou o valor da venda.';
  }
  if (valor > 10_000_000) erros.total = 'Valor alto demais.';

  if (!FORMAS.some(([k]) => k === forma)) erros.forma = 'Escolha se foi recebido na hora, a prazo ou parcelado.';
  // Venda que fica para depois precisa de alguém para cobrar. À vista, não.
  if (forma !== 'vista' && forma && !cliente) erros.cliente = 'Venda a prazo precisa do cliente — é dele que se cobra.';

  const data = t('data') || hoje;
  if (!dataValida(data)) erros.data = 'Data inválida.';
  else if (data > hoje) erros.data = 'A venda não pode ser de uma data futura.';

  let vencimentoEm = null; let parcelas = null;
  if (forma === 'prazo' || forma === 'parcelado') {
    vencimentoEm = t('vencimento');
    if (!dataValida(vencimentoEm)) erros.vencimento = 'Informe quando vence.';
    else if (dataValida(data) && vencimentoEm < data) erros.vencimento = 'O vencimento não pode ser antes da venda.';
    else if (vencimentoEm > soma(hoje, 3 * 365)) erros.vencimento = 'Vencimento longe demais.';
  }
  if (forma === 'parcelado') {
    parcelas = numeroDito(t('parcelas'));
    if (!Number.isInteger(parcelas) || parcelas < 2 || parcelas > MAX_PARCELAS) erros.parcelas = `Escolha de 2 a ${MAX_PARCELAS} parcelas.`;
  }

  // o vendedor vem de uma lista, mas campo de formulário qualquer um edita:
  // só vale id da equipe ativa DESTA empresa
  const vendedor = t('vendedor');
  let vendedorId = null;
  if (vendedor) {
    if (vendedores && !vendedores.some((x) => x.id === vendedor)) erros.vendedor = 'Escolha o vendedor na lista.';
    else vendedorId = vendedor;
  }

  if (Object.keys(erros).length) return { ok: false, erros };
  return {
    ok: true,
    data,
    r: {
      intencao: 'venda', valor, cliente, produto, vendedorId,
      quantidade: produto ? quantidade : null,
      precoUnitario: produto ? preco : null,
      aVista: forma === 'vista',
      parcelas: forma === 'parcelado' ? parcelas : undefined,
      vencimentoEm: forma === 'vista' ? undefined : vencimentoEm,
      faltando: [],
    },
  };
}

/** Para as sugestões dos campos (datalist): quem e o que já existe. */
export async function opcoesDaVenda(casaId, pessoaId = null) {
  const [cli, pro, vendedores, eu] = await Promise.all([
    consulta('SELECT nome FROM cliente WHERE casa_id = $1 ORDER BY nome LIMIT 500', [casaId]),
    consulta(`SELECT nome, preco, tipo, estoque FROM produto WHERE casa_id = $1 AND ativo ORDER BY nome LIMIT 500`, [casaId]),
    vendedoresDaCasa(casaId),
    funcionarioDaPessoa(casaId, pessoaId),
  ]);
  return {
    clientes: cli.rows.map((x) => x.nome),
    produtos: pro.rows.map((x) => ({ nome: x.nome, preco: Number(x.preco ?? 0), estoque: x.tipo === 'produto' ? Number(x.estoque ?? 0) : null })),
    vendedores: vendedores.map((x) => ({ id: x.id, nome: x.nome, cargo: x.cargo })),
    // quem está lançando já vem escolhido — o caso mais comum é vender e lançar
    vendedorPadrao: eu,
  };
}

/** O título a receber, para a tela do "Receber". */
export async function tituloAReceber(casaId, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id ?? ''))) return null;
  const r = (await consulta(
    `SELECT m.id, m.valor, m.valor_baixado, m.situacao, m.data_caixa::text AS vencimento, m.parcela_n, m.parcela_total,
            cl.nome AS cliente, v.numero AS venda, v.data::text AS data_venda
       FROM movimento m LEFT JOIN cliente cl ON cl.id = m.cliente_id LEFT JOIN venda v ON v.id = m.venda_id
      WHERE m.id = $1 AND m.casa_id = $2 AND m.tipo = 'entrada' AND m.cancelado_em IS NULL`, [id, casaId])).rows[0];
  if (!r) return null;
  return {
    id: r.id, cliente: r.cliente, venda: r.venda, dataVenda: r.data_venda, vencimento: r.vencimento,
    parcela: r.parcela_total ? `${r.parcela_n}/${r.parcela_total}` : null,
    valor: cent(r.valor), pago: cent(r.valor_baixado), saldo: cent(Number(r.valor) - Number(r.valor_baixado)),
    aberto: r.situacao === 'pendente' && Number(r.valor) > Number(r.valor_baixado),
  };
}

/** A conta a pagar, para a tela do "Pagar". */
export async function tituloAPagar(casaId, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id ?? ''))) return null;
  const r = (await consulta(
    `SELECT m.id, m.valor, m.valor_baixado, m.situacao, m.data_caixa::text AS vencimento, m.parcela_n, m.parcela_total,
            m.categoria, m.descricao_cifrada, m.descricao_chave, f.nome AS fornecedor
       FROM movimento m LEFT JOIN fornecedor f ON f.id = m.fornecedor_id
      WHERE m.id = $1 AND m.casa_id = $2 AND m.tipo = 'saida' AND m.cancelado_em IS NULL`, [id, casaId])).rows[0];
  if (!r) return null;
  const descricao = r.descricao_cifrada ? decifra(r.descricao_cifrada, r.descricao_chave) : null;
  return {
    id: r.id, fornecedor: r.fornecedor, vencimento: r.vencimento,
    oQue: descricao || CATEGORIA[r.categoria] || r.categoria || 'conta',
    categoria: CATEGORIA[r.categoria] ?? r.categoria,
    parcela: r.parcela_total ? `${r.parcela_n}/${r.parcela_total}` : null,
    valor: cent(r.valor), pago: cent(r.valor_baixado), saldo: cent(Number(r.valor) - Number(r.valor_baixado)),
    aberto: r.situacao === 'pendente' && Number(r.valor) > Number(r.valor_baixado),
  };
}
