/**
 * As telas da cobrança: a régua automática (/cobranca/regua).
 *
 * Formulário comum, POST e recarrega, como o resto do sistema. A mensagem de
 * cada cliente aparece inteira antes de sair: cobrança é a voz da empresa
 * falando com o cliente dela, e o dono precisa ver o que vai.
 */
import { esc, moldura, topo, SCRIPT } from '../html.js';
import { ETAPAS_POSSIVEIS, nomeDaEtapa } from './regua.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const quando = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '');
const CANAL = { automatico: 'pelo Zappy (sozinho)', aprovado: 'pelo Zappy (aprovado)', link: 'pelo seu WhatsApp' };

const ESTILO = `
.etapas{display:flex;flex-wrap:wrap;gap:8px;margin:6px 0 4px}
.etapas label{display:flex;align-items:center;gap:6px;border:1px solid var(--borda);border-radius:999px;padding:6px 12px;font-size:13px;cursor:pointer}
.modo{display:flex;flex-direction:column;gap:8px;margin:8px 0}
.modo label{display:flex;gap:10px;align-items:flex-start;border:1px solid var(--borda);border-radius:10px;padding:10px 12px;font-size:14px}
.cob{border:1px solid var(--borda);border-radius:12px;padding:14px 16px;margin-top:12px;background:#fff}
.cob .cab{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:baseline}
.cob pre{white-space:pre-wrap;font:inherit;font-size:13px;background:var(--fundo, #F6F7F9);border-radius:8px;padding:10px 12px;margin:10px 0;max-height:260px;overflow:auto}
.cob .acoes{display:flex;gap:8px;flex-wrap:wrap}
.cob form{display:inline}
.hist{width:100%;border-collapse:collapse;font-size:13px}
.hist td,.hist th{padding:7px 6px;border-bottom:1px solid var(--borda);text-align:left}
`;

/**
 * `r` = { cfg, lista, historico, saidos, temModelo, podeConfigurar, temPix }
 */
