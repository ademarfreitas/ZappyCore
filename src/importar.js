/**
 * Importar clientes, produtos e fornecedores de planilha.
 *
 * Um módulo só, sem tela e sem HTTP, porque os dois caminhos — o botão do site
 * e a planilha mandada no WhatsApp — têm que se comportar igual. Importação
 * que funciona de um jeito num lugar e de outro no outro vira dois bugs.
 *
 * CSV, não XLSX. O projeto não tem dependência de leitura de planilha e não
 * vale ganhar uma: o CSV com `;` e BOM já é o formato que o sistema EXPORTA, e
 * é o que o Excel brasileiro abre com dois cliques. Isso fecha o ciclo
 * exportar → editar → importar, e o template que se baixa é exatamente o que o
 * importador lê.
 *
 * Três regras que evitam o desastre clássico de importação:
 *
 *   1. IMPORTAR DUAS VEZES NÃO DUPLICA. Cliente e fornecedor casam por
 *      CPF/CNPJ, depois telefone, e só então pelo nome sem acento e sem caixa
 *      (casar.js) — o nome é a MESMA regra do `achaOuCria`, mas o mesmo nome
 *      com outro CPF ou outro telefone é outra pessoa e não se funde.
 *   2. ATUALIZAR NUNCA APAGA. Coluna vazia na planilha deixa o que já estava;
 *      só sobrescreve o que veio preenchido. Senão uma planilha sem a coluna
 *      de telefone zeraria o telefone de todo mundo.
 *   3. ARQUIVO MAJORITARIAMENTE RUIM É RECUSADO INTEIRO. Importar 3 de 200
 *      linhas é pior que não importar: o dono acha que funcionou.
 */
import { transacao } from './banco.js';
import { casaCadastro } from './casar.js';
import { paraWhats } from './telefone.js';
import { clienteComTelefone } from './registro.js';
import { achaProduto, cadastraProduto, contagemDeEstoque } from './estoque.js';
import { documentoValido } from './empresa.js';
import { confereCidade, siglaDoEstado } from './municipios.js';
// cadastro.js também importa daqui (numeroDito): o ciclo é seguro porque só
// se usa dentro de funções, depois de os dois módulos carregarem
import { gtinValido, gravaCodigoDeBarras } from './cadastro.js';

const LIMITE_LINHAS = 2000;
const MIN_APROVEITAMENTO = 0.5;   // menos que isto e o arquivo é outro

/**
 * O que cada aba importa. A ordem das colunas é a ordem do template baixado, e
 * o template é gerado DAQUI — muda a definição, muda o arquivo de exemplo.
 */
