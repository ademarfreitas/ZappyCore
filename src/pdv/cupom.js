/**
 * O cupom que sai SOZINHO depois da venda no PDV (impressão automática).
 *
 * Qual documento: a NFC-e da venda quando houver (autorizada, ou em
 * contingência — já vale como documento), senão o recibo NÃO fiscal. Se a
 * NFC-e ainda está sendo emitida, espera alguns segundos; sem resposta, sai o
 * recibo (a nota pode ser reimpressa depois em Vendas do caixa).
 *
 * Dois formatos do MESMO conteúdo (o modelo):
 *   · HTML 80/58 mm para o navegador imprimir (Fase 1, Chrome com impressão
 *     silenciosa; a gaveta abre pelo driver da impressora);
 *   · ESC/POS para o Zappy Agente (Fase 2): texto, QR Code nativo, guilhotina
 *     e o pulso da gaveta SÓ quando a venda teve dinheiro.
 */
import { gunzipSync } from 'node:zlib';
import { consulta } from '../banco.js';
import { dadosDanfce } from '../fiscal/danfce.js';
import { vendaParaRecibo, BANDEIRAS } from './venda.js';
import { FORMAS } from './caixa.js';
import { qrSvg } from '../pix.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const reais = (v) => Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtd = (v) => Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const espera = (ms) => new Promise((ok) => setTimeout(ok, ms));

// ------------------------------------------------------------------ o modelo

