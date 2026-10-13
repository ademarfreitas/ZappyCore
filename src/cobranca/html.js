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