export const MODELOS = {
  clientes: {
    tabela: 'cliente',
    titulo: 'Clientes',
    colunas: [
      { campo: 'nome', rotulo: 'Nome', obrigatorio: true, exemplo: 'Maria Souza', largura: 28,
        ajuda: 'Nome do cliente. Se já existir um cliente com esse nome, ele é atualizado — não duplica.' },
      { campo: 'telefone', rotulo: 'WhatsApp', exemplo: '11 99999-8888', texto: true, largura: 17,
        ajuda: 'Com DDD. De outro país, comece com + e o código do país. É por ele que a cobrança abre na conversa do cliente. Cada WhatsApp pode ser de um cliente só.' },
      { campo: 'documento', rotulo: 'CPF ou CNPJ', exemplo: '529.982.247-25', texto: true, largura: 20,
        ajuda: 'Com ou sem pontos. Número que não fecha como CPF nem CNPJ fica em branco, com aviso.' },
      { campo: 'endereco', rotulo: 'Endereço', exemplo: 'Rua das Flores, 120 — Centro', largura: 32,
        ajuda: 'Rua, número, complemento e bairro, como quiser.' },
      { campo: 'cidade', rotulo: 'Cidade', exemplo: 'Uberlândia', largura: 20,
        ajuda: 'Nome da cidade. É conferido com a lista do IBGE e gravado com o nome oficial ("uberlandia" vira "Uberlândia").' },
      { campo: 'uf', rotulo: 'Estado', aliases: ['UF'], exemplo: 'MG', lista: 'estados', largura: 10,
        ajuda: 'A sigla (MG) ou o nome (Minas Gerais). EX para cliente fora do Brasil. Se a cidade só existe em um estado, pode deixar em branco.' },
      { campo: 'observacao', rotulo: 'Observação', exemplo: 'prefere Pix', largura: 26,
        ajuda: 'Qualquer anotação sobre o cliente.' },
    ],
  },
  fornecedores: {
    tabela: 'fornecedor',
    titulo: 'Fornecedores',
    colunas: [
      { campo: 'nome', rotulo: 'Nome', obrigatorio: true, exemplo: 'Distribuidora Silva', largura: 28,
        ajuda: 'Nome do fornecedor. Se já existir, é atualizado — não duplica.' },
      { campo: 'telefone', rotulo: 'Telefone', exemplo: '11 3333-4444', texto: true, largura: 17,
        ajuda: 'Com DDD. Fixo ou celular.' },
      { campo: 'documento', rotulo: 'CNPJ', exemplo: '11.222.333/0001-81', texto: true, largura: 20,
        ajuda: 'Com ou sem pontos. CPF também vale.' },
      { campo: 'endereco', rotulo: 'Endereço', exemplo: 'Av. Brasil, 1500 — Distrito Industrial', largura: 32,
        ajuda: 'Rua, número, complemento e bairro, como quiser.' },
      { campo: 'cidade', rotulo: 'Cidade', exemplo: 'Uberlândia', largura: 20,
        ajuda: 'Nome da cidade. É conferido com a lista do IBGE e gravado com o nome oficial ("uberlandia" vira "Uberlândia").' },
      { campo: 'uf', rotulo: 'Estado', aliases: ['UF'], exemplo: 'MG', lista: 'estados', largura: 10,
        ajuda: 'A sigla (MG) ou o nome (Minas Gerais). EX para fornecedor fora do Brasil. Se a cidade só existe em um estado, pode deixar em branco.' },
      { campo: 'observacao', rotulo: 'Observação', exemplo: 'entrega às terças', largura: 28,
        ajuda: 'Qualquer anotação: dia de entrega, prazo, contato.' },
    ],
  },
  produtos: {
    tabela: 'produto',
    titulo: 'Produtos',
    colunas: [
      { campo: 'nome', rotulo: 'Nome', obrigatorio: true, exemplo: 'Camiseta preta', largura: 28,
        ajuda: 'Nome do produto, como você fala no WhatsApp ("vendi 3 camisetas pretas"). Se já existir, é atualizado.' },
      { campo: 'preco', rotulo: 'Preço de venda', numero: true, dinheiro: true, exemplo: '49,90', largura: 16,
        ajuda: 'Preço de cada unidade. É ele que entra quando você manda "vendi 3" sem dizer o preço.' },
      { campo: 'custo', rotulo: 'Custo', numero: true, dinheiro: true, exemplo: '22,00', largura: 14,
        ajuda: 'Quanto você paga por unidade. Sem ele não dá para calcular margem e lucro. Zero vale.' },
      // 'Estoque inicial': só vale para produto NOVO. Produto que já existe não
      // tem o saldo mexido pela importação — senão uma planilha velha reduziria
      // o estoque calada. 'Estoque atual' continua aceito (modelos antigos).
      { campo: 'estoque', rotulo: 'Estoque inicial', aliases: ['Estoque atual', 'Estoque'], numero: true, exemplo: '30', largura: 15,
        ajuda: 'Quantas unidades você tem hoje. Só vale para produto NOVO: produto que já existe não tem o estoque mexido pela importação.' },
      { campo: 'estoque_minimo', rotulo: 'Estoque mínimo', numero: true, exemplo: '10', largura: 15,
        ajuda: 'Abaixo disto o painel avisa para repor.' },
      { campo: 'codigo_barras', rotulo: 'Código de barras', aliases: ['EAN', 'GTIN', 'Código EAN', 'Cód. barras'], exemplo: '7891000315507', largura: 18,
        ajuda: 'O número embaixo das barras (EAN/GTIN, 8 a 14 dígitos). É o que o leitor do PDV lê. Pode deixar em branco.' },
    ],
  },
};

