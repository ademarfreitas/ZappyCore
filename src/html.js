/**
 * O painel, gerado no servidor.
 *
 * HTML puro, sem framework e sem build: o mesmo serviço que atende o webhook
 * devolve a página. Zero infraestrutura a mais, zero custo a mais.
 *
 * A tese do layout: todo concorrente mostra o retrovisor ("quanto entrou").
 * Este painel abre pelo para-brisa:
 *
 *   1. O que fazer agora   — no máximo três conclusões, ordenadas por dinheiro
 *   2. Daqui pra frente    — caixa das próximas 13 semanas, quem deve, riscos
 *   3. Como foi o período  — o retrovisor, com o seletor de período em cima
 *                            SÓ do que ele filtra
 *
 * O seletor de período fica no bloco 3 de propósito: o que está nos blocos 1 e
 * 2 não muda com ele, e um filtro no topo da página mentiria sobre isso.
 *
 * Regras de cor (validadas com o validador da skill de visualização):
 *   · marinho #12263F = a interface: barra de comando, link, botão, aba ativa.
 *                       É a cor que NÃO quer dizer nada sobre o dinheiro
 *   · verde   #0F7A57 = dinheiro que entra / sobrou — e só isso
 *   · azul    #2A78D6 = dinheiro que sai — pagar conta não é "ruim"
 *   · barro   #C2410C = SÓ status: vencido, abaixo de zero. Sempre com ícone e texto
 *   · âmbar            = SÓ status: atenção
 *
 * A regra que sustenta as outras: nenhuma cor com significado de dinheiro
 * pode virar cor de navegação. Enquanto verde quiser dizer só uma coisa, o
 * painel é lido num relance — que é a única vantagem que ele tem sobre uma
 * planilha.
 */
import { textoCobranca } from './negocio.js';
import { EXEMPLOS } from './perguntas.js';
import { pode, PLANOS, PLANO_DO_TESTE, textoDoAtraso } from './planos.js';
import { NOME, FAVICON, logotipo } from './marca.js';

const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];
const MESES_LONGO = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
  'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];