/** Recibo não fiscal (pura): a venda do PDV + a empresa. */
export function modeloDoRecibo(v, empresa) {
  const nomeForma = (p) => `${FORMAS[p.forma] ?? p.forma}${p.bandeira ? ` ${BANDEIRAS[p.bandeira] ?? ''}` : ''}${p.parcelas > 1 ? ` ${p.parcelas}x` : ''}`;
  const bruto = v.itens.reduce((s, i) => s + i.quantidade * i.preco, 0);
  return {
    tipo: 'recibo',
    emitente: { nome: empresa?.negocio_nome ?? '', cnpj: empresa?.cnpj ?? null, endereco: empresa?.endereco ?? null },
    titulo: `RECIBO DA VENDA Nº ${v.numero}`,
    aviso: 'NÃO É DOCUMENTO FISCAL',
    itens: v.itens.map((i) => ({ descricao: i.descricao, qtd: i.quantidade, un: 'UN', unitario: i.preco, total: i.quantidade * i.preco, desconto: i.desconto ?? 0 })),
    totais: { produtos: bruto, desconto: v.desconto ?? 0, total: v.total },
    pagamentos: v.pagamentos.map((p) => ({ nome: nomeForma(p), valor: p.recebido ?? p.valor })),
    troco: v.pagamentos.reduce((s, p) => s + (p.troco ?? 0), 0),
    consumidor: v.cliente ? `CLIENTE: ${v.cliente}` : null,
    linhas: [`Caixa ${v.caixa ?? ''} · ${v.operador ?? ''}`.trim(), new Date(v.criado_em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' })],
    qr: null,
    dinheiro: v.pagamentos.some((p) => p.forma === 'dinheiro'),
  };
}

/** NFC-e (pura): o XML guardado → o modelo do cupom fiscal. */
export function modeloDaNfce(xml, { contingencia = false, dinheiro = false } = {}) {
  const d = dadosDanfce(xml);
  return {
    tipo: 'nfce',
    emitente: { nome: d.emitente.nome, cnpj: d.emitente.cnpj, ie: d.emitente.ie, endereco: d.emitente.endereco },
    titulo: 'Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica',
    aviso: [d.homologacao ? 'EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO — SEM VALOR FISCAL' : null, contingencia ? 'EMITIDA EM CONTINGÊNCIA — Pendente de autorização' : null].filter(Boolean).join('\n') || null,
    itens: d.itens,
    totais: d.totais,
    pagamentos: d.pagamentos,
    troco: d.troco,
    consumidor: d.consumidor ? `CONSUMIDOR — ${d.consumidor}${d.consumidorNome ? ` — ${d.consumidorNome}` : ''}` : 'CONSUMIDOR NÃO IDENTIFICADO',
    linhas: [
      'Consulte pela Chave de Acesso em', d.urlChave, d.chave.replace(/(\d{4})(?=\d)/g, '$1 '),
      `NFC-e nº ${d.numero} Série ${d.serie} ${d.emissao}`,
      contingencia ? null : d.protocolo ? `Protocolo: ${d.protocolo} ${d.autorizacao}` : null,
    ].filter(Boolean),
    qr: d.qr,
    rodape: d.infCpl,
    dinheiro,
  };
}

/** Um cupom de teste (para conferir impressora, papel, acentos, QR e guilhotina). Pura. */
export function modeloTeste(empresa = '') {
  return {
    tipo: 'teste', emitente: { nome: empresa || 'SUA EMPRESA', cnpj: null, endereco: 'Teste de impressão — Zappy Core' },
    titulo: 'CUPOM DE TESTE', aviso: 'NÃO É DOCUMENTO FISCAL',
    itens: [{ descricao: 'Pão de queijo (ação, açúcar, ÇÃÕÉ)', qtd: 2, un: 'UN', unitario: 4.5, total: 9, desconto: 0 }],
    totais: { produtos: 9, desconto: 0, total: 9 }, pagamentos: [{ nome: 'Dinheiro', valor: 10 }], troco: 1,
    consumidor: null, linhas: ['Se este cupom saiu inteiro, com acentos e QR legível, está tudo certo.'], qr: 'https://zappycore.com.br', dinheiro: true,
  };
}

/**
 * O cupom de uma venda: { modelo, nota } — NFC-e se houver (espera até
 * `esperaMs` enquanto ela é emitida), senão o recibo.
 */
export async function cupomDaVenda(casaId, vendaId, { esperaMs = 6000, passo = 500 } = {}) {
  const v = await vendaParaRecibo(casaId, vendaId);
  if (!v) return null;
  const empresa = (await consulta(`SELECT c.negocio_nome, c.cnpj FROM casa c WHERE c.id = $1`, [casaId])).rows[0];
  const dinheiro = v.pagamentos.some((p) => p.forma === 'dinheiro');
  const recibo = modeloDoRecibo(v, empresa);
  const troco = recibo.troco;
  const fim = Date.now() + esperaMs;
  for (;;) {
    const n = (await consulta(
      `SELECT id, status, xml, xml_contingencia FROM nota_fiscal WHERE casa_id = $1 AND venda_id = $2 AND modelo = 'nfce'
          AND status IN ('processando', 'autorizada') ORDER BY criado_em DESC LIMIT 1`, [casaId, vendaId])).rows[0];
    // o XML da NFC-e leva o valor líquido de cada forma: o recebido e o troco vêm da venda
    const comTroco = (mod) => ({ ...mod, troco: mod.troco || troco, pagamentos: troco > 0 ? recibo.pagamentos : mod.pagamentos });
    if (n?.status === 'autorizada' && n.xml) return { modelo: comTroco(modeloDaNfce(gunzipSync(n.xml).toString('utf8'), { dinheiro })), nota: n.id };
    if (n?.xml_contingencia) {
      const g = JSON.parse(gunzipSync(n.xml_contingencia).toString('utf8'));
      return { modelo: comTroco(modeloDaNfce(g.contingencia, { contingencia: true, dinheiro })), nota: n.id };
    }
    // sem nota, ou a nota ainda indo: espera um pouco (só se há o que esperar)
    const emitindo = n?.status === 'processando' || (await notaVaiSair(casaId, vendaId));
    if (!emitindo || Date.now() >= fim) break;
    await espera(passo);
  }
  return { modelo: recibo, nota: null };
}

/** A empresa emite NFC-e sozinha ao vender? (então vale esperar pela nota) */
async function notaVaiSair(casaId, vendaId) {
  const r = (await consulta(`SELECT f.emite_nfce AND f.emite_ao_vender AS sai,
      EXISTS (SELECT 1 FROM nota_fiscal WHERE casa_id = $1 AND venda_id = $2 AND modelo = 'nfce' AND status IN ('rascunho', 'rejeitada', 'descartada')) AS parou
      FROM fiscal_config f WHERE f.casa_id = $1`, [casaId, vendaId])).rows[0];
  return !!r?.sai && !r.parou;
}

// ------------------------------------------------------------------ HTML

/**
 * O cupom em HTML para imprimir (80 ou 58 mm). `auto`: imprime ao abrir (script
 * com nonce) e avisa a página do PDV (postMessage) quando terminou.
 */
export function htmlDoCupom(m, { nonce, auto = false, vias = 1, largura = 80 } = {}) {
  const tabela = m.itens.map((i) => `<tr><td colspan="2">${i.codigo ? `${esc(i.codigo)} ` : ''}${esc(i.descricao)}</td></tr>
    <tr class="n"><td>${qtd(i.qtd)} ${esc(i.un)} x ${reais(i.unitario)}</td><td class="v">${reais(i.total)}</td></tr>${i.desconto > 0 ? `<tr class="n"><td>desconto</td><td class="v">-${reais(i.desconto)}</td></tr>` : ''}`).join('');
  const via = `<section class="via">
<div class="c b">${esc(m.emitente.nome)}</div>
${m.emitente.cnpj ? `<div class="c">CNPJ ${esc(m.emitente.cnpj)}${m.emitente.ie ? ` · IE ${esc(m.emitente.ie)}` : ''}</div>` : ''}
${m.emitente.endereco ? `<div class="c">${esc(m.emitente.endereco)}</div>` : ''}
<hr><div class="c b">${esc(m.titulo)}</div>${m.aviso ? `<div class="aviso">${esc(m.aviso).replace(/\n/g, '<br>')}</div>` : ''}
<hr><table>${tabela}</table><hr>
<table><tr><td>Qtde. total de itens</td><td class="v">${m.itens.length}</td></tr>
<tr><td>Valor total R$</td><td class="v">${reais(m.totais.produtos)}</td></tr>
${m.totais.desconto > 0 ? `<tr><td>Desconto R$</td><td class="v">-${reais(m.totais.desconto)}</td></tr>` : ''}
<tr class="b"><td>Valor a pagar R$</td><td class="v">${reais(m.totais.total)}</td></tr>
${m.pagamentos.map((p) => `<tr><td>${esc(p.nome)}</td><td class="v">${reais(p.valor)}</td></tr>`).join('')}
${m.troco > 0 ? `<tr class="b"><td>Troco R$</td><td class="v">${reais(m.troco)}</td></tr>` : ''}</table><hr>
${m.consumidor ? `<div class="c">${esc(m.consumidor)}</div><hr>` : ''}
${m.linhas.map((l) => `<div class="c">${esc(l)}</div>`).join('')}
${m.qr ? `<div class="qr">${qrSvg(m.qr, { tamanho: 180 })}</div>` : ''}
${m.rodape ? `<hr><div class="c">${esc(m.rodape)}</div>` : ''}
</section>`;
  const script = auto ? `<script nonce="${esc(nonce)}">window.addEventListener('load',function(){setTimeout(function(){window.print();try{parent.postMessage({zappy:'impresso'},location.origin);}catch(e){}},150);});</script>` : '';
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Cupom</title>
<style>body{font:12px/1.35 'Courier New',monospace;color:#000;background:#fff;margin:0}.via{width:${largura === 58 ? 54 : 76}mm;max-width:100%;margin:0 auto;padding:3mm 2mm;page-break-after:always}
.via:last-child{page-break-after:auto}.c{text-align:center}.b{font-weight:700}hr{border:0;border-top:1px dashed #000;margin:5px 0}table{width:100%;border-collapse:collapse}
td{vertical-align:top;padding:0}.v{text-align:right;white-space:nowrap}.n td{padding-bottom:2px}.aviso{border:1px solid #000;padding:3px;text-align:center;font-weight:700;margin:5px 0}
.qr{display:flex;justify-content:center;margin:6px 0}.qr svg{width:36mm;height:36mm}@media print{@page{size:${largura}mm auto;margin:0}}</style></head><body>
${Array.from({ length: Math.max(1, Math.min(3, vias)) }, () => via).join('')}${script}</body></html>`;
}

// ------------------------------------------------------------------ ESC/POS

/** A porta do Zappy Agente (só no próprio computador do caixa: 127.0.0.1). */
export const PORTA_AGENTE = 17890;

const ESC = 0x1b, GS = 0x1d;
/** Acentos para a página de código 850 (a das impressoras térmicas brasileiras: Elgin, Bematech, Epson, POS-80). */
const CP850 = { Ç: 0x80, ü: 0x81, é: 0x82, â: 0x83, ä: 0x84, à: 0x85, ç: 0x87, ê: 0x88, ë: 0x89, è: 0x8a, ï: 0x8b, î: 0x8c, ì: 0x8d, Ä: 0x8e, É: 0x90,
  ô: 0x93, ö: 0x94, ò: 0x95, û: 0x96, ù: 0x97, Ö: 0x99, Ü: 0x9a, á: 0xa0, í: 0xa1, ó: 0xa2, ú: 0xa3, ñ: 0xa4, Ñ: 0xa5, ª: 0xa6, º: 0xa7,
  Á: 0xb5, Â: 0xb6, À: 0xb7, ã: 0xc6, Ã: 0xc7, Ê: 0xd2, Í: 0xd6, Î: 0xd7, Ó: 0xe0, Ô: 0xe2, õ: 0xe4, Õ: 0xe5, Ú: 0xe9, Û: 0xea, '—': 0x2d, '–': 0x2d, '·': 0xfa };
export function cp850(texto) {
  const out = [];
  for (const ch of String(texto ?? '')) {
    const c = ch.codePointAt(0);
    if (c < 0x80) out.push(c);
    else if (CP850[ch] !== undefined) out.push(CP850[ch]);
    else out.push(ch.normalize('NFD').replace(/[̀-ͯ]/g, '').charCodeAt(0) < 0x80 ? ch.normalize('NFD').replace(/[̀-ͯ]/g, '').charCodeAt(0) : 0x3f);
  }
  return out;
}

/** Linha com texto à esquerda e valor à direita, na largura do papel. */
const linha2 = (esq, dir, col) => {
  const d = String(dir), e = String(esq).slice(0, Math.max(1, col - d.length - 1));
  return e + ' '.repeat(Math.max(1, col - e.length - d.length)) + d;
};
const quebra = (t, col) => { const s = String(t ?? ''); const r = []; for (let i = 0; i < s.length; i += col) r.push(s.slice(i, i + col)); return r.length ? r : ['']; };

/**
 * O cupom em ESC/POS (pura) → Buffer. `colunas`: 48 (80 mm) ou 32 (58 mm).
 * `gaveta`: manda o pulso da gaveta (ESC p) antes de imprimir. `qrNativo`: QR
 * pelo comando da impressora (GS ( k); sem ele, a URL vai impressa em texto.
 */
export function escpos(m, { colunas = 48, gaveta = false, corte = true, qrNativo = true, vias = 1 } = {}) {
  const b = [];
  const cmd = (...x) => b.push(...x);
  const txt = (t) => b.push(...cp850(t), 0x0a);
  const centro = () => cmd(ESC, 0x61, 1), esquerda = () => cmd(ESC, 0x61, 0);
  const negrito = (on) => cmd(ESC, 0x45, on ? 1 : 0);
  const traco = () => txt('-'.repeat(colunas));
  cmd(ESC, 0x40); // inicializa
  cmd(ESC, 0x74, 2); // página de código 850
  if (gaveta) cmd(ESC, 0x70, 0, 25, 250); // pulso na gaveta (pino 2)
  for (let v = 0; v < Math.max(1, Math.min(3, vias)); v++) {
    centro(); negrito(true); quebra(m.emitente.nome, colunas).forEach(txt); negrito(false);
    if (m.emitente.cnpj) txt(`CNPJ ${m.emitente.cnpj}${m.emitente.ie ? ` IE ${m.emitente.ie}` : ''}`);
    if (m.emitente.endereco) quebra(m.emitente.endereco, colunas).forEach(txt);
    traco(); negrito(true); quebra(m.titulo, colunas).forEach(txt); negrito(false);
    if (m.aviso) { String(m.aviso).split('\n').forEach((a) => quebra(a, colunas).forEach(txt)); }
    traco(); esquerda();
    for (const i of m.itens) {
      quebra(`${i.codigo ? `${i.codigo} ` : ''}${i.descricao}`, colunas).forEach(txt);
      txt(linha2(`  ${qtd(i.qtd)} ${i.un} x ${reais(i.unitario)}`, reais(i.total), colunas));
      if (i.desconto > 0) txt(linha2('  desconto', `-${reais(i.desconto)}`, colunas));
    }
    traco();
    txt(linha2('Qtde. total de itens', String(m.itens.length), colunas));
    txt(linha2('Valor total R$', reais(m.totais.produtos), colunas));
    if (m.totais.desconto > 0) txt(linha2('Desconto R$', `-${reais(m.totais.desconto)}`, colunas));
    negrito(true); txt(linha2('Valor a pagar R$', reais(m.totais.total), colunas)); negrito(false);
    for (const p of m.pagamentos) txt(linha2(p.nome, reais(p.valor), colunas));
    if (m.troco > 0) { negrito(true); txt(linha2('Troco R$', reais(m.troco), colunas)); negrito(false); }
    traco(); centro();
    if (m.consumidor) { quebra(m.consumidor, colunas).forEach(txt); traco(); }
    for (const l of m.linhas) quebra(l, colunas).forEach(txt);
    if (m.qr) {
      if (qrNativo) {
        const dados = Buffer.from(m.qr, 'latin1');
        const n = dados.length + 3;
        cmd(GS, 0x28, 0x6b, 4, 0, 0x31, 0x41, 0x32, 0x00); // modelo 2
        cmd(GS, 0x28, 0x6b, 3, 0, 0x31, 0x43, colunas >= 48 ? 5 : 4); // tamanho do módulo
        cmd(GS, 0x28, 0x6b, 3, 0, 0x31, 0x45, 0x30); // correção L
        cmd(GS, 0x28, 0x6b, n & 0xff, (n >> 8) & 0xff, 0x31, 0x50, 0x30, ...dados); // guarda os dados
        cmd(GS, 0x28, 0x6b, 3, 0, 0x31, 0x51, 0x30); // imprime
        cmd(0x0a);
      } else quebra(m.qr, colunas).forEach(txt);
    }
    if (m.rodape) { traco(); quebra(m.rodape, colunas).forEach(txt); }
    cmd(0x0a, 0x0a, 0x0a);
    if (corte) cmd(GS, 0x56, 0x42, 0); // corte parcial com avanço
  }
  return Buffer.from(b);
}

/**
 * Sem o agente, a gaveta só abre pelo driver da impressora ("abrir gaveta ao
 * imprimir"): uma impressão mínima (uma linha) faz o driver mandar o pulso.
 */
export function htmlGaveta({ nonce }) {
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><title>Gaveta</title><style>body{margin:0;font:10px monospace}@media print{@page{size:80mm 8mm;margin:0}}</style></head>
<body>.<script nonce="${esc(nonce)}">window.addEventListener('load',function(){window.print();});</script></body></html>`;
}

/** Só o pulso da gaveta (botão "Abrir gaveta"). */
export const escposGaveta = () => Buffer.from([ESC, 0x40, ESC, 0x70, 0, 25, 250]);

/** Abre a gaveta nesta venda? 'dinheiro' (padrão: só com dinheiro), 'sempre' ou 'nunca'. */
export const abreGaveta = (regra, m) => regra === 'sempre' || (regra !== 'nunca' && !!m?.dinheiro);