// ------------------------------------------------------------------- leitura

/**
 * Separador do arquivo: ponto e vírgula (Excel brasileiro) ou vírgula (o resto
 * do mundo). Decide pela PRIMEIRA linha, contando fora do que está entre aspas
 * — "Silva, Maria" não pode fazer o arquivo virar separado por vírgula.
 */
export function separadorDe(primeira) {
  let pv = 0; let v = 0; let tab = 0; let dentro = false;
  for (const c of primeira) {
    if (c === '"') dentro = !dentro;
    else if (!dentro && c === ';') pv++;
    else if (!dentro && c === ',') v++;
    else if (!dentro && c === '\t') tab++;
  }
  // TAB é o que sai quando se copia células do Excel e cola: se tem, é ele
  if (tab && tab >= pv && tab >= v) return '\t';
  return pv >= v ? ';' : ',';
}

/** Uma linha de CSV em campos, respeitando aspas e aspas dobradas. */
export function campos(linha, sep) {
  const saida = []; let atual = ''; let dentro = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i];
    if (c === '"') {
      if (dentro && linha[i + 1] === '"') { atual += '"'; i++; } else dentro = !dentro;
    } else if (c === sep && !dentro) { saida.push(atual); atual = ''; } else atual += c;
  }
  saida.push(atual);
  return saida.map((x) => x.trim());
}

/** Quebra o texto em linhas, respeitando quebra dentro de aspas. */
export function linhasDe(texto) {
  const saida = []; let atual = ''; let dentro = false;
  for (let i = 0; i < texto.length; i++) {
    const c = texto[i];
    if (c === '"') { dentro = !dentro; atual += c; continue; }
    if (!dentro && (c === '\n' || c === '\r')) {
      if (c === '\r' && texto[i + 1] === '\n') i++;
      saida.push(atual); atual = '';
      continue;
    }
    atual += c;
  }
  if (atual) saida.push(atual);
  return saida;
}

const semAcento = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '');
export const chave = (t) => semAcento(t).toLowerCase().replace(/[^a-z0-9]/g, '');

/** "R$ 1.234,56" e "1234.56" viram 1234.56. Vazio vira null, não zero. */
export function numeroDito(t) {
  const s = String(t ?? '').replace(/\s|R\$| /gi, '').trim();
  if (!s) return null;
  // Com vírgula, a vírgula é o decimal e o ponto é milhar (formato brasileiro).
  // Sem vírgula, ponto em grupos de três é MILHAR, como no chat: "1.500" é mil
  // e quinhentos, não R$ 1,50 — ler errado aqui gravava dinheiro mil vezes
  // menor, calado. "1.5" (grupo que não é de três) continua sendo decimal.
  const milhar = /^-?[1-9]\d{0,2}(\.\d{3})+$/.test(s);
  // Com os dois separadores, o ÚLTIMO é o decimal: "1.234,50" (Brasil) ou
  // "1,234.50" (planilha exportada de um Excel em inglês).
  const americano = s.includes(',') && s.includes('.') && s.lastIndexOf('.') > s.lastIndexOf(',');
  const limpo = americano ? s.replace(/,/g, '')
    : s.includes(',') ? s.replace(/\./g, '').replace(',', '.')
      : milhar ? s.replace(/\./g, '') : s;
  const n = Number(limpo);
  return Number.isFinite(n) ? n : undefined;   // undefined = veio algo ilegível
}

/**
 * Lê o texto e devolve as linhas já casadas com as colunas do modelo.
 *
 * O cabeçalho é casado por APROXIMAÇÃO (sem acento, sem caixa, sem pontuação):
 * quem exporta do Excel manda "Preço de venda", "PRECO DE VENDA" ou
 * "preco_de_venda", e recusar por causa disso seria implicância.
 */