export function paginaRegua({ dono, plano, nonce, form, r, aviso = null, erro = null }) {
  const hid = `<input type="hidden" name="form" value="${esc(form)}">`;
  const { cfg } = r;
  const marcada = new Set(cfg.etapas);
  const estado = cfg.ligada
    ? `<div class="estado ok"><span class="ic">✅</span><div><b>Ligada · ${cfg.modo === 'automatico' ? (r.temModelo ? 'envia sozinha' : 'envia sozinha assim que o WhatsApp liberar o modelo') : 'você aprova antes'}</b>Etapas: ${cfg.etapas.map(nomeDaEtapa).join(', ')}. Segunda a sábado, das 9h às 19h.</div></div>`
    : '<div class="estado"><span class="ic">⏸️</span><div><b>Desligada</b>Nenhuma mensagem sai. Ligue abaixo e escolha os dias.</div></div>';

  const config = r.podeConfigurar ? `
  <form method="post" action="/cobranca/regua" style="margin-top:14px">${hid}<input type="hidden" name="acao" value="config">
    <label style="display:flex;gap:8px;align-items:center;font-weight:600"><input type="checkbox" name="ligada" value="1"${cfg.ligada ? ' checked' : ''}> Ligar a cobrança automática</label>
    <div class="dica" style="margin-top:10px">Em quais dias, em relação ao vencimento:</div>
    <div class="etapas">${ETAPAS_POSSIVEIS.map((e) => `<label><input type="checkbox" name="etapa" value="${e}"${marcada.has(e) ? ' checked' : ''}> ${esc(nomeDaEtapa(e))}</label>`).join('')}</div>
    <div class="modo">
      <label><input type="radio" name="modo" value="aprovar"${cfg.modo === 'aprovar' ? ' checked' : ''}><span><b>Eu aprovo antes</b><br><span class="dica">A lista fica pronta aqui (e eu recebo um aviso no WhatsApp). Aprovo uma a uma, ou abro no meu WhatsApp.</span></span></label>
      <label><input type="radio" name="modo" value="automatico"${cfg.modo === 'automatico' ? ' checked' : ''}><span><b>Envia sozinha</b><br><span class="dica">O Zappy manda pelo número dele, no dia certo, sem passar por mim.${r.temModelo ? '' : ' Enquanto a Meta não libera a mensagem-modelo de cobrança, a lista continua vindo para aprovar.'}</span></span></label>
    </div>
    <button class="bt" type="submit">Salvar</button>
  </form>` : '<div class="dica" style="margin-top:10px">Só quem cuida da empresa liga, desliga e muda os dias.</div>';

  const cartao = (g) => `<div class="cob">
    <div class="cab"><div><b>${esc(g.cliente)}</b> · ${reais(g.total)} <span class="dica">· ${esc(nomeDaEtapa(g.etapa))} do vencimento</span></div><div class="dica">${g.itens.length} ${g.itens.length === 1 ? 'conta' : 'contas'}</div></div>
    <pre>${esc(g.texto)}</pre>
    <div class="acoes">
      ${r.temModelo ? `<form method="post" action="/cobranca/regua">${hid}<input type="hidden" name="acao" value="aprovar"><input type="hidden" name="grupo" value="${esc(g.grupo)}"><button class="bt" type="submit">Enviar pelo Zappy</button></form>` : ''}
      ${g.telefone ? `<a class="bt2" href="/cobranca/regua/${esc(g.grupo)}/abrir" target="_blank" rel="noopener noreferrer">Abrir no meu WhatsApp</a>` : '<span class="dica">sem telefone válido</span>'}
      <form method="post" action="/cobranca/regua">${hid}<input type="hidden" name="acao" value="descartar"><input type="hidden" name="grupo" value="${esc(g.grupo)}"><button class="bt2" type="submit">Não mandar</button></form>
    </div>
  </div>`;

  const corpo = `${topo(dono, 'financeiro', '', plano)}
<style>${ESTILO}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Cobrança automática</h1>
    <div class="dica">O Zappy lembra seus clientes das contas pelo WhatsApp: antes de vencer, no dia e depois. Para quando a conta é paga, e quem responder SAIR não recebe mais.</div></div>
    <a class="bt2" href="/relatorios/inadimplentes">Quem me deve</a></div>
  ${aviso ? `<div class="feito" style="margin-bottom:12px">${esc(aviso)}</div>` : ''}${erro ? `<div class="aviso" style="margin-bottom:12px">${esc(erro)}</div>` : ''}

  <section class="cx"><h2>Como funciona</h2>
    ${estado}
    ${r.temPix ? '' : '<div class="dica" style="margin-top:8px">Dica: cadastre a <a href="/empresa#f_pix_chave">chave Pix</a> da empresa — ela vai na mensagem e o cliente paga na hora.</div>'}
    ${config}
  </section>

  <section class="cx" style="margin-top:14px"><h2>Para aprovar${r.lista.length ? ` (${r.lista.length})` : ''}</h2>
    ${r.lista.length ? r.lista.map(cartao).join('') : '<div class="dica">Nada esperando. As cobranças do dia aparecem aqui a partir das 9h.</div>'}
  </section>

  <section class="cx" style="margin-top:14px"><h2>Enviadas</h2>
    ${r.historico.length ? `<table class="hist"><tr><th>Cliente</th><th>Quando</th><th>Etapa</th><th>Como</th></tr>${r.historico.map((h) => `<tr><td>${esc(h.cliente)}${h.saiu ? ' <span class="dica">· pediu para sair</span>' : ''}</td><td>${esc(quando(h.enviado_em))}</td><td>${esc(nomeDaEtapa(h.etapa))}</td><td>${esc(CANAL[h.canal] ?? '')}</td></tr>`).join('')}</table>` : '<div class="dica">Nenhuma ainda.</div>'}
  </section>

  ${r.saidos.length ? `<section class="cx" style="margin-top:14px"><h2>Pediram para sair (${r.saidos.length})</h2>
    <div class="dica">Responderam SAIR a uma cobrança. Não recebem mais cobrança automática nem campanha. A conta continua em aberto: cobre pessoalmente.</div>
    <div class="dica" style="margin-top:6px">${r.saidos.map((c) => esc(c.nome)).join(' · ')}</div></section>` : ''}
</main>`;
  return moldura(`Cobrança automática · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT);
}

// =================================================================== boletos

const STATUS_BOLETO = {
  gerado: 'gerado · falta mandar ao banco', remessa: 'na remessa · esperando o banco', registrado: 'registrado no banco',
  pago: 'pago', baixado: 'baixado pelo banco', recusado: 'recusado pelo banco',
};
const dataBr = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/** Lê o arquivo de retorno no navegador e põe o texto no campo (sem multipart — como em html-importar.js). */
const SCRIPT_RETORNO = `
(function(){
  var f=document.getElementById('f-retorno');if(!f)return;
  var arq=f.querySelector('input[type=file]'),txt=f.querySelector('textarea');
  arq.addEventListener('change',function(){var a=arq.files[0];if(!a)return;
    if(a.size>900000){alert('Arquivo grande demais.');arq.value='';return;}
    var r=new FileReader();r.onload=function(){txt.value=String(r.result).replace(/^\\uFEFF/,'');f.submit();};r.readAsText(a,'latin1');});
})();`;

/**
 * Cobrança → Boletos. `r` = { cfg, valores, erros, contas, boletos, arquivos,
 * retorno (o resumo do último importado), podeConfigurar, bancos }
 */
export function paginaBoletos({ dono, plano, nonce, form, r, aviso = null, erro = null }) {
  const hid = `<input type="hidden" name="form" value="${esc(form)}">`;
  const v = r.valores ?? {};
  const cfg = r.cfg;
  const campo = (k, rot, val, extra = '') => `<label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600">${esc(rot)}
    <input name="${k}" value="${esc(v[k] ?? val ?? '')}" ${extra} style="font:inherit;font-size:14px;padding:8px 10px;border:1px solid var(--borda);border-radius:8px">
    ${r.erros?.[k] ? `<span style="color:var(--barro);font-weight:500">${esc(r.erros[k])}</span>` : ''}</label>`;
  const config = r.podeConfigurar ? `<form method="post" action="/cobranca/boletos" style="margin-top:12px">${hid}<input type="hidden" name="acao" value="config">
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(140px,1fr));gap:12px">
      <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600">Banco
        <select name="banco" style="font:inherit;font-size:14px;padding:8px 10px;border:1px solid var(--borda);border-radius:8px">${Object.entries(r.bancos).map(([k, n]) => `<option value="${k}"${(v.banco ?? cfg?.banco) === k ? ' selected' : ''}>${k} · ${esc(n)}</option>`).join('')}</select>
        ${r.erros?.banco ? `<span style="color:var(--barro)">${esc(r.erros.banco)}</span>` : ''}</label>
      ${campo('agencia', 'Agência', cfg?.agencia, 'inputmode="numeric"')}${campo('agencia_dv', 'DV da agência', cfg?.agenciaDv, 'maxlength="1"')}
      ${campo('conta', 'Conta', cfg?.conta, 'inputmode="numeric"')}${campo('conta_dv', 'DV da conta', cfg?.contaDv, 'maxlength="1"')}
      ${campo('carteira', 'Carteira', cfg?.carteira, 'inputmode="numeric"')}${campo('convenio', 'Convênio / código do cedente', cfg?.convenio, 'inputmode="numeric"')}
      ${campo('juros_mes', 'Juros ao mês (%)', cfg ? String(cfg.jurosMes).replace('.', ',') : '1', 'inputmode="decimal"')}
      ${campo('multa', 'Multa (%) — até 2', cfg ? String(cfg.multa).replace('.', ',') : '2', 'inputmode="decimal"')}
    </div>
    <div style="margin-top:12px"><button class="bt" type="submit">Salvar o convênio</button></div>
  </form>` : '';

  const estadoCfg = cfg
    ? `<div class="estado ok"><span class="ic">🏦</span><div><b>${esc(cfg.banco)} · ${esc(cfg.nomeBanco)} — agência ${esc(cfg.agencia)}, conta ${esc(cfg.conta)}${cfg.contaDv ? `-${esc(cfg.contaDv)}` : ''}, carteira ${esc(cfg.carteira)}</b>Juros de ${String(cfg.jurosMes).replace('.', ',')}% ao mês e multa de ${String(cfg.multa).replace('.', ',')}% depois do vencimento.${cfg.temCodigo ? '' : ' Para este banco, o boleto (com o código de barras) vem do próprio banco depois da remessa; aqui sai só a remessa e a baixa.'}</div></div>`
    : '<div class="estado falta"><span class="ic">⚠️</span><div><b>Sem convênio</b>Peça ao seu gerente a carteira de cobrança registrada (CNAB 240) e preencha abaixo.</div></div>';

  const contas = r.contas.length ? `<form method="post" action="/cobranca/boletos">${hid}<input type="hidden" name="acao" value="gerar">
    <table class="hist"><tr><th></th><th>Cliente</th><th>Vence</th><th>Valor</th></tr>
    ${r.contas.map((c) => `<tr><td><input type="checkbox" name="conta" value="${esc(c.id)}"${[11, 14].includes(String(c.documento ?? '').replace(/\D/g, '').length) ? '' : ' disabled title="Cliente sem CPF/CNPJ no cadastro"'}></td>
      <td>${esc(c.cliente)}${[11, 14].includes(String(c.documento ?? '').replace(/\D/g, '').length) ? '' : ' <span class="dica">· sem CPF/CNPJ</span>'}${c.venda ? ` <span class="dica">· venda #${esc(c.venda)}</span>` : ''}${c.parcela_total ? ` <span class="dica">· ${esc(c.parcela_n)}/${esc(c.parcela_total)}</span>` : ''}</td>
      <td>${esc(dataBr(c.vencimento))}</td><td>${reais(c.aberto)}</td></tr>`).join('')}</table>
    <div style="margin-top:10px"><button class="bt" type="submit"${cfg ? '' : ' disabled'}>Gerar boletos das marcadas</button></div></form>`
    : '<div class="dica">Nenhuma conta a receber a vencer sem boleto.</div>';

  const gerados = r.boletos.filter((b) => b.status === 'gerado').length;
  const boletos = r.boletos.length ? `<table class="hist"><tr><th>Nº</th><th>Cliente</th><th>Vence</th><th>Valor</th><th>Situação</th><th></th></tr>
    ${r.boletos.map((b) => `<tr><td>${esc(b.sequencial)}</td><td>${esc(b.cliente ?? '')}</td><td>${esc(dataBr(b.vencimento))}</td><td>${reais(b.valor)}</td>
      <td>${esc(STATUS_BOLETO[b.status] ?? b.status)}${b.status === 'pago' ? ` em ${esc(dataBr(b.pago_em))} · ${reais(b.valor_pago)}${b.juros_pagos ? ` (juros/multa ${reais(b.juros_pagos)})` : ''}` : ''}${b.motivo ? ` · ${esc(b.motivo)}` : ''}</td>
      <td>${b.linha_digitavel ? `<a href="/cobranca/boletos/${esc(b.id)}" target="_blank" rel="noopener">imprimir</a>` : ''}</td></tr>`).join('')}</table>` : '<div class="dica">Nenhum boleto ainda.</div>';

  const ret = r.retorno;
  const resumo = ret ? `<div class="${ret.erros?.length ? 'aviso' : 'feito'}" style="margin-top:10px">Retorno importado: ${ret.pagos} ${ret.pagos === 1 ? 'boleto pago' : 'boletos pagos'} (${reais(ret.valorPago)}${ret.juros ? `, sendo ${reais(ret.juros)} de juros e multa` : ''}), ${ret.registrados} registrados, ${ret.recusados} recusados, ${ret.baixados} baixados${ret.jaBaixados ? `, ${ret.jaBaixados} já estavam baixados` : ''}.
    ${ret.naoAchados?.length ? `<br>Não achei aqui: ${esc(ret.naoAchados.join(', '))}.` : ''}${ret.erros?.length ? `<br>${ret.erros.map(esc).join('<br>')}` : ''}</div>` : '';

  const corpo = `${topo(dono, 'financeiro', '', plano)}
<style>${ESTILO}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>Boletos</h1>
    <div class="dica">Boleto registrado no seu banco, com baixa automática: gere os boletos, mande a remessa ao banco e importe o retorno — o que foi pago baixa sozinho, com os juros.</div></div>
    <a class="bt2" href="/cobranca/regua">Cobrança automática</a></div>
  ${aviso ? `<div class="feito" style="margin-bottom:12px">${esc(aviso)}</div>` : ''}${erro ? `<div class="aviso" style="margin-bottom:12px">${esc(erro)}</div>` : ''}

  <section class="cx"><h2>1. Convênio com o banco</h2>${estadoCfg}${config}</section>

  <section class="cx" style="margin-top:14px"><h2>2. Gerar boletos</h2>${contas}</section>

  <section class="cx" style="margin-top:14px"><h2>3. Mandar ao banco (remessa)</h2>
    <div class="dica">${gerados ? `${gerados} ${gerados === 1 ? 'boleto novo espera' : 'boletos novos esperam'} a remessa.` : 'Nenhum boleto novo.'} Baixe o arquivo e envie no site do banco (Cobrança → Remessa / Transmissão de arquivos).</div>
    <form method="post" action="/cobranca/boletos" style="margin-top:10px">${hid}<input type="hidden" name="acao" value="remessa"><button class="bt" type="submit"${gerados ? '' : ' disabled'}>Gerar a remessa</button></form>
    ${r.arquivos.length ? `<div class="dica" style="margin-top:10px">Arquivos: ${r.arquivos.map((a) => `<a href="/cobranca/boletos/arquivo/${esc(a.id)}">${esc(a.nome)}</a>`).join(' · ')}</div>` : ''}
  </section>

  <section class="cx" style="margin-top:14px"><h2>4. Importar o retorno do banco</h2>
    <div class="dica">No site do banco, baixe o arquivo de retorno (CNAB 240) e escolha aqui. Pode importar o mesmo arquivo de novo: o que já foi baixado não baixa duas vezes.</div>
    <form id="f-retorno" method="post" action="/cobranca/boletos" style="margin-top:10px">${hid}<input type="hidden" name="acao" value="retorno">
      <input type="file" accept=".ret,.txt,.RET,.TXT">
      <details style="margin-top:8px"><summary class="dica" style="cursor:pointer">ou cole o conteúdo do arquivo</summary>
        <textarea name="retorno" rows="6" style="width:100%;font:12px monospace;margin-top:6px"></textarea>
        <button class="bt2" type="submit" style="margin-top:6px">Importar</button></details>
    </form>
    ${resumo}
  </section>

  <section class="cx" style="margin-top:14px"><h2>Boletos</h2>${boletos}</section>
</main>`;
  return moldura(`Boletos · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT + SCRIPT_RETORNO);
}

/** As barras de cada dígito no Intercalado 2 de 5 (n = fina, w = larga). */
const ITF = ['nnwwn', 'wnnnw', 'nwnnw', 'wwnnn', 'nnwnw', 'wnwnn', 'nwwnn', 'nnnww', 'wnnwn', 'nwnwn'];

/**
 * O código de barras do boleto em SVG (Intercalado 2 de 5, o padrão FEBRABAN):
 * início "fina-fina-fina-fina", pares de dígitos (o 1º nas barras, o 2º nos
 * espaços) e fim "larga-fina-fina". Pura.
 */
export function barrasSvg(codigo, { fina = 1, larga = 3, altura = 50 } = {}) {
  const c = String(codigo).replace(/\D/g, '');
  if (c.length % 2) throw new Error('o Intercalado 2 de 5 precisa de quantidade par de dígitos');
  const larguras = [fina, fina, fina, fina];                 // barra, espaço, barra, espaço
  for (let i = 0; i < c.length; i += 2) {
    const b = ITF[c[i]], e = ITF[c[i + 1]];
    for (let k = 0; k < 5; k++) larguras.push(b[k] === 'w' ? larga : fina, e[k] === 'w' ? larga : fina);
  }
  larguras.push(larga, fina, fina);
  let x = 0;
  const rects = [];
  larguras.forEach((w, i) => { if (i % 2 === 0) rects.push(`<rect x="${x}" y="0" width="${w}" height="${altura}"/>`); x += w; });
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${x} ${altura}" width="${x}" height="${altura}" preserveAspectRatio="none" role="img" aria-label="Código de barras">${rects.join('')}</svg>`;
}

/** O boleto para imprimir (recibo do pagador + ficha de compensação). `b` e `cfg` de boletoParaImprimir. */
export function paginaBoletoImpresso({ b, cfg, nonce }) {
  const pagador = [b.endereco && `${b.endereco}${b.numero ? `, ${b.numero}` : ''}`, b.bairro, b.cidade && `${b.cidade}${b.uf ? `/${b.uf}` : ''}`, b.cep && `CEP ${b.cep}`].filter(Boolean).join(' · ');
  const instrucoes = [
    cfg.multa > 0 ? `Após o vencimento, multa de ${String(cfg.multa).replace('.', ',')}%.` : '',
    cfg.jurosMes > 0 ? `Juros de ${String(cfg.jurosMes).replace('.', ',')}% ao mês (${reais(Math.round(b.valor_n * cfg.jurosMes / 30) / 100)} por dia de atraso).` : '',
    'Não receber após 60 dias do vencimento.',
  ].filter(Boolean);
  const ref = [b.venda ? `Venda #${b.venda}` : '', b.parcela_total ? `parcela ${b.parcela_n}/${b.parcela_total}` : ''].filter(Boolean).join(' · ');
  const c = (rot, val, estilo = '') => `<td style="${estilo}"><div class="r">${esc(rot)}</div><div class="v">${val}</div></td>`;
  const corpo = `<style>
body{background:#fff}
.bol{max-width:760px;margin:16px auto;padding:0 12px;font-family:Arial,Helvetica,sans-serif;color:#000}
.bol table{width:100%;border-collapse:collapse;margin-bottom:6px}
.bol td{border:1px solid #000;padding:3px 5px;vertical-align:top}
.bol .r{font-size:9px;color:#333}.bol .v{font-size:12px;font-weight:bold;min-height:14px}
.bol .cab{display:flex;align-items:flex-end;gap:12px;border-bottom:2px solid #000;padding-bottom:3px;margin:14px 0 4px}
.bol .cab b{font-size:18px;border-left:2px solid #000;border-right:2px solid #000;padding:0 10px}
.bol .linha{font-size:14px;font-weight:bold;letter-spacing:.5px;margin-left:auto}
.bol .corte{border-top:1px dashed #000;margin:18px 0 6px;font-size:9px;text-align:right}
.bol .barras{margin-top:6px}
.bol .barras svg{width:103mm;height:13mm}
.naoimprime{text-align:center;margin:12px}
@media print{.naoimprime{display:none}.bol{margin:0}}
</style>
<div class="bol">
  <div class="naoimprime"><button class="bt" id="imprimir" type="button">Imprimir</button></div>
  <div class="cab"><span>${esc(cfg.nomeBanco)}</span><b>${esc(codBanco(cfg.banco))}</b><span class="linha">Recibo do pagador</span></div>
  <table><tr>${c('Beneficiário', `${esc(cfg.nome)}${cfg.cnpj ? ` · CNPJ/CPF ${esc(cfg.cnpj)}` : ''}`)}${c('Vencimento', esc(dataBr(b.venc)))}</tr>
    <tr>${c('Pagador', esc(b.cliente ?? ''))}${c('Valor', reais(b.valor_n))}</tr>
    <tr>${c('Nosso número', esc(b.nosso_numero))}${c('Referente a', esc(ref || '—'))}</tr></table>
  <div class="corte">corte aqui</div>
  <div class="cab"><span>${esc(cfg.nomeBanco)}</span><b>${esc(codBanco(cfg.banco))}</b><span class="linha">${esc(b.linha_digitavel ?? '')}</span></div>
  <table>
    <tr>${c('Local de pagamento', 'Pagável em qualquer banco, lotérica ou app de banco até o vencimento', 'width:75%')}${c('Vencimento', esc(dataBr(b.venc)))}</tr>
    <tr>${c('Beneficiário', `${esc(cfg.nome)}${cfg.cnpj ? ` · ${esc(cfg.cnpj)}` : ''}${cfg.enderecoEmpresa ? `<br><span style="font-weight:normal;font-size:10px">${esc(cfg.enderecoEmpresa)}</span>` : ''}`)}${c('Agência / código do beneficiário', `${esc(cfg.agencia)}${cfg.agenciaDv ? `-${esc(cfg.agenciaDv)}` : ''} / ${esc(cfg.conta)}${cfg.contaDv ? `-${esc(cfg.contaDv)}` : ''}`)}</tr>
    <tr><td style="padding:0"><table style="margin:0"><tr>${c('Data do documento', esc(dataBr(b.emissao)))}${c('Nº do documento', esc(b.sequencial))}${c('Espécie doc.', 'DM')}${c('Aceite', 'N')}${c('Carteira', esc(cfg.carteira))}${c('Espécie', 'R$')}</tr></table></td>${c('Nosso número', esc(b.nosso_numero))}</tr>
    <tr>${c('Instruções (texto de responsabilidade do beneficiário)', instrucoes.map(esc).join('<br>'))}${c('(=) Valor do documento', reais(b.valor_n))}</tr>
    <tr>${c('Pagador', `${esc(b.cliente ?? '')}${b.documento ? ` · CPF/CNPJ ${esc(b.documento)}` : ''}${pagador ? `<br><span style="font-weight:normal;font-size:10px">${esc(pagador)}</span>` : ''}`)}${c('(+) Mora / multa', '')}</tr>
  </table>
  <div class="barras">${b.codigo_barras ? barrasSvg(b.codigo_barras) : ''}</div>
  <div class="corte">Ficha de compensação · autenticação mecânica</div>
</div>`;
  return moldura(`Boleto ${b.sequencial}`, corpo, nonce, "document.getElementById('imprimir').addEventListener('click',function(){window.print();});");
}

/** O dígito do banco no cabeçalho do boleto (módulo 11 do código, como a FEBRABAN publica: 001-9, 237-2, 341-7). */
function codBanco(banco) {
  const dv = { '001': '9', '033': '7', '104': '0', '237': '2', '341': '7', '748': 'X', '756': '0', '077': '9', '041': '8', '422': '7' }[banco];
  return dv ? `${banco}-${dv}` : banco;
}