/** Escapa tudo que veio do banco antes de entrar no HTML. */
export function esc(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

export const dinheiro = (v) =>
  `R$ ${Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 })}`;

const numero = (v) => Number(v ?? 0).toLocaleString('pt-BR', { maximumFractionDigits: 0 });
const pct = (parte, todo) => (todo > 0 ? Math.max(0, Math.round((parte / todo) * 1000) / 10) : 0);
const ddmm = (iso) => `${iso.slice(8, 10)}/${iso.slice(5, 7)}`;
const sinal = (v) => (v < 0 ? `− ${dinheiro(-v)}` : dinheiro(v));

const COR = { entra: '#0F7A57', sai: '#2A78D6', barro: '#C2410C', tinta: 'var(--tinta)' };

export const ICONE = {
  alerta: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3 2 20h20L12 3z"/><path d="M12 10v4M12 17.2v.1"/></svg>',
  atencao: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v6M12 16.4v.2"/></svg>',
  ok: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7"/></svg>',
  busca: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>',
  zap: '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.04 2C6.58 2 2.13 6.45 2.13 11.91c0 1.75.46 3.45 1.32 4.95L2 22l5.25-1.38a9.9 9.9 0 0 0 4.79 1.22h.01c5.46 0 9.91-4.45 9.91-9.91 0-2.65-1.03-5.14-2.9-7.01A9.82 9.82 0 0 0 12.04 2Zm0 18.13h-.01a8.2 8.2 0 0 1-4.19-1.15l-.3-.18-3.12.82.83-3.04-.2-.31a8.22 8.22 0 0 1-1.26-4.36c0-4.54 3.7-8.23 8.25-8.23 2.2 0 4.27.86 5.83 2.42a8.19 8.19 0 0 1 2.41 5.82c0 4.54-3.7 8.21-8.24 8.21Zm4.52-6.16c-.25-.12-1.47-.72-1.69-.81-.23-.08-.39-.12-.56.13-.16.24-.64.8-.78.97-.15.16-.29.18-.53.06-.25-.12-1.05-.39-1.99-1.23-.74-.66-1.24-1.47-1.38-1.72-.15-.25-.02-.38.1-.5.11-.11.25-.29.37-.44.12-.15.16-.25.25-.41.08-.17.04-.31-.02-.43-.06-.12-.56-1.34-.76-1.84-.2-.48-.4-.42-.56-.43h-.47c-.17 0-.43.06-.66.31-.22.25-.87.85-.87 2.07s.89 2.4 1.02 2.56c.12.17 1.75 2.67 4.23 3.74.59.26 1.05.41 1.41.52.59.19 1.13.16 1.56.1.47-.07 1.47-.6 1.67-1.18.21-.58.21-1.07.15-1.18-.06-.11-.22-.17-.47-.29Z"/></svg>',
};

/**
 * Ícones do menu e das ações (traço de 1,8, 24×24 — a mesma família em toda a
 * interface). Ícone com rótulo, nunca sozinho: o dono de negócio lê a palavra;
 * o ícone só ajuda o olho a achar o lugar da segunda vez em diante.
 */
const TRACOS = {
  comando: '<path d="M3.5 15a8.5 8.5 0 1 1 17 0"/><path d="m12 15 4.5-4.5"/><circle cx="12" cy="15" r="1.6"/><path d="M6 19h12"/>',
  painel: '<rect x="3" y="3" width="7" height="9" rx="1.5"/><rect x="14" y="3" width="7" height="5" rx="1.5"/><rect x="14" y="12" width="7" height="9" rx="1.5"/><rect x="3" y="16" width="7" height="5" rx="1.5"/>',
  vendas: '<path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/>',
  orcamentos: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/><path d="M16 13H8M16 17H8M10 9H8"/>',
  fiscal: '<path d="M5 3h14v18l-2.5-1.6L14 21l-2-1.6-2 1.6-2.5-1.6L5 21z"/><path d="M9 8h6M9 12h6M9 16h3"/>',
  clientes: '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>',
  financeiro: '<path d="M19 7V5a2 2 0 0 0-2-2H5a2 2 0 0 0 0 4h14a2 2 0 0 1 2 2v3"/><path d="M3 5v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-3"/><path d="M21 12h-4a2 2 0 0 0 0 4h4z"/>',
  produtos: '<path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"/><path d="M3.3 7 12 12l8.7-5M12 22V12M7.5 4.27l9 5.15"/>',
  servicos: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94z"/>',
  estoque: '<path d="M22 8.35V20a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V8.35a2 2 0 0 1 1.26-1.86l8-3.2a2 2 0 0 1 1.48 0l8 3.2A2 2 0 0 1 22 8.35z"/><path d="M6 22V12h12v10M6 17h12"/>',
  fornecedores: '<path d="M14 18V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v11a1 1 0 0 0 1 1h2M15 18H9"/><path d="M19 18h2a1 1 0 0 0 1-1v-3.65a1 1 0 0 0-.22-.62l-3.48-4.35A1 1 0 0 0 17.52 8H14"/><circle cx="17" cy="18" r="2"/><circle cx="7" cy="18" r="2"/>',
  relatorios: '<path d="M3 3v18h18"/><path d="M18 17V9M13 17V5M8 17v-3"/>',
  historico: '<path d="M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8"/><path d="M3 3v5h5M12 7v5l4 2"/>',
  empresa: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4M8 6h.01M12 6h.01M16 6h.01M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01"/>',
  equipe: '<circle cx="12" cy="8" r="5"/><path d="M20 21a8 8 0 0 0-16 0"/>',
  pdv: '<rect x="3" y="3" width="18" height="8" rx="2"/><path d="M7 15h10M7 19h6M5 11v10h14V11"/>',
  crm: '<path d="M3 4h18l-7 8v6l-4 2v-8z"/>',
  contador: '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M8 6h8M8 10h.01M12 10h.01M16 10h.01M8 14h.01M12 14h.01M16 14h.01M8 18h.01M12 18h4"/>',
  perguntar: '<path d="m12 3-1.9 5.8a2 2 0 0 1-1.3 1.3L3 12l5.8 1.9a2 2 0 0 1 1.3 1.3L12 21l1.9-5.8a2 2 0 0 1 1.3-1.3L21 12l-5.8-1.9a2 2 0 0 1-1.3-1.3z"/>',
  mais: '<path d="M12 5v14M5 12h14"/>',
  menu: '<path d="M4 6h16M4 12h16M4 18h16"/>',
  sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
  assinatura: '<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M2 10h20"/>',
  receber: '<path d="M12 5v14M19 12l-7 7-7-7"/>',
  pagar: '<path d="M12 19V5M5 12l7-7 7 7"/>',
  baixar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
  seta: '<path d="m6 9 6 6 6-6"/>',
};
export const ic = (nome, tam = 18) =>
  `<svg width="${tam}" height="${tam}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${TRACOS[nome] ?? ''}</svg>`;

const ESTILO = `
/*
 * A paleta.
 *
 * Marinho é a cor da casa: barra de comando, botão principal, número neutro.
 * É o azul de balanço e extrato bancário — sóbrio, e sobretudo NÃO é verde
 * nem vermelho, então nunca compete com o significado do dinheiro.
 *
 * O verde continua querendo dizer uma coisa só: dinheiro que entrou ou sobrou.
 * Por isso ele não vira cor de marca, de botão nem de link genérico — no dia
 * em que "verde" quiser dizer duas coisas, o painel para de ser lido num
 * relance, que é a única vantagem que ele tem.
 *
 * Cinza frio (levemente azulado) na tela de fundo: papel branco sobre cinza
 * neutro puxa para o amarelado ao lado do marinho.
 */
:root{
  --fundo:#F4F6F9;--papel:#fff;--suave:#F8FAFC;
  --tinta:#0F1B2D;--meio:#475467;--fraco:#667085;--apagado:#A6B0BF;
  --borda:#E4E7EC;--linha:#EEF0F4;
  --realce:#EEF3FB;             /* fundo do item ativo e do que está em foco */
  --lat:252px;                  /* largura do menu lateral */
  --marinho:#12263F;--marinho-2:#1D3A5F;--marinho-3:#2E5584;
  --menta:#3FD39B;               /* o verde do dinheiro, clareado para o marinho */
  --entra:#0F7A57;--entra-forte:#0B5C42;--entra-fundo:#EEF7F3;
  --sai:#2A78D6;--barro:#C2410C;--barro-fundo:#FDF1EB;--ambar:#946200;--ambar-fundo:#FEF7E6;
  --r:10px;--r-g:14px;
  --sombra:0 1px 2px rgba(16,24,40,.04);
  --sombra-menu:0 12px 32px -4px rgba(16,24,40,.16),0 4px 8px -2px rgba(16,24,40,.06);
  --sombra-topo:0 1px 3px rgba(16,27,45,.10);
  --largura:1180px;--rua:24px;
}
*{box-sizing:border-box}
/* A tela não é cinza chapado: sai de um azul frio embaixo da barra e abre
   para o claro. Dá profundidade ao topo sem enfeite e sem custo de render. */
/*
 * Inter, uma família só.
 *
 * O dinheiro era escrito em IBM Plex Mono. Monoespaçada alinha coluna, mas
 * resolve com forma de máquina de escrever um problema que a Inter resolve
 * com tabular-nums: os algarismos dela já têm todos a mesma largura, então
 * a coluna alinha igual e o número parece de relatório, não de terminal.
 * slashed-zero separa 0 de O em valor que vai para o contador.
 *
 * Monoespaçada fica só onde ela QUER dizer alguma coisa: o comando que se
 * digita no WhatsApp (code.cmd) — e lá vale a do sistema, sem baixar fonte.
 */
body{margin:0;font-family:Inter,system-ui,-apple-system,'Segoe UI',sans-serif;color:var(--tinta);-webkit-font-smoothing:antialiased;font-size:14px;
  background:var(--fundo);font-feature-settings:'cv11' 1,'ss01' 1}
.n{font-variant-numeric:tabular-nums lining-nums slashed-zero;font-feature-settings:'tnum' 1,'zero' 1;letter-spacing:-.01em}
/* Link é marinho, não verde. Verde neste sistema quer dizer "dinheiro que
   entrou" — se ele também for a cor de todo link, para de querer dizer isso. */
a{color:var(--marinho-3);text-decoration:none}
a:hover{color:var(--marinho-2)}
button{font:inherit}
:focus-visible{outline:2px solid var(--marinho-3);outline-offset:2px;border-radius:4px}

/* o logotipo (símbolo + nome): base de todas as páginas; cada lugar pinta o seu */
.marca{display:flex;align-items:center;gap:14px;min-width:0}
.logo{display:inline-flex;align-items:center;gap:9px;flex-shrink:0;color:#fff}
.logo .simbolo{display:block;flex-shrink:0}
.logo-nome{font-size:16px;letter-spacing:-.02em;white-space:nowrap}
.logo-nome b{font-weight:700}
.logo-nome span{font-weight:500;color:var(--menta)}

.env{max-width:var(--largura);margin:0 auto;padding:22px var(--rua) 56px;display:flex;flex-direction:column;gap:16px}

.secao{display:flex;align-items:flex-end;justify-content:space-between;gap:14px;flex-wrap:wrap;margin-top:14px}
.secao h1{margin:0;font-size:18px;font-weight:600;letter-spacing:-.015em}
.secao .dica{margin-top:3px;font-size:12.5px;color:var(--fraco)}

.periodo{display:flex;gap:2px;background:#fff;border:1px solid var(--borda);border-radius:9px;padding:3px;flex-wrap:wrap}
.periodo a{padding:7px 12px;border-radius:6px;font-size:12.5px;color:var(--meio);white-space:nowrap}
.periodo a.on{background:var(--tinta);color:#fff;font-weight:600}

/* o que fazer agora */
.acoes{display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:12px}
.acao{background:#fff;border:1px solid var(--borda);border-radius:11px;padding:15px 18px 16px;display:flex;gap:12px;align-items:flex-start}
.acao .ic{flex-shrink:0;width:30px;height:30px;border-radius:8px;display:flex;align-items:center;justify-content:center}
.acao.vermelho .ic{background:#FDF1EB;color:#C2410C}
.acao.ambar .ic{background:#FEF7E6;color:#946200}
.acao .niv{font-size:10.5px;font-weight:600;letter-spacing:.07em;text-transform:uppercase}
.acao.vermelho .niv{color:#C2410C}.acao.ambar .niv{color:#946200}
.acao .tit{margin-top:3px;font-size:14px;font-weight:600;line-height:1.35}
.acao .txt{margin-top:5px;font-size:12.5px;color:var(--meio);line-height:1.5}
.calmo{display:flex;align-items:center;gap:10px;background:#F1F8F5;border:1px solid #CFE6DC;border-radius:11px;padding:14px 18px;color:#0B5C42;font-size:13.5px}

/* cartões */
.cx{background:var(--papel);border:1px solid var(--borda);border-radius:var(--r-g);padding:20px 22px;min-width:0;box-shadow:var(--sombra)}
.cx h2{margin:0;font-size:13.5px;font-weight:600;letter-spacing:-.01em}
.cx .dica{margin-top:3px;font-size:12px;color:var(--fraco);line-height:1.45}
.cabeca{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}

.grade{display:grid;grid-template-columns:minmax(0,1.75fr) minmax(0,1fr);gap:16px;align-items:start}
.grade3{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:16px;align-items:stretch}
.verde{color:#0F7A57}.barro{color:#C2410C}.cinza{color:#6C737B}

/* números de cabeçalho do fluxo */
.mini{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:1px;background:var(--linha);border:1px solid var(--linha);border-radius:9px;overflow:hidden;margin-top:16px}
.mini>div{background:#fff;padding:11px 14px}
.mini .r{font-size:11px;color:var(--fraco);display:flex;align-items:center;gap:6px}
.mini .v{margin-top:4px;font-size:18px;font-weight:600;letter-spacing:-.01em}
.pt{display:inline-block;width:9px;height:9px;border-radius:2px;flex-shrink:0}
.ln{display:inline-block;width:14px;height:2px;border-radius:1px;background:var(--tinta);flex-shrink:0}

/* gráfico do fluxo */
.graf{position:relative;margin-top:18px}
.graf svg{display:block;width:100%;height:190px}
.eixo{display:flex;margin-top:6px}
.eixo span{flex:1 1 0;text-align:center;font-size:10.5px;color:#8A9199;min-width:0}
.eixo span.on{color:var(--tinta);font-weight:600}
.alvos{position:absolute;inset:0;display:flex}
.alvos div{flex:1 1 0;cursor:default;outline:none;border-radius:4px}
.alvos div:hover,.alvos div:focus-visible{background:rgba(21,24,29,.045)}
.dica-graf{position:absolute;pointer-events:none;background:var(--tinta);color:#fff;border-radius:7px;padding:9px 11px;font-size:12px;line-height:1.55;white-space:nowrap;transform:translate(-50%,6px);opacity:0;z-index:3;box-shadow:0 4px 14px rgba(21,24,29,.18)}
.dica-graf b{font-weight:600}
.leg{display:flex;gap:16px;flex-wrap:wrap;margin-top:12px;font-size:12px;color:var(--meio)}
.leg span{display:inline-flex;align-items:center;gap:6px}
.obs{margin-top:14px;display:flex;flex-direction:column;gap:8px}
.obs div{font-size:12.5px;color:var(--meio);line-height:1.5;padding-left:12px;border-left:2px solid var(--borda)}
.obs b{color:var(--tinta)}
details.tab{margin-top:12px;font-size:12.5px}
details.tab summary{cursor:pointer;color:var(--meio)}
details.tab table{width:100%;border-collapse:collapse;margin-top:8px}
details.tab th,details.tab td{padding:6px 8px;text-align:right;border-top:1px solid #F0F1F3;white-space:nowrap}
details.tab th:first-child,details.tab td:first-child{text-align:left}
details.tab th{font-weight:600;color:var(--fraco);font-size:11px}

/* listas */
.lista{margin-top:8px}
.lin{display:flex;align-items:flex-start;gap:12px;padding:12px 0;border-top:1px solid #F0F1F3}
.lin:first-child{border-top:0}
.lin .nome{font-size:13.5px;font-weight:500}
.lin .det{font-size:11.5px;margin-top:3px;line-height:1.45}
.lin .vl{margin-left:auto;font-weight:600;font-size:14px;white-space:nowrap;text-align:right}
/* carteira de cobrança: nome, quando, quanto e o botão — nessa ordem, porque
   é a ordem em que o dono decide se manda a mensagem agora ou não.
   Duas colunas em tela grande; uma embaixo da outra no celular. A media query
   mora aqui e não num style inline, senão o inline ganha dela e o celular fica
   com duas colunas de 150px. */
.duas{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;align-items:start}
.cob{display:flex;align-items:center;gap:12px;padding:11px 0;border-top:1px solid var(--linha)}
.cob:first-child{border-top:0}
.cob .pessoa{min-width:0;flex:1}
.cob .nm{font-size:13.5px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cob .qd{font-size:11.5px;color:var(--fraco);margin-top:2px}
.cob .vl{font-weight:600;font-size:14px;white-space:nowrap}
.zap{display:inline-flex;align-items:center;gap:6px;flex-shrink:0;height:32px;padding:0 12px;border-radius:8px;
  background:#1FA855;color:#fff;font-size:12.5px;font-weight:600;white-space:nowrap}
.zap:hover{background:#17864380;background:#178643;color:#fff}
/* sem telefone o botão continua servindo, mas não promete o que não pode */
.zap.sem{background:#fff;color:var(--meio);border:1px solid var(--borda)}
.zap.sem:hover{border-color:#1FA855;color:#178643;background:#fff}
.copiar{margin-top:6px;border:1px solid var(--borda);background:#fff;border-radius:6px;padding:4px 9px;font-size:11.5px;color:var(--tinta);cursor:pointer}
.copiar:hover{border-color:var(--tinta)}

/* kpis do retrovisor */
.kpis{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px}
.kpi{background:var(--papel);border:1px solid var(--borda);border-radius:var(--r-g);padding:16px 18px;box-shadow:var(--sombra)}
.kpi .rot{font-size:10.5px;font-weight:600;letter-spacing:.07em;color:var(--fraco);text-transform:uppercase}
.kpi .val{margin-top:7px;font-size:27px;font-weight:600;line-height:1.05;display:flex;align-items:baseline;gap:5px}
.cif{font-size:.6em;font-weight:500;color:#8A9199;letter-spacing:0}
.kpi .sub{margin-top:7px;font-size:12px;color:#6C737B;line-height:1.4}

.grande{margin-top:14px;display:flex;align-items:baseline;gap:6px;font-size:28px;font-weight:600;letter-spacing:-.02em}
.frase{margin-top:10px;font-size:13px;color:#3F454C;line-height:1.55}
.trilho{height:10px;background:var(--linha);border-radius:4px;overflow:hidden;margin-top:14px;display:flex;gap:2px}
.trilho i{display:block;height:100%;border-radius:4px}
.regua{display:flex;justify-content:space-between;margin-top:6px;font-size:11px;color:#8A9199}

.fatia{display:flex;gap:2px;height:28px;margin-top:14px;border-radius:5px;overflow:hidden}
.legv{margin-top:14px;display:flex;flex-direction:column;gap:9px}
.legv .it{display:flex;align-items:center;gap:9px;font-size:13px}
.legv .tx{flex-grow:1;color:var(--meio)}
.legv .vl{font-weight:600}
.nota{margin-top:16px;background:#F2F7F5;border-radius:8px;padding:12px 14px;font-size:13px;line-height:1.5}
.barras{display:flex;align-items:flex-end;gap:6px;height:54px}
.barras i{display:block;flex:1 1 0;background:#DCE0E4;border-radius:3px 3px 0 0;min-width:14px}
.barras i.agora{background:#0F7A57}
.meses{display:flex;gap:6px;margin-top:6px}
.meses span{flex:1 1 0;text-align:center;font-size:10px;color:#8A9199;min-width:14px}
.reg{height:1px;background:var(--linha);margin:16px 0}

.dias{display:flex;align-items:flex-end;gap:5px;height:46px;margin-top:14px}
.dias i{display:block;flex:1 1 0;background:#DCE0E4;border-radius:3px 3px 0 0}
.dias i.melhor{background:#0F7A57}
.dias i.pior{background:#8A9199}
.rotdias{display:flex;gap:5px;margin-top:5px}
.rotdias span{flex:1 1 0;text-align:center;font-size:10px;color:#8A9199}

/* Selo de status. O neutro existe porque "não sei" não é "atenção": pintar de
   âmbar quem ainda não tem histórico acusa de atraso quem nunca atrasou. */
.selo{display:inline-flex;align-items:center;gap:5px;font-size:11.5px;font-weight:600;border-radius:999px;padding:3px 10px;border:1px solid transparent}
.selo.bom{background:#EAF5F0;color:#0B5C42;border-color:#CFE6DC}
.selo.med{background:#FEF7E6;color:#7A5200;border-color:#EFDFB8}
.selo.alto{background:#FDF1EB;color:#A8380A;border-color:#F2D2C2}
.selo.neutro{background:#F1F4F9;color:var(--meio);border-color:#E2E7EF;font-weight:500}

.vazio{padding:22px 4px 8px;color:var(--fraco);font-size:13px;line-height:1.6}
.vazio b{color:var(--tinta);font-weight:600}
code.cmd{font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12px;background:#EFF2F7;border-radius:5px;padding:2px 6px;color:var(--marinho)}

.bt{display:inline-flex;align-items:center;justify-content:center;min-height:40px;padding:0 16px;border-radius:8px;background:var(--marinho);color:#fff;font-size:13px;font-weight:600;white-space:nowrap}
.bt:hover{background:var(--marinho-2);color:#fff}

/* plano: o selo do topo leva para /planos, onde estão os dias restantes.
   Sobre o marinho, o estado vira a cor da borda e do prazo — pastel de fundo
   claro em barra escura fica com cara de erro de renderização. */
.plano{display:inline-flex;align-items:center;gap:6px;font-size:11.5px;font-weight:600;border-radius:999px;padding:2px 9px;background:#EEF1F5;color:var(--meio);white-space:nowrap;border:1px solid transparent;max-width:100%;overflow:hidden;text-overflow:ellipsis}
.plano:hover{background:#E4E8EE;color:var(--tinta)}
.plano .prazo{font-weight:500;color:var(--fraco)}
.plano.teste{background:#EAF5F0;color:#0B5C42}
.plano.teste .prazo{color:#0F7A57}
.plano.perto{background:#FEF7E6;color:#7A5200}
.plano.perto .prazo{color:#946200}
.plano.venceu{background:#FDF1EB;color:#A8380A}
.plano.venceu .prazo{color:#C2410C}

/* /planos, quando a pessoa está logada: a assinatura antes da tabela */
.assin{background:var(--papel);border:1px solid var(--borda);border-radius:var(--r-g);padding:22px 24px;box-shadow:var(--sombra);display:grid;grid-template-columns:minmax(0,1.3fr) minmax(0,1fr);gap:28px;align-items:center}
.assin .rot{font-size:10.5px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;color:var(--fraco)}
.assin .nome{margin-top:6px;font-size:26px;font-weight:600;letter-spacing:-.02em;display:flex;align-items:baseline;gap:10px;flex-wrap:wrap}
.assin .ciclo{font-size:12px;font-weight:600;letter-spacing:.04em;text-transform:uppercase;color:var(--meio);background:#F1F2F4;border-radius:6px;padding:3px 9px}
.assin .linha2{margin-top:8px;font-size:13.5px;color:var(--meio);line-height:1.6}
.assin .dias{font-size:40px;font-weight:600;letter-spacing:-.03em;line-height:1;display:flex;align-items:baseline;gap:8px}
.assin .dias small{font-size:14px;font-weight:500;color:var(--fraco);letter-spacing:0}
.assin .trilho2{height:8px;background:var(--linha);border-radius:99px;overflow:hidden;margin-top:14px}
.assin .trilho2 i{display:block;height:100%;background:var(--entra);border-radius:99px}
.assin.perto .trilho2 i{background:#C79A00}
.assin.venceu .trilho2 i{background:var(--barro)}
.assin .quando{margin-top:9px;font-size:12px;color:var(--fraco);display:flex;justify-content:space-between;gap:12px}
@media(max-width:760px){.assin{grid-template-columns:1fr;gap:18px}}
.tranca{background:#fff;border:1px dashed #C9CED4;border-radius:12px;padding:22px 24px;display:grid;grid-template-columns:1fr auto;gap:18px;align-items:center}
.tranca h2{margin:0;font-size:15px}
.tranca ul{margin:10px 0 0;padding-left:18px;font-size:13px;color:#3F454C;line-height:1.75}
@media(max-width:600px){.tranca{grid-template-columns:1fr}}


/* relatórios */
.volta{font-size:12.5px;color:var(--meio)}
.tiles{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:12px}
.tile{background:#fff;border:1px solid var(--borda);border-radius:11px;padding:14px 16px}
.tile .rot{font-size:10.5px;font-weight:600;letter-spacing:.07em;color:var(--fraco);text-transform:uppercase}
.tile .val{margin-top:6px;font-size:21px;font-weight:600;letter-spacing:-.01em}
.tile .sub{margin-top:4px;font-size:12px;color:#6C737B}
.cards{display:grid;grid-template-columns:repeat(auto-fill,minmax(300px,1fr));gap:12px}
.card{display:block;background:#fff;border:1px solid var(--borda);border-radius:11px;padding:16px 18px;color:var(--tinta)}
.card:hover{border-color:var(--tinta);color:var(--tinta)}
.card .t{font-size:14.5px;font-weight:600}
.card .f{margin-top:3px;font-size:12.5px;color:#6C737B}
.card .num{margin-top:12px;font-size:19px;font-weight:600}
.card .cmd{margin-top:10px}
/* tabela larga rola dentro do cartão; a página nunca rola de lado */
.cx.tab{overflow-x:auto}
.selo{white-space:nowrap}

/*
 * As tabelas — a parte densa do sistema, e a que mais se olha.
 *
 * Quatro decisões, todas para o olho não perder a linha com oito colunas:
 *   · o cabeçalho é uma FAIXA, não um texto solto: fundo frio e uma régua
 *     embaixo dizem onde acaba o rótulo e começa o dado;
 *   · a linha inteira acende no hover. Com a largura de uma tela cheia, ler
 *     "Carlos Ribeiro" à esquerda e "41 dias" à direita sem guia é chute;
 *   · sem zebra. Listra + divisória + hover é ruído em três camadas; a
 *     divisória de 1px já separa, e a listra brigaria com o realce da linha;
 *   · alinhamento ao MEIO. Célula com duas linhas (valor e "41 dias") deixa
 *     a linha inteira torta quando tudo está preso no topo.
 */
table.rel{width:100%;border-collapse:collapse;font-size:13px}
table.rel thead th{
  font-size:10.5px;font-weight:600;letter-spacing:.07em;text-transform:uppercase;
  color:var(--fraco);text-align:left;padding:11px 12px;white-space:nowrap;
  background:#F6F8FC;border-top:1px solid var(--borda);border-bottom:1px solid var(--borda)}
table.rel thead th:first-child{border-left:1px solid var(--borda);border-radius:7px 0 0 7px}
table.rel thead th:last-child{border-right:1px solid var(--borda);border-radius:0 7px 7px 0}
table.rel td{padding:12px;border-bottom:1px solid var(--linha);vertical-align:middle;line-height:1.45}
table.rel tbody tr:last-child td{border-bottom:0}
table.rel tbody tr{transition:background .12s ease}
table.rel tbody tr:hover td{background:#F7F9FD}
/* o nome é a chave da linha: é por ele que se procura */
table.rel tbody td:first-child{font-weight:600;color:var(--tinta)}
table.rel .d{text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums lining-nums}
/* "—" é ausência de dado, não um valor: não pode ter o peso de um */
table.rel td .cinza{color:var(--apagado)}
table.rel tfoot td{border-top:2px solid var(--borda);border-bottom:0;font-weight:600;background:#F6F8FC;padding-top:13px;padding-bottom:13px}
table.rel tfoot td:first-child{border-radius:0 0 0 7px}
table.rel tfoot td:last-child{border-radius:0 0 7px 0}
.grupo{margin-top:18px;font-size:12px;font-weight:600;color:var(--meio);display:flex;justify-content:space-between;gap:10px;padding:0 10px 6px}
.grupo.barro{color:#C2410C}
.idades{display:flex;gap:2px;height:14px;border-radius:4px;overflow:hidden;margin-top:14px}
.idades i{display:block;height:100%}
.leg2{display:flex;gap:14px;flex-wrap:wrap;margin-top:10px;font-size:12px;color:var(--meio)}
.leg2 span{display:inline-flex;align-items:center;gap:6px}
.devedor{border-top:1px solid #F0F1F3;padding:16px 0}
.devedor:first-child{border-top:0}
.devedor .cab{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.acoesrel{display:flex;gap:8px;flex-wrap:wrap}
.bt2{display:inline-flex;align-items:center;height:34px;padding:0 12px;border:1px solid var(--borda);border-radius:8px;background:#fff;font-size:12.5px;color:var(--tinta)}
.bt2:hover{border-color:var(--tinta);color:var(--tinta)}
.cadf{background:#fff;border:1px solid var(--borda);border-radius:12px;padding:14px 16px;margin:0 0 14px}
.cadf label{display:block;font-size:12.5px;font-weight:600;color:var(--tinta);margin-bottom:8px}
.cadf .linha{display:flex;gap:8px}
.cadf input{flex:1;min-width:0;font:inherit;font-size:16px;padding:8px 12px;border:1.5px solid #C9CED4;border-radius:9px;background:#fff}
.cadf input:focus{outline:none;border-color:var(--marinho-3);box-shadow:0 0 0 3px rgba(46,85,132,.12)}
.cadf button{cursor:pointer;height:auto}
.aviso{background:#FEF7E6;border:1px solid #EBD9AE;color:#6B4E00;border-radius:10px;padding:12px 16px;font-size:13px}

.pe{max-width:1180px;margin:0 auto;padding:0 24px 40px;display:flex;justify-content:space-between;gap:16px;font-size:11.5px;color:var(--fraco);flex-wrap:wrap}

/* monitor grande: aproveita a largura em vez de deixar tudo no meio */
@media(min-width:1500px){
  :root{--largura:1400px}
}
@media(max-width:1000px){
  .grade{grid-template-columns:1fr}
  .grade3{grid-template-columns:1fr}
  .duas{grid-template-columns:1fr}
  .kpis{grid-template-columns:repeat(2,minmax(0,1fr))}
}
/* no celular a linha de cobrança empilha: nome em cima, valor e botão embaixo.
   Espremer nome, data, valor e botão em 375px não deixa ler nenhum dos quatro. */
@media(max-width:560px){
  .cob{flex-wrap:wrap;row-gap:8px}
  .cob .pessoa{flex-basis:100%}
  .cob .vl{margin-left:0}
  .cob .zap{margin-left:auto}
}
/* no celular fica só o símbolo: a linha é do nome do negócio */
@media(max-width:560px){
  .logo-nome{display:none}
  .marca{gap:10px}
}
@media(max-width:600px){
  .tiles{grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
  .tile .val{font-size:18px}
  /* no celular cada linha vira um cartão: rótulo à esquerda, dado à direita.
     A primeira célula é o título do cartão, não mais um par rótulo/valor. */
  table.rel thead{display:none}
  table.rel,table.rel tbody,table.rel tr,table.rel td,table.rel tfoot{display:block;width:100%}
  table.rel tbody tr{border:1px solid var(--borda);border-radius:var(--r);padding:10px 12px;margin-bottom:10px;background:var(--papel)}
  table.rel tbody tr:hover td{background:transparent}
  /* flex-end + margin-right:auto no rótulo, e não space-between: célula com
     duas partes ("2" e "de 2") tem que ficar junta à direita, não espalhada */
  table.rel td{border:0;padding:4px 0;display:flex;justify-content:flex-end;align-items:baseline;gap:6px;text-align:right}
  table.rel td::before{content:attr(data-r);color:var(--fraco);font-size:11.5px;text-align:left;flex-shrink:0;margin-right:auto;padding-right:10px}
  table.rel tbody td:first-child{font-size:14.5px;padding-bottom:8px;margin-bottom:4px;border-bottom:1px solid var(--linha);display:block;text-align:left}
  table.rel tbody td:first-child::before{display:none}
  table.rel td.d{text-align:right}
  table.rel tfoot td{background:transparent;border:0;padding:4px 0}
  table.rel tfoot tr{border-top:2px solid var(--borda);padding-top:8px}
  .env{padding:14px 16px 40px;gap:12px}
  .mini{grid-template-columns:repeat(2,minmax(0,1fr))}
  .kpis{gap:10px}
  .kpi .val{font-size:23px}
  .cx{padding:16px}
  .graf svg{height:160px}
  .eixo span:nth-child(even){visibility:hidden}
  .pe{padding:0 16px 32px}
  :root{--rua:16px}
}

/* ================================================================ a casca
 *
 * Três peças, o mesmo HTML no computador e no celular (sem script):
 *   · MENU LATERAL claro, com ícone e rótulo, agrupado por tarefa. No celular
 *     vira gaveta (o "Menu" da barra de baixo é um checkbox com label);
 *   · BARRA DO TOPO: a pergunta (o que o WhatsApp entende, o site entende),
 *     o "+ Novo" (toda ação de criar a um clique de qualquer tela), o atalho
 *     para o WhatsApp e a conta;
 *   · BARRA DE BAIXO no celular: Início, Vendas, + Novo, Dinheiro, Menu — o
 *     polegar alcança tudo o que se faz todo dia.
 */
.menu-abre{position:absolute;opacity:0;pointer-events:none;width:1px;height:1px}
body:has(.lat){padding-left:var(--lat)}
.lat{position:fixed;top:0;bottom:0;left:0;width:var(--lat);background:var(--papel);border-right:1px solid var(--borda);display:flex;flex-direction:column;z-index:30;overflow-y:auto;scrollbar-width:thin}
.lat-marca{display:flex;align-items:center;justify-content:space-between;padding:18px 18px 12px}
.lat-marca .logo{color:var(--marinho)}
.lat-marca .logo-nome{display:inline!important;font-size:16.5px}
.lat-marca .logo-nome span{color:var(--entra)}
.lat-fecha{display:none;cursor:pointer;color:var(--fraco);padding:6px;border-radius:8px}
.lat-emp{margin:2px 12px 8px;padding:10px 12px;border:1px solid var(--borda);border-radius:12px;display:flex;gap:10px;align-items:center;background:var(--suave);min-width:0}
.av{flex-shrink:0;width:34px;height:34px;border-radius:10px;background:var(--marinho);color:#fff;display:grid;place-items:center;font-weight:700;font-size:13px;letter-spacing:.02em}
.lat-emp .nm{font-size:13.5px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;letter-spacing:-.01em}
.lat-emp .pl{margin-top:3px}
.lat-nav{padding:4px 12px 14px;display:flex;flex-direction:column;flex:1}
.lat-nav .grupo{display:flex;flex-direction:column;gap:1px;margin-top:10px}
.lat-nav .grupo:first-child{margin-top:4px}
.lat-nav .rot{font-size:11px;font-weight:600;color:var(--apagado);padding:6px 10px 4px;letter-spacing:.02em}
.lat-nav a{display:flex;align-items:center;gap:11px;padding:7px 10px;border-radius:9px;color:var(--meio);font-size:14px;font-weight:500;white-space:nowrap;position:relative}
.lat-nav a svg{color:#8791A3;flex-shrink:0}
.lat-nav a:hover{background:#F2F4F7;color:var(--tinta)}
.lat-nav a:hover svg{color:var(--meio)}
.lat-nav a.on{background:var(--realce);color:var(--marinho);font-weight:600}
.lat-nav a.on svg{color:var(--marinho-3)}
.lat-nav a.on::before{content:'';position:absolute;left:-12px;top:8px;bottom:8px;width:3px;border-radius:0 3px 3px 0;background:var(--marinho-3)}
.lat-pe{border-top:1px solid var(--borda);padding:12px 12px 14px}
.lat-ajuda{display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:12px;background:#F1F8F4;color:#0B5C42;font-size:12.5px;line-height:1.4}
.lat-ajuda svg{color:#1FA855;flex-shrink:0}
.lat-ajuda b{display:block;font-size:13px}
.veu{display:none}

/* a barra do topo: fica, rolando ou não, e deixa ver o conteúdo por baixo */
.barra-topo{position:sticky;top:0;z-index:20;height:64px;display:flex;align-items:center;gap:12px;padding:0 28px;background:rgba(244,246,249,.86);-webkit-backdrop-filter:saturate(180%) blur(10px);backdrop-filter:saturate(180%) blur(10px);border-bottom:1px solid var(--borda)}
.barra-topo .menu-bt{display:none}
.busca-global{flex:1;min-width:0;max-width:600px;display:flex;align-items:center;gap:10px;height:42px;padding:0 8px 0 14px;border:1px solid var(--borda);border-radius:12px;background:#fff;box-shadow:var(--sombra);transition:border-color .15s,box-shadow .15s}
.busca-global:focus-within{border-color:var(--marinho-3);box-shadow:0 0 0 4px rgba(46,85,132,.10)}
.busca-global svg{color:var(--marinho-3);flex-shrink:0}
.busca-global input{flex:1;min-width:0;border:0;outline:0;background:transparent;font:inherit;font-size:14px;color:var(--tinta)}
.busca-global input::placeholder{color:var(--fraco)}
.busca-global kbd{font:600 11px Inter,system-ui,sans-serif;color:var(--fraco);border:1px solid var(--borda);border-bottom-width:2px;border-radius:6px;padding:2px 6px;background:var(--suave);white-space:nowrap}
.barra-acoes{margin-left:auto;display:flex;align-items:center;gap:8px}
.zap-bt{display:inline-flex;align-items:center;gap:7px;height:40px;padding:0 13px;border-radius:10px;border:1px solid #CDE9D8;background:#F1FAF4;color:#0B6B37;font-size:13px;font-weight:600;white-space:nowrap}
.zap-bt:hover{background:#E3F5EA;color:#08572C}
.zap-bt svg{color:#1FA855}

/* menus que abrem (details): "+ Novo" e a conta */
details.pop{position:relative}
details.pop>summary{list-style:none;cursor:pointer}
details.pop>summary::-webkit-details-marker{display:none}
.bt-novo{display:inline-flex;align-items:center;gap:6px;height:40px;padding:0 15px 0 12px;border-radius:10px;background:var(--marinho);color:#fff;font-size:13.5px;font-weight:600;white-space:nowrap;box-shadow:0 1px 2px rgba(16,24,40,.12)}
.bt-novo:hover,details.pop[open]>.bt-novo{background:var(--marinho-2)}
.conta-bt{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;background:#fff;border:1px solid var(--borda)}
.conta-bt .av{width:30px;height:30px;border-radius:9px;font-size:12px}
.pop-caixa{position:absolute;right:0;top:calc(100% + 8px);min-width:260px;background:#fff;border:1px solid var(--borda);border-radius:14px;box-shadow:var(--sombra-menu);padding:6px;z-index:45}
.pop-caixa .tit{font-size:11px;font-weight:600;color:var(--apagado);padding:8px 10px 4px}
.pop-caixa a{display:flex;align-items:center;gap:11px;padding:9px 10px;border-radius:9px;color:var(--tinta);font-size:13.5px;font-weight:500}
.pop-caixa a:hover{background:#F2F4F7;color:var(--tinta)}
.pop-caixa a .ico{flex-shrink:0;width:32px;height:32px;border-radius:9px;display:grid;place-items:center;background:var(--realce);color:var(--marinho-3)}
.pop-caixa a small{display:block;font-size:12px;font-weight:400;color:var(--fraco);margin-top:1px}
.pop-caixa .eu{padding:10px 10px 10px;border-bottom:1px solid var(--linha);margin-bottom:4px}
.pop-caixa .eu b{display:block;font-size:14px}
.pop-caixa .eu span{font-size:12.5px;color:var(--fraco)}
.pop-caixa hr{border:0;border-top:1px solid var(--linha);margin:4px 0}

/* somente leitura: a faixa fica logo abaixo da barra, com o caminho de volta */
.so-leitura{background:#FEF7E6;border-bottom:1px solid #EBD9AE;color:#6B4E00;font-size:13px;padding:10px 28px}
.so-leitura a{color:#6B4E00;text-decoration:underline;font-weight:600}

.tabbar{display:none}

@media(min-width:1500px){.barra-topo,.so-leitura{padding-left:40px;padding-right:40px}}
@media(max-width:1023px){
  body:has(.lat){padding-left:0;padding-bottom:calc(72px + env(safe-area-inset-bottom))}
  .lat{width:min(300px,86vw);transform:translateX(-102%);transition:transform .22s ease;box-shadow:var(--sombra-menu);z-index:60}
  .menu-abre:checked~.lat{transform:none}
  .lat-fecha{display:inline-flex}
  .veu{position:fixed;inset:0;background:rgba(15,27,45,.42);z-index:55;cursor:pointer}
  .menu-abre:checked~.veu{display:block}
  .barra-topo{height:60px;padding:0 14px;gap:8px}
  .barra-topo .menu-bt{display:grid;place-items:center;width:40px;height:40px;border-radius:12px;border:1px solid var(--borda);background:#fff;color:var(--tinta);cursor:pointer;flex-shrink:0}
  .busca-global{height:40px}
  .busca-global kbd,.barra-acoes .bt-novo-pop,.zap-bt span{display:none}
  .zap-bt{width:40px;padding:0;justify-content:center}
  .so-leitura{padding:10px 16px}
  .tabbar{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));position:fixed;left:0;right:0;bottom:0;z-index:50;background:rgba(255,255,255,.96);-webkit-backdrop-filter:blur(10px);backdrop-filter:blur(10px);border-top:1px solid var(--borda);padding:6px 4px calc(6px + env(safe-area-inset-bottom))}
  .tabbar>a,.tabbar>label,.tabbar>details>summary{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:3px;height:54px;font-size:11px;font-weight:500;color:var(--fraco);cursor:pointer;border-radius:12px}
  .tabbar>a.on,.tabbar>a[aria-current]{color:var(--marinho)}
  .tabbar>a.on svg{color:var(--marinho-3)}
  .tabbar .circ{display:grid;place-items:center;width:46px;height:46px;border-radius:15px;background:var(--marinho);color:#fff;margin-top:-20px;box-shadow:0 6px 16px -4px rgba(18,38,63,.45)}
  .tabbar details.pop{display:flex;justify-content:center}
  .tabbar details.pop>summary{width:100%}
  .tabbar .pop-caixa{top:auto;bottom:calc(100% + 12px);right:auto;left:50%;transform:translateX(-50%);width:min(320px,92vw)}
  .tabbar .vazio-tab{visibility:hidden}
}
@media(max-width:420px){.busca-global input::placeholder{font-size:13px}.busca-global{padding:0 8px 0 11px;gap:7px}}
@media(max-width:600px){
  /* no celular as sugestões rolam de lado numa linha só, e a lista de passos mostra só o que falta */
  body .sugestoes{flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;margin:0 -14px;padding:0 14px 2px}
  body .sugestoes::-webkit-scrollbar{display:none}
  body .sugestoes a,body .sugestoes .r{flex-shrink:0;white-space:nowrap}
  body .passos-ini li.ok{display:none}
  body .ola h1{font-size:22px}
  body .ola .rapidas{width:100%}
  body .ola .rapidas>*{flex:1;justify-content:center}
}

/* ================================================================ componentes (v2)
 * Mais ar, menos caixa-alta: rótulo em caixa alta pequena se lê como código;
 * frase normal se lê como frase. Número grande e firme; o resto recua.
 */
.env{max-width:var(--largura);padding:26px 28px 64px;gap:18px}
@media(min-width:1500px){.env{padding-left:40px;padding-right:40px}}
.secao{margin-top:10px}
.secao h1{font-size:19px;font-weight:650;letter-spacing:-.02em}
.secao .dica{font-size:13px}
.cx{border-radius:var(--r-g);padding:20px 22px;box-shadow:var(--sombra)}
.cx h2{font-size:14.5px;font-weight:600}
.cx .dica{font-size:12.5px}
.kpis{gap:14px}
.kpi{border-radius:var(--r-g);padding:18px 20px}
.kpi .rot,.tile .rot,.assin .rot{font-size:12.5px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--fraco)}
.kpi .val{margin-top:8px;font-size:28px;font-weight:650;letter-spacing:-.025em}
.kpi .sub{font-size:12.5px;color:var(--fraco)}
.tile{border-radius:var(--r-g);padding:16px 18px;box-shadow:var(--sombra)}
.tile .val{font-size:23px;font-weight:650;letter-spacing:-.02em}
.acao{border-radius:var(--r-g);padding:16px 18px;box-shadow:var(--sombra)}
.acao .niv{letter-spacing:.02em;text-transform:none;font-size:12px}
.calmo{border-radius:var(--r-g)}
.periodo{border-radius:11px;padding:3px;background:#EEF1F5;border-color:transparent}
.periodo a{border-radius:8px;font-weight:500;padding:7px 13px}
.periodo a.on{background:#fff;color:var(--tinta);font-weight:600;box-shadow:0 1px 3px rgba(16,24,40,.12)}
.bt{min-height:40px;border-radius:10px;font-size:13.5px}
.bt2{height:38px;border-radius:10px;font-size:13px;font-weight:500;padding:0 13px;gap:6px}
.bt2:hover{border-color:#C9D0DA;background:var(--suave)}
.bt3{display:inline-flex;align-items:center;gap:7px;min-height:40px;padding:0 14px;border-radius:10px;font-size:13px;font-weight:600;cursor:pointer;border:1px solid var(--borda);background:#fff;color:var(--tinta);white-space:nowrap}
.bt3.forte{background:var(--marinho);border-color:var(--marinho);color:#fff}
.selo{font-weight:600;font-size:12px;padding:3px 10px}
table.rel{font-size:13.5px}
table.rel thead th{font-size:12px;font-weight:500;letter-spacing:0;text-transform:none;color:var(--fraco);background:var(--suave);padding:11px 14px}
table.rel td{padding:13px 14px}
table.rel tbody tr:hover td{background:#F9FAFC}
.cad,.imp-det{border-radius:var(--r-g)!important}
/* rótulos das telas: frase normal, não CAIXA ALTA espaçada (o documento que vai
   para o cliente — orçamento, fatura, nota — continua com o estilo formal dele).
   "body" na frente porque o estilo de cada tela vem depois deste. */
body .cad .c label,body .campo label,body .doc label,body .tab-pag th,body .conc .quadro .r,body .fichas .r,body .tres .r,
body .hoje .fita .r,body .ind .r,body .dados-nota div .r,body .itens-fiscais th,body .receber .quadro .r,body .itens-orc th{
  text-transform:none;letter-spacing:0;font-size:12.5px;font-weight:500;color:var(--fraco)}
body .mesnav .atual{text-transform:none;letter-spacing:-.01em;font-size:13px}
.selo2{white-space:nowrap}
.pe{padding:8px 28px 40px;max-width:var(--largura)}
@media(max-width:600px){
  .env{padding:16px 14px 32px;gap:14px}
  .kpi .val{font-size:24px}
  .pe{padding:8px 16px 28px}
}

/* ================================================================ cabeçalho do início */
.ola{display:flex;align-items:flex-end;justify-content:space-between;gap:16px;flex-wrap:wrap}
.ola h1{margin:0;font-size:24px;font-weight:650;letter-spacing:-.025em}
.ola .dt{margin-top:4px;font-size:13.5px;color:var(--fraco)}
.ola .rapidas{display:flex;gap:8px;flex-wrap:wrap}
.sugestoes{display:flex;flex-wrap:wrap;gap:8px;align-items:center}
.sugestoes .r{font-size:12.5px;color:var(--fraco);display:inline-flex;align-items:center;gap:6px}
.sugestoes .r svg{color:var(--marinho-3)}
.sugestoes a{font-size:12.5px;padding:6px 11px;border-radius:99px;background:#fff;border:1px solid var(--borda);color:var(--meio)}
.sugestoes a:hover{border-color:#C9D0DA;color:var(--tinta)}
@media print{.lat,.barra-topo,.tabbar,.veu,.so-leitura{display:none!important}body{padding:0!important}}
`;

export function moldura(titulo, corpo, nonce = null, script = '', meta = null) {
  // páginas públicas de venda (meta.indexar) aparecem no Google e no link compartilhado;
  // todo o resto (painel, console, documentos) continua fora dos buscadores
  const publica = meta?.indexar ? `<meta name="robots" content="index, follow">
<meta name="description" content="${esc(meta.descricao ?? '')}">
${meta.url ? `<link rel="canonical" href="${esc(meta.url)}">` : ''}
<meta property="og:type" content="website">
<meta property="og:site_name" content="${esc(NOME)}">
<meta property="og:title" content="${esc(titulo)}">
<meta property="og:description" content="${esc(meta.descricao ?? '')}">
${meta.url ? `<meta property="og:url" content="${esc(meta.url)}">` : ''}
<meta name="twitter:card" content="summary">` : '<meta name="robots" content="noindex, nofollow">';
  return `<!doctype html>
<html lang="pt-BR"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
${publica}
<meta name="color-scheme" content="light">
<title>${esc(titulo && !titulo.includes(NOME) ? `${titulo} · ${NOME}` : (titulo || NOME))}</title>
<link rel="icon" type="image/svg+xml" href="${FAVICON}">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&display=swap">
<style>${ESTILO}</style>
</head><body>${corpo}${(() => {
    // páginas logadas (com a barra do topo) ganham os atalhos da casca
    const tudo = (corpo.includes('barra-topo') ? SCRIPT_CASCA : '') + (script ?? '');
    return tudo ? `<script${nonce ? ` nonce="${esc(nonce)}"` : ''}>${tudo}</script>` : '';
  })()}</body></html>`;
}

/**
 * Atalhos da casca, sem os quais tudo continua funcionando:
 *   · Ctrl+K / ⌘K (ou "/") põe o cursor na pergunta;
 *   · Esc ou um clique fora fecha o "+ Novo" e a conta; abrir um fecha o outro.
 */
const SCRIPT_CASCA = `
(function(){
  var menus=document.querySelectorAll('details.pop');
  function fecha(exceto){menus.forEach(function(m){if(m!==exceto)m.removeAttribute('open');});}
  menus.forEach(function(m){m.addEventListener('toggle',function(){if(m.open)fecha(m);});});
  document.addEventListener('click',function(e){if(!e.target.closest('details.pop'))fecha(null);});
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape'){fecha(null);var c=document.getElementById('menu-abre');if(c)c.checked=false;}
    var alvo=e.target&&e.target.tagName;var digitando=alvo==='INPUT'||alvo==='TEXTAREA'||alvo==='SELECT'||(e.target&&e.target.isContentEditable);
    if(((e.ctrlKey||e.metaKey)&&(e.key==='k'||e.key==='K'))||(e.key==='/'&&!digitando)){
      var b=document.querySelector('[data-busca]');if(b){e.preventDefault();b.focus();b.select();}
    }
  });
  if(/Mac|iPhone|iPad/.test(navigator.platform||'')){document.querySelectorAll('.busca-global kbd').forEach(function(k){k.textContent='⌘K';});}
})();
`;

/** `extra` é HTML confiável, montado pelo próprio servidor — nunca texto do usuário. */
export function paginaSimples({ titulo, mensagem, detalhe = '', extra = '' }) {
  return moldura(titulo, `
<div class="env" style="max-width:480px;padding-top:88px">
  <div class="cx" style="text-align:center;padding:32px 28px">
    <div style="font-size:17px;font-weight:600">${esc(mensagem)}</div>
    ${detalhe ? `<div style="margin-top:10px;font-size:13.5px;color:#6C737B;line-height:1.55">${esc(detalhe)}</div>` : ''}
    ${extra}
  </div>
</div>`);
}

const cifra = (v) => `<span class="cif">R$</span><span class="n">${numero(v)}</span>`;

/**
 * O cabeçalho de toda página logada. A caixa de busca entende as mesmas
 * palavras do WhatsApp ("inadimplentes", "contas a pagar", "vendas semana").
 */
/**
 * As abas do site, na ordem das perguntas que o dono faz: como estou hoje,
 * quem trabalha comigo, quem compra, o que vendo, quem me fornece, o dinheiro,
 * o que tem guardado, os relatórios e o que foi lançado.
 *
 * Histórico fecha a fila, encostado na busca: é para onde se vai depois de
 * lançar errado, não um lugar por onde se começa o dia.
 */
export const ABAS = [
  ['painel', 'Painel'],
  ['comando', 'Command Center'],
  ['empresa', 'Minha Empresa'],
  ['equipe', 'Minha Equipe'],
  ['clientes', 'Clientes'],
  ['produtos', 'Produtos'],
  ['servicos', 'Serviços'],
  ['vendas', 'Minhas Vendas'],
  ['orcamentos', 'Orçamentos'],
  ['fiscal', 'Notas Fiscais'],
  ['fornecedores', 'Fornecedores'],
  ['financeiro', 'Financeiro'],
  ['estoque', 'Estoque'],
  ['relatorios', 'Relatórios'],
  ['historico', 'Histórico'],
  ['contador', 'Contador e impostos'],
  ['pdv', 'PDV · Caixa'],
  ['crm', 'CRM'],
];

/** O menu agrupado: o que a pessoa faz, na ordem em que faz. */
export const GRUPOS_DO_MENU = [
  ['', ['painel', 'comando']],
  ['Vender', ['pdv', 'vendas', 'orcamentos', 'fiscal', 'clientes', 'crm']],
  ['Dinheiro', ['financeiro', 'contador']],
  ['Catálogo', ['produtos', 'servicos', 'estoque', 'fornecedores']],
  ['Análise', ['relatorios', 'historico']],
  ['Empresa', ['empresa', 'equipe']],
];

/** O selo do plano: nome e, quando há vencimento, quanto falta. */
export function seloDoPlano(plano, destino = '/planos') {
  if (!plano) return '';
  const prazo = (t) => `<span class="prazo">${t}</span>`;
  if (plano.emTeste) {
    const d = plano.testeRestam;
    return `<a class="plano teste" href="${destino}" title="Teste grátis até ${ddmm(plano.testeAte)}">${esc(plano.nome)}${prazo(d === 0 ? 'último dia de teste' : `teste · ${d} ${d === 1 ? 'dia' : 'dias'}`)}</a>`;
  }
  if (plano.venceu) return `<a class="plano venceu" href="${destino}">${esc(plano.nome)}${prazo('plano vencido')}</a>`;
  if (plano.emAtraso) return `<a class="plano venceu" href="${destino}" title="Pagamento atrasado">${esc(plano.nome)}${prazo('pagamento atrasado')}</a>`;
  if (plano.restam === null || plano.restam === undefined) return `<a class="plano" href="${destino}">${esc(plano.nome)}</a>`;
  const d = plano.restam;
  const texto = d === 0 ? 'vence hoje' : d === 1 ? 'vence amanhã' : `${d} dias`;
  return `<a class="plano${plano.perto ? ' perto' : ''}" href="${destino}" title="Vence em ${ddmm(plano.ate)}">${esc(plano.nome)}${prazo(texto)}</a>`;
}

/**
 * O cabeçalho de toda página logada.
 *
 * Sem caixa de busca aqui: o campo grande de "Pergunte qualquer coisa sobre
 * sua empresa" já abre o painel e a página /perguntar. Dois campos de busca na
 * mesma tela fazem a pessoa hesitar sobre qual dos dois é o certo.
 */
/** Iniciais para o avatar: "Estilo Moda" → EM, "Marcos" → MA. */
const iniciais = (t) => {
  const p = String(t ?? '').trim().split(/\s+/).filter((x) => /[\p{L}\p{N}]/u.test(x));
  if (!p.length) return 'Z';
  return (p.length === 1 ? p[0].slice(0, 2) : p[0][0] + p[p.length - 1][0]).toUpperCase();
};

/**
 * O "+ Novo": toda ação de criar, a um clique de qualquer tela. Cada item só
 * aparece para quem tem a permissão (perfis.js) — o vendedor vê venda,
 * orçamento e cliente; nunca um link para onde não pode entrar.
 */
const CRIAR = [
  ['/pdv', 'Abrir o PDV (caixa)', 'Balcão: leitor, troco, Pix e cartão', 'vendas.lancar', 'pdv', 'pdv'],
  ['/vendas?novo=1', 'Nova venda', 'Baixa o estoque e entra no caixa', 'vendas.lancar', 'vendas'],
  ['/orcamentos/novo', 'Novo orçamento', 'O cliente aprova pelo link', 'orcamentos.editar', 'orcamentos'],
  ['/financeiro/receber', 'Receber de cliente', 'Dar baixa numa conta a receber', 'financeiro.lancar', 'receber'],
  ['/financeiro/pagar', 'Pagar uma conta', 'Dar baixa numa conta a pagar', 'financeiro.lancar', 'pagar'],
  ['/clientes?novo=1', 'Novo cliente', null, 'clientes.editar', 'clientes'],
  ['/estoque/nota', 'Entrada por nota (XML)', 'Estoque, custo e contas da NF-e do fornecedor', 'estoque.movimentar', 'estoque', 'estoque'],
  ['/crm/oportunidades/nova', 'Nova oportunidade', 'Alguém pediu preço? Anote no funil', 'clientes.editar', 'crm', 'crm'],
  ['/produtos?novo=1', 'Novo produto', null, 'produtos.editar', 'produtos'],
  ['/produtos/grades', 'Produto com grade', 'Tamanho e cor, cada um com o seu estoque', 'produtos.editar', 'produtos', 'estoque'],
  ['/estoque/lojas', 'Transferir entre lojas', 'O estoque de cada filial e o que mandar', 'estoque.movimentar', 'estoque', 'multiempresa'],
  ['/estoque/lotes', 'Entrada com lote e validade', 'E o que vence nos próximos 30 dias', 'estoque.movimentar', 'estoque', 'estoque'],
  ['/estoque/depositos', 'Depósitos', 'Loja, fundos, galpão: o estoque de cada um', 'estoque.movimentar', 'estoque', 'estoque'],
  ['/compras/devolucao', 'Devolução ao fornecedor', 'Sai do estoque e vira crédito ou a receber', 'estoque.movimentar', 'estoque', 'estoque'],
  ['/fiscal', 'Emitir nota fiscal', 'Da venda, em poucos cliques', 'fiscal.emitir', 'fiscal', 'fiscal'],
];

function menuNovo(acesso, plano) {
  const itens = CRIAR.filter(([, , , perm, , recurso]) => (!acesso || acesso.pode(perm)) && (!recurso || !plano || pode(plano, recurso)));
  if (!itens.length) return '';
  return `<div class="pop-caixa" role="menu"><div class="tit">Criar</div>${itens.map(([href, rot, sub, , icone]) =>
    `<a href="${href}" role="menuitem"><span class="ico">${ic(icone, 17)}</span><span>${esc(rot)}${sub ? `<small>${esc(sub)}</small>` : ''}</span></a>`).join('')}</div>`;
}

/**
 * O cabeçalho de toda página logada: menu lateral, barra do topo e (no
 * celular) a barra de baixo. Assinatura mantida — as páginas chamam
 * topo(dono, abaAtiva, busca, plano) desde a primeira versão.
 */
export function topo(dono, ativo = 'painel', busca = '', plano = null) {
  // o menu mostra só o que o perfil abre (perfis.js); sem perfil, tudo
  const acesso = dono?.acesso ?? null;
  const pl = plano ?? dono?.plano ?? null;
  const pode2 = (p) => !acesso || acesso.pode(p);
  const abas = new Set((acesso ? ABAS.filter(([k]) => acesso.abas.includes(k)) : ABAS).map(([k]) => k));
  const nome = Object.fromEntries(ABAS);
  const link = (k) => `<a href="/${k}"${ativo === k ? ' class="on" aria-current="page"' : ''}>${ic(k)}<span>${esc(nome[k])}</span></a>`;
  // agrupado por tarefa, como nos ERPs de mercado; grupo sem nenhuma aba do perfil não aparece
  const grupos = GRUPOS_DO_MENU.map(([rot, ks]) => [rot, ks.filter((k) => abas.has(k))]).filter(([, ks]) => ks.length)
    .map(([rot, ks]) => `<div class="grupo">${rot ? `<span class="rot">${esc(rot)}</span>` : ''}${ks.map(link).join('')}</div>`).join('');
  const titular = !acesso || acesso.titular;
  const assinar = titular ? '/assinatura' : '/planos';
  const inicio = acesso?.inicio ?? '/painel';
  const negocio = dono.negocio ?? dono.nome;
  const numeroZap = String(process.env.WHATSAPP_NUMERO_PUBLICO ?? '').replace(/\D/g, '');
  const zap = numeroZap ? `https://wa.me/${numeroZap}` : null;
  // na própria página de perguntas o campo grande dela é o único (dois campos iguais fazem hesitar)
  const podePerguntar = pode2('relatorios') && ativo !== 'perguntar';
  const novo = menuNovo(acesso, pl);
  // multiempresa: o titular (ou quem trocou de empresa) vê as empresas do grupo
  const multi = pode(pl, 'multiempresa') && (titular || !!dono.donoPessoaId);

  // a pergunta: o mesmo português do WhatsApp ("quem me deve?", "vendas da semana")
  const busca2 = podePerguntar ? `<form class="busca-global" action="/perguntar" method="get" role="search">
    ${ic('perguntar', 18)}<input name="q" value="${esc(busca)}" placeholder="Pergunte à sua empresa… ex.: quem me deve?" aria-label="Pergunte à sua empresa" autocomplete="off" maxlength="300" data-busca>
    <kbd aria-hidden="true">Ctrl K</kbd></form>` : '<span style="flex:1"></span>';

  const conta = `<details class="pop"><summary class="conta-bt" aria-label="Sua conta"><span class="av">${esc(iniciais(dono.nome))}</span></summary>
    <div class="pop-caixa" role="menu">
      <div class="eu"><b>${esc(dono.nome)}</b><span>${esc(negocio)}${acesso && acesso.perfil !== 'proprietario' ? ` · ${esc(acesso.rotulo)}` : ''}</span></div>
      ${multi ? `<a href="/empresas" role="menuitem"><span class="ico">${ic('empresa', 17)}</span><span>Minhas empresas</span></a>` : ''}
      ${titular ? `<a href="/assinatura" role="menuitem"><span class="ico">${ic('assinatura', 17)}</span><span>Minha assinatura</span></a>` : ''}
      ${pode2('empresa') ? `<a href="/empresa" role="menuitem"><span class="ico">${ic('empresa', 17)}</span><span>Minha empresa</span></a>` : ''}
      ${pode2('exportar') ? `<a href="/exportar" role="menuitem"><span class="ico">${ic('baixar', 17)}</span><span>Exportar meus dados</span></a>` : ''}
      <a href="/conta/senha" role="menuitem"><span class="ico">${ic('empresa', 17)}</span><span>Senha de acesso</span></a>
      <hr><a href="/sair" role="menuitem"><span class="ico">${ic('sair', 17)}</span><span>Sair</span></a>
    </div></details>`;

  // barra de baixo (celular): Início, a tela de venda, + Novo, o dinheiro, Menu
  const primeira = (ks, fora = []) => ks.find((k) => abas.has(k) && !fora.includes(k) && `/${k}` !== inicio);
  const t2 = primeira(['vendas', 'clientes', 'orcamentos']);
  const t4 = primeira(['financeiro', 'produtos', 'relatorios', 'estoque'], [t2]);
  const rotTab = { vendas: 'Vendas', clientes: 'Clientes', orcamentos: 'Orçamentos', financeiro: 'Dinheiro', produtos: 'Produtos', relatorios: 'Relatórios', estoque: 'Estoque' };
  const tab = (k) => (k ? `<a href="/${k}"${ativo === k ? ' class="on" aria-current="page"' : ''}>${ic(k, 21)}<span>${rotTab[k]}</span></a>` : '<span class="vazio-tab"></span>');
  const tabbar = `<nav class="tabbar" aria-label="Atalhos">
    <a href="${esc(inicio)}"${`/${ativo}` === inicio ? ' class="on"' : ''}>${ic('painel', 21)}<span>Início</span></a>
    ${tab(t2)}
    ${novo ? `<details class="pop"><summary aria-label="Criar"><span class="circ">${ic('mais', 22)}</span></summary>${novo}</details>` : '<span class="vazio-tab"></span>'}
    ${tab(t4)}
    <label for="menu-abre">${ic('menu', 21)}<span>Menu</span></label>
  </nav>`;

  return `<input type="checkbox" id="menu-abre" class="menu-abre" aria-label="Abrir o menu">
<aside class="lat" aria-label="Menu">
  <div class="lat-marca"><a href="${esc(inicio)}" aria-label="Zappy Core, voltar ao início">${logotipo({ tamanho: 28, fundo: true })}</a>
    <label for="menu-abre" class="lat-fecha" aria-label="Fechar o menu">✕</label></div>
  <div class="lat-emp"><span class="av">${esc(iniciais(negocio))}</span><div style="min-width:0"><div class="nm">${esc(negocio)}</div><div class="pl">${seloDoPlano(pl, assinar)}${multi ? ' <a href="/empresas" style="font-size:11.5px;font-weight:600;margin-left:4px">trocar</a>' : ''}</div></div></div>
  <nav class="lat-nav" aria-label="Seções">${grupos}</nav>
  <div class="lat-pe">${zap
    ? `<a class="lat-ajuda" href="${zap}" target="_blank" rel="noopener">${ICONE.zap}<span><b>Lance pelo WhatsApp</b>“vendi 2 bolos pra Ana, 60 no pix”</span></a>`
    : `<div class="lat-ajuda">${ICONE.zap}<span><b>Lance pelo WhatsApp</b>“vendi 2 bolos pra Ana, 60 no pix”</span></div>`}</div>
</aside>
<label for="menu-abre" class="veu" aria-hidden="true"></label>
<header class="barra-topo">
  <label for="menu-abre" class="menu-bt" aria-label="Abrir o menu">${ic('menu', 20)}</label>
  ${busca2}
  <div class="barra-acoes">
    ${zap ? `<a class="zap-bt" href="${zap}" target="_blank" rel="noopener" title="Abrir o Zappy no WhatsApp">${ICONE.zap}<span>WhatsApp</span></a>` : ''}
    ${novo ? `<details class="pop bt-novo-pop"><summary class="bt-novo">${ic('mais', 17)} Novo</summary>${novo}</details>` : ''}
    ${conta}
  </div>
</header>${dono.demo ? `
<div class="so-leitura" role="status">👀 <b>Demonstração.</b> A ${esc(negocio)} é uma empresa de exemplo, com 90 dias de movimento. Navegue à vontade: nada é gravado e nenhuma mensagem sai. Gostou? <a href="/comecar?de=demo">Assine e use com a sua empresa</a>.</div>` : pl?.leitura ? `
<div class="so-leitura" role="status">🔒 <b>Somente leitura.</b> ${pl.venceu ? 'O plano venceu' : 'A conta ainda não tem um plano ativo'} — nada é apagado; você vê e exporta tudo. Para lançar, <a href="${assinar}">escolha um plano</a> (a partir de R$ ${PLANOS.essencial.mensal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}/mês) — libera na hora do pagamento.</div>` : ''}${pl?.emAtraso ? `
<div class="so-leitura" role="status">⚠️ ${esc(textoDoAtraso(pl))} ${titular ? '<a href="/assinatura#pix">Pagar com Pix agora</a>' : 'Avise o responsável pela conta.'}</div>` : ''}
${tabbar}`;
}

// ============================================================ 1. o que fazer

function blocoAcoes(a) {
  if (!a?.acoes?.length) {
    return `<div class="calmo">${ICONE.ok}<span><b>Nada pedindo atenção hoje.</b> Ninguém atrasado demais, caixa sem aperto à vista.</span></div>`;
  }
  const nivel = { vermelho: 'Urgente', ambar: 'Atenção' };
  return `<div class="acoes">${a.acoes.map((x) => `
    <div class="acao ${x.nivel}">
      <div class="ic">${x.nivel === 'vermelho' ? ICONE.alerta : ICONE.atencao}</div>
      <div style="min-width:0">
        <div class="niv">${nivel[x.nivel] ?? 'Atenção'}</div>
        <div class="tit">${esc(x.titulo)}</div>
        <div class="txt">${esc(x.texto)}</div>
      </div>
    </div>`).join('')}</div>`;
}

/**
 * A carteira de cobrança.
 *
 * Bloco separado de "O que fazer agora" de propósito. Aquele é um motor de
 * prioridade que compara coisas diferentes — aperto de caixa, teto do MEI,
 * concentração — e corta em três conclusões. Este é uma LISTA DE TRABALHO:
 * mostra todo mundo, porque a pessoa vai descer cobrando um por um.
 *
 * "Vence em 4 dias" NÃO é âmbar. Não há nada de errado com uma conta que está
 * em dia; pintar de âmbar o que está certo ensina o dono a ignorar âmbar, e aí
 * o âmbar que importa também passa batido. Vencida é barro; a vencer é neutra.
 */
/** Os avisos do sistema (nota, caixa, orçamento): ficam aqui; no WhatsApp só os importantes (avisos.js). */
export function blocoAvisos(avisos, form) {
  if (!avisos?.lista?.length) return '';
  const quando = (d) => new Date(d).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  const linhas = avisos.lista.slice(0, 6).map((a) => {
    const texto = String(a.texto).split('\n')[0].replace(/\*/g, '').slice(0, 160);
    return `<div class="cob"><div class="pessoa"><div class="nm"${a.lido_em ? ' style="font-weight:500;color:var(--meio)"' : ''}>${a.importante && !a.lido_em ? '● ' : ''}${esc(texto)}</div>
      <div class="qd">${quando(a.criado_em)}</div></div>${a.link ? `<a class="zap sem" href="${esc(a.link)}">Abrir</a>` : ''}</div>`;
  }).join('');
  return `<div class="cx" style="margin-bottom:16px"><div class="cabeca"><div><h2>Avisos${avisos.naoLidos ? ` · ${avisos.naoLidos} novo${avisos.naoLidos === 1 ? '' : 's'}` : ''}</h2>
    <div class="dica">Notas, caixas e orçamentos. No WhatsApp vão só os que pedem ação — <a href="/empresa#avisos">mudar</a>.</div></div>
    ${avisos.naoLidos && form ? `<form method="post" action="/avisos/lidos"><input type="hidden" name="form" value="${esc(form)}"><button class="bt2" type="submit">Marcar como lidos</button></form>` : ''}</div>${linhas}</div>`;
}

/** Os caixas do PDV abertos agora: quem, desde quando e quanto já vendeu. */
function blocoCaixasAbertos(caixas) {
  if (!caixas?.length) return '';
  const hora = (d) => new Date(d).toLocaleTimeString('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit' });
  const total = caixas.reduce((s, x) => s + x.total, 0);
  return `
  <div class="cx" style="margin-bottom:16px">
    <div class="cabeca"><div>
      <h2>${caixas.length === 1 ? 'Caixa aberto agora' : `${caixas.length} caixas abertos agora`}</h2>
      <div class="dica">PDV · ${dinheiro(total)} vendidos no turno</div>
    </div><a class="bt" href="/pdv">Abrir o PDV</a></div>
    ${caixas.map((x) => `<div class="cob">
      <div class="pessoa"><div class="nm">Caixa ${x.numero} · ${esc(x.operador ?? '')}</div>
        <div class="qd">desde ${hora(x.aberto_em)} · ${x.vendas} ${x.vendas === 1 ? 'venda' : 'vendas'}</div></div>
      <div class="vl n">${dinheiro(x.total)}</div>
    </div>`).join('')}
  </div>`;
}

