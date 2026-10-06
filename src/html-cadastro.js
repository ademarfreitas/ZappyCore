/**
 * Cadastro pelo site: o botão "+ Cadastrar" das abas e a tela de conferência
 * de produto que já existe.
 *
 * O botão é um <details>: abre e fecha o formulário sem JavaScript, funciona
 * no teclado e no leitor de tela, e não precisa de mais nada no CSP. Quando o
 * envio volta com erro, ele já vem ABERTO, com o que a pessoa digitou e a
 * mensagem de cada campo — digitar tudo de novo é o que faz desistir.
 */
import { esc, ICONE } from './html.js';
import { FORMULARIOS, mostraCampo } from './cadastro.js';
import { ESTADOS, FORA, VERSAO_MUNICIPIOS } from './municipios.js';

export const ESTILO_CADASTRO = `
details.cad{background:var(--papel);border:1px solid var(--borda);border-radius:var(--r-g);box-shadow:var(--sombra)}
details.cad>summary{list-style:none;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:12px;padding:14px 18px}
details.cad>summary::-webkit-details-marker{display:none}
details.cad>summary .t{font-size:13.5px;font-weight:600}
details.cad>summary .t small{display:block;font-weight:400;font-size:12px;color:var(--fraco);margin-top:2px}
details.cad>summary .bt3{pointer-events:none}
details.cad[open]>summary{border-bottom:1px solid var(--linha)}
details.cad[open]>summary .bt3{background:#fff;color:var(--meio);border-color:var(--borda)}
.cad form{padding:16px 18px 18px}
.cad .grade2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px 18px}
.cad .c label{display:block;font-size:11.5px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:var(--fraco);margin-bottom:6px}
.cad .c label b{color:var(--barro)}
.cad .c input,.cad .c select{width:100%;font:inherit;font-size:15px;padding:9px 12px;border:1px solid var(--borda);border-radius:9px;background:#fff;color:var(--tinta)}
.cad .c select{height:42px;padding:0 10px;cursor:pointer}
.cad .c.largo{grid-column:1 / -1}
.cad .c input:focus,.cad .c select:focus{outline:none;border-color:var(--marinho-3);box-shadow:0 0 0 3px rgba(46,85,132,.12)}
.cad .c .d{margin-top:5px;font-size:11.5px;color:var(--fraco)}
.cad .c.erro input,.cad .c.erro select{border-color:var(--barro);background:#FEFAF8}
.cad .c .e{margin-top:5px;font-size:12px;color:var(--barro);font-weight:500}
.cad .fim{display:flex;align-items:center;gap:12px;margin-top:16px;flex-wrap:wrap}
.bt3{display:inline-flex;align-items:center;gap:7px;min-height:38px;padding:0 14px;border-radius:9px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid var(--borda);background:#fff;color:var(--tinta);white-space:nowrap}
.bt3.forte{background:var(--marinho);border-color:var(--marinho);color:#fff}
.bt3.forte:hover{background:var(--marinho-2);color:#fff}
@media(max-width:700px){.cad .grade2{grid-template-columns:1fr}}

/* conferência de produto que já existe */
.conc .quadro{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1px;background:var(--linha);border:1px solid var(--borda);border-radius:10px;overflow:hidden;margin-top:14px}
.conc .quadro>div{background:#fff;padding:12px 14px}
.conc .quadro .r{font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco)}
.conc .quadro .v{margin-top:4px;font-size:18px;font-weight:600}
.conc .mud{margin-top:14px;font-size:13.5px;line-height:1.7}
.conc .mud s{color:var(--fraco)}
.escolha{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-top:14px}
.escolha label{display:block;border:1.5px solid var(--borda);border-radius:11px;padding:14px 16px;cursor:pointer;background:#fff}
.escolha label:hover{border-color:var(--marinho-3)}
.escolha input{margin-right:8px}
.escolha label:has(input:checked){border-color:var(--marinho);background:#F4F8FD;box-shadow:0 0 0 3px rgba(46,85,132,.10)}
.escolha .t{font-weight:600;font-size:14px}
.escolha .n{margin-top:6px;font-size:13px;color:var(--meio)}
.escolha .n b{font-size:16px;color:var(--tinta)}
.motivo{margin-top:14px;background:var(--ambar-fundo);border:1px solid #EFDFB8;border-radius:11px;padding:14px 16px}
.motivo .t{font-weight:600;font-size:13.5px;color:#6B4E00}
.motivo .ops{display:flex;flex-wrap:wrap;gap:8px;margin-top:10px}
.motivo .ops label{display:inline-flex;align-items:center;gap:6px;background:#fff;border:1px solid #E6D3A6;border-radius:999px;padding:6px 12px;font-size:13px;cursor:pointer}
.motivo .ops label:has(input:checked){border-color:#946200;background:#FFF6DD;font-weight:600}
@media(max-width:700px){.escolha,.conc .quadro{grid-template-columns:1fr}}
`;

