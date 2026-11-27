/**
 * /contador/escritorio: o lado da EMPRESA do ambiente do contador. É aqui que
 * o titular decide quem do escritório de contabilidade vê os números da empresa:
 *
 *   · o escritório com acesso agora (escopos, prazo, quem aceitou), com pausar,
 *     retomar e revogar;
 *   · os pedidos que um escritório fez pelo CNPJ, para aprovar (podendo reduzir o
 *     que ele pediu) ou negar;
 *   · o convite por link (mostrado UMA vez, com copiar e o e-mail já escrito) e a
 *     conexão pelo código do escritório (vira pedido: o escritório aceita);
 *   · a trilha: quem do escritório abriu o quê, agrupada por dia.
 *
 * Escritório que o Zappy ainda não conferiu aparece como "não conferido".
 * Só o titular decide; os demais (com a permissão "exportar") só olham.
 */
import { esc, moldura, topo } from './html.js';
import { documentoBonito } from './empresa.js';
import { ESCOPOS, ROTULO_ESCOPO, PERFIS_DE_ACESSO, perfilDosEscopos } from './escritorio/escopos.js';

const dataBR = (d) => (d ? new Date(d).toLocaleDateString('pt-BR', { timeZone: 'America/Sao_Paulo' }) : '—');
const horaBR = (d) => (d ? new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }) : '—');
const ACAO_DA_TRILHA = {
  carteira: 'abriu a carteira', ver_mes: 'abriu o mês', pacote: 'baixou o pacote', pacote_lote: 'baixou o pacote (em lote)', relatorio: 'abriu o relatório do MEI',
  mapa_ver: 'abriu o plano de contas', fiscal: 'baixou as notas fiscais', lancamentos: 'baixou os lançamentos para o sistema contábil', pedido_documento: 'pediu um documento', pedido_resolvido: 'deu um pedido por resolvido', mapa_salvar: 'salvou o plano de contas', fechar_mes: 'fechou o mês', convite_aceito: 'aceitou o vínculo', pedir: 'pediu acesso',
};
const MOTIVO = { negado: 'pedido negado', revogado_empresa: 'revogado pela empresa', revogado_escritorio: 'encerrado pelo escritório', expirado: 'venceu', substituido: 'trocado por outro escritório', suspenso: 'escritório suspenso' };

const ESTILO = `
.ve-par{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap;padding:10px 0;border-bottom:1px solid #EEF1F5}
.ve-par:last-child{border-bottom:0}
.ve-acoes{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
.ve-acoes form{margin:0}
.ve-et{display:inline-block;border:1px solid;border-radius:999px;padding:2px 9px;font-size:12px;font-weight:600;white-space:nowrap}
.ve-ok{color:#0B6B3A}.ve-aviso{color:#8A5A00}
.ve-escopos{display:flex;flex-direction:column;gap:6px;margin:8px 0}
.ve-escopos label{display:flex;gap:8px;align-items:flex-start;font-size:13.5px}
.ve-link{font:12.5px ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;background:#F3F6FA;border:1px solid var(--borda);border-radius:8px;padding:8px 10px;word-break:break-all;display:block;margin-top:6px}
.ve-t{width:100%;border-collapse:collapse;font-size:13.5px}
.ve-t th{text-align:left;font-size:11px;letter-spacing:.05em;text-transform:uppercase;color:var(--fraco);padding:8px 10px;border-bottom:1px solid var(--borda)}
.ve-t td{padding:8px 10px;border-bottom:1px solid #EEF1F5;vertical-align:top}
.ve-rolar{overflow-x:auto}
`;

const escopo = (e) => ROTULO_ESCOPO[e] ?? e;
const etConferido = (c) => (c
  ? '<span class="ve-et ve-ok">conferido pelo Zappy Core</span>'
  : '<span class="ve-et ve-aviso">não conferido pelo Zappy Core</span>');
const identidade = (x) => `<b>${esc(x.nome)}</b> · CNPJ/CPF ${esc(documentoBonito(x.documento) ?? x.documento)}${x.crc_uf ? ` · CRC-${esc(x.crc_uf)} ${esc(x.crc_numero ?? '')}` : ''} ${etConferido(x.conferido)}`;
const campo = (form) => `<input type="hidden" name="form" value="${esc(form)}">`;

