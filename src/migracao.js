/**
 * Migração em um clique: a planilha exportada do sistema antigo (Bling,
 * MarketUP, GestãoClick ou uma planilha qualquer) entra no Zappy Core sem o
 * dono ter de arrumar coluna nenhuma.
 *
 * O caminho:
 *   1. `leMigracao` olha os títulos das colunas e descobre de que sistema e de
 *      que tipo é o arquivo (clientes, fornecedores, produtos, contas a
 *      receber, contas a pagar). O dono pode corrigir, mas não precisa;
 *   2. traduz as colunas daquele sistema para as do Zappy. Cadastros viram o
 *      mesmo texto que o importador de sempre lê (importar.js) — a validação
 *      de CPF, cidade, código de barras e a linha de exemplo são as mesmas,
 *      de propósito: importar por um lado e migrar pelo outro não podem dar
 *      resultados diferentes;
 *   3. `previaDaMigracao` diz, linha a linha, o que VAI acontecer (entra,
 *      atualiza quem, ou fica de fora e por quê), sem gravar nada;
 *   4. `gravaMigracao` grava tudo numa transação e devolve o relatório: o que
 *      entrou, o que foi atualizado e o que ficou de fora.
 *
 * Cliente e fornecedor casam por CPF/CNPJ, telefone e só então nome
 * (casar.js). Contas entram só as EM ABERTO (o saldo que falta); conta paga ou
 * cancelada fica de fora, porque o caixa do passado não é do Zappy.
 *
 * De onde vieram os títulos das colunas (pesquisa de 13/10/2026):
 *   · Bling, contas a receber/pagar — o modelo oficial (ajuda.bling.com.br,
 *     "Cadastrar novas Contas a Receber/Pagar via planilha"): ID, Cliente,
 *     Data de Emissão, Data de Vencimento, Data de Liquidação, Valor do
 *     Documento, Valor Pago, Situação, Nº Documento, Nº no Banco, Categoria,
 *     Histórico, Portador, Vencimento Original, Forma de pagamento,
 *     Competência, CNPJ;
 *   · Bling, produtos — a exportação de Cadastros > Produtos (ID, Código,
 *     Descrição, Unidade, NCM, Origem, Preço, …, Situação, Estoque (coluna K,
 *     confirmada na ajuda), Preço de custo, …, GTIN/EAN);
 *   · Bling, contatos — a exportação de Cadastros > Contatos (Nome, Fantasia,
 *     Endereço, Número, Complemento, Bairro, CEP, Cidade/Município, Estado/UF,
 *     Fone, Celular, E-mail, Tipo pessoa, CNPJ / CPF, IE / RG, Situação);
 *   · MarketUP, produtos — o modelo oficial de 54 colunas
 *     (suporte.marketup.com, "Importe uma planilha de produtos"): CÓDIGO DE
 *     BARRAS, DESCRIÇÃO, PREÇO DE CUSTO, PREÇO VENDA VAREJO, ESTOQUE MÍNIMO,
 *     QUANTIDADE EM ESTOQUE, CÓDIGO INTERNO, ATIVO…;
 *   · MarketUP, clientes, e GestãoClick: os títulos não estão publicados (só
 *     no modelo baixado de dentro do sistema). O mapa usa os nomes dos campos
 *     da API do GestãoClick (nome, tipo_pessoa, cpf/cnpj, valor_custo,
 *     valor_venda, codigo_interno, plano de contas) e os da tela do MarketUP;
 *     o que não casar cai na planilha genérica, que aceita os nomes mais
 *     comuns. Confirmar com um arquivo real de cada um antes de anunciar.
 */
import { transacao } from './banco.js';
import { MODELOS, leCsv, importa, separadorDe, campos, linhasDe, chave, numeroDito } from './importar.js';
import { casaCadastro } from './casar.js';
import { achaProduto } from './estoque.js';
import { cifra } from './cifra.js';
import { documentoValido } from './empresa.js';