function blocoCobranca(c, dono) {
  if (!c || (!c.vencidas.length && !c.aVencer.length)) return '';

  const linha = (x, vencida) => {
    const quando = vencida
      ? `venceu ${ddmm(x.vencimento)} · <b>${x.diasAtraso} ${x.diasAtraso === 1 ? 'dia' : 'dias'}</b>`
      : x.diasAteVencer === 0 ? 'vence <b>hoje</b>'
        : `vence ${ddmm(x.vencimento)} · em ${x.diasAteVencer} ${x.diasAteVencer === 1 ? 'dia' : 'dias'}`;
    const contas = x.contas > 1 ? ` · ${x.contas} contas` : '';
    // Só se cobra quem ATRASOU. Quem vence daqui a 3 dias está em dia: mandar
    // cobrança para ele desgasta a relação por uma conta que ainda não venceu.
    // A linha continua aparecendo — é para o dono se preparar, não para cobrar.
    const zap = !vencida ? ''
      : x.telefone
        ? `<a class="zap" href="/cobrar/${esc(x.clienteId)}" target="_blank" rel="noopener noreferrer">${ICONE.zap} Cobrar</a>`
        : `<a class="zap sem" href="/cobrar/${esc(x.clienteId)}" target="_blank" rel="noopener noreferrer" title="Sem telefone cadastrado: o WhatsApp abre com a mensagem pronta e você escolhe o contato">${ICONE.zap} Cobrar</a>`;
    return `<div class="cob">
      <div class="pessoa">
        <div class="nm">${esc(x.cliente)}</div>
        <div class="qd${vencida ? ' barro' : ''}">${quando}${contas}</div>
      </div>
      <div class="vl n${vencida ? ' barro' : ''}">${dinheiro(x.total)}</div>
      ${zap}
    </div>`;
  };

  const grupo = (titulo, itens, total, vencida, vazio) => `
    <div class="cx">
      <div class="cabeca"><div>
        <h2>${titulo}</h2>
        <div class="dica">${itens.length ? `${itens.length} ${itens.length === 1 ? 'cliente' : 'clientes'} · ${dinheiro(total)}` : vazio}</div>
      </div></div>
      ${itens.length ? `<div class="lista">${itens.map((x) => linha(x, vencida)).join('')}</div>` : ''}
    </div>`;

  const aviso = c.semTelefone > 0
    ? `<div class="dica" style="padding:0 2px">${c.semTelefone} ${c.semTelefone === 1 ? 'cliente está' : 'clientes estão'} sem telefone: o botão abre o WhatsApp com a mensagem pronta e você escolhe o contato. Para abrir direto na conversa, mande <code class="cmd">cadastrar cliente NOME telefone 11 99999-8888</code>.</div>`
    : '';

  return `<div class="secao"><div><h1>Cobrar</h1>
      <div class="dica">A mensagem já vai escrita. Você confere e aperta enviar — nada sai sozinho.</div></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><a class="bt2" href="/cobranca/regua">Cobrança automática</a><a class="bt2" href="/cobranca/boletos">Boletos</a></div></div>
  <div class="duas">
    ${grupo('Vencidas', c.vencidas, c.totalVencido, true, 'Ninguém em atraso. 👏')}
    ${grupo(`Vencem em até ${c.dias} dias`, c.aVencer, c.totalAVencer, false, 'Nada vencendo nesta semana.')}
  </div>
  ${aviso}`;
}