export function leCsv(texto, qual) {
  const modelo = MODELOS[qual];
  if (!modelo) return { erro: 'tipo desconhecido' };
  const cru = String(texto ?? '').replace(/^﻿/, '');
  const linhas = linhasDe(cru).filter((l) => l.trim() !== '');
  if (!linhas.length) return { erro: 'arquivo vazio' };
  if (linhas.length - 1 > LIMITE_LINHAS) return { erro: `planilha grande demais: ${linhas.length - 1} linhas (máximo ${LIMITE_LINHAS})` };

  const sep = separadorDe(linhas[0]);
  const cab = campos(linhas[0], sep).map(chave);
  // posição de cada campo do modelo dentro do arquivo
  const onde = {};
  for (const col of modelo.colunas) {
    const i = cab.findIndex((c) => c === chave(col.rotulo) || c === chave(col.campo)
      || (col.aliases ?? []).some((a) => chave(a) === c));
    if (i >= 0) onde[col.campo] = i;
  }
  if (onde.nome === undefined) {
    return { erro: `não achei a coluna "Nome" no cabeçalho. Baixe o modelo e use as mesmas colunas.` };
  }

  const boas = []; const recusadas = []; const avisos = [];
  const vistos = new Map();   // mesmo nome duas vezes no arquivo: vale a última linha
  for (let i = 1; i < linhas.length; i++) {
    const c = campos(linhas[i], sep);
    const item = {}; let problema = null;
    for (const col of modelo.colunas) {
      const bruto = onde[col.campo] === undefined ? '' : (c[onde[col.campo]] ?? '');
      if (col.numero) {
        const n = numeroDito(bruto);
        if (n === undefined) { problema = `"${col.rotulo}" não é um número: ${bruto}`; break; }
        if (n !== null && n < 0) { problema = `"${col.rotulo}" não pode ser negativo`; break; }
        item[col.campo] = n;
      } else {
        const t = String(bruto).replace(/\s+/g, ' ').trim().slice(0, 200);
        if (col.obrigatorio && !t) { problema = 'sem nome'; break; }
        item[col.campo] = t || null;
      }
    }
    if (problema) { recusadas.push({ linha: i + 1, motivo: problema }); continue; }

    // Campo com formato errado NÃO derruba a linha: o nome entra e o campo
    // fica em branco, com aviso. Recusar "Maria Souza" inteira por causa de um
    // telefone com dígito a menos seria punir o que estava certo.
    if (item.telefone && !paraWhats(item.telefone)) {
      avisos.push({ linha: i + 1, motivo: `telefone "${item.telefone}" não reconhecido — ficou em branco` });
      item.telefone = null;
    }
    if (item.documento && !documentoValido(item.documento)) {
      avisos.push({ linha: i + 1, motivo: `documento "${item.documento}" não fecha como CPF nem CNPJ — ficou em branco` });
      item.documento = null;
    } else if (item.documento) item.documento = item.documento.replace(/\D/g, '');
    if (item.codigo_barras) {
      // a planilha costuma trazer o EAN como número (7,89E+12) ou com espaços
      const cb = String(item.codigo_barras).replace(/\D/g, '');
      if (gtinValido(cb)) item.codigo_barras = cb;
      else {
        avisos.push({ linha: i + 1, motivo: `código de barras "${item.codigo_barras}" não confere (dígito verificador) — ficou em branco` });
        item.codigo_barras = null;
      }
    }

    // cidade e estado: o mesmo conferidor do formulário (nome oficial do IBGE).
    // Não fechou: a linha entra, cidade e estado ficam em branco, com aviso.
    if (('cidade' in item || 'uf' in item) && (item.cidade || item.uf)) {
      const r = confereCidade(item.cidade, siglaDoEstado(item.uf));
      if (r.erro) {
        avisos.push({ linha: i + 1, motivo: `${r.erro.texto.replace(/\.$/, '')} — cidade e estado ficaram em branco` });
        item.cidade = null; item.uf = null;
      } else { item.cidade = r.cidade; item.uf = r.uf; }
    }

    // A linha de exemplo do modelo, deixada como veio: é o erro mais comum de
    // quem importa pela primeira vez. Sem isto, "Maria Souza" do exemplo vira
    // cliente de verdade e aparece na carteira de cobrança.
    if (modelo.colunas.every((col) => {
      const v = item[col.campo];
      const e = col.numero ? numeroDito(col.exemplo) : col.exemplo;
      if (col.campo === 'documento') return String(v ?? '') === String(e).replace(/\D/g, '');
      return v === null || v === undefined ? false : String(v) === String(e);
    })) {
      avisos.push({ linha: i + 1, motivo: 'era a linha de exemplo do modelo — ignorada' });
      continue;
    }

    // a mesma pessoa duas vezes no arquivo: mesmo CPF/CNPJ, ou mesmo nome sem
    // documento e sem telefone diferente. Duas "Maria Souza" com CPFs
    // diferentes são duas pessoas — as duas entram (casar.js)
    const k = item.documento ? `d:${item.documento}` : `n:${chave(item.nome)}|${item.telefone ? paraWhats(item.telefone) : ''}`;
    if (vistos.has(k)) {
      avisos.push({ linha: i + 1, motivo: `"${item.nome}" repetido no arquivo (linha ${vistos.get(k)}) — valeu esta linha` });
      const j = boas.findIndex((b) => b.chaveDaLinha === k);
      if (j >= 0) boas.splice(j, 1);
    }
    vistos.set(k, i + 1);
    boas.push({ linha: i + 1, ...item });
    Object.defineProperty(boas[boas.length - 1], 'chaveDaLinha', { value: k, enumerable: false });
  }

  const total = boas.length + recusadas.length;
  if (total && boas.length / total < MIN_APROVEITAMENTO) {
    return {
      erro: `${recusadas.length} de ${total} linhas não foram entendidas — parece outro arquivo ou outro formato.`,
      recusadas: recusadas.slice(0, 10),
    };
  }
  return { linhas: boas, recusadas, avisos, colunasAchadas: Object.keys(onde) };
}