export const SISTEMAS = { bling: 'Bling', marketup: 'MarketUP', gestaoclick: 'GestãoClick', generica: 'Planilha genérica' };
export const TIPOS = {
  clientes: 'Clientes', fornecedores: 'Fornecedores', produtos: 'Produtos e estoque',
  receber: 'Contas a receber em aberto', pagar: 'Contas a pagar em aberto',
};

// ------------------------------------------------------------------ os mapas

// Os campos do Zappy e, para cada sistema, os títulos que o arquivo dele usa.
// `marca` são títulos que SÓ aquele sistema usa: é por eles que se descobre de
// onde veio o arquivo. A comparação é sem acento, sem caixa e sem pontuação.
const CADASTRO = (extra = {}) => ({
  nome: ['Nome', 'Razão social', 'Nome / Razão social', 'Nome/Razão social', 'Nome completo', 'Cliente', 'Fornecedor', 'Contato'],
  fantasia: ['Fantasia', 'Nome fantasia'],
  documento: ['CPF ou CNPJ', 'CPF/CNPJ', 'CNPJ/CPF', 'CNPJ / CPF', 'CPF', 'CNPJ', 'Documento'],
  celular: ['Celular', 'WhatsApp', 'Telefone celular'],
  telefone: ['Telefone', 'Fone', 'Telefone fixo', 'Telefone 1'],
  endereco: ['Endereço', 'Logradouro', 'Rua'],
  numero: ['Número', 'Nº', 'Numero do endereço'],
  complemento: ['Complemento'],
  bairro: ['Bairro'],
  cidade: ['Cidade', 'Município', 'Municipio'],
  uf: ['Estado', 'UF'],
  observacao: ['Observação', 'Observações', 'Obs'],
  papel: ['Tipo contato', 'Tipos de contato', 'Tipo de contato', 'Tipo do contato'],
  situacao: ['Situação', 'Ativo', 'Status'],
  ...extra,
});
const PRODUTO = (extra = {}) => ({
  nome: ['Nome', 'Descrição', 'Produto', 'Nome do produto', 'Descrição do produto'],
  preco: ['Preço de venda', 'Preço', 'Valor de venda', 'Preço venda varejo', 'Preço venda', 'Valor unitário'],
  custo: ['Custo', 'Preço de custo', 'Valor de custo', 'Custo unitário'],
  estoque: ['Estoque inicial', 'Estoque', 'Estoque atual', 'Quantidade em estoque', 'Saldo', 'Quantidade', 'Qtd'],
  estoque_minimo: ['Estoque mínimo', 'Estoque minimo', 'Mínimo'],
  codigo_barras: ['Código de barras', 'GTIN/EAN', 'GTIN', 'EAN', 'Código EAN', 'Cód. barras'],
  situacao: ['Situação', 'Ativo', 'Status'],
  ...extra,
});
const CONTA = (extra = {}) => ({
  pessoa: ['Cliente', 'Fornecedor', 'Contato', 'Nome', 'Pagador', 'Favorecido', 'Nome do cliente', 'Nome do fornecedor'],
  documento: ['CNPJ', 'CPF/CNPJ', 'CNPJ/CPF', 'CPF ou CNPJ', 'Documento do cliente'],
  emissao: ['Data de emissão', 'Emissão', 'Data de competência', 'Data'],
  vencimento: ['Data de vencimento', 'Vencimento', 'Data vencimento'],
  valor: ['Valor do documento', 'Valor', 'Valor total', 'Valor original'],
  pago: ['Valor pago', 'Valor recebido', 'Pago', 'Recebido'],
  situacao: ['Situação', 'Status'],
  descricao: ['Histórico', 'Descrição', 'Observação', 'Referência'],
  numero: ['Nº documento', 'Número do documento', 'Documento', 'Nº'],
  categoria: ['Categoria', 'Plano de contas', 'Conta'],
  ...extra,
});

