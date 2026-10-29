/**
 * As telas do CRM (plano +Empresa CRM).
 *
 *   /crm                    Hoje: quem chamar, com a mensagem pronta
 *   /crm/clientes           os clientes por segmento, com filtros (e planilha)
 *   /crm/funil              o quadro de oportunidades e os números do funil
 *   /crm/oportunidades/…    criar, editar, ganhar, perder
 *   /crm/campanhas/…        campanhas pelo WhatsApp do dono, com o retorno
 *   /crm/cashback           a regra do cashback e quem voltou com ele
 *   e os blocos de CRM na ficha do cliente (/clientes/<id>).
 */
import { esc, moldura, topo } from './html.js';
import { SEGMENTOS, ORDEM_SEGMENTOS, ORIGENS } from './crm/metricas.js';
import { ETAPAS, ABERTAS, MOTIVOS_PERDA, rotuloOrigem } from './crm/funil.js';
import { MODELOS } from './crm/acoes.js';
import { JANELA_RETORNO } from './crm/campanhas.js';

const reais = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const reaisCurto = (v) => `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;
const dataBr = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('/') : '—');
const ddmm = (iso) => (iso ? `${String(iso).slice(8, 10)}/${String(iso).slice(5, 7)}` : '—');
const quando = (ts) => new Date(ts).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: '2-digit', hour: '2-digit', minute: '2-digit' });
// o dia de hoje e o de um instante, no horário de Brasília (em UTC, a noite daqui já é amanhã)
const diaLocal = (ts = Date.now()) => new Date(ts).toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
const dias = (n) => `${n} ${n === 1 ? 'dia' : 'dias'}`;
const COR_SEG = { fiel: 'bom', novo: 'bom', ativo: 'neutro', sumindo: 'med', perdido: 'alto', nunca: 'neutro' };
export const seloSegmento = (s) => `<span class="selo ${COR_SEG[s] ?? 'neutro'}">${SEGMENTOS[s]?.ic ?? ''} ${esc(SEGMENTOS[s]?.um ?? s)}</span>`;
const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && v !== '' && v !== false).map(([k, v]) => [k, v === true ? '1' : String(v)])).toString();
const zapBt = (href, rot = 'WhatsApp') => (href ? `<a class="bt3 zapc" href="${esc(href)}" target="_blank" rel="noopener noreferrer">💬 ${esc(rot)}</a>` : '<span class="dica">sem telefone</span>');

export const ESTILO_CRM = `
.crm-nav{display:flex;gap:4px;flex-wrap:wrap;margin:2px 0 14px;border-bottom:1px solid var(--borda)}
.crm-nav a{padding:9px 14px;font-size:13.5px;font-weight:600;color:var(--meio);border-bottom:2px solid transparent;margin-bottom:-1px}
.crm-nav a.on{color:var(--marinho);border-color:var(--menta)}
.crm-nav .n{display:inline-block;min-width:18px;padding:0 5px;margin-left:5px;border-radius:9px;background:var(--barro-fundo);color:var(--barro);font-size:11px;text-align:center}
.segs-crm{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:10px}
.segs-crm a{display:block;background:var(--papel);border:1px solid var(--borda);border-radius:var(--r-g);padding:12px 14px;box-shadow:var(--sombra);color:var(--tinta)}
.segs-crm a.on{border-color:var(--marinho);box-shadow:0 0 0 2px rgba(11,31,58,.12)}
.segs-crm .t{font-size:12px;color:var(--fraco);font-weight:600}
.segs-crm .q{font-size:22px;font-weight:600;margin-top:4px}
.segs-crm .s{font-size:11.5px;color:var(--fraco)}
.acao-l{display:flex;align-items:center;gap:10px;padding:10px 0;border-bottom:1px solid var(--linha)}
.acao-l:last-child{border-bottom:0}
.acao-l .q{flex:1;min-width:0}
.acao-l .nm{font-weight:600;font-size:14px}
.acao-l .ds{font-size:12.5px;color:var(--fraco);margin-top:2px}
.acao-l .ds.atr{color:var(--barro)}
.bt3.zapc{border-color:#BFE3D2;background:#F1FAF6;color:#0B5C42;min-height:34px;padding:0 11px}
.bt3.mini{min-height:32px;padding:0 10px;font-size:12px}
.chips{display:flex;gap:6px;flex-wrap:wrap}
.chip{display:inline-flex;align-items:center;gap:4px;border:1px solid var(--borda);background:#fff;border-radius:999px;padding:3px 10px;font-size:12px;color:var(--tinta)}
.chip.auto{background:#F1F4F9;color:var(--meio)}
.chip button{border:0;background:none;color:var(--fraco);cursor:pointer;font-size:13px;padding:0 0 0 2px;line-height:1}
.crm-g{display:grid;grid-template-columns:minmax(0,1.4fr) minmax(0,1fr);gap:16px;align-items:start;margin-top:16px}
.crm-g .cx h2{margin:0 0 10px}
.mini-k{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:12px}
.mini-k div{background:#F7F9FC;border:1px solid var(--linha);border-radius:10px;padding:10px 12px}
.mini-k small{display:block;font-size:10.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:var(--fraco)}
.mini-k b{display:block;font-size:16px;margin-top:4px}
.mini-k span{display:block;font-size:11.5px;color:var(--fraco);margin-top:2px}
.tl{list-style:none;margin:0;padding:0}
.tl li{display:flex;gap:10px;padding:9px 0;border-bottom:1px solid var(--linha);font-size:13px}
.tl li:last-child{border-bottom:0}
.tl .ic{width:26px;height:26px;border-radius:50%;background:#F1F4F9;display:grid;place-items:center;flex:none;font-size:13px}
.tl .q{flex:1;min-width:0}
.tl .w{font-size:11.5px;color:var(--fraco)}
.tl .tx{white-space:pre-wrap;color:var(--meio);margin-top:2px}
.campo-c{display:flex;flex-direction:column;gap:4px;font-size:12.5px;font-weight:600;color:var(--meio)}
.campo-c input,.campo-c select,.campo-c textarea{font:inherit;font-weight:400;font-size:14px;padding:9px 11px;border:1px solid var(--borda);border-radius:9px;background:#fff;color:var(--tinta);min-width:0}
.campo-c textarea{min-height:110px;resize:vertical}
.campo-c .err{color:var(--barro);font-weight:500}
.form-g{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.form-g .todo{grid-column:1/-1}
.linha-f{display:flex;gap:8px;align-items:flex-end;flex-wrap:wrap}
.kanban{display:grid;grid-template-columns:repeat(6,minmax(210px,1fr));gap:12px;overflow-x:auto;padding-bottom:8px;margin-top:14px}
.col{background:#F4F6FA;border:1px solid var(--borda);border-radius:var(--r-g);padding:10px;min-height:160px}
.col.sobre{outline:2px dashed var(--menta);outline-offset:-4px}
.col h3{margin:0 0 2px;font-size:13px;display:flex;justify-content:space-between}
.col .tot{font-size:11.5px;color:var(--fraco);margin-bottom:8px}
.card-op{background:#fff;border:1px solid var(--borda);border-radius:10px;padding:10px 11px;margin-bottom:8px;box-shadow:var(--sombra);cursor:grab}
.card-op .t{font-weight:600;font-size:13px}
.card-op .c{font-size:12.5px;color:var(--meio)}
.card-op .v{font-size:13px;font-weight:600;margin-top:4px}
.card-op .p{font-size:11.5px;color:var(--fraco);margin-top:4px}
.card-op .p.atr{color:var(--barro);font-weight:600}
.card-op form{display:flex;gap:4px;margin-top:6px}
.card-op select{font:inherit;font-size:11.5px;padding:3px 4px;border:1px solid var(--borda);border-radius:6px;flex:1;min-width:0}
.barra-m{display:flex;align-items:center;gap:8px;font-size:12.5px;margin:5px 0}
.barra-m span:first-child{width:130px;flex:none;color:var(--meio)}
.barra-m i{height:9px;border-radius:5px;background:var(--marinho-3,#7D8DA6);display:block}
.ok-msg{background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px;margin-bottom:12px}
.err-msg{background:#FDF1EB;border:1px solid #F2D2C2;color:#A8380A;border-radius:9px;padding:10px 14px;font-size:13.5px;margin-bottom:12px}
.teaser{display:flex;gap:16px;align-items:center;justify-content:space-between;flex-wrap:wrap;background:linear-gradient(120deg,#0B1F3A,#18365F);color:#fff;border-radius:var(--r-g);padding:16px 20px;margin-top:16px}
.teaser b{font-size:15px}.teaser span{display:block;font-size:13px;color:rgba(255,255,255,.78);margin-top:3px}
.teaser a{background:#3DDC97;color:#0B1F3A;font-weight:700;border-radius:9px;padding:9px 14px;font-size:13px;white-space:nowrap}
@media(max-width:1000px){.segs-crm{grid-template-columns:repeat(3,minmax(0,1fr))}.crm-g{grid-template-columns:1fr}.mini-k{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:620px){.segs-crm{grid-template-columns:repeat(2,minmax(0,1fr))}.form-g{grid-template-columns:1fr}.kanban{grid-template-columns:repeat(6,82vw)}}
`;

function nav(ativo, { hoje = null } = {}) {
  const l = (k, href, rot, n = null) => `<a href="${href}"${ativo === k ? ' class="on" aria-current="page"' : ''}>${rot}${n ? `<span class="n">${n}</span>` : ''}</a>`;
  return `<nav class="crm-nav" aria-label="CRM">${l('hoje', '/crm', 'Hoje', hoje)}${l('clientes', '/crm/clientes', 'Clientes')}${l('funil', '/crm/funil', 'Funil de vendas')}${l('campanhas', '/crm/campanhas', 'Campanhas')}${l('cashback', '/crm/cashback', 'Cashback')}</nav>`;
}
const pagina = (dono, plano, titulo, corpo, nonce, script = '') => moldura(titulo, `${topo(dono, 'crm', '', plano)}<style>${ESTILO_CRM}</style><main class="env">${corpo}</main>`, nonce, script);
const kpi = (rot, val, sub = '') => `<div class="kpi"><div class="rot">${rot}</div><div class="val">${val}</div>${sub ? `<div class="sub">${sub}</div>` : ''}</div>`;

// ================================================================ /crm (hoje)

export function paginaCrmHoje({ dono, plano, nonce, medidas, acoes, funil, contagem, form, podeEditar, bonus = null, aviso = null, erro = null }) {
  const c = medidas.clientes;
  const compradores = c.filter((x) => x.compras > 0);
  const lista = (titulo, dica, itens, linha, vazio = null) => (itens.length || vazio ? `<section class="cx" style="margin-top:16px"><h2 style="margin:0">${titulo}</h2><div class="dica" style="margin-bottom:6px">${dica}</div>
    ${itens.length ? itens.map(linha).join('') : `<div class="vazio">${vazio}</div>`}</section>` : '');
  const ficha = (id) => `<a class="bt3 mini" href="/clientes/${esc(id)}">Ficha</a>`;
  // bônus de volta: põe o crédito e abre o WhatsApp com o aviso (o próprio botão é o envio)
  const darBonus = (x) => (bonus && podeEditar && x.telefone && !x.cashback ? `<form method="post" action="/crm/clientes/${esc(x.id)}/bonus" target="_blank" style="display:inline"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="volta" value="/crm"><button class="bt3 mini" type="submit" title="Põe ${esc(reais(bonus))} de crédito e abre o seu WhatsApp com o aviso">🎁 Dar ${esc(reaisCurto(bonus))} e avisar</button></form>` : '');
  const saldoCb = (x) => (x.cashback ? ` · <b>🎁 tem ${reais(x.cashback.saldo)} de cashback até ${ddmm(x.cashback.validade)}</b>` : '');
  const semAceite = (x) => (x.ofertas ? '' : ' <span class="dica">· não marcou que aceita ofertas</span>');
  const feito = (id) => (podeEditar ? `<form method="post" action="/crm/clientes/${esc(id)}/feito" style="display:inline"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="volta" value="/crm"><button class="bt3 mini" type="submit" title="Tira da lista de hoje">✓ Feito</button></form>` : '');

  const corpo = `
  <div class="secao" style="margin-top:0"><div><h1>CRM</h1><div class="dica">Quem chamar hoje, com a mensagem pronta — calculado das suas vendas, sem digitar nada.</div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">${podeEditar ? '<a class="bt" href="/crm/oportunidades/nova">+ Oportunidade</a><a class="bt2" href="/crm/campanhas/nova">+ Campanha</a>' : ''}</div></div>
  ${nav('hoje', { hoje: acoes.total || null })}
  ${aviso ? `<div class="ok-msg">${esc(aviso)}</div>` : ''}${erro ? `<div class="err-msg">${esc(erro)}</div>` : ''}
  <div class="kpis">
    ${kpi('Clientes que compram', `${compradores.length}`, `de ${c.length} cadastrados · ritmo típico: a cada ${dias(medidas.ritmoLoja)}`)}
    ${kpi('Sumindo', `${contagem.sumindo ?? 0}`, `${reaisCurto(c.filter((x) => x.segmento === 'sumindo').reduce((s, x) => s + x.ticket, 0))} em ticket médio em risco`)}
    ${kpi('No funil', reaisCurto(funil.valorAberto), `${funil.abertas} ${funil.abertas === 1 ? 'oportunidade' : 'oportunidades'} · previsão ${reaisCurto(funil.previsto)}`)}
    ${kpi('Conversão (90 dias)', funil.conversao === null ? '—' : `${funil.conversao}%`, `${funil.ganhas} ganhas · ${funil.perdidas} perdidas`)}
  </div>
  <div class="segs-crm" style="margin-top:14px">${ORDEM_SEGMENTOS.map((s) => `<a href="/crm/clientes?segmento=${s}"><div class="t">${SEGMENTOS[s].ic} ${esc(SEGMENTOS[s].rotulo)}</div><div class="q">${contagem[s] ?? 0}</div><div class="s">${esc(SEGMENTOS[s].acao)}</div></a>`).join('')}</div>

  ${!acoes.total ? '<section class="cx" style="margin-top:16px"><h2 style="margin:0">Tudo em dia ✅</h2><div class="vazio">Ninguém para chamar agora. Marque um próximo passo na ficha de um cliente ou crie uma oportunidade — eles aparecem aqui no dia.</div></section>' : ''}

  ${lista('📌 Contatos marcados', 'O próximo passo que você marcou na ficha do cliente.', acoes.contatos, (x) => `<div class="acao-l"><div class="q"><div class="nm"><a href="/clientes/${esc(x.id)}">${esc(x.nome)}</a></div><div class="ds${x.atrasado ? ' atr' : ''}">${x.atrasado ? `atrasado desde ${ddmm(x.quando)}` : 'hoje'}${x.passo ? ` · ${esc(x.passo)}` : ''}</div></div>${zapBt(x.zap)}${feito(x.id)}</div>`)}
  ${lista('🎯 Oportunidades esperando você', 'Próxima ação vencida, ou parada há mais de 5 dias sem próxima ação.', acoes.oportunidades, (o) => `<div class="acao-l"><div class="q"><div class="nm"><a href="/crm/oportunidades/${esc(o.id)}">${esc(o.titulo)}</a> · ${esc(o.nome)}</div><div class="ds${o.atrasada ? ' atr' : ''}">${esc(ETAPAS[o.etapa].rotulo)} · ${reais(o.valor)}${o.proxima_acao ? ` · ${esc(o.proxima_acao)}` : ' · sem próxima ação'}${o.proxima_data ? ` (${ddmm(o.proxima_data)})` : ''}</div></div>${zapBt(o.zap)}<a class="bt3 mini" href="/crm/oportunidades/${esc(o.id)}">Abrir</a></div>`)}
  ${lista('📦 Chegou mercadoria', 'Entrou estoque de um produto que estes clientes costumam comprar.', acoes.chegou, (p) => `<div style="padding:8px 0;border-bottom:1px solid var(--linha)"><div class="nm" style="font-weight:600">${esc(p.produto)} <span class="dica">· chegou ${ddmm(p.dia)} · ${p.clientes.length} ${p.clientes.length === 1 ? 'cliente compra' : 'clientes compram'}</span></div>
      ${p.clientes.map((x) => `<div class="acao-l"><div class="q"><div class="nm">${esc(x.nome)}</div><div class="ds">${seloSegmento(x.segmento)} ${x.ofertas ? '' : '<span class="dica">· não marcou que aceita ofertas: só avise se ele pediu</span>'}</div></div>${zapBt(x.zap, 'Avisar')}${ficha(x.id)}</div>`).join('')}</div>`)}
  ${lista('🎂 Aniversários (7 dias)', 'Uma mensagem no dia vale mais que um desconto.', acoes.aniversarios, (x) => `<div class="acao-l"><div class="q"><div class="nm">${esc(x.nome)}</div><div class="ds">${x.em === 0 ? '<b>é hoje!</b>' : x.em === 1 ? 'amanhã' : `em ${dias(x.em)}`}</div></div>${zapBt(x.zap, 'Parabéns')}${ficha(x.id)}</div>`)}
  ${lista('⏰ Sumindo — os que mais compram primeiro', `Passaram do ritmo de compra de cada um.${bonus ? ' Quem tem cashback recebe o lembrete do saldo; quem não tem pode ganhar o bônus de volta.' : ''}`, acoes.sumindo, (x) => `<div class="acao-l"><div class="q"><div class="nm">${esc(x.nome)}</div><div class="ds">sem comprar há ${dias(x.parado)}${x.ritmo ? ` · costuma voltar a cada ${dias(x.ritmo)}` : ''} · já comprou ${reais(x.total)}${saldoCb(x)}${bonus && !x.cashback ? semAceite(x) : ''}</div></div>${darBonus(x)}${zapBt(x.zap)}${ficha(x.id)}</div>`)}
  ${lista('💔 Reconquistar — clientes perdidos que compravam bem', bonus ? 'Pararam há bem mais tempo que o normal deles. Um crédito para voltar costuma funcionar melhor que desconto.' : 'Pararam há bem mais tempo que o normal deles. Ligue o cashback (aba Cashback) para dar um bônus de volta com um clique.', acoes.perdidos ?? [], (x) => `<div class="acao-l"><div class="q"><div class="nm">${esc(x.nome)}</div><div class="ds">sem comprar há ${dias(x.parado)} · já comprou ${reais(x.total)} em ${x.compras ?? '?'} compras${saldoCb(x)}${bonus && !x.cashback ? semAceite(x) : ''}</div></div>${darBonus(x)}${zapBt(x.zap)}${ficha(x.id)}</div>`)}
  ${lista('⌛ Cashback vencendo (7 dias)', 'O crédito parado é venda que não aconteceu: lembre o cliente de usar.', acoes.vencendo ?? [], (x) => `<div class="acao-l"><div class="q"><div class="nm">${esc(x.nome)}</div><div class="ds">${reais(x.saldo)} vencem em ${ddmm(x.validade)}</div></div>${zapBt(x.zap, 'Lembrar')}${ficha(x.id)}</div>`)}
  ${lista('📄 Orçamentos perto de vencer', 'Enviados e ainda sem resposta.', acoes.orcamentos, (p) => `<div class="acao-l"><div class="q"><div class="nm">Orçamento nº ${p.numero} · ${esc(p.nome)}</div><div class="ds${p.vencido ? ' atr' : ''}">${reais(p.total)} · ${p.vencido ? 'venceu' : 'vence'} ${ddmm(p.validade)}</div></div>${zapBt(p.zap)}<a class="bt3 mini" href="/orcamentos/${esc(p.id)}">Abrir</a></div>`)}
  ${lista('🌱 Pós-venda dos clientes novos', 'Primeira compra há poucos dias: pergunte se deu tudo certo.', acoes.novos, (x) => `<div class="acao-l"><div class="q"><div class="nm">${esc(x.nome)}</div><div class="ds">1ª compra há ${dias(x.parado)} · ${reais(x.total)}</div></div>${zapBt(x.zap)}${ficha(x.id)}</div>`)}
  <p class="dica" style="margin-top:14px">O botão 💬 abre o <b>seu</b> WhatsApp com a mensagem pronta — você revisa e envia. Nada sai sozinho.</p>`;
  return pagina(dono, plano, 'CRM', corpo, nonce);
}

// ================================================================ /crm/cashback

export function paginaCashback({ dono, plano, nonce, cfg, resumo, form, podeMudar, aviso = null, erro = null }) {
  const r = resumo;
  const taxa = r.volta.ganharam ? Math.round((r.volta.voltaram / r.volta.ganharam) * 100) : null;
  const num = (v) => String(v).replace('.', ',');
  const dis = podeMudar ? '' : ' disabled';
  const corpo = `
  <div class="secao" style="margin-top:0"><div><h1>Cashback</h1><div class="dica">Cada compra com o cliente identificado devolve um pouco em crédito para a próxima. O crédito é usado no caixa como um vale (o PDV já preenche o código quando você escolhe o cliente). Quem está sumindo pode ganhar um bônus de volta, com o aviso pronto no seu WhatsApp.</div></div></div>
  ${nav('cashback')}
  ${aviso ? `<div class="ok-msg">${esc(aviso)}</div>` : ''}${erro ? `<div class="err-msg">${esc(erro)}</div>` : ''}
  <div class="kpis">
    ${kpi('Crédito dado (90 dias)', reais(r.creditado + r.bonus), `${reais(r.creditado)} em compras · ${reais(r.bonus)} em ${r.bonus_n} ${r.bonus_n === 1 ? 'bônus' : 'bônus'} de volta`)}
    ${kpi('Usado em compras', reais(r.usado), `${r.vendas} ${r.vendas === 1 ? 'venda' : 'vendas'} somando ${reais(r.vendido)}`)}
    ${kpi('Em aberto', reais(r.aberto.saldo), `${r.aberto.clientes} ${r.aberto.clientes === 1 ? 'cliente' : 'clientes'} · ${reais(r.aberto.vencendo)} vencem em 7 dias`)}
    ${kpi('Voltaram com o bônus', taxa === null ? '—' : `${taxa}%`, r.volta.ganharam ? `${r.volta.voltaram} de ${r.volta.ganharam} compraram em 30 dias · ${reais(r.volta.vendido)}` : 'dê o bônus em CRM → Hoje')}
  </div>
  <section class="cx" style="margin-top:16px"><h2 style="margin:0 0 4px">A regra</h2>
    <div class="dica" style="margin-bottom:10px">Ganha cashback o que foi pago na hora (dinheiro, Pix, cartão). O que foi pago com vale ou na caderneta não conta. Venda cancelada ou devolvida tira o cashback que deu.${podeMudar ? '' : ' <b>Só quem cuida da empresa muda a regra.</b>'}</div>
    <form method="post" action="/crm/cashback" class="form-g"><input type="hidden" name="form" value="${esc(form)}">
      <label class="todo" style="display:flex;gap:8px;align-items:center;font-size:14px"><input type="checkbox" name="ligado" value="1"${cfg.ligado ? ' checked' : ''}${dis}> <b>Dar cashback nas vendas com cliente</b></label>
      <label class="campo-c">Cashback (% da compra)<input name="pct" inputmode="decimal" value="${esc(num(cfg.pct))}" required${dis}></label>
      <label class="campo-c">Vale por (dias)<input name="validade" type="number" min="7" max="365" value="${cfg.validade}" required${dis}></label>
      <label class="campo-c">Compra mínima (R$)<input name="minimo" inputmode="decimal" value="${esc(num(cfg.minimo))}"${dis}></label>
      <span></span>
      <label class="campo-c">Bônus de volta (R$)<input name="bonus" inputmode="decimal" value="${esc(num(cfg.bonus))}"${dis}><span class="dica" style="font-weight:400">O crédito que você dá a quem está sumindo (zero desliga o botão). Um por cliente a cada 60 dias.</span></label>
      <label class="campo-c">O bônus vale por (dias)<input name="bonusValidade" type="number" min="3" max="90" value="${cfg.bonusValidade}"${dis}><span class="dica" style="font-weight:400">Curto, para dar pressa de voltar.</span></label>
      ${podeMudar ? '<div class="todo"><button class="bt" type="submit">Salvar</button></div>' : ''}
    </form></section>
  <p class="dica" style="margin-top:14px">Exemplo: com ${num(cfg.pct)}%, uma compra de R$ 200,00 dá ${reais(200 * cfg.pct / 100)} de crédito, que vale por ${cfg.validade} dias.</p>`;
  return pagina(dono, plano, 'Cashback', corpo, nonce);
}

// ================================================================ /crm/clientes

export function paginaCrmClientes({ dono, plano, nonce, linhas, filtro, contagem, etiquetas, produtos, total, podeEditar, podePlanilha }) {
  const sel = (nome, opcoes, atual, vazio) => `<select name="${nome}"><option value="">${vazio}</option>${opcoes.map(([v, r]) => `<option value="${esc(v)}"${String(atual ?? '') === String(v) ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select>`;
  const marca = (nome, rot) => `<label style="display:inline-flex;gap:5px;align-items:center;font-size:13px;font-weight:500"><input type="checkbox" name="${nome}" value="1"${filtro[nome] ? ' checked' : ''}> ${rot}</label>`;
  const params = qs(filtro);
  const corpo = `
  <div class="secao" style="margin-top:0"><div><h1>Clientes por segmento</h1><div class="dica">Cada filtro vira uma lista de ação. Segmentos recalculados a cada abertura, pelo ritmo de compra de cada cliente.</div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">${podePlanilha ? `<a class="bt2" href="/crm/clientes.csv${params ? `?${params}` : ''}">Baixar planilha</a>` : ''}${podeEditar ? `<a class="bt" href="/crm/campanhas/nova${params ? `?${params}` : ''}">Campanha para este grupo</a>` : ''}</div></div>
  ${nav('clientes')}
  <div class="segs-crm">${ORDEM_SEGMENTOS.map((s) => `<a href="/crm/clientes?${qs({ ...filtro, segmento: filtro.segmento === s ? null : s })}"${filtro.segmento === s ? ' class="on"' : ''}><div class="t">${SEGMENTOS[s].ic} ${esc(SEGMENTOS[s].rotulo)}</div><div class="q">${contagem[s] ?? 0}</div></a>`).join('')}</div>
  <form class="cx" method="get" action="/crm/clientes" style="margin-top:14px;padding:14px 16px">
    ${filtro.segmento ? `<input type="hidden" name="segmento" value="${esc(filtro.segmento)}">` : ''}
    <div class="linha-f">
      <label class="campo-c">Etiqueta ${sel('etiqueta', etiquetas.map((e) => [e.etiqueta, `${e.etiqueta} (${e.n})`]), filtro.etiqueta, 'todas')}</label>
      <label class="campo-c">Comprou o produto ${sel('produto', produtos.map((p) => [p.id, p.nome]), filtro.produto, 'qualquer um')}</label>
      <label class="campo-c">Cidade <input name="cidade" value="${esc(filtro.cidade ?? '')}" placeholder="todas" style="width:150px"></label>
      <div style="display:flex;gap:12px;flex-wrap:wrap;padding-bottom:9px">${marca('maiores', 'os que mais compram')}${marca('aniversario', 'aniversário em 30 dias')}${marca('deve', 'devem')}${marca('ofertas', 'aceitam ofertas')}</div>
      <button class="bt2" type="submit">Filtrar</button>${params ? '<a class="bt2" href="/crm/clientes">Limpar</a>' : ''}
    </div>
  </form>
  <div class="cx tab" style="margin-top:14px"><div class="dica" style="margin-bottom:8px">${linhas.length} de ${total} clientes${linhas.length > 300 ? ' — mostrando os 300 que mais compraram' : ''}</div>
    <table class="rel"><thead><tr><th>Cliente</th><th>Segmento</th><th class="d">Compras</th><th class="d">Total</th><th class="d">Ticket</th><th>Última</th><th>Volta a cada</th><th>Próxima esperada</th><th>Etiquetas</th></tr></thead>
    <tbody>${linhas.slice(0, 300).map((c) => `<tr>
      <td data-r="Cliente"><a href="/clientes/${esc(c.id)}"><b>${esc(c.nome)}</b></a>${c.maior ? ' <span title="Entre os 20% que mais compram">💰</span>' : ''}${c.aniversarioEm !== null && c.aniversarioEm <= 7 ? ' <span title="Aniversário">🎂</span>' : ''}${c.deve > 0 ? ` <span class="selo med" title="Em aberto">deve ${reaisCurto(c.deve)}</span>` : ''}</td>
      <td data-r="Segmento">${seloSegmento(c.segmento)}</td>
      <td data-r="Compras" class="d">${c.compras}</td><td data-r="Total" class="d"><span class="n">${reais(c.total)}</span></td><td data-r="Ticket" class="d">${c.compras ? reais(c.ticket) : '—'}</td>
      <td data-r="Última">${c.ultima ? `${dataBr(c.ultima)}<div class="dica">há ${dias(c.parado)}</div>` : '—'}</td>
      <td data-r="Volta a cada">${c.ritmo ? dias(c.ritmo) : '<span class="cinza">—</span>'}</td>
      <td data-r="Próxima">${c.proxima ? `${dataBr(c.proxima)}${c.atraso ? `<div class="barro" style="font-size:12px">${dias(c.atraso)} de atraso</div>` : ''}` : '—'}</td>
      <td data-r="Etiquetas"><div class="chips">${(c.etiquetas ?? []).map((e) => `<span class="chip">${esc(e)}</span>`).join('')}</div></td>
    </tr>`).join('') || '<tr><td colspan="9" class="vazio">Nenhum cliente neste filtro.</td></tr>'}</tbody></table></div>`;
  return pagina(dono, plano, 'Clientes · CRM', corpo, nonce);
}

// ================================================================ ficha do cliente

const IC_TL = { venda: '🛒', pagamento: '💵', orcamento: '📄', devolucao: '↩️', cobranca: '📨', campanha: '📣', oportunidade: '🎯', nota: '📝' };

/** O CRM dentro da ficha do cliente. Sem o plano, a vitrine. */
export function blocoCrmDaFicha(d) {
  if (!d) return '';
  if (d.trancado) {
    return `<style>${ESTILO_CRM}</style><div class="teaser"><div><b>📊 Veja o que ${esc(d.nome)} mais compra e quando deve voltar</b>
      <span>Ritmo de compra, interesses, linha do tempo, próximo contato e funil de vendas — no ${esc(d.plano)}.</span></div><a href="/planos">Conhecer o CRM</a></div>`;
  }
  const { cliente: c, perfil, notas, oportunidades, form, podeEditar, etiquetasDaCasa, erro, aviso } = d;
  const hid = `<input type="hidden" name="form" value="${esc(form)}">`;
  const autos = perfil.categorias.filter((x) => !(c.etiquetas ?? []).includes(String(x).toLowerCase()));
  const sugeridas = etiquetasDaCasa.map((e) => e.etiqueta).filter((e) => !(c.etiquetas ?? []).includes(e)).slice(0, 8);
  const aniv = c.aniversario ? `${ddmm(c.aniversario)}${c.aniversarioEm === 0 ? ' · <b>hoje! 🎂</b>' : c.aniversarioEm <= 7 ? ` · em ${dias(c.aniversarioEm)} 🎂` : ''}` : '—';
  return `<style>${ESTILO_CRM}</style>
  ${erro ? `<div class="err-msg" style="margin-top:14px">${esc(erro)}</div>` : ''}${aviso ? `<div class="ok-msg" style="margin-top:14px">${esc(aviso)}</div>` : ''}
  <div class="crm-g">
    <div>
      <section class="cx">
        <div style="display:flex;justify-content:space-between;gap:10px;flex-wrap:wrap;align-items:center;margin-bottom:10px"><h2 style="margin:0">Relacionamento</h2>${seloSegmento(c.segmento)}</div>
        <div class="mini-k">
          <div><small>Volta a cada</small><b>${c.ritmo ? dias(c.ritmo) : '—'}</b><span>${c.ritmo ? 'pelo histórico dele' : c.compras ? 'comprou 1 vez' : 'sem compras'}</span></div>
          <div><small>Próxima compra</small><b>${c.proxima ? ddmm(c.proxima) : '—'}</b><span class="${c.atraso ? 'barro' : ''}">${c.atraso ? `${dias(c.atraso)} de atraso` : c.proxima ? 'esperada' : ''}</span></div>
          <div><small>Sem comprar há</small><b>${c.parado === null ? '—' : dias(c.parado)}</b><span>${c.ultima ? `última ${dataBr(c.ultima)}` : ''}</span></div>
          <div><small>Aniversário</small><b>${aniv}</b><span>${c.origem ? `veio por ${esc(ORIGENS[c.origem] ?? c.origem)}` : ''}</span></div>
        </div>
        <div class="dica">${SEGMENTOS[c.segmento]?.ic ?? ''} ${esc(SEGMENTOS[c.segmento]?.acao ?? '')} ${c.maior ? '· 💰 Está entre os 20% que mais compram.' : ''} ${c.ofertas ? '· ✅ Aceita receber ofertas.' : '· Não marcou que aceita ofertas.'}</div>
      </section>

      <section class="cx" style="margin-top:16px"><h2>O que compra</h2>
        ${perfil.itens.length ? `<table class="rel"><thead><tr><th>Produto / serviço</th><th class="d">Vezes</th><th class="d">Qtd.</th><th class="d">Total</th><th>Última</th></tr></thead><tbody>
          ${perfil.itens.map((i) => `<tr><td data-r="Item">${esc(i.nome)}</td><td data-r="Vezes" class="d">${i.vezes}</td><td data-r="Qtd." class="d">${String(Math.round(i.quantidade * 1000) / 1000).replace('.', ',')}</td><td data-r="Total" class="d">${reais(i.total)}</td><td data-r="Última">${dataBr(i.ultima)}</td></tr>`).join('')}</tbody></table>` : '<div class="vazio">Ainda sem compras registradas.</div>'}
        <div class="mini-k" style="margin:12px 0 0">
          <div><small>Paga com</small><b>${esc(perfil.formas[0]?.rotulo ?? '—')}</b><span>${perfil.formas.slice(1).map((f) => esc(f.rotulo)).join(', ')}</span></div>
          <div><small>Compra mais</small><b>${perfil.diaPreferido ? `${esc(perfil.diaPreferido)}` : '—'}</b><span>dia da semana</span></div>
          <div><small>Por onde</small><b style="font-size:14px">${esc(perfil.canais[0]?.canal ?? '—')}</b><span>${perfil.canais.slice(1).map((x) => esc(x.canal)).join(', ')}</span></div>
          <div><small>Ticket médio</small><b>${c.compras ? reais(c.ticket) : '—'}</b><span>${c.compras} ${c.compras === 1 ? 'compra' : 'compras'}</span></div>
        </div>
        ${perfil.sugestoes.length ? `<div style="margin-top:12px;font-size:13px"><b>💡 Para oferecer:</b> quem compra o que ${esc(c.nome.split(' ')[0])} compra também leva ${perfil.sugestoes.map((s) => `<b>${esc(s.nome)}</b> <span class="dica">(${s.clientes} clientes)</span>`).join(', ')}.</div>` : ''}
      </section>

      <section class="cx" style="margin-top:16px"><h2>Linha do tempo</h2>
        ${podeEditar ? `<form method="post" action="/crm/clientes/${esc(c.id)}/nota" style="display:flex;gap:8px;margin-bottom:10px">${hid}<input name="texto" maxlength="1000" placeholder="Anotar: ligou, pediu o tamanho G, prefere entrega…" style="flex:1;min-width:0;font:inherit;padding:9px 11px;border:1px solid var(--borda);border-radius:9px" required><button class="bt3" type="submit">Anotar</button></form>` : ''}
        <ul class="tl">${notas.length ? notas.map((n) => `<li><span class="ic">${IC_TL[n.tipo] ?? '•'}</span><div class="q"><div>${n.link ? `<a href="${esc(n.link)}">${esc(n.titulo)}</a>` : `<b>${esc(n.titulo)}</b>`}${n.valor !== null && n.valor !== undefined ? ` · ${reais(n.valor)}` : ''}</div>${n.texto ? `<div class="tx">${esc(n.texto)}</div>` : ''}<div class="w">${quando(n.quando)}</div></div>
          ${n.tipo === 'nota' && podeEditar ? `<form method="post" action="/crm/clientes/${esc(c.id)}/nota/${esc(n.id)}/apagar">${hid}<button class="bt3 mini" type="submit" title="Apagar anotação" aria-label="Apagar anotação">×</button></form>` : ''}</li>`).join('') : '<li class="vazio">Nada ainda.</li>'}</ul>
      </section>
    </div>

    <div>
      <section class="cx"><h2>Próximo passo</h2>
        ${c.proximo_contato ? `<div style="font-size:14px;margin-bottom:10px"><b>${dataBr(c.proximo_contato)}</b> · ${esc(c.proximo_passo ?? 'falar com o cliente')}</div>` : '<div class="dica" style="margin-bottom:10px">Nada marcado. O que você marcar aparece no dia em CRM → Hoje.</div>'}
        ${podeEditar ? `<form method="post" action="/crm/clientes/${esc(c.id)}/proximo" class="form-g">${hid}
          <label class="campo-c">Quando<input type="date" name="data" value="${esc(c.proximo_contato ?? '')}" required></label>
          <label class="campo-c">O quê<input name="passo" maxlength="200" value="${esc(c.proximo_passo ?? '')}" placeholder="ex.: mostrar a coleção nova"></label>
          <div class="todo"><button class="bt3" type="submit">Marcar</button></div></form>
          ${c.proximo_contato ? `<form method="post" action="/crm/clientes/${esc(c.id)}/feito" style="margin-top:8px">${hid}<button class="bt3" type="submit">✓ Feito — tirar da lista</button></form>` : ''}` : ''}
      </section>

      <section class="cx" style="margin-top:16px"><h2>Interesses</h2>
        <div class="chips" style="margin-bottom:8px">${(c.etiquetas ?? []).map((e) => `<span class="chip">${esc(e)}${podeEditar ? `<form method="post" action="/crm/clientes/${esc(c.id)}/etiqueta" style="display:inline">${hid}<input type="hidden" name="acao" value="tirar"><input type="hidden" name="etiqueta" value="${esc(e)}"><button type="submit" aria-label="Tirar ${esc(e)}">×</button></form>` : ''}</span>`).join('')}
          ${autos.map((x) => `<span class="chip auto" title="Automática: categoria que ele compra">${esc(x)}</span>`).join('')}
          ${!(c.etiquetas ?? []).length && !autos.length ? '<span class="dica">Sem etiquetas.</span>' : ''}</div>
        ${podeEditar ? `<form method="post" action="/crm/clientes/${esc(c.id)}/etiqueta" style="display:flex;gap:8px">${hid}<input type="hidden" name="acao" value="por"><input name="etiqueta" list="etq-sug" maxlength="30" placeholder="ex.: noiva, revenda, prefere entrega" style="flex:1;min-width:0;font:inherit;padding:8px 10px;border:1px solid var(--borda);border-radius:9px" required><button class="bt3" type="submit">Pôr</button></form>
          <datalist id="etq-sug">${sugeridas.map((e) => `<option value="${esc(e)}">`).join('')}</datalist>
          <div class="dica" style="margin-top:6px">As cinzas são automáticas (categorias que ele compra). Não use etiqueta de saúde, religião ou política (LGPD).</div>` : ''}
      </section>

      <section class="cx" style="margin-top:16px"><div style="display:flex;justify-content:space-between;align-items:center;gap:8px"><h2 style="margin:0">Oportunidades</h2>${podeEditar ? `<a class="bt3 mini" href="/crm/oportunidades/nova?cliente=${esc(c.id)}">+ Nova</a>` : ''}</div>
        ${oportunidades.length ? oportunidades.map((o) => `<div class="acao-l"><div class="q"><div class="nm"><a href="/crm/oportunidades/${esc(o.id)}">${esc(o.titulo)}</a></div><div class="ds">${esc(ETAPAS[o.etapa].rotulo)} · ${reais(o.valor)}</div></div></div>`).join('') : '<div class="dica" style="margin-top:8px">Nenhuma.</div>'}
      </section>

      ${podeEditar ? `<form class="cx" method="post" action="/crm/clientes/${esc(c.id)}/relacionamento" style="margin-top:16px">${hid}<h2>Dados de relacionamento</h2>
        <div class="form-g">
          <label class="campo-c">Aniversário<input type="date" name="aniversario" value="${esc(c.aniversario ?? '')}"></label>
          <label class="campo-c">Como chegou<select name="origem"><option value="">—</option>${Object.entries(ORIGENS).map(([k, r]) => `<option value="${k}"${c.origem === k ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select></label>
          <label class="todo" style="display:flex;gap:8px;align-items:flex-start;font-size:13px"><input type="checkbox" name="ofertas" value="1"${c.ofertas ? ' checked' : ''} style="margin-top:3px"><span><b>Aceita receber ofertas pelo WhatsApp</b><br><span class="dica">Marque só se o cliente disse que sim. Campanhas de oferta vão apenas para quem aceitou (LGPD).${c.ofertas_aceite_em ? ` Aceite em ${quando(c.ofertas_aceite_em)}.` : ''}</span></span></label>
          <input type="hidden" name="proximo_contato" value="${esc(c.proximo_contato ?? '')}"><input type="hidden" name="proximo_passo" value="${esc(c.proximo_passo ?? '')}">
          <div class="todo"><button class="bt3" type="submit">Salvar</button></div>
        </div></form>` : ''}
    </div>
  </div>`;
}

// ================================================================ /crm/funil

export const SCRIPT_FUNIL = `
(function(){
  var arrastado=null;
  document.querySelectorAll('.card-op[draggable]').forEach(function(c){
    c.addEventListener('dragstart',function(e){arrastado=c;e.dataTransfer.effectAllowed='move';try{e.dataTransfer.setData('text/plain',c.dataset.id);}catch(x){}});
    c.addEventListener('dragend',function(){arrastado=null;document.querySelectorAll('.col.sobre').forEach(function(x){x.classList.remove('sobre');});});
  });
  document.querySelectorAll('.col[data-etapa]').forEach(function(col){
    col.addEventListener('dragover',function(e){if(!arrastado)return;e.preventDefault();col.classList.add('sobre');});
    col.addEventListener('dragleave',function(){col.classList.remove('sobre');});
    col.addEventListener('drop',function(e){e.preventDefault();col.classList.remove('sobre');if(!arrastado||arrastado.dataset.etapa===col.dataset.etapa)return;
      var f=arrastado.querySelector('form');f.querySelector('select').value=col.dataset.etapa;f.submit();});
  });
})();`;

export function paginaFunil({ dono, plano, nonce, ops, resumo, form, podeEditar, soMinhas, podeVerTodas, erro = null }) {
  const colunas = [...ABERTAS, 'ganho', 'perdido'];
  const maxM = Math.max(1, ...Object.values(resumo.motivos));
  const card = (o) => {
    const atr = o.proxima_data && o.proxima_data < diaLocal() && ABERTAS.includes(o.etapa);
    return `<div class="card-op" draggable="${podeEditar && ABERTAS.includes(o.etapa) ? 'true' : 'false'}" data-id="${esc(o.id)}" data-etapa="${o.etapa}">
      <div class="t"><a href="/crm/oportunidades/${esc(o.id)}">${esc(o.titulo)}</a></div>
      <div class="c">${esc(o.nome)}${o.lead ? ' <span class="selo neutro" style="padding:1px 7px;font-size:10.5px">lead</span>' : ''}</div>
      <div class="v">${reais(o.valor)}</div>
      ${ABERTAS.includes(o.etapa) ? `<div class="p${atr ? ' atr' : ''}">${o.proxima_acao ? esc(o.proxima_acao) : 'sem próxima ação'}${o.proxima_data ? ` · ${ddmm(o.proxima_data)}` : ''}</div>`
        : `<div class="p">${o.etapa === 'perdido' ? esc(MOTIVOS_PERDA[o.motivo_perda] ?? '') : `fechou ${o.fechado_em ? quando(o.fechado_em).slice(0, 5) : ''}`}</div>`}
      ${podeEditar && ABERTAS.includes(o.etapa) ? `<form method="post" action="/crm/oportunidades/${esc(o.id)}/etapa"><input type="hidden" name="form" value="${esc(form)}"><input type="hidden" name="volta" value="/crm/funil">
        <select name="para" aria-label="Mover para">${colunas.map((e) => `<option value="${e}"${e === o.etapa ? ' selected' : ''}>${esc(ETAPAS[e].rotulo)}</option>`).join('')}</select><button class="bt3 mini" type="submit">Mover</button></form>` : ''}
    </div>`;
  };
  const corpo = `
  <div class="secao" style="margin-top:0"><div><h1>Funil de vendas</h1><div class="dica">Arraste o cartão para mudar de etapa (no celular, use "Mover"). Orçamento enviado entra sozinho; aprovado vira Ganho.</div></div>
    <div style="display:flex;gap:8px;flex-wrap:wrap">${podeVerTodas ? `<a class="bt2" href="/crm/funil${soMinhas ? '' : '?minhas=1'}">${soMinhas ? 'Ver todas' : 'Só as minhas'}</a>` : ''}${podeEditar ? '<a class="bt" href="/crm/oportunidades/nova">+ Oportunidade</a>' : ''}</div></div>
  ${nav('funil')}
  ${erro ? `<div class="err-msg">${esc(erro)}</div>` : ''}
  <div class="kpis">
    ${kpi('Em aberto', reaisCurto(resumo.valorAberto), `${resumo.abertas} oportunidades · previsão ${reaisCurto(resumo.previsto)}`)}
    ${kpi('Ganhas (90 dias)', reaisCurto(resumo.valorGanho), `${resumo.ganhas} fechadas${resumo.diasAteFechar !== null ? ` · ${dias(resumo.diasAteFechar)} em média` : ''}`)}
    ${kpi('Conversão', resumo.conversao === null ? '—' : `${resumo.conversao}%`, `${resumo.perdidas} perdidas · ${reaisCurto(resumo.valorPerdido)}`)}
    ${kpi('Precisam de você', `${resumo.atrasadas + resumo.semProximo}`, `${resumo.atrasadas} com a ação vencida · ${resumo.semProximo} sem próxima ação`)}
  </div>
  <div class="kanban">${colunas.map((e) => {
    const l = ops.filter((o) => o.etapa === e);
    return `<div class="col" data-etapa="${e}"><h3><span>${esc(ETAPAS[e].rotulo)}</span><span class="dica">${l.length}</span></h3><div class="tot">${reaisCurto(l.reduce((s, o) => s + o.valor, 0))}${['ganho', 'perdido'].includes(e) ? ' · 30 dias' : ` · ${ETAPAS[e].prob}%`}</div>${l.map(card).join('') || '<div class="dica" style="padding:8px 2px">—</div>'}</div>`;
  }).join('')}</div>
  <div class="duas" style="margin-top:16px">
    <section class="cx"><h2>Por que perdemos (90 dias)</h2>${Object.keys(resumo.motivos).length ? Object.entries(resumo.motivos).sort((a, b) => b[1] - a[1]).map(([k, n]) => `<div class="barra-m"><span>${esc(MOTIVOS_PERDA[k] ?? k)}</span><i style="width:${Math.round((n / maxM) * 60)}%"></i><b>${n}</b></div>`).join('') : '<div class="vazio">Nenhuma perdida no período. 🎉</div>'}</section>
    <section class="cx"><h2>De onde vêm as vendas (90 dias)</h2>${Object.keys(resumo.porOrigem).length ? `<table class="rel"><thead><tr><th>Origem</th><th class="d">Ganhas</th><th class="d">Perdidas</th><th class="d">Valor ganho</th></tr></thead><tbody>${Object.entries(resumo.porOrigem).sort((a, b) => b[1].valor - a[1].valor).map(([k, x]) => `<tr><td data-r="Origem">${esc(rotuloOrigem(k) ?? 'Não informada')}</td><td data-r="Ganhas" class="d">${x.ganhas}</td><td data-r="Perdidas" class="d">${x.perdidas}</td><td data-r="Valor ganho" class="d">${reais(x.valor)}</td></tr>`).join('')}</tbody></table>` : '<div class="vazio">Feche oportunidades para ver quais canais trazem venda.</div>'}</section>
  </div>`;
  return pagina(dono, plano, 'Funil de vendas', corpo, nonce, podeEditar ? SCRIPT_FUNIL : '');
}

// ================================================================ oportunidade

export function paginaOportunidade({ dono, plano, nonce, form, o = null, valores = {}, erros = {}, clientes = [], pessoas = [], podeEditar, aviso = null, erro = null, pedeMotivo = false }) {
  const v = o ? { titulo: o.titulo, valor: String(o.valor).replace('.', ','), etapa: o.etapa, origem: o.origem, proxima_acao: o.proxima_acao, proxima_data: o.proxima_data, responsavel_id: o.responsavel_id, contato_nome: o.lead ? o.nome : '', contato_tel: o.lead ? o.telefone : '', cliente_id: o.lead ? '' : o.cliente_id, ...valores } : valores;
  const aberta = !o || ABERTAS.includes(o.etapa);
  const campo = (nome, rot, input) => `<label class="campo-c">${rot}${input}${erros[nome] ? `<span class="err">${esc(erros[nome])}</span>` : ''}</label>`;
  const hid = `<input type="hidden" name="form" value="${esc(form)}">`;
  const origens = { ...ORIGENS, orcamento: 'Orçamento' };
  const formulario = `<form class="cx" method="post" action="${o ? `/crm/oportunidades/${esc(o.id)}` : '/crm/oportunidades/nova'}">${hid}
    <h2>${o ? 'Dados' : 'Nova oportunidade'}</h2>
    <div class="form-g">
      ${campo('titulo', 'O que a pessoa quer *', `<input name="titulo" maxlength="120" value="${esc(v.titulo ?? '')}" placeholder="ex.: 3 bolos para o aniversário de sábado" required>`)}
      ${campo('valor', 'Valor estimado (R$)', `<input name="valor" inputmode="decimal" value="${esc(v.valor ?? '')}" placeholder="0,00">`)}
      ${o && !o.lead ? `<div class="campo-c">Cliente<div style="font-weight:400;font-size:14px;padding:9px 0"><a href="/clientes/${esc(o.cliente_id)}">${esc(o.nome)}</a></div></div>` : `
      ${campo('cliente_id', 'Cliente', `<select name="cliente_id"><option value="">— é alguém novo (preencha ao lado) —</option>${clientes.map((c) => `<option value="${esc(c.id)}"${v.cliente_id === c.id ? ' selected' : ''}>${esc(c.nome)}</option>`).join('')}</select>`)}
      <div class="form-g" style="gap:8px">${campo('contato_nome', 'Ou: nome de quem pediu', `<input name="contato_nome" maxlength="80" value="${esc(v.contato_nome ?? '')}" placeholder="ex.: Carla">`)}
      ${campo('contato_tel', 'WhatsApp', `<input name="contato_tel" inputmode="tel" value="${esc(v.contato_tel ?? '')}" placeholder="34 99999-0000">`)}</div>`}
      ${aberta ? campo('etapa', 'Etapa', `<select name="etapa">${ABERTAS.map((e) => `<option value="${e}"${(v.etapa ?? 'contato') === e ? ' selected' : ''}>${esc(ETAPAS[e].rotulo)} — ${esc(ETAPAS[e].dica)}</option>`).join('')}</select>`) : ''}
      ${campo('origem', 'Como chegou', `<select name="origem"><option value="">—</option>${Object.entries(origens).map(([k, r]) => `<option value="${k}"${v.origem === k ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select>`)}
      ${campo('proxima_acao', 'Próxima ação', `<input name="proxima_acao" maxlength="200" value="${esc(v.proxima_acao ?? '')}" placeholder="ex.: mandar fotos dos modelos">`)}
      ${campo('proxima_data', 'Quando', `<input type="date" name="proxima_data" value="${esc(v.proxima_data ?? '')}">`)}
      ${pessoas.length > 1 ? campo('responsavel_id', 'Responsável', `<select name="responsavel_id"><option value="">—</option>${pessoas.map((p) => `<option value="${esc(p.id)}"${v.responsavel_id === p.id ? ' selected' : ''}>${esc(p.nome)}</option>`).join('')}</select>`) : ''}
      <div class="todo"><button class="bt3 forte" type="submit">${o ? 'Salvar' : 'Criar oportunidade'}</button></div>
    </div></form>`;
  const fechar = o && podeEditar ? (aberta ? `<section class="cx" style="margin-top:16px"><h2>Fechar</h2>
      <form method="post" action="/crm/oportunidades/${esc(o.id)}/etapa" style="margin-bottom:12px">${hid}<input type="hidden" name="para" value="ganho"><button class="bt" type="submit">🏆 Ganhamos</button>
        <span class="dica"> ${o.lead ? 'O contato vira cliente.' : ''} Depois, lance a venda (ou aprove o orçamento).</span></form>
      <form method="post" action="/crm/oportunidades/${esc(o.id)}/etapa" class="form-g">${hid}<input type="hidden" name="para" value="perdido">
        <label class="campo-c">Por que não fechou?<select name="motivo" required><option value="">escolha</option>${Object.entries(MOTIVOS_PERDA).map(([k, r]) => `<option value="${k}">${esc(r)}</option>`).join('')}</select></label>
        <label class="campo-c">Detalhe (opcional)<input name="motivo_texto" maxlength="300" placeholder="ex.: achou 20% caro"></label>
        <div class="todo"><button class="bt3" type="submit"${pedeMotivo ? ' autofocus' : ''}>Perdemos</button></div></form></section>`
    : `<section class="cx" style="margin-top:16px"><h2>${o.etapa === 'ganho' ? '🏆 Ganha' : 'Perdida'}</h2>${o.etapa === 'perdido' ? `<div>${esc(MOTIVOS_PERDA[o.motivo_perda] ?? '')}${o.motivo_texto ? ` — ${esc(o.motivo_texto)}` : ''}</div>` : ''}
      <form method="post" action="/crm/oportunidades/${esc(o.id)}/etapa" style="margin-top:10px">${hid}<input type="hidden" name="para" value="negociacao"><button class="bt3" type="submit">Reabrir</button></form></section>`) : '';
  const corpo = `<a class="volta" href="/crm/funil">← Funil de vendas</a>
  <div class="secao" style="margin-top:4px"><div><h1>${o ? `${esc(o.titulo)}` : 'Nova oportunidade'}</h1>${o ? `<div class="dica">nº ${o.numero} · ${esc(ETAPAS[o.etapa].rotulo)} · ${esc(o.nome)}${o.proposta_numero ? ` · <a href="/orcamentos/${esc(o.proposta_id)}">orçamento nº ${o.proposta_numero}</a>` : ''}</div>` : '<div class="dica">Alguém pediu preço, quer um serviço, está pensando? Anote aqui para não esquecer de voltar.</div>'}</div>
    ${o ? `<div style="display:flex;gap:8px;flex-wrap:wrap">${o.telefone ? `<a class="bt3 zapc" href="${esc(`https://wa.me/${String(o.telefone).replace(/\D/g, '')}`)}" target="_blank" rel="noopener noreferrer">💬 WhatsApp</a>` : ''}${aberta && !o.lead && !o.proposta_id ? `<a class="bt2" href="/orcamentos/novo?cliente=${encodeURIComponent(o.nome)}">Fazer orçamento</a>` : ''}</div>` : ''}</div>
  ${aviso ? `<div class="ok-msg" style="margin-top:12px">${esc(aviso)}</div>` : ''}${erro ? `<div class="err-msg" style="margin-top:12px">${esc(erro)}</div>` : ''}
  <div class="crm-g"><div>${podeEditar && aberta ? formulario : o ? `<section class="cx"><h2>Dados</h2><div>${reais(o.valor)} · ${esc(rotuloOrigem(o.origem) ?? 'origem não informada')}</div></section>` : ''}${fechar}</div>
    <div>${o ? `<section class="cx"><h2>Histórico</h2><ul class="tl">${o.eventos.map((e) => `<li><span class="ic">${e.para === 'ganho' ? '🏆' : e.para === 'perdido' ? '✖' : '→'}</span><div class="q"><div><b>${esc(ETAPAS[e.para]?.rotulo ?? e.para)}</b>${e.de ? ` <span class="dica">(de ${esc(ETAPAS[e.de]?.rotulo ?? e.de)})</span>` : ''}</div>${e.texto ? `<div class="tx">${esc(e.texto)}</div>` : ''}<div class="w">${quando(e.criado_em)}${e.pessoa ? ` · ${esc(e.pessoa)}` : ''}</div></div></li>`).join('')}</ul></section>` : `<section class="cx"><h2>Dica</h2><div class="dica" style="font-size:13.5px;line-height:1.6">Toda oportunidade precisa de uma <b>próxima ação com data</b>. É ela que aparece em CRM → Hoje no dia certo — e é o que mais faz vender.<br><br>Também dá pelo WhatsApp: <i>"anota oportunidade: Carla quer 3 bolos pra sábado, uns 300"</i>.</div></section>`}</div></div>`;
  return pagina(dono, plano, o ? o.titulo : 'Nova oportunidade', corpo, nonce);
}

// ================================================================ campanhas

export function paginaCampanhas({ dono, plano, nonce, campanhas, podeEditar }) {
  const corpo = `
  <div class="secao" style="margin-top:0"><div><h1>Campanhas</h1><div class="dica">Uma mensagem para um grupo de clientes, mandada um a um pelo seu WhatsApp. O retorno conta as compras de quem recebeu nos ${JANELA_RETORNO} dias seguintes.</div></div>
    ${podeEditar ? '<a class="bt" href="/crm/campanhas/nova">+ Campanha</a>' : ''}</div>
  ${nav('campanhas')}
  <div class="cx tab"><table class="rel"><thead><tr><th>Campanha</th><th>Tipo</th><th>Criada</th><th class="d">Enviadas</th><th class="d">Compraram</th><th class="d">Vendeu</th></tr></thead>
  <tbody>${campanhas.map((c) => `<tr><td data-r="Campanha"><a href="/crm/campanhas/${esc(c.id)}"><b>${esc(c.nome)}</b></a></td><td data-r="Tipo">${c.tipo === 'oferta' ? 'Oferta' : 'Relacionamento'}</td><td data-r="Criada">${dataBr(diaLocal(c.criado_em))}</td>
    <td data-r="Enviadas" class="d">${c.enviados}</td><td data-r="Compraram" class="d">${c.compraram}${c.enviados ? ` <span class="dica">(${Math.round((c.compraram / c.enviados) * 100)}%)</span>` : ''}</td><td data-r="Vendeu" class="d"><b>${reais(c.vendido)}</b></td></tr>`).join('')
    || '<tr><td colspan="6" class="vazio">Nenhuma campanha ainda. Comece pelos clientes <a href="/crm/campanhas/nova?segmento=sumindo">sumindo</a> — é onde está o dinheiro mais fácil.</td></tr>'}</tbody></table></div>`;
  return pagina(dono, plano, 'Campanhas', corpo, nonce);
}

export const SCRIPT_CAMPANHA = `
(function(){
  var t=document.getElementById('msg');
  document.querySelectorAll('[data-modelo]').forEach(function(b){b.addEventListener('click',function(){t.value=b.dataset.modelo;t.focus();});});
  document.querySelectorAll('[data-var]').forEach(function(b){b.addEventListener('click',function(){var s=t.selectionStart||t.value.length;t.value=t.value.slice(0,s)+b.dataset.var+t.value.slice(t.selectionEnd||s);t.focus();});});
})();`;

export function paginaNovaCampanha({ dono, plano, nonce, form, valores, erros = {}, filtro, previa, etiquetas, produtos }) {
  const sel = (nome, opcoes, atual, vazio) => `<select name="${nome}"><option value="">${vazio}</option>${opcoes.map(([v, r]) => `<option value="${esc(v)}"${String(atual ?? '') === String(v) ? ' selected' : ''}>${esc(r)}</option>`).join('')}</select>`;
  const marca = (nome, rot) => `<label style="display:inline-flex;gap:5px;align-items:center;font-size:13px;font-weight:500"><input type="checkbox" name="${nome}" value="1"${filtro[nome] ? ' checked' : ''}> ${rot}</label>`;
  const modelos = [['sumindo', 'Sentimos sua falta'], ['perdido', 'Volte com oferta'], ['aniversario', 'Aniversário'], ['novo', 'Pós-venda'], ['fiel', 'Peça indicação'], ['chegou', 'Chegou novidade']];
  const tipo = valores.tipo ?? (['novo', 'fiel'].includes(filtro.segmento) || filtro.aniversario ? 'relacionamento' : 'oferta');
  const corpo = `<a class="volta" href="/crm/campanhas">← Campanhas</a>
  <div class="secao" style="margin-top:4px"><div><h1>Nova campanha</h1><div class="dica">Escolha o grupo, escreva a mensagem e depois mande um a um — você revisa cada envio no seu WhatsApp.</div></div></div>
  <div class="crm-g">
    <form class="cx" method="post" action="/crm/campanhas/nova"><input type="hidden" name="form" value="${esc(form)}">
      <h2>1. Para quem</h2>
      <div class="form-g">
        <label class="campo-c">Segmento${sel('segmento', ORDEM_SEGMENTOS.map((s) => [s, `${SEGMENTOS[s].ic} ${SEGMENTOS[s].rotulo}`]), filtro.segmento, 'todos')}</label>
        <label class="campo-c">Etiqueta${sel('etiqueta', etiquetas.map((e) => [e.etiqueta, e.etiqueta]), filtro.etiqueta, 'todas')}</label>
        <label class="campo-c">Comprou o produto${sel('produto', produtos.map((p) => [p.id, p.nome]), filtro.produto, 'qualquer um')}</label>
        <label class="campo-c">Cidade<input name="cidade" value="${esc(filtro.cidade ?? '')}" placeholder="todas"></label>
        <div class="todo" style="display:flex;gap:12px;flex-wrap:wrap">${marca('maiores', 'só os que mais compram')}${marca('aniversario', 'aniversário em 30 dias')}${marca('deve', 'que devem')}</div>
        <div class="todo"><button class="bt2" type="submit" name="previa" value="1" formmethod="get" formaction="/crm/campanhas/nova">Atualizar a contagem</button></div>
      </div>
      <h2 style="margin-top:18px">2. Que tipo</h2>
      <div style="display:flex;flex-direction:column;gap:6px;font-size:13.5px">
        <label><input type="radio" name="tipo" value="oferta"${tipo === 'oferta' ? ' checked' : ''}> <b>Oferta / promoção</b> — só para quem aceitou receber ofertas (LGPD)</label>
        <label><input type="radio" name="tipo" value="relacionamento"${tipo === 'relacionamento' ? ' checked' : ''}> <b>Relacionamento</b> — pós-venda, aniversário, agradecimento (sem oferta)</label>
      </div>
      <h2 style="margin-top:18px">3. A mensagem</h2>
      <div class="chips" style="margin-bottom:8px">${modelos.map(([k, r]) => `<button type="button" class="chip" data-modelo="${esc(MODELOS[k])}">${esc(r)}</button>`).join('')}</div>
      <label class="campo-c">Nome da campanha<input name="nome" maxlength="80" value="${esc(valores.nome ?? '')}" placeholder="ex.: Volta às aulas" required>${erros.nome ? `<span class="err">${esc(erros.nome)}</span>` : ''}</label>
      <label class="campo-c" style="margin-top:10px">Mensagem<textarea id="msg" name="mensagem" maxlength="1000" required>${esc(valores.mensagem ?? MODELOS[filtro.segmento] ?? MODELOS.sumindo)}</textarea>${erros.mensagem ? `<span class="err">${esc(erros.mensagem)}</span>` : ''}</label>
      <div class="dica" style="margin-top:6px">Use <button type="button" class="chip" data-var="{nome}">{nome}</button> para o primeiro nome do cliente e <button type="button" class="chip" data-var="{empresa}">{empresa}</button> para o nome do seu negócio.</div>
      <div style="margin-top:14px"><button class="bt" type="submit">Criar e começar a enviar</button></div>
    </form>
    <section class="cx"><h2>Quem vai receber</h2>
      <div class="mini-k" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        <div><small>Oferta</small><b>${previa.oferta}</b><span>aceitaram ofertas, com WhatsApp</span></div>
        <div><small>Relacionamento</small><b>${previa.relacionamento}</b><span>todos do grupo com WhatsApp</span></div>
      </div>
      ${previa.semAceite ? `<div class="aviso">${previa.semAceite} ${previa.semAceite === 1 ? 'cliente do grupo não marcou' : 'clientes do grupo não marcaram'} que aceita ofertas. Pergunte no próximo contato e marque na ficha.</div>` : ''}
      <div class="dica" style="margin-top:10px">${previa.exemplos.map((c) => esc(c.nome)).join(', ')}${previa.relacionamento > previa.exemplos.length ? '…' : ''}</div>
    </section>
  </div>`;
  return pagina(dono, plano, 'Nova campanha', corpo, nonce, SCRIPT_CAMPANHA);
}

/**
 * O bloco "Mandar pelo Zappy" (créditos de campanha, creditos.js): quantos
 * alcança, o saldo e o botão. `zappy` = { alvos, saldo, ligado, form, aviso }.
 */
function blocoZappy(campanha, zappy) {
  if (!zappy) return '';
  const { alvos, saldo, ligado, form, aviso } = zappy;
  const usa = Math.min(alvos, Math.max(0, saldo));
  const msg = aviso ? `<div class="feito" style="background:var(--entra-fundo);border:1px solid #CFE6DC;color:var(--entra-forte);border-radius:9px;padding:10px 14px;font-size:13.5px;margin-bottom:8px">${esc(aviso)}</div>` : '';
  if (!ligado) return `<section class="cx" style="margin-top:16px"><h2 style="margin:0">Mandar pelo Zappy</h2><div class="dica">Em breve: a campanha sai sozinha, pelo número do Zappy, usando créditos. Por enquanto, use o botão de cada cliente (sai pelo seu WhatsApp, sem custo).</div></section>`;
  return `<section class="cx" style="margin-top:16px">${msg}<h2 style="margin:0">Mandar pelo Zappy, de uma vez</h2>
    <div class="dica" style="margin:4px 0 10px">Sai pelo número do Zappy para quem aceitou receber ofertas e ainda não recebeu: <b>${alvos}</b> ${alvos === 1 ? 'cliente' : 'clientes'}. Cada mensagem usa 1 crédito; você tem <b>${saldo}</b>. Se o WhatsApp recusar alguma, o crédito volta.</div>
    ${alvos && usa ? `<form method="post" action="/crm/campanhas/${esc(campanha.id)}/zappy"><input type="hidden" name="form" value="${esc(form)}"><button class="bt3 forte" type="submit">Mandar para ${usa} (usa ${usa} ${usa === 1 ? 'crédito' : 'créditos'})</button> <a class="bt3" href="/creditos">Comprar créditos</a></form>`
      : `<a class="bt3 forte" href="/creditos">${alvos ? 'Comprar créditos' : 'Ver créditos'}</a>`}
  </section>`;
}

export function paginaCampanha({ dono, plano, nonce, campanha, fila, retorno, podeEditar, zappy = null }) {
  const enviados = fila.fila.filter((x) => x.enviado).length;
  const corpo = `<a class="volta" href="/crm/campanhas">← Campanhas</a>
  <div class="secao" style="margin-top:4px"><div><h1>${esc(campanha.nome)}</h1><div class="dica">${campanha.tipo === 'oferta' ? 'Oferta — só para quem aceitou' : 'Relacionamento'} · criada ${quando(campanha.criado_em)}</div></div></div>
  <div class="kpis" style="margin-top:12px">
    ${kpi('Na fila', `${fila.fila.length}`, fila.semTelefone ? `${fila.semTelefone} sem WhatsApp ficaram de fora` : 'todos com WhatsApp')}
    ${kpi('Enviadas', `${enviados}`, `${fila.fila.length - enviados} faltam`)}
    ${kpi('Compraram em 7 dias', `${retorno.compraram}`, retorno.enviados ? `${Math.round((retorno.compraram / retorno.enviados) * 100)}% de quem recebeu` : '')}
    ${kpi('Vendeu', reaisCurto(retorno.vendido), 'compras de quem recebeu, até 7 dias depois')}
  </div>
  ${fila.semAceite ? `<div class="aviso" style="margin-top:12px">${fila.semAceite} ${fila.semAceite === 1 ? 'cliente do grupo ficou' : 'clientes do grupo ficaram'} de fora por não ter aceitado ofertas.</div>` : ''}
  ${fila.saiu ? `<div class="dica" style="margin-top:8px">${fila.saiu} ${fila.saiu === 1 ? 'cliente pediu' : 'clientes pediram'} para não receber mensagens (respondeu SAIR) e ${fila.saiu === 1 ? 'ficou' : 'ficaram'} de fora.</div>` : ''}
  <section class="cx" style="margin-top:16px"><h2 style="margin:0">Enviar</h2><div class="dica" style="margin-bottom:6px">Toque em "Enviar": abre o seu WhatsApp com a mensagem do cliente. Quem já foi fica marcado.</div>
    <details style="margin-bottom:8px"><summary class="dica" style="cursor:pointer">Ver a mensagem</summary><div style="white-space:pre-wrap;font-size:13.5px;background:#F7F9FC;border-radius:9px;padding:10px 12px;margin-top:6px">${esc(campanha.mensagem)}</div></details>
    ${fila.fila.map((x) => `<div class="acao-l"><div class="q"><div class="nm"><a href="/clientes/${esc(x.id)}">${esc(x.nome)}</a> ${seloSegmento(x.segmento)}</div><div class="ds">${x.enviado ? `✓ enviada ${quando(x.enviado)}` : 'ainda não'}</div></div>
      ${podeEditar ? `<a class="bt3 ${x.enviado ? 'mini' : 'zapc'}" href="/crm/campanhas/${esc(campanha.id)}/enviar/${esc(x.id)}" target="_blank" rel="noopener noreferrer">${x.enviado ? 'Reenviar' : '💬 Enviar'}</a>` : ''}</div>`).join('') || '<div class="vazio">Ninguém no grupo (ou ninguém com WhatsApp e aceite).</div>'}
  </section>${podeEditar ? blocoZappy(campanha, zappy) : ''}`;
  return pagina(dono, plano, campanha.nome, corpo, nonce, 'document.querySelectorAll(\'a[href*="/enviar/"]\').forEach(function(a){a.addEventListener("click",function(){setTimeout(function(){location.reload();},1500);});});');
}
