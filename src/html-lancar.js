/**
 * Lançar pelo site: o "+ Nova venda" da aba Minhas Vendas e a tela do
 * "Receber" de cada conta em aberto.
 *
 * Os campos de cliente e produto sugerem o que já existe (datalist) — digitar
 * o nome exato é o que evita o "José" ambíguo e o cliente duplicado. E o
 * formulário funciona sem JavaScript: vencimento e parcelas aparecem sempre,
 * com a dica de quando valem, em vez de sumirem e reaparecerem.
 */
import { randomUUID } from 'node:crypto';
import { esc } from './html.js';
import { FORMAS, MAX_PARCELAS } from './lancar.js';
import { CARGO } from './equipe.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const data = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');

export const ESTILO_LANCAR = `
.venda .forma{display:flex;gap:8px;flex-wrap:wrap}
/* é rótulo de opção, não de campo: sem as maiúsculas e o tamanho pequeno dos rótulos */
.venda .forma label{display:inline-flex;align-items:center;gap:7px;border:1.5px solid var(--borda);border-radius:10px;padding:9px 14px;cursor:pointer;background:#fff;font-size:13.5px;font-weight:500;text-transform:none;letter-spacing:0;color:var(--tinta);margin:0;white-space:nowrap}
.venda .forma label:has(input:checked){border-color:var(--marinho);background:#F4F8FD;font-weight:600}
.venda .sep{grid-column:1 / -1;border-top:1px solid var(--linha);margin:4px 0 0;padding-top:12px;font-size:11.5px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco)}
.venda .c.largo{grid-column:1 / -1}
.venda .c select{width:100%;height:42px;font:inherit;font-size:15px;padding:0 10px;border:1px solid var(--borda);border-radius:9px;background:#fff;color:var(--tinta);cursor:pointer}
.venda .c select:disabled{background:#F4F6F9;color:var(--fraco);cursor:not-allowed}
.receber .quadro{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--linha);border:1px solid var(--borda);border-radius:10px;overflow:hidden;margin-top:14px}
.receber .quadro>div{background:#fff;padding:12px 14px}
.receber .quadro .r{font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco)}
.receber .quadro .v{margin-top:4px;font-size:17px;font-weight:600}
@media(max-width:700px){.receber .quadro{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

/** O "+ Nova venda". */
export function blocoVenda({ form = '', aberto = false, erros = {}, valores = {}, opcoes = { clientes: [], produtos: [] }, hoje }) {
  const v = (k) => esc(valores[k] ?? '');
  const erro = (k) => (erros[k] ? `<div class="e">${esc(erros[k])}</div>` : '');
  const cls = (k, extra = '') => `c${erros[k] ? ' erro' : ''}${extra ? ` ${extra}` : ''}`;
  const forma = valores.forma ?? 'vista';
  // voltou com erro: o que a pessoa escolheu; formulário novo: quem está lançando
  const vendedor = valores.vendedor !== undefined ? String(valores.vendedor) : (opcoes.vendedorPadrao ?? '');
  const produtos = opcoes.produtos.map((p) =>
    `<option value="${esc(p.nome)}">${[p.preco ? reais(p.preco) : null, p.estoque !== null && p.estoque !== undefined ? `${Number(p.estoque).toLocaleString('pt-BR')} em estoque` : null].filter(Boolean).map(esc).join(' · ')}</option>`).join('');
  return `<details class="cad venda"${aberto ? ' open' : ''}>
    <summary>
      <span class="t">Registrar venda<small>A mesma venda do WhatsApp: baixa o estoque e entra no Histórico, de onde dá para desfazer.</small></span>
      <span class="bt3 forte">+ Nova venda</span>
    </summary>
    <form method="post" action="/vender">
      <input type="hidden" name="form" value="${esc(form)}">
      <input type="hidden" name="envio" value="${randomUUID()}">
      ${erros._ ? `<div class="aviso" style="margin-bottom:12px">${esc(erros._)}</div>` : ''}
      <div class="grade2">
        <div class="${cls('cliente')}">
          <label for="v_cliente">Cliente</label>
          <input id="v_cliente" name="cliente" value="${v('cliente')}" list="v_clientes" maxlength="80" autocomplete="off" placeholder="Em branco = venda de balcão">
          <datalist id="v_clientes">${opcoes.clientes.map((n) => `<option value="${esc(n)}">`).join('')}</datalist>
          ${erro('cliente') || '<div class="d">Obrigatório se for a prazo ou parcelado.</div>'}
        </div>
        <div class="${cls('data')}">
          <label for="v_data">Data da venda</label>
          <input id="v_data" name="data" type="date" value="${v('data') || esc(hoje)}" max="${esc(hoje)}">
          ${erro('data')}
        </div>
        <div class="${cls('vendedor')}">
          <label for="v_vendedor">Vendedor</label>
          <select id="v_vendedor" name="vendedor">
            ${opcoes.soEle ? '' : '<option value="">Sem vendedor</option>'}
            ${(opcoes.vendedores ?? []).map((x) => `<option value="${esc(x.id)}"${vendedor === x.id ? ' selected' : ''}>${esc(x.nome)}${CARGO[x.cargo] ? ` · ${esc(CARGO[x.cargo])}` : ''}</option>`).join('')}
          </select>
          ${erro('vendedor') || (opcoes.soEle ? '<div class="d">As vendas que você registra saem no seu nome.</div>' : '<div class="d">A equipe vem da <a href="/equipe">Minha Equipe</a>. Conta no relatório de vendas por vendedor.</div>')}
        </div>

        <div class="sep">O que foi vendido</div>
        <div class="${cls('produto')}">
          <label for="v_produto">Produto</label>
          <input id="v_produto" name="produto" value="${v('produto')}" list="v_produtos" maxlength="80" autocomplete="off" placeholder="Opcional"
            data-precos="${esc(JSON.stringify(Object.fromEntries(opcoes.produtos.map((p) => [p.nome.toLowerCase(), p.preco]))))}"
            data-estoques="${esc(JSON.stringify(Object.fromEntries(opcoes.produtos.filter((p) => p.estoque !== null && p.estoque !== undefined).map((p) => [p.nome.toLowerCase(), p.estoque]))))}">
          <datalist id="v_produtos">${produtos}</datalist>
          ${erro('produto') || '<div class="d">Produto cadastrado baixa o estoque sozinho.</div>'}
        </div>
        <div class="${cls('quantidade')}">
          <label for="v_qtd">Quantidade</label>
          <input id="v_qtd" name="quantidade" value="${v('quantidade')}" inputmode="decimal" placeholder="1">
          ${erro('quantidade') || '<div class="d" id="v_total_dica" aria-live="polite"></div>'}
        </div>
        <div class="${cls('preco')}">
          <label for="v_preco">Preço de cada</label>
          <input id="v_preco" name="preco" value="${v('preco')}" inputmode="decimal" placeholder="Em branco = preço do cadastro">
          ${erro('preco')}
        </div>
        <div class="${cls('total')}">
          <label for="v_total">Ou o valor total</label>
          <input id="v_total" name="total" value="${v('total')}" inputmode="decimal" placeholder="Sem produto: só o valor">
          ${erro('total') || '<div class="d">Use quando não for um produto cadastrado.</div>'}
        </div>

        <div class="sep">Pagamento <b style="color:var(--barro)">*</b></div>
        <div class="${cls('forma', 'largo')}">
          <div class="forma">${FORMAS.map(([k, r]) =>
            `<label><input type="radio" name="forma" value="${k}"${forma === k ? ' checked' : ''} required> ${esc(r)}</label>`).join('')}</div>
          ${erro('forma')}
        </div>
        <div class="${cls('vencimento')}">
          <label for="v_venc">Vence em</label>
          <input id="v_venc" name="vencimento" type="date" value="${v('vencimento')}" min="${esc(hoje)}">
          ${erro('vencimento') || '<div class="d">A prazo: o dia combinado. Parcelado: a primeira parcela.</div>'}
        </div>
        <div class="${cls('parcelas')}">
          <label for="v_parc">Parcelas</label>
          <select id="v_parc" name="parcelas">
            <option value="">Só se for parcelado</option>
            ${Array.from({ length: MAX_PARCELAS - 1 }, (_, i) => i + 2).map((n) => `<option value="${n}"${String(valores.parcelas ?? '') === String(n) ? ' selected' : ''}>${n}x</option>`).join('')}
          </select>
          ${erro('parcelas') || '<div class="d">Uma por mês, a partir do vencimento.</div>'}
        </div>
      </div>
      <div class="fim">
        <button class="bt3 forte" type="submit">Registrar venda</button>
        <span class="dica">No WhatsApp é o mesmo que mandar <code class="cmd">vendi 3 camisetas pro João</code>.</span>
      </div>
    </form>
  </details>`;
}

/** A tela do "Receber": a conta, quanto falta, e quanto entrou agora. */
export function corpoReceber({ form, titulo, hoje, erro = null, valores = {} }) {
  const origem = [titulo.venda ? `venda #${titulo.venda}${titulo.dataVenda ? ` de ${data(titulo.dataVenda)}` : ''}` : null,
    titulo.parcela ? `parcela ${titulo.parcela}` : null].filter(Boolean).join(' · ');
  return `<form class="cx cad receber" method="post" action="/receber/${esc(titulo.id)}" style="padding:20px 22px">
    <input type="hidden" name="form" value="${esc(form)}">
    <input type="hidden" name="envio" value="${randomUUID()}">
    <h2>Receber de ${esc(titulo.cliente ?? 'cliente sem nome')}</h2>
    <div class="dica">${esc(origem || 'conta a receber')} · venceu${titulo.vencimento > hoje ? ' (vence)' : ''} em ${data(titulo.vencimento)}</div>
    ${erro ? `<div class="aviso" style="margin-top:12px">${esc(erro)}</div>` : ''}
    <div class="quadro">
      <div><div class="r">Valor da conta</div><div class="v n">${reais(titulo.valor)}</div></div>
      <div><div class="r">Já recebido</div><div class="v n">${reais(titulo.pago)}</div></div>
      <div><div class="r">Falta</div><div class="v n barro">${reais(titulo.saldo)}</div></div>
      <div><div class="r">Vencimento</div><div class="v n">${data(titulo.vencimento)}</div></div>
    </div>
    <div class="grade2" style="margin-top:16px">
      <div class="c">
        <label for="r_valor">Quanto entrou <b style="color:var(--barro)">*</b></label>
        <input id="r_valor" name="valor" value="${esc(valores.valor ?? String(titulo.saldo).replace('.', ','))}" inputmode="decimal" required>
        <div class="d">Pode ser parte: o resto continua em aberto, com o mesmo vencimento.</div>
      </div>
      <div class="c">
        <label for="r_data">Quando entrou</label>
        <input id="r_data" name="data" type="date" value="${esc(valores.data ?? hoje)}" max="${esc(hoje)}">
      </div>
    </div>
    <div class="fim">
      <button class="bt3 forte" type="submit">Confirmar recebimento</button>
      <a class="bt3" href="/financeiro/receber">Cancelar</a>
      <span class="dica">Entra no Histórico — dá para desfazer de lá.</span>
    </div>
  </form>`;
}

