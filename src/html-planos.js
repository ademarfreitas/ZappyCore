/**
 * /planos — a tabela de comparação. Pública: quem ainda não contratou precisa ver.
 * Gerada de src/planos.js: mudou o plano no código, mudou a página.
 */
import { esc, moldura, topo } from './html.js';
import { logotipo } from './marca.js';
import { fiscalDisponivel } from './html-site.js';
import { PLANOS, ORDEM, RECURSOS, DIAS_DE_TESTE, PLANO_DO_TESTE, CICLOS, frasePrazo } from './planos.js';

const dataBR = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

const reais = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const limite = (v) => (v === Infinity ? 'Ilimitados' : v === 0 ? '—' : String(v));
const SIM = '<span class="sim" aria-label="incluído">✓</span>';
const NAO = '<span class="nao" aria-label="não incluído">—</span>';

const ESTILO = `
.cta-plano{display:inline-block;margin-top:10px;padding:7px 14px;border-radius:9px;border:1.5px solid #CBD3DE;font-size:13px;font-weight:700;color:var(--marinho);background:#fff}
.cta-plano.forte{background:#16805C;border-color:#16805C;color:#fff}
.breve{display:inline-block;font-size:11px;font-weight:700;background:#FEF3D6;color:#7A5200;border-radius:99px;padding:1px 8px;margin-left:4px}
.marca-pub{display:inline-block;margin-bottom:22px}
.marca-pub .logo{display:inline-flex;align-items:center;gap:10px;color:var(--marinho)}
.marca-pub .logo-nome{font-size:19px;letter-spacing:-.025em}
.marca-pub .logo-nome b{font-weight:700}
.marca-pub .logo-nome span{font-weight:500;color:var(--marinho-3)}
.planos{max-width:1080px;margin:0 auto;padding:40px 24px 64px}
.planos h1{font-size:40px;letter-spacing:-.03em;text-align:center;margin:0}
.planos .sub{text-align:center;color:var(--meio);margin-top:8px;font-size:15px}
.teste{margin:18px auto 0;max-width:560px;text-align:center;background:#F1F8F5;border:1px solid #CFE6DC;color:#0B5C42;border-radius:10px;padding:10px 14px;font-size:13.5px}
.tabela{margin-top:28px;background:#fff;border:1px solid var(--borda);border-radius:14px;overflow-x:auto}
.tabela table{width:100%;border-collapse:collapse;min-width:620px}
.tabela th,.tabela td{padding:13px 16px;font-size:13.5px;border-bottom:1px solid #F0F1F3}
.tabela tr:nth-child(even) td{background:#FAFBFB}
.tabela th{vertical-align:bottom;text-align:center;font-weight:600;padding-top:20px}
.tabela th:first-child,.tabela td:first-child{text-align:left;width:46%}
.tabela td{text-align:center}
.tabela th .nome{font-size:15px}
.tabela th .preco{font-variant-numeric:tabular-nums lining-nums;font-size:22px;font-weight:600;letter-spacing:-.02em;margin-top:6px}
.tabela th .preco small{font-size:12px;color:var(--fraco);font-weight:500;margin:0 2px}
.tabela th .ano{font-size:12px;color:var(--fraco);font-weight:500;margin-top:2px}
.tabela th .rec{display:inline-block;margin-top:6px;font-size:11px;color:var(--marinho-3);font-weight:600;letter-spacing:.02em}
.tabela th.dest,.tabela td.dest{background:#F5F8FC !important}
.sim{color:#0F7A57;font-weight:700}
.nao{color:#B4B9BF}
.grupo td{width:auto !important;font-size:11px !important;letter-spacing:.07em;text-transform:uppercase;color:var(--fraco);font-weight:600;background:#fff !important;padding-top:20px !important}
.fora{margin-top:28px;display:grid;grid-template-columns:1fr 1fr;gap:16px}
.fora .cx h2{margin:0 0 8px;font-size:14px}
.fora ul{margin:0;padding-left:18px;font-size:13.5px;line-height:1.8;color:#3F454C}
@media(max-width:700px){.planos h1{font-size:30px}.fora{grid-template-columns:1fr}}
`;

/**
 * O cartão da assinatura, para quem está logado: o que paga, de quanto em
 * quanto tempo e quantos dias faltam. Cortar acesso sem avisar é o jeito mais
 * rápido de perder um cliente que queria continuar pagando.
 */