const MAPAS = [
  { sistema: 'bling', tipo: 'contatos', marca: ['CNPJ / CPF', 'IE / RG', 'Tipo pessoa', 'IE isento', 'Fantasia', 'Web Site'], campos: CADASTRO() },
  { sistema: 'bling', tipo: 'produtos', marca: ['GTIN/EAN', 'Preço de custo', 'Valor IPI fixo', 'Cód no fornecedor', 'Peso líquido (Kg)', 'Origem'], campos: PRODUTO({ nome: ['Descrição'] }) },
  { sistema: 'bling', tipo: 'contas', marca: ['Valor do Documento', 'Data de Liquidação', 'Nº no Banco', 'Portador', 'Vencimento Original', 'Histórico'], campos: CONTA() },
  { sistema: 'marketup', tipo: 'produtos', marca: ['Preço venda varejo', 'Quantidade em estoque', 'Movimenta estoque', 'Código balança', 'Preço venda atacado', 'Categoria PDV'], campos: PRODUTO({ nome: ['Descrição'] }) },
  { sistema: 'marketup', tipo: 'contatos', marca: ['Nome/Razão social', 'Apelido/Nome fantasia', 'Data de nascimento/Fundação', 'Inscrição estadual/RG'], campos: CADASTRO({ fantasia: ['Apelido/Nome fantasia', 'Nome fantasia'] }) },
  { sistema: 'gestaoclick', tipo: 'produtos', marca: ['Valor de custo', 'Valor de venda', 'Código interno', 'Possui variação', 'Movimenta estoque'], campos: PRODUTO() },
  { sistema: 'gestaoclick', tipo: 'contatos', marca: ['Tipo de pessoa', 'Razão social', 'Inscrição municipal', 'Data de nascimento', 'Responsável'], campos: CADASTRO() },
  { sistema: 'gestaoclick', tipo: 'contas', marca: ['Plano de contas', 'Forma de pagamento', 'Centro de custo', 'Data de confirmação'], campos: CONTA() },
  // a genérica: os títulos do modelo do Zappy e os mais comuns
  { sistema: 'generica', tipo: 'contatos', marca: [], campos: CADASTRO() },
  { sistema: 'generica', tipo: 'produtos', marca: [], campos: PRODUTO() },
  { sistema: 'generica', tipo: 'contas', marca: [], campos: CONTA() },
];

// o que diz que um arquivo é de produtos ou de contas (sem isto, todo arquivo com "Nome" pareceria de clientes)
const SINAL = {
  produtos: ['preco', 'precodevenda', 'precodecusto', 'custo', 'estoque', 'quantidadeemestoque', 'gtinean', 'valordevenda', 'valordecusto', 'precovendavarejo', 'estoqueinicial', 'estoqueatual'],
  contas: ['datadevencimento', 'vencimento', 'valordodocumento', 'valorpago', 'datavencimento'],
};

const k = (t) => chave(t);

/** O índice de cada campo dentro do cabeçalho, pela ordem de preferência dos títulos. */
function posicoes(cab, mapaDeCampos) {
  const onde = {};
  const usados = new Set();
  for (const [campo, titulos] of Object.entries(mapaDeCampos)) {
    for (const t of titulos) {
      const i = cab.findIndex((c, j) => c === k(t) && !usados.has(j));
      if (i >= 0) { onde[campo] = i; usados.add(i); break; }
    }
  }
  return onde;
}

/**
 * De que sistema e de que tipo é o arquivo, pelos títulos. Devolve
 * { sistema, tipo } (tipo = 'contatos' | 'produtos' | 'contas') ou null.
 */