/**
 * Os perfis prontos (Só fiscal, Contábil, Completo) e, embaixo, as caixas para
 * quem quer escolher um a um. O servidor usa o perfil quando um vem marcado
 * (escoposDoFormulario); "Escolher abaixo" usa as caixas.
 */
function checkEscopos(selecionados, { todos = ESCOPOS, nome = 'escopos', perfis = true } = {}) {
  const atual = perfilDosEscopos(selecionados);
  // só os perfis que cabem no que está disponível (ao aprovar, o dono não dá mais do que foi pedido)
  const cabem = Object.entries(PERFIS_DE_ACESSO).filter(([, p]) => p.escopos.every((e) => todos.includes(e)));
  const radios = perfis && cabem.length
    ? `<div class="ve-escopos" role="radiogroup" aria-label="Perfil de acesso">${cabem.map(([k, p]) => `<label><input type="radio" name="perfil" value="${k}"${atual === k ? ' checked' : ''}><span><b>${esc(p.nome)}</b>: ${esc(p.explica)}</span></label>`).join('')}
      <label><input type="radio" name="perfil" value=""${atual && cabem.some(([k]) => k === atual) ? '' : ' checked'}><span><b>Escolher abaixo</b></span></label></div>` : '';
  // "ver" é sempre: sem ele não há o que fazer; vai num campo escondido (caixa marcada e travada só para mostrar)
  return `${radios}<div class="ve-escopos">${todos.map((e) => (e === 'ver'
    ? `<label><input type="checkbox" checked disabled><input type="hidden" name="${nome}" value="ver"><span>${esc(escopo(e))} (sempre)</span></label>`
    : `<label><input type="checkbox" name="${nome}" value="${e}"${selecionados.includes(e) ? ' checked' : ''}><span>${esc(escopo(e))}</span></label>`)).join('')}</div>`;
}
const seletorDePrazo = (padrao = 12) => `<label style="display:flex;flex-direction:column;gap:4px;font-size:13px;max-width:220px">Por quanto tempo
  <select name="prazo">${[3, 6, 12].map((m) => `<option value="${m}"${m === padrao ? ' selected' : ''}>${m} meses</option>`).join('')}</select></label>`;

/** O e-mail já escrito para o dono mandar o convite (o Zappy ainda não envia e-mail). */
export function mailtoDoConvite({ email, link, empresa }) {
  const assunto = `Convite para acessar os números de ${empresa} no Zappy Core`;
  const corpo = `Olá!\n\nConvido o seu escritório a acessar os números da empresa ${empresa} no Zappy Core, para o fechamento do mês.\n\nO link abaixo vale por 7 dias e só funciona uma vez. Entre no ambiente do contador (e-mail, senha e o código do app), abra o link e aceite:\n\n${link}\n\nVocê só vê o que eu liberar, e eu posso pausar ou revogar o acesso quando quiser.`;
  return `mailto:${encodeURIComponent(email ?? '')}?subject=${encodeURIComponent(assunto)}&body=${encodeURIComponent(corpo)}`;
}

