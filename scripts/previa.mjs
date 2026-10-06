/**
 * Pré-visualização do painel e dos relatórios com dados reais, sem login e
 * sem WhatsApp. Só escuta em 127.0.0.1 — nunca sobe (scripts/ está no
 * .gcloudignore).
 *
 *   node --env-file=.env.local scripts/previa.mjs <final-do-telefone>
 */
import http from 'node:http';
import { painel } from '../src/consultas.js';
import { paginaPainel } from '../src/html.js';
import { paginaRelatorio, paginaRelatorios, csvDoRelatorio } from '../src/html-relatorios.js';
import { relatorio, RELATORIOS } from '../src/relatorios.js';
import { qualRelatorio } from '../src/parser.js';
import { consulta } from '../src/banco.js';
import { hoje } from '../src/data.js';
import { paginaPlanos } from '../src/html-planos.js';
import { planoDaCasa } from '../src/assinatura.js';
import { planoEfetivo } from '../src/planos.js';

const FINAL = process.argv[2] ?? process.env.PREVIA_TELEFONE;
const PORTA = 8123;
if (!FINAL) { console.error('passe o final do telefone'); process.exit(1); }

const pagina = (res, html) => {
  res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
  res.end(html);
};

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://127.0.0.1:${PORTA}`);
    if (url.pathname === '/planos') return pagina(res, paginaPlanos());
    const c = (await consulta(
      `SELECT p.casa_id, p.nome, k.negocio_nome, k.mei FROM pessoa p JOIN casa k ON k.id = p.casa_id
        WHERE p.telefone LIKE $1 LIMIT 1`, [`%${FINAL}`])).rows[0];
    if (!c) { res.writeHead(404).end('conta não achada'); return; }
    const dono = { nome: c.nome, negocio: c.negocio_nome, mei: c.mei, tetoAnual: 81000 };
    const p = url.searchParams.get('p') ?? 'mes';
    // só na prévia: ?plano=pessoal simula outro plano sem mexer na conta
    const plano = url.searchParams.get('plano') ? planoEfetivo({ plano: url.searchParams.get('plano') }, hoje()) : await planoDaCasa(c.casa_id, hoje());

    const m = url.pathname.match(/^\/relatorios(?:\/([a-z]+)(\.csv)?)?\/?$/);
    if (m) {
      const qual = m[1];
      if (!qual) {
        const q = url.searchParams.get('q') ?? '';
        const achado = q ? qualRelatorio(q) : null;
        if (achado) {
          res.writeHead(302, { location: `/relatorios/${achado.qual}${RELATORIOS[achado.qual].periodo ? `?p=${achado.periodo}` : ''}` }).end();
          return;
        }
        const resumo = Object.fromEntries(await Promise.all(Object.keys(RELATORIOS)
          .map(async (k) => [k, await relatorio(k, c.casa_id, hoje(), 'mes')])));
        return pagina(res, paginaRelatorios({ dono, resumo, busca: q, naoAchei: !!q }));
      }
      const dados = await relatorio(qual, c.casa_id, hoje(), p);
      if (m[2]) {
        res.writeHead(200, { 'content-type': 'text/csv; charset=utf-8' });
        res.end(csvDoRelatorio(qual, dados));
        return;
      }
      return pagina(res, paginaRelatorio({ dono, qual, dados, codigo: p }));
    }
    const dados = await painel(c.casa_id, hoje(), 81000, p);
    return pagina(res, paginaPainel({ dono, dados, plano }));
  } catch (e) {
    res.writeHead(500, { 'content-type': 'text/plain; charset=utf-8' }).end(String(e.stack));
  }
}).listen(PORTA, '127.0.0.1', () => console.log(`prévia em http://127.0.0.1:${PORTA}/painel`));