export function detecta(cabecalho) {
  const cab = cabecalho.map(k);
  const tem = (lista) => lista.filter((t) => cab.includes(k(t))).length;
  const familia = cab.some((c) => SINAL.contas.includes(c)) ? 'contas' : cab.some((c) => SINAL.produtos.includes(c)) ? 'produtos' : 'contatos';
  let melhor = null;
  for (const m of MAPAS) {
    if (m.tipo !== familia) continue;
    const onde = posicoes(cab, m.campos);
    const nome = familia === 'contas' ? onde.valor !== undefined && onde.vencimento !== undefined : onde.nome !== undefined;
    if (!nome) continue;
    // a marca pesa mais que os campos: 'Descrição' existe em todo lugar, 'GTIN/EAN' só no Bling
    const nota = tem(m.marca) * 10 + Object.keys(onde).length;
    const precisa = m.sistema === 'generica' ? 0 : 2;   // um título só não é prova de sistema
    if (tem(m.marca) < precisa) continue;
    if (!melhor || nota > melhor.nota) melhor = { sistema: m.sistema, tipo: familia, nota };
  }
  return melhor ? { sistema: melhor.sistema, tipo: melhor.tipo } : null;
}

// ------------------------------------------------------------------ leitura

/** "31/12/2026", "31/12/26", "2026-12-31" → "2026-12-31"; ruim → null. */
export function dataDita(t) {
  const s = String(t ?? '').trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  let a, mes, d;
  if (m) [, a, mes, d] = m;
  else {
    m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
    if (!m) return null;
    [, d, mes, a] = m;
    if (a.length === 2) a = `20${a}`;
  }
  const iso = `${a}-${String(mes).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  const dt = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== iso ? null : iso;
}

const INATIVO = /^(inativ|exclu|desativ|nao|não|false|0$|sem movimento)/i;
const FECHADA = /(pago|paga|liquidad|quitad|recebid|baixad|cancelad|estornad|conciliad)/i;

/** O texto da linha, no formato CSV com `;`, para o importador de sempre. */
const celula = (v) => { const s = String(v ?? ''); return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };

/**
 * A categoria do Zappy para a conta, pelo nome da categoria no sistema antigo.
 * Na dúvida, "Outros": o contador ajusta depois, e errar para um lado
 * específico seria pior.
 */
export function categoriaDaConta(tipo, texto) {
  if (tipo === 'receber') return 'venda';
  const t = chave(texto);
  const regras = [
    [/aluguel|condominio|energia|luz|agua|internet|telefone/, 'estrutura'],
    [/imposto|das|simples|iss|icms|taxa(s)?municipa|tributo/, 'impostos'],
    [/salario|folha|pessoal|funcionario|inss|fgts|vale/, 'pessoal_neg'],
    [/fornecedor|mercadoria|compra|estoque|insumo|materia/, 'mercadoria'],
    [/frete|transporte|combustivel|entrega/, 'transporte_neg'],
    [/marketing|anuncio|propaganda|publicidade/, 'marketing'],
    [/tarifa|juros|banco|bancaria/, 'juros_tarifas'],
    [/cartao|maquininha|adquirente/, 'taxas_cartao'],
    [/prolabore|retirada/, 'prolabore'],
  ];
  return regras.find(([r]) => r.test(t))?.[1] ?? 'outros_neg';
}

/**
 * Lê o arquivo. `sistema` e `tipo` podem vir do formulário ('auto' ou vazio:
 * descobre sozinho). Devolve
 *   { sistema, tipo, qual, linhas, recusadas, avisos, ignoradas }
 * em que `qual` é o MODELO do importador (clientes, fornecedores, produtos)
 * ou 'contas'; ou { erro }.
 */
export function leMigracao(texto, { sistema = 'auto', tipo = 'auto' } = {}) {
  const cru = String(texto ?? '').replace(/^﻿/, '');
  const todas = linhasDe(cru);
  // a planilha pode ter título e linhas em branco antes dos cabeçalhos: o cabeçalho é a 1ª linha que casa
  let ini = -1, det = null, sep = ';';
  for (let i = 0; i < Math.min(todas.length, 15); i++) {
    if (!todas[i].trim()) continue;
    sep = separadorDe(todas[i]);
    const cab = campos(todas[i], sep);
    const d = detecta(cab);
    if (d) { ini = i; det = d; break; }
  }
  if (ini < 0) return { erro: 'não reconheci as colunas. A planilha precisa ter uma linha de títulos, como "Nome", "CPF/CNPJ", "Preço" ou "Vencimento" e "Valor".' };
  const cab = campos(todas[ini], sep).map(k);
  const sis = SISTEMAS[sistema] && sistema !== 'auto' ? sistema : det.sistema;
  const familia = ['receber', 'pagar'].includes(tipo) ? 'contas' : tipo === 'produtos' ? 'produtos' : ['clientes', 'fornecedores'].includes(tipo) ? 'contatos' : det.tipo;
  const mapa = MAPAS.find((m) => m.sistema === sis && m.tipo === familia) ?? MAPAS.find((m) => m.sistema === 'generica' && m.tipo === familia);
  const onde = posicoes(cab, mapa.campos);
  const corpo = todas.slice(ini + 1).map((l, j) => ({ l, n: ini + j + 2 })).filter((x) => x.l.trim() !== '');
  if (corpo.length > 2000) return { erro: `planilha grande demais: ${corpo.length} linhas (máximo 2000). Divida em partes.` };
  const val = (c, campo) => (onde[campo] === undefined ? '' : String(c[onde[campo]] ?? '').replace(/\s+/g, ' ').trim());
  const ignoradas = [];

  if (familia === 'contas') {
    // receber ou pagar: o formulário diz; senão, a coluna "Fornecedor" diz que é a pagar
    // (o modelo do Bling chama de "Cliente" a pessoa das duas: ali não dá para adivinhar)
    const tipoConta = ['receber', 'pagar'].includes(tipo) ? tipo
      : cab.includes('fornecedor') || cab.includes('favorecido') ? 'pagar'
        : sis !== 'bling' && (cab.includes('cliente') || cab.includes('pagador')) ? 'receber' : null;
    if (!tipoConta) return { erro: 'não deu para saber se são contas a receber ou a pagar. Escolha no campo "O que tem no arquivo".', sistema: sis };
    const linhas = []; const recusadas = [];
    for (const { l, n } of corpo) {
      const c = campos(l, sep);
      const situacao = val(c, 'situacao');
      const valor = numeroDito(val(c, 'valor'));
      const pago = numeroDito(val(c, 'pago')) ?? 0;
      const vencimento = dataDita(val(c, 'vencimento'));
      if (valor === undefined || valor === null || !(valor > 0)) { recusadas.push({ linha: n, motivo: `valor "${val(c, 'valor')}" não é um número` }); continue; }
      if (!vencimento) { recusadas.push({ linha: n, motivo: `vencimento "${val(c, 'vencimento')}" não é uma data` }); continue; }
      const aberto = Math.round((valor - (pago > 0 ? pago : 0)) * 100) / 100;
      if (FECHADA.test(situacao) && !/aberto|parcial/i.test(situacao)) { ignoradas.push({ linha: n, motivo: `já ${situacao.toLowerCase()} — só entram contas em aberto` }); continue; }
      if (aberto <= 0) { ignoradas.push({ linha: n, motivo: 'já paga — só entram contas em aberto' }); continue; }
      let documento = val(c, 'documento').replace(/\D/g, '') || null;
      if (documento && !documentoValido(documento)) documento = null;
      linhas.push({
        linha: n, tipo: tipoConta, pessoa: val(c, 'pessoa').slice(0, 120) || null, documento,
        emissao: dataDita(val(c, 'emissao')), vencimento, valor: aberto, original: valor,
        descricao: [val(c, 'descricao'), val(c, 'numero') ? `doc. ${val(c, 'numero')}` : ''].filter(Boolean).join(' · ').slice(0, 200) || null,
        categoria: categoriaDaConta(tipoConta, val(c, 'categoria')),
      });
    }
    const total = linhas.length + recusadas.length;
    if (total && linhas.length + ignoradas.length < recusadas.length) {
      return { erro: `${recusadas.length} de ${total + ignoradas.length} linhas não foram entendidas — parece outro arquivo.`, recusadas: recusadas.slice(0, 10), sistema: sis };
    }
    return { sistema: sis, tipo: tipoConta, qual: 'contas', linhas, recusadas, avisos: [], ignoradas };
  }

  // cadastros: traduz para as colunas do modelo do Zappy e lê com o importador de sempre
  const qual = familia === 'produtos' ? 'produtos' : tipo === 'fornecedores' ? 'fornecedores' : 'clientes';
  const modelo = MODELOS[qual];
  const saida = [modelo.colunas.map((c) => celula(c.rotulo)).join(';')];
  const mapaLinhas = [];
  for (const { l, n } of corpo) {
    const c = campos(l, sep);
    const situacao = val(c, 'situacao');
    if (situacao && INATIVO.test(situacao)) { ignoradas.push({ linha: n, motivo: `inativo no sistema antigo (${situacao})` }); continue; }
    // o Bling exporta clientes e fornecedores juntos: a coluna "Tipo contato" separa
    const papel = chave(val(c, 'papel'));
    if (familia === 'contatos' && papel) {
      const quer = qual === 'fornecedores' ? 'fornecedor' : 'cliente';
      if (!papel.includes(quer) && /cliente|fornecedor|transportador|vendedor|funcionario/.test(papel)) {
        ignoradas.push({ linha: n, motivo: `é ${val(c, 'papel').toLowerCase()}, não ${quer}` });
        continue;
      }
    }
    const v = {};
    if (familia === 'produtos') {
      for (const campo of ['nome', 'preco', 'custo', 'estoque', 'estoque_minimo', 'codigo_barras']) v[campo] = val(c, campo);
    } else {
      v.nome = val(c, 'nome') || val(c, 'fantasia');
      v.telefone = val(c, 'celular') || val(c, 'telefone');
      v.documento = val(c, 'documento');
      v.endereco = [val(c, 'endereco'), val(c, 'numero'), val(c, 'complemento'), val(c, 'bairro')].filter(Boolean).join(', ');
      v.cidade = val(c, 'cidade');
      v.uf = val(c, 'uf');
      v.observacao = val(c, 'observacao');
    }
    saida.push(modelo.colunas.map((col) => celula(v[col.campo] ?? '')).join(';'));
    mapaLinhas.push(n);
  }
  if (saida.length === 1) return { sistema: sis, tipo: qual, qual, linhas: [], recusadas: [], avisos: [], ignoradas };
  const lido = leCsv(saida.join('\n'), qual);
  // o número da linha é o do arquivo original, não o do texto traduzido
  for (const x of [...(lido.linhas ?? []), ...(lido.recusadas ?? []), ...(lido.avisos ?? [])]) x.linha = mapaLinhas[x.linha - 2] ?? x.linha;
  if (lido.erro) return { erro: lido.erro, recusadas: lido.recusadas, sistema: sis };
  return { sistema: sis, tipo: qual, qual, linhas: lido.linhas, recusadas: lido.recusadas, avisos: lido.avisos, ignoradas };
}

/** O detector de cabeçalho para a planilha .xlsx (planilha.js): a linha que `detecta` reconhece. */
export const ehCabecalhoDeMigracao = (titulos) => !!detecta(titulos);

// ------------------------------------------------------------------ prévia e gravação

const TABELA = { clientes: 'cliente', fornecedores: 'fornecedor' };

/** Conta igual já em aberto (mesmo tipo, valor, vencimento e pessoa): migrar de novo não duplica. */
async function contaJaExiste(c, casaId, l, pessoaId) {
  const r = await c.query(
    `SELECT 1 FROM movimento WHERE casa_id = $1 AND tipo = $2 AND situacao = 'pendente' AND cancelado_em IS NULL
        AND valor = $3 AND data_caixa = $4 AND ${l.tipo === 'receber' ? 'cliente_id' : 'fornecedor_id'} IS NOT DISTINCT FROM $5 LIMIT 1`,
    [casaId, l.tipo === 'receber' ? 'entrada' : 'saida', l.valor, l.vencimento, pessoaId]);
  return r.rowCount > 0;
}

/** Linha a linha, o que vai acontecer — sem gravar nada. */
async function decide(c, casaId, lido) {
  const itens = [];
  if (lido.qual === 'contas') {
    const tabela = lido.tipo === 'receber' ? 'cliente' : 'fornecedor';
    for (const l of lido.linhas) {
      const quem = l.pessoa || l.documento ? await casaCadastro(c, tabela, casaId, { nome: l.pessoa ?? '', documento: l.documento }) : null;
      const pessoaId = quem?.achado?.id ?? null;
      if ((pessoaId || !l.pessoa) && await contaJaExiste(c, casaId, l, pessoaId)) {
        itens.push({ linha: l.linha, nome: l.pessoa ?? '—', acao: 'ignorado', motivo: 'essa conta já está no Zappy', l });
        continue;
      }
      itens.push({
        linha: l.linha, nome: l.pessoa ?? '(sem nome)', acao: 'novo', l, quem,
        motivo: !l.pessoa ? '' : quem?.achado ? `de ${quem.achado.nome} (achado pelo ${rotuloDoPor(quem.por)})` : `${tabela === 'cliente' ? 'cliente' : 'fornecedor'} novo: ${quem?.nomeLivre ?? l.pessoa}`,
      });
    }
    return itens;
  }
  for (const l of lido.linhas) {
    if (lido.qual === 'produtos') {
      const ja = await achaProduto(casaId, l.nome, c);
      itens.push({ linha: l.linha, nome: l.nome, acao: ja ? 'atualiza' : 'novo', motivo: ja ? `"${ja.nome}" (estoque fica ${Number(ja.estoque)})` : l.estoque ? `estoque inicial ${l.estoque}` : '', l });
      continue;
    }
    const r = await casaCadastro(c, TABELA[lido.qual], casaId, l);
    itens.push(r.achado
      ? { linha: l.linha, nome: l.nome, acao: 'atualiza', motivo: `"${r.achado.nome}", achado pelo ${rotuloDoPor(r.por)}`, l }
      : { linha: l.linha, nome: l.nome, acao: 'novo', motivo: r.homonimo ? `já há "${r.homonimo.nome}" com outro ${r.homonimo.motivo === 'documento' ? 'CPF/CNPJ' : 'telefone'}: entra como "${r.nomeLivre}"` : '', l });
  }
  return itens;
}
const rotuloDoPor = (por) => ({ documento: 'CPF/CNPJ', telefone: 'telefone', nome: 'nome' }[por] ?? por);

/** O resumo para a tela: o que entra, o que atualiza e o que fica de fora (com o porquê). */
function resumo(lido, itens) {
  const fora = [
    ...lido.recusadas.map((x) => ({ linha: x.linha, motivo: x.motivo })),
    ...lido.ignoradas,
    ...itens.filter((i) => i.acao === 'ignorado').map((i) => ({ linha: i.linha, motivo: `${i.nome}: ${i.motivo}` })),
  ].sort((a, b) => a.linha - b.linha);
  return {
    sistema: lido.sistema, tipo: lido.tipo, qual: lido.qual,
    novos: itens.filter((i) => i.acao === 'novo'), atualizados: itens.filter((i) => i.acao === 'atualiza'),
    ignorados: fora, avisos: lido.avisos,
    totalEmAberto: lido.qual === 'contas' ? Math.round(itens.filter((i) => i.acao === 'novo').reduce((s, i) => s + i.l.valor, 0) * 100) / 100 : null,
  };
}

/** A prévia: o que a gravação faria, sem gravar (a transação só lê). */
export async function previaDaMigracao(casaId, lido) {
  const itens = await transacao(async (c) => decide(c, casaId, lido));
  return resumo(lido, itens);
}

/**
 * Grava. Cadastros pelo importador de sempre (mesmo limite do plano, mesmo
 * estoque inicial como contagem); contas aqui, numa transação só.
 * Devolve o relatório com o que ENTROU de fato.
 */
export async function gravaMigracao(casaId, lido, { limite = Infinity, jaTem = 0, hoje } = {}) {
  if (lido.qual !== 'contas') {
    const itens = await transacao(async (c) => decide(c, casaId, lido));
    const r = await importa(casaId, lido.qual, lido.linhas, { limite, jaTem });
    const rel = resumo({ ...lido, avisos: [...lido.avisos, ...(r.avisos ?? [])] }, itens);
    // o que não coube no plano sai da lista de novos e vai para fora, com o porquê
    if (r.semVaga) {
      const sobra = rel.novos.splice(rel.novos.length - r.semVaga, r.semVaga);
      rel.ignorados.push(...sobra.map((i) => ({ linha: i.linha, motivo: `${i.nome}: o plano chegou ao limite de cadastros` })));
    }
    return { ...rel, gravado: { criados: r.criados, atualizados: r.atualizados, semVaga: r.semVaga } };
  }
  return transacao(async (c) => {
    const itens = await decide(c, casaId, lido);
    const tabela = lido.tipo === 'receber' ? 'cliente' : 'fornecedor';
    const carteira = (await c.query(`SELECT id FROM carteira WHERE casa_id = $1 AND bolso = 'negocio' ORDER BY (papel IS NOT NULL), nome LIMIT 1`, [casaId])).rows[0]?.id ?? null;
    let criadas = 0, pessoas = 0;
    for (const i of itens) {
      if (i.acao !== 'novo') continue;
      const l = i.l;
      // a pessoa: a achada, ou uma nova (já casada na decisão; refaz aqui, porque
      // uma linha anterior desta mesma planilha pode ter acabado de criá-la)
      let pessoaId = null;
      if (l.pessoa || l.documento) {
        const q = await casaCadastro(c, tabela, casaId, { nome: l.pessoa ?? '', documento: l.documento });
        if (q.achado) pessoaId = q.achado.id;
        else if (l.pessoa) {
          pessoaId = (await c.query(`INSERT INTO ${tabela} (casa_id, nome, documento) VALUES ($1, $2, $3) RETURNING id`, [casaId, q.nomeLivre, l.documento])).rows[0].id;
          pessoas++;
        }
      }
      if (await contaJaExiste(c, casaId, l, pessoaId)) { i.acao = 'ignorado'; i.motivo = 'repetida na planilha'; continue; }
      const desc = cifra(l.descricao ?? `migração ${SISTEMAS[lido.sistema]}`);
      await c.query(
        `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria,
                               ${tabela}_id, carteira_id, valor_baixado, descricao_cifrada, descricao_chave)
         VALUES ($1, $2, $3, $4, $5, 'pendente', 'negocio', $6, $7, $8, 0, $9, $10)`,
        // a data do fato: a emissão, se veio; senão hoje — ou o vencimento, se a conta já venceu
        [casaId, l.tipo === 'receber' ? 'entrada' : 'saida', l.valor,
          l.emissao && l.emissao <= l.vencimento ? l.emissao : hoje && hoje <= l.vencimento ? hoje : l.vencimento,
          l.vencimento, l.categoria, pessoaId, carteira, desc?.dado ?? null, desc?.versao ?? null]);
      criadas++;
    }
    return { ...resumo(lido, itens), gravado: { criadas, pessoas } };
  });
}
