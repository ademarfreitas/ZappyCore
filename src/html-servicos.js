/**
 * Aba Serviços: o catálogo do que a empresa faz (não o que ela estoca).
 * Lista com o que cada serviço vendeu no período, "+ Cadastrar serviço" e a
 * ficha de cada um. Custo e margem seguem o perfil, como em Produtos.
 */
import { esc, moldura, topo, SCRIPT } from './html.js';
import { ESTILO_CADASTRO } from './html-cadastro.js';
import { UNIDADES, UNIDADE } from './servicos.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const reais0 = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
const qtd = (v) => Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 3 });
const data = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const td = (rot, v, cls = '') => `<td data-r="${esc(rot)}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;
const tile = (rot, val, sub = '') => `<div class="tile"><div class="rot">${rot}</div><div class="val n">${val}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const PERIODOS = [['mes', 'Este mês'], ['mes-anterior', 'Mês passado'], ['ano', 'Este ano']];

const ESTILO_SERVICOS = `
.cad textarea{width:100%;font:inherit;font-size:15px;padding:9px 12px;border:1px solid var(--borda);border-radius:9px;min-height:84px;resize:vertical}
.srv-desc{display:block;font-size:12px;color:var(--fraco);margin-top:3px;max-width:52ch}
.periodos{display:flex;gap:6px;flex-wrap:wrap}
.periodos a{padding:6px 12px;border:1px solid var(--borda);border-radius:999px;font-size:12.5px;background:#fff}
.periodos a.on{background:var(--marinho);border-color:var(--marinho);color:#fff}
`;

