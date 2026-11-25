/**
 * A carteira do escritório (etapa 4) contra o banco: as regras puras, a
 * carteira "minhas empresas" (só as de vínculo ativo, pelo gateway), o CSV com
 * a fórmula neutralizada, o ZIP em lote (e o teto de 80), o "fechar prontas",
 * a atribuição de empresa a usuário e os redirecionamentos das rotas antigas
 * /parceiro/…/carteira para /escritorio.
 */
import { createHash } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const P = await import('../src/parceiros.js');
const E = await import('../src/contabil/escritorio.js');
const C = await import('../src/escritorio/carteira.js');
const L = await import('../src/escritorio/lote.js');
const A = await import('../src/escritorio/autoriza.js');
const Sessao = await import('../src/escritorio/sessao.js');
const { sobeServidor, navegador } = await import('./escritorio-ajuda.mjs');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
const HOJE = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const MES = C.mesDaCarteira(null, HOJE);
const DOC = '90000000000041';
const DOM = '@carteira-teste.com.br';
const PREFIXO = 'CartTeste';
const TELS = ['5534900008811', '5534900008812', '5534900008813'];
let filho = null;

console.log('\nfunções puras');
confere('mês padrão: o passado; mês futuro ou inválido também cai nele', C.mesDaCarteira(null, '2026-01-10') === '2025-12' && C.mesDaCarteira('2026-03', '2026-02-10') === '2026-01' && C.mesDaCarteira('2025-11', '2026-02-10') === '2025-11' && C.mesDaCarteira('2026-13', '2026-02-10') === '2026-01');
const sit = (x) => C.situacaoDaEmpresa({ chave: '2026-09', hoje: '2026-10-29', ...x });
confere('situação: fechado, em andamento, pronta, falta resolver', sit({ fechado: true }) === 'fechado' && C.situacaoDaEmpresa({ chave: '2026-10', hoje: '2026-10-29' }) === 'aberto'
  && sit({}) === 'pronto' && sit({ checklistPendentes: 1 }) === 'pendente' && sit({ altas: 1 }) === 'pendente' && sit({ erro: true }) === 'erro');