/**
 * O botão e o formulário.
 * @param opts.aberto  vem aberto (depois de um erro, ou quando pedido)
 * @param opts.erros   { campo: 'mensagem' }
 * @param opts.valores o que a pessoa tinha digitado
 */
export function blocoCadastro(qual, { form = '', aberto = false, erros = {}, valores = {}, trancado = null } = {}) {
  const f = FORMULARIOS[qual];
  if (!f) return '';
  if (trancado) {
    return `<div class="cx"><div style="display:flex;justify-content:space-between;gap:12px;align-items:center;flex-wrap:wrap">
      <div><b style="font-size:13.5px">Cadastrar ${esc(f.titulo)}</b><div class="dica">${esc(trancado)}</div></div>
      <a class="bt3" href="/planos">Ver planos</a></div></div>`;
  }
  const obrig = f.campos.filter((c) => c.obrigatorio).map((c) => c.rotulo.toLowerCase()).join(', ');
  return `<details class="cad"${aberto ? ' open' : ''}>
    <summary>
      <span class="t">Cadastrar ${esc(f.titulo)}<small>Obrigatório: ${esc(obrig)}.</small></span>
      <span class="bt3 forte">+ Cadastrar ${esc(f.titulo)}</span>
    </summary>
    <form method="post" action="/cadastrar/${qual}">
      <input type="hidden" name="form" value="${esc(form)}">
      ${erros._ ? `<div class="aviso" style="margin-bottom:12px">${esc(erros._)}</div>` : ''}
      ${camposDoFormulario(qual, { erros, valores })}
      <div class="fim">
        <button class="bt3 forte" type="submit">Salvar ${esc(f.titulo)}</button>
        <span class="dica">Campos com <b style="color:var(--barro)">*</b> são obrigatórios.${qual === 'produtos' ? ' Se o produto já existir, eu mostro o que muda antes de gravar.' : ' Se já existir alguém com esse nome, eu atualizo em vez de duplicar.'}</span>
      </div>
    </form>
  </details>`;
}


/**
 * Os campos do formulário (a grade), sem o botão nem o <form>: o "+ Cadastrar"
 * e a ficha do cliente usam os mesmos, para as duas telas nunca divergirem.
 */
