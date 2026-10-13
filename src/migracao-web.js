/**
 * A rota da migração (migracao.js).
 *
 *   GET  /migrar                 escolher o arquivo
 *   POST /migrar  acao=previa    lê e mostra o que vai acontecer (não grava)
 *   POST /migrar  acao=gravar    grava e mostra o relatório
 *
 * Sem estado no servidor entre a prévia e a gravação: o texto da planilha
 * volta no formulário da prévia, e a gravação lê e decide de novo — o que
 * entra é o que a regra diz na hora de gravar, não uma prévia velha.
 *
 * /migrar não está em perfis.js e cai no padrão de lá ('exportar'): trazer a
 * base inteira de outro sistema é decisão do dono.
 */
import { randomBytes } from 'node:crypto';
import { consulta } from './banco.js';
import { leMigracao, previaDaMigracao, gravaMigracao, ehCabecalhoDeMigracao, SISTEMAS, TIPOS } from './migracao.js';
import { textoDaPlanilha } from './planilha.js';
import { pode, podeLancar, planoQueTem, textoSemPlano } from './planos.js';
import { paginaMigracao } from './html-migracao.js';

const nonce = () => randomBytes(16).toString('base64');
const TABELA = { clientes: 'cliente', fornecedores: 'fornecedor', produtos: 'produto' };

export function rotasDaMigracao({ donoOuEntrar, html, tokenDoForm, corpoCru, cabecalhosSeguros, hojeISO }) {
  return async function trata(req, res, url) {
    if (url.pathname.replace(/\/+$/, '') !== '/migrar') return false;
    const get = req.method === 'GET', post = req.method === 'POST';
    if (!get && !post) { res.writeHead(405).end(); return true; }
    const dono = await donoOuEntrar(req, res);
    if (!dono) return true;
    const plano = dono.plano;
    const mostra = (extra) => {
      const n = nonce();
      html(res, paginaMigracao({ dono, plano, form: tokenDoForm(req), nonce: n, ...extra }), cabecalhosSeguros(n));
      return true;
    };
    if (get) return mostra({});

    let f;
    try { f = new URLSearchParams((await corpoCru(req)).toString('utf8')); }
    catch { res.writeHead(413).end('planilha grande demais'); return true; }
    if (f.get('form') !== tokenDoForm(req)) { res.writeHead(403).end(); return true; }
    const sistema = SISTEMAS[f.get('sistema')] ? f.get('sistema') : 'auto';
    const tipo = TIPOS[f.get('tipo')] ? f.get('tipo') : 'auto';
    let texto = f.get('csv') ?? '';
    const xlsx = f.get('xlsx');
    if (xlsx) {
      const lida = await textoDaPlanilha(Buffer.from(xlsx.replace(/^data:[^,]*,/, ''), 'base64'), { ehCabecalho: ehCabecalhoDeMigracao });
      if (lida.erro) return mostra({ erro: `Não consegui ler a planilha: ${lida.erro}`, sistema, tipo });
      texto = lida.texto;
    }
    if (!texto.trim()) return mostra({ erro: 'Nenhum arquivo chegou. Escolha a planilha de novo, ou cole as células.', sistema, tipo });
    if (!podeLancar(plano)) return mostra({ erro: textoSemPlano(plano), sistema, tipo });

    const lido = leMigracao(texto, { sistema, tipo });
    if (lido.erro) {
      const ex = (lido.recusadas ?? []).slice(0, 3).map((x) => ` Linha ${x.linha}: ${x.motivo}.`).join('');
      return mostra({ erro: `Não migrei nada: ${lido.erro}${ex}`, texto, sistema: lido.sistema ?? sistema, tipo });
    }
    // produto é estoque, e estoque é recurso de plano (como na importação de sempre)
    if (lido.qual === 'produtos' && !pode(plano, 'estoque')) {
      return mostra({ erro: `Produtos e estoque fazem parte do ${planoQueTem('estoque')?.nome ?? 'plano Empresa+'}. Seu plano hoje é o ${plano.nome}.`, sistema, tipo });
    }

    if (f.get('acao') !== 'gravar') return mostra({ etapa: 'previa', r: await previaDaMigracao(dono.casaId, lido), texto });

    const limite = lido.qual === 'contas' ? Infinity : plano.limites?.[lido.qual] ?? Infinity;
    const jaTem = TABELA[lido.qual]
      ? Number((await consulta(`SELECT count(*) AS n FROM ${TABELA[lido.qual]} WHERE casa_id = $1`, [dono.casaId])).rows[0].n) : 0;
    const r = await gravaMigracao(dono.casaId, lido, { limite, jaTem, hoje: hojeISO() });
    console.log(`migração: ${lido.sistema}/${lido.qual} — ${r.novos.length} novos, ${r.atualizados.length} atualizados, ${r.ignorados.length} de fora`);
    return mostra({ etapa: 'feito', r });
  };
}