// ====================================================== 2. daqui pra frente

/**
 * Fluxo de caixa das próximas 13 semanas.
 *
 * Uma escala só, em reais: entradas sobem da linha zero, saídas descem, e o
 * saldo acumulado é uma linha sobre o mesmo eixo. Nada de segundo eixo — com
 * dois eixos o gráfico inventa correlação.
 */
function graficoFluxo(f) {
  const s = f.semanas;
  const W = s.length * 10;
  const H = 100;
  const topo = Math.max(1, ...s.map((x) => x.entradas), ...s.map((x) => x.saldo));
  const fundo = Math.max(0, ...s.map((x) => x.saidas), ...s.map((x) => -x.saldo));
  const total = topo + fundo || 1;
  const zero = (topo / total) * H;
  const y = (v) => zero - (v / total) * H;

  const barras = s.map((x, i) => {
    const cx = i * 10;
    const e = (x.entradas / total) * H;
    const o = (x.saidas / total) * H;
    return `${e > 0 ? `<rect x="${cx + 2.2}" y="${zero - e}" width="5.6" height="${e}" fill="${COR.entra}"/>` : ''}` +
      `${o > 0 ? `<rect x="${cx + 2.2}" y="${zero}" width="5.6" height="${o}" fill="${COR.sai}"/>` : ''}`;
  }).join('');

  const pontos = s.map((x, i) => `${i * 10 + 5},${y(x.saldo).toFixed(2)}`).join(' ');
  const negativo = fundo > 0 && s.some((x) => x.saldo < 0)
    ? `<rect x="0" y="${zero}" width="${W}" height="${H - zero}" fill="#C2410C" opacity=".045"/>` : '';

  const alvos = s.map((x) => {
    const t = `<b>Semana de ${ddmm(x.inicio)}</b><br>Entra ${dinheiro(x.entradas)}<br>Sai ${dinheiro(x.saidas)}<br>Saldo ${sinal(x.saldo)}`;
    return `<div tabindex="0" data-t="${esc(t)}" aria-label="Semana de ${ddmm(x.inicio)}: entra ${dinheiro(x.entradas)}, sai ${dinheiro(x.saidas)}, saldo ${sinal(x.saldo)}"></div>`;
  }).join('');

  const eixo = s.map((x, i) => `<span class="${i === 0 ? 'on' : ''}">${i === 0 ? 'esta' : ddmm(x.inicio)}</span>`).join('');

  return `<div class="graf">
    <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Fluxo de caixa semanal projetado">
      ${negativo}
      <line x1="0" y1="${zero}" x2="${W}" y2="${zero}" stroke="#C9CED4" stroke-width="1" vector-effect="non-scaling-stroke"/>
      ${barras}
      <polyline points="${pontos}" fill="none" stroke="${COR.tinta}" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>
    </svg>
    <div class="alvos">${alvos}</div>
    <div class="dica-graf" id="dica"></div>
  </div>
  <div class="eixo">${eixo}</div>`;
}

