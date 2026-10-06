/**
 * Minhas empresas (multiempresa, planos Empresa+): o painel consolidado do
 * grupo, cada empresa com o resumo do mês e o botão de entrar nela, e o
 * cadastro de uma empresa nova dentro do limite do plano.
 */
import { esc, moldura, topo, SCRIPT } from './html.js';
import { ESTILO_CADASTRO } from './html-cadastro.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const doc = (d) => (d && d.length === 14 ? d.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5') : d ?? '');

const ESTILO = `
.grupo-tiles{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.grupo-tiles .t{background:#fff;border:1px solid var(--borda);border-radius:14px;padding:14px 16px}
.grupo-tiles .t small{display:block;font-size:11px;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco)}
.grupo-tiles .t b{font-size:22px;letter-spacing:-.01em}
.emps{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:14px}
.emp{background:#fff;border:1px solid var(--borda);border-radius:14px;padding:16px;display:flex;flex-direction:column;gap:10px}
.emp.aqui{border-color:var(--marinho-3);box-shadow:0 0 0 3px rgba(46,85,132,.10)}
.emp h3{margin:0;font-size:16px;display:flex;align-items:center;gap:8px;flex-wrap:wrap}
.emp .selo{font-size:11px;font-weight:700;border-radius:99px;padding:2px 8px;background:var(--realce);color:var(--marinho-3)}
.emp .selo.p{background:var(--marinho);color:#fff}
.emp dl{display:grid;grid-template-columns:1fr auto;gap:6px 12px;margin:0;font-size:13.5px}
.emp dt{color:var(--meio)}.emp dd{margin:0;font-weight:600;text-align:right}
@media(max-width:900px){.grupo-tiles{grid-template-columns:repeat(2,minmax(0,1fr))}}
`;

export function paginaEmpresas({ dono, plano, empresas, total, atualId, limite, form = '', nonce = null, aviso = null, erro = null, erros = {}, valores = {} }) {
  const cabe = empresas.length < limite;
  const cartao = (e) => `<section class="emp${e.id === atualId ? ' aqui' : ''}" aria-label="${esc(e.nome)}">
    <h3>${esc(e.nome)}${e.principal ? '<span class="selo p">principal · assina o plano</span>' : '<span class="selo">filial</span>'}${e.id === atualId ? '<span class="selo">você está aqui</span>' : ''}</h3>
    ${e.cnpj ? `<div class="dica">CNPJ ${esc(doc(e.cnpj))}</div>` : ''}
    <dl><dt>Vendas no mês</dt><dd>${reais(e.vendas_mes)} <span class="cinza" style="font-weight:400">(${e.qtd_vendas})</span></dd>
      <dt>A receber</dt><dd>${reais(e.a_receber)}</dd><dt>A pagar em 7 dias</dt><dd>${reais(e.a_pagar_7d)}</dd><dt>Clientes</dt><dd>${e.clientes}</dd></dl>
    ${e.id === atualId ? '<a class="bt3" href="/painel">Abrir o painel</a>'
    : `<form method="post" action="/empresas/${esc(e.id)}/entrar"><input type="hidden" name="form" value="${esc(form)}"><button class="bt3 forte" type="submit" style="width:100%">Entrar nesta empresa</button></form>`}
  </section>`;
  const corpo = `${topo(dono, '', '', plano)}
<style>${ESTILO_CADASTRO}${ESTILO}</style>
<main class="env">
  <div><h1 style="margin:0 0 2px">Minhas empresas</h1>
    <div class="dica">Cada empresa com os próprios clientes, estoque, caixa e notas. O plano é um só: o da empresa principal. ${empresas.length} de ${limite} empresas no ${esc(plano?.nome ?? 'plano')}.</div></div>
  ${aviso ? `<div class="feito" style="background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px">${esc(aviso)}</div>` : ''}
  ${erro ? `<div class="aviso">${esc(erro)}</div>` : ''}
  <div class="cx"><h2 style="margin:0 0 10px">Todas as empresas · este mês</h2>
    <div class="grupo-tiles"><div class="t"><small>Vendas no mês</small><b>${reais(total.vendas_mes)}</b><div class="dica">${total.qtd_vendas} vendas</div></div>
      <div class="t"><small>A receber</small><b>${reais(total.a_receber)}</b></div>
      <div class="t"><small>A pagar em 7 dias</small><b>${reais(total.a_pagar_7d)}</b></div>
      <div class="t"><small>Clientes</small><b>${total.clientes}</b></div></div></div>
  <div class="emps">${empresas.map(cartao).join('')}</div>
  ${cabe ? `<form class="cx cad" method="post" action="/empresas" style="padding:18px 20px">
    <input type="hidden" name="form" value="${esc(form)}">
    <h2 style="margin:0 0 4px">Adicionar empresa</h2>
    <div class="dica" style="margin-bottom:12px">Nasce vazia, com você como proprietário. Depois, entre nela para cadastrar produtos, equipe e configurar notas.</div>
    <div class="grade2">
      <div class="c${erros.nome ? ' erro' : ''}"><label for="e_nome">Nome da empresa</label><input id="e_nome" name="nome" maxlength="80" value="${esc(valores.nome ?? '')}" required>${erros.nome ? `<div class="e">${esc(erros.nome)}</div>` : ''}</div>
      <div class="c${erros.cnpj ? ' erro' : ''}"><label for="e_cnpj">CNPJ (opcional)</label><input id="e_cnpj" name="cnpj" inputmode="numeric" maxlength="18" value="${esc(valores.cnpj ?? '')}">${erros.cnpj ? `<div class="e">${esc(erros.cnpj)}</div>` : ''}</div>
      <div class="c"><label for="e_tipo">Vende</label><select id="e_tipo" name="tipo">${[['ambos', 'Produtos e serviços'], ['produto', 'Produtos'], ['servico', 'Serviços']].map(([v, r]) => `<option value="${v}"${valores.tipo === v ? ' selected' : ''}>${r}</option>`).join('')}</select></div>
    </div>
    <div class="fim"><button class="bt3 forte" type="submit">Adicionar empresa</button></div>
  </form>` : `<div class="dica">Você já tem ${limite} empresas, o máximo do plano.</div>`}
  <div class="dica">O WhatsApp do Zappy Core fala com a empresa principal. As filiais você usa por aqui, no computador ou no celular.</div>
</main>`;
  return moldura('Minhas empresas', corpo, nonce, SCRIPT);
}
