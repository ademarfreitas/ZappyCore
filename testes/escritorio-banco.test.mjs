/**
 * Painel do contador contra o banco (contabil/escritorio.js): a empresa
 * conecta o escritório pelo código (e troca, e desconecta); o escritório vê
 * as que conectaram e as que trouxe com permissão, e nenhuma outra; a
 * situação de cada uma no mês; "fechar as prontas" fecha só as prontas; os
 * pacotes de todas num ZIP; e as rotas (o painel, a origem no POST, a tela da
 * empresa).
 */
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const P = await import('../src/parceiros.js');
const E = await import('../src/contabil/escritorio.js');
const { paginaCarteira } = await import('../src/html-parceiros.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
const HOJE = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const MES = E.mesDaCarteira(null, HOJE);
const DOCS = ['11144477735', '86288366757', '12345678909'];
const TELS = ['5534900008891', '5534900008892', '5534900008893', '5534900008894'];
const casas = [];
let filho = null;

console.log('\nfunções puras');
confere('mês padrão: o passado; mês futuro ou inválido também cai nele', E.mesDaCarteira(null, '2026-01-10') === '2025-12' && E.mesDaCarteira('2026-03', '2026-02-10') === '2026-01' && E.mesDaCarteira('2025-11', '2026-02-10') === '2025-11' && E.mesDaCarteira('2026-13', '2026-02-10') === '2026-01');
const sit = (x) => E.situacaoDaEmpresa({ chave: '2026-09', hoje: '2026-10-29', ...x });
confere('situação: fechado, em andamento, pronta, falta resolver', sit({ fechado: true }) === 'fechado' && E.situacaoDaEmpresa({ chave: '2026-10', hoje: '2026-10-29' }) === 'aberto'
  && sit({}) === 'pronto' && sit({ checklistPendentes: 1 }) === 'pendente' && sit({ altas: 1 }) === 'pendente' && sit({ erro: true }) === 'erro');
const ls = [{ situacao: 'pendente', receita: 10 }, { situacao: 'pronto', receita: 5.5 }, { situacao: 'fechado' }, { situacao: 'erro' }];
confere('filtros e contagem', E.filtraCarteira(ls, 'pendentes').length === 2 && E.filtraCarteira(ls, 'prontas').length === 1 && E.filtraCarteira(ls, 'todas').length === 4 && E.contaCarteira(ls).receita === 15.5 && E.contaCarteira(ls).pronto === 1);
const csv = E.csvDaCarteira([{ empresa: 'Loja "A"; Filial', regime: 'mei', situacao: 'pronto', receita: 10.5, falta: ['x'] }], '2026-09');
confere('CSV: ";" e aspas escapados, número com vírgula', csv.startsWith('\uFEFF') && csv.includes('"Loja ""A""; Filial"') && csv.includes(';10,5;'), csv);
confere('nome de arquivo sem acento', E.nomeDeArquivo('Pão & Café São João/MG') === 'pao-cafe-sao-joao-mg');

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  await consulta('DELETE FROM parceiro WHERE documento = ANY($1)', [DOCS]);
  const parceiro = async (nome, doc, tipo) => (await P.cadastraParceiro({ nome, documento: doc, tipo, chave_pix: doc })).parceiro;
  const esc = await parceiro('Escritório Contas Certas', DOCS[0], 'contador');
  const outro = await parceiro('Outro Escritório', DOCS[1], 'contador');
  const consultor = await parceiro('Consultoria X', DOCS[2], 'consultor');
  const cria = async (nome, tel, extra = '') => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, natureza_padrao)
      VALUES ($1, $1, 'ambos', false, false, 'empresa', '2099-12-31', 'revenda') RETURNING id`, [nome])).rows[0].id;
    casas.push(c);
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1, 'Dono', $2, 'titular', $3, now()) RETURNING id`, [c, tel, VERSAO_TERMOS])).rows[0].id;
    if (extra) await consulta(`UPDATE casa SET ${extra} WHERE id = $1`, [c]);
    return { casa: c, pessoa: p };
  };
  const A = await cria('Loja Alfa', TELS[0]);
  const B = await cria('Loja Beta', TELS[1]);
  const C = await cria('Loja Gama', TELS[2]);
  const D = await cria('Loja Delta', TELS[3]);
  await consulta('UPDATE casa SET parceiro_id = $2, parceiro_desde = now(), parceiro_ve_contador = true WHERE id = $1', [B.casa, esc.id]);
  await consulta('UPDATE casa SET parceiro_id = $2, parceiro_desde = now(), parceiro_ve_contador = false WHERE id = $1', [C.casa, esc.id]);
  await consulta(`INSERT INTO venda (casa_id, numero, data, total, status) VALUES ($1, 1, $2, 300, 'confirmada')`, [A.casa, `${MES}-10`]);
  // a Beta tem uma conta vencida no mês sem baixa: não está pronta
  await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado)
    VALUES ($1, 'entrada', 120, $2, $2, 'pendente', 'negocio', 'venda', 0)`, [B.casa, `${MES}-05`]);

  console.log('\na empresa conecta');
  confere('código de consultor não é escritório', (await E.escritorioPorCodigo(consultor.codigo)) === null && (await E.escritorioPorCodigo('xx')) === null);
  confere('código em minúsculas acha o escritório', (await E.escritorioPorCodigo(` ${esc.codigo.toLowerCase()} `))?.id === esc.id);
  let r = await E.conectaEscritorio(A.casa, esc.codigo, { pessoaId: A.pessoa });
  confere('conecta', r.ok && !r.ja && (await E.escritorioDaEmpresa(A.casa))?.nome === 'Escritório Contas Certas');
  r = await E.conectaEscritorio(A.casa, esc.codigo, { pessoaId: A.pessoa });
  confere('conectar de novo não duplica', r.ja && (await consulta('SELECT count(*)::int n FROM contador_empresa WHERE casa_id = $1', [A.casa])).rows[0].n === 1);
  confere('conectar não mexe na comissão', (await consulta('SELECT parceiro_id FROM casa WHERE id = $1', [A.casa])).rows[0].parceiro_id === null);
  confere('fica na auditoria', (await consulta(`SELECT count(*)::int n FROM auditoria WHERE casa_id = $1 AND entidade = 'contador' AND acao = 'conectar'`, [A.casa])).rows[0].n === 1);
  await E.conectaEscritorio(D.casa, outro.codigo, { pessoaId: D.pessoa });
  confere('código errado: erro claro', !!(await E.conectaEscritorio(D.casa, 'ZZZZZZ')).erro);

  console.log('\no painel do escritório');
  let cart = await E.carteiraDoMes(esc.id, MES, HOJE);
  const de = (casa) => cart.find((l) => l.id === casa);
  confere('vê a que conectou e a que trouxe com permissão; não a sem permissão nem a de outro escritório', cart.length === 2 && de(A.casa) && de(B.casa) && !de(C.casa) && !de(D.casa), JSON.stringify(cart.map((l) => l.empresa)));
  confere('origem de cada uma', de(A.casa).origem === 'conectou' && de(B.casa).origem === 'trouxe');
  confere('Alfa: pronta, com a receita do mês', de(A.casa).situacao === 'pronto' && de(A.casa).receita === 300, JSON.stringify(de(A.casa)));
  confere('Beta: falta resolver, e diz o quê', de(B.casa).situacao === 'pendente' && de(B.casa).falta.some((f) => /Contas a receber vencidas/.test(f)), JSON.stringify(de(B.casa)));
  confere('as que pedem atenção vêm primeiro', cart[0].id === B.casa);
  confere('consultor não tem painel de contador', (await E.carteiraDoMes(consultor.id, MES, HOJE)).length === 0);
  const html = paginaCarteira({ p: esc, chave: MES, hoje: HOJE, linhas: cart, conta: E.contaCarteira(cart), base: '/parceiro/x' });
  confere('a tela: as duas, o botão de fechar as prontas e o ZIP', html.includes('Loja Alfa') && html.includes('Loja Beta') && html.includes('das 1 prontas') && html.includes('/carteira/pacotes.zip') && !/undefined|NaN/.test(html));

  console.log('\nacesso, pacote e fechar');
  confere('abre o Contador e impostos da conectada e da trazida; não da sem permissão', !!(await P.abreAcessoDeContador(esc, A.casa)) && !!(await P.abreAcessoDeContador(esc, B.casa)) && (await P.abreAcessoDeContador(esc, C.casa)) === null);
  confere('pacote de quem ele não vê: nada', (await E.pacoteDaEmpresa(esc.id, C.casa, MES, HOJE)) === null);
  const pa = await E.pacoteDaEmpresa(esc.id, A.casa, MES, HOJE);
  confere('pacote de uma: ZIP', pa?.zip.subarray(0, 2).toString() === 'PK' && pa.empresa === 'Loja Alfa');
  const todos = await E.pacotesDoMes(esc.id, MES, HOJE);
  const nomes = todos.zip.toString('latin1');
  confere('pacotes de todas: a carteira em CSV e um ZIP por empresa', todos.empresas === 2 && nomes.includes(`00-carteira-${MES}.csv`) && nomes.includes(`loja-alfa-${MES}.zip`) && nomes.includes(`loja-beta-${MES}.zip`) && !todos.falharam.length);
  confere('fechar o mês corrente: não', !!(await E.fechaProntas(esc.id, HOJE.slice(0, 7), HOJE)).erro);
  r = await E.fechaProntas(esc.id, MES, HOJE);
  const fechados = (await consulta(`SELECT casa_id, por_contador FROM periodo_fechado WHERE casa_id = ANY($1) AND mes = $2::date`, [[A.casa, B.casa], `${MES}-01`])).rows;
  confere('fecha só a pronta, marcado como do contador', r.ok && r.fechadas.length === 1 && r.puladas === 1 && fechados.length === 1 && fechados[0].casa_id === A.casa && fechados[0].por_contador, JSON.stringify({ r, fechados }));
  confere('o fechamento pelo contador fica na auditoria', (await consulta(`SELECT count(*)::int n FROM auditoria WHERE casa_id = $1 AND entidade = 'periodo' AND acao = 'fechar' AND canal = 'contador'`, [A.casa])).rows[0].n === 1);
  r = await E.fechaProntas(esc.id, MES, HOJE);
  confere('de novo: nada a fechar', r.ok && r.fechadas.length === 0);
  cart = await E.carteiraDoMes(esc.id, MES, HOJE);
  confere('Alfa aparece como fechada', cart.find((l) => l.id === A.casa)?.situacao === 'fechado');

  console.log('\ntrocar e desconectar');
  r = await E.conectaEscritorio(D.casa, esc.codigo, { pessoaId: D.pessoa });
  confere('Delta troca de escritório: o outro perde, este ganha', r.ok && r.trocou && (await E.empresasDoEscritorio(outro.id)).length === 0 && (await E.empresasDoEscritorio(esc.id)).some((e) => e.id === D.casa));
  await E.desconectaEscritorio(A.casa, { pessoaId: A.pessoa });
  const abertos = (await consulta(`SELECT count(*)::int n FROM acesso_contador WHERE casa_id = $1 AND parceiro_id = $2 AND revogado_em IS NULL`, [A.casa, esc.id])).rows[0].n;
  confere('desconectar: some do painel e o acesso aberto cai', !(await E.escritorioVe(esc.id, A.casa)) && abertos === 0 && (await P.abreAcessoDeContador(esc, A.casa)) === null);
  await E.desconectaEscritorio(B.casa);
  confere('desconectar não tira quem trouxe com permissão', await E.escritorioVe(esc.id, B.casa));

  console.log('\nas rotas (servidor)');
  const PORTA = 8198, BASE = `http://127.0.0.1:${PORTA}`;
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
  const pega = (c, ck = '') => fetch(BASE + c, { headers: { cookie: ck }, redirect: 'manual' });
  const posta = (c, dados, { ck = '', origem = BASE } = {}) => fetch(BASE + c, { method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: origem, cookie: ck }, body: new URLSearchParams(dados).toString() });
  const tk = await P.novoLinkDoPainel(esc.id);
  const tkC = await P.novoLinkDoPainel(consultor.id);
  let w = await pega(`/parceiro/${tk}`);
  confere('o painel do parceiro contador leva ao painel do contador', w.status === 200 && (await w.text()).includes(`/parceiro/${tk}/carteira`));
  w = await pega(`/parceiro/${tk}/carteira?mes=${MES}`);
  const txt = await w.text();
  confere('o painel do contador abre: noindex, sem referrer, com as empresas', w.status === 200 && txt.includes('Loja Beta') && txt.includes('Loja Delta') && !txt.includes('Loja Gama')
    && /noindex/.test(w.headers.get('x-robots-tag') ?? '') && w.headers.get('referrer-policy') === 'no-referrer', `${w.status}`);
  confere('consultor: o painel do contador não existe', (await pega(`/parceiro/${tkC}/carteira`)).status === 404);
  confere('link inventado: 404', (await pega(`/parceiro/${'y'.repeat(43)}/carteira`)).status === 404);
  w = await pega(`/parceiro/${tk}/carteira/pacotes.zip?mes=${MES}`);
  confere('baixa os pacotes de todas', w.status === 200 && w.headers.get('content-type') === 'application/zip' && /pacotes-escritorio-contas-certas/.test(w.headers.get('content-disposition') ?? ''));
  confere('pacote de empresa que ele não vê: 404', (await pega(`/parceiro/${tk}/carteira/${C.casa}/pacote.zip?mes=${MES}`)).status === 404);
  confere('pacote de uma que ele vê', (await pega(`/parceiro/${tk}/carteira/${B.casa}/pacote.zip?mes=${MES}`)).status === 200);
  confere('fechar vindo de outro site: 403', (await posta(`/parceiro/${tk}/carteira/fechar`, { mes: MES }, { origem: 'https://outro.site' })).status === 403);
  w = await posta(`/parceiro/${tk}/carteira/fechar`, { mes: MES });
  confere('fechar as prontas: volta com os números', w.status === 303 && /fechadas=\d+&puladas=\d+/.test(w.headers.get('location') ?? ''), w.headers.get('location'));
  w = await pega(w.headers.get('location'));
  confere('e a tela diz o que aconteceu', /empresa|Nenhuma empresa/.test(await w.text()));
  confere('GET no fechar: 405', (await pega(`/parceiro/${tk}/carteira/fechar`)).status === 405);

  const s = (await abreSessao(A.casa, A.pessoa, 'teste')).sessao;
  const ck = `sessao=${s}`, form = createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32);
  w = await pega('/contador', ck);
  confere('Contador e impostos mostra o bloco do escritório', w.status === 200 && (await w.text()).includes('Escritório de contabilidade'));
  w = await posta('/contador/escritorio', { form, acao: 'procurar', codigo: esc.codigo.toLowerCase() }, { ck });
  confere('procurar mostra o nome antes de conectar', w.status === 200 && (await w.text()).includes('Conectar Escritório Contas Certas?'));
  w = await posta('/contador/escritorio', { form, acao: 'procurar', codigo: 'ZZZZZZ' }, { ck });
  confere('código que não existe: avisa', w.status === 200 && (await w.text()).includes('Não achei um escritório'));
  w = await posta('/contador/escritorio', { form, acao: 'conectar', codigo: esc.codigo }, { ck });
  confere('conectar pela tela', w.status === 303 && /feito=conectado/.test(w.headers.get('location') ?? '') && (await E.escritorioVe(esc.id, A.casa)));
  confere('sem o token do formulário: 403', (await posta('/contador/escritorio', { acao: 'desconectar' }, { ck })).status === 403);
  w = await posta('/contador/escritorio', { form, acao: 'desconectar' }, { ck });
  confere('desconectar pela tela', w.status === 303 && !(await E.escritorioVe(esc.id, A.casa)));

  console.log('\nlogin do contador: e-mail, senha e código no WhatsApp');
  const TEL_ESC = '5534900008899';
  await consulta('UPDATE parceiro SET telefone = $2 WHERE id = $1', [esc.id, TEL_ESC]);
  const codigoPara = async (tel, desde) => {
    await new Promise((ok) => setTimeout(ok, 300));
    const m = saida.slice(desde).filter((l) => l.startsWith('META>')).map((l) => JSON.parse(l.slice(5))).filter((x) => x.para === tel).at(-1);
    return m?.texto?.match(/\d{6}/)?.[0] ?? null;
  };
  const desafioDa = (t) => t.match(/name="desafio" value="([^"]+)"/)?.[1];
  w = await pega(`/parceiro/${tk}`);
  confere('o painel pelo link oferece criar o acesso com senha', /Criar meu acesso/.test(await w.text()));
  w = await pega('/parceiro/conta');
  confere('sem sessão, /parceiro/conta manda entrar', w.status === 303 && w.headers.get('location') === '/parceiro/entrar');
  w = await posta(`/parceiro/${tk}/acesso`, { email: 'contas@exemplo.com', senha: '123', confirma: '123' });
  confere('senha curta: recusa', w.status === 400 && /12 caracteres/.test(await w.text()));
  let marca = saida.length;
  w = await posta(`/parceiro/${tk}/acesso`, { email: 'contas@exemplo.com', senha: 'planilha fechada em dia', confirma: 'planilha fechada em dia' });
  let tela = await w.text();
  let cod = await codigoPara(TEL_ESC, marca);
  confere('criar a senha pede o código do WhatsApp (a senha ainda não vale)', w.status === 200 && /Digite o código do WhatsApp/.test(tela) && !!cod
    && (await consulta('SELECT senha_hash FROM parceiro WHERE id = $1', [esc.id])).rows[0].senha_hash === null);
  w = await posta('/parceiro/verificacao', { desafio: desafioDa(tela), codigo: cod });
  const ckP = (w.headers.get('set-cookie') ?? '').split(';')[0];
  confere('código certo: senha criada, sessão aberta, cookie só do /parceiro e SameSite=Strict', w.status === 303 && /^\/parceiro\/conta\?feito=senha$/.test(w.headers.get('location') ?? '')
    && ckP.startsWith('parceiro=') && /Path=\/parceiro/.test(w.headers.get('set-cookie')) && /SameSite=Strict/.test(w.headers.get('set-cookie')) && /HttpOnly/.test(w.headers.get('set-cookie')));
  w = await pega(`/parceiro/${tk}`);
  confere('o link antigo não abre mais o painel', w.status === 404 || (w.status === 303 && /\/acesso$/.test(w.headers.get('location') ?? '')), `${w.status} ${w.headers.get('location')}`);
  confere('nem o painel do contador pelo link antigo', (await pega(`/parceiro/${tk}/carteira`)).status === 404);
  w = await pega(`/parceiro/conta/carteira?mes=${MES}`, ckP);
  confere('com a sessão: o painel do contador abre', w.status === 200 && (await w.text()).includes('Loja Beta'));
  confere('com a sessão: POST de outro site é recusado', (await posta('/parceiro/conta/carteira/fechar', { mes: MES }, { ck: ckP, origem: 'https://outro.site' })).status === 403);
  w = await posta('/parceiro/sair', {}, { ck: ckP });
  confere('sair encerra a sessão', w.status === 303 && (await pega('/parceiro/conta', ckP)).status === 303);
  w = await posta('/parceiro/entrar', { email: 'contas@exemplo.com', senha: 'senha errada qualquer' });
  confere('senha errada: não entra nem manda código', w.status === 200 && /não conferem/.test(await w.text()));
  marca = saida.length;
  w = await posta('/parceiro/entrar', { email: 'CONTAS@exemplo.com', senha: 'planilha fechada em dia' });
  tela = await w.text();
  cod = await codigoPara(TEL_ESC, marca);
  confere('senha certa: o código vai no WhatsApp, sempre', /Digite o código do WhatsApp/.test(tela) && !!cod && !w.headers.get('set-cookie'));
  w = await posta('/parceiro/verificacao', { desafio: desafioDa(tela), codigo: cod === '000000' ? '111111' : '000000' });
  confere('código errado: sem sessão', !w.headers.get('set-cookie') && /Código errado/.test(await w.text()));
  w = await posta('/parceiro/verificacao', { desafio: desafioDa(tela), codigo: cod });
  const ckP2 = (w.headers.get('set-cookie') ?? '').split(';')[0];
  confere('código certo: entra', w.status === 303 && w.headers.get('location') === '/parceiro/conta' && ckP2.startsWith('parceiro='));
  w = await pega('/parceiro/conta', ckP2);
  confere('o painel pela sessão: com "Sair", sem o convite de criar acesso', w.status === 200 && /\/parceiro\/sair/.test(await w.text()));
  const novoTk = await P.novoLinkDoPainel(esc.id);
  w = await pega(`/parceiro/${novoTk}`);
  confere('esqueceu a senha: o link novo do console só leva a criar outra (com código)', w.status === 303 && w.headers.get('location') === `/parceiro/${novoTk}/acesso`);
} catch (e) {
  falhou++;
  console.log('  ERRO', e.stack);
} finally {
  if (filho) filho.kill();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch((e) => console.log('limpeza:', e.message));
  await consulta('DELETE FROM parceiro WHERE documento = ANY($1)', [DOCS]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam`);
process.exitCode = falhou ? 1 : 0;