function blocoFluxo(a) {
  const f = a.fluxo;
  const semNada = f.entraTotal === 0 && f.saiTotal === 0;
  const fim = f.semanas.at(-1);

  const cabeca = `<div class="cabeca"><div>
      <h2>Seu caixa nas próximas 13 semanas</h2>
      <div class="dica">Só o que já está marcado para entrar e sair. Venda que ainda não aconteceu não entra na conta.</div>
    </div></div>`;

  if (semNada) {
    return `<div class="cx">${cabeca}
      <div class="vazio">Nada marcado para entrar ou sair nas próximas semanas.<br>
      Vendas a prazo (<code class="cmd">vendi 800 pro João em 3x</code>) e contas com vencimento aparecem aqui.</div></div>`;
  }

  const caixaHoje = a.semSaldo
    ? `<div><div class="r">Caixa hoje</div><div class="v cinza" style="font-size:13px;font-weight:500;line-height:1.35;margin-top:6px">não informado</div></div>`
    : `<div><div class="r">Caixa hoje</div><div class="v n">${sinal(f.saldoInicial)}</div></div>`;

  const menor = f.menorSaldo;
  const obs = [];
  if (a.semSaldo) {
    obs.push(`<div>O gráfico parte de <b>zero</b> porque ainda não sei quanto você tem no caixa. Mande <code class="cmd">meu caixa tem 5000</code> no WhatsApp e eu digo se vai faltar.</div>`);
  } else if (a.diasDeCaixa !== null) {
    obs.push(`<div>Se parasse de entrar dinheiro hoje, o caixa aguentaria <b>${a.diasDeCaixa} dias</b> no ritmo de gasto das últimas semanas.</div>`);
  }
  if (f.vencidoFora > 0) {
    obs.push(`<div><b>${dinheiro(f.vencidoFora)}</b> que já venceram e não entraram ficaram de fora. Dinheiro atrasado não é dinheiro certo — quando cair, o saldo sobe.</div>`);
  }

  const tabela = `<details class="tab"><summary>Ver semana a semana</summary>
    <table><thead><tr><th>Semana</th><th>Entra</th><th>Sai</th><th>Saldo</th></tr></thead><tbody>
    ${f.semanas.map((x) => `<tr><td>${ddmm(x.inicio)} a ${ddmm(x.fim)}</td><td class="n">${dinheiro(x.entradas)}</td><td class="n">${dinheiro(x.saidas)}</td><td class="n${x.saldo < 0 ? ' barro' : ''}">${sinal(x.saldo)}</td></tr>`).join('')}
    </tbody></table></details>`;

  return `<div class="cx">${cabeca}
    <div class="mini">
      ${caixaHoje}
      <div><div class="r"><span class="pt" style="background:${COR.entra}"></span>Vai entrar</div><div class="v n">${dinheiro(f.entraTotal)}</div></div>
      <div><div class="r"><span class="pt" style="background:${COR.sai}"></span>Vai sair</div><div class="v n">${dinheiro(f.saiTotal)}</div></div>
      <div><div class="r"><span class="ln"></span>${a.semSaldo ? 'Diferença no fim' : 'Saldo no fim'}</div><div class="v n${fim.saldo < 0 ? ' barro' : ''}">${sinal(fim.saldo)}</div></div>
    </div>
    ${graficoFluxo(f)}
    <div class="leg">
      <span><span class="pt" style="background:${COR.entra}"></span>Entra</span>
      <span><span class="pt" style="background:${COR.sai}"></span>Sai</span>
      <span><span class="ln"></span>${a.semSaldo ? 'Diferença acumulada' : 'Saldo'}</span>
      ${menor && menor.saldo < 0 ? `<span class="barro">${ICONE.atencao} ponto mais baixo: ${sinal(menor.saldo)} na semana de ${ddmm(menor.inicio)}</span>` : ''}
    </div>
    ${obs.length ? `<div class="obs">${obs.join('')}</div>` : ''}
    ${tabela}
  </div>`;
}

