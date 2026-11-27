/**
 * Cadastro pelo formulário do site: cliente, fornecedor e produto.
 *
 * Por que tem campo obrigatório aqui e não no chat: o formulário é o caminho
 * DELIBERADO — a pessoa sentou para cadastrar. No WhatsApp, "vendi 500 pro
 * João" continua criando o João sem pedir nada, porque ali a virtude é lançar
 * antes de cadastrar. São dois momentos diferentes e merecem regras diferentes.
 *
 * O que é obrigatório, e por quê:
 *   · cliente: nome e WHATSAPP — é o telefone que faz a cobrança abrir na
 *     conversa certa, que é o motivo de cadastrar o cliente pelo site;
 *   · produto: nome, PREÇO e CUSTO — sem custo, margem, markup e lucro ficam
 *     vazios, e produto sem margem é só um nome numa lista. Custo zero vale
 *     (serviço, brinde);
 *   · fornecedor: só o nome.
 *
 * Produto que JÁ EXISTE não é gravado direto: volta para conferência, que
 * mostra QUAL produto foi reconhecido e o que muda nele.
 *
 * E pelo cadastro o estoque SÓ AUMENTA. Estoque não se edita, se movimenta —
 * o Bling separa cadastro de lançamento de estoque pelo mesmo motivo. Quem
 * digita "20" num produto que tem 30 pode estar achando que cadastra, e
 * reduzir o saldo ali apagaria 10 unidades sem ninguém perceber. Então o número
 * é sempre uma ADIÇÃO, confirmada com a conta na tela (30 + 20 = 50), e a outra
 * opção é não mexer no estoque. Baixar estoque é outra operação, com motivo.
 */
import { consulta, transacao, semAcentoSql, tabelaSegura } from './banco.js';
import { paraWhats, bonito } from './telefone.js';
import { documentoValido, documentoBonito } from './empresa.js';
import { achaProduto, cadastraProduto, entradaDeEstoque, contagemDeEstoque } from './estoque.js';
import { numeroDito } from './importar.js';
import { cadastraNome, clienteComTelefone } from './registro.js';
import { confereCidade } from './municipios.js';