/**
 * Bytes do arquivo → texto. Tenta UTF-8 e, se não fechar, lê como Windows-1252.
 *
 * O "CSV (separado por vírgulas)" do Excel brasileiro salva em Windows-1252,
 * não em UTF-8. Ler esse arquivo como UTF-8 transforma "João" em "Jo�o" — e
 * aí a importação cria um cliente novo chamado "Jo�o" ao lado do João que já
 * existia. Só o "CSV UTF-8" do Excel (e o nosso modelo, que vem com BOM) é
 * UTF-8 de verdade.
 */
export function textoDoArquivo(bytes) {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(b).replace(/^﻿/, '');
  } catch {
    return new TextDecoder('windows-1252').decode(b);
  }
}

/**
 * Que planilha é esta — para o arquivo que chega pelo WhatsApp, onde não há
 * botão dizendo "importar clientes". Olha, nesta ordem: o que a pessoa
 * escreveu junto, o nome do arquivo, e as colunas. Devolve null quando não dá
 * para ter certeza — aí pergunta, em vez de importar produto como cliente.
 */
export function qualPlanilha({ legenda = '', arquivo = '', texto = '' } = {}) {
  const dito = (t) => {
    const s = semAcento(t).toLowerCase();
    if (/\bprodutos?\b|\bestoque\b|\bmercadorias?\b/.test(s)) return 'produtos';
    if (/\bfornecedor(es)?\b/.test(s)) return 'fornecedores';
    if (/\bclientes?\b/.test(s)) return 'clientes';
    return null;
  };
  const pelaLegenda = dito(legenda);
  if (pelaLegenda) return pelaLegenda;
  const peloArquivo = dito(String(arquivo).replace(/[._-]+/g, ' '));
  if (peloArquivo) return peloArquivo;

  // pelas colunas: preço/custo/estoque só existem na de produtos. Cliente e
  // fornecedor têm as mesmas colunas — ali não dá para adivinhar, e errar é
  // pôr fornecedor na lista de cobrança.
  const primeira = String(texto).replace(/^﻿/, '').split(/\r?\n/)[0] ?? '';
  const cab = campos(primeira, separadorDe(primeira)).map(chave);
  if (cab.some((c) => /^(preco|precodevenda|custo|estoque|estoqueatual|estoqueinicial|estoqueminimo)$/.test(c))) return 'produtos';
  return null;
}

// ------------------------------------------------------------------- gravação