function blocoDevedores(a, dono, hoje) {
  const lista = a.quemDeve ?? [];
  if (!lista.length) {
    return `<div class="cx">
      <div class="cabeca"><div><h2>Quem te deve</h2><div class="dica">vencido e não pago</div></div></div>
      <div class="vazio">Ninguém atrasado. Quem passar do vencimento aparece aqui, com o jeito que costuma pagar.</div>
    </div>`;
  }
  const total = lista.reduce((s, x) => s + x.deve, 0);
  const seloDe = { parado: 'alto', atrasa: 'alto', folgado: 'med', emdia: 'bom', novo: 'med' };
  const rotulo = { parado: 'parou de pagar', atrasa: 'atrasa sempre', folgado: 'atrasa um pouco', emdia: 'paga em dia', novo: 'sem histórico' };

  const linhas = lista.map((x) => {
    const venc = new Date(Date.parse(`${hoje}T12:00:00Z`) - x.dias * 86400000).toISOString().slice(0, 10);
    const texto = textoCobranca({ cliente: x.cliente, valor: x.deve, vencimento: venc, diasAtraso: x.dias, negocio: dono.negocio ?? dono.nome });
    const n = x.risco?.nivel ?? 'novo';
    return `<div class="lin">
      <div style="min-width:0">
        <div class="nome">${esc(x.cliente)}</div>
        <div class="det ${x.dias > 30 ? 'barro' : 'cinza'}">venceu há ${x.dias} ${x.dias === 1 ? 'dia' : 'dias'}</div>
        <div style="margin-top:6px"><span class="selo ${seloDe[n]}">${rotulo[n]}</span></div>
      </div>
      <div class="vl"><span class="n">${dinheiro(x.deve)}</span><br>
        <button class="copiar" type="button" data-texto="${esc(texto)}">Copiar cobrança</button></div>
    </div>`;
  }).join('');

  return `<div class="cx">
    <div class="cabeca"><div><h2>Quem te deve</h2><div class="dica"><b class="n barro">${dinheiro(total)}</b> vencidos · a mensagem já sai pronta para colar no WhatsApp</div></div><a class="volta" href="/relatorios/inadimplentes">ver tudo →</a></div>
    <div class="lista">${linhas}</div>
  </div>`;
}