/** Os formulários. A ordem é a ordem na tela. */
export const FORMULARIOS = {
  clientes: {
    tabela: 'cliente', titulo: 'cliente', limite: 'clientes',
    campos: [
      { campo: 'nome', rotulo: 'Nome', obrigatorio: true, max: 80, exemplo: 'Maria Souza' },
      { campo: 'telefone', rotulo: 'WhatsApp', obrigatorio: true, tipo: 'telefone', exemplo: '11 99999-8888',
        dica: 'É por ele que a cobrança abre direto na conversa do cliente.' },
      { campo: 'documento', rotulo: 'CPF ou CNPJ', tipo: 'documento', exemplo: '529.982.247-25' },
      { campo: 'observacao', rotulo: 'Observação', max: 200, exemplo: 'prefere Pix, paga dia 5' },
      { campo: 'endereco', rotulo: 'Endereço', max: 200, largo: true, exemplo: 'Rua das Flores, 120, ap. 3 — Centro' },
      { campo: 'cidade', rotulo: 'Cidade', tipo: 'cidade', max: 80, exemplo: 'Comece a digitar: Uberl…',
        dica: 'Escolha na lista. O estado se preenche sozinho.' },
      { campo: 'uf', rotulo: 'Estado', tipo: 'uf' },
      // para a nota fiscal: só na ficha do cliente (o "+ Cadastrar" continua curto)
      { campo: 'numero', rotulo: 'Número', max: 20, exemplo: '120', ficha: true },
      { campo: 'bairro', rotulo: 'Bairro', max: 60, exemplo: 'Centro', ficha: true },
      { campo: 'complemento', rotulo: 'Complemento', max: 60, exemplo: 'ap. 3', ficha: true },
      { campo: 'cep', rotulo: 'CEP', tipo: 'cep', max: 9, exemplo: '38400-000', ficha: true },
      { campo: 'email', rotulo: 'E-mail', tipo: 'email', max: 120, exemplo: 'cliente@email.com', ficha: true, dica: 'A nota fiscal vai para ele.' },
      { campo: 'inscricao_estadual', rotulo: 'Inscrição estadual', tipo: 'ie', max: 20, exemplo: 'só empresa contribuinte de ICMS', ficha: true,
        dica: 'Pessoa física ou empresa que não é contribuinte: em branco.' },
    ],
  },
  fornecedores: {
    tabela: 'fornecedor', titulo: 'fornecedor', limite: 'fornecedores',
    campos: [
      { campo: 'nome', rotulo: 'Nome', obrigatorio: true, max: 80, exemplo: 'Distribuidora Silva' },
      { campo: 'telefone', rotulo: 'Telefone', tipo: 'telefone', exemplo: '11 3333-4444' },
      { campo: 'documento', rotulo: 'CNPJ', tipo: 'documento', exemplo: '11.222.333/0001-81' },
      { campo: 'observacao', rotulo: 'Observação', max: 200, exemplo: 'entrega às terças' },
      { campo: 'endereco', rotulo: 'Endereço', max: 200, largo: true, exemplo: 'Av. Brasil, 1500, galpão 2 — Distrito Industrial' },
      { campo: 'cidade', rotulo: 'Cidade', tipo: 'cidade', max: 80, exemplo: 'Comece a digitar: Uberl…',
        dica: 'Escolha na lista. O estado se preenche sozinho.' },
      { campo: 'uf', rotulo: 'Estado', tipo: 'uf' },
    ],
  },
  produtos: {
    tabela: 'produto', titulo: 'produto', limite: 'produtos',
    campos: [
      { campo: 'nome', rotulo: 'Nome', obrigatorio: true, max: 80, exemplo: 'Camiseta preta M' },
      { campo: 'preco', rotulo: 'Preço de venda', obrigatorio: true, tipo: 'dinheiro', exemplo: '49,90' },
      { campo: 'custo', rotulo: 'Custo', obrigatorio: true, tipo: 'dinheiro', exemplo: '22,00',
        dica: 'Quanto você paga por um. Sem ele não dá para saber a margem. Zero vale.' },
      { campo: 'estoque', rotulo: 'Quantidade', tipo: 'quantidade', exemplo: '30',
        dica: 'Opcional. Produto novo: é o estoque inicial. Produto que já existe: é SOMADO ao estoque.' },
      { campo: 'estoque_minimo', rotulo: 'Estoque mínimo', tipo: 'quantidade', exemplo: '5',
        dica: 'Abaixo disto o painel avisa para repor.' },
      { campo: 'codigo_barras', rotulo: 'Código de barras', tipo: 'gtin', max: 14, exemplo: '7891234567895',
        dica: 'Opcional. Os números embaixo das barras (EAN). Com ele, o leitor do PDV acha o produto num bipe.' },
    ],
  },
};

/** GTIN/EAN (8, 12, 13 ou 14 dígitos) com o dígito verificador certo — leitura ou digitação errada não passa. */
export function gtinValido(texto) {
  const d = String(texto ?? '').replace(/\D/g, '');
  if (![8, 12, 13, 14].includes(d.length)) return false;
  const corpo = d.slice(0, -1).split('').reverse().map(Number);
  const soma = corpo.reduce((s, n, i) => s + n * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (soma % 10)) % 10 === Number(d.at(-1));
}

/** Grava o código de barras do produto; repetido em outro produto vira erro legível. */
export async function gravaCodigoDeBarras(c, casaId, produtoId, codigo) {
  if (!codigo) return null;
  const outro = (await c.query('SELECT nome FROM produto WHERE casa_id = $1 AND codigo_barras = $2 AND id <> $3', [casaId, codigo, produtoId])).rows[0];
  if (outro) return `O código de barras ${codigo} já está no produto "${outro.nome}".`;
  await c.query('UPDATE produto SET codigo_barras = $3 WHERE id = $1 AND casa_id = $2', [produtoId, casaId, codigo]);
  return null;
}


const cent = (v) => Math.round(Number(v) * 100) / 100;

/**
 * Valida o que veio do formulário. Devolve `{ ok, dados }` ou `{ ok: false, erros }`
 * — TODOS os erros de uma vez, para a pessoa não consertar um campo, mandar,
 * e só então descobrir o próximo.
 */