/**
 * O "+ Nova venda" com ajuda: escolheu um produto cadastrado, o preço de
 * cada vem sozinho (se a pessoa não tinha digitado outro); o total aparece
 * embaixo da quantidade; e as parcelas mostram quanto fica cada uma ("3x de
 * R$ 66,63"). Parcelas só ficam liberadas quando a forma é "Parcelado".
 *
 * Tudo isto é conforto: sem script o formulário funciona igual, e o servidor
 * usa o preço do cadastro quando o campo vem em branco.
 */
export const SCRIPT_VENDA = `
(function(){
  var prod=document.getElementById('v_produto'); if(!prod||!prod.form)return;
  var form=prod.form, preco=document.getElementById('v_preco'), qtd=document.getElementById('v_qtd'),
      total=document.getElementById('v_total'), parc=document.getElementById('v_parc'), dica=document.getElementById('v_total_dica');
  var precos={}; try{precos=JSON.parse(prod.getAttribute('data-precos')||'{}');}catch(e){}
  var estoques={}; try{estoques=JSON.parse(prod.getAttribute('data-estoques')||'{}');}catch(e){}
  function num(s){
    s=String(s||'').split(' ').join('').split('R$').join('');
    if(!s)return 0;
    if(s.indexOf(',')>=0)s=s.split('.').join('').replace(',','.');
    else if(milhar(s))s=s.split('.').join('');
    return Number(s);
  }
  // "1.500" é mil e quinhentos (como no servidor e no chat); "1.5" é decimal
  function milhar(s){
    var p=s.split('.'); if(p.length<2||p[0].length<1||p[0].length>3||p[0].charAt(0)==='0')return false;
    for(var i=0;i<p.length;i++){ if(!/^[0-9]+$/.test(p[i])||(i>0&&p[i].length!==3))return false; }
    return true;
  }
  function br(v){return v.toLocaleString('pt-BR',{minimumFractionDigits:2,maximumFractionDigits:2});}
  var automatico=false;
  function valorTotal(){
    var t=num(total.value); if(t>0)return t;
    var p=num(preco.value), q=num(qtd.value||'1');
    return p>0&&q>0?p*q:0;
  }
  // o servidor recusa venda maior que o estoque; aqui só avisa antes de enviar
  function conta(){
    var t=valorTotal();
    var tem=estoques[prod.value.trim().toLowerCase()], q=num(qtd.value||'1');
    if(dica){
      if(typeof tem==='number'&&q>tem){dica.textContent=tem>0?'Só tem '+tem.toLocaleString('pt-BR')+' em estoque.':'Sem estoque deste produto.';dica.style.color='var(--barro)';}
      else{dica.textContent=t>0?'Total da venda: R$ '+br(t):'';dica.style.color='';}
    }
    for(var i=0;i<parc.options.length;i++){
      var o=parc.options[i], n=Number(o.value);
      if(n)o.textContent=t>0?n+'x de R$ '+br(Math.round(t/n*100)/100):n+'x';
    }
  }
  function aoEscolherProduto(){
    var p=precos[prod.value.trim().toLowerCase()];
    if(p>0&&(!preco.value||automatico)){preco.value=br(p);automatico=true;}
    conta();
  }
  function aoMudarForma(){
    var f=form.querySelector('input[name="forma"]:checked'), parcelado=!!f&&f.value==='parcelado';
    parc.disabled=!parcelado; parc.required=parcelado;
  }
  prod.addEventListener('input',aoEscolherProduto); prod.addEventListener('change',aoEscolherProduto);
  preco.addEventListener('input',function(){automatico=false;conta();});
  qtd.addEventListener('input',conta); total.addEventListener('input',conta);
  form.querySelectorAll('input[name="forma"]').forEach(function(r){r.addEventListener('change',aoMudarForma);});
  aoMudarForma(); aoEscolherProduto();
})();
`;

