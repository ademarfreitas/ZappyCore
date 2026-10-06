/**
 * Orçamentos e faturas: as telas do dono e as páginas públicas do cliente.
 *
 * O DOCUMENTO (cabeçalho da empresa, itens, totais) é um só, desenhado aqui e
 * usado nas duas pontas: o que o dono confere é exatamente o que o cliente
 * vê. A página pública não tem menu, nem login, nem nada além do documento e
 * da resposta (aprovar, recusar, pagar com Pix). Imprimir sai limpo (PDF).
 */
import { esc, moldura, topo, SCRIPT } from './html.js';
import { ESTILO_CADASTRO } from './html-cadastro.js';
import { NOME } from './marca.js';
import { FORMAS_ORCAMENTO, ROTULO_SITUACAO, situacaoDa, textoDaForma, MAX_ITENS } from './propostas.js';
import { comUnidade, UNIDADE } from './servicos.js';
import { MAX_PARCELAS_VENDA } from './numero.js';
import { mostra } from './empresa.js';
import { CARGO } from './equipe.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const reais0 = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
const data = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}/${String(iso).slice(0, 4)}` : '—');
const td = (rot, v, cls = '') => `<td data-r="${esc(rot)}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;
const tile = (rot, val, sub = '', cls = '') => `<div class="tile"><div class="rot">${rot}</div><div class="val n ${cls}">${val}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const numOrc = (n) => `ORC-${String(n).padStart(4, '0')}`;

const SELO = {
  rascunho: 'neutro', enviado: 'med', aprovado: 'bom', recusado: 'alto', cancelado: 'neutro', expirado: 'alto',
};
export const seloDaSituacao = (s) => `<span class="selo ${SELO[s] ?? 'neutro'}">${esc(ROTULO_SITUACAO[s] ?? s)}</span>`;

// ------------------------------------------------------------------ o documento

const ESTILO_DOC = `
.doc{background:#fff;border:1px solid var(--borda);border-radius:14px;padding:30px 34px;box-shadow:var(--sombra);max-width:860px;width:100%;margin:0 auto}
.doc-cab{display:flex;justify-content:space-between;gap:20px;align-items:flex-start;border-bottom:2px solid var(--marinho);padding-bottom:18px}
.doc-emp{display:flex;gap:14px;align-items:center;min-width:0}
.doc-emp img{max-height:64px;max-width:160px;object-fit:contain}
.doc-emp .nome{font-size:19px;font-weight:700;color:var(--marinho)}
.doc-emp .contato{font-size:12px;color:var(--meio);line-height:1.55;margin-top:3px}
.doc-tit{text-align:right;flex:none}
.doc-tit .tipo{font-size:11px;letter-spacing:.12em;text-transform:uppercase;color:var(--fraco);font-weight:600}
.doc-tit .num{font-size:22px;font-weight:700;margin-top:2px}
.doc-tit .datas{font-size:12.5px;color:var(--meio);margin-top:6px;line-height:1.6}
.doc-para{margin:18px 0 6px;font-size:13px;color:var(--meio)}
.doc-para b{color:var(--tinta);font-size:15px}
.doc table{width:100%;border-collapse:collapse;margin-top:14px;font-size:14px}
.doc th{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco);text-align:left;border-bottom:1px solid var(--linha);padding:8px 6px}
.doc td{padding:10px 6px;border-bottom:1px solid var(--linha);vertical-align:top}
.doc .d{text-align:right;white-space:nowrap}
.doc .item-desc{font-size:12px;color:var(--fraco);margin-top:2px;white-space:pre-line}
.doc-tot{margin-left:auto;margin-top:14px;min-width:260px;max-width:340px;font-size:14px}
.doc-tot div{display:flex;justify-content:space-between;padding:4px 0}
.doc-tot .g{border-top:2px solid var(--marinho);margin-top:6px;padding-top:10px;font-size:19px;font-weight:700}
.doc-cond{margin-top:18px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.doc-cond>div{background:#F6F8FB;border-radius:10px;padding:12px 14px;font-size:13.5px}
.doc-cond .r{font-size:11px;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco);font-weight:600;margin-bottom:4px}
.doc-obs{margin-top:12px;font-size:13.5px;white-space:pre-line;color:var(--meio)}
.doc-pe{margin-top:22px;font-size:11.5px;color:var(--fraco);text-align:center}
.faixa-ok{background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:10px;padding:12px 16px;font-size:14px}
.faixa-ruim{background:var(--barro-fundo);border:1px solid #F2D2C2;color:#8A2E07;border-radius:10px;padding:12px 16px;font-size:14px}
.pix{display:grid;grid-template-columns:auto 1fr;gap:20px;align-items:center;margin-top:18px;border:1.5px solid var(--menta);border-radius:14px;padding:18px}
.pix svg{width:200px;height:200px;display:block}
.pix .t{font-size:16px;font-weight:700}
.pix textarea{width:100%;font:12px/1.4 ui-monospace,monospace;border:1px solid var(--borda);border-radius:8px;padding:8px;margin-top:8px;height:74px;resize:none;background:#F6F8FB;word-break:break-all}
.acoes-doc{display:flex;gap:10px;flex-wrap:wrap;align-items:center;max-width:860px;width:100%;margin:0 auto}
.acoes-doc form{margin:0}
.resposta{max-width:860px;width:100%;margin:0 auto}
.resposta .grade{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}
@media(max-width:700px){.doc{padding:18px 16px}.doc-cab{flex-direction:column}.doc-tit{text-align:left}.doc-cond,.resposta .grade{grid-template-columns:1fr}.pix{grid-template-columns:1fr;justify-items:center}.doc thead{display:none}.doc td{display:block;border:0;padding:3px 0}.doc tr{display:block;border-bottom:1px solid var(--linha);padding:8px 0}.doc .d{text-align:left}}
@media print{body{background:#fff}.topo,.nao-imprime,.acoes-doc,.resposta,footer{display:none!important}.env{padding:0}.doc{border:0;box-shadow:none;padding:0;max-width:none}}
`;

function cabecalhoDoDoc(empresa, logo, { tipo, numero, datas }) {
  const contato = [
    empresa?.cnpj ? `CNPJ/CPF ${esc(mostra('cnpj', empresa.cnpj))}` : null,
    empresa?.telefone ? esc(mostra('telefone', empresa.telefone)) : null,
    empresa?.email ? esc(empresa.email) : null,
    empresa?.endereco ? esc(empresa.endereco) : null,
  ].filter(Boolean).join(' · ');
  return `<div class="doc-cab">
    <div class="doc-emp">${logo ? `<img src="${logo}" alt="">` : ''}
      <div><div class="nome">${esc(empresa?.negocio_nome ?? '')}</div>${contato ? `<div class="contato">${contato}</div>` : ''}</div></div>
    <div class="doc-tit"><div class="tipo">${esc(tipo)}</div><div class="num">${esc(numero)}</div><div class="datas">${datas}</div></div>
  </div>`;
}

/** O orçamento, como o cliente vê. `descricoes`: { produtoId: descrição do serviço }. */
export function documentoOrcamento(p, { empresa, logo, hoje, descricoes = {} }) {
  const s = situacaoDa(p, hoje);
  const itens = p.itens.map((i) => `<tr>
    <td>${esc(i.descricao)}${descricoes[i.produtoId] ? `<div class="item-desc">${esc(descricoes[i.produtoId])}</div>` : ''}</td>
    <td class="d">${esc(comUnidade(i.quantidade, i.unidade))}</td>
    <td class="d">${reais(i.preco)}${i.unidade && UNIDADE[i.unidade] && i.unidade !== 'servico' ? `<div class="item-desc">${esc(UNIDADE[i.unidade])}</div>` : ''}</td>
    <td class="d"><b>${reais(i.total)}</b></td></tr>`).join('');
  return `<article class="doc">
    ${cabecalhoDoDoc(empresa, logo, { tipo: 'Orçamento', numero: numOrc(p.numero),
    datas: `Emitido em ${data(p.criado)}<br>Válido até <b>${data(p.validade)}</b>` })}
    <div class="doc-para">Para <b>${esc(p.cliente)}</b>${p.vendedor ? ` · atendido por ${esc(p.vendedor)}` : ''}</div>
    <table><thead><tr><th>Descrição</th><th class="d">Qtd.</th><th class="d">Preço</th><th class="d">Total</th></tr></thead><tbody>${itens}</tbody></table>
    <div class="doc-tot">
      ${p.desconto ? `<div><span>Subtotal</span><span class="n">${reais(p.subtotal)}</span></div><div><span>Desconto</span><span class="n">− ${reais(p.desconto)}</span></div>` : ''}
      <div class="g"><span>Total</span><span class="n">${reais(p.total)}</span></div>
    </div>
    <div class="doc-cond">
      <div><div class="r">Pagamento</div>${esc(textoDaForma(p).replace(/^./, (x) => x.toUpperCase()))}</div>
      <div><div class="r">Situação</div>${seloDaSituacao(s)}${s === 'aprovado' && p.respondidoEm ? ` <span class="cinza" style="font-size:12.5px">em ${data(new Date(p.respondidoEm).toISOString())}</span>` : ''}</div>
    </div>
    ${p.observacao ? `<div class="doc-obs">${esc(p.observacao)}</div>` : ''}
    <div class="doc-pe">Documento gerado pelo ${esc(NOME)}.</div>
  </article>`;
}

/** O bloco do Pix: QR Code, copia e cola e o botão de copiar. */
export function blocoPix({ svg, payload, valor, vencimento }) {
  return `<div class="pix">
    <div>${svg}</div>
    <div><div class="t">Pague com Pix: ${reais(valor)}</div>
      <div class="dica">Abra o app do banco, escolha <b>Pix → Ler QR Code</b>, ou copie o código abaixo em <b>Pix copia e cola</b>.${vencimento ? ` Vence em ${data(vencimento)}.` : ''}</div>
      <textarea readonly id="pix-codigo" aria-label="Código Pix copia e cola">${esc(payload)}</textarea>
      <button class="bt nao-imprime" type="button" data-copiar="pix-codigo" style="margin-top:8px">Copiar código Pix</button></div>
  </div>`;
}

/** A fatura, como o cliente vê. `pix`: { svg, payload } ou null (sem chave, ou já paga). */
export function documentoFatura(f, { empresa, logo, pix = null }) {
  const itens = f.itens.map((i) => `<tr><td>${esc(i.descricao)}</td><td class="d">${esc(String(i.quantidade).replace('.', ','))}</td><td class="d">${reais(i.preco)}</td><td class="d">${reais(i.total)}</td></tr>`).join('');
  const titulo = f.vendaNumero ? `Venda #${f.vendaNumero}${f.parcela ? ` · parcela ${f.parcela}` : ''}` : 'Conta a receber';
  return `<article class="doc">
    ${cabecalhoDoDoc(empresa, logo, { tipo: 'Fatura', numero: titulo,
    datas: `${f.vendaData ? `Venda em ${data(f.vendaData)}<br>` : ''}Vencimento <b>${data(f.vencimento)}</b>${f.propostaNumero ? `<br>Orçamento ${numOrc(f.propostaNumero)}` : ''}` })}
    <div class="doc-para">Para <b>${esc(f.cliente ?? 'cliente')}</b></div>
    ${itens ? `<table><thead><tr><th>O que foi vendido</th><th class="d">Qtd.</th><th class="d">Preço</th><th class="d">Total</th></tr></thead><tbody>${itens}</tbody></table>` : ''}
    <div class="doc-tot">
      ${f.parcela ? `<div><span>Parcela ${esc(f.parcela)}</span><span class="n">${reais(f.valor)}</span></div>` : ''}
      ${f.pago > 0 && !f.quitada ? `<div><span>Já pago</span><span class="n">− ${reais(f.pago)}</span></div>` : ''}
      <div class="g"><span>${f.quitada ? 'Pago' : 'A pagar'}</span><span class="n">${reais(f.quitada ? f.valor : f.aberto)}</span></div>
    </div>
    ${f.quitada ? `<div class="faixa-ok" style="margin-top:16px">Fatura paga${f.pagoEm ? ` em ${data(f.pagoEm)}` : ''}. Obrigado!</div>`
    : pix ? blocoPix({ ...pix, valor: f.aberto, vencimento: f.vencimento })
      : `<div class="doc-obs" style="margin-top:16px">Para pagar, combine com ${esc(empresa?.negocio_nome ?? 'a empresa')}${empresa?.telefone ? ` pelo ${esc(mostra('telefone', empresa.telefone))}` : ''}.</div>`}
    <div class="doc-pe">Documento gerado pelo ${esc(NOME)}.</div>
  </article>`;
}

/** Copiar código/link e imprimir: o script das páginas de documento. */
export const SCRIPT_DOC = `
document.addEventListener('click',function(e){
  var b=e.target.closest('[data-copiar]'); if(b){var el=document.getElementById(b.getAttribute('data-copiar'));
    if(el){el.select&&el.select(); var ok=function(){var t=b.textContent;b.textContent='Copiado!';setTimeout(function(){b.textContent=t;},1800);};
      if(navigator.clipboard)navigator.clipboard.writeText(el.value||el.textContent).then(ok,ok);else{document.execCommand('copy');ok();}}}
  if(e.target.closest('[data-imprimir]'))window.print();
});`;

// ------------------------------------------------------------ páginas públicas

const cabecalhosDaMoldura = (titulo, corpo, nonce) => moldura(titulo,
  `<style>${ESTILO_DOC}${ESTILO_CADASTRO}</style><main class="env" style="padding-top:26px">${corpo}</main>`, nonce, SCRIPT_DOC);

/** /o/<token>: o orçamento, e a resposta do cliente. */
export function paginaOrcamentoPublico({ p, empresa, logo, hoje, token, erro = null, feito = null, descricoes = {}, pixDasFaturas = [], nonce = null }) {
  const s = situacaoDa(p, hoje);
  const aberto = s === 'enviado' || s === 'rascunho';
  const resposta = !aberto ? '' : `<section class="resposta nao-imprime cx">
    <h2 style="margin:0 0 6px">Sua resposta</h2>
    <div class="dica" style="margin-bottom:12px">Aprovando, ${esc(empresa?.negocio_nome ?? 'a empresa')} recebe na hora e o pagamento fica ${esc(textoDaForma(p))}.</div>
    ${erro ? `<div class="aviso" style="margin-bottom:12px">${esc(erro)}</div>` : ''}
    <form method="post" action="/o/${esc(token)}" class="cad">
      <input type="hidden" name="acao" value="aprovar">
      <div class="grade"><div class="c"><label for="r_nome">Seu nome <b>*</b></label>
        <input id="r_nome" name="nome" maxlength="120" required autocomplete="name" placeholder="Nome de quem aprova"></div>
        <div class="c" style="display:flex;align-items:flex-end"><label style="display:flex;gap:8px;align-items:center;text-transform:none;letter-spacing:0;font-size:13.5px;color:var(--tinta);font-weight:500;margin:0">
          <input type="checkbox" name="concordo" value="sim" required style="width:18px;height:18px"> Li o orçamento e concordo com o valor e as condições</label></div></div>
      <div class="fim"><button class="bt3 forte" type="submit">Aprovar orçamento de ${reais(p.total)}</button></div>
    </form>
    <details style="margin-top:14px"><summary class="dica" style="cursor:pointer">Não vou aprovar</summary>
      <form method="post" action="/o/${esc(token)}" class="cad" style="margin-top:10px">
        <input type="hidden" name="acao" value="recusar">
        <div class="grade"><div class="c"><label for="r_nome2">Seu nome</label><input id="r_nome2" name="nome" maxlength="120" autocomplete="name"></div>
          <div class="c"><label for="r_motivo">Motivo (opcional)</label><input id="r_motivo" name="motivo" maxlength="500" placeholder="Ex.: fechei com outro, preço, prazo"></div></div>
        <div class="fim"><button class="bt3" type="submit">Recusar orçamento</button></div>
      </form></details>
  </section>`;
  const faixa = feito === 'aprovado' || s === 'aprovado'
    ? `<div class="faixa-ok resposta">✓ Orçamento aprovado${p.respostaNome ? ` por ${esc(p.respostaNome)}` : ''}. ${esc(empresa?.negocio_nome ?? 'A empresa')} já foi avisada.</div>`
    : s === 'recusado' ? '<div class="faixa-ruim resposta">Orçamento recusado. Obrigado por responder.</div>'
      : s === 'expirado' ? '<div class="faixa-ruim resposta">Este orçamento passou da validade. Peça um novo a quem enviou.</div>'
        : s === 'cancelado' ? '<div class="faixa-ruim resposta">Este orçamento foi cancelado por quem enviou.</div>' : '';
  const faturas = s !== 'aprovado' || !pixDasFaturas.length ? '' : `<section class="resposta cx">
    <h2 style="margin:0 0 6px">Pagamento</h2>
    ${pixDasFaturas.map((f, k) => `<details${k === 0 && !f.quitada ? ' open' : ''} style="border-top:1px solid var(--linha);padding:10px 0">
      <summary style="cursor:pointer;display:flex;justify-content:space-between;gap:10px"><b>${f.parcela ? `Parcela ${esc(f.parcela)}` : 'Pagamento'} · ${reais(f.valor)}</b>
        <span>${f.quitada ? '<span class="selo bom">paga</span>' : `vence ${data(f.vencimento)}`}</span></summary>
      ${!f.quitada && f.pix ? blocoPix({ ...f.pix, valor: f.aberto, vencimento: f.vencimento }).replace('id="pix-codigo"', `id="pix-${k}"`).replace('data-copiar="pix-codigo"', `data-copiar="pix-${k}"`) : ''}
    </details>`).join('')}
  </section>`;
  return cabecalhosDaMoldura(`Orçamento ${numOrc(p.numero)} · ${empresa?.negocio_nome ?? ''}`, `
    ${faixa}
    ${documentoOrcamento(p, { empresa, logo, hoje, descricoes })}
    ${faturas}
    ${resposta}
    <div class="acoes-doc nao-imprime"><button class="bt2" type="button" data-imprimir>Imprimir ou salvar em PDF</button></div>`, nonce);
}

/** /f/<token>: a fatura com o Pix. */
export function paginaFaturaPublica({ f, empresa, logo, pix, nonce = null }) {
  return cabecalhosDaMoldura(`Fatura · ${empresa?.negocio_nome ?? ''}`, `
    ${documentoFatura(f, { empresa, logo, pix })}
    <div class="acoes-doc nao-imprime"><button class="bt2" type="button" data-imprimir>Imprimir ou salvar em PDF</button></div>`, nonce);
}

/** Link público inválido ou vencido: sem dizer nada sobre o que existia. */
export function paginaLinkInvalido() {
  return moldura('Link indisponível', `<main class="env" style="max-width:520px;padding-top:88px"><div class="cx" style="text-align:center;padding:30px">
    <div style="font-size:17px;font-weight:600">Este link não está mais disponível</div>
    <div class="dica" style="margin-top:10px">Ele pode ter expirado. Peça um link novo a quem enviou.</div></div></main>`);
}

// ------------------------------------------------------------ telas do dono

export function paginaPropostas({ dono, plano = null, dados, nonce = null, podeCriar = true, soProprios = false, aviso = null }) {
  const t = dados.total;
  const linhas = dados.linhas.map((l) => `<tr>
    ${td('Nº', `<a class="nome-cli" href="/orcamentos/${esc(l.id)}"><b class="n">${numOrc(l.numero)}</b></a>`)}
    ${td('Cliente', esc(l.cliente))}
    ${td('Vendedor', l.vendedor ? esc(l.vendedor) : '<span class="cinza">—</span>')}
    ${td('Criado', data(l.criado))}
    ${td('Validade', data(l.validade))}
    ${td('Valor', `<b class="n">${reais(l.total)}</b>`, 'd')}
    ${td('Situação', seloDaSituacao(l.situacao) + (l.venda ? ` <span class="cinza" style="font-size:12px">venda #${l.venda}</span>` : ''))}
  </tr>`).join('');
  const corpo = `${topo(dono, 'orcamentos', '', plano)}
<main class="env">
  <div class="secao" style="margin-top:0">
    <div><h1>Orçamentos</h1><div class="dica">${soProprios ? 'Os orçamentos em que você é o vendedor. ' : ''}O cliente recebe um link, aprova com um clique e vira venda — com as contas a receber e a fatura com Pix.</div></div>
    ${podeCriar ? '<a class="bt" href="/orcamentos/novo">+ Novo orçamento</a>' : ''}
  </div>
  ${aviso ? `<div class="feito" style="background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px">${esc(aviso)}</div>` : ''}
  <div class="tiles">
    ${tile('Aguardando resposta', t.abertos, reais0(t.valorAberto))}
    ${tile('Aprovados', t.aprovados, reais0(t.valorAprovado), 'verde')}
    ${tile('Conversão', t.conversao === null ? '—' : `${t.conversao}%`, 'dos respondidos, quantos aprovaram')}
    ${tile('Expirados', t.expirados, t.expirados ? 'sem resposta até a validade' : 'nenhum', t.expirados ? 'barro' : '')}
  </div>
  ${dados.linhas.length ? `<div class="cx tab"><table class="rel"><thead><tr><th>Nº</th><th>Cliente</th><th>Vendedor</th><th>Criado</th><th>Validade</th><th class="d">Valor</th><th>Situação</th></tr></thead>
    <tbody>${linhas}</tbody></table></div>`
    : `<div class="cx"><div class="vazio">Nenhum orçamento ainda.${podeCriar ? ' Comece pelo <b>+ Novo orçamento</b>. Cadastre antes os seus <a href="/servicos">serviços</a> para o preço vir sozinho.' : ''}</div></div>`}
</main>`;
  return moldura(`Orçamentos · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT);
}

const ESTILO_FORM = `
.itens-orc{width:100%;border-collapse:collapse;margin-top:6px}
.itens-orc th{font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco);text-align:left;padding:6px 6px}
.itens-orc td{padding:4px 6px;vertical-align:top}
.itens-orc input{width:100%;font:inherit;font-size:14.5px;padding:8px 10px;border:1px solid var(--borda);border-radius:8px}
.itens-orc .q{width:90px}.itens-orc .p{width:130px}.itens-orc .t{width:120px;text-align:right;padding-top:12px;white-space:nowrap}
.tot-orc{display:flex;justify-content:flex-end;gap:22px;margin-top:10px;font-size:14px;flex-wrap:wrap}
.tot-orc b{font-size:18px}
@media(max-width:700px){.itens-orc thead{display:none}.itens-orc tr{display:grid;grid-template-columns:1fr 1fr;gap:6px;border-bottom:1px solid var(--linha);padding:8px 0}.itens-orc td:first-child{grid-column:1 / -1}.itens-orc .q,.itens-orc .p,.itens-orc .t{width:auto}}
`;

/** "+ Novo orçamento" e "Editar". */
export function paginaFormProposta({ dono, plano = null, form = '', hoje, valores = {}, erros = {}, opcoes, editando = null, nonce = null }) {
  const v = (k) => esc(valores[k] ?? '');
  const cls = (k, extra = '') => `c${erros[k] ? ' erro' : ''}${extra ? ` ${extra}` : ''}`;
  const rodape = (k, dica = '') => (erros[k] ? `<div class="e">${esc(erros[k])}</div>` : dica ? `<div class="d">${dica}</div>` : '');
  const itens = valores.itens?.length ? valores.itens : [];
  const linhas = Math.min(MAX_ITENS, Math.max(5, itens.length + 2));
  const catalogo = Object.fromEntries(opcoes.catalogo.map((x) => [x.nome.toLowerCase(), { p: x.preco, u: x.unidade }]));
  const forma = valores.forma || 'vista';
  const vendedor = valores.vendedor !== undefined ? String(valores.vendedor) : (opcoes.vendedorPadrao ?? '');
  const corpo = `${topo(dono, 'orcamentos', '', plano)}
<style>${ESTILO_CADASTRO}${ESTILO_FORM}</style>
<main class="env">
  <div><a class="volta" href="${editando ? `/orcamentos/${esc(editando.id)}` : '/orcamentos'}">← ${editando ? numOrc(editando.numero) : 'Orçamentos'}</a>
    <h1 style="margin:4px 0 2px">${editando ? `Editar ${numOrc(editando.numero)}` : 'Novo orçamento'}</h1>
    <div class="dica">Salvo, ele fica como rascunho até você enviar. Nada entra no financeiro antes do cliente aprovar.</div></div>
  <form class="cx cad" method="post" action="${editando ? `/orcamentos/${esc(editando.id)}` : '/orcamentos'}" style="padding:18px 20px">
    <input type="hidden" name="form" value="${esc(form)}">
    ${erros._ ? `<div class="aviso" style="margin-bottom:12px">${esc(erros._)}</div>` : ''}
    <div class="grade2">
      <div class="${cls('cliente')}"><label for="o_cliente">Cliente <b>*</b></label>
        <input id="o_cliente" name="cliente" value="${v('cliente')}" list="o_clientes" maxlength="80" required autocomplete="off" placeholder="Nome do cliente">
        <datalist id="o_clientes">${opcoes.clientes.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
        ${rodape('cliente', 'Cliente novo é cadastrado. Com WhatsApp na ficha, o envio abre direto na conversa.')}</div>
      <div class="${cls('validade')}"><label for="o_validade">Válido até</label>
        <input id="o_validade" name="validade" type="date" value="${v('validade')}" min="${esc(hoje)}">
        ${rodape('validade', 'Em branco: 15 dias.')}</div>
      <div class="${cls('vendedor')}"><label for="o_vendedor">Vendedor</label>
        <select id="o_vendedor" name="vendedor">${opcoes.soEle ? '' : '<option value="">Sem vendedor</option>'}
          ${opcoes.vendedores.map((x) => `<option value="${esc(x.id)}"${vendedor === x.id ? ' selected' : ''}>${esc(x.nome)}${CARGO[x.cargo] ? ` · ${esc(CARGO[x.cargo])}` : ''}</option>`).join('')}</select>
        ${rodape('vendedor', 'Aprovado, a venda sai no nome dele.')}</div>
    </div>

    <h2 style="margin:20px 0 4px">Itens</h2>
    <div class="dica">Comece a digitar: serviços e produtos cadastrados trazem o preço sozinhos. Pode escrever um item avulso também.</div>
    ${erros.itens ? `<div class="aviso" style="margin-top:8px">${esc(erros.itens)}</div>` : ''}
    <table class="itens-orc" id="o_itens" data-catalogo="${esc(JSON.stringify(catalogo))}">
      <thead><tr><th>Serviço ou produto</th><th class="q">Qtd.</th><th class="p">Preço</th><th class="t">Total</th></tr></thead>
      <tbody>${Array.from({ length: linhas }, (_, k) => `<tr>
        <td><input name="item_descricao" value="${esc(itens[k]?.descricao ?? '')}" list="o_catalogo" maxlength="200" autocomplete="off" aria-label="Item ${k + 1}"></td>
        <td class="q"><input name="item_qtd" value="${esc(itens[k]?.qtd ?? '')}" inputmode="decimal" placeholder="1" aria-label="Quantidade ${k + 1}"></td>
        <td class="p"><input name="item_preco" value="${esc(itens[k]?.preco ?? '')}" inputmode="decimal" placeholder="0,00" aria-label="Preço ${k + 1}"></td>
        <td class="t n" data-total>—</td></tr>`).join('')}</tbody>
    </table>
    <datalist id="o_catalogo">${opcoes.catalogo.map((x) => `<option value="${esc(x.nome)}">${esc(`${reais(x.preco)}${x.tipo === 'servico' ? ` · serviço${x.unidade && UNIDADE[x.unidade] ? ` ${UNIDADE[x.unidade]}` : ''}` : ' · produto'}`)}</option>`).join('')}</datalist>
    <button type="button" class="bt3" id="o_mais" style="margin-top:8px">+ Linha</button>
    <div class="tot-orc"><span>Subtotal <b class="n" id="o_sub">R$ 0,00</b></span><span>Total <b class="n" id="o_tot">R$ 0,00</b></span></div>

    <h2 style="margin:20px 0 8px">Condições</h2>
    <div class="grade2">
      <div class="${cls('desconto')}"><label for="o_desc">Desconto (R$)</label>
        <input id="o_desc" name="desconto" value="${v('desconto')}" inputmode="decimal" placeholder="0,00">${rodape('desconto')}</div>
      <div class="${cls('forma')}"><label for="o_forma">Pagamento</label>
        <select id="o_forma" name="forma">${FORMAS_ORCAMENTO.map(([k, r]) => `<option value="${k}"${forma === k ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select>${rodape('forma')}</div>
      <div class="${cls('prazo_dias')}"><label for="o_prazo">Vence quantos dias depois de aprovar</label>
        <input id="o_prazo" name="prazo_dias" value="${v('prazo_dias')}" inputmode="numeric" placeholder="0">
        ${rodape('prazo_dias', 'À vista: 0 (na aprovação). Parcelado: quando vence a 1ª; as outras, uma por mês.')}</div>
      <div class="${cls('parcelas')}"><label for="o_parc">Parcelas</label>
        <select id="o_parc" name="parcelas"><option value="">Só se for parcelado</option>
          ${Array.from({ length: MAX_PARCELAS_VENDA - 1 }, (_, i) => i + 2).map((n) => `<option value="${n}"${String(valores.parcelas ?? '') === String(n) ? ' selected' : ''}>${n}x</option>`).join('')}</select>${rodape('parcelas')}</div>
      <div class="${cls('observacao', 'largo')}"><label for="o_obs">Observações para o cliente</label>
        <textarea id="o_obs" name="observacao" maxlength="1000" style="width:100%;font:inherit;font-size:15px;padding:9px 12px;border:1px solid var(--borda);border-radius:9px;min-height:74px" placeholder="Prazo de execução, o que está incluso, garantia…">${v('observacao')}</textarea></div>
    </div>
    <div class="fim"><button class="bt3 forte" type="submit">${editando ? 'Salvar alterações' : 'Salvar orçamento'}</button>
      <span class="dica">Depois de salvar você confere como o cliente vai ver e envia.</span></div>
  </form>
</main>`;
  return moldura(`${editando ? 'Editar' : 'Novo'} orçamento · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT + SCRIPT_FORM);
}

/** Preço do catálogo, total da linha e do orçamento, e "+ Linha". Sem ele o formulário funciona igual. */
const SCRIPT_FORM = `
(function(){
  var tab=document.getElementById('o_itens'); if(!tab)return;
  var cat={}; try{cat=JSON.parse(tab.getAttribute('data-catalogo')||'{}');}catch(e){}
  function num(t){t=String(t||'').replace(/[^0-9.,-]/g,'');if(!t)return null;
    if(t.indexOf(',')>=0)t=t.replace(/[.]/g,'').replace(',','.');else if(/^[0-9]{1,3}([.][0-9]{3})+$/.test(t))t=t.replace(/[.]/g,'');
    var n=parseFloat(t);return isFinite(n)?n:null;}
  function br(v){return 'R$ '+v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});}
  function soma(){var s=0;tab.querySelectorAll('tbody tr').forEach(function(tr){
      var q=num(tr.querySelector('[name=item_qtd]').value), p=num(tr.querySelector('[name=item_preco]').value), d=tr.querySelector('[name=item_descricao]').value.trim();
      var t=d&&p!==null?(q===null?1:q)*p:null; tr.querySelector('[data-total]').textContent=t===null?'—':br(t); if(t)s+=t;});
    var desc=num(document.getElementById('o_desc').value)||0;
    document.getElementById('o_sub').textContent=br(s); document.getElementById('o_tot').textContent=br(Math.max(0,s-desc));}
  tab.addEventListener('input',function(e){
    if(e.target.name==='item_descricao'){var c=cat[e.target.value.trim().toLowerCase()];var tr=e.target.closest('tr');
      if(c){var p=tr.querySelector('[name=item_preco]');if(!p.value)p.value=c.p.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});
        var q=tr.querySelector('[name=item_qtd]');if(!q.value)q.value='1';}}
    soma();});
  document.getElementById('o_desc').addEventListener('input',soma);
  document.getElementById('o_mais').addEventListener('click',function(){var corpo=tab.querySelector('tbody');
    if(corpo.children.length>=${MAX_ITENS})return; var tr=corpo.lastElementChild.cloneNode(true);
    tr.querySelectorAll('input').forEach(function(i){i.value='';}); tr.querySelector('[data-total]').textContent='—'; corpo.appendChild(tr); tr.querySelector('input').focus();});
  soma();
})();`;

/** A tela do dono: o documento como o cliente vê, e o que fazer com ele. */
export function paginaProposta({ dono, plano = null, p, empresa, logo, hoje, form = '', aviso = null, erro = null, descricoes = {}, pode = {}, nonce = null }) {
  const s = situacaoDa(p, hoje);
  const aberto = s === 'enviado' || s === 'rascunho' || s === 'expirado';
  const botao = (acao, rotulo, forte = false, confirma = null) => `<form method="post" action="/orcamentos/${esc(p.id)}/${acao}"${confirma ? ` data-confirma="${esc(confirma)}"` : ''}>
      <input type="hidden" name="form" value="${esc(form)}"><button class="bt3${forte ? ' forte' : ''}" type="submit">${rotulo}</button></form>`;
  const acoes = [
    pode.editar && aberto && s !== 'expirado' ? `<a class="bt3" href="/orcamentos/${esc(p.id)}/editar">Editar</a>` : '',
    pode.editar && ['rascunho', 'enviado'].includes(s) ? botao('enviar', s === 'rascunho' ? 'Enviar ao cliente' : 'Enviar de novo', true) : '',
    pode.aprovar && aberto ? botao('aprovar', 'O cliente aprovou (registrar)', false, 'Registrar a aprovação? Vira venda, com as contas a receber.') : '',
    pode.editar && ['rascunho', 'enviado', 'expirado'].includes(s) ? botao('cancelar', 'Cancelar orçamento', false, 'Cancelar este orçamento?') : '',
    '<button class="bt3" type="button" data-imprimir>Imprimir / PDF</button>',
  ].filter(Boolean).join('');
  const faturas = !p.faturas.length ? '' : `<div class="cx tab nao-imprime" style="max-width:860px;width:100%;margin:0 auto"><h2 style="margin:0 0 8px">Faturas da venda #${esc(p.vendaNumero)}</h2>
    <table class="rel"><thead><tr><th>Parcela</th><th>Vencimento</th><th class="d">Valor</th><th class="d">Em aberto</th><th></th></tr></thead><tbody>
    ${p.faturas.map((f) => `<tr>${td('Parcela', f.parcela ?? 'única')}${td('Vencimento', data(f.vencimento))}${td('Valor', `<span class="n">${reais(f.valor)}</span>`, 'd')}
      ${td('Em aberto', f.aberto > 0 ? `<span class="n">${reais(f.aberto)}</span>` : '<span class="selo bom">paga</span>', 'd')}
      ${td('', pode.fatura ? `<a class="bt3" href="/faturas/${esc(f.id)}">Fatura</a>` : '', 'd')}</tr>`).join('')}
    </tbody></table></div>`;
  const banner = s === 'aprovado'
    ? `<div class="faixa-ok">Aprovado${p.respostaNome ? ` por <b>${esc(p.respostaNome)}</b>` : ''}${p.respondidoEm ? ` em ${data(new Date(p.respondidoEm).toISOString())}` : ''}. Virou a <b>venda #${esc(p.vendaNumero)}</b>, com as contas a receber.</div>`
    : s === 'recusado' ? `<div class="faixa-ruim">Recusado${p.respostaNome ? ` por ${esc(p.respostaNome)}` : ''}${p.motivo ? `: “${esc(p.motivo)}”` : '.'}</div>`
      : s === 'expirado' ? '<div class="faixa-ruim">Passou da validade sem resposta. Edite a validade para reenviar, ou registre a aprovação se o cliente aprovou por outro canal.</div>'
        : s === 'enviado' ? `<div class="aviso">Enviado${p.enviadoEm ? ` em ${data(new Date(p.enviadoEm).toISOString())}` : ''}. Aguardando o cliente responder pelo link.</div>` : '';
  const corpo = `${topo(dono, 'orcamentos', '', plano)}
<style>${ESTILO_DOC}${ESTILO_CADASTRO}</style>
<main class="env">
  <div class="nao-imprime" style="max-width:860px;width:100%;margin:0 auto"><a class="volta" href="/orcamentos">← Orçamentos</a></div>
  ${aviso ? `<div class="feito nao-imprime" style="max-width:860px;width:100%;margin:0 auto;background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px">${esc(aviso)}</div>` : ''}
  ${erro ? `<div class="aviso nao-imprime" style="max-width:860px;width:100%;margin:0 auto">${esc(erro)}</div>` : ''}
  <div class="nao-imprime" style="max-width:860px;width:100%;margin:0 auto">${banner}</div>
  <div class="acoes-doc">${acoes}</div>
  ${documentoOrcamento(p, { empresa, logo, hoje, descricoes })}
  ${faturas}
</main>`;
  return moldura(`${numOrc(p.numero)} · Orçamentos`, corpo, nonce, SCRIPT + SCRIPT_DOC + SCRIPT_CONFIRMA);
}

const SCRIPT_CONFIRMA = `
document.addEventListener('submit',function(e){var f=e.target.closest('[data-confirma]');if(f&&!confirm(f.getAttribute('data-confirma')))e.preventDefault();});`;

/** A fatura, para o dono: o documento e as ações (enviar, receber, imprimir). */
export function paginaFaturaDono({ dono, plano = null, f, empresa, logo, pix, semPix = false, form = '', pode = {}, nonce = null }) {
  const corpo = `${topo(dono, 'financeiro', '', plano)}
<style>${ESTILO_DOC}</style>
<main class="env">
  <div class="nao-imprime" style="max-width:860px;width:100%;margin:0 auto"><a class="volta" href="/financeiro/receber">← A receber</a></div>
  ${semPix ? `<div class="aviso nao-imprime" style="max-width:860px;width:100%;margin:0 auto">Sem chave Pix cadastrada, a fatura sai sem o QR Code. Cadastre em <a href="/empresa">Minha Empresa</a>.</div>` : ''}
  <div class="acoes-doc">
    ${!f.quitada ? `<form method="post" action="/faturas/${esc(f.id)}/enviar"><input type="hidden" name="form" value="${esc(form)}"><button class="bt3 forte" type="submit">Enviar ao cliente</button></form>` : ''}
    ${!f.quitada && pode.receber ? `<a class="bt3" href="/receber/${esc(f.id)}">Receber</a>` : ''}
    <button class="bt3" type="button" data-imprimir>Imprimir / PDF</button>
  </div>
  ${documentoFatura(f, { empresa, logo, pix })}
</main>`;
  return moldura(`Fatura · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT + SCRIPT_DOC);
}

/** Depois de "Enviar": o link pronto, para mandar no WhatsApp ou copiar. */
export function paginaLinkPronto({ dono, plano = null, titulo, url, whatsapp = null, volta, textoVolta, semTelefone = false, nonce = null }) {
  const corpo = `${topo(dono, 'orcamentos', '', plano)}
<main class="env" style="max-width:640px">
  <div class="cx" style="padding:22px 24px">
    <h1 style="margin:0 0 6px">${esc(titulo)}</h1>
    <div class="dica">O link é só deste documento e não precisa de senha. Cada envio gera um link novo.</div>
    <input id="link-doc" value="${esc(url)}" readonly style="width:100%;margin-top:14px;font:13px ui-monospace,monospace;padding:10px;border:1px solid var(--borda);border-radius:8px;background:#F6F8FB">
    <div style="display:flex;gap:10px;flex-wrap:wrap;margin-top:14px">
      ${whatsapp ? `<a class="bt" href="${esc(whatsapp)}" target="_blank" rel="noopener noreferrer">Abrir no WhatsApp</a>` : ''}
      <button class="bt3" type="button" data-copiar="link-doc">Copiar link</button>
      <a class="bt3" href="${esc(volta)}">${esc(textoVolta)}</a>
    </div>
    ${semTelefone ? '<div class="dica" style="margin-top:12px">O cliente não tem WhatsApp na ficha: o WhatsApp abre para você escolher a conversa. Cadastre o número na ficha do cliente para abrir direto.</div>' : ''}
  </div>
</main>`;
  return moldura(titulo, corpo, nonce, SCRIPT + SCRIPT_DOC);
}