export function validaCadastro(qual, entrada) {
  const f = FORMULARIOS[qual];
  if (!f) return { ok: false, erros: { _: 'tipo desconhecido' } };
  const dados = {}; const erros = {};
  for (const c of f.campos) {
    const bruto = String(entrada?.[c.campo] ?? '').replace(/\s+/g, ' ').trim();
    if (!bruto) {
      if (c.obrigatorio) erros[c.campo] = `${c.rotulo} é obrigatório.`;
      else dados[c.campo] = null;
      continue;
    }
    if (c.tipo === 'telefone') {
      const n = paraWhats(bruto);
      if (!n) erros[c.campo] = 'Número não reconhecido. Mande com DDD: 11 99999-8888.';
      else dados[c.campo] = n;
    } else if (c.tipo === 'documento') {
      if (!documentoValido(bruto)) erros[c.campo] = 'Não fecha como CPF nem como CNPJ. Confira os números.';
      else dados[c.campo] = bruto.replace(/\D/g, '');
    } else if (c.tipo === 'email') {
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(bruto)) erros[c.campo] = 'E-mail inválido. Ex.: cliente@email.com';
      else dados[c.campo] = bruto.toLowerCase().slice(0, 120);
    } else if (c.tipo === 'cep') {
      const d = bruto.replace(/\D/g, '');
      if (d.length !== 8) erros[c.campo] = 'CEP tem 8 números.';
      else dados[c.campo] = d;
    } else if (c.tipo === 'ie') {
      const t = bruto.toUpperCase();
      const d = t.replace(/\D/g, '');
      if (/^ISENT[OA]$/.test(t)) dados[c.campo] = 'ISENTO';
      else if (d.length < 2 || d.length > 14) erros[c.campo] = 'Só números (2 a 14), ou ISENTO.';
      else dados[c.campo] = d;
    } else if (c.tipo === 'gtin') {
      if (!gtinValido(bruto)) erros[c.campo] = 'Código de barras inválido. Confira os números (8, 12, 13 ou 14 dígitos).';
      else dados[c.campo] = bruto.replace(/\D/g, '');
    } else if (c.tipo === 'dinheiro' || c.tipo === 'quantidade') {
      const n = numeroDito(bruto);
      if (n === undefined || n === null) erros[c.campo] = `${c.rotulo} precisa ser um número. Ex.: ${c.exemplo}`;
      else if (n < 0) erros[c.campo] = `${c.rotulo} não pode ser negativo.`;
      else if (n > 10_000_000) erros[c.campo] = `${c.rotulo} alto demais.`;
      else dados[c.campo] = c.tipo === 'dinheiro' ? cent(n) : n;
    } else {
      dados[c.campo] = bruto.slice(0, c.max ?? 200);
    }
  }
  // cidade e estado se conferem juntos: o nome vira o oficial do IBGE e o
  // estado sai da cidade quando ela só existe em um
  if (f.campos.some((c) => c.tipo === 'cidade')) {
    const r = confereCidade(dados.cidade, dados.uf);
    if (r.erro) erros[r.erro.campo] ??= r.erro.texto;
    else { dados.cidade = r.cidade; dados.uf = r.uf; }
  }
  return Object.keys(erros).length ? { ok: false, erros } : { ok: true, dados };
}

/**
 * Cliente ou fornecedor. Quem já existe (mesmo nome, sem acento e sem caixa —
 * a mesma regra do chat) é ATUALIZADO com o que veio, nunca duplicado.
 */
export async function cadastraPessoa(casaId, qual, dados, { limite = Infinity, jaTem = 0 } = {}) {
  const f = FORMULARIOS[qual];
  const ja = (await consulta(
    `SELECT id, nome FROM ${tabelaSegura(f.tabela)} WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')}
     ORDER BY criado_em LIMIT 1`, [casaId, dados.nome])).rows[0];
  if (!ja && jaTem >= limite) return { cheio: true, nome: dados.nome };

  // um WhatsApp é de um cliente só: se já é de outro, nada é gravado
  if (qual === 'clientes' && dados.telefone) {
    const dono = await clienteComTelefone(casaId, dados.telefone, ja?.id ?? null);
    if (dono) return { telefoneDe: dono.nome, nome: dados.nome };
  }

  if (!ja) await cadastraNome(casaId, f.tabela, dados.nome);
  const campos = ['telefone', 'documento', 'observacao', 'endereco', 'cidade', 'uf'].filter((k) => dados[k] !== null && dados[k] !== undefined);
  if (campos.length) {
    await consulta(
      `UPDATE ${tabelaSegura(f.tabela)} SET ${campos.map((k, i) => `${k} = $${i + 3}`).join(', ')}
        WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')}`,
      [casaId, dados.nome, ...campos.map((k) => dados[k])]);
  }
  const id = ja?.id ?? (await consulta(
    `SELECT id FROM ${tabelaSegura(f.tabela)} WHERE casa_id = $1 AND ${semAcentoSql('nome')} = ${semAcentoSql('$2')} ORDER BY criado_em LIMIT 1`,
    [casaId, dados.nome])).rows[0]?.id;
  return { novo: !ja, nome: ja?.nome ?? dados.nome, id };
}