/** A tela do "Pagar": o mesmo desenho do "Receber", do lado de quem paga. */
export function corpoPagar({ form, titulo, hoje, erro = null, valores = {} }) {
  const origem = [titulo.fornecedor ? `para ${titulo.fornecedor}` : null, titulo.parcela ? `parcela ${titulo.parcela}` : null].filter(Boolean).join(' · ');
  return `<form class="cx cad receber" method="post" action="/pagar/${esc(titulo.id)}" style="padding:20px 22px">
    <input type="hidden" name="form" value="${esc(form)}">
    <input type="hidden" name="envio" value="${randomUUID()}">
    <h2>Pagar ${esc(titulo.oQue)}</h2>
    <div class="dica">${esc(origem || titulo.categoria || 'conta a pagar')} · ${titulo.vencimento < hoje ? 'venceu' : 'vence'} em ${data(titulo.vencimento)}</div>
    ${erro ? `<div class="aviso" style="margin-top:12px">${esc(erro)}</div>` : ''}
    <div class="quadro">
      <div><div class="r">Valor da conta</div><div class="v n">${reais(titulo.valor)}</div></div>
      <div><div class="r">Já pago</div><div class="v n">${reais(titulo.pago)}</div></div>
      <div><div class="r">Falta</div><div class="v n barro">${reais(titulo.saldo)}</div></div>
      <div><div class="r">Vencimento</div><div class="v n">${data(titulo.vencimento)}</div></div>
    </div>
    <div class="grade2" style="margin-top:16px">
      <div class="c">
        <label for="p_valor">Quanto saiu <b style="color:var(--barro)">*</b></label>
        <input id="p_valor" name="valor" value="${esc(valores.valor ?? String(titulo.saldo).replace('.', ','))}" inputmode="decimal" required>
        <div class="d">Pode ser parte: o resto continua em aberto, com o mesmo vencimento.</div>
      </div>
      <div class="c">
        <label for="p_data">Quando pagou</label>
        <input id="p_data" name="data" type="date" value="${esc(valores.data ?? hoje)}" max="${esc(hoje)}">
      </div>
    </div>
    <div class="fim">
      <button class="bt3 forte" type="submit">Confirmar pagamento</button>
      <a class="bt3" href="/financeiro/pagar">Cancelar</a>
      <span class="dica">Entra no Histórico, e dá para desfazer de lá.</span>
    </div>
  </form>`;
}
