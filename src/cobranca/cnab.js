/**
 * CNAB 240 de cobrança, layout FEBRABAN (versão 10): a remessa (o que a
 * empresa manda ao banco para registrar os boletos) e o retorno (o que o banco
 * devolve: registrado, recusado, pago, baixado). Puro: texto entra, texto sai.
 *
 * Arquivo = header de arquivo (0) · header de lote (1) · detalhes (3) ·
 * trailer de lote (5) · trailer de arquivo (9). Cada linha tem 240 posições,
 * termina em CRLF, só letras sem acento, maiúsculas.
 *
 * Remessa: por boleto, segmento P (o título: nosso número, vencimento, valor,
 * juros), Q (o pagador) e, quando há multa, R.
 * Retorno: por boleto, segmento T (o título e a ocorrência) e U (quanto foi
 * pago, juros/multa, data do pagamento e do crédito).
 *
 * As posições seguem o layout FEBRABAN genérico; o que cada banco muda (o
 * convênio no header, o nosso número no P, a versão do layout, a carteira)
 * está em COBRANCA.md. Testar a remessa no banco antes da primeira empresa é
 * obrigatório — todo banco tem um ambiente de homologação de arquivo.
 */

export const VERSAO_ARQUIVO = '103';
export const VERSAO_LOTE = '060';

const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^\x20-\x7E]/g, ' ');
/** Campo alfanumérico: maiúsculo, sem acento, alinhado à esquerda com espaços. */
export const alfa = (v, n) => semAcento(v).toUpperCase().slice(0, n).padEnd(n, ' ');
/** Campo numérico: só dígitos, alinhado à direita com zeros. */
export const num = (v, n) => String(v ?? '').replace(/\D/g, '').slice(-n).padStart(n, '0');
/** Valor em reais → centavos com `n` posições. */
export const valor = (v, n = 15) => num(Math.round(Number(v ?? 0) * 100), n);
/** ISO → DDMMAAAA (vazio = zeros). */
export const data8 = (iso) => (iso ? `${iso.slice(8, 10)}${iso.slice(5, 7)}${iso.slice(0, 4)}` : '00000000');
/** DDMMAAAA → ISO (zeros = null). */
export const isoDe8 = (d) => (/^\d{8}$/.test(d) && d !== '00000000' ? `${d.slice(4, 8)}-${d.slice(2, 4)}-${d.slice(0, 2)}` : null);

function linha(partes) {
  const l = partes.join('');
  if (l.length !== 240) throw new Error(`linha CNAB com ${l.length} posições: ${l.slice(0, 20)}…`);
  return l;
}

const tipoInscricao = (doc) => (String(doc ?? '').replace(/\D/g, '').length === 14 ? '2' : String(doc ?? '').replace(/\D/g, '').length === 11 ? '1' : '0');

/**
 * A empresa no banco: `e` = { banco, agencia, agenciaDv, conta, contaDv,
 * convenio, carteira, cnpj, nome }.
 */
const contaDaEmpresa = (e) => [num(e.agencia, 5), alfa(e.agenciaDv, 1), num(e.conta, 12), alfa(e.contaDv, 1), ' '];

/**
 * A remessa. `titulos` = [{ nossoNumero, seuNumero, vencimento, valor,
 * emissao, jurosDia, multaPct, pagador: { nome, documento, endereco, bairro,
 * cep, cidade, uf } }]. `agora` = Date (data e hora do arquivo).
 */
