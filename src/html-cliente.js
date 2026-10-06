/**
 * A ficha do cliente: /clientes/<id>, aberta pelo nome na lista de Clientes.
 *
 * Em cima, o que o dono quer saber antes de ligar para o cliente (quanto
 * comprou, quanto deve, desde quando); no meio, as contas em aberto com o
 * "Receber" de cada uma; embaixo, os dados, editáveis — os mesmos campos do
 * "+ Cadastrar cliente", com as mesmas regras (camposDoFormulario).
 */
import { esc, moldura, topo, SCRIPT } from './html.js';
import { ESTILO_CADASTRO, camposDoFormulario, SCRIPT_CIDADES } from './html-cadastro.js';
import { REGRAS_DE_ATRASO } from './credito.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const data = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');

const ESTILO_FICHA = `
.volta{font-size:13px;font-weight:500}
.ficha-cab{display:flex;align-items:flex-end;justify-content:space-between;gap:12px;flex-wrap:wrap}
.ficha-cab h1{margin:4px 0 2px}
.fichas{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px}
.fichas .k{background:var(--papel);border:1px solid var(--borda);border-radius:var(--r-g);padding:14px 16px;box-shadow:var(--sombra)}
.fichas .r{font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco)}
.fichas .v{margin-top:6px;font-size:19px;font-weight:600}
.fichas .v.barro{color:var(--barro)}
.form-ficha{padding:18px 20px}
.form-ficha h2{margin:0 0 14px}
@media(max-width:900px){.fichas{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

/**
 * @param cliente  a linha do banco (id, nome, desde…)
 * @param resumo   a linha do cliente no relatório de clientes (ou null)
 * @param contas   as contas a receber em aberto dele
 * @param valores  o que vai nos campos (do banco, ou o que a pessoa digitou)
 */
export function paginaCliente({ dono, plano = null, cliente, resumo = null, contas = [], valores, erros = {}, salvou = false, form = '', nonce = null, podeReceber = true, podeEditar = true, podeOrcar = false, crm = '', credito = null, avisoCredito = null, podeRegraCredito = false }) {
  const r = resumo ?? { sempre: 0, compras: 0, ultima: null, aberto: 0, vencido: 0, diasAtraso: 0 };
  const semZap = !cliente.telefone;
  const linhasContas = contas.map((l) => `<tr>
      <td data-r="Vencimento">${data(l.vencimento)}</td>
      <td data-r="Venda">${l.venda ? `#${esc(l.venda)}` : '<span class="cinza">—</span>'}</td>
      <td data-r="Parcela">${esc(l.parcela ?? 'única')}</td>
      <td data-r="Em aberto" class="d"><span class="n">${reais(l.aberto)}</span></td>
      <td data-r="Atraso" class="d">${l.diasAtraso > 0 ? `<span class="barro">${l.diasAtraso} ${l.diasAtraso === 1 ? 'dia' : 'dias'}</span>` : '<span class="cinza">no prazo</span>'}</td>
      ${podeReceber ? `<td data-r="" class="d"><a class="bt3" href="/receber/${esc(l.id)}">Receber</a> <a class="bt3" href="/faturas/${esc(l.id)}">Fatura</a></td>` : ''}
    </tr>`).join('');

  const corpo = `${topo(dono, 'clientes', '', plano)}