function blocoAtual(v, { form, titular }) {
  const a = v.atual;
  if (!a) {
    return `<section class="cx" id="acesso"><h2 style="margin-top:0">Escritório com acesso</h2>
      <div class="dica">Nenhum escritório de contabilidade vê esta empresa. Convide o seu contador abaixo, ou aprove o pedido dele.</div></section>`;
  }
  const pausado = a.estado === 'pausado';
  const botoes = titular
    ? `<div class="ve-acoes">${pausado
      ? `<form method="post" action="/contador/escritorio/${esc(a.id)}/retomar">${campo(form)}<button class="bt" type="submit">Retomar o acesso</button></form>`
      : `<form method="post" action="/contador/escritorio/${esc(a.id)}/pausar">${campo(form)}<button class="bt2" type="submit">Pausar o acesso</button></form>`}
      <form method="post" action="/contador/escritorio/${esc(a.id)}/revogar">${campo(form)}<button class="bt2" type="submit">Revogar</button></form></div>`
    : '<div class="dica">Só o titular da conta pausa, retoma ou revoga o acesso.</div>';
  return `<section class="cx" id="acesso"><h2 style="margin-top:0">Escritório com acesso ${pausado ? '· <span class="ve-aviso">pausado</span>' : ''}</h2>
    <div>${identidade(a)}</div>
    <div class="dica" style="margin-top:6px">${pausado ? 'Pausado: o escritório não vê nada até você retomar. ' : ''}Pode: ${esc(a.escopos.map(escopo).join('; '))}.<br>
      Acesso até ${esc(dataBR(a.expira_em))}${a.prazo_meses ? ` (${a.prazo_meses} meses)` : ''}${a.aceito_por ? ` · aceito por ${esc(a.aceito_por)} em ${esc(dataBR(a.aceito_em))}` : ''}${a.aprovado_por_nome ? ` · liberado por ${esc(a.aprovado_por_nome)}` : ''}${a.iniciado_por === 'legado' ? ' · vínculo anterior ao novo ambiente' : ''}.</div>
    ${a.conferido ? '' : '<div class="dica ve-aviso" style="margin-top:6px">Este escritório ainda não foi conferido pelo Zappy Core (CRC e CNPJ). Confirme com o seu contador que é ele mesmo.</div>'}
    <div style="margin-top:10px">${botoes}</div></section>`;
}

function blocoPedidos(v, { form, titular }) {
  if (!v.pedidosDoEscritorio.length) return '';
  return `<section class="cx" id="pedidos"><h2 style="margin-top:0">Pedidos de acesso (${v.pedidosDoEscritorio.length})</h2>
    <div class="dica">Um escritório pediu para ver esta empresa. Nada dela é visto antes de você aprovar. Se não conhece, negue.</div>
    ${v.pedidosDoEscritorio.map((p) => `<div class="ve-par"><div style="min-width:0;flex:1 1 320px">${identidade(p)}
      <div class="dica">Pedido por ${esc(p.pedido_por ?? 'alguém do escritório')} em ${esc(dataBR(p.pedido_em))} · vale até ${esc(dataBR(p.expira_em))}</div>
      ${titular ? `<form method="post" action="/contador/escritorio/${esc(p.id)}/aprovar" style="margin-top:8px">${campo(form)}
        <div class="dica">Marque o que libera (só dá para manter ou reduzir o que ele pediu):</div>
        ${checkEscopos(p.escopos, { todos: ESCOPOS.filter((e) => p.escopos.includes(e)) })}
        ${seletorDePrazo(12)}
        <div class="ve-acoes" style="margin-top:8px"><button class="bt" type="submit">Aprovar</button></div></form>
        <form method="post" action="/contador/escritorio/${esc(p.id)}/negar" style="margin-top:6px">${campo(form)}<button class="bt2" type="submit">Negar</button></form>`
    : `<div class="dica" style="margin-top:6px">Pediu: ${esc(p.escopos.map(escopo).join('; '))}. Só o titular aprova ou nega.</div>`}</div></div>`).join('')}</section>`;
}

function blocoAguardando(v, { form, titular }) {
  if (!v.aguardandoOEscritorio.length) return '';
  return `<section class="cx"><h2 style="margin-top:0">Esperando o escritório aceitar</h2>
    ${v.aguardandoOEscritorio.map((p) => `<div class="ve-par"><div>${identidade(p)}<div class="dica">Pedido em ${esc(dataBR(p.pedido_em))} · vale até ${esc(dataBR(p.expira_em))} · ${esc(p.escopos.map(escopo).join('; '))}</div></div>
      ${titular ? `<form method="post" action="/contador/escritorio/${esc(p.id)}/revogar" style="margin:0">${campo(form)}<button class="bt2" type="submit">Cancelar o pedido</button></form>` : ''}</div>`).join('')}</section>`;
}

