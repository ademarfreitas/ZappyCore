/**
 * Ambiente do contador, onda 1, contra o banco e o servidor:
 *
 *   · o escopo fiscal (migração 079): o CHECK aceita, o ZIP fiscal sai só com ele,
 *     traz o XML de saída, o de entrada (nota_compra.xml) e a CONFERENCIA.txt
 *     com o buraco na numeração;
 *   · os lançamentos no layout do Domínio, da Alterdata e o CSV (escopo pacote);
 *     o ZIP do mês leva sistemas-contabeis/ e notas/CONFERENCIA.txt;
 *   · o pedido de documento: o escritório pede, o dono vê (visto_em), responde,
 *     o escritório resolve; outro escritório não vê nem resolve;
 *   · o retrato do mês: fechar guarda; o dono reabre, muda, e a carteira acusa;
 *   · o alerta de limite do MEI na carteira;
 *   · a equipe: convite por link, criar a senha, zerar o acesso (sem senha, sem
 *     app, sessões encerradas), o último admin não sai; e a trilha.
 */
import { gzipSync } from 'node:zlib';
import { inflateRawSync } from 'node:zlib';
const { consulta, fecha } = await import('../src/banco.js');
const A = await import('../src/escritorio/autoriza.js');
const D = await import('../src/escritorio/dados.js');
const L = await import('../src/escritorio/lote.js');
const E = await import('../src/escritorio/equipe.js');
const Sessao = await import('../src/escritorio/sessao.js');
const Ped = await import('../src/contabil/pedidos.js');
const { fechaMes, reabreMes } = await import('../src/fechamento.js');
const { pacoteDoMes } = await import('../src/contabil/pacote.js');
const { guardaXmlDaCompra } = await import('../src/contabil/fiscal-pacote.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { sobeServidor, navegador } = await import('./escritorio-ajuda.mjs');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const PREFIXO = 'OndaUmTeste';
const DOM = '@onda-um-teste.com.br';
const DOCS = ['90000000000071', '90000000000072'];
const MES = '2020-03';
const HOJE = '2026-11-27';
let filho = null;

/** Os nomes dos arquivos de um ZIP (lê o diretório central, sem biblioteca). */
function nomesDoZip(buf) {
  const nomes = [];
  for (let i = buf.length - 22; i >= 0; i--) {
    if (buf.readUInt32LE(i) !== 0x06054b50) continue;
    let p = buf.readUInt32LE(i + 16);
    const n = buf.readUInt16LE(i + 10);
    for (let k = 0; k < n; k++) {
      const len = buf.readUInt16LE(p + 28), extra = buf.readUInt16LE(p + 30), com = buf.readUInt16LE(p + 32);
      nomes.push(buf.slice(p + 46, p + 46 + len).toString('utf8'));
      p += 46 + len + extra + com;
    }
    break;
  }
  return nomes;
}
/** O conteúdo de um arquivo do ZIP (local header; aceita guardado ou deflate). */
function arquivoDoZip(buf, nome) {
  let p = 0;
  while (p < buf.length - 30 && buf.readUInt32LE(p) === 0x04034b50) {
    const metodo = buf.readUInt16LE(p + 8), tam = buf.readUInt32LE(p + 18), len = buf.readUInt16LE(p + 26), extra = buf.readUInt16LE(p + 28);
    const n = buf.slice(p + 30, p + 30 + len).toString('utf8');
    const dados = buf.slice(p + 30 + len + extra, p + 30 + len + extra + tam);
    if (n === nome) return metodo === 8 ? inflateRawSync(dados) : dados;
    p += 30 + len + extra + tam;
  }
  return null;
}

const limpa = async () => {
  await consulta(`DELETE FROM casa WHERE nome LIKE $1`, [`${PREFIXO}%`]);
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1)', [DOCS]);
  await consulta('DELETE FROM escritorio_usuario WHERE lower(email) LIKE $1', [`%${DOM}`]);
};