/** Os campos do serviço — o "+ Cadastrar" e a ficha usam os mesmos. */
export function camposDoServico({ erros = {}, valores = {}, semCusto = false } = {}) {
  const v = (k) => esc(valores[k] ?? '');
  const cls = (k, extra = '') => `c${erros[k] ? ' erro' : ''}${extra ? ` ${extra}` : ''}`;
  const rodape = (k, dica = '') => (erros[k] ? `<div class="e">${esc(erros[k])}</div>` : dica ? `<div class="d">${dica}</div>` : '');
  const unidade = valores.unidade || 'servico';
  return `<div class="grade2">
    <div class="${cls('nome')}"><label for="sv_nome">Nome <b>*</b></label>
      <input id="sv_nome" name="nome" value="${v('nome')}" maxlength="80" placeholder="Consultoria, Instalação, Manutenção…" required autocomplete="off">
      ${rodape('nome')}</div>
    <div class="${cls('unidade')}"><label for="sv_unidade">Cobrado</label>
      <select id="sv_unidade" name="unidade">${UNIDADES.map(([k, r]) => `<option value="${k}"${unidade === k ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select>
      ${rodape('unidade', 'No orçamento, a quantidade sai como "3 horas", "2 visitas".')}</div>
    <div class="${cls('preco')}"><label for="sv_preco">Preço <b>*</b></label>
      <input id="sv_preco" name="preco" value="${v('preco')}" inputmode="decimal" placeholder="150,00" maxlength="20" required>
      ${rodape('preco', 'Por unidade de cobrança (por hora, por visita…).')}</div>
    ${semCusto ? '' : `<div class="${cls('custo')}"><label for="sv_custo">Custo</label>
      <input id="sv_custo" name="custo" value="${v('custo')}" inputmode="decimal" placeholder="40,00" maxlength="20">
      ${rodape('custo', 'Opcional: material, deslocamento, terceiro. Dá a margem do serviço.')}</div>`}
    <div class="${cls('duracao')}"><label for="sv_duracao">Duração (minutos)</label>
      <input id="sv_duracao" name="duracao" value="${v('duracao')}" inputmode="numeric" placeholder="60" maxlength="6">
      ${rodape('duracao', 'Opcional.')}</div>
    <div class="${cls('descricao', 'largo')}"><label for="sv_descricao">Descrição</label>
      <textarea id="sv_descricao" name="descricao" maxlength="1000" placeholder="O que está incluso. Aparece no orçamento para o cliente.">${v('descricao')}</textarea>
      ${rodape('descricao')}</div>
  </div>
  <details style="margin-top:14px"${['codigo_nacional', 'item_lista', 'nbs', 'iss_aliquota'].some((k) => erros[k] || valores[k]) ? ' open' : ''}>
    <summary style="cursor:pointer;font-size:13.5px;font-weight:600">Nota fiscal deste serviço (opcional)</summary>
    <div class="dica" style="margin:6px 0 12px">Em branco, vale o padrão da empresa (Notas Fiscais → Configurar). Confira os códigos com o contador.</div>
    <div class="grade2">
      <div class="${cls('codigo_nacional')}"><label for="sv_cn">Código de tributação nacional</label>
        <input id="sv_cn" name="codigo_nacional" value="${v('codigo_nacional')}" maxlength="8" placeholder="010701" inputmode="numeric">${rodape('codigo_nacional', 'NFS-e nacional: 6 dígitos.')}</div>
      <div class="${cls('item_lista')}"><label for="sv_il">Item da lista (LC 116)</label>
        <input id="sv_il" name="item_lista" value="${v('item_lista')}" maxlength="6" placeholder="01.07">${rodape('item_lista', 'Sistema da prefeitura.')}</div>
      <div class="${cls('codigo_municipal')}"><label for="sv_cm">Código do município</label>
        <input id="sv_cm" name="codigo_municipal" value="${v('codigo_municipal')}" maxlength="20">${rodape('codigo_municipal')}</div>
      <div class="${cls('nbs')}"><label for="sv_nbs">NBS</label>
        <input id="sv_nbs" name="nbs" value="${v('nbs')}" maxlength="12" inputmode="numeric" placeholder="9 dígitos">${rodape('nbs')}</div>
      <div class="${cls('iss_aliquota')}"><label for="sv_iss">Alíquota do ISS (%)</label>
        <input id="sv_iss" name="iss_aliquota" value="${v('iss_aliquota')}" maxlength="6" inputmode="decimal" placeholder="padrão da empresa">${rodape('iss_aliquota')}</div>
    </div>
  </details>`;
}

export function paginaServicos({ dono, plano = null, dados, codigo = 'mes', nonce = null, form = '', cadastro = null, podeEditar = true, semCusto = false, aviso = null }) {
  const t = dados.total;
  const linhas = dados.linhas.map((l) => `<tr>
    ${td('Serviço', `<a class="nome-cli" href="/servicos/${esc(l.id)}"><b>${esc(l.nome)}</b></a>${l.descricao ? `<span class="srv-desc">${esc(l.descricao.slice(0, 110))}${l.descricao.length > 110 ? '…' : ''}</span>` : ''}`)}
    ${td('Cobrado', esc(UNIDADE[l.unidade] ?? 'por serviço'))}
    ${td('Preço', `<span class="n">${reais(l.preco)}</span>`, 'd')}
    ${semCusto ? '' : td('Margem', l.margem === null ? '<span class="cinza">—</span>' : `<span class="n">${String(l.margem).replace('.', ',')}%</span>`, 'd')}
    ${td('Vendidos', l.vendidos ? `<span class="n">${qtd(l.vendidos)}</span>` : '<span class="cinza">—</span>', 'd')}
    ${td('Receita', l.receita ? `<span class="n">${reais(l.receita)}</span>` : '<span class="cinza">—</span>', 'd')}
    ${td('Última venda', data(l.ultima), 'd')}
  </tr>`).join('');
  const cad = !podeEditar ? '' : `<details class="cad"${cadastro?.aberto ? ' open' : ''}>
    <summary><span class="t">Cadastrar serviço<small>Obrigatório: nome e preço.</small></span><span class="bt3 forte">+ Cadastrar serviço</span></summary>
    <form method="post" action="/servicos">
      <input type="hidden" name="form" value="${esc(form)}">
      ${cadastro?.erros?._ ? `<div class="aviso" style="margin-bottom:12px">${esc(cadastro.erros._)}</div>` : ''}
      ${camposDoServico({ erros: cadastro?.erros ?? {}, valores: cadastro?.valores ?? {}, semCusto })}
      <div class="fim"><button class="bt3 forte" type="submit">Salvar serviço</button>
        <span class="dica">Serviço não tem estoque. Ele entra na venda e no orçamento como qualquer item.</span></div>
    </form>
  </details>`;
  const corpo = `${topo(dono, 'servicos', '', plano)}
<style>${ESTILO_CADASTRO}${ESTILO_SERVICOS}</style>
<main class="env">
  <div class="secao" style="margin-top:0">
    <div><h1>Serviços</h1><div class="dica">O que você faz para o cliente: preço, como é cobrado e quanto vendeu.</div></div>
    <nav class="periodos" aria-label="Período">${PERIODOS.map(([k, r]) => `<a href="/servicos?p=${k}"${k === codigo ? ' class="on" aria-current="page"' : ''}>${r}</a>`).join('')}</nav>
  </div>
  ${aviso ? `<div class="feito" style="background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px">${esc(aviso)}</div>` : ''}
  <div class="tiles">
    ${tile('Serviços', t.servicos, 'no catálogo')}
    ${tile('Receita no período', reais0(t.receita))}
    ${tile('Vendidos no período', t.vendidos, t.servicos ? `de ${t.servicos} serviços` : '')}
  </div>
  ${cad}
  ${dados.linhas.length ? `<div class="cx tab"><table class="rel">
    <thead><tr><th>Serviço</th><th>Cobrado</th><th class="d">Preço</th>${semCusto ? '' : '<th class="d">Margem</th>'}<th class="d">Vendidos</th><th class="d">Receita</th><th class="d">Última venda</th></tr></thead>
    <tbody>${linhas}</tbody></table>
    <div class="dica" style="margin-top:10px">Para cobrar um serviço, faça um <a href="/orcamentos/novo">orçamento</a>: o cliente aprova pelo link e vira venda sozinho.</div></div>`
    : `<div class="cx"><div class="vazio">Nenhum serviço cadastrado ainda.${podeEditar ? ' Use o <b>+ Cadastrar serviço</b> acima.' : ''}</div></div>`}
</main>`;
  return moldura(`Serviços · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT);
}