<style>${ESTILO_CADASTRO}${ESTILO_FICHA}</style>
<main class="env">
  <div class="ficha-cab">
    <div>
      <a class="volta" href="/clientes">← Clientes</a>
      <h1>${esc(cliente.nome)}</h1>
      <div class="dica">Cliente desde ${data(cliente.desde)}${r.ultima ? ` · última compra em ${data(r.ultima)}` : ' · ainda sem compras'}</div>
    </div>
    ${podeOrcar ? `<a class="bt" href="/orcamentos/novo?cliente=${encodeURIComponent(cliente.nome)}">+ Orçamento</a>` : ''}
  </div>

  ${salvou ? '<div class="feito" style="background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px">Dados salvos.</div>' : ''}
  ${semZap && !salvou ? '<div class="aviso">Sem WhatsApp cadastrado: a cobrança deste cliente não abre direto na conversa. Preencha abaixo.</div>' : ''}

  <div class="fichas">
    <div class="k"><div class="r">Comprou no total</div><div class="v n">${reais(r.sempre)}</div></div>
    <div class="k"><div class="r">Compras</div><div class="v n">${r.compras}</div></div>
    <div class="k"><div class="r">Valor médio</div><div class="v n">${reais(r.compras ? r.sempre / r.compras : 0)}</div></div>
    <div class="k"><div class="r">A receber</div><div class="v n">${reais(r.aberto)}</div></div>
    <div class="k"><div class="r">Em atraso</div><div class="v n${r.vencido > 0 ? ' barro' : ''}">${reais(r.vencido)}</div></div>
  </div>

  ${credito ? blocoCredito(credito, cliente, form, podeEditar, avisoCredito, podeRegraCredito) : ''}
  <div id="crm">${crm}</div>

  ${contas.length ? `<div class="cx tab"><h2 style="margin:0 0 8px">Contas em aberto</h2>
    <table class="rel"><thead><tr><th>Vencimento</th><th>Venda</th><th>Parcela</th><th class="d">Em aberto</th><th class="d">Atraso</th>${podeReceber ? '<th></th>' : ''}</tr></thead>
    <tbody>${linhasContas}</tbody></table></div>` : ''}

  ${!podeEditar ? '' : `<form class="cx cad form-ficha" method="post" action="/clientes/${esc(cliente.id)}">
    <input type="hidden" name="form" value="${esc(form)}">
    <h2>Dados do cliente</h2>
    ${erros._ ? `<div class="aviso" style="margin-bottom:12px">${esc(erros._)}</div>` : ''}
    ${camposDoFormulario('clientes', { erros, valores, ficha: true })}
    <div class="fim">
      <button class="bt3 forte" type="submit">Salvar alterações</button>
      <span class="dica">Campos com <b style="color:var(--barro)">*</b> são obrigatórios. Campo vazio apaga o que estava lá.</span>
    </div>
  </form>`}
</main>`;
  return moldura(`${cliente.nome} · Clientes`, corpo, nonce, SCRIPT + SCRIPT_CIDADES);
}

/** Crédito do cliente (credito.js): score de pontualidade, limite, em aberto e disponível. */
function blocoCredito(c, cliente, form, podeEditar, aviso, podeRegra = false) {
  const r = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  const cor = { A: 'var(--entra-forte)', B: 'var(--marinho-3)', C: 'var(--ambar)', D: 'var(--barro)', novo: 'var(--fraco)' }[c.nota];
  return `<div class="cx" id="credito" style="margin-bottom:14px"><div style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;align-items:flex-start">
    <div><h2 style="margin:0 0 4px">Crédito</h2><div style="font-size:14px"><b style="color:${cor}">${c.nota === 'novo' ? 'Sem histórico' : `Nota ${c.nota}`}</b> · ${esc(c.texto)}</div>
    <div class="dica" style="margin-top:4px">Em aberto: <b>${r(c.emAberto)}</b>${c.limite !== null ? ` · limite ${r(c.limite)} · disponível <b>${r(c.disponivel)}</b>` : ' · sem limite definido'}${c.maiorAtraso > 0 ? ` · conta mais atrasada: ${c.maiorAtraso} dias` : ''}</div>
    ${c.maiorAtraso > 30 ? (c.regraAtraso === 'livre'
    ? '<div class="dica" style="color:var(--barro);margin-top:4px">Conta vencida há mais de 30 dias (a empresa escolheu não travar a venda a prazo).</div>'
    : '<div class="dica" style="color:var(--barro);margin-top:4px">Venda a prazo e caderneta travadas até receber o atrasado.</div>') : ''}
    ${aviso === 'salvo' ? '<div class="dica" style="color:var(--entra-forte);margin-top:4px">Limite salvo.</div>' : aviso === 'erro' ? '<div class="dica" style="color:var(--barro);margin-top:4px">Não deu para salvar o limite.</div>' : ''}</div>
    ${podeEditar ? `<form method="post" action="/clientes/${esc(cliente.id)}/credito" style="display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap"><input type="hidden" name="form" value="${esc(form)}">
      <label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;color:var(--meio)">Limite de crédito<input name="limite" inputmode="decimal" placeholder="sem limite" value="${c.limite !== null ? String(c.limite).replace('.', ',') : ''}" style="font:inherit;font-size:14px;padding:8px 10px;border:1px solid var(--borda);border-radius:9px;width:150px"></label>
      ${podeRegra ? `<label style="display:flex;flex-direction:column;gap:4px;font-size:12px;font-weight:600;color:var(--meio)">Conta vencida há +30 dias (todos os clientes)<select name="atraso" style="font:inherit;font-size:14px;padding:8px 10px;border:1px solid var(--borda);border-radius:9px">${Object.entries(REGRAS_DE_ATRASO).map(([k, t]) => `<option value="${k}"${c.regraAtraso === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>` : ''}
      <button class="bt3" type="submit">Salvar</button></form>` : ''}</div></div>`;
}