// ------------------------------------------------------- ficha do cliente

const COLUNAS_CLIENTE = ['nome', 'telefone', 'documento', 'observacao', 'endereco', 'cidade', 'uf', 'numero', 'bairro', 'complemento', 'cep', 'email', 'inscricao_estadual'];

/** Os dados do cliente, para a ficha. null se não for desta empresa. */
export async function clienteDaCasa(casaId, id) {
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) return null;
  const r = await consulta(
    `SELECT id, ${COLUNAS_CLIENTE.join(', ')}, criado_em::date::text AS desde FROM cliente WHERE casa_id = $1 AND id = $2`,
    [casaId, id]);
  return r.rows[0] ?? null;
}

/** Os valores para mostrar no formulário: telefone e documento formatados. */
export function valoresDoCliente(c) {
  return {
    nome: c.nome ?? '',
    telefone: c.telefone ? bonito(c.telefone) : '',
    documento: c.documento ? documentoBonito(c.documento) : '',
    observacao: c.observacao ?? '',
    endereco: c.endereco ?? '',
    cidade: c.cidade ?? '',
    uf: c.uf ?? '',
    numero: c.numero ?? '',
    bairro: c.bairro ?? '',
    complemento: c.complemento ?? '',
    cep: c.cep ? `${c.cep.slice(0, 5)}-${c.cep.slice(5)}` : '',
    email: c.email ?? '',
    inscricao_estadual: c.inscricao_estadual ?? '',
  };
}

/**
 * Atualiza o cliente pela ficha. Os dados já vêm de `validaCadastro`. Campo
 * vazio APAGA (é a ficha inteira na tela, então vazio é escolha). Devolve
 * `{ ok }` ou `{ erros }` — nome de outro cliente e WhatsApp de outro
 * cliente são recusados, com o nome de quem já usa.
 */
export async function atualizaCliente(casaId, id, dados) {
  const mesmoNome = (await consulta(
    `SELECT nome FROM cliente WHERE casa_id = $1 AND id <> $2 AND ${semAcentoSql('nome')} = ${semAcentoSql('$3')} LIMIT 1`,
    [casaId, id, dados.nome])).rows[0];
  const erros = {};
  if (mesmoNome) erros.nome = `Já existe outro cliente chamado ${mesmoNome.nome}. Use um nome que diferencie os dois (ex.: sobrenome).`;
  const dono = dados.telefone ? await clienteComTelefone(casaId, dados.telefone, id) : null;
  if (dono) erros.telefone = `Esse WhatsApp já é do cliente ${dono.nome}. Cada WhatsApp pode ser de um cliente só.`;
  if (Object.keys(erros).length) return { erros };
  await consulta(
    `UPDATE cliente SET ${COLUNAS_CLIENTE.map((k, i) => `${k} = $${i + 3}`).join(', ')} WHERE casa_id = $1 AND id = $2`,
    [casaId, id, ...COLUNAS_CLIENTE.map((k) => dados[k] ?? null)]);
  return { ok: true };
}

/** O produto que o nome digitado já é, pela regra do chat ("camisetas" = "camiseta"). */
export async function produtoExistente(casaId, nome) {
  const p = await achaProduto(casaId, nome);
  if (!p) return null;
  const r = (await consulta(
    'SELECT id, nome, tipo, preco, custo, estoque, estoque_minimo FROM produto WHERE id = $1', [p.id])).rows[0];
  return r ? {
    id: r.id, nome: r.nome, tipo: r.tipo, preco: cent(r.preco), custo: cent(r.custo),
    estoque: Number(r.estoque ?? 0), minimo: r.estoque_minimo === null ? null : Number(r.estoque_minimo),
  } : null;
}