export function cartaoDaAssinatura(plano) {
  if (plano.emTeste) {
    const d = plano.testeRestam;
    const total = DIAS_DE_TESTE;
    return `<div class="assin${d <= 2 ? ' perto' : ''}">
      <div>
        <div class="rot">Seu teste grátis</div>
        <div class="nome">${esc(plano.nome)} <span class="ciclo">Teste</span></div>
        <div class="linha2">Você está usando tudo do ${esc(PLANOS[PLANO_DO_TESTE].nome)} sem pagar nada.
          Quando o teste acabar, a conta fica <b>somente leitura</b> até você contratar — <b>nada é apagado</b>.</div>
      </div>
      <div>
        <div class="dias">${d}<small>${d === 1 ? 'dia restante' : 'dias restantes'}</small></div>
        <div class="trilho2"><i style="width:${Math.max(3, Math.round(((total - d) / total) * 100))}%"></i></div>
        <div class="quando"><span>começou há ${total - d} ${total - d === 1 ? 'dia' : 'dias'}</span><span>termina ${dataBR(plano.testeAte)}</span></div>
      </div>
    </div>`;
  }
  if (plano.leitura && !plano.venceu) {
    return `<div class="assin venceu">
      <div>
        <div class="rot">Sua conta</div>
        <div class="nome">Somente leitura</div>
        <div class="linha2">A conta ainda não tem um plano ativo. <b>Nada é apagado</b>: você vê o painel e os relatórios e exporta tudo.
          Para lançar, escolha um plano abaixo — a partir de ${reais(PLANOS[ORDEM[0]].mensal)}/mês. Libera assim que o pagamento é confirmado.</div>
      </div>
      <div><div class="dias">—<small>sem plano ativo</small></div></div>
    </div>`;
  }
  if (!plano.ate) {
    return `<div class="assin">
      <div>
        <div class="rot">Seu plano</div>
        <div class="nome">${esc(plano.nome)}${plano.cicloNome ? ` <span class="ciclo">${esc(plano.cicloNome)}</span>` : ''}</div>
        <div class="linha2">Sem data de vencimento — sua conta não expira.</div>
      </div>
      <div><div class="dias">∞<small>sem vencimento</small></div></div>
    </div>`;
  }
  const d = plano.restam;
  // atrasado dentro da tolerância: ainda vale, e o cartão diz até quando
  if (plano.emAtraso) {
    return `<div class="assin venceu">
    <div>
      <div class="rot">Seu plano</div>
      <div class="nome">${esc(PLANOS[plano.contratado]?.nome ?? plano.nome)}${plano.cicloNome ? ` <span class="ciclo">${esc(plano.cicloNome)}</span>` : ''}</div>
      <div class="linha2"><b>Venceu em ${dataBR(plano.ate)}.</b> A conta segue funcionando até <b>${dataBR(plano.toleranciaAte)}</b>; depois fica somente leitura (nada é apagado). Pague com Pix e libera na hora.</div>
    </div>
    <div><div class="dias">${plano.toleranciaRestam}<small>${plano.toleranciaRestam === 0 ? 'último dia' : plano.toleranciaRestam === 1 ? 'dia de tolerância' : 'dias de tolerância'}</small></div></div>
  </div>`;
  }
  const venceu = plano.venceu || d < 0;
  const total = plano.totalDoPeriodo;
  const passou = plano.passouDoPeriodo;
  const preco = plano.preco !== null
    ? `${reais(plano.preco)}${CICLOS[plano.ciclo].por}` : null;
  return `<div class="assin${venceu ? ' venceu' : plano.perto ? ' perto' : ''}">
    <div>
      <div class="rot">Seu plano</div>
      <div class="nome">${esc(PLANOS[plano.contratado]?.nome ?? plano.nome)}${plano.cicloNome ? ` <span class="ciclo">${esc(plano.cicloNome)}</span>` : ''}</div>
      <div class="linha2">${preco ? `${preco} · ` : ''}${venceu
    ? `<b>Venceu em ${dataBR(plano.ate)}.</b> Sua conta está somente leitura — nada foi apagado, e volta tudo assim que renovar.`
    : `Renova em <b>${dataBR(plano.ate)}</b>.${plano.perto ? ' Falta pouco: renove para não perder os recursos.' : ''}`}</div>
    </div>
    <div>
      <div class="dias">${venceu ? '—' : d}<small>${venceu ? frasePrazo(d) : d === 1 ? 'dia restante' : 'dias restantes'}</small></div>
      ${total ? `<div class="trilho2"><i style="width:${Math.max(3, Math.min(100, Math.round((passou / total) * 100)))}%"></i></div>
      <div class="quando"><span>${plano.cicloNome === 'Anual' ? 'ano' : 'mês'} começou ${dataBR(plano.inicioDoPeriodo)}</span><span>vence ${dataBR(plano.ate)}</span></div>` : ''}
    </div>
  </div>`;
}

