/**
 * O ISOLAMENTO entre escritórios, ponta a ponta (servidor de verdade + banco).
 *
 * Cenário: o escritório X tem as empresas A, B e C ativas; o escritório Y tem
 * D, E e F. Um nunca vê o outro. O que se prova:
 *
 *   · a lista de cada um só tem as suas três empresas;
 *   · X pedindo QUALQUER rota de empresa (ver, pacote, relatório, mapa, gravar
 *     mapa, fechar, encerrar, atribuir) de D, E ou F recebe o MESMO 404 que
 *     recebe de uma empresa que não existe (e Y idem), com o id na URL, no corpo
 *     do POST e nas duas ao mesmo tempo;
 *   · pendente, pausado, revogado, expirado, escopo curto, auxiliar sem
 *     atribuição, usuário desativado e escritório suspenso negam, em todas as
 *     rotas de empresa (matriz rotas × estados);
 *   · o dono da empresa D não aprova, nega, pausa nem revoga o vínculo de A, e
 *     só vê a trilha do próprio vínculo;
 *   · trocar de escritório revoga o anterior;
 *   · só dados.js importa módulo de dado de empresa (teste estático).
 */
import { readFileSync, readdirSync } from 'node:fs';
const { consulta, fecha } = await import('../src/banco.js');
const A = await import('../src/escritorio/autoriza.js');
const D = await import('../src/escritorio/dados.js');
const V = await import('../src/escritorio/vinculo.js');
const Sessao = await import('../src/escritorio/sessao.js');
const { ROTAS } = await import('../src/escritorio/rotas.js');
const Acesso = await import('../src/acesso.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { sobeServidor, navegador, formDaEmpresa } = await import('./escritorio-ajuda.mjs');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const PREFIXO = 'IsolTeste';
const DOCS = ['90000000000031', '90000000000032'];
const DOM = '@isolamento-teste.com.br';
const TELS = ['5534900007701', '5534900007702', '5534900007703', '5534900007704', '5534900007705', '5534900007706'];
const INEXISTENTE = '0a1b2c3d-0000-4000-8000-0123456789ab';
const ESCOPOS = ['ver', 'pacote', 'mapa', 'fechar'];
const MES_PASSADO = '2020-02';
let filho = null;

const limpa = async () => {
  await consulta(`DELETE FROM casa WHERE nome LIKE $1`, [`${PREFIXO}%`]);
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1)', [DOCS]);
  await consulta('DELETE FROM escritorio_usuario WHERE lower(email) LIKE $1', [`%${DOM}`]);
};