export function camposDoFormulario(qual, { erros = {}, valores = {}, ficha = false } = {}) {
  const f = FORMULARIOS[qual];
  const campo = (c) => {
    const ruim = erros[c.campo];
    const valor = valores[c.campo] ?? '';
    const numerico = ['dinheiro', 'quantidade'].includes(c.tipo);
    const id = `cad_${qual}_${c.campo}`;
    const rodape = ruim ? `<div class="e">${esc(ruim)}</div>` : c.dica ? `<div class="d">${esc(c.dica)}</div>` : '';
    if (c.tipo === 'uf') {
      const op = (v, t) => `<option value="${v}"${valor === v ? ' selected' : ''}>${esc(t)}</option>`;
      return `<div class="c${ruim ? ' erro' : ''}">
      <label for="${id}">${esc(c.rotulo)}</label>
      <select id="${id}" name="${c.campo}"${ruim ? ' aria-invalid="true"' : ''}>
        ${op('', 'Selecione o estado')}${Object.entries(ESTADOS).map(([uf, nome]) => op(uf, `${uf} — ${nome}`)).join('')}${op(FORA, 'Fora do Brasil')}
      </select>${rodape}
    </div>`;
    }
    // a lista de cidades chega depois, pelo script (é grande: 5.571 nomes); sem
    // script o campo continua valendo, e o servidor confere o nome do mesmo jeito
    const lista = c.tipo === 'cidade' ? ` list="${id}_lista" data-municipios="/municipios.js?v=${VERSAO_MUNICIPIOS}"` : '';
    return `<div class="c${ruim ? ' erro' : ''}${c.largo ? ' largo' : ''}">`
      + (c.tipo === 'cidade' ? `<datalist id="${id}_lista"></datalist>` : '') + `
      <label for="cad_${qual}_${c.campo}">${esc(c.rotulo)}${c.obrigatorio ? ' <b>*</b>' : ''}</label>
      <input id="cad_${qual}_${c.campo}" name="${c.campo}" value="${esc(valor)}" placeholder="${esc(c.exemplo)}"
        ${c.obrigatorio ? 'required' : ''} ${numerico ? 'inputmode="decimal"' : ''} ${c.tipo === 'telefone' ? 'inputmode="tel"' : ''}
        maxlength="${c.max ?? 40}" autocomplete="off"${lista}${ruim ? ' aria-invalid="true"' : ''}>
      ${ruim ? `<div class="e">${esc(ruim)}</div>` : c.dica ? `<div class="d">${esc(c.dica)}</div>` : ''}
    </div>`;
  };
  return `<div class="grade2">${f.campos.filter((c) => ficha || !c.ficha).map(campo).join('')}</div>`;
}

const qtd = (v) => Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });

/**
 * A conferência do produto que já existe. Os dados do formulário voltam em
 * campos escondidos — e o servidor valida TUDO de novo ao confirmar, porque
 * campo escondido é campo que qualquer um edita.
 */
export function corpoConciliacao({ form, existente, dados, comp, erro = null, escolha = {} }) {
  const oculto = (k, v) => `<input type="hidden" name="${k}" value="${esc(v ?? '')}">`;
  const rotulo = { preco: 'Preço de venda', custo: 'Custo', estoque_minimo: 'Estoque mínimo' };
  const mudancas = comp.mudancas.map((m) =>
    `<div>${esc(rotulo[m.campo])}: <s>${esc(mostraCampo(m.campo, m.antes))}</s> → <b>${esc(mostraCampo(m.campo, m.depois))}</b></div>`).join('');

  // Pelo cadastro o estoque só AUMENTA. As duas opções são somar ou não mexer —
  // reduzir não aparece aqui, porque quem digita um número menor que o saldo
  // pode estar achando que informa o total, e aí sumiriam unidades caladas.
  const quantidade = !comp.temQuantidade ? '' : `
    <h2 style="margin-top:22px">E as ${qtd(comp.quantidade)} unidades que você digitou?</h2>
    ${comp.menor ? `<div class="motivo">
      <div class="t">${ICONE.atencao} Você tem <b>${qtd(existente.estoque)}</b> em estoque e digitou <b>${qtd(comp.quantidade)}</b>.</div>
      <div class="dica" style="margin-top:4px">Pelo cadastro o estoque só aumenta. Se essas ${qtd(comp.quantidade)} chegaram agora, eu somo.
        Se o que você quis dizer é que só restam ${qtd(comp.quantidade)}, isso não se faz aqui: escolha "não mexer" e registre a baixa no WhatsApp, mandando <code class="cmd">contei ${qtd(comp.quantidade)} ${esc(existente.nome.toLowerCase())}</code>.</div>
    </div>` : '<div class="dica">Pelo cadastro o estoque só aumenta: ou eu somo, ou não mexo.</div>'}
    <div class="escolha">
      <label><input type="radio" name="adicionar" value="sim" required${escolha.adicionar === 'sim' ? ' checked' : ''}>
        <span class="t">Chegaram agora — somar</span>
        <div class="n">${qtd(existente.estoque)} + ${qtd(comp.quantidade)} = <b>${qtd(comp.fica)}</b></div></label>
      <label><input type="radio" name="adicionar" value="nao" required${escolha.adicionar === 'nao' ? ' checked' : ''}>
        <span class="t">Não mexer no estoque</span>
        <div class="n">Continua em <b>${qtd(existente.estoque)}</b>. Só atualizo preço e custo.</div></label>
    </div>`;

  return `<form class="cx conc" method="post" action="/cadastrar/produtos/confirmar">
    ${oculto('form', form)}${oculto('produto_id', existente.id)}
    ${['nome', 'preco', 'custo', 'estoque', 'estoque_minimo', 'codigo_barras'].map((k) => oculto(k, dados[k])).join('')}
    <h2>Esse produto já existe: <b>${esc(existente.nome)}</b></h2>
    <div class="dica">Você digitou "${esc(dados.nome)}". Para não duplicar, confira o que vai mudar nele.</div>
    ${erro ? `<div class="aviso" style="margin-top:12px">${esc(erro)}</div>` : ''}
    <div class="quadro">
      <div><div class="r">Em estoque</div><div class="v n">${qtd(existente.estoque)}</div></div>
      <div><div class="r">Preço</div><div class="v n">${esc(mostraCampo('preco', existente.preco))}</div></div>
      <div><div class="r">Custo</div><div class="v n">${esc(mostraCampo('custo', existente.custo))}</div></div>
    </div>
    ${mudancas ? `<div class="mud">${mudancas}</div>` : '<div class="mud dica">Preço, custo e mínimo continuam como estão.</div>'}
    ${quantidade}
    <div class="fim" style="display:flex;gap:12px;margin-top:20px;flex-wrap:wrap;align-items:center">
      <button class="bt3 forte" type="submit">Confirmar</button>
      <a class="bt3" href="/produtos?novo=1">Não é esse — é outro produto</a>
      <span class="dica">Se for outro, use um nome que diferencie, como "${esc(existente.nome)} M".</span>
    </div>
  </form>`;
}