function blocoConvite({ form, titular, convite, novo, dono, nonce }) {
  const aberto = convite
    ? `<div class="dica" style="margin-top:10px">Há um convite aberto até ${esc(dataBR(convite.expira_em))} (${esc(convite.escopos.map(escopo).join('; '))}). O link só aparece na hora em que é criado; para ver outro, gere um novo (o anterior deixa de valer).
      ${titular ? `<form method="post" action="/contador/escritorio/cancelar-convite" style="margin-top:6px">${campo(form)}<button class="bt2" type="submit">Cancelar o convite</button></form>` : ''}</div>` : '';
  const mostra = novo
    ? `<div class="alerta-f info" style="margin-top:12px"><div style="min-width:0;width:100%"><b>Convite criado — copie agora (ele não aparece de novo)</b>
      <span class="ve-link" id="link-do-convite">${esc(novo.link)}</span>
      <div class="ve-acoes" style="margin-top:8px"><button class="bt" type="button" id="copiar-convite">Copiar o link</button>
        <a class="bt2" href="${esc(novo.mailto)}">Abrir o e-mail já escrito</a></div>
      <div class="dica" style="margin-top:6px">Vale por 7 dias e abre uma vez. O escritório entra com e-mail, senha e código do app, vê o seu CNPJ e aceita. Você acompanha tudo na trilha abaixo.</div>
      <script nonce="${esc(nonce)}">document.getElementById('copiar-convite').addEventListener('click',function(){var t=document.getElementById('link-do-convite').textContent;var b=this;(navigator.clipboard?navigator.clipboard.writeText(t):Promise.reject()).then(function(){b.textContent='Copiado'},function(){var r=document.createRange();r.selectNodeContents(document.getElementById('link-do-convite'));var s=window.getSelection();s.removeAllRanges();s.addRange(r);b.textContent='Selecione e copie (Ctrl+C)'})});</script></div></div>` : '';
  const form1 = titular
    ? `<form method="post" action="/contador/escritorio/convidar" style="margin-top:10px">${campo(form)}
      <label style="display:flex;flex-direction:column;gap:4px;font-size:13px;max-width:360px">E-mail do contador (para o e-mail já escrito; opcional)
        <input name="email" type="email" maxlength="120" value="${esc(dono?.contador_email ?? '')}" autocomplete="off"></label>
      <div class="dica" style="margin-top:8px">O que o escritório poderá fazer:</div>
      ${checkEscopos(['ver', 'pacote'])}${seletorDePrazo(12)}
      <div class="ve-acoes" style="margin-top:8px"><button class="bt" type="submit">Gerar o convite</button></div></form>`
    : '<div class="dica" style="margin-top:8px">Só o titular da conta convida um escritório.</div>';
  return `<section class="cx" id="convite"><h2 style="margin-top:0">Convidar o escritório</h2>
    <div class="dica">Gere um link e mande ao seu contador. Ele só vale depois de o escritório entrar no ambiente do contador e aceitar; nada sai do Zappy Core por conta própria (o e-mail abre no seu programa de e-mail).</div>
    ${mostra}${form1}${aberto}</section>`;
}

function blocoCodigo({ form, titular, achado }) {
  const confirma = achado ? `<div class="alerta-f info" style="margin-top:12px"><div style="min-width:0;width:100%"><b>Pedir acesso a ${esc(achado.nome)}?</b>
    <div style="margin-top:4px">${identidade(achado)}</div>
    <div class="dica" style="margin-top:4px">Confira o CNPJ e o CRC com o seu contador. Isto NÃO abre nada na hora: vira um pedido, e o acesso só vale quando alguém do escritório aceitar (em até 15 dias).</div>
    <form method="post" action="/contador/escritorio" style="margin-top:8px">${campo(form)}<input type="hidden" name="acao" value="conectar"><input type="hidden" name="codigo" value="${esc(achado.codigo)}">
      ${checkEscopos(['ver', 'pacote'])}${seletorDePrazo(12)}
      <div class="ve-acoes" style="margin-top:8px"><button class="bt" type="submit">Enviar o pedido</button><a class="bt2" href="/contador/escritorio#codigo">Agora não</a></div></form></div></div>` : '';
  const procura = titular
    ? `<form method="post" action="/contador/escritorio" style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end">${campo(form)}<input type="hidden" name="acao" value="procurar">
      <label style="display:flex;flex-direction:column;gap:4px;font-size:13px">Código do escritório<input name="codigo" maxlength="12" autocomplete="off" style="text-transform:uppercase;width:160px" required></label>
      <button class="bt2" type="submit">Procurar</button></form>`
    : '<div class="dica" style="margin-top:8px">Só o titular da conta pede acesso por código.</div>';
  return `<section class="cx" id="codigo"><h2 style="margin-top:0">Tenho o código do escritório</h2>
    <div class="dica">Se o seu contador já usa o Zappy Core e passou o código dele, procure aqui. Você confere o nome, o CNPJ e o CRC antes de pedir.</div>${procura}${confirma}</section>`;
}