export function geraRemessa(e, titulos, { nsa = 1, agora = new Date() } = {}) {
  if (!titulos.length) throw new Error('remessa sem título');
  const banco = num(e.banco, 3);
  const loc = new Date(agora.getTime() - 3 * 3600000);  // Brasília
  const dia = loc.toISOString().slice(0, 10);
  const hora = loc.toISOString().slice(11, 19).replace(/:/g, '');
  const insc = tipoInscricao(e.cnpj);
  const L = [];
  // 0 — header de arquivo
  L.push(linha([banco, '0000', '0', ' '.repeat(9), insc, num(e.cnpj, 14), alfa(e.convenio, 20), ...contaDaEmpresa(e),
    alfa(e.nome, 30), alfa(e.nomeBanco ?? '', 30), ' '.repeat(10), '1', data8(dia), hora, num(nsa, 6), VERSAO_ARQUIVO, '00000',
    ' '.repeat(20), ' '.repeat(20), ' '.repeat(29)]));
  // 1 — header do lote de cobrança
  L.push(linha([banco, '0001', '1', 'R', '01', '  ', VERSAO_LOTE, ' ', insc, num(e.cnpj, 15), alfa(e.convenio, 20), ...contaDaEmpresa(e),
    alfa(e.nome, 30), ' '.repeat(40), ' '.repeat(40), num(nsa, 8), data8(dia), '00000000', ' '.repeat(33)]));

  let seq = 0, total = 0;
  for (const t of titulos) {
    total += Number(t.valor);
    const juros = Number(t.jurosDia) > 0;
    const depois = new Date(Date.parse(`${t.vencimento}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);
    // P — o título
    L.push(linha([banco, '0001', '3', num(++seq, 5), 'P', ' ', '01', ...contaDaEmpresa(e),
      alfa(t.nossoNumero, 20), num(e.carteira, 1), '1', '1', '2', '2', alfa(t.seuNumero, 15), data8(t.vencimento), valor(t.valor),
      '00000', ' ', '02', 'N', data8(t.emissao),
      juros ? '1' : '3', juros ? data8(depois) : '00000000', valor(juros ? t.jurosDia : 0),
      '0', '00000000', valor(0), valor(0), valor(0),
      alfa(t.seuNumero, 25), '3', '00', '1', '060', '09', '0000000000', ' ']));
    // Q — quem paga
    const p = t.pagador ?? {};
    const cep = num(p.cep, 8);
    L.push(linha([banco, '0001', '3', num(++seq, 5), 'Q', ' ', '01',
      tipoInscricao(p.documento), num(p.documento, 15), alfa(p.nome, 40), alfa(p.endereco, 40), alfa(p.bairro, 15),
      cep.slice(0, 5), cep.slice(5), alfa(p.cidade, 15), alfa(p.uf, 2),
      '0', num(0, 15), alfa('', 40), '000', alfa('', 20), ' '.repeat(8)]));
    // R — multa (só quando há)
    if (Number(t.multaPct) > 0) {
      L.push(linha([banco, '0001', '3', num(++seq, 5), 'R', ' ', '01',
        '0', '00000000', valor(0), '0', '00000000', valor(0),
        '2', data8(depois), valor(t.multaPct), ' '.repeat(10), ' '.repeat(40), ' '.repeat(40), ' '.repeat(20),
        '00000000', '000', '00000', ' ', '000000000000', ' ', ' ', '0', ' '.repeat(9)]));
    }
  }
  // 5 — trailer do lote: registros do lote contam o header e o trailer
  L.push(linha([banco, '0001', '5', ' '.repeat(9), num(seq + 2, 6), num(titulos.length, 6), valor(total, 17),
    '000000', valor(0, 17), '000000', valor(0, 17), '000000', valor(0, 17), ' '.repeat(8), ' '.repeat(117)]));
  // 9 — trailer do arquivo
  L.push(linha([banco, '9999', '9', ' '.repeat(9), '000001', num(L.length + 1, 6), '000000', ' '.repeat(205)]));
  return `${L.join('\r\n')}\r\n`;
}

// ------------------------------------------------------------------ retorno

/** O que cada código de movimento do retorno quer dizer (os da FEBRABAN). */
export const OCORRENCIAS = {
  '02': 'registrado', '03': 'recusado', '06': 'pago', '09': 'baixado', '12': 'abatimento', '14': 'vencimento alterado',
  '17': 'pago', '19': 'protesto', '23': 'em cartório', '25': 'protestado', '28': 'tarifa',
};

const pos = (l, de, ate) => l.slice(de - 1, ate);
const reaisDe = (s) => Number(String(s).replace(/\D/g, '') || 0) / 100;

/**
 * Lê o retorno: devolve { banco, nsa, titulos: [{ nossoNumero, seuNumero,
 * movimento, ocorrencia, vencimento, valor, tarifa, motivo, pago, juros,
 * desconto, abatimento, dataPagamento, dataCredito }], erros }.
 * T e U andam em par; U sem T antes é erro do arquivo.
 */
export function leRetorno(texto) {
  const linhas = String(texto ?? '').replace(/^﻿/, '').split(/\r?\n/).map((l) => l.replace(/\r$/, '')).filter((l) => l.trim());
  const erros = [];
  const titulos = [];
  let banco = null, nsa = null, atual = null;
  linhas.forEach((l, i) => {
    if (l.length < 240) { erros.push(`linha ${i + 1}: ${l.length} posições (precisa de 240)`); return; }
    const tipo = l[7];
    if (tipo === '0') {
      banco = pos(l, 1, 3);
      if (pos(l, 143, 143) !== '2') erros.push('o arquivo não é de retorno (é uma remessa?)');
      nsa = Number(pos(l, 158, 163));
    } else if (tipo === '3') {
      const seg = l[13];
      const movimento = pos(l, 16, 17);
      if (seg === 'T') {
        atual = {
          nossoNumero: pos(l, 38, 57).trim(), seuNumero: pos(l, 59, 73).trim(), movimento, ocorrencia: OCORRENCIAS[movimento] ?? 'outra',
          vencimento: isoDe8(pos(l, 74, 81)), valor: reaisDe(pos(l, 82, 96)), identificacao: pos(l, 106, 130).trim(),
          tarifa: reaisDe(pos(l, 199, 213)), motivo: pos(l, 214, 223).trim(),
        };
        titulos.push(atual);
      } else if (seg === 'U') {
        if (!atual) { erros.push(`linha ${i + 1}: segmento U sem o T antes`); return; }
        Object.assign(atual, {
          juros: reaisDe(pos(l, 18, 32)), desconto: reaisDe(pos(l, 33, 47)), abatimento: reaisDe(pos(l, 48, 62)),
          pago: reaisDe(pos(l, 78, 92)), liquido: reaisDe(pos(l, 93, 107)),
          dataPagamento: isoDe8(pos(l, 138, 145)), dataCredito: isoDe8(pos(l, 146, 153)),
        });
        atual = null;
      }
    }
  });
  if (!banco) erros.push('sem o header do arquivo');
  return { banco, nsa, titulos, erros };
}

/**
 * Um retorno de mentira, no mesmo layout — para os testes e para a tela de
 * homologação ("simular o banco"). `itens` = [{ nossoNumero, seuNumero,
 * movimento, valor, pago, juros, tarifa, dataPagamento, dataCredito }].
 */
export function geraRetorno(e, itens, { nsa = 1, dia = new Date().toISOString().slice(0, 10) } = {}) {
  const banco = num(e.banco, 3);
  const insc = tipoInscricao(e.cnpj);
  const L = [];
  L.push(linha([banco, '0000', '0', ' '.repeat(9), insc, num(e.cnpj, 14), alfa(e.convenio, 20), ...contaDaEmpresa(e),
    alfa(e.nome, 30), alfa('', 30), ' '.repeat(10), '2', data8(dia), '120000', num(nsa, 6), VERSAO_ARQUIVO, '00000',
    ' '.repeat(20), ' '.repeat(20), ' '.repeat(29)]));
  L.push(linha([banco, '0001', '1', 'T', '01', '  ', VERSAO_LOTE, ' ', insc, num(e.cnpj, 15), alfa(e.convenio, 20), ...contaDaEmpresa(e),
    alfa(e.nome, 30), ' '.repeat(40), ' '.repeat(40), num(nsa, 8), data8(dia), '00000000', ' '.repeat(33)]));
  let seq = 0;
  for (const t of itens) {
    L.push(linha([banco, '0001', '3', num(++seq, 5), 'T', ' ', num(t.movimento, 2), ...contaDaEmpresa(e),
      alfa(t.nossoNumero, 20), num(e.carteira, 1), alfa(t.seuNumero, 15), data8(t.vencimento), valor(t.valor),
      '000', '00000', ' ', alfa(t.seuNumero, 25), '09', '0', num(0, 15), alfa('', 40), '0000000000', valor(t.tarifa ?? 0),
      alfa(t.motivo ?? '', 10), ' '.repeat(17)]));
    L.push(linha([banco, '0001', '3', num(++seq, 5), 'U', ' ', num(t.movimento, 2),
      valor(t.juros ?? 0), valor(0), valor(0), valor(0), valor(t.pago ?? 0), valor((t.pago ?? 0) - (t.tarifa ?? 0)), valor(0), valor(0),
      data8(t.dataPagamento), data8(t.dataCredito), '0000', '00000000', valor(0), ' '.repeat(30), '000', ' '.repeat(20), ' '.repeat(7)]));
  }
  L.push(linha([banco, '0001', '5', ' '.repeat(9), num(seq + 2, 6), num(itens.length, 6), valor(itens.reduce((s, x) => s + Number(x.valor), 0), 17),
    '000000', valor(0, 17), '000000', valor(0, 17), '000000', valor(0, 17), ' '.repeat(8), ' '.repeat(117)]));
  L.push(linha([banco, '9999', '9', ' '.repeat(9), '000001', num(L.length + 1, 6), '000000', ' '.repeat(205)]));
  return `${L.join('\r\n')}\r\n`;
}
