/**
 * As telas da entrada pela NF-e de compra (/estoque/nota): mandar o XML,
 * conferir item a item (novo, ligar a um produto ou pular, e o fator da
 * unidade) e o resumo do que entrou.
 */
import { esc, moldura, topo } from './html.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const q = (v) => String(Math.round(Number(v) * 1000) / 1000).replace('.', ',');

const ESTILO = `
.nf-up{border:2px dashed var(--borda);border-radius:var(--r-g);padding:28px;text-align:center;background:#F7F9FC}
.nf-up.sobre{border-color:var(--menta);background:#F1FAF6}
.nf-up input[type=file]{display:block;margin:14px auto 0}
.nf-cab{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:14px}
.nf-cab div{background:#F7F9FC;border:1px solid var(--linha);border-radius:10px;padding:10px 12px}
.nf-cab small{display:block;font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco)}
.nf-cab b{display:block;font-size:15px;margin-top:3px}
.nf-it td{vertical-align:top}
.nf-it select,.nf-it input{font:inherit;font-size:13.5px;padding:7px 9px;border:1px solid var(--borda);border-radius:8px;background:#fff;min-width:0}
.nf-it .acao{display:flex;flex-direction:column;gap:6px;min-width:220px}
.nf-it .porque{font-size:11.5px;color:#0B5C42}
.nf-it .cod{font-size:11.5px;color:var(--fraco)}
.cx-erro{background:#FDF1EB;border:1px solid #F2D2C2;color:#A8380A;border-radius:9px;padding:10px 14px;font-size:13.5px;margin-bottom:12px}
.cx-ok{background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px;margin-bottom:12px}
@media(max-width:800px){.nf-cab{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

const SCRIPT_UP = `
(function(){
  var f=document.getElementById('nf-arq'),t=document.getElementById('nf-xml'),z=document.getElementById('nf-zona'),fm=document.getElementById('nf-form');
  function le(arq){if(!arq)return;if(arq.size>1500000){alert('Arquivo grande demais para uma NF-e.');return;}
    var r=new FileReader();r.onload=function(){t.value=r.result;fm.submit();};r.readAsText(arq,'utf-8');}
  f.addEventListener('change',function(){le(f.files[0]);});
  ['dragover','dragenter'].forEach(function(ev){z.addEventListener(ev,function(e){e.preventDefault();z.classList.add('sobre');});});
  ['dragleave','drop'].forEach(function(ev){z.addEventListener(ev,function(e){e.preventDefault();z.classList.remove('sobre');});});
  z.addEventListener('drop',function(e){le(e.dataTransfer.files[0]);});
})();`;

// mostra só o campo da escolha (novo / ligar / pular) e refaz o preço quando o fator muda
// (enquanto a pessoa não mexeu no preço)
const SCRIPT_CONFERIR = `
(function(){
  var preco=function(c){var p=c*2;if(!(p>0))return '';if(p<5)return (Math.round(p*10)/10).toFixed(2).replace('.',',');return (Math.floor(p)+0.9).toFixed(2).replace('.',',');};
  document.querySelectorAll('.acao[data-item]').forEach(function(b){
    var sel=b.querySelector('select'),fator=b.querySelector('[data-fator]'),pr=b.querySelector('[data-preco]'),custo=Number(b.dataset.custo)||0,mexeu=false;
    var mostra=function(){var a=sel.value;b.querySelectorAll('.so-novo').forEach(function(x){x.style.display=a==='novo'?'':'none';});
      b.querySelectorAll('.so-ligar').forEach(function(x){x.style.display=a==='ligar'?'':'none';});b.querySelectorAll('.so-entra').forEach(function(x){x.style.display=a==='pular'?'none':'';});};
    sel.addEventListener('change',mostra);mostra();
    if(pr){pr.addEventListener('input',function(){mexeu=true;});
      fator.addEventListener('input',function(){var f=Number(String(fator.value).replace(',','.'));if(!mexeu&&f>0)pr.value=preco(custo/f);});}
  });
})();`;

export function paginaNotaEnviar({ dono, plano, nonce, form, recentes = [], erro = null }) {
  const corpo = `${topo(dono, 'estoque', '', plano)}<style>${ESTILO}</style>