/** Produto novo: cadastro + estoque inicial como BALANÇO (é assim que todo ERP começa). */
export async function criaProduto(casaId, dados) {
  return transacao(async (c) => {
    const r = await cadastraProduto(casaId,
      { nome: dados.nome, preco: dados.preco, custo: dados.custo, minimo: dados.estoque_minimo }, c);
    if (dados.estoque !== null && dados.estoque !== undefined && r.produto.tipo === 'produto') {
      await contagemDeEstoque(casaId, { produto: r.produto.nome, quantidade: dados.estoque, motivo: 'estoque inicial' }, c);
    }
    const erroCb = await gravaCodigoDeBarras(c, casaId, r.produto.id, dados.codigo_barras);
    if (erroCb) throw Object.assign(new Error(erroCb), { codigoDeBarras: erroCb });
    return { novo: r.novo, produto: r.produto };
  });
}

/**
 * O que a conferência vai mostrar: o antes e o depois de cada coisa, e — se
 * veio quantidade — quanto fica o estoque SOMANDO. Nunca reduz: `menor` só
 * serve para a tela perguntar com mais cuidado, porque número menor que o
 * saldo é o sinal de que a pessoa talvez ache que está informando o total.
 */
export function comparaProduto(existente, dados) {
  const muda = (campo, antes, depois) => (depois === null || depois === undefined || cent(depois) === cent(antes ?? 0)
    ? null : { campo, antes, depois });
  const mudancas = [
    muda('preco', existente.preco, dados.preco),
    muda('custo', existente.custo, dados.custo),
    dados.estoque_minimo !== null && dados.estoque_minimo !== undefined && dados.estoque_minimo !== existente.minimo
      ? { campo: 'estoque_minimo', antes: existente.minimo, depois: dados.estoque_minimo } : null,
  ].filter(Boolean);
  const qtd = dados.estoque;
  const temQuantidade = qtd !== null && qtd !== undefined && qtd > 0 && existente.tipo === 'produto';
  return {
    mudancas,
    temQuantidade,
    quantidade: temQuantidade ? qtd : null,
    fica: temQuantidade ? existente.estoque + qtd : existente.estoque,
    menor: temQuantidade && qtd < existente.estoque,
  };
}

/**
 * Aplica a conferência. Tudo numa transação: preço, custo, mínimo e a entrada
 * de estoque entram juntos ou nada entra.
 *
 * `adicionar`: true soma a quantidade como ENTRADA (mercadoria que chegou);
 * false não mexe no estoque. Não existe terceira opção — pelo cadastro o saldo
 * nunca diminui.
 */
export async function concilia(casaId, produtoId, dados, { adicionar = null } = {}) {
  return transacao(async (c) => {
    const atual = (await c.query(
      'SELECT id, nome, tipo, estoque FROM produto WHERE id = $1 AND casa_id = $2 FOR UPDATE', [produtoId, casaId])).rows[0];
    if (!atual) return { erro: 'o produto não existe mais' };
    const qtd = dados.estoque;
    const temQtd = qtd !== null && qtd !== undefined && qtd > 0 && atual.tipo === 'produto';
    if (temQtd && adicionar !== true && adicionar !== false) {
      return { erro: 'Diga se as unidades devem ser somadas ao estoque ou não.' };
    }
    const antes = Number(atual.estoque ?? 0);
    await cadastraProduto(casaId,
      { nome: atual.nome, preco: dados.preco, custo: dados.custo, minimo: dados.estoque_minimo }, c);
    const erroCb = await gravaCodigoDeBarras(c, casaId, atual.id, dados.codigo_barras);
    if (erroCb) throw Object.assign(new Error(erroCb), { codigoDeBarras: erroCb });
    let depois = antes;
    if (temQtd && adicionar) {
      const r = await entradaDeEstoque(casaId, { produto: atual.nome, quantidade: qtd, motivo: 'chegou mercadoria (cadastro)' }, c);
      depois = r.produto.estoque;
    }
    return { nome: atual.nome, antes, depois, adicionou: temQtd && adicionar ? qtd : 0 };
  });
}

/** Para a tela e para o chat: "(11) 99999-8888", "11.222.333/0001-81". */
export function mostraCampo(campo, valor) {
  if (valor === null || valor === undefined || valor === '') return '—';
  if (campo === 'telefone') return bonito(valor) ?? valor;
  if (campo === 'documento') return documentoBonito(valor);
  if (campo === 'preco' || campo === 'custo') return `R$ ${Number(valor).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  return String(valor);
}