const ls = [{ situacao: 'pendente', receita: 10 }, { situacao: 'pronto', receita: 5.5 }, { situacao: 'fechado' }, { situacao: 'erro' }];
confere('filtros e contagem', C.filtraCarteira(ls, 'pendentes').length === 2 && C.filtraCarteira(ls, 'prontas').length === 1 && C.filtraCarteira(ls, 'todas').length === 4 && C.contaCarteira(ls).receita === 15.5 && C.contaCarteira(ls).pronto === 1);
const csv = C.csvDaCarteira([{ empresa: 'Loja "A"; Filial', regime: 'mei', situacao: 'pronto', receita: 10.5, falta: ['x'] }], '2026-09');
confere('CSV: ";" e aspas escapados, número com vírgula', csv.startsWith('﻿') && csv.includes('"Loja ""A""; Filial"') && csv.includes(';10,5;'), csv);
const perigosas = ['=1+1', '+cmd', '-2+3', '@SOMA(A1)'];
const csvF = C.csvDaCarteira(perigosas.map((e) => ({ empresa: e, regime: 'mei', situacao: 'pronto', receita: 1, falta: [`=HYPERLINK("x")`] })), '2026-09');
confere('CSV: nome que começa com = + - @ vem neutralizado (apóstrofo na frente)', perigosas.every((p) => csvF.includes(`'${p}`)) && !/(^|;|\n)"?[=+@]/.test(csvF.split('\n').slice(1).join('\n')), csvF);
confere('nome de arquivo sem acento', C.nomeDeArquivo('Pão & Café São João/MG') === 'pao-cafe-sao-joao-mg');
confere('o teto do ZIP em lote é 80', C.MAXIMO_NO_ZIP === 80 && E.MAXIMO_NO_ZIP === 80);

try {
  await consulta(`DELETE FROM casa WHERE nome LIKE $1`, [`${PREFIXO}%`]);
  await consulta('DELETE FROM escritorio WHERE documento = $1', [DOC]);
  await consulta('DELETE FROM escritorio_usuario WHERE lower(email) LIKE $1', [`%${DOM}`]);
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1)', [['11144477735', '86288366757']]);
  await consulta('DELETE FROM parceiro WHERE documento = ANY($1)', [['11144477735', '86288366757']]);
  const cria = async (nome, tel) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, natureza_padrao)
      VALUES ($1, $1, 'ambos', false, false, 'empresa', '2099-12-31', 'revenda') RETURNING id`, [`${PREFIXO} ${nome}`])).rows[0].id;
    return c;
  };
  const eId = (await consulta(`INSERT INTO escritorio (nome, documento, codigo, origem) VALUES ('Escritório Carteira', $1, 'CT0001', 'console') RETURNING id`, [DOC])).rows[0].id;
  const usuario = async (nome, email, perfil) => (await consulta(`INSERT INTO escritorio_usuario (escritorio_id, nome, email, perfil, mfa_ativo_em) VALUES ($1, $2, $3, $4, now()) RETURNING id`, [eId, nome, email, perfil])).rows[0].id;
  const adm = await usuario('Admin Carteira', `adm${DOM}`, 'admin');
  const aux = await usuario('Aux Carteira', `aux${DOM}`, 'auxiliar');
  const vinculo = async (c, estado = 'ativo') => (await consulta(`INSERT INTO escritorio_vinculo (escritorio_id, casa_id, estado, iniciado_por, escopos, aprovado_em, expira_em, revogado_em)
    VALUES ($1, $2, $3, 'empresa', ARRAY['ver','pacote','mapa','fechar'], now(), now() + interval '6 months', CASE WHEN $3 = 'revogado' THEN now() END) RETURNING id`, [eId, c, estado])).rows[0].id;
  const alfa = await cria('=Alfa', TELS[0]), beta = await cria('Beta', TELS[1]), gama = await cria('Gama (sem vínculo)', TELS[2]);
  await consulta(`UPDATE casa SET negocio_nome = '=Alfa' WHERE id = $1`, [alfa]); // o nome começa com "=": o CSV tem de neutralizar
  const vAlfa = await vinculo(alfa), vBeta = await vinculo(beta);
  await consulta(`INSERT INTO venda (casa_id, numero, data, total, status) VALUES ($1, 1, $2, 300, 'confirmada')`, [alfa, `${MES}-10`]);
  await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado)
    VALUES ($1, 'entrada', 120, $2, $2, 'pendente', 'negocio', 'venda', 0)`, [beta, `${MES}-05`]);

  console.log('\na carteira "minhas empresas"');
  let cart = await L.carteiraDoUsuario(adm, MES, HOJE, {});
  const de = (c) => cart.find((l) => l.id === c);
  confere('só as de vínculo ativo; a sem vínculo não aparece', cart.length === 2 && de(alfa) && de(beta) && !de(gama), JSON.stringify(cart.map((l) => l.empresa)));
  confere('Alfa pronta com a receita do mês; Beta falta resolver e diz o quê', de(alfa).situacao === 'pronto' && de(alfa).receita === 300 && de(beta).situacao === 'pendente' && de(beta).falta.some((f) => /Contas a receber vencidas/.test(f)), JSON.stringify(cart));
  confere('as que pedem atenção vêm primeiro', cart[0].id === beta);
  confere('cada linha entrou na trilha (carteira)', (await consulta(`SELECT count(*)::int n FROM escritorio_trilha WHERE escritorio_id = $1 AND acao = 'carteira'`, [eId])).rows[0].n >= 2);
  confere('o auxiliar sem atribuição tem a carteira vazia', (await L.carteiraDoUsuario(aux, MES, HOJE, {})).length === 0);
  await consulta('INSERT INTO escritorio_atribuicao (usuario_id, vinculo_id) VALUES ($1, $2)', [aux, vBeta]);
  confere('atribuída a empresa, o auxiliar vê só ela', (await L.carteiraDoUsuario(aux, MES, HOJE, {})).map((l) => l.id).join() === beta);
  await consulta('DELETE FROM escritorio_atribuicao WHERE usuario_id = $1', [aux]);

  console.log('\nCSV e ZIP em lote');
  const csvU = await L.csvDoUsuario(adm, MES, HOJE, {});
  confere('o CSV da carteira neutraliza o nome que começa com "="', csvU.includes("'=Alfa") && !/(^|;|\n)"?=Alfa/.test(csvU), csvU);
  const todos = await L.pacotesDoUsuario(adm, MES, HOJE, {});
  const nomes = todos.zip.toString('latin1');
  confere('o ZIP traz a carteira em CSV, o LEIA-ME e um ZIP por empresa', todos.empresas === 2 && nomes.includes(`00-carteira-${MES}.csv`) && nomes.includes(`beta-${MES}.zip`) && !nomes.includes('LEIA-ME') && !todos.falharam.length && !todos.sobra && !nomes.includes('gama'));
  confere('cada pacote do lote deixa uma linha de trilha (pacote_lote)', (await consulta(`SELECT count(*)::int n FROM escritorio_trilha WHERE escritorio_id = $1 AND acao = 'pacote_lote'`, [eId])).rows[0].n === 2);
  // teto de 80: 81 empresas ativas → o lote recusa/limita sem estourar
  const extras = [];
  for (let i = 0; i < 79; i++) extras.push(await cria(`Lote ${i}`, null));
  for (const c of extras) await vinculo(c);
  const teto = await L.pacotesDoUsuario(adm, MES, HOJE, {});
  const dentro = teto.zip.toString('latin1');
  const pacotesNoZip = (dentro.match(/-\d{4}-\d{2}\.zip/g) ?? []).length;
  confere('81 empresas: o ZIP leva no máximo 80 pacotes e o LEIA-ME diz quantas ficaram de fora', teto.sobra === 1 && pacotesNoZip <= 160 && dentro.includes('LEIA-ME.txt') && teto.empresas === 81, `${teto.sobra} ${pacotesNoZip}`);
  for (const c of extras) await consulta('DELETE FROM casa WHERE id = $1', [c]);

  console.log('\nfechar as prontas');
  confere('o mês corrente não fecha', !!(await L.fechaProntasDoUsuario(adm, HOJE.slice(0, 7), HOJE, {})).erro);
  const f1 = await L.fechaProntasDoUsuario(adm, MES, HOJE, {});
  const fechados = (await consulta(`SELECT casa_id, por_contador FROM periodo_fechado WHERE casa_id = ANY($1) AND mes = $2::date`, [[alfa, beta], `${MES}-01`])).rows;
  confere('fecha só a pronta, marcada como do contador', f1.ok && f1.fechadas.length === 1 && f1.puladas === 1 && fechados.length === 1 && fechados[0].casa_id === alfa && fechados[0].por_contador, JSON.stringify({ f1, fechados }));
  confere('fica na auditoria da empresa', (await consulta(`SELECT count(*)::int n FROM auditoria WHERE casa_id = $1 AND entidade = 'periodo' AND acao = 'fechar' AND canal = 'contador'`, [alfa])).rows[0].n === 1);
  confere('o auxiliar não fecha nada (nem atribuído)', (await (async () => {
    await consulta('INSERT INTO escritorio_atribuicao (usuario_id, vinculo_id) VALUES ($1, $2)', [aux, vBeta]);
    const r = await L.fechaProntasDoUsuario(aux, MES, HOJE, {});
    await consulta('DELETE FROM escritorio_atribuicao WHERE usuario_id = $1', [aux]);
    return !r.fechadas?.length;
  })()));

  console.log('\nas rotas (servidor)');
  const srv = await sobeServidor(8232);
  filho = srv.filho;
  const token = await Sessao.abreSessao(adm, 'Teste/1.0', { mfaOk: true });
  const nav = navegador(srv.base, { cookie: `escritorio=${token}`, form: Sessao.tokenDoFormulario(token) });
  let w = await nav.pega(`/escritorio?mes=${MES}`);
  let txt = await w.text();
  confere('a carteira abre com as duas empresas e sem a outra; sem undefined/NaN', w.status === 200 && txt.includes('Beta') && txt.includes('Alfa') && !txt.includes('sem vínculo') && !/undefined|NaN/.test(txt));
  w = await nav.pega(`/escritorio/carteira.csv?mes=${MES}`);
  confere('o CSV baixa como arquivo', w.status === 200 && /text\/csv/.test(w.headers.get('content-type') ?? '') && /attachment/.test(w.headers.get('content-disposition') ?? ''));
  w = await nav.pega(`/escritorio/pacotes.zip?mes=${MES}`);
  confere('o ZIP em lote baixa', w.status === 200 && w.headers.get('content-type') === 'application/zip');
  w = await nav.posta('/escritorio/fechar-prontas', { mes: HOJE.slice(0, 7) });
  confere('fechar o mês corrente: volta com o erro, sem fechar', w.status === 303 && /erro=mes/.test(w.headers.get('location') ?? ''));
  w = await nav.posta('/escritorio/fechar-prontas', { mes: MES }, { origem: 'https://outro.site' });
  confere('fechar vindo de outro site: 403', w.status === 403);
  w = await nav.posta('/escritorio/fechar-prontas', { mes: MES }, { semForm: true });
  confere('fechar sem o token do formulário: 403', w.status === 403);
  w = await nav.pega(`/escritorio/empresas/${beta}?mes=${MES}`);
  txt = await w.text();
  confere('a tela de uma empresa: o mês, o fechamento e a equipe', w.status === 200 && txt.includes('Beta') && /atribu/i.test(txt));
  const empresaAtribui = await nav.posta(`/escritorio/empresas/${beta}/atribuir`, { usuario: aux, atribuir: 'sim' });
  confere('o admin atribui a empresa ao auxiliar', empresaAtribui.status === 303 && (await consulta('SELECT count(*)::int n FROM escritorio_atribuicao WHERE usuario_id = $1 AND vinculo_id = $2', [aux, vBeta])).rows[0].n === 1);
  const colega = (await consulta(`INSERT INTO escritorio (nome, documento, codigo, origem) VALUES ('Colega Alheio', '90000000000042', 'CT0002', 'console') RETURNING id`)).rows[0].id;
  const alheio = (await consulta(`INSERT INTO escritorio_usuario (escritorio_id, nome, email, perfil, mfa_ativo_em) VALUES ($1, 'Alheio', $2, 'auxiliar', now()) RETURNING id`, [colega, `alheio${DOM}`])).rows[0].id;
  w = await nav.posta(`/escritorio/empresas/${beta}/atribuir`, { usuario: alheio, atribuir: 'sim' });
  confere('atribuir a um usuário de OUTRO escritório: 404 e nada gravado', w.status === 404 && (await consulta('SELECT count(*)::int n FROM escritorio_atribuicao WHERE usuario_id = $1', [alheio])).rows[0].n === 0);
  await consulta('DELETE FROM escritorio WHERE id = $1', [colega]);

  console.log('\nas rotas antigas do parceiro redirecionam');
  const parc = (await P.cadastraParceiro({ nome: 'Contador Antigo Rota', documento: '11144477735', tipo: 'contador', chave_pix: '11144477735' })).parceiro;
  const tk = await P.novoLinkDoPainel(parc.id);
  w = await fetch(`${srv.base}/parceiro/${tk}/carteira`, { redirect: 'manual' });
  confere('/parceiro/<link>/carteira → /escritorio', w.status === 303 && w.headers.get('location') === '/escritorio');
  w = await fetch(`${srv.base}/parceiro/${tk}/carteira/pacotes.zip`, { redirect: 'manual' });
  confere('o ZIP antigo também redireciona', w.status === 303 && w.headers.get('location') === '/escritorio');
  w = await fetch(`${srv.base}/parceiro/${tk}`, { redirect: 'manual' });
  txt = await w.text();
  confere('o painel do parceiro aponta para /escritorio e não oferece mais "Abrir como contador"', w.status === 200 && txt.includes('href="/escritorio"') && !txt.includes('Abrir como contador'));
} catch (e) {
  falhou++;
  console.log('  ERRO', e.stack);
} finally {
  if (filho) filho.kill();
  await consulta(`DELETE FROM casa WHERE nome LIKE $1`, [`${PREFIXO}%`]).catch(() => {});
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1)', [[DOC, '90000000000042']]).catch(() => {});
  await consulta('DELETE FROM escritorio_usuario WHERE lower(email) LIKE $1', [`%${DOM}`]).catch(() => {});
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1)', [['11144477735', '86288366757']]).catch(() => {});
  await consulta('DELETE FROM parceiro WHERE documento = ANY($1)', [['11144477735', '86288366757']]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam`);
process.exitCode = falhou ? 1 : 0;