export function paginaServico({ dono, plano = null, servico, valores, erros = {}, salvou = false, form = '', nonce = null, podeEditar = true, semCusto = false }) {
  const corpo = `${topo(dono, 'servicos', '', plano)}
<style>${ESTILO_CADASTRO}${ESTILO_SERVICOS}</style>
<main class="env">
  <div><a class="volta" href="/servicos">← Serviços</a>
    <h1 style="margin:4px 0 2px">${esc(servico.nome)}</h1>
    <div class="dica">${reais(servico.preco)} ${esc(UNIDADE[servico.unidade] ?? '')} · no catálogo desde ${data(servico.desde)}</div></div>
  ${salvou ? '<div class="feito" style="background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px">Serviço salvo.</div>' : ''}
  ${podeEditar ? `<form class="cx cad" method="post" action="/servicos/${esc(servico.id)}" style="padding:18px 20px">
    <input type="hidden" name="form" value="${esc(form)}">
    <h2 style="margin:0 0 14px">Dados do serviço</h2>
    ${erros._ ? `<div class="aviso" style="margin-bottom:12px">${esc(erros._)}</div>` : ''}
    ${camposDoServico({ erros, valores, semCusto })}
    <div class="fim"><button class="bt3 forte" type="submit">Salvar alterações</button>
      <span class="dica">Preço novo vale para os próximos orçamentos e vendas; o que já foi vendido não muda.</span></div>
  </form>` : `<div class="cx">${servico.descricao ? esc(servico.descricao) : '<span class="cinza">Sem descrição.</span>'}</div>`}
</main>`;
  return moldura(`${servico.nome} · Serviços`, corpo, nonce, SCRIPT);
}