function blocoMeta(a) {
  const e = a.equilibrio;
  const cab = `<h2>Meta do mês</h2><div class="dica">quanto precisa vender para pagar as contas</div>`;
  if (!e) {
    return `<div class="cx">${cab}
      <div class="vazio">Preciso de pelo menos um mês com vendas e contas registradas para calcular.</div></div>`;
  }
  const cor = e.passou ? COR.entra : '#946200';
  return `<div class="cx">${cab}
    <div class="grande"><span class="n">${numero(e.fatia)}%</span><span style="font-size:13px;font-weight:500;color:var(--fraco)">da meta</span></div>
    <div class="trilho"><i style="width:${Math.min(100, e.fatia)}%;background:${cor}"></i></div>
    <div class="regua"><span class="n">${dinheiro(e.vendidoNoMes)} vendidos</span><span class="n">meta ${dinheiro(e.precisa)}</span></div>
    <div class="frase">${e.passou
    ? `As contas fixas do mês já estão pagas. <b class="verde">Cada R$ 100 que você vender a mais deixa R$ ${Math.round(e.margem)} no seu bolso.</b>`
    : `Faltam <b>${dinheiro(e.falta)}</b> em vendas para empatar. Abaixo disso o mês fecha no vermelho.`}</div>
    ${e.semCusto ? '<div class="dica" style="margin-top:8px">Sem custo de mercadoria registrado — a conta supõe que tudo que você vende é serviço.</div>' : ''}
  </div>`;
}

function blocoDependencia(a) {
  const c = a.concentracao;
  const cab = `<h2>Dependência de clientes</h2><div class="dica">últimos 90 dias</div>`;
  if (!c) {
    return `<div class="cx">${cab}<div class="vazio">Aparece quando houver vendas com nome de cliente.</div></div>`;
  }
  const selo = { alto: ['alto', 'Risco alto'], medio: ['med', 'Risco médio'], baixo: ['bom', 'Bem distribuído'] }[c.nivel];
  return `<div class="cx">
    <div class="cabeca"><div>${cab}</div><span class="selo ${selo[0]}">${selo[1]}</span></div>
    <div class="grande"><span class="n">${numero(c.topFatia)}%</span><span style="font-size:13px;font-weight:500;color:var(--fraco)">vem de um cliente</span></div>
    <div class="trilho"><i style="width:${c.topFatia}%;background:var(--tinta)"></i><i style="flex:1;background:#DCE0E4"></i></div>
    <div class="regua"><span>${esc(c.topNome)}</span><span>os outros ${c.clientes - 1}</span></div>
    <div class="frase">${c.nivel === 'baixo'
    ? `Nenhum cliente sozinho derruba o seu mês. <b>${c.quantosPara80}</b> clientes fazem 80% do faturamento.`
    : `Se <b>${esc(c.topNome)}</b> parar de comprar, você perde ${numero(c.topFatia)}% de uma vez. Só <b>${c.quantosPara80}</b> ${c.quantosPara80 === 1 ? 'cliente faz' : 'clientes fazem'} 80% do faturamento.`}</div>
  </div>`;
}

function blocoRitmo(a) {
  const an = a.anomalia;
  const r = a.ritmo;
  const cab = `<h2>Ritmo de vendas</h2><div class="dica">comparado com o seu normal</div>`;
  if (!an && !r) {
    return `<div class="cx">${cab}<div class="vazio">Com seis semanas de vendas eu consigo dizer o que é normal para você — e avisar quando sair disso.</div></div>`;
  }
  let semana = '';
  if (an) {
    const cor = !an.fora ? '' : an.direcao === 'baixo' ? 'barro' : 'verde';
    semana = `<div class="grande"><span class="n ${cor}">${an.variacao > 0 ? '+' : an.variacao < 0 ? '−' : ''}${numero(Math.abs(an.variacao))}%</span><span style="font-size:13px;font-weight:500;color:var(--fraco)">na semana passada</span></div>
      <div class="frase">${an.fora
    ? `Entrou ${dinheiro(an.atual)}; o normal é ${dinheiro(an.tipico)}. <b>Fora da sua variação de sempre.</b>`
    : `Entrou ${dinheiro(an.atual)}; o normal é ${dinheiro(an.tipico)}. Dentro do esperado.`}</div>`;
  }
  let dias = '';
  if (r) {
    const ordem = [1, 2, 3, 4, 5, 6, 0];
    const curto = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
    const max = Math.max(...r.dias.map((x) => x.tipico));
    const por = new Map(r.dias.map((x) => [x.i, x]));
    dias = `${an ? '<div class="reg"></div>' : ''}
      <div class="dias">${ordem.map((i) => {
    const x = por.get(i);
    if (!x) return '<i style="height:2px;background:var(--linha)"></i>';
    const cls = x.nome === r.melhor.nome ? 'melhor' : x.nome === r.pior.nome ? 'pior' : '';
    return `<i class="${cls}" style="height:${Math.max(4, Math.round((x.tipico / max) * 46))}px" title="${x.nome}: ${dinheiro(x.tipico)} num dia típico"></i>`;
  }).join('')}</div>
      <div class="rotdias">${ordem.map((i) => `<span>${curto[i]}</span>`).join('')}</div>
      <div class="frase">${r.vale
    ? `<b>${r.melhor.nome[0].toUpperCase() + r.melhor.nome.slice(1)}</b> é seu melhor dia (${r.melhor.acima}% acima). <b>${r.pior.nome[0].toUpperCase() + r.pior.nome.slice(1)}</b> vende ${r.pior.abaixo}% menos — dia bom para promoção.`
    : 'Suas vendas se espalham bem pela semana.'}</div>`;
  }
  return `<div class="cx">${cab}${semana}${dias}</div>`;
}

// ======================================================== 3. como foi

const PERIODOS = [
  ['hoje', 'Hoje'], ['semana', '7 dias'], ['mes', 'Este mês'],
  ['mes-anterior', 'Mês passado'], ['ano', 'Este ano'],
];
const seletor = (atual, comparativo = true) =>
  `<nav class="periodo" aria-label="Período">${PERIODOS.filter(([c]) => comparativo || !['mes-anterior', 'ano'].includes(c)).map(([c, r]) =>
    `<a href="/painel?p=${c}"${c === atual ? ' class="on" aria-current="page"' : ''}>${r}</a>`).join('')}</nav>`;

function kpi(rot, val, sub, cor = '') {
  return `<div class="kpi"><div class="rot">${rot}</div><div class="val ${cor}">${val}</div><div class="sub">${sub}</div></div>`;
}

function faixa(d, comparativo = true) {
  const v = d.variacao;
  const comparacao = !comparativo
    ? '<a href="/planos">comparar com o mês passado 🔒</a>'
    : v === null
    ? 'sem base para comparar'
    // base pequena dá percentual sem sentido ("▲ 3.487%"): acima de 4× mostra o valor de antes
    : v > 300
    ? `<b class="verde">▲ bem acima</b> · ${esc(d.periodo.rotuloAnterior)}: ${dinheiro(d.antes?.faturamento ?? 0)}`
    : `<b class="${v >= 0 ? 'verde' : 'barro'}">${v >= 0 ? '▲' : '▼'} ${numero(Math.abs(v))}%</b> vs ${esc(d.periodo.rotuloAnterior)}`;
  const sobra = d.agora.sobraPorCem === null
    ? 'registre uma venda para ver'
    : `<b>R$ ${d.agora.sobraPorCem}</b> de cada R$ 100 vendidos`;
  return `<div class="kpis">
    ${kpi('Faturou', cifra(d.agora.faturamento), comparacao)}
    ${kpi('Sobrou pra você', cifra(d.agora.resultado), sobra, d.agora.resultado < 0 ? 'barro' : 'verde')}
    ${kpi('Vendas', `<span class="n">${numero(d.vendas.quantas)}</span>`, d.vendas.quantas === 1 ? 'no período' : 'fechadas no período')}
    ${kpi('Valor médio', cifra(d.vendas.ticketMedio), 'por venda')}
  </div>`;
}

function tendencia(lista) {
  const max = Math.max(1, ...lista.map((t) => Math.abs(t.total)));
  const barras = lista.map((t, i) =>
    `<i class="${i === lista.length - 1 ? 'agora' : ''}" style="height:${Math.max(3, Math.round((Math.abs(t.total) / max) * 54))}px" title="${MESES[Number(t.competencia.slice(5, 7)) - 1]}: ${dinheiro(t.total)}"></i>`).join('');
  const rotulos = lista.map((t) => `<span>${MESES[Number(t.competencia.slice(5, 7)) - 1]}</span>`).join('');
  return `<div class="barras">${barras}</div><div class="meses">${rotulos}</div>`;
}

function blocoDinheiro(d, comparativo = true) {
  const a = d.agora;
  if (a.faturamento === 0) {
    return `<div class="cx">
      <h2>Para onde foi o dinheiro</h2>
      <div class="vazio">Nenhuma venda registrada neste período.<br>Mande <code class="cmd">vendi 500 pro João</code> no WhatsApp e isto se preenche.</div>
    </div>`;
  }
  const linha = (cor, txt, val, forte = false) =>
    `<div class="it"><span class="pt" style="background:${cor}"></span><span class="tx"${forte ? ' style="color:#0F7A57;font-weight:600"' : ''}>${txt}</span><span class="vl n${forte ? ' verde' : ''}">${sinal(val)}</span></div>`;
  return `<div class="cx">
    <h2>Para onde foi o dinheiro</h2><div class="dica">de ${dinheiro(a.faturamento)} que entraram de vendas</div>
    <div class="fatia">
      <div style="width:${pct(a.custos, a.faturamento)}%;background:#6C737B"></div>
      <div style="width:${pct(a.despesas, a.faturamento)}%;background:#C3C8CE"></div>
      <div style="width:${pct(Math.max(0, a.resultado), a.faturamento)}%;background:#0F7A57"></div>
    </div>
    <div class="legv">
      ${linha('#6C737B', 'O que você pagou pelo que vendeu', a.custos)}
      ${linha('#C3C8CE', 'Contas do negócio', a.despesas)}
      ${linha('#0F7A57', 'Sobrou pra você', a.resultado, true)}
    </div>
    ${a.sobraPorCem === null ? '' : `<div class="nota">De cada <b class="n">R$ 100</b> vendidos, ${a.sobraPorCem >= 0 ? `<b class="n">R$ ${a.sobraPorCem}</b> ficaram com você.` : `faltaram <b class="n">R$ ${-a.sobraPorCem}</b> para pagar as contas.`}${
      !comparativo || d.antes.sobraPorCem === null ? '' : ` ${esc(d.periodo.rotuloAnterior[0].toUpperCase() + d.periodo.rotuloAnterior.slice(1))}: <b class="n">R$ ${d.antes.sobraPorCem}</b>.`}</div>`}
    <div class="reg"></div>
    ${comparativo ? `<div class="dica" style="margin-bottom:10px">Sobrou pra você, últimos 6 meses</div>
    ${tendencia(d.tendencia)}` : '<div class="dica">Os últimos 6 meses, lado a lado: no +Empresa Plus. <a href="/planos">ver planos</a></div>'}
  </div>`;
}

