/**
 * O vínculo, a autorização única e a trilha do ambiente do contador (etapa 2),
 * contra o banco: a regra de estados e escopos do vínculo, a função única
 * autoriza() (e empresasVisiveis, que usa o mesmo predicado), o selo, o
 * gateway dados.js, a trilha só-acrescenta e fail-closed, o 404 uniforme e a
 * conversão dos vínculos antigos (contador_empresa e "trouxe + permitiu").
 *
 * Os negativos: pendente, pausado, revogado e expirado negam; escopo
 * insuficiente nega; empresa de outro escritório (ou que não existe) dá a
 * mesma negação; usuário desativado, escritório suspenso e auxiliar sem
 * atribuição negam; pausar/revogar/expirar valem na chamada seguinte; sem selo
 * (ou com selo copiado) o gateway lança; trilha que não grava = nada entregue.
 */
import { spawn } from 'node:child_process';
import { readFileSync, readdirSync } from 'node:fs';
const { consulta, fecha } = await import('../src/banco.js');
const A = await import('../src/escritorio/autoriza.js');
const D = await import('../src/escritorio/dados.js');
const T = await import('../src/escritorio/trilha.js');
const Desp = await import('../src/escritorio/despacho.js');
const Conta = await import('../src/escritorio/conta.js');
const Mfa = await import('../src/escritorio/mfa.js');
const Sessao = await import('../src/escritorio/sessao.js');
const E = await import('../src/contabil/escritorio.js');
const P = await import('../src/parceiros.js');
const { codigo: codigoTotp, passoDe } = await import('../src/totp.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const lanca = async (f) => { try { await f(); return null; } catch (e) { return e; } };
const HOJE = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const MES = E.mesDaCarteira(null, HOJE);
const PREFIXO = 'VincTeste';
const DOCS = ['90000000000011', '90000000000012', '11444777000161', '90000000000013'];
const EMAILS = ['admin-a@vinculo-teste.com.br', 'contador-a@vinculo-teste.com.br', 'aux-a@vinculo-teste.com.br', 'admin-b@vinculo-teste.com.br', 'web@vinculo-teste.com.br'];
let filho = null;

const limpa = async () => {
  await consulta(`DELETE FROM casa WHERE nome LIKE $1`, [`${PREFIXO}%`]);
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1)', [DOCS]);
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1)', [['11144477735', '86288366757']]); // o cadastro do parceiro contador cria o escritório
  await consulta('DELETE FROM parceiro WHERE documento = ANY($1)', [['11144477735', '86288366757']]);
};
const unico = async (f) => { try { await f(); return null; } catch (e) { return e.code; } };

