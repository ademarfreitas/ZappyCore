/**
 * As planilhas para baixar: o mesmo relatório em CSV e em Excel (.xlsx).
 *
 * Cada relatório descreve UMA tabela — colunas com tipo (texto, dinheiro,
 * data, percentual…) e linhas — e as duas saídas saem dela. O CSV continua
 * igual ao de sempre, para quem leva os dados a outro sistema. O Excel é o
 * documento para abrir e ler: cabeçalho com os dados da empresa (aba Minha
 * Empresa) e o logo dela, a marca do Zappy Core, a tabela formatada de
 * verdade (R$, datas, percentuais), filtro, cabeçalho congelado, total.
 *
 * Por que o Excel resolve o que o CSV não resolvia: CSV não diz qual é o
 * separador. O Excel em português lê ";", o Excel em inglês lê "," — e aí
 * a linha inteira cai na coluna A. O .xlsx não depende do idioma do Excel.
 */
import ExcelJS from 'exceljs';
import { iconeZappyPng } from './imagem.js';
import { documentoBonito } from './empresa.js';
import { bonito as telefoneBonito } from './telefone.js';
import { NOME } from './marca.js';
import { MODELOS, numeroDito, textoDoArquivo } from './importar.js';
import { ESTADOS, FORA } from './municipios.js';

/**
 * Uma coluna. `tipo`: t texto · r dinheiro · n número inteiro · q quantidade
 * (pode ter fração) · p percentual (0–100) · d data. `soma`: entra na linha
 * de total (só onde somar faz sentido — saldo e preço unitário não somam).
 */
export const col = (rotulo, tipo = 't', soma = false) => ({ rotulo, tipo, soma });

// ------------------------------------------------------------------- CSV

