/**
 * DANFE NFC-e (o cupom de 80 mm) da NFC-e direta, montado do XML que nós
 * mesmos assinamos e guardamos — sem provedor. Segue o Manual do DANFE NFC-e:
 * emitente, itens, totais, pagamento, consulta pela chave (em grupos de 4),
 * consumidor, número/série/emissão, protocolo (ou "contingência") e o QR Code.
 * HTML sem script, para imprimir (Ctrl+P) ou abrir no celular.
 */
import { qrSvg } from '../pix.js';
import { MEIOS_FISCAIS } from './regras.js';

const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const un = (s) => String(s ?? '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');
const tag = (xml, t) => { const m = xml?.match(new RegExp(`<${t}>([^<]*)</${t}>`)); return m ? un(m[1]) : null; };
const blocos = (xml, t) => xml?.match(new RegExp(`<${t}[\\s>][\\s\\S]*?</${t}>`, 'g')) ?? [];
const reais = (v) => Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const qtd = (v) => Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const cnpj = (d) => String(d ?? '').replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5');
const cpf = (d) => String(d ?? '').replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, '$1.$2.$3-$4');
const dataHora = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)} ${iso.slice(11, 19)}` : '');
const NOME_PAG = Object.fromEntries(Object.values(MEIOS_FISCAIS).map((m) => [m.codigo, m.rotulo]));

/**
 * Os dados do cupom a partir do XML (pura): o mesmo conteúdo para o cupom em
 * HTML (navegador) e em ESC/POS (Zappy Agente, pdv/cupom.js).
 */
export function dadosDanfce(xml) {
  const emit = xml.match(/<emit>[\s\S]*?<\/emit>/)?.[0] ?? '';
  const ender = emit.match(/<enderEmit>[\s\S]*?<\/enderEmit>/)?.[0] ?? '';
  const dest = xml.match(/<dest>[\s\S]*?<\/dest>/)?.[0] ?? '';
  const ide = xml.match(/<ide>[\s\S]*?<\/ide>/)?.[0] ?? '';
  const tot = xml.match(/<ICMSTot>[\s\S]*?<\/ICMSTot>/)?.[0] ?? '';
  const pagXml = xml.match(/<pag>[\s\S]*?<\/pag>/)?.[0] ?? '';
  return {
    emitente: { nome: tag(emit, 'xNome'), cnpj: cnpj(tag(emit, 'CNPJ')), ie: tag(emit, 'IE'),
      endereco: `${tag(ender, 'xLgr') ?? ''}, ${tag(ender, 'nro') ?? ''} — ${tag(ender, 'xBairro') ?? ''} — ${tag(ender, 'xMun') ?? ''}/${tag(ender, 'UF') ?? ''}` },
    chave: xml.match(/Id="NFe(\d{44})"/)?.[1] ?? '',
    homologacao: tag(ide, 'tpAmb') === '2',
    numero: tag(ide, 'nNF'), serie: tag(ide, 'serie'), emissao: dataHora(tag(ide, 'dhEmi')),
    itens: blocos(xml, 'det').map((d) => ({ codigo: tag(d, 'cProd'), descricao: tag(d, 'xProd'), qtd: Number(tag(d, 'qCom')), un: tag(d, 'uCom'),
      unitario: Number(tag(d, 'vUnCom')), total: Number(tag(d, 'vProd')), desconto: Number(tag(d, 'vDesc') ?? 0) })),
    totais: { produtos: Number(tag(tot, 'vProd')), desconto: Number(tag(tot, 'vDesc') ?? 0), total: Number(tag(tot, 'vNF')) },
    pagamentos: blocos(xml, 'detPag').map((p) => ({ nome: tag(p, 'xPag') ?? NOME_PAG[tag(p, 'tPag')] ?? tag(p, 'tPag'), valor: Number(tag(p, 'vPag')) })),
    troco: Number(tag(pagXml, 'vTroco') ?? 0),
    consumidor: tag(dest, 'CPF') ? `CPF ${cpf(tag(dest, 'CPF'))}` : tag(dest, 'CNPJ') ? `CNPJ ${cnpj(tag(dest, 'CNPJ'))}` : null,
    consumidorNome: tag(dest, 'xNome'),
    qr: tag(xml, 'qrCode'), urlChave: tag(xml, 'urlChave'),
    protocolo: tag(xml, 'nProt'), autorizacao: dataHora(tag(xml.match(/<infProt>[\s\S]*?<\/infProt>/)?.[0] ?? '', 'dhRecbto')),
    infCpl: tag(xml, 'infCpl'),
  };
}

export function danfce(xml, { contingencia = false, cancelada = false } = {}) {
  const emit = xml.match(/<emit>[\s\S]*?<\/emit>/)?.[0] ?? '';
  const ender = emit.match(/<enderEmit>[\s\S]*?<\/enderEmit>/)?.[0] ?? '';
  const dest = xml.match(/<dest>[\s\S]*?<\/dest>/)?.[0] ?? '';
  const ide = xml.match(/<ide>[\s\S]*?<\/ide>/)?.[0] ?? '';
  const tot = xml.match(/<ICMSTot>[\s\S]*?<\/ICMSTot>/)?.[0] ?? '';
  const chave = xml.match(/Id="NFe(\d{44})"/)?.[1] ?? '';
  const homolog = tag(ide, 'tpAmb') === '2';
  const itens = blocos(xml, 'det').map((d) => ({
    cod: tag(d, 'cProd'), desc: tag(d, 'xProd'), q: tag(d, 'qCom'), u: tag(d, 'uCom'), vu: tag(d, 'vUnCom'), vp: tag(d, 'vProd'), vd: tag(d, 'vDesc'),
  }));
  const pags = blocos(xml, 'detPag').map((p) => ({ t: tag(p, 'tPag'), x: tag(p, 'xPag'), v: tag(p, 'vPag') }));
  const troco = tag(xml.match(/<pag>[\s\S]*?<\/pag>/)?.[0] ?? '', 'vTroco');
  const qr = tag(xml, 'qrCode');
  const urlChave = tag(xml, 'urlChave');
  const nProt = tag(xml, 'nProt');
  const dhRecbto = tag(xml.match(/<infProt>[\s\S]*?<\/infProt>/)?.[0] ?? '', 'dhRecbto');
  const doc = tag(dest, 'CPF') ? `CPF ${cpf(tag(dest, 'CPF'))}` : tag(dest, 'CNPJ') ? `CNPJ ${cnpj(tag(dest, 'CNPJ'))}` : null;
  const linhas = itens.map((i) => `<tr><td colspan="4">${esc(i.cod)} ${esc(i.desc)}</td></tr>
    <tr class="n"><td>${qtd(i.q)} ${esc(i.u)} x ${reais(i.vu)}</td><td></td><td></td><td class="v">${reais(i.vp)}</td></tr>${i.vd ? `<tr class="n"><td colspan="3">desconto</td><td class="v">-${reais(i.vd)}</td></tr>` : ''}`).join('');
  const aviso = (t) => `<div class="aviso">${t}</div>`;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>NFC-e ${esc(tag(ide, 'nNF'))}</title>
<style>body{font:12px/1.35 'Courier New',monospace;color:#000;background:#fff;margin:0}main{width:76mm;max-width:100%;margin:0 auto;padding:4mm 2mm}
.c{text-align:center}.b{font-weight:700}hr{border:0;border-top:1px dashed #000;margin:6px 0}table{width:100%;border-collapse:collapse}td{vertical-align:top;padding:0}
.v{text-align:right;white-space:nowrap}.n td{padding-bottom:3px}.aviso{border:1px solid #000;padding:4px;text-align:center;font-weight:700;margin:6px 0}
.qr{display:flex;justify-content:center;margin:6px 0}.qr svg{width:38mm;height:38mm}.chave{word-spacing:2px;text-align:center}
@media print{@page{size:80mm auto;margin:0}}</style></head><body><main>
<div class="c b">${esc(tag(emit, 'xNome'))}</div>
<div class="c">CNPJ ${esc(cnpj(tag(emit, 'CNPJ')))} · IE ${esc(tag(emit, 'IE'))}</div>
<div class="c">${esc(tag(ender, 'xLgr'))}, ${esc(tag(ender, 'nro'))} — ${esc(tag(ender, 'xBairro'))} — ${esc(tag(ender, 'xMun'))}/${esc(tag(ender, 'UF'))}</div>
<hr><div class="c b">Documento Auxiliar da Nota Fiscal de Consumidor Eletrônica</div>
${homolog ? aviso('EMITIDA EM AMBIENTE DE HOMOLOGAÇÃO — SEM VALOR FISCAL') : ''}
${cancelada ? aviso('NFC-e CANCELADA') : ''}
<hr><table>${linhas}</table><hr>
<table><tr><td>Qtde. total de itens</td><td class="v">${itens.length}</td></tr>
<tr><td>Valor total R$</td><td class="v">${reais(tag(tot, 'vProd'))}</td></tr>
${Number(tag(tot, 'vDesc')) > 0 ? `<tr><td>Desconto R$</td><td class="v">-${reais(tag(tot, 'vDesc'))}</td></tr>` : ''}
<tr class="b"><td>Valor a pagar R$</td><td class="v">${reais(tag(tot, 'vNF'))}</td></tr>
<tr><td>FORMA DE PAGAMENTO</td><td class="v">VALOR PAGO R$</td></tr>
${pags.map((p) => `<tr><td>${esc(p.x ?? NOME_PAG[p.t] ?? p.t)}</td><td class="v">${reais(p.v)}</td></tr>`).join('')}
${troco ? `<tr><td>Troco R$</td><td class="v">${reais(troco)}</td></tr>` : ''}</table><hr>
<div class="c b">Consulte pela Chave de Acesso em</div><div class="c">${esc(urlChave)}</div>
<div class="chave">${esc(chave.replace(/(\d{4})(?=\d)/g, '$1 '))}</div><hr>
<div class="c">${doc ? `CONSUMIDOR — ${esc(doc)}${tag(dest, 'xNome') ? ` — ${esc(tag(dest, 'xNome'))}` : ''}` : 'CONSUMIDOR NÃO IDENTIFICADO'}</div><hr>
<div class="c b">NFC-e nº ${esc(tag(ide, 'nNF'))} Série ${esc(tag(ide, 'serie'))} ${esc(dataHora(tag(ide, 'dhEmi')))}</div>
${contingencia ? aviso('EMITIDA EM CONTINGÊNCIA<br>Pendente de autorização') : nProt ? `<div class="c">Protocolo de autorização: ${esc(nProt)}<br>Data de autorização: ${esc(dataHora(dhRecbto))}</div>` : ''}
${qr ? `<div class="qr">${qrSvg(qr, { tamanho: 180 })}</div>` : ''}
${tag(xml, 'infCpl') ? `<hr><div class="c">${esc(tag(xml, 'infCpl'))}</div>` : ''}
</main></body></html>`;
}
