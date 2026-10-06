/**
 * Minha Equipe: /equipe (a lista, a folha e o "+ Adicionar usuário") e
 * /equipe/<id> (a ficha de cada um, editável).
 *
 * Salário é dado sensível: quem não gere a equipe (Titular, Proprietário,
 * Gerente) vê a equipe, mas não vê salário, folha nem o formulário. O
 * servidor confere de novo no POST — esconder o botão não é segurança.
 */
import { esc, moldura, topo, SCRIPT, ic } from './html.js';
import { ESTILO_CADASTRO } from './html-cadastro.js';
import { CARGOS, CARGO } from './equipe.js';
import { PERFIS, CAIXAS, SENSIVEIS, textoSemPermissao } from './perfis.js';
import { planoQueTem } from './planos.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const data = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '—');
const td = (rot, v, cls = '') => `<td data-r="${esc(rot)}"${cls ? ` class="${cls}"` : ''}>${v}</td>`;
const tile = (rot, val, sub = '', cls = '') =>
  `<div class="tile"><div class="rot">${rot}</div><div class="val n ${cls}">${val}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;
const cinza = (t) => `<span class="cinza">${t}</span>`;

const ESTILO_EQUIPE = `
.cad .c textarea{width:100%;font:inherit;font-size:15px;padding:9px 12px;border:1px solid var(--borda);border-radius:9px}
.acesso{grid-column:1 / -1;display:flex;gap:12px;align-items:flex-start;border:1.5px solid var(--borda);border-radius:11px;padding:13px 15px;background:#fff;cursor:pointer;text-transform:none;letter-spacing:0;font-size:13.5px;font-weight:500;color:var(--tinta)}
.acesso:has(input:checked){border-color:var(--marinho);background:#F4F8FD}
.acesso input{margin-top:3px;width:17px;height:17px;flex:none}
.acesso .d{margin-top:3px;font-weight:400;font-size:12.5px;color:var(--meio);line-height:1.5}
.acesso.erro{border-color:var(--barro)}
tr.deslig td{color:var(--fraco)}
.perfis .sim{color:var(--entra-forte)}
.perfis .nao{color:var(--fraco)}
.perfis td{font-size:13px}
.folha td{font-weight:600}
.nome-eq{font-weight:600}
`;

function selo(m) {
  if (!m.ativo) return '<span class="selo neutro">desligado</span>';
  if (m.titular) return '<span class="selo bom">titular</span>';
  if (!m.acesso) return '<span class="selo neutro">sem acesso</span>';
  if (m.aguardando) return '<span class="selo med">aguardando 1ª mensagem</span>';
  return '<span class="selo bom">com acesso</span>';
}

/**
 * Os campos do formulário — o "+ Adicionar usuário" e a ficha usam os
 * mesmos, para as duas telas nunca divergirem.
 */
export function camposDoMembro({ erros = {}, valores = {}, editando = false, titular = false, cargos = null, salarios = true } = {}) {
  const v = (k) => esc(valores[k] ?? '');
  const cls = (k, extra = '') => `c${erros[k] ? ' erro' : ''}${extra ? ` ${extra}` : ''}`;
  const rodape = (k, dica = '') => (erros[k] ? `<div class="e">${esc(erros[k])}</div>` : dica ? `<div class="d">${dica}</div>` : '');
  const campo = (k, rotulo, { obrig = false, dica = '', largo = false, tipo = 'text', extra = '', max = 80, exemplo = '' } = {}) => `
    <div class="${cls(k, largo ? 'largo' : '')}">
      <label for="eq_${k}">${rotulo}${obrig ? ' <b>*</b>' : ''}</label>
      <input id="eq_${k}" name="${k}" type="${tipo}" value="${v(k)}" maxlength="${max}" placeholder="${esc(exemplo)}" autocomplete="off"${obrig ? ' required' : ''}${extra}${erros[k] ? ' aria-invalid="true"' : ''}>
      ${rodape(k, dica)}
    </div>`;
  const cargo = valores.cargo ?? '';
  const acessoMarcado = editando ? valores.acesso === 'sim' : valores.acesso !== undefined ? valores.acesso === 'sim' : true;
  return `<div class="grade2">
    ${campo('nome', 'Nome', { obrig: true, exemplo: 'Ana Souza' })}
    <div class="${cls('cargo')}">
      <label for="eq_cargo">Cargo <b>*</b></label>
      <select id="eq_cargo" name="cargo" required${erros.cargo ? ' aria-invalid="true"' : ''}>
        <option value="">Selecione o cargo</option>
        ${CARGOS.filter(([k]) => !cargos || cargos.includes(k) || k === cargo).map(([k, r]) => `<option value="${k}"${cargo === k ? ' selected' : ''}${cargos && !cargos.includes(k) ? ' disabled' : ''}>${esc(r)}</option>`).join('')}
      </select>
      ${rodape('cargo', 'O cargo define o que a pessoa vê e faz — veja a tabela "O que cada cargo pode".')}
    </div>
    ${campo('telefone', 'WhatsApp', { exemplo: '11 99999-8888', extra: ' inputmode="tel"', max: 30, dica: 'Obrigatório para quem vai entrar no sistema.' })}
    ${campo('email', 'E-mail', { tipo: 'email', exemplo: 'ana@gmail.com', max: 120, dica: 'Serve também para entrar no site.' })}
    ${campo('endereco', 'Endereço', { largo: true, max: 200, exemplo: 'Rua das Flores, 120 — Centro, Uberlândia/MG' })}
    ${salarios ? campo('salario', 'Salário mensal', { exemplo: '2.500,00', extra: ' inputmode="decimal"', max: 20, dica: 'Opcional. Entra no gasto total com funcionários.' }) : ''}
    ${editando ? `<div class="${cls('ativo')}">
      <label for="eq_ativo">Situação</label>
      <select id="eq_ativo" name="ativo"${titular ? ' disabled' : ''}>
        <option value="sim"${valores.ativo !== 'nao' ? ' selected' : ''}>Trabalha aqui</option>
        <option value="nao"${valores.ativo === 'nao' ? ' selected' : ''}>Desligado</option>
      </select>
      ${titular ? '<input type="hidden" name="ativo" value="sim">' : ''}
      ${rodape('ativo', 'Desligado sai da folha e da lista de vendedores; as vendas dele continuam no histórico.')}
    </div>` : ''}
    <label class="acesso${erros.acesso ? ' erro' : ''}">
      <input type="checkbox" name="acesso" value="sim"${acessoMarcado ? ' checked' : ''}${titular ? ' disabled' : ''}>
      ${titular ? '<input type="hidden" name="acesso" value="sim">' : ''}
      <span><b>Pode entrar no Zappy Core</b>
        <div class="d">${titular
    ? 'É o titular: dono da conta, sempre tem acesso.'
    : 'Com acesso, a pessoa lança vendas e gastos pelo WhatsApp e abre o painel. Ela entra mandando um <b>oi</b> para o WhatsApp do Zappy Core, do número cadastrado acima. Sem acesso, entra só na folha e na lista de vendedores.'}</div>
        ${erros.acesso ? `<div class="e" style="color:var(--barro);font-size:12px;margin-top:5px">${esc(erros.acesso)}</div>` : ''}
      </span>
    </label>
  </div>`;
}

/** A lista, a folha e o botão. */
export function paginaEquipe({ dono, dados, plano = null, nonce = null, gere = true, salarios = gere, cargos = null, form = '', cadastro = null, aviso = null, perfis = null, configura = false }) {
  const limite = plano?.limites?.pessoas ?? null;
  const t = dados.total;
  const membros = dados.membros ?? [];
  const usuarios = membros.filter((m) => m.acesso);
  const ativos = membros.filter((m) => m.ativo);
  const desligados = membros.filter((m) => !m.ativo);
  // o gerente abre a ficha de quem ele pode mudar; o proprietário, de todos
  const abre = (m) => gere && (!cargos || (cargos.includes(m.cargo) && !m.titular));
  const nome = (m) => (abre(m) ? `<a class="nome-eq" href="/equipe/${esc(m.id)}">${esc(m.nome)}</a>` : `<b>${esc(m.nome)}</b>`);
  const salario = (m) => (!salarios ? cinza('—') : m.salario === null ? cinza('não informado') : `<span class="n">${reais(m.salario)}</span>`);

  const linhaUsuario = (m) => `<tr>
    ${td('Pessoa', nome(m))}
    ${td('Cargo', esc(CARGO[m.cargo] ?? m.cargo))}
    ${td('WhatsApp', m.telefone ? `<span class="n">${esc(m.telefone)}</span>` : cinza('—'))}
    ${td('E-mail', m.email ? esc(m.email) : cinza('não cadastrado'))}
    ${td('Acesso', selo(m))}
    ${td('Último lançamento', m.ultimoLancamento ? data(m.ultimoLancamento.slice(0, 10)) : cinza('—'))}
    ${td('Sessões', `<span class="n">${m.sessoes}</span>`, 'd')}
  </tr>`;
  const linhaFuncionario = (m) => `<tr${m.ativo ? '' : ' class="deslig"'}>
    ${td('Funcionário', nome(m))}
    ${td('Cargo', esc(CARGO[m.cargo] ?? m.cargo))}
    ${td('WhatsApp', m.telefone ? `<span class="n">${esc(m.telefone)}</span>` : cinza('—'))}
    ${td('Acesso', selo(m))}
    ${td('Vendas no mês', m.vendasMes ? `<span class="n">${m.vendasMes} · ${reais(m.vendidoMes)}</span>` : cinza('—'), 'd')}
    ${salarios ? td('Salário', salario(m), 'd') : ''}
  </tr>`;

  const botao = !gere ? '' : cadastro?.trancado
    ? `<div class="cx"><b style="font-size:13.5px">Adicionar usuário</b><div class="dica">${esc(cadastro.trancado)}</div></div>`
    : `<details class="cad"${cadastro?.aberto ? ' open' : ''}>
    <summary>
      <span class="t">Adicionar usuário<small>Nome, WhatsApp, e-mail, endereço, cargo${salarios ? ' e salário' : ''}. Obrigatório: nome e cargo.</small></span>
      <span class="bt3 forte">+ Adicionar usuário</span>
    </summary>
    <form method="post" action="/equipe">
      <input type="hidden" name="form" value="${esc(form)}">
      ${cadastro?.erros?._ ? `<div class="aviso" style="margin-bottom:12px">${esc(cadastro.erros._)}</div>` : ''}
      ${camposDoMembro({ erros: cadastro?.erros ?? {}, valores: cadastro?.valores ?? {}, cargos, salarios })}
      <div class="fim">
        <button class="bt3 forte" type="submit">Adicionar à equipe</button>
        <span class="dica">${limite && Number.isFinite(limite) ? `Com acesso: ${t.pessoas} de ${limite} no seu plano. ` : ''}Sem acesso não conta no limite.</span>
      </div>
    </form>
  </details>`;

  const html = `${topo(dono, 'equipe', '', plano)}
<style>${ESTILO_CADASTRO}${ESTILO_EQUIPE}</style>
<main class="env">
  <div class="secao" style="margin-top:0">
    <div><h1>Minha Equipe</h1><div class="dica">Quem trabalha no negócio, quem entra no sistema e quanto custa a folha.</div></div>
  </div>
  ${aviso ? `<div class="feito" style="background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px">${esc(aviso)}</div>` : ''}
  <div class="tiles">
    ${tile('Funcionários', t.funcionarios, t.desligados ? `${t.desligados} desligado${t.desligados > 1 ? 's' : ''}` : 'ativos')}
    ${tile('Com acesso ao sistema', t.pessoas, limite && Number.isFinite(limite) ? `o seu plano permite ${limite}` : '')}
    ${salarios ? tile('Gasto com funcionários', reais(t.folha), t.semSalario ? `por mês · ${t.semSalario} sem salário informado` : 'por mês, em salários') : ''}
    ${salarios ? tile('No ano', reais(t.folha * 12), '12 salários, sem 13º e encargos') : ''}
  </div>
  ${botao}

  <div class="cx tab"><h2 style="margin:0 0 8px">Usuários do sistema</h2>
    <table class="rel"><thead><tr><th>Pessoa</th><th>Cargo</th><th>WhatsApp</th><th>E-mail</th><th>Acesso</th><th>Último lançamento</th><th class="d">Sessões</th></tr></thead>
    <tbody>${usuarios.map(linhaUsuario).join('') || `<tr><td colspan="7">${cinza('Ninguém com acesso.')}</td></tr>`}</tbody></table>
  </div>

  <div class="cx tab"><h2 style="margin:0 0 8px">Funcionários</h2>
    <table class="rel"><thead><tr><th>Funcionário</th><th>Cargo</th><th>WhatsApp</th><th>Acesso</th><th class="d">Vendas no mês</th>${salarios ? '<th class="d">Salário</th>' : ''}</tr></thead>
    <tbody>${ativos.map(linhaFuncionario).join('') || `<tr><td colspan="6">${cinza('Nenhum funcionário ativo.')}</td></tr>`}</tbody>
    ${salarios ? `<tfoot><tr class="folha">${td('', 'Gasto total com funcionários')}${td('', '')}${td('', '')}${td('', '')}${td('', cinza('por mês'), 'd')}${td('Total', `<span class="n">${reais(t.folha)}</span>`, 'd')}</tr></tfoot>` : ''}
    </table>
    ${desligados.length ? `<details style="margin-top:12px"><summary class="dica" style="cursor:pointer">${desligados.length} desligado${desligados.length > 1 ? 's' : ''} (fora da folha)</summary>
      <table class="rel" style="margin-top:8px"><tbody>${desligados.map(linhaFuncionario).join('')}</tbody></table></details>` : ''}
  </div>

  ${blocoPerfis(perfis, configura)}

  <div class="cx">
    <h2>Como funciona</h2>
    <div class="dica" style="line-height:1.7">
      · O <b>titular</b> é quem abriu a conta pelo WhatsApp e é sempre Proprietário. Salários, dados da empresa e exportar tudo ficam só com o Proprietário.<br>
      · O <b>Gerente</b> monta o time: adiciona e muda Vendedores e Escritório, mas não cria outro Gerente nem mexe no Proprietário.<br>
      · Com acesso, a pessoa manda um <b>oi</b> para o WhatsApp do Zappy Core, do número cadastrado, aceita os termos e já pode lançar. As vendas dela saem com ela de vendedora.<br>
      · Na venda pelo site, o <b>Vendedor</b> vem escolhido com quem está lançando e pode ser trocado. O relatório de vendas soma por vendedor.<br>
      · Tirou o acesso? As sessões dela caem na hora. Perdeu o celular? <a href="/sair?tudo=1">Sair de todos os aparelhos</a>.
    </div>
  </div>
</main>
<footer class="pe"><span>Salário aqui é cadastro, não lançamento: o pagamento entra no financeiro como conta (ex.: <code class="cmd">paguei 2500 de salário da Ana</code>).</span><span style="display:flex;gap:14px;flex-wrap:wrap"><a href="/exportar">Exportar meus dados</a><a href="/termos">Termos</a><a href="/privacidade">Privacidade</a></span></footer>`;
  return moldura(`Minha Equipe · ${dono.negocio ?? dono.nome}`, html, nonce, SCRIPT);
}

/** A ficha: /equipe/<id>. */
export function paginaMembro({ dono, plano = null, membro, valores, erros = {}, salvou = false, form = '', nonce = null, cargos = null, salarios = true }) {
  const corpo = `${topo(dono, 'equipe', '', plano)}
<style>${ESTILO_CADASTRO}${ESTILO_EQUIPE}</style>
<main class="env">
  <div>
    <a class="volta" href="/equipe">← Minha Equipe</a>
    <h1 style="margin:4px 0 2px">${esc(membro.nome)}</h1>
    <div class="dica">${esc(CARGO[membro.cargo] ?? membro.cargo)} · na equipe desde ${data(membro.desde)} · ${selo({ ...membro, aguardando: false })}</div>
  </div>
  ${salvou ? '<div class="feito" style="background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px">Dados salvos.</div>' : ''}
  <form class="cx cad" method="post" action="/equipe/${esc(membro.id)}" style="padding:18px 20px">
    <input type="hidden" name="form" value="${esc(form)}">
    <h2 style="margin:0 0 14px">Dados</h2>
    ${erros._ ? `<div class="aviso" style="margin-bottom:12px">${esc(erros._)}</div>` : ''}
    ${camposDoMembro({ erros, valores, editando: true, titular: membro.titular, cargos, salarios })}
    <div class="fim">
      <button class="bt3 forte" type="submit">Salvar alterações</button>
      <span class="dica">Tirar o acesso encerra as sessões da pessoa na hora. Campo vazio apaga o que estava lá.</span>
    </div>
  </form>
</main>`;
  return moldura(`${membro.nome} · Minha Equipe`, corpo, nonce, SCRIPT);
}

/**
 * A matriz de perfis, na própria Minha Equipe: o dono vê o que cada cargo
 * pode antes de escolher o cargo de alguém. Sai de perfis.js — a mesma
 * tabela que o servidor usa para decidir, então nunca diverge da regra.
 */
const AREAS = [
  ['Painel (caixa e projeção)', ['painel']],
  ['Clientes', ['clientes.ver', 'clientes.editar']],
  ['Produtos e serviços: preço e estoque', ['produtos.ver', 'produtos.editar']],
  ['Produtos e serviços: custo e margem', ['produtos.custo']],
  ['Vendas', ['vendas.ver', 'vendas.proprias', 'vendas.lancar']],
  ['Orçamentos', ['orcamentos.ver', 'orcamentos.proprios', 'orcamentos.editar']],
  ['Fornecedores', ['fornecedores.ver', 'fornecedores.editar']],
  ['Financeiro e cobrança', ['financeiro.ver', 'financeiro.lancar', 'cobrar']],
  ['Estoque: entrada e contagem', ['estoque.ver', 'estoque.movimentar']],
  ['Relatórios, DRE e Perguntar', ['relatorios']],
  ['Histórico', ['historico', 'desfazer.todos']],
  ['Minha Equipe', ['equipe.ver', 'equipe.gerir']],
  ['Salários', ['equipe.salarios']],
  ['Minha Empresa e exportar tudo', ['empresa', 'exportar']],
];

function celulaDoPerfil(tem, chaves) {
  const t = (k) => tem.has(k);
  const [a, b, c] = chaves;
  if (a === 'vendas.ver' || a === 'orcamentos.ver') {
    const [ver, proprios, faz] = chaves;
    const fem = a === 'vendas.ver';
    if (t(ver) && t(faz)) return `<b class="sim">${fem ? 'todas' : 'todos'} + ${fem ? 'registra' : 'cria e envia'}</b>`;
    if (t(ver)) return `<span class="sim">${fem ? 'todas' : 'todos'}, só ver</span>`;
    if (t(proprios)) return `<b class="sim">só ${fem ? 'as dele' : 'os dele'} + ${fem ? 'registra' : 'cria e envia'}</b>`;
    return '<span class="nao">—</span>';
  }
  if (a === 'historico') return t('desfazer.todos') ? '<b class="sim">vê e desfaz tudo</b>' : t('historico') ? '<span class="sim">vê; desfaz só o seu</span>' : '<span class="nao">desfaz só o seu, no WhatsApp</span>';
  if (a === 'financeiro.ver' && t(a) && !t(b)) return '<span class="sim">só ver</span>';
  const todas = chaves.every(t);
  if (todas) return chaves.length > 1 ? '<b class="sim">ver e mexer</b>' : '<b class="sim">sim</b>';
  if (t(a)) return '<span class="sim">só ver</span>';
  return '<span class="nao">—</span>';
}

/**
 * `perfis`: o que cada cargo pode NESTA empresa (perfisDaCasa) — sem isso, o
 * padrão. `configura`: quem vê o botão de personalizar.
 */
export function blocoPerfis(perfis = null, configura = false) {
  const ordem = ['proprietario', 'gerente', 'escritorio', 'vendedor'];
  const tem = Object.fromEntries(ordem.map((k) => [k, new Set(perfis?.[k]?.permissoes ?? PERFIS[k].permissoes)]));
  const mudados = ordem.filter((k) => perfis?.[k]?.personalizado).map((k) => PERFIS[k].rotulo);
  return `<div class="cx tab perfis"><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap"><div><h2 style="margin:0 0 4px">O que cada cargo pode</h2>
    <div class="dica" style="margin-bottom:10px">Vale no site e no WhatsApp. O titular da conta é sempre Proprietário.${mudados.length ? ` Personalizado nesta empresa: <b>${esc(mudados.join(', '))}</b>.` : ''}</div></div>
    ${configura ? `<a class="bt3 forte" href="/equipe/perfis">${ic('equipe', 16)} Personalizar permissões</a>` : ''}</div>
    <table class="rel"><thead><tr><th>Área</th>${ordem.map((k) => `<th>${esc(PERFIS[k].rotulo)}</th>`).join('')}</tr></thead>
    <tbody>${AREAS.map(([rot, ch]) => `<tr><td data-r="Área">${esc(rot)}</td>${ordem.map((k) => `<td data-r="${esc(PERFIS[k].rotulo)}">${celulaDoPerfil(tem[k], ch)}</td>`).join('')}</tr>`).join('')}
    <tr><td data-r="Área"><i>Resumo</i></td>${ordem.map((k) => `<td data-r="${esc(PERFIS[k].rotulo)}" class="cinza" style="font-size:12px">${esc(PERFIS[k].resumo)}</td>`).join('')}</tr>
    </tbody></table></div>`;
}

const ESTILO_PERFIS = `
.cargos{display:flex;gap:6px;flex-wrap:wrap}
.cargos a,.cargos span{display:inline-flex;align-items:center;gap:6px;padding:9px 16px;border-radius:10px;border:1px solid var(--borda);background:#fff;font-weight:600;font-size:14px;color:var(--meio)}
.cargos a.on{background:var(--marinho);border-color:var(--marinho);color:#fff}
.cargos span{opacity:.6;cursor:not-allowed}
.cargos small{font-weight:500;font-size:11.5px;opacity:.8}
.caixas{display:grid;grid-template-columns:repeat(auto-fill,minmax(290px,1fr));gap:14px}
.caixa-p{border:1px solid var(--borda);border-radius:14px;background:#fff;padding:16px 16px 12px;display:flex;flex-direction:column;gap:10px}
.caixa-p:has(input:checked){border-color:#C9D8EE;box-shadow:0 1px 0 rgba(46,85,132,.06)}
.caixa-p h3{margin:0;font-size:15px;display:flex;align-items:center;gap:9px}
.caixa-p h3 .ico{width:30px;height:30px;border-radius:9px;display:grid;place-items:center;background:var(--realce);color:var(--marinho-3)}
.caixa-p label{display:flex;gap:10px;align-items:flex-start;font-size:13.5px;line-height:1.4;color:var(--tinta);cursor:pointer;padding:6px 8px;border-radius:9px;text-transform:none;letter-spacing:0;font-weight:500}
.caixa-p label:hover{background:var(--suave)}
.caixa-p input{margin-top:2px;width:16px;height:16px;accent-color:var(--marinho-3);flex-shrink:0}
.caixa-p label.trava{opacity:.55;cursor:not-allowed}
.caixa-p.fora{background:var(--suave);border-style:dashed}
.caixa-p .sens{font-size:10.5px;font-weight:700;border-radius:99px;padding:1px 7px;background:var(--ambar-fundo);color:var(--ambar);margin-left:4px;white-space:nowrap}
.caixa-p .esc{display:flex;flex-direction:column;gap:2px;border:1px solid var(--linha);border-radius:10px;padding:4px}
.caixa-p .esc b{font-size:11px;color:var(--fraco);font-weight:600;padding:4px 8px 0;text-transform:uppercase;letter-spacing:.04em}
.barra-salvar{position:sticky;bottom:0;background:rgba(255,255,255,.96);-webkit-backdrop-filter:blur(8px);backdrop-filter:blur(8px);border:1px solid var(--borda);border-radius:14px;padding:12px 16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap;box-shadow:0 -6px 20px -14px rgba(16,24,40,.35)}
@media(max-width:1023px){.barra-salvar{bottom:calc(72px + env(safe-area-inset-bottom))}}
`;

/**
 * Minha Equipe → Permissões por cargo: uma caixa por área, com o que o cargo
 * pode ali. O proprietário configura Gerente, Escritório e Vendedor; o gerente,
 * Escritório e Vendedor, e só com o que ele mesmo tem (o resto fica travado).
 */
export function paginaPerfis({ dono, plano = null, cargo, perfis, editaveis, limite, form = '', nonce = null, aviso = null, erro = null }) {
  const p = perfis[cargo];
  const tem = new Set(p.permissoes);
  const ordem = ['proprietario', 'gerente', 'escritorio', 'vendedor'];
  const abas = ordem.map((k) => (k === 'proprietario'
    ? `<span title="O proprietário tem tudo, sempre">${esc(PERFIS[k].rotulo)} <small>tudo</small></span>`
    : editaveis.includes(k)
      ? `<a href="/equipe/perfis?cargo=${k}"${k === cargo ? ' class="on" aria-current="page"' : ''}>${esc(PERFIS[k].rotulo)}${perfis[k].personalizado ? ' <small>· personalizado</small>' : ''}</a>`
      : `<span title="Só o proprietário configura este cargo">${esc(PERFIS[k].rotulo)} <small>só o proprietário</small></span>`)).join('');
  const marca = (chave, rotulo) => {
    const pode = limite.has(chave);
    return `<label${pode ? '' : ' class="trava" title="Só o proprietário pode dar esta permissão"'}><input type="checkbox" name="p" value="${esc(chave)}"${tem.has(chave) ? ' checked' : ''}${pode ? '' : ' disabled'}>
      <span>${esc(rotulo)}${SENSIVEIS.has(chave) ? '<span class="sens">sensível</span>' : ''}</span></label>`;
  };
  const escolha = (e) => {
    const atual = e.opcoes.find(([v]) => v && tem.has(v))?.[0] ?? '';
    const travado = e.opcoes.some(([v]) => v && !limite.has(v));
    return `<div class="esc" role="radiogroup" aria-label="${esc(e.rotulo)}"><b>${esc(e.rotulo)}</b>${e.opcoes.map(([v, rot]) => {
      const pode = !v || limite.has(v);
      return `<label${pode ? '' : ' class="trava"'}><input type="radio" name="${esc(e.nome)}" value="${esc(v)}"${atual === v ? ' checked' : ''}${pode ? '' : ' disabled'}><span>${esc(rot)}</span></label>`;
    }).join('')}${travado && !limite.has(atual) && atual ? `<input type="hidden" name="${esc(e.nome)}" value="${esc(atual)}">` : ''}</div>`;
  };
  // o plano manda junto: área que o plano não tem fica travada (o que o cargo
  // já tinha nela é guardado, e volta a valer quando a empresa mudar de plano)
  const temNoPlano = (r) => !plano || !r || plano.recursos?.has(r);
  const caixas = CAIXAS.map((c) => {
    const fora = !temNoPlano(c.recurso);
    const alvo = fora ? planoQueTem(c.recurso) : null;
    const parcial = c.parcial && !temNoPlano(c.parcial[0]) ? planoQueTem(c.parcial[0]) : null;
    const corpo = `${c.escolha ? escolha(c.escolha) : ''}${c.itens.map(([k, r]) => marca(k, r)).join('')}`;
    return `<section class="caixa-p${fora ? ' fora' : ''}" aria-label="${esc(c.area)}"><h3><span class="ico">${ic(c.ic, 16)}</span>${esc(c.area)}${fora ? `<span class="sens">🔒 ${esc(alvo?.nome ?? 'outro plano')}</span>` : ''}</h3>
    ${fora
    ? `<div class="dica">Não está no plano da empresa (${esc(plano?.nome ?? '')}). Disponível no <a href="/planos">${esc(alvo?.nome ?? 'plano acima')}</a>.</div>
      ${[...tem].filter((k) => c.itens.some(([x]) => x === k)).map((k) => `<input type="hidden" name="p" value="${esc(k)}">`).join('')}`
    : `${corpo}${parcial ? `<div class="dica">🔒 ${esc(c.parcial[1])}: no <a href="/planos">${esc(parcial.nome)}</a>.</div>` : ''}`}</section>`;
  }).join('');
  const quando = p.em ? new Date(p.em).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : null;
  const corpo = `${topo(dono, 'equipe', '', plano)}
<style>${ESTILO_CADASTRO}${ESTILO_EQUIPE}${ESTILO_PERFIS}</style>
<main class="env">
  <div><a class="volta" href="/equipe">← Minha Equipe</a>
    <h1 style="margin:4px 0 2px">Permissões por cargo</h1>
    <div class="dica">Marque o que cada cargo pode ver e fazer. Vale na hora, para todas as pessoas com o cargo — no site e no WhatsApp.</div></div>
  ${aviso ? `<div class="feito" style="background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px">${esc(aviso)}</div>` : ''}
  ${erro ? `<div class="aviso">${esc(erro)}</div>` : ''}
  <nav class="cargos" aria-label="Cargos">${abas}</nav>
  <div class="dica"><b>${esc(PERFIS[cargo].rotulo)}</b> · ${p.personalizado ? `personalizado${quando ? ` em ${quando}` : ''}${p.por ? ` por ${esc(p.por)}` : ''}` : 'usando o padrão do Zappy Core'} · ${tem.size} de ${CAIXAS.reduce((s, c) => s + c.itens.length + (c.escolha ? 1 : 0), 0)} permissões</div>
  <form method="post" action="/equipe/perfis" style="display:flex;flex-direction:column;gap:14px">
    <input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="cargo" value="${esc(cargo)}">
    <div class="caixas">${caixas}</div>
    <div class="barra-salvar">
      <button class="bt3 forte" type="submit" name="acao" value="salvar">Salvar permissões do ${esc(PERFIS[cargo].rotulo)}</button>
      ${p.personalizado ? '<button class="bt3" type="submit" name="acao" value="padrao">Voltar ao padrão</button>' : ''}
      <span class="dica">Quem faz também vê: marcar "editar" já libera o "ver". ${CAIXAS.some((c) => c.itens.some(([k]) => !limite.has(k))) ? 'Itens travados só o proprietário pode dar.' : ''}</span>
    </div>
  </form>
</main>`;
  return moldura('Permissões por cargo · Minha Equipe', corpo, nonce, SCRIPT);
}

/** Área fora do perfil: o motivo e o caminho de volta, nunca um erro seco. */
export function paginaSemAcesso({ dono, nonce = null }) {
  const a = dono.acesso;
  const corpo = `${topo(dono, '', '', null)}
<main class="env">
  <div class="cx" style="max-width:640px;margin:24px auto;padding:22px 24px">
    <h1 style="margin:0 0 8px">Sem acesso a esta área</h1>
    <div class="dica" style="font-size:14px;line-height:1.6">${esc(textoSemPermissao(a, 'site'))}</div>
    <div style="margin-top:18px"><a class="bt" href="${esc(a.inicio)}">Ir para o início</a></div>
  </div>
</main>`;
  return moldura('Sem acesso', corpo, nonce, SCRIPT);
}