<main class="env">
  <a class="volta" href="/estoque">← Estoque</a>
  <div class="secao" style="margin-top:4px"><div><h1>Entrada pela nota de compra (XML)</h1>
    <div class="dica">Mande o XML da NF-e que o fornecedor enviou: os produtos entram no estoque pelo custo real (com frete, IPI e ST), com o código de barras da nota, e as duplicatas viram contas a pagar.</div></div></div>
  ${erro ? `<div class="cx-erro">${esc(erro)}</div>` : ''}
  <form method="post" action="/estoque/nota" id="nf-form" class="cx">
    <input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="ler">
    <div class="nf-up" id="nf-zona"><div style="font-size:30px">📄</div><b>Arraste o arquivo .xml aqui</b><div class="dica">ou escolha no computador / celular</div>
      <input type="file" id="nf-arq" accept=".xml,text/xml,application/xml"></div>
    <details style="margin-top:12px"><summary class="dica" style="cursor:pointer">Ou cole o conteúdo do XML</summary>
      <textarea id="nf-xml" name="xml" rows="6" style="width:100%;font:12px ui-monospace,Consolas,monospace;margin-top:8px;border:1px solid var(--borda);border-radius:8px;padding:8px"></textarea>
      <button class="bt" type="submit" style="margin-top:8px">Ler a nota</button></details>
    <div class="dica" style="margin-top:12px">Onde achar o XML: no e-mail do fornecedor (anexo .xml), no portal dele, ou no site da SEFAZ / app "NF-e" com a chave de acesso. O PDF (DANFE) não serve: precisa ser o XML.</div>
  </form>
  ${recentes.length ? `<section class="cx tab" style="margin-top:16px"><h2 style="margin:0 0 8px">Notas que já entraram</h2><table class="rel"><thead><tr><th>Nota</th><th>Fornecedor</th><th>Emissão</th><th class="d">Itens</th><th class="d">Valor</th><th>Importada</th></tr></thead><tbody>
    ${recentes.map((n) => `<tr><td data-r="Nota">nº ${esc(n.numero ?? '—')}${n.serie ? `/${esc(n.serie)}` : ''}</td><td data-r="Fornecedor">${esc(n.fornecedor ?? '—')}</td><td data-r="Emissão">${dataBr(n.emissao)}</td><td data-r="Itens" class="d">${n.itens}</td><td data-r="Valor" class="d">${reais(n.valor)}</td><td data-r="Importada">${new Date(n.importada_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}</td></tr>`).join('')}</tbody></table></section>` : ''}
</main>`;
  return moldura('Entrada pela nota de compra', corpo, nonce, SCRIPT_UP);
}

/** A conferência. `p` = previaDaNota; `nota` = leNotaXml; `xml64` vai de volta escondido. */
export function paginaNotaConferir({ dono, plano, nonce, form, nota, p, xml64, erros = [], podeContas = true, valores = null }) {
  const nomes = p.produtos.map((x) => x.nome);
  const nomeDe = new Map(p.produtos.map((x) => [x.id, x.nome]));
  const v = (k, padrao) => (valores && Object.hasOwn(valores, k) ? valores[k] : padrao);
  const linha = (i) => {
    const s = i.sugestao;
    const acao = v(`a_${i.n}`, s.acao);
    return `<tr>
      <td data-r="Item"><b>${esc(i.nome)}</b><div class="cod">cód. ${esc(i.codigo ?? '—')}${i.ean ? ` · EAN ${esc(i.ean)}` : ' · sem EAN'}${i.ncm ? ` · NCM ${esc(i.ncm)}` : ''}</div></td>
      <td data-r="Qtd." class="d">${q(i.quantidade)} ${esc(i.unidade)}</td>
      <td data-r="Custo real" class="d">${reais(i.custoUnitario)}<div class="cod">total ${reais(i.custoTotal)}</div></td>
      <td data-r="O que fazer"><div class="acao" data-item="${i.n}" data-custo="${i.custoUnitario}">
        <select name="a_${i.n}" aria-label="O que fazer com o item ${i.n}">
          <option value="novo"${acao === 'novo' ? ' selected' : ''}>Criar produto novo</option>
          <option value="ligar"${acao === 'ligar' ? ' selected' : ''}>Somar a um produto que já tenho</option>
          <option value="pular"${acao === 'pular' ? ' selected' : ''}>Pular (uso e consumo, brinde)</option></select>
        <input name="p_${i.n}" class="so-ligar" list="nf-prods" placeholder="digite e escolha o seu produto" value="${esc(v(`p_${i.n}`, s.produtoId ? nomeDe.get(s.produtoId) ?? '' : ''))}" aria-label="Produto que já tenho">
        ${s.porque ? `<span class="porque">✓ sugerido: ${esc(s.porque)}</span>` : ''}
        <input name="nm_${i.n}" class="so-novo" value="${esc(v(`nm_${i.n}`, s.nome ?? i.nome))}" placeholder="nome do produto novo" aria-label="Nome do produto novo">
        <label class="cod so-novo">Preço de venda (unidade) <input name="pr_${i.n}" data-preco inputmode="decimal" value="${esc(v(`pr_${i.n}`, (s.preco !== undefined && s.preco !== null ? Number(s.preco).toFixed(2).replace('.', ',') : '')))}" style="width:100px"></label>
        <label class="cod so-entra">Cada ${esc(i.unidade)} da nota = <input name="f_${i.n}" data-fator inputmode="decimal" value="${esc(v(`f_${i.n}`, String(s.fator ?? 1).replace('.', ',')))}" style="width:70px"> unidade(s) minhas</label>${s.porqueFator ? `<span class="porque so-novo">✓ fator: ${esc(s.porqueFator)}</span>` : ''}
      </div></td></tr>`;
  };
  const dups = nota.duplicatas;
  const corpo = `${topo(dono, 'estoque', '', plano)}<style>${ESTILO}</style>
<main class="env">
  <a class="volta" href="/estoque/nota">← Outra nota</a>
  <div class="secao" style="margin-top:4px"><div><h1>Conferir a nota nº ${esc(nota.numero ?? '—')}</h1><div class="dica">Confira o que fazer com cada item. Nada entra no estoque antes de você apertar "Dar entrada".</div></div></div>
  ${erros.length ? `<div class="cx-erro">${erros.map(esc).join('<br>')}</div>` : ''}
  ${p.ja ? `<div class="cx-erro">Essa nota já entrou no estoque em ${new Date(p.ja.importada_em).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' })}. Importar de novo não duplica nada.</div>` : ''}
  ${p.destinoErrado ? '<div class="cx-erro">Atenção: essa nota foi emitida para OUTRO CNPJ, não o da sua empresa (Minha empresa). Confira se é mesmo sua.</div>' : ''}
  ${nota.saida === false || nota.devolucao ? '<div class="cx-erro">Essa nota é de entrada/devolução emitida pelo próprio destinatário — confira se é mesmo uma compra.</div>' : ''}
  ${nota.autorizada === false ? '<div class="cx-erro">O XML não traz a autorização da SEFAZ (cStat 100). Confira se a nota é válida antes de dar entrada.</div>' : ''}
  <div class="nf-cab">
    <div><small>Fornecedor</small><b>${esc(nota.emitente.fantasia || nota.emitente.nome)}</b><span class="dica">${p.fornecedor ? 'já cadastrado' : 'será cadastrado'}${nota.emitente.cnpj ? ` · CNPJ ${esc(nota.emitente.cnpj)}` : ''}</span></div>
    <div><small>Emissão</small><b>${dataBr(nota.emissao)}</b><span class="dica">${esc(nota.natureza ?? '')}</span></div>
    <div><small>Itens</small><b>${nota.itens.length}</b><span class="dica">produtos ${reais(nota.totais.produtos)}</span></div>
    <div><small>Total da nota</small><b>${reais(nota.totais.nota)}</b><span class="dica">${nota.totais.frete ? `frete ${reais(nota.totais.frete)} · ` : ''}${nota.totais.ipi ? `IPI ${reais(nota.totais.ipi)} · ` : ''}${nota.totais.st ? `ST ${reais(nota.totais.st)}` : ''}</span></div>
  </div>
  <form method="post" action="/estoque/nota">
    <input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="acao" value="importar"><input type="hidden" name="xml64" value="${esc(xml64)}">
    <datalist id="nf-prods">${nomes.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
    <div class="cx tab"><table class="rel nf-it"><thead><tr><th>Item da nota</th><th class="d">Qtd.</th><th class="d">Custo real (un.)</th><th>O que fazer</th></tr></thead>
      <tbody>${p.itens.map(linha).join('')}</tbody></table>
      <div class="dica" style="margin-top:8px">Custo real = valor do item − desconto + frete + seguro + outras despesas + IPI + ICMS-ST, dividido pela quantidade (e pelo fator). É ele que vai para o custo do produto e para a margem.</div></div>
    <section class="cx" style="margin-top:14px"><h2>Contas a pagar</h2>
      ${!podeContas ? '<div class="dica">Seu perfil não lança contas: o estoque entra e o financeiro fica para quem pode.</div><input type="hidden" name="contas" value="nao">' : `
      <div style="display:flex;flex-direction:column;gap:8px;font-size:14px">
        ${dups.length ? `<label><input type="radio" name="contas" value="duplicatas" checked> Lançar as ${dups.length} ${dups.length === 1 ? 'duplicata' : 'duplicatas'} da nota: ${dups.map((d) => `${dataBr(d.vencimento)} ${reais(d.valor)}`).join(' · ')}</label>` : ''}
        <label><input type="radio" name="contas" value="pago"${dups.length ? '' : ' checked'}> Já paguei (à vista): ${reais(nota.totais.nota)} sai do caixa hoje</label>
        <label><input type="radio" name="contas" value="vencimento"> Vou pagar ${reais(nota.totais.nota)} em <input type="date" name="vencimento" style="font:inherit;padding:4px 6px;border:1px solid var(--borda);border-radius:6px"></label>
        <label><input type="radio" name="contas" value="nao"> Não lançar (já lancei por fora)</label>
      </div>`}
    </section>
    <div style="margin-top:16px;display:flex;gap:10px;align-items:center;flex-wrap:wrap"><button class="bt" type="submit"${p.ja ? ' disabled' : ''}>Dar entrada no estoque</button><span class="dica">Da próxima nota deste fornecedor, os itens já vêm ligados.</span></div>
  </form>
</main>`;
  return moldura(`Nota nº ${nota.numero ?? ''}`, corpo, nonce, SCRIPT_CONFERIR);
}

export function paginaNotaFeita({ dono, plano, nonce, r }) {
  const corpo = `${topo(dono, 'estoque', '', plano)}<style>${ESTILO}</style>
<main class="env">
  <div class="secao" style="margin-top:0"><div><h1>${r.ja ? 'Essa nota já tinha entrado' : 'Nota lançada ✓'}</h1></div></div>
  ${r.ja ? '<div class="cx-ok">Nada foi duplicado.</div>' : `<div class="cx-ok">${r.novos} ${r.novos === 1 ? 'produto novo' : 'produtos novos'}, ${r.ligados} ${r.ligados === 1 ? 'somado' : 'somados'} a produtos que você já tinha${r.pulados ? `, ${r.pulados} ${r.pulados === 1 ? 'pulado' : 'pulados'}` : ''} · fornecedor ${esc(r.fornecedor)}${r.fornecedorNovo ? ' (cadastrado agora)' : ''} · ${r.contas ? `${r.contas} ${r.contas === 1 ? 'conta lançada' : 'contas lançadas'} no financeiro` : 'sem contas lançadas'}.</div>
  <div class="cx tab"><table class="rel"><thead><tr><th>Produto</th><th class="d">Entrou</th><th class="d">Custo (un.)</th></tr></thead><tbody>
    ${r.resumo.map((x) => `<tr><td data-r="Produto">${esc(x.nome)}</td><td data-r="Entrou" class="d">${q(x.quantidade)}</td><td data-r="Custo" class="d">${x.custo !== null ? reais(x.custo) : '—'}</td></tr>`).join('')}</tbody></table></div>`}
  <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap"><a class="bt" href="/estoque/nota">Outra nota</a><a class="bt2" href="/estoque">Ver o estoque</a><a class="bt2" href="/empresa/codigos">Códigos de barras</a>${r.contas ? '<a class="bt2" href="/financeiro/pagar">Contas a pagar</a>' : ''}</div>
</main>`;
  return moldura('Nota lançada', corpo, nonce);
}