/**
 * Cidade com sugestão: a lista do IBGE só é baixada quando a pessoa chega no
 * campo (são 85 kB), e depois fica no cache do navegador. Com estado
 * escolhido, a lista mostra só as cidades dele; sem estado, mostra todas como
 * "Cidade — UF", e escolher uma preenche o estado sozinho.
 *
 * O arquivo vem do próprio site, com o nonce desta página: a CSP continua
 * fechada (nenhum servidor externo, nenhum fetch).
 */
export const SCRIPT_CIDADES = `
(function(){
  var nonce=(document.currentScript&&document.currentScript.nonce)||'';
  document.querySelectorAll('input[data-municipios]').forEach(function(cid){
    var form=cid.form, uf=form&&form.querySelector('select[name="uf"]'), lista=document.getElementById(cid.getAttribute('list'));
    if(!uf||!lista)return;
    var M=null, pedido=false;
    function limpa(s){return String(s).replace(/&/g,'&amp;').replace(/"/g,'&quot;').replace(/</g,'&lt;');}
    function monta(){
      if(!M)return;
      var u=uf.value, h=[];
      if(u==='EX'){lista.innerHTML='';return;}
      if(u&&M[u])M[u].forEach(function(n){h.push('<option value="'+limpa(n)+'">');});
      else Object.keys(M).forEach(function(k){M[k].forEach(function(n){h.push('<option value="'+limpa(n+' — '+k)+'">');});});
      lista.innerHTML=h.join('');
    }
    function carrega(){
      if(pedido)return; pedido=true;
      if(window.MUNICIPIOS){M=window.MUNICIPIOS;monta();return;}
      var s=document.createElement('script'); s.src=cid.getAttribute('data-municipios'); s.nonce=nonce;
      s.onload=function(){M=window.MUNICIPIOS;monta();};
      document.head.appendChild(s);
    }
    // escolheu "Uberlândia — MG" na lista: a cidade fica só com o nome e o estado se ajusta
    function separa(){
      var m=cid.value.match(/^(.+?) +— +([A-Z]{2})$/);
      if(m){cid.value=m[1]; uf.value=m[2]; monta();}
    }
    cid.addEventListener('focus',carrega); uf.addEventListener('focus',carrega);
    cid.addEventListener('input',separa); cid.addEventListener('change',separa);
    uf.addEventListener('change',monta);
    var aberto=cid.closest('details'); if(!aberto||aberto.open)carrega();
    if(aberto)aberto.addEventListener('toggle',function(){if(aberto.open)carrega();});
  });
})();
`;