try {
  await limpa();
  const casa = async (nome, tel) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, natureza_padrao)
      VALUES ($1, $1, 'ambos', false, false, 'empresa', '2099-12-31', 'revenda') RETURNING id`, [`${PREFIXO} ${nome}`])).rows[0].id;
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1, 'Dono', $2, 'titular', $3, now()) RETURNING id`, [c, tel, VERSAO_TERMOS])).rows[0].id;
    return { casa: c, pessoa: p };
  };
  const escritorio = async (i, nome) => (await consulta(`INSERT INTO escritorio (nome, documento, codigo, origem) VALUES ($1, $2, $3, 'console') RETURNING id`, [nome, DOCS[i], `IS000${i}`])).rows[0].id;
  const usuario = async (esc, nome, email, perfil) => (await consulta(`INSERT INTO escritorio_usuario (escritorio_id, nome, email, perfil, mfa_ativo_em) VALUES ($1, $2, $3, $4, now()) RETURNING id`, [esc, nome, email, perfil])).rows[0].id;
  const vinculo = async (esc, c, estado = 'ativo', { escopos = ESCOPOS, expira = "now() + interval '6 months'" } = {}) => (await consulta(
    `INSERT INTO escritorio_vinculo (escritorio_id, casa_id, estado, iniciado_por, escopos, aprovado_em, expira_em, revogado_em)
     VALUES ($1, $2, $3, 'empresa', $4, CASE WHEN $3 IN ('ativo', 'pausado') THEN now() END, ${estado === 'ativo' || estado === 'pausado' ? expira : estado === 'pendente' ? "now() + interval '15 days'" : 'NULL'}, CASE WHEN $3 = 'revogado' THEN now() END) RETURNING id`,
    [esc, c, estado, escopos])).rows[0].id;

  const eX = await escritorio(0, 'Escritório X'), eY = await escritorio(1, 'Escritório Y');
  const xAdmin = await usuario(eX, 'Xavier Admin', `x-admin${DOM}`, 'admin');
  const xCont = await usuario(eX, 'Xuxa Contadora', `x-cont${DOM}`, 'contador');
  const xAux = await usuario(eX, 'Xico Auxiliar', `x-aux${DOM}`, 'auxiliar');
  const yAdmin = await usuario(eY, 'Yara Admin', `y-admin${DOM}`, 'admin');

  const cA = await casa('A', TELS[0]), cB = await casa('B', TELS[1]), cC = await casa('C', TELS[2]);
  const cD = await casa('D', TELS[3]), cE = await casa('E', TELS[4]), cF = await casa('F', TELS[5]);
  const vA = await vinculo(eX, cA.casa), vB = await vinculo(eX, cB.casa), vC = await vinculo(eX, cC.casa);
  const vD = await vinculo(eY, cD.casa), vE = await vinculo(eY, cE.casa), vF = await vinculo(eY, cF.casa);
  const deX = [cA.casa, cB.casa, cC.casa], deY = [cD.casa, cE.casa, cF.casa];

  console.log('\na lista de cada escritório');
  const lista = async (uid) => (await A.empresasVisiveis(uid, 'ver')).map((x) => x.casaId).sort();
  confere('X lista só A, B e C', (await lista(xAdmin)).join() === [...deX].sort().join());
  confere('Y lista só D, E e F', (await lista(yAdmin)).join() === [...deY].sort().join());
  confere('os selos em lote seguem a mesma lista', (await A.selosVisiveis(xAdmin, 'ver')).map((s) => s.casaId).sort().join() === [...deX].sort().join()
    && (await A.selosVisiveis(yAdmin, 'ver')).map((s) => s.casaId).sort().join() === [...deY].sort().join());
  confere('a carteira (lote) do X não tem nada do Y', await (async () => {
    const L = await import('../src/escritorio/lote.js');
    const l = await L.carteiraDoUsuario(xAdmin, MES_PASSADO, '2026-11-25', {});
    return l.length === 3 && l.every((x) => deX.includes(x.id));
  })());

  console.log('\nas rotas de empresa (servidor): 404 idêntico');
  const srv = await sobeServidor(8231);
  filho = srv.filho;
  const sessaoDe = async (uid) => {
    const token = await Sessao.abreSessao(uid, 'Teste/1.0', { mfaOk: true });
    return navegador(srv.base, { cookie: `escritorio=${token}`, form: Sessao.tokenDoFormulario(token), ip: '10.9.9.9' });
  };
  const nX = await sessaoDe(xAdmin), nY = await sessaoDe(yAdmin);
  const rotasDeEmpresa = ROTAS.filter((r) => r.nivel === 'empresa');
  const dos = (r, casaId) => r.padrao.replace(':casa', casaId);
  /** Faz a rota e devolve { status, corpo }. O corpo do POST leva o id de OUTRA empresa também (manipulado). */
  const chama = async (nav, r, casaNaUrl, casaNoCorpo = casaNaUrl) => {
    const caminho = dos(r, casaNaUrl) + (r.metodo === 'GET' ? `?mes=${MES_PASSADO}` : '');
    const w = r.metodo === 'GET' ? await nav.pega(caminho)
      : await nav.posta(caminho, { mes: MES_PASSADO, casa: casaNoCorpo, casa_id: casaNoCorpo, casaId: casaNoCorpo, usuario: xCont, atribuir: 'sim', escopos: ESCOPOS, nome: 'x', plano: 'x' });
    return { status: w.status, corpo: await w.text(), local: w.headers.get('location') ?? '' };
  };
  const referencia = {};
  for (const r of rotasDeEmpresa) referencia[r.id] = await chama(nX, r, INEXISTENTE);
  confere('empresa que não existe: 404 em todas as rotas de empresa', rotasDeEmpresa.every((r) => referencia[r.id].status === 404), JSON.stringify(Object.entries(referencia).map(([k, v]) => [k, v.status])));
  const corposDistintos = new Set(Object.values(referencia).map((x) => x.corpo));
  confere('e o corpo é o mesmo em todas', corposDistintos.size === 1);
  const padraoDe404 = referencia.empresa.corpo;

  let tudoIgual = true, ruins = [];
  for (const [nav, alheias] of [[nX, deY], [nY, deX]]) {
    for (const c of alheias) {
      for (const r of rotasDeEmpresa) {
        const a = await chama(nav, r, c);                 // id alheio na URL
        const b = await chama(nav, r, INEXISTENTE, c);    // id alheio só no corpo (URL de empresa que não existe)
        const e = await chama(nav, r, c, c);              // nos dois
        for (const x of [a, b, e]) if (x.status !== 404 || x.corpo !== padraoDe404 || x.local) { tudoIgual = false; ruins.push(`${r.id}/${c.slice(0, 4)}:${x.status}`); }
      }
    }
  }
  confere('X em D, E e F, e Y em A, B e C: 404 idêntico ao da inexistente, em todas as rotas, com o id na URL e no corpo', tudoIgual, ruins.slice(0, 5).join());
  confere('nada foi gravado: nem trilha de empresa alheia, nem fechamento, nem atribuição', (await consulta(`SELECT count(*)::int n FROM escritorio_trilha WHERE casa_id = ANY($1) AND escritorio_id = $2`, [deY, eX])).rows[0].n === 0
    && (await consulta(`SELECT count(*)::int n FROM escritorio_trilha WHERE casa_id = ANY($1) AND escritorio_id = $2`, [deX, eY])).rows[0].n === 0
    && (await consulta(`SELECT count(*)::int n FROM periodo_fechado WHERE casa_id = ANY($1)`, [[...deX, ...deY]])).rows[0].n === 0
    && (await consulta(`SELECT count(*)::int n FROM escritorio_atribuicao WHERE vinculo_id = ANY($1)`, [[vA, vB, vC, vD, vE, vF]])).rows[0].n === 0);
  const pedeDe = (id) => nX.posta(`/escritorio/pedidos/${id}/aceitar`);
  confere('id de vínculo alheio no pedido do escritório: 404', (await pedeDe(vD)).status === 404 && (await nY.posta(`/escritorio/pedidos/${vA}/recusar`)).status === 404);
  confere('rota que não existe: o mesmo 404', (await nX.pega(`/escritorio/empresas/${cD.casa}/qualquer`)).status === 404 && (await nX.pega(`/escritorio/empresas/${cD.casa}/qualquer`).then((w) => w.text())) === padraoDe404);

  console.log('\no controle positivo: as próprias empresas respondem');
  const bom = {};
  for (const r of rotasDeEmpresa.filter((x) => x.metodo === 'GET')) bom[r.id] = (await chama(nX, r, cA.casa)).status;
  confere('X abre a tela, o pacote e o mapa de A', bom.empresa === 200 && bom.empresaPacote === 200 && bom.empresaMapa === 200, JSON.stringify(bom));
  const fechou = await nX.posta(`/escritorio/empresas/${cA.casa}/fechar`, { mes: MES_PASSADO });
  confere('X fecha o mês passado de A', fechou.status === 303 && (await consulta(`SELECT count(*)::int n FROM periodo_fechado WHERE casa_id = $1`, [cA.casa])).rows[0].n === 1);
  confere('o fechamento não encostou nas empresas de Y', (await consulta(`SELECT count(*)::int n FROM periodo_fechado WHERE casa_id = ANY($1)`, [deY])).rows[0].n === 0);

  console.log('\nmatriz de rotas × estados (todas negam do mesmo jeito)');
  const eZ = eX; // os estados se montam no escritório X, com a empresa nova de cada caso
  const estados = [];
  const novo = async (rotulo, montar) => { const c = await casa(`est ${rotulo}`, `55349000079${String(estados.length).padStart(2, '0')}`); await montar(c); estados.push([rotulo, c.casa]); };
  await novo('pendente', (c) => vinculo(eZ, c.casa, 'pendente'));
  await novo('pausado', (c) => vinculo(eZ, c.casa, 'pausado'));
  await novo('revogado', (c) => vinculo(eZ, c.casa, 'revogado'));
  await novo('expirado', (c) => vinculo(eZ, c.casa, 'ativo', { expira: "now() - interval '1 second'" }));
  await novo('sem vínculo nenhum', async () => {});
  for (const [rotulo, c] of estados) {
    const bad = [];
    for (const r of rotasDeEmpresa) { const x = await chama(nX, r, c); if (x.status !== 404 || x.corpo !== padraoDe404) bad.push(`${r.id}:${x.status}`); }
    confere(`${rotulo}: todas as rotas de empresa dão o 404 uniforme`, bad.length === 0, bad.join());
  }
  // escopo curto: vínculo só "ver" → ver abre, as outras negam
  const curto = await casa('est curto', '5534900007999');
  await vinculo(eZ, curto.casa, 'ativo', { escopos: ['ver'] });
  const sCurto = {};
  for (const r of rotasDeEmpresa) sCurto[r.id] = (await chama(nX, r, curto.casa)).status;
  confere('escopo só "ver": a tela abre; pacote, relatório, mapa e fechar dão 404', sCurto.empresa === 200 && ['empresaPacote', 'empresaRelatorio', 'empresaMapa', 'empresaGravaMapa', 'empresaFecha'].every((k) => sCurto[k] === 404), JSON.stringify(sCurto));
  // auxiliar sem atribuição
  const nAux = await sessaoDe(xAux);
  const bad = [];
  for (const r of rotasDeEmpresa) { const x = await chama(nAux, r, cA.casa); if (x.status !== 404 || x.corpo !== padraoDe404) bad.push(r.id); }
  confere('auxiliar sem atribuição: 404 em todas as rotas, nas empresas do próprio escritório', bad.length === 0, bad.join());
  await consulta('INSERT INTO escritorio_atribuicao (usuario_id, vinculo_id) VALUES ($1, $2)', [xAux, vA]);
  confere('com a atribuição: abre a empresa atribuída e continua sem ver a B', (await chama(nAux, rotasDeEmpresa.find((r) => r.id === 'empresa'), cA.casa)).status === 200
    && (await chama(nAux, rotasDeEmpresa.find((r) => r.id === 'empresa'), cB.casa)).status === 404);
  confere('o auxiliar nunca fecha mês, nem atribuído', (await chama(nAux, rotasDeEmpresa.find((r) => r.id === 'empresaFecha'), cA.casa)).status === 404);
  // escritório suspenso e usuário desativado valem na requisição seguinte
  const nCont = await sessaoDe(xCont);
  const rEmp = rotasDeEmpresa.find((r) => r.id === 'empresa');
  confere('contador do X abre A', (await chama(nCont, rEmp, cA.casa)).status === 200);
  await consulta('UPDATE escritorio_usuario SET ativo = false WHERE id = $1', [xCont]);
  const semUsuario = await chama(nCont, rEmp, cA.casa);
  confere('usuário desativado: a mesma sessão cai na requisição seguinte (sem dado)', semUsuario.status !== 200 && !semUsuario.corpo.includes('IsolTeste A'));
  await consulta('UPDATE escritorio SET situacao = $2 WHERE id = $1', [eX, 'suspenso']);
  const susp = await chama(nX, rEmp, cA.casa);
  confere('escritório suspenso: a mesma sessão cai (sem dado)', susp.status !== 200 && !susp.corpo.includes('IsolTeste A'));
  await consulta('UPDATE escritorio SET situacao = $2 WHERE id = $1', [eX, 'ativo']);
  await consulta('UPDATE escritorio_usuario SET ativo = true WHERE id = $1', [xCont]);
  confere('reativado, volta', (await chama(nX, rEmp, cA.casa)).status === 200);
  await consulta(`UPDATE escritorio_vinculo SET estado = 'pausado' WHERE id = $1`, [vA]);
  confere('a empresa pausa: a próxima requisição da mesma sessão nega', (await chama(nX, rEmp, cA.casa)).status === 404);
  await consulta(`UPDATE escritorio_vinculo SET estado = 'ativo' WHERE id = $1`, [vA]);

  console.log('\no lado da empresa: dono de D não mexe no vínculo de A');
  const sessaoDaEmpresa = async (c) => {
    const s = (await Acesso.abreSessao(c.casa, c.pessoa, 'teste')).sessao;
    return navegador(srv.base, { cookie: `sessao=${s}`, form: formDaEmpresa(s), ip: '10.8.8.8' });
  };
  const nDonoD = await sessaoDaEmpresa(cD), nDonoA = await sessaoDaEmpresa(cA);
  const estadoDe = async (id) => (await consulta('SELECT estado FROM escritorio_vinculo WHERE id = $1', [id])).rows[0].estado;
  const respostas = [];
  for (const acao of ['aprovar', 'negar', 'pausar', 'retomar', 'revogar']) respostas.push((await nDonoD.posta(`/contador/escritorio/${vA}/${acao}`)).status);
  confere('o dono de D, com o id do vínculo de A, recebe 404 em aprovar, negar, pausar, retomar e revogar', respostas.every((s) => s === 404), respostas.join());
  confere('o vínculo de A segue ativo', (await estadoDe(vA)) === 'ativo');
  const telaD = await (await nDonoD.pega('/contador/escritorio')).text();
  const telaA = await (await nDonoA.pega('/contador/escritorio')).text();
  confere('a tela do dono de D não cita o escritório X nem a Y... só o próprio vínculo (Y)', !telaD.includes('Escritório X') && telaD.includes('Escritório Y'));
  confere('a tela do dono de A mostra o escritório X e nada de Y', telaA.includes('Escritório X') && !telaA.includes('Escritório Y'));
  // a trilha: X abre A; só o dono de A a vê
  await nX.pega(`/escritorio/empresas/${cA.casa}?mes=${MES_PASSADO}`);
  const telaA2 = await (await nDonoA.pega('/contador/escritorio')).text();
  const telaD2 = await (await nDonoD.pega('/contador/escritorio')).text();
  confere('a trilha do X em A aparece para o dono de A (com o nome de quem entrou) e não para o dono de D', telaA2.includes('Xavier Admin') && !telaD2.includes('Xavier Admin'));
  confere('o dono de A, que não é do escritório Y, não ganha acesso ao ambiente do contador (sem sessão do escritório: vai entrar)', (await nDonoA.pega('/escritorio')).status === 303);

  console.log('\ntrocar de escritório revoga o anterior');
  // Y pede A pelo código? Não: a empresa A digita o código de Y → pedido pendente; Y aceita → X cai
  const pedido = await V.pedeAoEscritorio(cA.casa, 'IS0001', { pessoaId: cA.pessoa });
  const pend = (await consulta(`SELECT id, estado FROM escritorio_vinculo WHERE casa_id = $1 AND escritorio_id = $2 AND estado = 'pendente'`, [cA.casa, eY])).rows[0];
  confere('digitar o código só cria um pedido PENDENTE (X continua com o acesso, Y ainda não vê)', pedido.ok && !!pend && (await estadoDe(vA)) === 'ativo' && !(await lista(yAdmin)).includes(cA.casa));
  const yU = { id: yAdmin, nome: 'Yara Admin', perfil: 'admin', escritorioId: eY };
  const outroEscritorio = await V.aceitaVinculo({ ...yU, escritorioId: eX }, pend.id);
  confere('um usuário de OUTRO escritório não aceita o pedido de Y', outroEscritorio.naoAchou === true && (await estadoDe(pend.id)) === 'pendente');
  const ac = await V.aceitaVinculo(yU, pend.id);
  confere('Y aceita: Y passa a ver A e o vínculo de X é revogado', ac.ok && (await lista(yAdmin)).includes(cA.casa) && (await estadoDe(vA)) === 'revogado');
  const rev = (await consulta('SELECT motivo FROM escritorio_vinculo WHERE id = $1', [vA])).rows[0];
  confere('motivo "substituido" e X não abre mais A (404 uniforme)', rev.motivo === 'substituido' && (await chama(nX, rEmp, cA.casa)).status === 404 && (await chama(nX, rEmp, cA.casa)).corpo === padraoDe404);
  confere('a lista do X caiu para B e C', (await lista(xAdmin)).join() === [cB.casa, cC.casa].sort().join());

  console.log('\nteste estático: só o gateway chama os módulos de dados');
  const pasta = new URL('../src/escritorio/', import.meta.url);
  const arquivos = readdirSync(pasta).filter((f) => f.endsWith('.js'));
  const DADO = /from\s+['"][^'"]*(contabil\/(apuracao|pacote|mapa|escritorio|web|fiscal-pacote|exportacao|pedidos|retrato|limites)|\/fechamento|\/apuracao|\/estoque|\/financeiro|\/venda|\/movimento|\/mapa-contabil)[^'"]*['"]/;
  const infratores = arquivos.filter((f) => f !== 'dados.js' && DADO.test(readFileSync(new URL(f, pasta), 'utf8')));
  confere('só dados.js importa módulo de dado de empresa', infratores.length === 0, infratores.join());
  const web = readFileSync(new URL('web.js', pasta), 'utf8') + readFileSync(new URL('lote.js', pasta), 'utf8') + readFileSync(new URL('despacho.js', pasta), 'utf8');
  confere('os handlers e o lote não têm SQL de empresa (FROM casa, casa_id, consulta)', !/FROM casa|casa_id|consulta\(/.test(web));
  const rotasSrc = readFileSync(new URL('rotas.js', pasta), 'utf8');
  confere('toda rota que leva :casa é de nível empresa (a tabela confere)', ROTAS.filter((r) => r.padrao.includes(':casa')).every((r) => r.nivel === 'empresa') && /problemasDaTabela/.test(rotasSrc));
  const pastaSrc = new URL('../src/', import.meta.url);
  const quemChamaODado = readdirSync(pastaSrc, { recursive: true }).filter((f) => String(f).endsWith('.js') && /escritorio\/dados\.js$/.test(String(f)) === false)
    .filter((f) => /from\s+['"][^'"]*escritorio\/dados\.js['"]|from\s+['"]\.\/dados\.js['"]/.test(readFileSync(new URL(String(f), pastaSrc), 'utf8')));
  confere('o gateway só é importado por dentro de src/escritorio/', quemChamaODado.every((f) => String(f).startsWith('escritorio/')), quemChamaODado.join());
} catch (e) {
  falhou++;
  console.log('  ERRO', e.stack);
} finally {
  if (filho) filho.kill();
  await limpa().catch((e) => console.log('limpeza:', e.message));
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam`);
process.exitCode = falhou ? 1 : 0;