export const celulaCsv = (v) => {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v).replace('.', ',');
  const s = String(v);
  // fórmula injetada numa planilha (=, +, -, @) roda quando o contador abre
  const seguro = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return /[;"\n]/.test(seguro) ? `"${seguro.replace(/"/g, '""')}"` : seguro;
};

export function csvDaTabela(t) {
  return '﻿' + [t.colunas.map((c) => c.rotulo), ...t.linhas].map((l) => l.map(celulaCsv).join(';')).join('\r\n') + '\r\n';
}

// ----------------------------------------------------------------- Excel

const COR = {
  marinho: 'FF12263F', marinho3: 'FF2E5584', menta: 'FF3FD39B', linha: 'FFDBE2EA',
  zebra: 'FFF5F7FA', fraco: 'FF5A6B80', barro: 'FFB4531F', branco: 'FFFFFFFF',
};
const FORMATO = {
  r: '"R$" #,##0.00;[Red]-"R$" #,##0.00',
  n: '#,##0',
  q: '#,##0.###',
  qInteiro: '#,##0',
  p: '0.0"%"',
  d: 'dd/mm/yyyy',
};

const eData = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}/.test(v);
const paraData = (v) => {
  const [a, m, d] = v.slice(0, 10).split('-').map(Number);
  return new Date(Date.UTC(a, m - 1, d));
};

/** O valor como a célula deve guardar: número é número, data é data. */
function valorDaCelula(v, tipo) {
  if (v === null || v === undefined || v === '') return null;
  if (tipo === 'd') return eData(v) ? paraData(v) : String(v);
  if (['r', 'n', 'q', 'p'].includes(tipo)) {
    const n = typeof v === 'number' ? v : Number(v);
    return Number.isFinite(n) ? n : String(v);
  }
  return typeof v === 'number' ? v : String(v);
}

const larguraDoTexto = (v, tipo) => {
  if (v === null || v === undefined) return 0;
  if (v instanceof Date) return 10;
  if (typeof v === 'number') {
    const base = Math.abs(v).toLocaleString('pt-BR', { maximumFractionDigits: 2 }).length;
    return tipo === 'r' ? base + 6 : tipo === 'p' ? base + 2 : base + 1;
  }
  return String(v).length;
};

const letra = (n) => { let s = ''; for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s; return s; };
const nomeDaAba = (t) => String(t).replace(/[\\/?*[\]:]/g, ' ').slice(0, 31) || 'Relatório';

const quando = (d) => new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit',
}).format(d);

const FONTE = 'Calibri';

/**
 * O cabeçalho de toda planilha do sistema (relatório e modelo de importação):
 * logo e dados da empresa (aba Minha Empresa) à esquerda, a marca do Zappy Core
 * e a data à direita, a linha menta, o título e o subtítulo. Linhas 1 a 8.
 * Devolve o id da imagem do ícone, que só é posto depois das larguras
 * (a posição depende da largura da última coluna).
 */
function cabecalho(wb, ws, { nCol, empresa, logo, geradoEm, titulo, subtitulo }) {
  const ultima = nCol - 1;
  const nomeEmpresa = empresa?.negocio_nome || 'Minha empresa';
  const linhaDoc = [empresa?.cnpj ? `CNPJ/CPF ${documentoBonito(empresa.cnpj)}` : null, empresa?.endereco].filter(Boolean).join('   ·   ');
  const linhaContato = [empresa?.telefone ? telefoneBonito(empresa.telefone) : null, empresa?.email].filter(Boolean).join('   ·   ');

  // linha 1: espaço para os logos; 2: nome; 3: documento e endereço; 4: contato
  ws.getRow(1).height = logo ? 50 : 8;
  if (logo) {
    const alt = 44;
    const larg = Math.min(200, Math.round(alt * (logo.largura / logo.altura)));
    const id = wb.addImage({ buffer: logo.bytes, extension: logo.tipo === 'jpeg' ? 'jpeg' : 'png' });
    ws.addImage(id, { tl: { col: 0.05, row: 0.12 }, ext: { width: larg, height: alt }, editAs: 'oneCell' });
  }
  const zap = wb.addImage({ buffer: iconeZappyPng(96), extension: 'png' });

  ws.mergeCells(2, 1, 2, Math.max(1, ultima));
  Object.assign(ws.getCell(2, 1), { value: nomeEmpresa, font: { name: FONTE, size: 16, bold: true, color: { argb: COR.marinho } } });
  ws.getRow(2).height = 24;
  if (linhaDoc) {
    ws.mergeCells(3, 1, 3, Math.max(1, ultima));
    Object.assign(ws.getCell(3, 1), { value: linhaDoc, font: { name: FONTE, size: 10, color: { argb: COR.fraco } } });
  }
  if (linhaContato) {
    ws.mergeCells(4, 1, 4, Math.max(1, ultima));
    Object.assign(ws.getCell(4, 1), { value: linhaContato, font: { name: FONTE, size: 10, color: { argb: COR.fraco } } });
  }

  // a marca do sistema, discreta, no canto direito
  const direita = ws.getCell(2, ultima + 1);
  direita.value = { richText: [
    { text: 'Zappy', font: { name: FONTE, size: 12, bold: true, color: { argb: COR.marinho } } },
    { text: ' Core', font: { name: FONTE, size: 12, color: { argb: COR.marinho3 } } },
  ] };
  direita.alignment = { horizontal: 'right', vertical: 'middle' };
  Object.assign(ws.getCell(3, ultima + 1), {
    value: `Gerado em ${quando(geradoEm)}`,
    font: { name: FONTE, size: 9, color: { argb: COR.fraco } }, alignment: { horizontal: 'right' },
  });

  // uma linha menta separa quem emitiu do que foi emitido
  for (let c = 1; c <= nCol; c++) ws.getCell(5, c).border = { bottom: { style: 'medium', color: { argb: COR.menta } } };
  ws.getRow(5).height = 6;

  ws.mergeCells(7, 1, 7, nCol);
  Object.assign(ws.getCell(7, 1), { value: titulo, font: { name: FONTE, size: 15, bold: true, color: { argb: COR.marinho } } });
  ws.getRow(7).height = 22;
  if (subtitulo) {
    ws.mergeCells(8, 1, 8, nCol);
    Object.assign(ws.getCell(8, 1), { value: subtitulo, font: { name: FONTE, size: 10, color: { argb: COR.fraco } }, alignment: { wrapText: true, vertical: 'top' } });
  }
  return zap;
}

/** O ícone do Zappy Core ao lado do nome, na última coluna (depois das larguras). */
function iconeNoCanto(ws, zap, ultima, logo) {
  const ultimaCol = ws.getColumn(ultima + 1);
  if ((ultimaCol.width ?? 0) < 22) ultimaCol.width = 22;
  const px = ultimaCol.width * 7 + 5;
  ws.addImage(zap, { tl: { col: ultima + Math.max(0.02, 1 - 112 / px), row: 1.12 }, ext: { width: 22, height: 22 }, editAs: 'oneCell' });
  // a primeira coluna precisa caber o logo e o nome da empresa
  if (logo && (ws.getColumn(1).width ?? 0) < 18) ws.getColumn(1).width = 18;
}

/**
 * A planilha formatada.
 * @param t        { titulo, subtitulo, colunas, linhas, rodape? }
 * @param empresa  a linha de dadosDaEmpresa (nome, CNPJ, endereço, telefone, e-mail)
 * @param logo     { bytes, tipo, largura, altura } ou null
 * @returns Buffer do .xlsx
 */
export async function xlsxDaTabela(t, { empresa = null, logo = null, geradoEm = new Date() } = {}) {
  const wb = new ExcelJS.Workbook();
  wb.creator = NOME;
  wb.created = geradoEm;
  wb.title = t.titulo;

  const nCol = Math.max(t.colunas.length, 2);
  const ultima = nCol - 1;
  const ws = wb.addWorksheet(nomeDaAba(t.titulo), {
    properties: { defaultRowHeight: 18 },
    pageSetup: {
      paperSize: 9, orientation: nCol > 6 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0,
      margins: { left: 0.4, right: 0.4, top: 0.5, bottom: 0.5, header: 0.2, footer: 0.2 },
    },
    headerFooter: { oddFooter: `&L&8${NOME} · ${t.titulo}&R&8Página &P de &N` },
  });

  const valores = t.linhas.map((l) => t.colunas.map((c, i) => valorDaCelula(l[i], c.tipo)));

  // ---------------- cabeçalho: logo e dados da empresa, marca do Zappy Core, título
  const fonte = FONTE;
  const qtd = `${t.linhas.length} ${t.linhas.length === 1 ? 'linha' : 'linhas'}`;
  const zap = cabecalho(wb, ws, { nCol, empresa, logo, geradoEm, titulo: t.titulo, subtitulo: [t.subtitulo, qtd].filter(Boolean).join('   ·   ') });

  // ---------------- a tabela
  const CAB = 10;
  const cab = ws.getRow(CAB);
  cab.height = 24;
  t.colunas.forEach((c, i) => {
    const cel = cab.getCell(i + 1);
    cel.value = c.rotulo;
    cel.font = { name: fonte, size: 10.5, bold: true, color: { argb: COR.branco } };
    cel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.marinho } };
    cel.alignment = { vertical: 'middle', horizontal: c.tipo === 't' ? 'left' : 'right', wrapText: true, indent: c.tipo === 't' ? 1 : 0 };
  });

  const formatoDe = (c, i) => {
    if (c.tipo !== 'q') return FORMATO[c.tipo] ?? null;
    return valores.every((l) => l[i] === null || typeof l[i] !== 'number' || Number.isInteger(l[i])) ? FORMATO.qInteiro : FORMATO.q;
  };
  const formatos = t.colunas.map(formatoDe);

  valores.forEach((l, k) => {
    const row = ws.getRow(CAB + 1 + k);
    row.height = 19;
    l.forEach((v, i) => {
      const cel = row.getCell(i + 1);
      const c = t.colunas[i];
      cel.value = v;
      cel.font = { name: fonte, size: 10.5, color: { argb: COR.marinho } };
      if (formatos[i] && typeof v !== 'string') cel.numFmt = formatos[i];
      cel.alignment = { vertical: 'middle', horizontal: c.tipo === 't' || typeof v === 'string' ? 'left' : 'right', indent: c.tipo === 't' ? 1 : 0 };
      cel.border = { bottom: { style: 'thin', color: { argb: COR.linha } } };
      if (k % 2 === 1) cel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.zebra } };
      // atraso chama atenção sem precisar de regra condicional
      if (/atraso/i.test(c.rotulo) && typeof v === 'number' && v > 0) cel.font = { ...cel.font, bold: true, color: { argb: COR.barro } };
      if (/^vencid/i.test(String(v ?? ''))) cel.font = { ...cel.font, bold: true, color: { argb: COR.barro } };
    });
  });

  const fim = CAB + valores.length;
  // ---------------- total: fórmula de verdade (quem mexer na planilha vê o total mudar)
  if (valores.length && t.colunas.some((c) => c.soma)) {
    const tot = ws.getRow(fim + 1);
    tot.height = 22;
    t.colunas.forEach((c, i) => {
      const cel = tot.getCell(i + 1);
      cel.font = { name: fonte, size: 10.5, bold: true, color: { argb: COR.marinho } };
      cel.border = { top: { style: 'medium', color: { argb: COR.marinho } } };
      cel.alignment = { vertical: 'middle', horizontal: i === 0 ? 'left' : 'right', indent: i === 0 ? 1 : 0 };
      if (i === 0 && !c.soma) { cel.value = 'Total'; return; }
      if (!c.soma) return;
      const soma = valores.reduce((s, l) => s + (typeof l[i] === 'number' ? l[i] : 0), 0);
      cel.value = { formula: `SUBTOTAL(9,${letra(i)}${CAB + 1}:${letra(i)}${fim})`, result: Math.round(soma * 1000) / 1000 };
      if (formatos[i]) cel.numFmt = formatos[i];
    });
  }
  if (!valores.length) {
    ws.mergeCells(CAB + 1, 1, CAB + 1, nCol);
    Object.assign(ws.getCell(CAB + 1, 1), { value: 'Nada neste período.', font: { name: fonte, size: 10.5, italic: true, color: { argb: COR.fraco } } });
  }

  // nota de rodapé: de onde vêm os números
  const nota = ws.getCell(fim + (valores.length ? 3 : 3), 1);
  nota.value = t.rodape ?? `Os números vêm do que foi registrado no ${NOME}, pelo WhatsApp ou pelo site.`;
  nota.font = { name: fonte, size: 9, italic: true, color: { argb: COR.fraco } };

  // ---------------- larguras, filtro e cabeçalho congelado
  t.colunas.forEach((c, i) => {
    const maior = Math.max(larguraDoTexto(c.rotulo) * 0.9, ...valores.map((l) => larguraDoTexto(l[i], c.tipo)));
    ws.getColumn(i + 1).width = Math.min(46, Math.max(c.tipo === 't' ? 14 : 11, Math.ceil(maior) + 3));
  });
  if (t.colunas.length < 2) ws.getColumn(2).width = 22;
  iconeNoCanto(ws, zap, ultima, logo);
  if (valores.length) ws.autoFilter = { from: { row: CAB, column: 1 }, to: { row: fim, column: t.colunas.length } };
  ws.views = [{ state: 'frozen', ySplit: CAB, xSplit: 0, topLeftCell: `A${CAB + 1}`, showGridLines: false, zoomScale: 100 }];
  ws.pageSetup.printTitlesRow = `${CAB}:${CAB}`;

  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ----------------------------------------------------- modelo de importação

const LINHA_TITULOS = 10;
const LINHAS_EM_BRANCO = 300;
const SINGULAR = { clientes: 'cliente', produtos: 'produto', fornecedores: 'fornecedor' };

/**
 * O modelo para importar, em Excel: o mesmo cabeçalho das planilhas do
 * sistema, uma coluna por campo (o CSV com ";" abria tudo numa coluna só no
 * Excel em inglês), a linha de exemplo, os formatos já certos (WhatsApp e CPF
 * como TEXTO — senão o Excel come o zero e transforma o número em 1,19E+10),
 * lista de estados, e uma aba "Como preencher" com o que vai em cada coluna.
 * A definição das colunas é a mesma que o importador lê (MODELOS).
 */
export async function modeloXlsx(qual, { empresa = null, logo = null, geradoEm = new Date() } = {}) {
  const m = MODELOS[qual];
  if (!m) return null;
  const cols = m.colunas;
  const nCol = Math.max(cols.length, 2);
  const ultima = nCol - 1;
  const titulo = `Modelo de importação · ${m.titulo}`;
  const wb = new ExcelJS.Workbook();
  wb.creator = NOME; wb.created = geradoEm; wb.title = titulo;
  const ws = wb.addWorksheet(m.titulo, {
    properties: { defaultRowHeight: 18 },
    pageSetup: { paperSize: 9, orientation: nCol > 5 ? 'landscape' : 'portrait', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
    headerFooter: { oddFooter: `&L&8${NOME} · ${titulo}&R&8Página &P de &N` },
  });
  const CAB = LINHA_TITULOS;
  const zap = cabecalho(wb, ws, {
    nCol, empresa, logo, geradoEm, titulo,
    subtitulo: `Uma linha por ${SINGULAR[qual]}, a partir da linha ${CAB + 2}. Colunas com * são obrigatórias. `
      + `Não mude os títulos da linha ${CAB}. A linha ${CAB + 1} é um exemplo: escreva por cima ou apague. `
      + 'O que vai em cada coluna está na aba "Como preencher".',
  });
  ws.getRow(8).height = 32;

  const formato = (c) => (c.texto ? '@' : c.dinheiro ? FORMATO.r : c.numero ? 'General' : '@');

  // os títulos: o importador acha as colunas por eles
  const cab = ws.getRow(CAB);
  cab.height = 26;
  cols.forEach((c, i) => {
    const cel = cab.getCell(i + 1);
    cel.value = `${c.rotulo}${c.obrigatorio ? ' *' : ''}`;
    cel.font = { name: FONTE, size: 10.5, bold: true, color: { argb: COR.branco } };
    cel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.marinho } };
    cel.alignment = { vertical: 'middle', horizontal: c.numero ? 'right' : 'left', indent: c.numero ? 0 : 1, wrapText: true };
    if (c.ajuda) cel.note = c.ajuda;
  });

  // a linha de exemplo (o importador reconhece e ignora se ficar como veio)
  const ex = ws.getRow(CAB + 1);
  ex.height = 19;
  cols.forEach((c, i) => {
    const cel = ex.getCell(i + 1);
    cel.value = c.numero ? numeroDito(c.exemplo) : c.exemplo;
    cel.numFmt = formato(c);
    cel.font = { name: FONTE, size: 10.5, italic: true, color: { argb: COR.fraco } };
    cel.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFF1FBF6' } };
    cel.alignment = { vertical: 'middle', horizontal: c.numero ? 'right' : 'left', indent: c.numero ? 0 : 1 };
  });

  // as linhas para preencher, já no formato de cada coluna
  const primeira = CAB + 2;
  const ultimaLinha = CAB + 1 + LINHAS_EM_BRANCO;
  for (let r = primeira; r <= ultimaLinha; r++) {
    const row = ws.getRow(r);
    cols.forEach((c, i) => {
      const cel = row.getCell(i + 1);
      cel.numFmt = formato(c);
      cel.font = { name: FONTE, size: 10.5, color: { argb: COR.marinho } };
      cel.border = { bottom: { style: 'thin', color: { argb: COR.linha } } };
      cel.alignment = { vertical: 'middle', horizontal: c.numero ? 'right' : 'left', indent: c.numero ? 0 : 1 };
    });
  }
  cols.forEach((c, i) => {
    const faixa = `${letra(i)}${CAB + 1}:${letra(i)}${ultimaLinha}`;
    if (c.lista === 'estados') {
      ws.dataValidations.add(faixa, {
        type: 'list', allowBlank: true, formulae: [`"${[...Object.keys(ESTADOS), FORA].join(',')}"`],
        showErrorMessage: true, errorStyle: 'warning', errorTitle: 'Estado',
        error: 'Use a sigla do estado (ex.: MG), ou EX para cliente fora do Brasil.',
      });
    } else if (c.numero) {
      ws.dataValidations.add(faixa, {
        type: 'decimal', operator: 'greaterThanOrEqual', allowBlank: true, formulae: [0],
        showErrorMessage: true, errorStyle: 'stop', errorTitle: c.rotulo,
        error: `Só número, sem "R$" e sem negativo. Ex.: ${c.exemplo}`,
      });
    }
    ws.getColumn(i + 1).width = c.largura ?? 18;
  });
  iconeNoCanto(ws, zap, ultima, logo);
  ws.views = [{ state: 'frozen', ySplit: CAB, xSplit: 0, topLeftCell: `A${CAB + 1}`, showGridLines: false }];

  // ---------------- aba "Como preencher"
  const aj = wb.addWorksheet('Como preencher', {
    properties: { defaultRowHeight: 18 },
    pageSetup: { paperSize: 9, orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 },
  });
  aj.getColumn(1).width = 20; aj.getColumn(2).width = 13; aj.getColumn(3).width = 70; aj.getColumn(4).width = 26;
  Object.assign(aj.getCell('A1'), { value: `Como preencher · ${m.titulo}`, font: { name: FONTE, size: 15, bold: true, color: { argb: COR.marinho } } });
  const regras = [
    `Uma linha por ${SINGULAR[qual]}, na aba "${m.titulo}", a partir da linha ${CAB + 2}. Não mude os títulos das colunas.`,
    `Importar de novo não duplica: ${SINGULAR[qual]} com o mesmo nome é atualizado, e coluna vazia não apaga o que já estava lá.`,
    'Até 2.000 linhas por arquivo.',
    `Para importar: no site, aba ${m.titulo} → "Importar planilha" e escolha este arquivo. Ou mande o arquivo no WhatsApp com a palavra ${m.titulo.toLowerCase()}.`,
  ];
  regras.forEach((t, k) => {
    aj.mergeCells(3 + k, 1, 3 + k, 4);
    Object.assign(aj.getCell(3 + k, 1), { value: `•  ${t}`, font: { name: FONTE, size: 10.5, color: { argb: COR.marinho } } });
  });
  const t0 = 3 + regras.length + 1;
  ['Coluna', 'Obrigatória', 'Como preencher', 'Exemplo'].forEach((v, i) => {
    Object.assign(aj.getCell(t0, i + 1), {
      value: v, font: { name: FONTE, size: 10.5, bold: true, color: { argb: COR.branco } },
      fill: { type: 'pattern', pattern: 'solid', fgColor: { argb: COR.marinho } }, alignment: { vertical: 'middle', indent: 1 },
    });
  });
  aj.getRow(t0).height = 22;
  cols.forEach((c, k) => {
    const row = aj.getRow(t0 + 1 + k);
    [c.rotulo, c.obrigatorio ? 'Sim' : 'Não', c.ajuda ?? '', c.exemplo].forEach((v, i) => {
      Object.assign(row.getCell(i + 1), {
        value: v, font: { name: FONTE, size: 10.5, bold: i === 0, color: { argb: COR.marinho } },
        alignment: { vertical: 'top', wrapText: true, indent: 1 },
        border: { bottom: { style: 'thin', color: { argb: COR.linha } } },
      });
    });
  });
  aj.views = [{ showGridLines: false }];

  return Buffer.from(await wb.xlsx.writeBuffer());
}

// ------------------------------------------------- ler planilha do Excel

const chaveCab = (t) => String(t ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const TITULOS_CONHECIDOS = new Set(Object.values(MODELOS).flatMap((m) => m.colunas.flatMap((c) => [c.rotulo, c.campo, ...(c.aliases ?? [])].map(chaveCab))));

/** O valor da célula como o importador lê texto: número com vírgula decimal. */
function textoDaCelula(v) {
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return String(v).replace('.', ',');
  if (typeof v === 'boolean') return v ? 'sim' : 'não';
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === 'object') {
    if (Array.isArray(v.richText)) return v.richText.map((t) => t.text).join('');
    if ('result' in v) return textoDaCelula(v.result);
    if ('text' in v) return String(v.text ?? '');
    return '';
  }
  return String(v);
}

/**
 * Planilha do Excel (.xlsx) → o mesmo texto que o importador lê de um CSV.
 * Acha a aba e a linha dos títulos sozinho (o modelo tem o cabeçalho da
 * empresa em cima), e diz de que tipo é o modelo, quando for o nosso.
 */
export async function csvDoXlsx(bytes, { ehCabecalho = null } = {}) {
  const wb = new ExcelJS.Workbook();
  try { await wb.xlsx.load(Buffer.from(bytes)); }
  catch { return { erro: 'não consegui abrir a planilha. Salve como .xlsx (Excel) ou CSV e mande de novo.' }; }
  const campo = (s) => `"${String(s).replace(/"/g, '""')}"`;
  for (const ws of wb.worksheets) {
    const nCols = ws.columnCount;
    const textos = (r) => Array.from({ length: nCols }, (_, i) => textoDaCelula(ws.getRow(r).getCell(i + 1).value).replace(/\s+/g, ' ').trim());
    let linhaCab = null;
    for (let r = 1; r <= Math.min(ws.rowCount, 40); r++) {
      const t = textos(r).map(chaveCab);
      // a migração (migracao.js) traz o próprio detector: a planilha do Bling
      // não tem "Nome" nos produtos ("Descrição"), e a de contas nem nome tem
      if (ehCabecalho ? ehCabecalho(t) : t.includes('nome') && t.filter((x) => x && TITULOS_CONHECIDOS.has(x)).length >= 2) { linhaCab = r; break; }
    }
    if (!linhaCab) continue;
    let qual = null;
    for (let r = 1; r < linhaCab; r++) {
      const m = textos(r).join(' ').match(/Modelo de importação · (Clientes|Produtos|Fornecedores)/i);
      if (m) { qual = m[1].toLowerCase(); break; }
    }
    // `mapa`: a linha do Excel de cada linha do texto — o aviso diz "linha 14"
    // como a pessoa vê na planilha, não a posição no texto convertido
    const linhas = []; const mapa = [];
    for (let r = linhaCab; r <= ws.rowCount; r++) {
      const t = textos(r);
      if (r > linhaCab && t.every((x) => !x)) continue;
      linhas.push(t.map(campo).join(';'));
      mapa.push(r);
    }
    return { texto: linhas.join('\r\n'), qual, mapa };
  }
  return { erro: 'não achei a linha com a coluna "Nome". Use o modelo do site, ou uma planilha com os mesmos títulos.' };
}

/** Bytes que chegaram (site ou WhatsApp) → texto para o importador. Aceita .xlsx e CSV. */
export async function textoDaPlanilha(bytes, opcoes = {}) {
  const b = Buffer.from(bytes);
  if (b[0] === 0x50 && b[1] === 0x4B) return csvDoXlsx(b, opcoes);        // .xlsx é um zip
  if (b[0] === 0xD0 && b[1] === 0xCF) {
    return { erro: 'essa planilha é do Excel antigo (.xls). No Excel, use "Salvar como" → Pasta de Trabalho do Excel (.xlsx) e mande de novo.' };
  }
  return { texto: textoDoArquivo(b), qual: null };
}

/** Os cabeçalhos HTTP de um arquivo para baixar. */
export function cabecalhosDoArquivo(nome, tipo) {
  return {
    'content-type': tipo === 'xlsx'
      ? 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
      : 'text/csv; charset=utf-8',
    'content-disposition': `attachment; filename="${nome}"`,
    'cache-control': 'no-store, private',
    'x-content-type-options': 'nosniff',
  };
}