/** O arquivo de exemplo para baixar: cabeçalho + uma linha mostrando o formato. */
export function modeloCsv(qual) {
  const m = MODELOS[qual];
  if (!m) return null;
  const celula = (v) => (/[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
  return '﻿' + [
    m.colunas.map((c) => celula(c.rotulo)).join(';'),
    m.colunas.map((c) => celula(c.exemplo)).join(';'),
  ].join('\r\n') + '\r\n';
}

/**
 * Grava. Uma transação só: ou entra tudo, ou não entra nada — importação pela
 * metade deixa o dono sem saber o que já existe e o que falta.
 *
 * `limite` é o do plano. Estourou, para de criar e AVISA — o que já estava na
 * base continua sendo atualizado, porque plano tranca recurso, nunca dado.
 */
export async function importa(casaId, qual, linhas, { limite = Infinity, jaTem = 0 } = {}) {
  const m = MODELOS[qual];
  if (!m) throw new Error('tipo desconhecido');
  if (qual === 'produtos') return importaProdutos(casaId, linhas, { limite, jaTem });
  const campos = m.colunas.map((c) => c.campo).filter((c) => c !== 'nome');

  return transacao(async (c) => {
    let criados = 0; let atualizados = 0; let semVaga = 0;
    const nomes = { criados: [], atualizados: [] };
    const avisos = [];
    let cabem = Math.max(0, limite - jaTem);

    for (const l of linhas) {
      // CPF/CNPJ, depois telefone, e só então o nome — e o mesmo nome com outro
      // CPF ou outro telefone é outra pessoa, não se funde (casar.js)
      const achou = await casaCadastro(c, m.tabela, casaId, { nome: l.nome, documento: l.documento, telefone: l.telefone });
      const ja = achou.achado;
      if (achou.homonimo) {
        avisos.push({ linha: l.linha, motivo: `já existe "${achou.homonimo.nome}" com outro ${achou.homonimo.motivo === 'documento' ? 'CPF/CNPJ' : 'telefone'} — entrou como "${achou.nomeLivre}"` });
      }

      // só os campos que vieram preenchidos: planilha sem a coluna não apaga
      const mudar = {};
      for (const campo of campos) {
        const v = l[campo];
        if (v === null || v === undefined || v === '') continue;
        mudar[campo] = campo === 'telefone' ? (paraWhats(v) ?? v) : v;
      }
      if (m.tabela === 'cliente' && mudar.telefone) {
        const dono = await clienteComTelefone(casaId, mudar.telefone, ja?.id ?? null, c);
        if (dono) {
          avisos.push({ motivo: `o WhatsApp de ${l.nome} já é do cliente ${dono.nome} — ${l.nome} ficou sem telefone` });
          delete mudar.telefone;
        }
      }

      if (ja) {
        const chaves = Object.keys(mudar);
        if (chaves.length) {
          await c.query(
            `UPDATE ${m.tabela} SET ${chaves.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`,
            [ja.id, ...chaves.map((k) => mudar[k])]);
        }
        atualizados++;
        if (nomes.atualizados.length < 5) nomes.atualizados.push(ja.nome);
        continue;
      }

      if (cabem <= 0) { semVaga++; continue; }
      const cols = ['casa_id', 'nome', ...Object.keys(mudar)];
      const vals = [casaId, achou.homonimo ? achou.nomeLivre : l.nome, ...Object.values(mudar)];
      await c.query(
        `INSERT INTO ${m.tabela} (${cols.join(', ')}) VALUES (${cols.map((_, i) => `$${i + 1}`).join(', ')})`,
        vals);
      criados++;
      cabem--;
      if (nomes.criados.length < 5) nomes.criados.push(l.nome);
    }
    return { criados, atualizados, semVaga, nomes, tabela: m.tabela, avisos };
  });
}

/**
 * Produto não entra por INSERT solto, entra pelas funções do estoque — as
 * mesmas do "cadastrar camiseta preço 50" e do "contei 42 camisetas".
 *
 * Dois motivos. Produto casa pela CHAVE (`achaProduto`: "camisetas" e
 * "camiseta" são o mesmo), não pelo nome, e o importador tem que casar igual
 * ao WhatsApp senão duplica. E estoque não é um número que se escreve: é um
 * saldo com histórico. "Estoque atual: 30" vira uma CONTAGEM registrada em
 * estoque_movimento, como se o dono tivesse contado a prateleira — senão o
 * saldo do produto e o histórico dele passam a discordar.
 */
async function importaProdutos(casaId, linhas, { limite, jaTem }) {
  return transacao(async (c) => {
    let criados = 0; let atualizados = 0; let semVaga = 0;
    const nomes = { criados: [], atualizados: [] };
    const avisos = [];
    let cabem = Math.max(0, limite - jaTem);
    for (const l of linhas) {
      const existe = await achaProduto(casaId, l.nome, c);
      if (!existe && cabem <= 0) { semVaga++; continue; }
      // cadastraProduto só muda o que veio (COALESCE): coluna vazia não apaga
      const r = await cadastraProduto(casaId,
        { nome: l.nome, preco: l.preco, custo: l.custo, minimo: l.estoque_minimo }, c);
      if (l.codigo_barras) {
        const erroCb = await gravaCodigoDeBarras(c, casaId, r.produto.id, l.codigo_barras);
        if (erroCb) avisos.push({ linha: l.linha, motivo: `${erroCb} Ficou sem código em "${r.produto.nome}".` });
      }
      const temQtd = l.estoque !== null && l.estoque !== undefined;
      if (temQtd && r.novo) {
        await contagemDeEstoque(casaId, { produto: r.produto.nome, quantidade: l.estoque, motivo: 'estoque inicial (importação)' }, c);
      } else if (temQtd && Number(r.produto.estoque) !== Number(l.estoque)) {
        // Produto que já existia: o saldo NÃO muda. Avisa, com o caminho certo.
        avisos.push({ linha: l.linha, motivo: `"${r.produto.nome}" já existia com ${Number(r.produto.estoque)} em estoque — a planilha não altera o saldo. Se chegou mercadoria, mande "chegaram N ${r.produto.nome}" no WhatsApp.` });
      }
      if (r.novo) {
        criados++; cabem--;
        if (nomes.criados.length < 5) nomes.criados.push(r.produto.nome);
      } else {
        atualizados++;
        if (nomes.atualizados.length < 5) nomes.atualizados.push(r.produto.nome);
      }
    }
    return { criados, atualizados, semVaga, nomes, avisos, tabela: 'produto' };
  });
}

/** O texto que o WhatsApp e a tela mostram depois de importar. */
export function resumoDaImportacao(qual, r, recusadas = [], avisosDaLeitura = []) {
  const m = MODELOS[qual];
  const avisos = [...avisosDaLeitura, ...(r.avisos ?? [])];
  const partes = [];
  if (r.criados) partes.push(`*${r.criados}* ${r.criados === 1 ? 'novo' : 'novos'}`);
  if (r.atualizados) partes.push(`*${r.atualizados}* ${r.atualizados === 1 ? 'atualizado' : 'atualizados'}`);
  if (!partes.length) partes.push('nada mudou');
  const linhas = [`${m.titulo}: ${partes.join(' e ')}.`];
  if (r.nomes?.criados?.length) linhas.push(`Entraram: ${r.nomes.criados.join(', ')}${r.criados > r.nomes.criados.length ? '…' : ''}`);
  if (r.semVaga) linhas.push(`⚠️ ${r.semVaga} ficaram de fora: o seu plano chegou ao limite. Mande _planos_ para ver.`);
  if (recusadas.length) {
    linhas.push('', `${recusadas.length} ${recusadas.length === 1 ? 'linha não entrou' : 'linhas não entraram'}:`);
    for (const x of recusadas.slice(0, 5)) linhas.push(`• linha ${x.linha}: ${x.motivo}`);
    if (recusadas.length > 5) linhas.push(`• …e mais ${recusadas.length - 5}.`);
  }
  if (avisos.length) {
    linhas.push('', `${avisos.length} ${avisos.length === 1 ? 'aviso' : 'avisos'} (a linha entrou, o campo não):`);
    for (const x of avisos.slice(0, 5)) linhas.push(`• ${x.linha ? `linha ${x.linha}: ` : ''}${x.motivo}`);
    if (avisos.length > 5) linhas.push(`• …e mais ${avisos.length - 5}.`);
  }
  return linhas.join('\n');
}