/** `dono` e `plano` só existem quando a pessoa está logada; sem eles, é a página pública. */
export function paginaPlanos({ dono = null, plano = null } = {}) {
  const col = (k) => (PLANOS[k].recomendado ? ' class="dest"' : '');
  const cab = ORDEM.map((k) => {
    const p = PLANOS[k];
    return `<th${col(k)}><div class="nome">${esc(p.nome)}</div>
      <div class="preco"><small>R$</small>${p.mensal.toLocaleString('pt-BR', { minimumFractionDigits: 2 })}<small>/mês</small></div>
      <div class="ano">ou ${reais(p.anual)}/ano</div>
      ${p.recomendado ? '<span class="rec">Recomendado</span>' : ''}
      <a class="cta-plano${p.recomendado ? ' forte' : ''}" href="${dono ? `/assinatura?plano=${k}` : `/comecar?plano=${k}`}">${dono ? (plano?.contratado === k && !plano?.venceu ? 'Seu plano' : 'Assinar') : 'Assinar'}</a></th>`;
  }).join('');
  const linha = (rot, f) => `<tr><td>${rot}</td>${ORDEM.map((k) => `<td${col(k)}>${f(PLANOS[k])}</td>`).join('')}</tr>`;
  const recurso = (r) => linha(esc(RECURSOS[r]), (p) => (p.recursos.has(r) ? SIM : NAO));

  const logado = !!(dono && plano);
  const corpo = `<main class="planos">
  ${logado ? `<div style="margin-bottom:26px">${cartaoDaAssinatura(plano)}</div>` : `<a class="marca-pub" href="/">${logotipo({ tamanho: 30, fundo: true })}</a>`}
  <h1>${logado ? 'Seu plano e os outros' : 'Compare os planos'}</h1>
  <div class="sub">Tudo que cada plano entrega, lado a lado. Cada plano tem tudo do anterior.</div>
  ${logado ? '' : '<div class="teste">Pague por Pix, boleto ou cartão: o sistema libera sozinho assim que o pagamento é confirmado. Sem fidelidade no mensal.</div>'}
  <div class="tabela"><table>
    <thead><tr><th>Recurso</th>${cab}</tr></thead>
    <tbody>
      <tr class="grupo"><td colspan="${ORDEM.length + 1}">No dia a dia</td></tr>
      ${recurso('whatsapp')}
      ${linha('Mensagens por mês no WhatsApp', (p) => limite(p.limites.whatsapp))}
      ${linha('Lançar por áudio: fale e o sistema anota', () => SIM)}
      ${linha('Lançar por foto ou PDF: nota, cupom, boleto, comprovante de Pix, fatura de cartão', (p) => `${p.limites.fotos} por mês`)}
      ${linha('Contas pessoa física e jurídica (pessoal separado do negócio)', () => SIM)}
      ${recurso('contas')}
      ${recurso('painel_mes')}
      ${recurso('relatorio_basico')}
      <tr class="grupo"><td colspan="${ORDEM.length + 1}">Vender e cobrar</td></tr>
      ${recurso('servicos')}
      ${recurso('orcamentos')}
      ${recurso('faturas')}
      ${recurso('pdv')}
      ${linha(`Notas fiscais (NFS-e, NF-e e NFC-e) por mês${fiscalDisponivel() ? '' : ' <span class="breve">em breve</span>'}`, (p) => limite(p.limites.notas))}
      <tr class="grupo"><td colspan="${ORDEM.length + 1}">Para decidir</td></tr>
      ${recurso('contador')}
      ${recurso('comparativo')}
      ${recurso('projecao')}
      ${recurso('meta')}
      ${recurso('saude')}
      ${recurso('inadimplencia')}
      ${recurso('relatorio_clientes')}
      ${recurso('estoque')}
      ${recurso('planilha')}
      <tr class="grupo"><td colspan="${ORDEM.length + 1}">Equipe</td></tr>
      ${recurso('equipe')}
      ${recurso('multiempresa')}
      <tr class="grupo"><td colspan="${ORDEM.length + 1}">Relacionamento com o cliente</td></tr>
      ${recurso('crm')}
      <tr class="grupo"><td colspan="${ORDEM.length + 1}">Tamanho</td></tr>
      ${linha('Clientes cadastrados', (p) => limite(p.limites.clientes))}
      ${linha('Fornecedores cadastrados', (p) => limite(p.limites.fornecedores))}
      ${linha('Produtos no estoque', (p) => limite(p.limites.produtos))}
      ${linha('Pessoas na conta', (p) => limite(p.limites.pessoas))}
      ${linha('Empresas na conta', (p) => limite(p.limites.empresas))}
    </tbody>
  </table></div>
  <div class="fora">
    <div class="cx"><h2>Em todos os planos, sempre</h2><ul>
      <li>Baixar tudo que é seu: mande <i>exportar meus dados</i></li>
      <li>Apagar tudo, de verdade: mande <i>apagar meus dados</i></li>
      <li>Nenhum lançamento se perde por causa do plano: sem plano ativo a conta fica somente leitura, e volta tudo ao contratar</li>
      <li>Fotos e áudios são lidos e descartados — nunca guardados</li>
    </ul></div>
    <div class="cx"><h2>Ainda não temos</h2><ul>
      <li>Conexão com bancos (Open Finance)</li>
      <li>Cartões de crédito e investimentos</li>
      <li>Lembrete de conta chegando pelo WhatsApp</li>
      <li>Exportação em PDF</li>
      ${fiscalDisponivel() ? '' : '<li>Nota fiscal: em fase final de testes, entra em todos os planos</li>'}
    </ul></div>
  </div>
  <p style="text-align:center;margin-top:28px;font-size:12.5px;color:var(--fraco)">${logado ? '<a href="/painel">← voltar ao painel</a> · ' : ''}<a href="/termos">Termos de uso</a> · <a href="/privacidade">Política de privacidade</a></p>
</main>`;
  const cabeca = logado ? topo(dono, '', '', plano) : '';
  return moldura('Planos', `<style>${ESTILO}</style>${cabeca}${corpo}`);
}
