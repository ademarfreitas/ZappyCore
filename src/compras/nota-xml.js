/**
 * Leitura do XML da NF-e de COMPRA (a nota que o fornecedor mandou).
 *
 * Sem biblioteca: o leiaute da NF-e (4.00) é fixo e o que interessa está em
 * poucas tags. Lê só o texto entre tags — não processa DTD, entidades
 * externas nem nada que um XML malicioso pudesse pedir (XXE).
 *
 * O CUSTO REAL de cada item é o que a empresa pagou por ele, não o preço da
 * linha: valor dos produtos − desconto + frete + seguro + outras despesas +
 * IPI + ICMS-ST, tudo do próprio item (a SEFAZ exige o rateio item a item).
 */
import { gtinValido } from '../cadastro.js';

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;
const des = (t) => String(t ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&').trim();
/** O conteúdo da primeira <tag> dentro de `xml` (com ou sem prefixo de namespace). */
const tag = (xml, nome) => { const m = xml.match(new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`)); return m ? m[1] : null; };
const todas = (xml, nome) => [...xml.matchAll(new RegExp(`<(?:\\w+:)?${nome}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:\\w+:)?${nome}>`, 'g'))].map((m) => ({ corpo: m[1], abre: m[0].slice(0, m[0].indexOf('>') + 1) }));
const num = (xml, nome) => { const v = tag(xml, nome); return v === null ? 0 : Number(des(v)) || 0; };
const txt = (xml, nome) => { const v = tag(xml, nome); return v === null ? null : des(v); };

/** Lê a nota. Devolve { ok, ... } ou { erro } em português. */
export function leNotaXml(texto) {
  const xml = String(texto ?? '').replace(/^﻿/, '');
  if (xml.length > 2_000_000) return { erro: 'Arquivo grande demais para uma NF-e.' };
  if (/<!DOCTYPE|<!ENTITY/i.test(xml)) return { erro: 'Esse XML não é uma NF-e (tem DOCTYPE).' };
  const inf = todas(xml, 'infNFe')[0];
  if (!inf) return { erro: /<(?:\w+:)?(CFe|infCFe)\b/.test(xml) ? 'Esse é um cupom (CF-e SAT), não uma NF-e de compra.' : /<(?:\w+:)?infNFSe|<(?:\w+:)?CompNfse/.test(xml) ? 'Essa é uma nota de serviço (NFS-e): não tem mercadoria para o estoque.' : 'Não achei a NF-e nesse arquivo. Use o XML que o fornecedor mandou (termina em .xml).' };
  const corpo = inf.corpo;
  const idAttr = inf.abre.match(/Id="NFe(\d{44})"/);
  const chave = idAttr?.[1] ?? txt(xml, 'chNFe');
  if (!chave || !/^\d{44}$/.test(chave)) return { erro: 'A nota não tem a chave de acesso (44 números).' };
  const ide = tag(corpo, 'ide') ?? '';
  const emit = tag(corpo, 'emit') ?? '';
  const dest = tag(corpo, 'dest') ?? '';
  const modelo = txt(ide, 'mod');
  if (modelo && modelo !== '55') return { erro: modelo === '65' ? 'Essa é uma NFC-e (cupom de consumidor). Para entrada no estoque, peça a NF-e (modelo 55) ao fornecedor.' : `Modelo de nota ${modelo} não é NF-e.` };
  const tpNF = txt(ide, 'tpNF');
  const protocolo = txt(xml, 'cStat');
  const itens = todas(corpo, 'det').map((d) => {
    const nItem = Number(d.abre.match(/nItem="(\d+)"/)?.[1] ?? 0);
    const prod = tag(d.corpo, 'prod') ?? '';
    const imposto = tag(d.corpo, 'imposto') ?? '';
    const ipi = tag(imposto, 'IPI') ?? '';
    const icms = tag(imposto, 'ICMS') ?? '';
    const eans = [txt(prod, 'cEAN'), txt(prod, 'cEANTrib')].map((x) => String(x ?? '').replace(/\D/g, '')).filter((x) => x && gtinValido(x));
    const quantidade = num(prod, 'qCom');
    const bruto = num(prod, 'vProd');
    const frete = num(prod, 'vFrete'), seguro = num(prod, 'vSeg'), outras = num(prod, 'vOutro');
    const custoTotal = cent(bruto - num(prod, 'vDesc') + frete + seguro + outras + num(ipi, 'vIPI') + num(icms, 'vICMSST') + num(icms, 'vFCPST'));
    // rastro: lote e validade que o fornecedor informa (remédio, alimento, bebida)
    const rastro = todas(prod, 'rastro').map((r) => ({ lote: (txt(r.corpo, 'nLote') ?? '').slice(0, 40), quantidade: num(r.corpo, 'qLote'),
      validade: /^\d{4}-\d{2}-\d{2}$/.test(txt(r.corpo, 'dVal') ?? '') ? txt(r.corpo, 'dVal') : null })).filter((r) => r.lote);
    return {
      n: nItem, codigo: txt(prod, 'cProd'), ean: eans[0] ?? null, nome: (txt(prod, 'xProd') ?? '').replace(/\s+/g, ' ').slice(0, 120),
      ncm: /^\d{8}$/.test(txt(prod, 'NCM') ?? '') ? txt(prod, 'NCM') : null, cfop: txt(prod, 'CFOP'), cest: txt(prod, 'CEST'),
      unidade: (txt(prod, 'uCom') ?? 'UN').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'UN',
      quantidade, valorUnitario: num(prod, 'vUnCom'), bruto: cent(bruto), desconto: cent(num(prod, 'vDesc')), despesas: cent(frete + seguro + outras), custoTotal, rastro,
      custoUnitario: quantidade > 0 ? Math.round((custoTotal / quantidade) * 10000) / 10000 : 0,
    };
  }).filter((i) => i.quantidade > 0 && i.nome);
  if (!itens.length) return { erro: 'A nota não tem itens de mercadoria.' };
  const tot = tag(corpo, 'ICMSTot') ?? '';
  const duplicatas = todas(tag(corpo, 'cobr') ?? '', 'dup').map((d) => ({ numero: txt(d.corpo, 'nDup'), vencimento: (txt(d.corpo, 'dVenc') ?? '').slice(0, 10), valor: num(d.corpo, 'vDup') }))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.vencimento) && d.valor > 0);
  const emissao = (txt(ide, 'dhEmi') ?? txt(ide, 'dEmi') ?? '').slice(0, 10);
  return {
    ok: true, chave, numero: txt(ide, 'nNF'), serie: txt(ide, 'serie'), emissao: /^\d{4}-\d{2}-\d{2}$/.test(emissao) ? emissao : null,
    natureza: txt(ide, 'natOp'), devolucao: txt(ide, 'finNFe') === '4', saida: tpNF === '1', autorizada: protocolo === '100' || protocolo === '150' ? true : protocolo ? false : null,
    emitente: { cnpj: (txt(emit, 'CNPJ') ?? txt(emit, 'CPF') ?? '').replace(/\D/g, ''), nome: (txt(emit, 'xNome') ?? '').slice(0, 120), fantasia: txt(emit, 'xFant'),
      uf: txt(tag(emit, 'enderEmit') ?? '', 'UF'), cidade: txt(tag(emit, 'enderEmit') ?? '', 'xMun'), telefone: txt(tag(emit, 'enderEmit') ?? '', 'fone') },
    destinatario: (txt(dest, 'CNPJ') ?? txt(dest, 'CPF') ?? '').replace(/\D/g, '') || null,
    itens,
    totais: { produtos: num(tot, 'vProd'), frete: num(tot, 'vFrete'), seguro: num(tot, 'vSeg'), outras: num(tot, 'vOutro'), desconto: num(tot, 'vDesc'), ipi: num(tot, 'vIPI'), st: num(tot, 'vST'), nota: num(tot, 'vNF') },
    duplicatas,
  };
}

/**
 * Quantas unidades vêm em cada unidade da nota, pelo que a própria nota diz:
 * "DZ" = 12; caixa/pacote/fardo com "C/12", "CX 12", "COM 6 UN", "12X1L"…
 * Sem pista, 1. Pura.
 */
export function fatorSugerido(item) {
  const u = String(item?.unidade ?? '').toUpperCase();
  if (u === 'DZ' || u === 'DUZIA') return 12;
  if (!['CX', 'CAIXA', 'PCT', 'PC', 'PACOTE', 'FD', 'FARDO', 'KIT', 'DP', 'DISPLAY', 'EMB', 'BL', 'BLISTER'].includes(u)) return 1;
  const n = String(item?.nome ?? '').toUpperCase();
  const m = n.match(/\bC\s*\/\s*(\d{1,4})\b/) ?? n.match(/\b(?:CX|PCT|FD|FARDO|DISPLAY)\s*(?:COM\s*)?(\d{1,4})\b/) ?? n.match(/\bCOM\s+(\d{1,4})\s*(?:UN|UNID|UNIDADES|PC|PCS)?\b/) ?? n.match(/\b(\d{1,4})\s*X\s*\d/);
  const f = m ? Number(m[1]) : 1;
  return f >= 2 && f <= 1000 ? f : 1;
}

/** O nome do produto sem a embalagem da nota e sem CAIXA ALTA: "CAMISETA PRETA CX C/12" → "Camiseta Preta". Pura. */
export function nomeLimpo(nome) {
  const pequenas = new Set(['de', 'da', 'do', 'das', 'dos', 'e', 'com', 'para', 'em']);
  const sem = String(nome ?? '').replace(/\s+(CX|PCT|FD|FARDO|DISPLAY|EMB)\b.*$/i, '').replace(/\s+C\s*\/\s*\d+.*$/i, '').replace(/\s+/g, ' ').trim();
  const base = sem || String(nome ?? '').trim();
  if (base !== base.toUpperCase()) return base.slice(0, 120);
  return base.toLowerCase().split(' ').map((w, i) => (i > 0 && pequenas.has(w)) || /\d/.test(w) ? w : w.charAt(0).toUpperCase() + w.slice(1)).join(' ').slice(0, 120);
}

/**
 * Sugestão de preço de venda: custo × fator de margem, terminado em ,90 (o
 * jeito de preço de varejo). Pura.
 */
export function precoSugerido(custoUnitario, margem = 2) {
  const p = custoUnitario * margem;
  if (!(p > 0)) return 0;
  if (p < 5) return Math.round(p * 10) / 10;
  return Math.max(0.9, Math.floor(p) + 0.9);
}