function blocoTrilha(trilha, resumo) {
  const topoResumo = resumo?.ultimo
    ? `Último acesso: ${esc(resumo.quem ?? 'alguém do escritório')}, ${esc(horaBR(resumo.ultimo))} · ${resumo.noMes} ${resumo.noMes === 1 ? 'acesso' : 'acessos'} neste mês.`
    : 'Ninguém do escritório abriu os números desta empresa ainda.';
  const linhas = trilha.map((t) => `<tr><td>${esc(dataBR(t.dia))}</td><td>${esc(t.usuario_nome ?? '—')}<div class="dica">${esc(t.escritorio)}${t.conferido ? '' : ' (não conferido)'}</div></td>
    <td>${esc(ACAO_DA_TRILHA[t.acao] ?? t.acao)}${t.mes ? ` de ${esc(t.mes)}` : ''}</td><td>${t.vezes}×</td></tr>`).join('');
  return `<section class="cx" id="trilha"><h2 style="margin-top:0">Quem do escritório acessou</h2>
    <div class="dica">${topoResumo} Cada abertura, download e fechamento fica aqui (leituras repetidas no mesmo dia viram uma linha).</div>
    ${trilha.length ? `<div class="ve-rolar"><table class="ve-t"><thead><tr><th>Dia</th><th>Quem</th><th>O quê</th><th>Vezes</th></tr></thead><tbody>${linhas}</tbody></table></div>` : ''}</section>`;
}

function blocoHistorico(v) {
  if (!v.historico.length) return '';
  return `<section class="cx"><h2 style="margin-top:0">Histórico</h2>
    <ul style="padding-left:18px;margin:0">${v.historico.map((h) => `<li>${esc(h.nome)} · ${esc(MOTIVO[h.motivo] ?? 'encerrado')} em ${esc(dataBR(h.revogado_em))}</li>`).join('')}</ul></section>`;
}

/** GET /contador/escritorio. `novo` = { link, mailto } só na resposta que criou o convite. */
export function paginaEscritorioDaEmpresa({ dono, plano, v, convite = null, novo = null, achado = null, trilha = [], resumo = null, form, titular = false, aviso = null, erro = null, nonce = null }) {
  const corpo = `${topo(dono, 'contador', '', plano)}
<style>${ESTILO}</style>
<main class="env" style="display:flex;flex-direction:column;gap:16px">
  <div><a href="/contador">← Contador e impostos</a>
    <h1 style="margin:6px 0 0;font-size:24px">Escritório de contabilidade</h1>
    <div class="dica">Quem do escritório pode ver os números desta empresa. O acesso só existe com a sua aprovação: você escolhe o que liberar e por quanto tempo, pode pausar ou revogar a qualquer hora, e vê aqui tudo o que foi aberto.</div></div>
  ${aviso ? `<div class="tudo-ok" role="status">${esc(aviso)}</div>` : ''}
  ${erro ? `<div class="alerta-f urgente" role="alert">${esc(erro)}</div>` : ''}
  ${blocoAtual(v, { form, titular })}
  ${blocoPedidos(v, { form, titular })}
  ${blocoAguardando(v, { form, titular })}
  ${blocoConvite({ form, titular, convite, novo, dono, nonce })}
  ${blocoCodigo({ form, titular, achado })}
  ${blocoTrilha(trilha, resumo)}
  ${blocoHistorico(v)}
</main>`;
  return moldura(`Escritório de contabilidade · ${dono?.negocio ?? dono?.nome ?? ''}`, corpo, nonce);
}