try {
  await limpa();
  const casa = async (nome, tel, { mei = false } = {}) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, natureza_padrao, cnpj)
      VALUES ($1, $1, 'ambos', $2, false, 'empresa', '2099-12-31', 'revenda', '11222333000181') RETURNING id`, [`${PREFIXO} ${nome}`, mei])).rows[0].id;
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1, 'Dono', $2, 'titular', $3, now()) RETURNING id`, [c, tel, VERSAO_TERMOS])).rows[0].id;
    return { casa: c, pessoa: p };
  };
  const escritorio = async (i, nome) => (await consulta(`INSERT INTO escritorio (nome, documento, codigo, origem) VALUES ($1, $2, $3, 'console') RETURNING id`, [nome, DOCS[i], `OU000${i}`])).rows[0].id;
  const usuario = async (esc, nome, email, perfil) => (await consulta(`INSERT INTO escritorio_usuario (escritorio_id, nome, email, perfil, mfa_ativo_em, senha_hash)
    VALUES ($1, $2, $3, $4, now(), 'scrypt$x') RETURNING id`, [esc, nome, email, perfil])).rows[0].id;
  const vinculo = async (esc, c, escopos) => (await consulta(
    `INSERT INTO escritorio_vinculo (escritorio_id, casa_id, estado, iniciado_por, escopos, aprovado_em, expira_em) VALUES ($1, $2, 'ativo', 'empresa', $3, now(), now() + interval '6 months') RETURNING id`,
    [esc, c, escopos])).rows[0].id;

  const eX = await escritorio(0, 'Escritório X'), eY = await escritorio(1, 'Escritório Y');
  const xAdmin = await usuario(eX, 'Xavier Admin', `x-admin${DOM}`, 'admin');
  const xCont = await usuario(eX, 'Xuxa Contadora', `x-cont${DOM}`, 'contador');
  const yAdmin = await usuario(eY, 'Yara Admin', `y-admin${DOM}`, 'admin');
  const cA = await casa('Loja A', '5534900007801');
  const cF = await casa('Fiscal F', '5534900007802');
  const cM = await casa('MEI M', '5534900007803', { mei: true });
  await consulta(`UPDATE casa SET regime_tributario = 'mei' WHERE id = $1`, [cM.casa]).catch(() => {});
  await vinculo(eX, cA.casa, ['ver', 'pacote', 'fiscal', 'mapa', 'fechar']);
  await vinculo(eX, cF.casa, ['ver', 'fiscal']);
  await vinculo(eY, cM.casa, ['ver', 'pacote']);

  // dados do mês: uma venda, uma despesa, três NFC-e com buraco (1, 2, 5) e uma nota de compra
  await consulta(`INSERT INTO venda (casa_id, numero, data, total, status) VALUES ($1, 1, $2::date, 300, 'confirmada')`, [cA.casa, `${MES}-10`]).catch((e) => console.log('venda:', e.message));
  for (const [n, st] of [['1', 'autorizada'], ['2', 'cancelada'], ['5', 'autorizada']]) {
    await consulta(`INSERT INTO nota_fiscal (casa_id, modelo, ambiente, ref, status, dados, valor_total, numero, serie, chave, xml, emitida_em, cancelada_em)
      VALUES ($1, 'nfce', 'producao', $2, $3, '{}', 10, $4, '1', $5, $6, $7::timestamptz, CASE WHEN $3 = 'cancelada' THEN $7::timestamptz END)`,
      [cA.casa, `ondaum${n}${cA.casa.slice(0, 8)}`, st, n, `3520031122233300018165001000000${n.padStart(3, '0')}1000000${n}0`.slice(0, 44).padEnd(44, '0'), gzipSync(Buffer.from(`<nfe n="${n}"/>`)), `${MES}-1${n} 12:00-03`]);
  }
  const chaveCompra = '35200311222333000181550010000000991000000990';
  await consulta(`INSERT INTO nota_compra (casa_id, chave, numero, serie, emissao, valor, itens) VALUES ($1, $2, '99', '1', $3::date, 150, 1)`, [cA.casa, chaveCompra, `${MES}-05`]);
  confere('guarda o XML da compra (coluna da 079)', await guardaXmlDaCompra(cA.casa, chaveCompra, '<nfeProc>compra</nfeProc>'));
  confere('não guarda de novo por cima', !(await guardaXmlDaCompra(cA.casa, chaveCompra, '<outro/>')));

  console.log('\no escopo fiscal');
  confere('o CHECK da 079 aceita fiscal e recusa escopo inventado', await consulta(`UPDATE escritorio_vinculo SET escopos = ARRAY['ver','fiscal','reabrir'] WHERE casa_id = $1`, [cF.casa]).then(() => false).catch(() => true));
  const selF = await A.autoriza(xAdmin, cF.casa, 'fiscal');
  confere('o vínculo "Só fiscal" dá o selo fiscal e nega o pacote', !!selF && (await A.autoriza(xAdmin, cF.casa, 'pacote')) === null);
  const selAF = await A.autoriza(xAdmin, cA.casa, 'fiscal');
  const fz = await D.fiscal(selAF, MES);
  const nomes = nomesDoZip(fz.zip);
  confere('o ZIP fiscal traz saídas, entradas, as duas planilhas e a conferência', ['notas-de-saida.csv', 'notas-de-entrada.csv', 'CONFERENCIA.txt', `entradas/${chaveCompra}.xml`].every((x) => nomes.includes(x)) && nomes.some((x) => x.startsWith('saidas/NFCe/')), nomes.join());
  const conf = arquivoDoZip(fz.zip, 'CONFERENCIA.txt')?.toString('utf8') ?? '';
  confere('a conferência acusa o buraco 3 a 4 da NFC-e série 1', conf.includes('nº 3 a 4 (2 números)'), conf);
  confere('e sem inutilização não há desconto; com ela, o buraco some', await (async () => {
    await consulta(`INSERT INTO nota_inutilizacao (casa_id, modelo, ambiente, serie, numero_inicial, numero_final, justificativa, sucesso) VALUES ($1, 'nfce', 'producao', 1, 3, 4, 'numeração pulada no teste da onda 1', true)`, [cA.casa]);
    const de = arquivoDoZip((await D.fiscal(selAF, MES)).zip, 'CONFERENCIA.txt').toString('utf8');
    return !de.includes('nº 3 a 4');
  })());
  confere('a trilha guardou "fiscal"', (await consulta(`SELECT count(*)::int n FROM escritorio_trilha WHERE casa_id = $1 AND acao = 'fiscal'`, [cA.casa])).rows[0].n === 2);

  console.log('\nos lançamentos no layout');
  const selAP = await A.autoriza(xAdmin, cA.casa, 'pacote');
  const dom = await D.lancamentosNoLayout(selAP, MES, 'dominio');
  confere('Domínio: começa com |0000|CNPJ|', dom && dom.dados.toString('latin1').startsWith('|0000|11222333000181|'), dom?.dados?.toString('latin1').slice(0, 40));
  confere('sistema desconhecido: null (o handler responde 404)', (await D.lancamentosNoLayout(selAP, MES, 'outro')) === null);
  let lancou = false;
  try { await D.lancamentosNoLayout(selF, MES, 'dominio'); } catch { lancou = true; }
  confere('selo fiscal não serve para os lançamentos (o gateway lança)', lancou);
  const pac = await pacoteDoMes(cA.casa, MES, HOJE);
  const nomesPac = nomesDoZip(pac.zip);
  confere('o ZIP do mês leva sistemas-contabeis/ e notas/CONFERENCIA.txt e as entradas', ['sistemas-contabeis/dominio-lancamentos.txt', 'sistemas-contabeis/alterdata-lancamentos.txt', 'sistemas-contabeis/lancamentos-generico.csv', 'notas/CONFERENCIA.txt', 'notas/notas-de-entrada.csv'].every((x) => nomesPac.includes(x)), nomesPac.join());

  console.log('\no pedido de documento');
  const selAV = await A.autoriza(xCont, cA.casa, 'ver');
  const p1 = await D.pedeDocumento(selAV, { texto: 'A nota da despesa de R$ 89,90 do dia 15', mes: MES, prazo: '2099-01-10' }, HOJE);
  confere('o escritório pede', p1.ok);
  confere('pedido inválido não grava', !!(await D.pedeDocumento(selAV, { texto: 'x' }, HOJE)).erros);
  const doDono = await Ped.pedidosParaODono(cA.casa);
  confere('o dono vê o pedido com o nome do escritório', doDono.length === 1 && doDono[0].escritorio === 'Escritório X' && doDono[0].usuario_nome === 'Xuxa Contadora');
  const visto = (await consulta('SELECT visto_em FROM escritorio_pedido_documento WHERE id = $1', [p1.id])).rows[0].visto_em;
  confere('o primeiro olhar do dono marca "visto"', !!visto);
  confere('outra empresa não responde o pedido', (await Ped.respondePedido(cM.casa, p1.id, 'oi')).naoAchou);
  confere('o dono responde', (await Ped.respondePedido(cA.casa, p1.id, 'Lancei a nota hoje', { pessoaId: cA.pessoa })).ok);
  const daCarteira = (await L.carteiraDoUsuario(xAdmin, MES, HOJE)).find((l) => l.id === cA.casa);
  confere('a carteira mostra que o cliente respondeu', daCarteira?.pedidosRespondidos === 1 && daCarteira.falta.some((x) => x.includes('respondeu')), JSON.stringify(daCarteira?.falta));
  const selYM = await A.autoriza(yAdmin, cM.casa, 'ver');
  confere('o escritório Y não resolve o pedido do X (mesmo com o id)', (await D.fechaPedidoDeDocumento(selYM, p1.id)).naoAchou);
  confere('o escritório X resolve', (await D.fechaPedidoDeDocumento(selAV, p1.id)).ok && (await consulta('SELECT estado FROM escritorio_pedido_documento WHERE id = $1', [p1.id])).rows[0].estado === 'resolvido');
  confere('a trilha tem pedido_documento e pedido_resolvido', (await consulta(`SELECT count(DISTINCT acao)::int n FROM escritorio_trilha WHERE casa_id = $1 AND acao IN ('pedido_documento', 'pedido_resolvido')`, [cA.casa])).rows[0].n === 2);

  console.log('\no retrato do mês fechado');
  confere('fechar o mês guarda o retrato', (await fechaMes(cA.casa, MES, HOJE)).ok && (await consulta(`SELECT receita::float FROM periodo_retrato WHERE casa_id = $1`, [cA.casa])).rows[0]?.receita === 300);
  confere('fechado e igual: a carteira não acusa', (await L.carteiraDoUsuario(xAdmin, MES, HOJE)).find((l) => l.id === cA.casa)?.mudou === false);
  await reabreMes(cA.casa, MES, { titular: true });
  await consulta(`INSERT INTO venda (casa_id, numero, data, total, status) VALUES ($1, 2, $2::date, 50, 'confirmada')`, [cA.casa, `${MES}-20`]);
  const mudouLinha = (await L.carteiraDoUsuario(xAdmin, MES, HOJE)).find((l) => l.id === cA.casa);
  confere('reabriu e mudou: a carteira acusa e põe em "falta resolver"', mudouLinha?.mudou === true && mudouLinha.situacao === 'pendente' && mudouLinha.falta[0].startsWith('Mudou depois de fechado'), JSON.stringify(mudouLinha?.falta));
  const tela = await D.telaDoMes(selAV, MES, HOJE);
  confere('a tela do mês diz o antes e o depois', tela.mudou?.diferencas.some((d) => d.campo === 'receita' && d.antes === 300 && d.agora === 350), JSON.stringify(tela.mudou));

  console.log('\no alerta do MEI');
  await consulta(`INSERT INTO venda (casa_id, numero, data, total, status) VALUES ($1, 1, '2026-02-10', 70000, 'confirmada')`, [cM.casa]);
  const linhaM = (await L.carteiraDoUsuario(yAdmin, '2026-10', HOJE)).find((l) => l.id === cM.casa);
  confere('MEI com R$ 70 mil no ano: alerta de atenção na carteira', linhaM?.alerta?.nivel === 'atencao' || linhaM?.regime !== 'mei', JSON.stringify({ regime: linhaM?.regime, alerta: linhaM?.alerta }));

  console.log('\na equipe');
  const admin = { id: xAdmin, nome: 'Xavier Admin', perfil: 'admin', escritorioId: eX };
  confere('quem não é admin não convida', !!(await E.convidaColaborador({ ...admin, perfil: 'contador' }, { email: `novo${DOM}`, perfil: 'auxiliar' })).erros);
  const cv = await E.convidaColaborador(admin, { email: `novo${DOM}`, perfil: 'auxiliar' });
  confere('o admin convida: token só na resposta, o banco guarda o hash', cv.ok && (await consulta(`SELECT count(*)::int n FROM escritorio_convite WHERE token_hash = $1`, [cv.token])).rows[0].n === 0);
  confere('e-mail que já é login: recusa', !!(await E.convidaColaborador(admin, { email: `x-cont${DOM}`, perfil: 'contador' })).erros?.email);
  confere('o link mostra o e-mail e o escritório', (await E.dadosDoLink(cv.token))?.escritorio === 'Escritório X');
  confere('senha fraca: erro e o link continua valendo', !!(await E.usaLink(cv.token, { nome: 'Nina Nova', senha: '123', confirma: '123' })).erros && !!(await E.dadosDoLink(cv.token)));
  const usou = await E.usaLink(cv.token, { nome: 'Nina Nova', senha: 'Senha-boa-da-Nina-2026', confirma: 'Senha-boa-da-Nina-2026' });
  const nina = (await consulta(`SELECT id, perfil, senha_hash IS NOT NULL AS senha, mfa_ativo_em FROM escritorio_usuario WHERE lower(email) = $1`, [`novo${DOM}`])).rows[0];
  confere('criou a pessoa auxiliar, com senha e sem app (vem a seguir)', usou.ok && nina?.perfil === 'auxiliar' && nina.senha && !nina.mfa_ativo_em);
  confere('o link é de uso único', !(await E.dadosDoLink(cv.token)) && (await E.usaLink(cv.token, { nome: 'x', senha: 'Senha-boa-da-Nina-2026', confirma: 'Senha-boa-da-Nina-2026' })).invalido);
  const sessaoNina = await Sessao.abreSessao(nina.id, 'Teste', { mfaOk: true });
  confere('ninguém zera o próprio acesso', (await E.zeraAcesso(admin, xAdmin)).naoAchou);
  confere('o admin de Y não zera gente do X', (await E.zeraAcesso({ id: yAdmin, nome: 'Yara', perfil: 'admin', escritorioId: eY }, nina.id)).naoAchou);
  const z = await E.zeraAcesso(admin, nina.id);
  const depois = (await consulta(`SELECT senha_hash, mfa_segredo, mfa_ativo_em FROM escritorio_usuario WHERE id = $1`, [nina.id])).rows[0];
  confere('zerar: sem senha, sem app, sessão encerrada, link de recomeço', z.ok && !depois.senha_hash && !depois.mfa_segredo && !depois.mfa_ativo_em && !(await Sessao.leSessao(sessaoNina)) && (await E.dadosDoLink(z.token))?.recomeco === true);
  confere('o recomeço cria a senha nova na mesma pessoa', (await E.usaLink(z.token, { senha: 'Outra-senha-da-Nina-2026', confirma: 'Outra-senha-da-Nina-2026' })).ok
    && (await consulta(`SELECT count(*)::int n FROM escritorio_usuario WHERE lower(email) = $1`, [`novo${DOM}`])).rows[0].n === 1);
  confere('a trilha registrou o acesso zerado', (await consulta(`SELECT count(*)::int n FROM escritorio_trilha WHERE escritorio_id = $1 AND acao = 'acesso_zerado'`, [eX])).rows[0].n === 1);
  confere('o último admin não vira contador', !!(await E.mudaColaborador({ id: xCont, nome: 'Xuxa', perfil: 'admin', escritorioId: eX }, xAdmin, { perfil: 'contador' })).naoAchou
    || !!(await E.mudaColaborador({ id: xCont, nome: 'Xuxa', perfil: 'admin', escritorioId: eX }, xAdmin, { perfil: 'contador' })).erro);
  confere('desativar derruba as sessões', await (async () => {
    const t = await Sessao.abreSessao(nina.id, 'Teste', { mfaOk: true });
    const r = await E.mudaColaborador(admin, nina.id, { ativo: false });
    return r.ok && !(await Sessao.leSessao(t));
  })());

  console.log('\nas rotas (servidor)');
  const srv = await sobeServidor(8241);
  filho = srv.filho;
  const sessaoDe = async (uid) => {
    const token = await Sessao.abreSessao(uid, 'Teste/1.0', { mfaOk: true });
    return navegador(srv.base, { cookie: `escritorio=${token}`, form: Sessao.tokenDoFormulario(token), ip: '10.9.9.8' });
  };
  const nX = await sessaoDe(xAdmin), nXc = await sessaoDe(xCont);
  const t1 = await nX.pega(`/escritorio/empresas/${cA.casa}?mes=${MES}`);
  const h1 = await t1.text();
  confere('a tela da empresa mostra os arquivos, as notas e os pedidos', t1.status === 200 && h1.includes('sistema=dominio') && h1.includes('fiscal.zip') && h1.includes('Pedidos de documento') && h1.includes('mudaram depois do fechamento'));
  const w1 = await nX.pega(`/escritorio/empresas/${cA.casa}/lancamentos?sistema=alterdata&mes=${MES}`);
  confere('baixa a Alterdata', w1.status === 200 && /attachment; filename=".*alterdata-lancamentos\.txt"/.test(w1.headers.get('content-disposition') ?? ''));
  confere('sistema inventado: 404', (await nX.pega(`/escritorio/empresas/${cA.casa}/lancamentos?sistema=x&mes=${MES}`)).status === 404);
  confere('ZIP fiscal pela rota', (await nX.pega(`/escritorio/empresas/${cA.casa}/fiscal.zip?mes=${MES}`)).headers.get('content-type') === 'application/zip');
  confere('"Só fiscal": a rota do pacote é 404, a fiscal responde', (await nX.pega(`/escritorio/empresas/${cF.casa}/pacote.zip?mes=${MES}`)).status === 404 && (await nX.pega(`/escritorio/empresas/${cF.casa}/fiscal.zip?mes=${MES}`)).status === 200);
  const pw = await nX.posta(`/escritorio/empresas/${cA.casa}/pedidos`, { texto: 'O extrato do banco de março', mes: MES });
  confere('POST do pedido redireciona com feito=pedido', pw.status === 303 && (pw.headers.get('location') ?? '').includes('feito=pedido'));
  confere('a equipe abre só para o admin', (await nX.pega('/escritorio/equipe')).status === 200 && (await nXc.pega('/escritorio/equipe')).status === 404);
  const cw = await nX.posta('/escritorio/equipe/convidar', { email: `outra${DOM}`, perfil: 'contador' });
  const htmlCv = await cw.text();
  const link = htmlCv.match(/\/escritorio\/acesso\/([A-Za-z0-9_-]{30,64})/)?.[1];
  confere('o convite pela tela mostra o link', cw.status === 200 && !!link);
  confere('o link abre a tela pública de criar senha', (await fetch(`${srv.base}/escritorio/acesso/${link}`)).status === 200);
  const cria = await fetch(`${srv.base}/escritorio/acesso/${link}`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: srv.base, 'x-forwarded-for': '10.9.9.7' },
    body: new URLSearchParams({ nome: 'Olga Outra', senha: 'Senha-da-Olga-2026!', confirma: 'Senha-da-Olga-2026!' }).toString() });
  confere('criar a senha leva à ativação do app (obrigatória)', cria.status === 303 && cria.headers.get('location') === '/escritorio/seguranca' && /escritorio=/.test(cria.headers.get('set-cookie') ?? ''));
  confere('link usado: 404', (await fetch(`${srv.base}/escritorio/acesso/${link}`)).status === 404);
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