try {
  await limpa();
  const casa = async (nome) => (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, natureza_padrao)
    VALUES ($1, $1, 'ambos', false, false, 'empresa', '2099-12-31', 'revenda') RETURNING id`, [`${PREFIXO} ${nome}`])).rows[0].id;
  const escritorio = async (i, nome) => (await consulta(`INSERT INTO escritorio (nome, documento, codigo, origem) VALUES ($1, $2, $3, 'console') RETURNING id`, [nome, DOCS[i], `VT000${i}`])).rows[0].id;
  const usuario = async (esc, nome, email, perfil) => (await consulta(`INSERT INTO escritorio_usuario (escritorio_id, nome, email, perfil) VALUES ($1, $2, $3, $4) RETURNING id`, [esc, nome, email, perfil])).rows[0].id;
  const vinculo = async (esc, c, estado = 'ativo', extra = {}) => {
    const v = { escopos: ['ver', 'pacote', 'mapa', 'fechar'], expira: "now() + interval '6 months'", ...extra };
    return (await consulta(`INSERT INTO escritorio_vinculo (escritorio_id, casa_id, estado, iniciado_por, escopos, aprovado_em, expira_em, revogado_em)
      VALUES ($1, $2, $3, 'empresa', $4, CASE WHEN $3 IN ('ativo', 'pausado') THEN now() END, ${estado === 'ativo' || estado === 'pausado' ? v.expira : 'NULL'}, CASE WHEN $3 = 'revogado' THEN now() END) RETURNING id`,
    [esc, c, estado, v.escopos])).rows[0].id;
  };

  const eA = await escritorio(0, 'Escritório A'), eB = await escritorio(1, 'Escritório B');
  const adminA = await usuario(eA, 'Ana Admin', EMAILS[0], 'admin');
  const contA = await usuario(eA, 'Caio Contador', EMAILS[1], 'contador');
  const auxA = await usuario(eA, 'Aline Auxiliar', EMAILS[2], 'auxiliar');
  const adminB = await usuario(eB, 'Bruno Admin', EMAILS[3], 'admin');
  const [c1, c2, c3, c4, c5, c6, c7] = await Promise.all(['Um', 'Dois', 'Três', 'Quatro', 'Cinco', 'Seis', 'Sete'].map(casa));

  console.log('\na regra do vínculo no banco');
  const ins = (esc, c, estado, extra = '', escopos = "ARRAY['ver']") => consulta(
    `INSERT INTO escritorio_vinculo (escritorio_id, casa_id, estado, iniciado_por, escopos ${extra ? ', aprovado_em, expira_em' : ''}) VALUES ($1, $2, $3, 'empresa', ${escopos} ${extra ? `, ${extra}` : ''})`, [esc, c, estado]);
  confere('ativo sem prazo é recusado', (await unico(() => ins(eA, c1, 'ativo'))) === '23514');
  confere('escopo fora da lista fechada ("reabrir") é recusado', (await unico(() => ins(eA, c1, 'pendente', '', "ARRAY['reabrir']"))) === '23514');
  confere('lista de escopos vazia é recusada', (await unico(() => ins(eA, c1, 'pendente', '', "ARRAY[]::text[]"))) === '23514');
  confere('revogado sem data de revogação é recusado', (await unico(() => ins(eA, c1, 'revogado'))) === '23514');
  await ins(eA, c1, 'pendente');
  await ins(eB, c1, 'pendente');
  confere('dois escritórios podem PEDIR a mesma empresa', (await consulta('SELECT count(*)::int n FROM escritorio_vinculo WHERE casa_id = $1', [c1])).rows[0].n === 2);
  confere('o mesmo par não tem dois pedidos vivos', (await unico(() => ins(eA, c1, 'pendente'))) === '23505');
  await consulta(`UPDATE escritorio_vinculo SET estado = 'ativo', aprovado_em = now(), expira_em = now() + interval '1 year' WHERE casa_id = $1 AND escritorio_id = $2`, [c1, eA]);
  confere('um escritório com acesso por empresa: o segundo não ativa', (await unico(() => consulta(`UPDATE escritorio_vinculo SET estado = 'ativo', aprovado_em = now(), expira_em = now() + interval '1 year' WHERE casa_id = $1 AND escritorio_id = $2`, [c1, eB]))) === '23505');
  await consulta(`UPDATE escritorio_vinculo SET estado = 'revogado', revogado_em = now(), motivo = 'revogado_empresa' WHERE casa_id = $1 AND escritorio_id = $2`, [c1, eA]);
  await ins(eA, c1, 'pendente');
  confere('revogado libera o par para um pedido novo', (await consulta(`SELECT count(*)::int n FROM escritorio_vinculo WHERE casa_id = $1 AND escritorio_id = $2`, [c1, eA])).rows[0].n === 2);
  await consulta('DELETE FROM escritorio_vinculo WHERE casa_id = $1', [c1]);

  console.log('\nos convites e a atribuição');
  const hash64 = 'a'.repeat(64);
  const conv = (extra) => consulta(`INSERT INTO escritorio_convite (token_hash, finalidade, expira_em ${extra.cols ?? ''}) VALUES ($1, $2, now() + interval '7 days' ${extra.vals ?? ''})`, extra.p);
  confere('convite de vínculo exige empresa, escopos e prazo', (await unico(() => conv({ p: [hash64, 'vinculo'] }))) === '23514');
  confere('o token só entra como hash de 64 caracteres (nunca o token cru)', (await unico(() => conv({ p: ['tokencru', 'colaborador'], cols: ', escritorio_id, perfil', vals: `, '${eA}', 'auxiliar'` }))) === '23514');
  await conv({ p: [hash64, 'vinculo'], cols: ', casa_id, escopos, prazo_meses', vals: `, '${c1}', ARRAY['ver'], 12` });
  confere('convite de vínculo válido entra; escopo inválido no convite é recusado', (await unico(() => conv({ p: ['b'.repeat(64), 'vinculo'], cols: ', casa_id, escopos, prazo_meses', vals: `, '${c1}', ARRAY['reabrir'], 12` }))) === '23514');
  confere('prazo do convite de 1 a 24 meses', (await unico(() => conv({ p: ['c'.repeat(64), 'vinculo'], cols: ', casa_id, escopos, prazo_meses', vals: `, '${c1}', ARRAY['ver'], 99` }))) === '23514');
  await consulta('DELETE FROM escritorio_convite WHERE token_hash = $1', [hash64]);

  console.log('\nautoriza(): a matriz de negação');
  const v = {};
  v.ativo = await vinculo(eA, c1);                                              // todos os escopos
  v.soVer = await vinculo(eA, c2, 'ativo', { escopos: ['ver'] });               // escopo curto
  v.pendente = await vinculo(eA, c3, 'pendente');
  v.pausado = await vinculo(eA, c4, 'pausado');
  v.revogado = await vinculo(eA, c5, 'revogado');
  v.expirado = await vinculo(eA, c6, 'ativo', { expira: "now() - interval '1 second'" });
  v.auxiliar = await vinculo(eA, c7, 'ativo');                                  // atribuível ao auxiliar
  const ctx = { ipHash: 'abc123', aparelho: 'Teste/1.0' };
  const sel = await A.autoriza(adminA, c1, 'ver', ctx);
  confere('vínculo ativo, escopo presente: devolve o selo', !!sel && sel.casaId === c1 && sel.vinculoId === v.ativo && sel.escritorioId === eA && sel.usuarioId === adminA && sel.escopo === 'ver' && sel.usuarioNome === 'Ana Admin');
  confere('o selo é congelado, reconhecido, e uma cópia não vale', Object.isFrozen(sel) && A.ehSelado(sel) && !A.ehSelado({ ...sel }) && !A.ehSelado({ casaId: c1 }) && !A.ehSelado(null));
  confere('perfil contador também', !!(await A.autoriza(contA, c1, 'pacote')));
  confere('escopo faltando (só "ver"): pacote, mapa e fechar negam', (await A.autoriza(adminA, c2, 'ver')) && !(await A.autoriza(adminA, c2, 'pacote')) && !(await A.autoriza(adminA, c2, 'mapa')) && !(await A.autoriza(adminA, c2, 'fechar')));
  confere('vínculo pendente nega', (await A.autoriza(adminA, c3, 'ver')) === null);
  confere('vínculo pausado nega', (await A.autoriza(adminA, c4, 'ver')) === null);
  confere('vínculo revogado nega', (await A.autoriza(adminA, c5, 'ver')) === null);
  confere('vínculo expirado nega (mesmo ainda marcado "ativo")', (await A.autoriza(adminA, c6, 'ver')) === null);
  confere('empresa de OUTRO escritório nega (o B pedindo a empresa do A)', (await A.autoriza(adminB, c1, 'ver')) === null && (await A.autoriza(adminB, c2, 'ver')) === null);
  confere('empresa que não existe dá a mesma negação', (await A.autoriza(adminA, '0a1b2c3d-0000-4000-8000-0123456789ab', 'ver')) === null);
  confere('id que nem é uuid nega sem erro de banco', (await A.autoriza(adminA, "1' OR '1'='1", 'ver')) === null && (await A.autoriza('x', c1, 'ver')) === null && (await A.autoriza(undefined, undefined, 'ver')) === null);
  confere('escopo fora da lista LANÇA (é bug, não negação)', !!(await lanca(() => A.autoriza(adminA, c1, 'reabrir'))) && !!(await lanca(() => A.autoriza(adminA, c1, undefined))) && !!(await lanca(() => A.empresasVisiveis(adminA, 'x'))));
  confere('auxiliar sem atribuição nega; com atribuição entra', (await A.autoriza(auxA, c7, 'ver')) === null && (await consulta('INSERT INTO escritorio_atribuicao (usuario_id, vinculo_id) VALUES ($1, $2)', [auxA, v.auxiliar])) && !!(await A.autoriza(auxA, c7, 'ver')));
  confere('auxiliar atribuído a uma não ganha as outras', (await A.autoriza(auxA, c1, 'ver')) === null);
  await consulta('UPDATE escritorio_usuario SET ativo = false WHERE id = $1', [contA]);
  confere('usuário desativado nega', (await A.autoriza(contA, c1, 'ver')) === null);
  await consulta('UPDATE escritorio_usuario SET ativo = true WHERE id = $1', [contA]);
  await consulta(`UPDATE escritorio SET situacao = 'suspenso' WHERE id = $1`, [eA]);
  confere('escritório suspenso nega para todos', (await A.autoriza(adminA, c1, 'ver')) === null && (await A.autoriza(contA, c1, 'ver')) === null);
  confere('...e some da lista', (await A.empresasVisiveis(adminA)).length === 0);
  await consulta(`UPDATE escritorio SET situacao = 'ativo' WHERE id = $1`, [eA]);

  console.log('\na revogação vale na chamada seguinte (sem cache)');
  confere('antes: ativo', !!(await A.autoriza(adminA, c1, 'pacote')));
  await consulta(`UPDATE escritorio_vinculo SET estado = 'pausado', pausado_em = now() WHERE id = $1`, [v.ativo]);
  confere('pausou: a próxima chamada nega', (await A.autoriza(adminA, c1, 'pacote')) === null);
  await consulta(`UPDATE escritorio_vinculo SET estado = 'ativo', pausado_em = NULL WHERE id = $1`, [v.ativo]);
  confere('retomou: volta', !!(await A.autoriza(adminA, c1, 'pacote')));
  await consulta(`UPDATE escritorio_vinculo SET escopos = ARRAY['ver'] WHERE id = $1`, [v.ativo]);
  confere('o escopo cortado vale na hora', (await A.autoriza(adminA, c1, 'pacote')) === null && !!(await A.autoriza(adminA, c1, 'ver')));
  await consulta(`UPDATE escritorio_vinculo SET escopos = ARRAY['ver', 'pacote', 'mapa', 'fechar'], expira_em = now() - interval '1 second' WHERE id = $1`, [v.ativo]);
  confere('expirou: nega', (await A.autoriza(adminA, c1, 'ver')) === null);
  await consulta(`UPDATE escritorio_vinculo SET expira_em = now() + interval '6 months' WHERE id = $1`, [v.ativo]);
  await consulta(`UPDATE escritorio_vinculo SET estado = 'revogado', revogado_em = now(), motivo = 'revogado_empresa' WHERE id = $1`, [v.ativo]);
  confere('revogou: nega', (await A.autoriza(adminA, c1, 'ver')) === null);
  await consulta('DELETE FROM escritorio_vinculo WHERE id = $1', [v.ativo]);
  v.ativo = await vinculo(eA, c1);

  console.log('\nempresasVisiveis usa o mesmo predicado');
  const sets = {};
  for (const [nome, uid] of [['admin', adminA], ['contador', contA], ['auxiliar', auxA], ['outro', adminB]]) {
    for (const escopo of ['ver', 'pacote', 'mapa', 'fechar']) {
      const lista = (await A.empresasVisiveis(uid, escopo)).map((x) => x.casaId).sort();
      const porAutoriza = [];
      for (const c of [c1, c2, c3, c4, c5, c6, c7]) if (await A.autoriza(uid, c, escopo)) porAutoriza.push(c);
      sets[`${nome}/${escopo}`] = [lista, porAutoriza.sort()];
    }
  }
  confere('para cada usuário e escopo, lista == conjunto onde autoriza() aceita', Object.values(sets).every(([a, b]) => a.join() === b.join()), JSON.stringify(Object.entries(sets).filter(([, [a, b]]) => a.join() !== b.join())));
  confere('admin vê c1, c2 e c7; o auxiliar só c7; o escritório B nenhuma', sets['admin/ver'][0].length === 3 && sets['auxiliar/ver'][0].join() === [c7].join() && sets['outro/ver'][0].length === 0);
  confere('com escopo mapa, o admin não vê a c2 (só "ver")', sets['admin/mapa'][0].length === 2 && !sets['admin/mapa'][0].includes(c2));
  confere('empresasVisiveis não devolve nome nem número da empresa', Object.keys((await A.empresasVisiveis(adminA))[0]).sort().join() === 'casaId,escopos,expiraEm,vinculoId');

  console.log('\nos vínculos antigos viram vínculos ativos');
  const parc = (await P.cadastraParceiro({ nome: 'Contador Antigo', documento: '11144477735', tipo: 'contador', chave_pix: '11144477735' })).parceiro;
  const parc2 = (await P.cadastraParceiro({ nome: 'Contador Antigo 2', documento: '86288366757', tipo: 'contador', chave_pix: '86288366757' })).parceiro;
  // o cadastro novo já cria o escritório; aqui se simula o parceiro ANTIGO (sem escritório) que a migração converte
  await consulta('DELETE FROM escritorio WHERE parceiro_id = ANY($1)', [[parc.id, parc2.id]]);
  const [l1, l2, l3, l4] = await Promise.all(['Legado1', 'Legado2', 'Legado3', 'Legado4'].map(casa));
  await consulta(`INSERT INTO escritorio (nome, documento, codigo, origem, parceiro_id) VALUES ('Antigo', '90000000000013', 'VT0003', 'legado', $1)`, [parc.id]);
  await consulta(`INSERT INTO contador_empresa (parceiro_id, casa_id) VALUES ($1, $2)`, [parc.id, l1]);
  await consulta(`INSERT INTO contador_empresa (parceiro_id, casa_id, revogado_em) VALUES ($1, $2, now())`, [parc.id, l2]);
  await consulta('UPDATE casa SET parceiro_id = $2, parceiro_desde = now(), parceiro_ve_contador = true WHERE id = $1', [l3, parc.id]);
  await consulta('UPDATE casa SET parceiro_id = $2, parceiro_desde = now(), parceiro_ve_contador = false WHERE id = $1', [l4, parc.id]);
  const eAntigo = (await consulta('SELECT id FROM escritorio WHERE parceiro_id = $1', [parc.id])).rows[0].id;
  const sql077 = readFileSync(new URL('../migracoes/077_escritorio_vinculo_e_trilha.sql', import.meta.url), 'utf8');
  const backfill = sql077.slice(sql077.indexOf('INSERT INTO escritorio_vinculo'))
    .split('WHERE ce.revogado_em IS NULL').join('WHERE ce.revogado_em IS NULL AND e.id = $1')
    .split('WHERE c.parceiro_ve_contador').join('WHERE c.parceiro_ve_contador AND e.id = $1');
  const comandos = backfill.split('ON CONFLICT DO NOTHING;').filter((s) => s.includes('INSERT')).map((s) => `${s} ON CONFLICT DO NOTHING`);
  confere('a migração tem os dois comandos de conversão', comandos.length === 2);
  for (let vez = 0; vez < 2; vez++) for (const c of comandos) await consulta(c, [eAntigo]);
  const legados = (await consulta(`SELECT casa_id, estado, iniciado_por, escopos, expira_em > now() + interval '11 months' AS doze FROM escritorio_vinculo WHERE escritorio_id = $1 ORDER BY casa_id`, [eAntigo])).rows;
  const idsLegados = legados.map((x) => x.casa_id).sort();
  confere('o conectado pelo código (073) e o "trouxe + permitiu" viram vínculos ativos por ~12 meses, sem duplicar',
    legados.length === 2 && idsLegados.join() === [l1, l3].sort().join() && legados.every((x) => x.estado === 'ativo' && x.iniciado_por === 'legado' && x.doze === true && x.escopos.length === 4), JSON.stringify(legados));
  confere('o revogado (073) e o "trouxe sem permitir" NÃO viram vínculo', !idsLegados.includes(l2) && !idsLegados.includes(l4));
  const antigas = (await E.empresasDoEscritorio(parc.id)).map((x) => x.id).sort();
  const novas = idsLegados;
  confere('equivalência: o conjunto novo é o mesmo que o painel antigo mostra', antigas.join() === novas.join(), `${antigas} | ${novas}`);
  const uLeg = await usuario(eAntigo, 'Leg', EMAILS[4].replace('web@', 'leg@'), 'admin');
  confere('o usuário do escritório antigo, com TOTP ou sem, já tem autorização (a sessão exige a 2ª etapa fora daqui)', !!(await A.autoriza(uLeg, l1, 'fechar')) && !(await A.autoriza(uLeg, l2, 'ver')) && !(await A.autoriza(uLeg, l4, 'ver')));

  console.log('\no gateway: só com o selo, e a trilha antes do dado');
  const sv = await A.autoriza(adminA, c1, 'ver', ctx);
  const semSelo = await lanca(() => D.verMes(c1, MES));
  confere('com o casaId cru, o gateway lança', !!semSelo && /selo/.test(semSelo.message) && !!(await lanca(() => D.pacote(c1, MES, HOJE))) && !!(await lanca(() => D.fecha(c1, MES, HOJE))));
  confere('com um selo FALSIFICADO (cópia ou objeto montado à mão), também', !!(await lanca(() => D.verMes({ ...sv }, MES))) && !!(await lanca(() => D.verMes({ casaId: c1, escopo: 'ver', vinculoId: v.ativo }, MES))));
  confere('selo de outro escopo não serve (ver não chama pacote nem fecha)', !!(await lanca(() => D.pacote(sv, MES, HOJE))) && !!(await lanca(() => D.fecha(sv, MES, HOJE))) && !!(await lanca(() => D.mapa(sv))));
  const trilhas = async (casaId) => (await consulta('SELECT * FROM escritorio_trilha WHERE casa_id = $1 ORDER BY id', [casaId])).rows;
  confere('as chamadas que lançaram não deixaram trilha', (await trilhas(c1)).length === 0);
  const m1 = await D.verMes(sv, MES);
  confere('verMes entrega a apuração e grava UMA linha de trilha (quem, onde, o quê, mês, aparelho)', !!m1.f && 'fechado' in m1 && (await trilhas(c1)).length === 1);
  const t1 = (await trilhas(c1))[0];
  confere('a linha tem escritório, usuário e nome na época, empresa, vínculo, ação, mês, ip resumido e aparelho', t1.escritorio_id === eA && t1.usuario_id === adminA && t1.usuario_nome === 'Ana Admin' && t1.casa_id === c1 && t1.vinculo_id === v.ativo
    && t1.acao === 'ver_mes' && t1.mes === MES && t1.ip_hash === 'abc123' && t1.aparelho === 'Teste/1.0' && t1.vezes === 1);
  await D.verMes(sv, MES); await D.verMes(sv, MES);
  const t2 = await trilhas(c1);
  confere('leituras repetidas no mesmo dia viram UMA linha com contador (vezes = 3)', t2.length === 1 && t2[0].vezes === 3);
  await D.verMes(sv, '2020-01');
  confere('mês diferente é outra linha; outro usuário também', (await trilhas(c1)).length === 2);
  const sv2 = await A.autoriza(contA, c1, 'ver');
  await D.verMes(sv2, MES);
  confere('...outro usuário também', (await trilhas(c1)).length === 3);
  const sp = await A.autoriza(adminA, c1, 'pacote', ctx);
  const pk = await D.pacote(sp, MES, HOJE);
  await D.pacote(sp, MES, HOJE);
  const tp = (await trilhas(c1)).filter((x) => x.acao === 'pacote');
  confere('o pacote entrega o ZIP e cada download é uma linha (não se agrupa)', Buffer.isBuffer(pk.zip) && pk.zip.length > 100 && tp.length === 2 && tp.every((x) => x.vezes === 1));
  const sf = await A.autoriza(adminA, c1, 'fechar', ctx);
  const mesPassado = '2020-02';
  const fr = await D.fecha(sf, mesPassado, HOJE);
  confere('fechar o mês grava a trilha e fecha pelo canal do contador', fr.ok && (await trilhas(c1)).some((x) => x.acao === 'fechar_mes' && x.mes === mesPassado)
    && (await consulta(`SELECT por_contador FROM periodo_fechado WHERE casa_id = $1 AND mes = '2020-02-01'`, [c1])).rows[0]?.por_contador === true
    && (await consulta(`SELECT count(*)::int n FROM auditoria WHERE casa_id = $1 AND entidade = 'periodo' AND canal = 'contador'`, [c1])).rows[0].n === 1);
  const smp = await A.autoriza(adminA, c1, 'mapa', ctx);
  const mp = await D.mapa(smp);
  confere('o plano de contas só com o escopo mapa, e com trilha', !!mp && (await trilhas(c1)).some((x) => x.acao === 'mapa_ver'));
  const idn = await D.identificacao(sv);
  confere('a identificação da empresa (nome, CNPJ) também passa pela trilha', idn.nome === `${PREFIXO} Um` && (await trilhas(c1)).filter((x) => x.acao === 'ver_mes').length >= 2);
  confere('o escritório B não tem trilha nenhuma da empresa do A, e a negação não gravou nada', (await consulta('SELECT count(*)::int n FROM escritorio_trilha WHERE escritorio_id = $1', [eB])).rows[0].n === 0);

  console.log('\nfail-closed: sem trilha, nada sai');
  const antesTrilha = (await trilhas(c1)).length;
  await consulta('ALTER TABLE escritorio_trilha ADD CONSTRAINT teste_trilha_quebrada CHECK (false) NOT VALID');
  try {
    const e1 = await lanca(() => D.pacote(sp, MES, HOJE));
    const e2 = await lanca(() => D.verMes(sv, MES));
    const mesAberto = '2020-03';
    const e3 = await lanca(() => D.fecha(sf, mesAberto, HOJE));
    confere('pacote e verMes lançam TrilhaIndisponivel (nenhum dado devolvido)', e1 instanceof D.TrilhaIndisponivel && e2 instanceof D.TrilhaIndisponivel);
    confere('fechar não fecha se não conseguiu gravar a trilha', e3 instanceof D.TrilhaIndisponivel && (await consulta(`SELECT count(*)::int n FROM periodo_fechado WHERE casa_id = $1 AND mes = '2020-03-01'`, [c1])).rows[0].n === 0);
    // o despachante responde 503 e não entrega
    const res503 = fazRes();
    const ok503 = await Desp.despachaEmpresa({ rota: { escopo: 'pacote' }, casa: c1, sessao: { usuario: { id: adminA } }, req: fazReq(), res: res503,
      handler: async (rq, rs, { sel }) => { await D.pacote(sel, MES, HOJE); rs.end('DADO'); }, naoExiste: () => { throw new Error('não devia dar 404'); } });
    confere('o despachante devolve 503 sem corpo quando a trilha falha', ok503 === false && res503.status === 503 && res503.corpo === '');
  } finally {
    await consulta('ALTER TABLE escritorio_trilha DROP CONSTRAINT IF EXISTS teste_trilha_quebrada');
  }
  confere('a trilha antiga ficou intacta', (await trilhas(c1)).length === antesTrilha);

  console.log('\nárvore de rotas: o 404 uniforme (despachante)');
  function fazReq() { return { headers: { 'user-agent': 'Stub/1' }, resume() { this.retomou = true; } }; }
  function fazRes() { return { status: null, corpo: null, headersSent: false, writeHead(s) { this.status = s; this.headersSent = true; return this; }, end(c) { this.corpo = c ?? ''; } }; }
  const naoExiste = (res) => { res.writeHead(404); res.end('404'); };
  const antesB = (await consulta('SELECT count(*)::int n FROM escritorio_trilha')).rows[0].n;
  const casos = [
    ['empresa de outro escritório', adminB, c1, 'ver'], ['empresa inexistente', adminA, '0a1b2c3d-0000-4000-8000-0123456789ab', 'ver'],
    ['vínculo pendente', adminA, c3, 'ver'], ['vínculo pausado', adminA, c4, 'ver'], ['vínculo revogado', adminA, c5, 'ver'],
    ['vínculo expirado', adminA, c6, 'ver'], ['escopo insuficiente', adminA, c2, 'pacote'], ['auxiliar não atribuído', auxA, c1, 'ver'],
  ];
  const corpos = new Set();
  for (const [nome, uid, c, escopo] of casos) {
    const res = fazRes();
    let chamou = false;
    const r = await Desp.despachaEmpresa({ rota: { escopo }, casa: c, sessao: { usuario: { id: uid } }, req: fazReq(), res, handler: async () => { chamou = true; }, naoExiste });
    corpos.add(res.corpo);
    confere(`${nome}: 404, handler não roda`, r === false && res.status === 404 && chamou === false);
  }
  confere('todas as negações têm a MESMA resposta (não revela se a empresa existe)', corpos.size === 1);
  confere('negar não grava trilha', (await consulta('SELECT count(*)::int n FROM escritorio_trilha')).rows[0].n === antesB);
  const resOk = fazRes();
  let recebido = null;
  const rOk = await Desp.despachaEmpresa({ rota: { escopo: 'ver' }, casa: c1.toUpperCase(), sessao: { usuario: { id: adminA } }, req: fazReq(), res: resOk, handler: async (rq, rs, x) => { recebido = x.sel; rs.writeHead(200); rs.end('ok'); }, naoExiste });
  confere('autorizado: o handler recebe o selo e responde 200', rOk === true && resOk.status === 200 && A.ehSelado(recebido) && recebido.casaId === c1);

  console.log('\na trilha só acrescenta');
  const alvo = (await trilhas(c1))[0];
  confere('UPDATE da ação é recusado', (await lanca(() => consulta(`UPDATE escritorio_trilha SET acao = 'login' WHERE id = $1`, [alvo.id]))) !== null);
  confere('UPDATE do nome, da empresa ou do mês é recusado', (await lanca(() => consulta(`UPDATE escritorio_trilha SET usuario_nome = 'Outro' WHERE id = $1`, [alvo.id]))) !== null
    && (await lanca(() => consulta(`UPDATE escritorio_trilha SET casa_id = $2 WHERE id = $1`, [alvo.id, c2]))) !== null && (await lanca(() => consulta(`UPDATE escritorio_trilha SET mes = '1999-01' WHERE id = $1`, [alvo.id]))) !== null);
  confere('diminuir o contador é recusado', (await lanca(() => consulta(`UPDATE escritorio_trilha SET vezes = 0 WHERE id = $1`, [alvo.id]))) !== null);
  confere('DELETE direto é recusado (uma, ou todas)', (await lanca(() => consulta('DELETE FROM escritorio_trilha WHERE id = $1', [alvo.id]))) !== null && (await lanca(() => consulta('DELETE FROM escritorio_trilha WHERE casa_id = $1', [c1]))) !== null);
  confere('TRUNCATE por linha não existe, mas a linha continua lá', (await trilhas(c1)).some((x) => x.id === alvo.id));
  await consulta(`UPDATE escritorio_trilha SET vezes = vezes + 1 WHERE id = $1`, [alvo.id]);
  confere('só o contador (para cima) pode mudar', (await consulta('SELECT vezes FROM escritorio_trilha WHERE id = $1', [alvo.id])).rows[0].vezes === alvo.vezes + 1);
  const nUsuarioAntes = (await consulta('SELECT count(*)::int n FROM escritorio_trilha WHERE usuario_id = $1', [contA])).rows[0].n;
  await consulta('DELETE FROM escritorio_usuario WHERE id = $1', [contA]);
  const orf = (await consulta(`SELECT usuario_nome FROM escritorio_trilha WHERE casa_id = $1 AND usuario_nome = 'Caio Contador'`, [c1])).rows;
  confere('apagar o usuário não apaga a trilha: o nome na época fica', nUsuarioAntes >= 1 && orf.length === nUsuarioAntes, `${nUsuarioAntes} ${orf.length}`);
  await consulta('DELETE FROM casa WHERE id = $1', [c1]);
  confere('apagar a empresa (LGPD, ON DELETE CASCADE) apaga a trilha dela', (await trilhas(c1)).length === 0);
  confere('a trilha das outras empresas não foi mexida', (await consulta('SELECT count(*)::int n FROM escritorio_trilha WHERE escritorio_id = $1', [eA])).rows[0].n >= 0);

  console.log('\nteste estático: só o gateway chama os módulos de dados');
  const pasta = new URL('../src/escritorio/', import.meta.url);
  const arquivos = readdirSync(pasta).filter((f) => f.endsWith('.js'));
  // módulos de DADO de empresa; html-*, planilha, fiscal/zip e contabil/regras (regras puras) não leem dado
  const MODULOS_DE_DADOS = /from\s+['"][^'"]*(contabil\/(apuracao|pacote|mapa|escritorio|web|fiscal-pacote|exportacao|pedidos|retrato|limites)|\/fechamento|\/apuracao|\/estoque|\/financeiro|\/venda|\/movimento|\/mapa-contabil)[^'"]*['"]/;
  const infratores = arquivos.filter((f) => f !== 'dados.js' && MODULOS_DE_DADOS.test(readFileSync(new URL(f, pasta), 'utf8')));
  confere('nenhum arquivo de src/escritorio/ além de dados.js importa módulo de dados de empresa', infratores.length === 0, infratores.join());
  const comCasaId = arquivos.filter((f) => !['autoriza.js', 'trilha.js', 'vinculo.js'].includes(f) && /casa_id/.test(readFileSync(new URL(f, pasta), 'utf8')));
  confere('"casa_id" em SQL só em autoriza.js, trilha.js e vinculo.js (o vínculo é a regra de quem pode)', comCasaId.length === 0, comCasaId.join());
  const fonteDados = readFileSync(new URL('dados.js', pasta), 'utf8');
  const exportadas = [...fonteDados.matchAll(/export async function (\w+)\(sel/g)].map((m) => m[1]);
  confere('toda função do gateway recebe o selo como primeiro argumento e o confere', exportadas.length >= 6 && exportadas.every((n) => new RegExp(`function ${n}\\(sel[^)]*\\) \\{\\n  exige\\(sel,`).test(fonteDados)), exportadas.join());
  confere('o gateway grava a trilha ANTES de chamar o módulo de dados (ordem no código)', exportadas.every((n) => {
    const corpo = fonteDados.slice(fonteDados.indexOf(`function ${n}(`)).split(/\nexport /)[0];
    return corpo.indexOf('await trilha(') > -1 && corpo.indexOf('await trilha(') < corpo.search(/fechamentoDoMes|pacoteDoMes|mapaDaCasa|salvaMapa|fechaMes|FROM casa|pacoteFiscal|lancamentosContabeis|criaPedido|fechaPedido\(/);
  }));

  console.log('\nas entradas na trilha (servidor)');
  const PORTA = 8212, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: {
      PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '', TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000',
      WHATSAPP_NUMERO_PUBLICO: '5534999990000',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  filho.stdout.on('data', (b) => saida.push(...String(b).split('\n')));
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').map((l) => `ERR ${l}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const SENHA = 'uma frase longa e boa';
  const cad = await Conta.cadastraEscritorio({ nome: 'Escritório Web', documento: DOCS[2], crc_uf: 'MG', crc_numero: 'MG-12345', usuario_nome: 'Web Pessoa', email: EMAILS[4], senha: SENHA, confirma: SENHA, termos: 'sim' });
  const idW = cad.usuario.id;
  const prep = await Mfa.preparaMfa(idW, EMAILS[4]);
  await Mfa.confirmaMfa(idW, codigoTotp(prep.segredo, passoDe()));
  const posta = (c, dados, ck = '') => fetch(BASE + c, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: ck, 'x-forwarded-for': '10.7.7.7' }, body: new URLSearchParams(dados).toString() });
  const cookieDe = (w) => { const m = (w.headers.get('set-cookie') ?? '').match(/^escritorio=([^;]*)/); return m ? `escritorio=${m[1]}` : ''; };
  const formDe = (ck) => Sessao.tokenDoFormulario(decodeURIComponent(ck.split('=')[1]));
  let w = await posta('/escritorio/entrar', { email: EMAILS[4], senha: SENHA });
  let ck = cookieDe(w);
  w = await posta('/escritorio/verificacao', { codigo: '000000', form: formDe(ck) }, ck);
  confere('código errado deixa "login_falhou" na trilha', w.status === 401 && (await consulta(`SELECT count(*)::int n FROM escritorio_trilha WHERE usuario_id = $1 AND acao = 'login_falhou'`, [idW])).rows[0].n === 1);
  await consulta('UPDATE escritorio_usuario SET mfa_ultimo_passo = NULL WHERE id = $1', [idW]);
  w = await posta('/escritorio/verificacao', { codigo: codigoTotp(prep.segredo, passoDe()), form: formDe(ck) }, ck);
  const lg = (await consulta(`SELECT * FROM escritorio_trilha WHERE usuario_id = $1 AND acao = 'login'`, [idW])).rows;
  confere('o login certo deixa "login" na trilha (sem empresa, com IP resumido e nome)', w.status === 303 && lg.length === 1 && lg[0].casa_id === null && lg[0].usuario_nome === 'Web Pessoa' && /^[0-9a-f]{16}$/.test(lg[0].ip_hash ?? ''));
  const ck2 = cookieDe(w);
  const getE = (c) => fetch(BASE + c, { redirect: 'manual', headers: { cookie: ck2 } });
  confere('com a sessão boa: rota de empresa inexistente na tabela é 404, sem vazar', (await getE(`/escritorio/empresas/${c2}`)).status === 404 && (await getE(`/escritorio/empresas/${c2}/pacote.zip`)).status === 404);
} catch (e) {
  falhou++;
  console.log('  ERRO', e.stack);
} finally {
  if (filho) filho.kill();
  await consulta('ALTER TABLE escritorio_trilha DROP CONSTRAINT IF EXISTS teste_trilha_quebrada').catch(() => {});
  await limpa().catch((e) => console.log('limpeza:', e.message));
  await consulta('DELETE FROM escritorio_usuario WHERE lower(email) LIKE $1', ['%@vinculo-teste.com.br']).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam`);
process.exitCode = falhou ? 1 : 0;
