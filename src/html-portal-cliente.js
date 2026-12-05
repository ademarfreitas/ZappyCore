/**
 * Página do Portal do Cliente (self-service)
 * Servida em GET /cliente/<token> (pública, sem login do dono).
 * Usa o mesmo sistema de design do painel (html.js) para consistência visual.
 */
import { esc } from './html.js';
import { simbolo } from './marca.js';

export function paginaPortalCliente({ dados, nomeEmpresa, nonce, erro }) {
 if (erro) {
 return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Portal do Cliente</title>
<style nonce="${nonce}">
:root{--fundo:#F4F6F9;--papel:#fff;--tinta:#0F1B2D;--meio:#475467;--borda:#E4E7EC;--marinho:#12263F;--r:10px;--largura:600px;--rua:24px}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Inter,system-ui,sans-serif;color:var(--tinta);background:var(--fundo);line-height:1.6;font-size:14px;display:flex;align-items:center;justify-content:center;min-height:100vh;padding:var(--rua)}
.cx{background:var(--papel);border:1px solid var(--borda);border-radius:var(--r);padding:40px 32px;text-align:center;max-width:var(--largura);width:100%}
.cx h1{font-size:20px;margin-bottom:12px}
.cx p{color:var(--meio);font-size:14px}
</style></head><body>
<div class="cx">
 <div style="margin-bottom:16px">${simbolo({ tamanho: 48, fundo: true })}</div>
 <h1>${esc(erro)}</h1>
 <p>Este link pode ter expirado ou sido revogado. Entre em contato com a empresa para obter um novo acesso.</p>
</div>
</body></html>`;
 }

 const d = dados;
 const dinheiro = (v) => `R$ ${Number(v).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`;

 return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Meu Portal | ${esc(nomeEmpresa)}</title>
<meta name="robots" content="noindex,nofollow">
<style nonce="${nonce}">
:root{--fundo:#F4F6F9;--papel:#fff;--suave:#F8FAFC;--tinta:#0F1B2D;--meio:#475467;--fraco:#667085;--borda:#E4E7EC;--linha:#EEF0F4;--marinho:#12263F;--marinho-2:#1D3A5F;--entra:#0F7A57;--barro:#C2410C;--barro-fundo:#FDF1EB;--r:10px;--r-g:14px;--sombra:0 1px 2px rgba(16,24,40,.04);--largura:800px;--rua:24px}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Inter,system-ui,sans-serif;color:var(--tinta);background:var(--fundo);line-height:1.6;font-size:14px;-webkit-font-smoothing:antialiased}
.env{max-width:var(--largura);margin:0 auto;padding:0 var(--rua)}
header{background:var(--marinho);padding:16px 0;color:#fff}
header .env{display:flex;align-items:center;gap:12px}
header h1{font-size:16px;font-weight:600}
.hero{background:var(--suave);border-bottom:1px solid var(--borda);padding:32px 0}
.hero .env{display:flex;flex-direction:column;gap:8px}
.hero h2{font-size:22px;font-weight:700;letter-spacing:-.015em}
.hero p{color:var(--meio);font-size:14px}
.secao{padding:32px 0}
.grade{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:12px;margin-bottom:24px}
.stat{background:var(--papel);border:1px solid var(--borda);border-radius:var(--r);padding:16px;text-align:center;box-shadow:var(--sombra)}
.stat strong{display:block;font-size:24px;font-weight:700;color:var(--marinho);font-variant-numeric:tabular-nums}
.stat span{font-size:12px;color:var(--fraco);margin-top:2px;display:block}
.cx{background:var(--papel);border:1px solid var(--borda);border-radius:var(--r-g);padding:20px 24px;box-shadow:var(--sombra);margin-bottom:16px}
.cx h3{font-size:15px;font-weight:600;margin-bottom:12px}
table{width:100%;border-collapse:collapse;font-size:13px}
th{text-align:left;padding:8px 12px;border-bottom:2px solid var(--borda);color:var(--fraco);font-weight:600;font-size:11px;text-transform:uppercase;letter-spacing:.05em}
td{padding:10px 12px;border-bottom:1px solid var(--linha)}
tr:last-child td{border-bottom:none}
.tag{display:inline-block;padding:2px 8px;border-radius:4px;font-size:11px;font-weight:600}
.tag-atrasado{background:var(--barro-fundo);color:var(--barro)}
.tag-pendente{background:#FEF7E6;color:#946200}
.tag-pago{background:#EEF7F3;color:var(--entra)}
.vazio{text-align:center;padding:24px;color:var(--fraco);font-size:13px}
footer{padding:24px 0;text-align:center;font-size:12px;color:var(--fraco);border-top:1px solid var(--borda)}
@media(max-width:600px){.grade{grid-template-columns:repeat(2,1fr)}.hero h2{font-size:18px}}
</style></head><body>

<header><div class="env">
 ${simbolo({ tamanho: 24, fundo: false })}
 <h1>${esc(nomeEmpresa)}</h1>
</div></header>

<section class="hero"><div class="env">
 <h2>Olá, ${esc(d.nome || 'cliente')}!</h2>
 <p>Bem-vindo ao seu portal exclusivo. Aqui você vê seu histórico, saldo e pode pagar suas contas.</p>
</div></section>

<section class="secao"><div class="env">
 <div class="grade">
 <div class="stat"><strong>${d.resumo.total_compras}</strong><span>Compras</span></div>
 <div class="stat"><strong>${dinheiro(d.resumo.total_gasto)}</strong><span>Total gasto</span></div>
 <div class="stat"><strong>${dinheiro(d.resumo.ticket_medio)}</strong><span>Ticket médio</span></div>
 <div class="stat"><strong>${dinheiro(d.saldo_pendente)}</strong><span>Saldo pendente</span></div>
 </div>

 ${d.contas_pendentes.length > 0 ? `
 <div class="cx">
 <h3>Contas pendentes (${d.contas_pendentes.length})</h3>
 <table>
 <thead><tr><th>Vencimento</th><th>Descrição</th><th>Valor</th><th>Status</th></tr></thead>
 <tbody>
 ${d.contas_pendentes.map((c) => `<tr>
 <td>${c.data_vencimento ? c.data_vencimento.split('-').reverse().slice(0, 2).join('/') : '-'}</td>
 <td>${esc(c.descricao || '-')}</td>
 <td style="font-weight:600">${dinheiro(c.valor)}</td>
 <td><span class="tag ${c.atrasado ? 'tag-atrasado' : 'tag-pendente'}">${c.atrasado ? `Atrasado (${Math.abs(c.dias_atraso)} dias)` : 'Pendente'}</span></td>
 </tr>`).join('')}
 </tbody>
 </table>
 </div>` : '<div class="cx"><div class="vazio">✅ Nenhuma conta pendente. Tudo em dia!</div></div>'}

 <div class="cx">
 <h3>Histórico de compras</h3>
 ${d.historico.length > 0 ? `
 <table>
 <thead><tr><th>Data</th><th>Produtos</th><th>Valor</th></tr></thead>
 <tbody>
 ${d.historico.map((h) => `<tr>
 <td style="white-space:nowrap">${h.data_formatada}</td>
 <td>${esc(h.produtos || '-')}</td>
 <td style="font-weight:600">${dinheiro(h.total)}</td>
 </tr>`).join('')}
 </tbody>
 </table>` : '<div class="vazio">Nenhuma compra registrada ainda.</div>'}
 </div>
</div></section>

<footer><div class="env">Portal do Cliente · ${esc(nomeEmpresa)} · Powered by Zappy Core</div></footer>
</body></html>`;
}