/** O resumo curto que a tela /contador mostra no lugar do bloco antigo, com o aviso de pedidos. */
/**
 * Os pedidos de documento do escritório, na tela "Contador e impostos" do dono:
 * o que o contador precisa, com o campo para responder. Some quando não há nada.
 */
export function blocoPedidosDoContador({ pedidos = [], form = '', erro = null }) {
  if (!pedidos.length) return '';
  const abertos = pedidos.filter((p) => p.estado === 'aberto' || p.estado === 'respondido');
  const resolvidos = pedidos.filter((p) => p.estado === 'resolvido').slice(0, 5);
  const item = (p) => `<div class="ve-par"><div style="flex:1;min-width:240px"><b>${esc(p.texto)}</b>
      <div class="dica">${esc(p.escritorio)} · ${esc(p.usuario_nome)} · ${esc(horaBR(p.criado_em))}${p.mes ? ` · mês ${esc(p.mes)}` : ''}${p.prazo ? ` · <b>prazo ${esc(dataBR(p.prazo))}</b>` : ''}${p.estado === 'resolvido' ? ' · resolvido' : ''}</div>
      ${p.resposta ? `<div style="font-size:13.5px;margin-top:4px"><span class="dica">Sua resposta:</span> ${esc(p.resposta)}</div>` : ''}
      ${p.estado === 'aberto' || p.estado === 'respondido' ? `<form method="post" action="/contador/pedidos/${esc(p.id)}/responder" style="margin-top:6px;display:flex;gap:8px;flex-wrap:wrap">${campo(form)}
        <input name="resposta" maxlength="2000" required placeholder="Ex.: lancei a nota hoje / essa despesa não tem nota" style="flex:1;min-width:220px;height:38px;border:1px solid var(--borda);border-radius:8px;padding:0 10px">
        <button class="bt2" type="submit">${p.resposta ? 'Trocar a resposta' : 'Responder'}</button></form>` : ''}</div></div>`;
  return `<style>${ESTILO}</style><section class="cx" id="pedidos-contador"><h2 style="margin-top:0">O seu contador pediu ${abertos.length ? `(${abertos.length})` : ''}</h2>
    <div class="dica">Responda aqui; o escritório vê na hora. Se for um documento, lance-o no Zappy (nota de compra, despesa, extrato) e conte o que fez.</div>
    ${erro ? `<div class="alerta-f urgente" role="alert" style="margin-top:8px">${esc(erro)}</div>` : ''}
    ${abertos.map(item).join('')}
    ${resolvidos.length ? `<h3 style="margin:12px 0 4px;font-size:15px">Resolvidos</h3>${resolvidos.map(item).join('')}` : ''}</section>`;
}

export function blocoResumoDoEscritorio({ atual, pedidos = 0 }) {
  const linha = atual
    ? `<div class="link-c" style="margin-top:12px"><span><b>${esc(atual.nome)}</b> · ${atual.estado === 'pausado' ? 'acesso pausado' : 'com acesso'} até ${esc(dataBR(atual.expira_em))} ${atual.conferido ? '' : '· <i>não conferido pelo Zappy Core</i>'}</span></div>`
    : '<div class="dica" style="margin-top:12px">Nenhum escritório vê esta empresa.</div>';
  const aviso = pedidos ? `<div class="alerta-f urgente" style="margin-top:12px" role="alert"><div><b>${pedidos} ${pedidos === 1 ? 'pedido de acesso espera' : 'pedidos de acesso esperam'} a sua resposta.</b> <a href="/contador/escritorio#pedidos">Ver e responder</a></div></div>` : '';
  return `<section class="cx" id="escritorio"><h2>Escritório de contabilidade</h2>
    <div class="dica">O seu contador só vê os números desta empresa depois que você aprova: você escolhe o que liberar, pausa ou revoga quando quiser e vê quem abriu o quê.</div>
    ${aviso}${linha}
    <div style="margin-top:12px"><a class="bt2" href="/contador/escritorio">Gerenciar o escritório</a></div></section>`;
}