function blocoTeto(d, mei) {
  if (!mei) return '';
  const t = d.limite;
  const p = d.analise?.teto;
  const aviso = t.estourou
    ? 'Você já passou do limite deste ano. Vale falar com o seu contador.'
    : p?.estoura
      ? `No ritmo do ano, você passa do limite por volta de <b>${ddmm(p.dataEstouro)}</b>.`
      : t.mesEstouro
        ? `Vendendo como nos últimos meses, você passa do limite em <b>${MESES_LONGO[t.mesEstouro - 1]}</b>.`
        : `No ritmo atual o ano fecha em uns <b>${dinheiro(p?.projetado ?? t.faturado)}</b> — dentro do limite.`;
  const alerta = t.estourou || p?.estoura || t.usado >= 70;
  return `<div class="cx">
    <div class="cabeca"><div><h2>Limite do MEI</h2><div class="dica">ano de ${d.hoje.slice(0, 4)}</div></div>
      <span class="n" style="font-size:13px;color:var(--meio)">${numero(t.usado)}%</span></div>
    <div class="grande"><span class="n">${dinheiro(t.faturado)}</span><span class="n" style="font-size:13px;font-weight:500;color:var(--fraco)">de ${dinheiro(t.teto)}</span></div>
    <div class="trilho"><i style="width:${Math.min(100, t.usado)}%;background:${alerta ? COR.barro : COR.entra}"></i></div>
    <div class="regua"><span>ainda pode faturar <b class="n" style="color:var(--tinta)">${dinheiro(t.restante)}</b></span></div>
    <div class="frase">${alerta ? `<span class="barro">${ICONE.atencao}</span> ` : ''}${aviso}</div>
    <div class="dica" style="margin-top:10px">Passar do limite muda o enquadramento e o imposto sobe. Isto é acompanhamento, não orientação fiscal.</div>
  </div>`;
}

function blocoProdutos(d) {
  if (!d.maisVendidos.length) return '';
  const linhas = d.maisVendidos.map((p) => `<div class="lin" style="align-items:center">
    <div style="width:150px;min-width:0"><div class="nome">${esc(p.nome)}</div><div class="det cinza">${numero(p.quantidade)} vendidos</div></div>
    <div style="flex-grow:1;display:flex;gap:2px;height:16px;border-radius:4px;overflow:hidden;min-width:60px">
      <div style="width:${100 - p.porCem}%;background:#C3C8CE"></div><div style="width:${p.porCem}%;background:#0F7A57"></div>
    </div>
    <span class="vl" style="font-size:13px;font-weight:500;color:var(--meio)">deixa <b class="n verde">R$ ${p.porCem}</b> de cada R$ 100</span>
  </div>`).join('');
  return `<div class="cx"><h2>O que vale mais a pena vender</h2><div class="dica">quanto sobra em cada R$ 100 vendidos</div><div class="lista">${linhas}</div></div>`;
}

// --------------------------------------------------------------- script

/**
 * Tooltip do gráfico (mouse E teclado mostram o mesmo) e o botão de copiar a
 * cobrança. É o único JavaScript da página; sem ele, tudo continua legível —
 * a tabela semana a semana tem os mesmos números.
 */
export const SCRIPT = `
(function(){
  var d=document.getElementById('dica');
  document.querySelectorAll('.alvos div').forEach(function(el){
    function mostra(){var g=el.parentNode.parentNode.getBoundingClientRect(),r=el.getBoundingClientRect();
      d.innerHTML=el.getAttribute('data-t');d.style.left=Math.min(Math.max(r.left-g.left+r.width/2,70),g.width-70)+'px';d.style.top='0px';d.style.opacity=1;}
    function some(){d.style.opacity=0;}
    el.addEventListener('mouseenter',mostra);el.addEventListener('focus',mostra);
    el.addEventListener('mouseleave',some);el.addEventListener('blur',some);
  });
  document.querySelectorAll('.copiar').forEach(function(b){
    b.addEventListener('click',function(){
      var t=b.getAttribute('data-texto'),ok=function(){var o=b.textContent;b.textContent='Copiado ✓';setTimeout(function(){b.textContent=o;},1800);};
      if(navigator.clipboard){navigator.clipboard.writeText(t).then(ok);}
      else{var a=document.createElement('textarea');a.value=t;document.body.appendChild(a);a.select();document.execCommand('copy');a.remove();ok();}
    });
  });
})();`;

// ----------------------------------------------------------------- página

/**
 * O que quem não tem o Plus vê no lugar do "daqui pra frente": o que existe, no Plus, com
 * os números DELE já calculados — mostrar o valor concreto vende mais que uma
 * lista de recursos. Só o que é seguro mostrar sem abrir o recurso.
 */
function blocoTrancado(a, plano) {
  const alvo = PLANOS[PLANO_DO_TESTE];
  const vencido = (a?.quemDeve ?? []).reduce((s, x) => s + x.deve, 0);
  const isca = vencido > 0
    ? `Você tem <b>${dinheiro(vencido)}</b> vencidos com clientes. No ${esc(alvo.nome)} eu mostro quem é, há quanto tempo, e a mensagem de cobrança já pronta.`
    : `No ${esc(alvo.nome)} eu mostro o que vai acontecer com o seu caixa nas próximas semanas — e aviso antes de faltar.`;
  return `<div class="tranca">
    <div>
      <h2>🔒 Daqui pra frente — no ${esc(alvo.nome)}</h2>
      <div class="frase" style="margin-top:6px">${isca}</div>
      <ul>
        <li>Seu caixa nas próximas 13 semanas e o que fazer agora</li>
        <li>Inadimplentes, com a cobrança pronta para copiar</li>
        <li>Meta do mês, dependência de clientes e ritmo de vendas</li>
        <li>Comparar com o mês passado e com o ano</li>
      </ul>
    </div>
    <a class="bt" href="/planos">Ver planos</a>
  </div>`;
}

const ESTILO_PASSOS = `
.passos-ini{border-color:#CFE0F5;background:linear-gradient(180deg,#F7FAFE,#fff)}
.passos-ini .cab{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;flex-wrap:wrap}
.passos-ini h2{margin:0;font-size:16px}
.passos-ini .barra{height:6px;border-radius:99px;background:#E4EAF2;margin-top:10px;overflow:hidden;max-width:360px}
.passos-ini .barra i{display:block;height:100%;background:#16805C;border-radius:99px}
.passos-ini ol{list-style:none;margin:14px 0 0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.passos-ini li{border:1px solid var(--borda);border-radius:10px;padding:11px 12px;background:#fff;display:flex;gap:10px;align-items:flex-start;min-width:0}
.passos-ini li .n{flex:0 0 22px;height:22px;border-radius:50%;border:1.5px solid #B8C2CF;display:grid;place-items:center;font-size:11px;font-weight:700;color:var(--meio)}
.passos-ini li.ok{background:#F6FBF8;border-color:#D7EBE1}
.passos-ini li.ok .n{background:#16805C;border-color:#16805C;color:#fff}
.passos-ini li.ok .t{color:var(--meio);text-decoration:line-through;text-decoration-color:#9FB3A8}
.passos-ini li .t{font-weight:600;font-size:13.5px}
.passos-ini li .c{font-size:12px;color:var(--meio);margin-top:3px;line-height:1.45}
.passos-ini li a.ir{display:inline-block;margin-top:6px;font-size:12.5px;font-weight:600}
.passos-ini form{margin:0}
.passos-ini .sr{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}
.passos-ini .fechar{background:none;border:0;color:var(--fraco);font-size:12.5px;cursor:pointer;padding:4px 0;text-decoration:underline}
@media(max-width:1000px){.passos-ini ol{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:560px){.passos-ini ol{grid-template-columns:1fr}}
`;

/** A lista de primeiros passos (passos.js): só para o dono, só na conta nova. */
function blocoPassos(passos, form) {
  if (!passos) return '';
  const pct = Math.round((passos.feitos / passos.total) * 100);
  return `<style>${ESTILO_PASSOS}</style>
  <section class="cx passos-ini" aria-label="Primeiros passos">
    <div class="cab">
      <div><h2>Primeiros passos · ${passos.feitos} de ${passos.total}</h2>
        <div class="dica">Com isto feito, o Zappy Core já trabalha por você: venda, cobrança e relatório saem sozinhos.</div>
        <div class="barra" role="progressbar" aria-valuemin="0" aria-valuemax="${passos.total}" aria-valuenow="${passos.feitos}"><i style="width:${Math.max(4, pct)}%"></i></div></div>
      ${form ? `<form method="post" action="/painel/passos/ocultar"><input type="hidden" name="form" value="${esc(form)}"><button class="fechar" type="submit">Não mostrar mais</button></form>` : ''}
    </div>
    <ol>${passos.itens.map((i, k) => `<li class="${i.feito ? 'ok' : ''}"><span class="n" aria-hidden="true">${i.feito ? '✓' : k + 1}</span>
      <div style="min-width:0"><div class="t">${esc(i.titulo)}${i.feito ? '<span class="sr"> (feito)</span>' : ''}</div>
      ${i.feito ? '' : `<div class="c">${i.como}</div><a class="ir" href="${esc(i.link)}">${esc(i.rotulo)} →</a>`}</div></li>`).join('')}</ol>
  </section>`;
}

/** Bom dia, o nome, a data e o que se faz a toda hora — o painel começa por quem está usando. */
function cabecalhoDoInicio(dono, hoje) {
  const hora = Number(new Date().toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }));
  const ola = hora < 12 ? 'Bom dia' : hora < 18 ? 'Boa tarde' : 'Boa noite';
  const [a, m, d] = String(hoje).split('-').map(Number);
  const semana = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'][new Date(Date.UTC(a, m - 1, d)).getUTCDay()];
  const acesso = dono.acesso;
  const pode2 = (p) => !acesso || acesso.pode(p);
  const primeiro = String(dono.nome ?? '').trim().split(/\s+/)[0] || '';
  return `<div class="ola">
    <div><h1>${ola}${primeiro ? `, ${esc(primeiro)}` : ''}</h1><div class="dt">${semana}, ${d} de ${MESES_LONGO[m - 1]}${dono.negocio ? ` · ${esc(dono.negocio)}` : ''}</div></div>
    <div class="rapidas">
      ${pode2('relatorios') ? `<a class="bt2" href="/relatorios/inadimplentes">${ic('receber', 16)} Quem me deve</a>` : ''}
      ${pode2('vendas.lancar') ? `<a class="bt" href="/vendas?novo=1">${ic('mais', 16)}&nbsp;Nova venda</a>` : ''}
    </div>
  </div>
  ${pode2('relatorios') ? `<div class="sugestoes"><span class="r">${ic('perguntar', 15)} Pergunte:</span>${EXEMPLOS.slice(0, 4).map((e) => `<a href="/perguntar?q=${encodeURIComponent(e)}">${esc(e)}</a>`).join('')}</div>` : ''}`;
}

export function paginaPainel({ dono, dados, nonce = null, plano = null, cobranca = null, passos = null, form = null, caixas = null, avisos = null, formAvisos = null }) {
  const a = dados.analise;
  const projecao = !plano || pode(plano, 'projecao');
  const comparativo = !plano || pode(plano, 'comparativo');
  const produtos = blocoProdutos(dados);
  const teto = blocoTeto(dados, dono.mei);

  const frente = !projecao ? blocoTrancado(a, plano) : a ? `
  <div class="secao"><div><h1>O que fazer agora</h1></div></div>
  ${blocoAcoes(a)}

  ${blocoCobranca(cobranca, dono)}

  <div class="secao"><div><h1>Daqui pra frente</h1><div class="dica">a partir de hoje, ${ddmm(dados.hoje)}</div></div></div>
  <div class="grade">
    ${blocoFluxo(a)}
    ${blocoDevedores(a, dono, dados.hoje)}
  </div>
  <div class="grade3">
    ${blocoMeta(a)}
    ${blocoDependencia(a)}
    ${blocoRitmo(a)}
  </div>` : '';

  const corpo = `
${topo(dono, 'painel', '', plano)}

<main class="env">
  ${cabecalhoDoInicio(dono, dados.hoje)}
  ${blocoPassos(passos, form)}
  ${blocoAvisos(avisos, formAvisos)}
  ${blocoCaixasAbertos(caixas)}
  ${frente}

  <div class="secao">
    <div><h1>Como foi ${esc(dados.periodo.rotulo)}</h1><div class="dica">o período escolhido muda só esta parte</div></div>
    ${seletor(dados.periodo.codigo, comparativo)}
  </div>
  ${faixa(dados, comparativo)}
  <div class="grade">
    ${blocoDinheiro(dados, comparativo)}
    ${teto || produtos}
  </div>
  ${teto && produtos ? produtos : ''}
</main>

<footer class="pe">
  <span>Os números vêm do que você registrou no WhatsApp. Projeção não é garantia.</span>
  <span style="display:flex;gap:14px;flex-wrap:wrap"><a href="/exportar">Exportar meus dados</a><a href="/termos">Termos</a><a href="/privacidade">Privacidade</a><a href="/sair?tudo=1">Sair de todos os aparelhos</a></span>
</footer>`;
  return moldura(`Painel · ${dono.negocio ?? dono.nome}`, corpo, nonce, SCRIPT);
}
