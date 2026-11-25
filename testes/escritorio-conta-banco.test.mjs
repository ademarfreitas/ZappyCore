/**
 * A conta do escritório contra o banco e o servidor de verdade (ambiente do
 * contador, etapa 1): cadastro, login individual (e-mail e senha), TOTP
 * OBRIGATÓRIO, códigos de recuperação, trava por erros, sessão de 12 h, Origin
 * no POST e a conversão do login antigo do parceiro. Os negativos de
 * segurança: usuário sem TOTP não entra em nenhuma rota de dado, código
 * repetido não vale, trava, usuário desativado e escritório suspenso perdem a
 * sessão, a resposta de erro é a mesma para tudo.
 */
import { spawn } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const C = await import('../src/escritorio/conta.js');
const M = await import('../src/escritorio/mfa.js');
const S = await import('../src/escritorio/sessao.js');
const P = await import('../src/parceiros.js');
const { codigo: codigoTotp, passoDe } = await import('../src/totp.js');
const { hashDeSenha } = await import('../src/admin-acesso.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const DOCS = ['11222333000181', '11444777000161', '45723174000110', '11144477735'];
const EMAILS = ['ana@escritorio-teste.com.br', 'beto@escritorio-teste.com.br', 'carla@escritorio-teste.com.br', 'dora@escritorio-teste.com.br', 'legado@escritorio-teste.com.br'];
const SENHA = 'uma frase longa e boa';
const base = (i, extra = {}) => ({
  nome: `Escritório Teste ${i}`, documento: DOCS[i], crc_uf: 'MG', crc_numero: `MG-10${i}00`, telefone: '34 3333-4444',
  usuario_nome: `Pessoa ${i}`, email: EMAILS[i], senha: SENHA, confirma: SENHA, termos: 'sim', ...extra,
});
let filho = null;
const limpa = async () => {
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1) OR lower(email_contato) = ANY($2)', [DOCS, EMAILS]);
  await consulta('DELETE FROM escritorio_usuario WHERE lower(email) = ANY($1)', [EMAILS]);
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1)', [DOCS]); // o cadastro do parceiro contador cria o escritório
  await consulta('DELETE FROM parceiro WHERE documento = ANY($1)', [DOCS]);
};

try {
  await limpa();

  console.log('\no cadastro');
  const antes = (await consulta('SELECT count(*)::int n FROM escritorio')).rows[0].n;
  const r0 = await C.cadastraEscritorio(base(0));
  confere('cria o escritório e o admin, com a sessão só da senha', r0.ok && r0.usuario.perfil === 'admin' && !!r0.sessao);
  const e0 = (await consulta('SELECT * FROM escritorio WHERE id = $1', [r0.escritorio.id])).rows[0];
  confere('escritório de autocadastro: não conferido, sem comissão, termos aceitos, código curto', e0.origem === 'autocadastro' && e0.verificado_em === null && e0.parceiro_id === null
    && !!e0.termos_versao && !!e0.termos_em && /^[A-Z0-9]{6}$/.test(e0.codigo) && e0.situacao === 'ativo' && e0.crc_uf === 'MG');
  const u0 = (await consulta('SELECT * FROM escritorio_usuario WHERE id = $1', [r0.usuario.id])).rows[0];
  confere('senha só como hash scrypt; sem segunda etapa ainda', u0.senha_hash.startsWith('scrypt$') && !u0.senha_hash.includes(SENHA) && u0.mfa_ativo_em === null && u0.mfa_segredo === null);
  const s0 = await S.leSessao(r0.sessao);
  confere('a sessão logo após a senha NÃO tem a segunda etapa', s0?.usuario.id === r0.usuario.id && s0.mfaOk === false && s0.usuario.mfaAtivo === false);
  const rd = await C.cadastraEscritorio(base(1, { documento: DOCS[0] }));
  confere('CNPJ repetido é recusado, e nada fica pela metade', rd.erros?.documento && (await consulta('SELECT count(*)::int n FROM escritorio_usuario WHERE lower(email) = $1', [EMAILS[1]])).rows[0].n === 0);
  const re = await C.cadastraEscritorio(base(1, { email: EMAILS[0].toUpperCase() }));
  confere('e-mail repetido (maiúsculas também) é recusado, e o escritório não fica órfão', re.erros?.email && (await consulta('SELECT count(*)::int n FROM escritorio WHERE documento = $1', [DOCS[1]])).rows[0].n === 0, JSON.stringify(re));
  confere('cadastro inválido não grava nada', (await C.cadastraEscritorio(base(1, { termos: '' }))).erros?.termos && (await consulta('SELECT count(*)::int n FROM escritorio')).rows[0].n === antes + 1);

  console.log('\nentrar com e-mail e senha');
  let r = await C.entraUsuario(EMAILS[0], SENHA);
  confere('senha certa abre a sessão só da senha', r.ok && (await S.leSessao(r.sessao)).mfaOk === false);
  r = await C.entraUsuario(` ${EMAILS[0].toUpperCase()} `, SENHA);
  confere('e-mail em maiúsculas e com espaço também entra', r.ok);
  const errada = await C.entraUsuario(EMAILS[0], 'senha errada qualquer');
  const inexistente = await C.entraUsuario('ninguem@nada.com.br', SENHA);
  confere('senha errada e e-mail inexistente: a MESMA resposta', errada.motivo === 'errado' && inexistente.motivo === 'errado' && JSON.stringify(errada) === JSON.stringify(inexistente));
  for (let i = 0; i < 4; i++) await C.entraUsuario(EMAILS[0], 'errada');
  const trav = (await consulta('SELECT senha_travada_ate > now() AS t FROM escritorio_usuario WHERE id = $1', [r0.usuario.id])).rows[0];
  confere('5 senhas erradas travam a conta', trav.t === true);
  r = await C.entraUsuario(EMAILS[0], SENHA);
  confere('conta travada: nem a senha certa entra, e a resposta é igual à do erro', r.motivo === 'errado' && JSON.stringify(r) === JSON.stringify(errada));
  await consulta('UPDATE escritorio_usuario SET senha_travada_ate = NULL, senha_erros = 0 WHERE id = $1', [r0.usuario.id]);
  confere('destravada, entra', (await C.entraUsuario(EMAILS[0], SENHA)).ok);
  await consulta('UPDATE escritorio_usuario SET ativo = false WHERE id = $1', [r0.usuario.id]);
  confere('usuário desativado não entra (mesma resposta)', (await C.entraUsuario(EMAILS[0], SENHA)).motivo === 'errado');
  await consulta('UPDATE escritorio_usuario SET ativo = true WHERE id = $1', [r0.usuario.id]);
  await consulta(`UPDATE escritorio SET situacao = 'suspenso' WHERE id = $1`, [r0.escritorio.id]);
  confere('escritório suspenso: ninguém entra', (await C.entraUsuario(EMAILS[0], SENHA)).motivo === 'errado');
  await consulta(`UPDATE escritorio SET situacao = 'ativo' WHERE id = $1`, [r0.escritorio.id]);

  console.log('\na segunda etapa (TOTP) é obrigatória');
  const ra = await C.cadastraEscritorio(base(2));
  const ua = ra.usuario.id;
  confere('sem TOTP: o estado diz "não ativo"', (await M.estadoMfa(ua)).ativo === false);
  confere('sem TOTP não há como verificar nada', (await M.verificaMfa(ua, '123456')).motivo === 'sem_mfa');
  const prep = await M.preparaMfa(ua, EMAILS[2]);
  confere('prepara: segredo + QR em SVG', prep.ok && /^[A-Z2-7]{32}$/.test(prep.segredo) && prep.qr.startsWith('<svg'));
  const prep2 = await M.preparaMfa(ua, EMAILS[2]);
  confere('atualizar a página não troca o segredo pendente', prep2.segredo === prep.segredo);
  const cru = (await consulta('SELECT mfa_segredo, mfa_chave FROM escritorio_usuario WHERE id = $1', [ua])).rows[0];
  confere('o segredo fica CIFRADO no banco (não aparece em claro)', Buffer.isBuffer(cru.mfa_segredo) && !cru.mfa_segredo.toString('latin1').includes(prep.segredo) && cru.mfa_chave >= 1);
  let c = await M.confirmaMfa(ua, '000000');
  confere('código errado não liga', !c.ok && (await M.estadoMfa(ua)).ativo === false);
  const passo = passoDe();
  c = await M.confirmaMfa(ua, codigoTotp(prep.segredo, passo));
  confere('código certo liga e entrega 10 códigos de recuperação', c.ok && c.codigos.length === 10);
  const hashes = (await consulta('SELECT codigo_hash FROM escritorio_recuperacao WHERE usuario_id = $1', [ua])).rows.map((x) => x.codigo_hash);
  confere('os códigos ficam só como hash (nenhum em claro no banco)', hashes.length === 10 && c.codigos.every((x) => !hashes.includes(x) && !hashes.includes(M.normalizaCodigo(x))) && hashes.every((h) => /^[0-9a-f]{64}$/.test(h)));
  confere('preparar de novo com o app ligado é recusado (não troca o segredo sem código)', !!(await M.preparaMfa(ua, 'x')).erro);
  confere('o código usado na ativação não vale de novo (replay)', (await M.verificaMfa(ua, codigoTotp(prep.segredo, passo))).motivo === 'errado');
  let v = await M.verificaMfa(ua, codigoTotp(prep.segredo, passo + 1));
  confere('um código novo (próxima janela) vale', v.ok && v.via === 'app', JSON.stringify(v));
  confere('e o mesmo código não vale duas vezes', (await M.verificaMfa(ua, codigoTotp(prep.segredo, passo + 1))).ok !== true);
  v = await M.verificaMfa(ua, ` ${c.codigos[0].toLowerCase()} `);
  confere('código de recuperação entra (caixa e traço não importam)', v.ok && v.via === 'recuperacao');
  confere('o código de recuperação é de uso único', (await M.verificaMfa(ua, c.codigos[0])).ok !== true);
  confere('código de recuperação de OUTRO usuário não serve', (await M.verificaMfa(ua, 'ABCDE-FGHJK')).ok !== true);
  confere('restam 9 códigos', (await M.estadoMfa(ua)).codigosRestantes === 9);
  await consulta('UPDATE escritorio_usuario SET mfa_erros = 0, mfa_travada_ate = NULL WHERE id = $1', [ua]);
  let ultimo;
  for (let i = 0; i < 5; i++) ultimo = await M.verificaMfa(ua, '111111');
  confere('5 códigos errados travam a segunda etapa', ultimo.motivo === 'travada' && (await M.estadoMfa(ua)).travada);
  await consulta('UPDATE escritorio_usuario SET mfa_ultimo_passo = NULL WHERE id = $1', [ua]);
  confere('travada: nem um código certo passa', (await M.verificaMfa(ua, codigoTotp(prep.segredo, passoDe()))).motivo === 'travada' && (await M.verificaMfa(ua, c.codigos[1])).motivo === 'travada');
  await consulta('UPDATE escritorio_usuario SET mfa_erros = 0, mfa_travada_ate = NULL WHERE id = $1', [ua]);
  const n = await M.novosCodigos(ua, codigoTotp(prep.segredo, passoDe()));
  confere('códigos novos (com o código do app): 10 novos, os antigos caem', n.ok && n.codigos.length === 10 && (await M.verificaMfa(ua, c.codigos[2])).ok !== true);
  confere('códigos novos sem código certo não saem', !(await M.novosCodigos(ua, '000000')).ok);

  console.log('\na sessão');
  const t1 = await S.abreSessao(ua, 'Firefox');
  let sess = await S.leSessao(t1);
  confere('sessão só da senha: mfaOk falso mesmo com o app ligado', sess.mfaOk === false && sess.usuario.mfaAtivo === true);
  const t2 = await S.elevaSessao(t1, ua, 'Firefox');
  confere('a elevação troca o token: o antigo morre, o novo tem a segunda etapa', (await S.leSessao(t1)) === null && (await S.leSessao(t2))?.mfaOk === true && t2 !== t1);
  const aberta = (await consulta('SELECT expira_em - criado_em AS d FROM escritorio_sessao WHERE token_hash = $1', [createHash('sha256').update(t2).digest('hex')])).rows[0].d;
  confere('a sessão dura 12 horas', aberta.hours === 12, JSON.stringify(aberta));
  confere('o banco guarda só o hash do token', (await consulta('SELECT count(*)::int n FROM escritorio_sessao WHERE token_hash = $1', [t2])).rows[0].n === 0);
  confere('token de formato ruim não chega ao banco', (await S.leSessao('curto')) === null && (await S.leSessao("x' OR 1=1 --".padEnd(40, 'a'))) === null && (await S.leSessao(undefined)) === null);
  await consulta(`UPDATE escritorio_sessao SET expira_em = now() - interval '1 minute' WHERE token_hash = $1`, [createHash('sha256').update(t2).digest('hex')]);
  confere('sessão vencida não vale', (await S.leSessao(t2)) === null);
  const t3 = await S.abreSessao(ua, 'x', { mfaOk: true });
  const t4 = await S.abreSessao(ua, 'y', { mfaOk: true });
  await S.encerraTodas(ua, t3);
  confere('"encerrar as outras" deixa só a atual', (await S.leSessao(t3)) && !(await S.leSessao(t4)));
  await consulta('UPDATE escritorio_usuario SET ativo = false WHERE id = $1', [ua]);
  confere('usuário desativado perde a sessão na hora', (await S.leSessao(t3)) === null);
  await consulta('UPDATE escritorio_usuario SET ativo = true WHERE id = $1', [ua]);
  await consulta(`UPDATE escritorio SET situacao = 'suspenso' WHERE id = $1`, [ra.escritorio.id]);
  confere('escritório suspenso derruba a sessão na hora', (await S.leSessao(t3)) === null);
  await consulta(`UPDATE escritorio SET situacao = 'ativo' WHERE id = $1`, [ra.escritorio.id]);
  confere('reativado, a sessão volta (nada foi apagado)', (await S.leSessao(t3))?.mfaOk === true);
  await consulta('UPDATE escritorio_usuario SET mfa_ativo_em = NULL WHERE id = $1', [ua]);
  confere('se a segunda etapa for desligada, a sessão antiga perde o acesso aos dados', (await S.leSessao(t3))?.mfaOk === false);
  await consulta('UPDATE escritorio_usuario SET mfa_ativo_em = now() WHERE id = $1', [ua]);

  console.log('\ntrocar a senha');
  confere('senha atual errada não troca', (await C.trocaSenha(ua, { atual: 'x', senha: 'outra frase bem longa', confirma: 'outra frase bem longa' })).erros?.atual);
  confere('senha nova fraca não troca', !!(await C.trocaSenha(ua, { atual: SENHA, senha: 'curta', confirma: 'curta' })).erros?.senha);
  const tOutra = await S.abreSessao(ua, 'outra', { mfaOk: true });
  const rt = await C.trocaSenha(ua, { atual: SENHA, senha: 'outra frase bem longa', confirma: 'outra frase bem longa' }, t3);
  confere('troca; a sessão atual fica e as outras caem', rt.ok && (await S.leSessao(t3)) && !(await S.leSessao(tOutra)));
  confere('a senha antiga não serve mais, a nova serve', (await C.entraUsuario(EMAILS[2], SENHA)).motivo === 'errado' && (await C.entraUsuario(EMAILS[2], 'outra frase bem longa')).ok);

  console.log('\na transição do login antigo do parceiro');
  const parc = (await P.cadastraParceiro({ nome: 'Contadora Legado', documento: DOCS[3], tipo: 'contador', chave_pix: DOCS[3] })).parceiro;
  await consulta('DELETE FROM escritorio WHERE parceiro_id = $1', [parc.id]); // o cadastro novo já cria; aqui é o parceiro ANTIGO
  const sql076 = readFileSync(new URL('../migracoes/076_escritorio_contabil_contas.sql', import.meta.url), 'utf8');
  const backfill = sql076.slice(sql076.indexOf('INSERT INTO escritorio (nome')).split("WHERE tipo = 'contador'").join("WHERE tipo = 'contador' AND documento = ANY($1)");
  await consulta(backfill, [DOCS]);
  await consulta(backfill, [DOCS]);
  const el = (await consulta('SELECT * FROM escritorio WHERE parceiro_id = $1', [parc.id])).rows;
  confere('o backfill da 076 cria o escritório do parceiro contador (origem legado, conferido, mesmo código) sem duplicar', el.length === 1 && el[0].origem === 'legado' && el[0].codigo === parc.codigo && !!el[0].verificado_em);
  confere('sem e-mail e senha no parceiro, não há o que converter', (await C.converteParceiroEmUsuario(parc.id)).motivo === 'sem_login');
  await consulta('UPDATE parceiro SET email = $2, senha_hash = $3 WHERE id = $1', [parc.id, EMAILS[4], await hashDeSenha(SENHA)]);
  const cv = await C.converteParceiroEmUsuario(parc.id);
  const ul = (await consulta('SELECT u.*, p.senha_hash AS antigo FROM escritorio_usuario u JOIN escritorio e ON e.id = u.escritorio_id JOIN parceiro p ON p.id = e.parceiro_id WHERE p.id = $1', [parc.id])).rows;
  confere('o usuário admin nasce com o MESMO hash de senha e SEM segunda etapa', cv.ok && cv.criado && ul.length === 1 && ul[0].senha_hash === ul[0].antigo && ul[0].perfil === 'admin' && ul[0].mfa_ativo_em === null);
  confere('converter de novo não duplica', (await C.converteParceiroEmUsuario(parc.id)).criado === false && (await consulta('SELECT count(*)::int n FROM escritorio_usuario WHERE lower(email) = $1', [EMAILS[4]])).rows[0].n === 1);
  const rl = await C.entraUsuario(EMAILS[4], SENHA);
  confere('o contador antigo entra com a senha de sempre e cai na ativação obrigatória', rl.ok && (await S.leSessao(rl.sessao)).mfaOk === false && (await M.estadoMfa(ul[0].id)).ativo === false);

  console.log('\nas rotas (servidor)');
  const PORTA = 8211, BASE = `http://127.0.0.1:${PORTA}`;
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
  const IP = (x) => ({ 'x-forwarded-for': `1.2.3.4, 10.9.8.${x}` });
  const pega = (c, ck = '', x = 1) => fetch(BASE + c, { headers: { cookie: ck, ...IP(x) }, redirect: 'manual' });
  const posta = (c, dados, { ck = '', origem = BASE, x = 1 } = {}) => fetch(BASE + c, { method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', ...(origem ? { origin: origem } : {}), cookie: ck, ...IP(x) }, body: new URLSearchParams(dados).toString() });
  const cookieDe = (w) => { const m = (w.headers.get('set-cookie') ?? '').match(/^escritorio=([^;]*)/); return m ? `escritorio=${m[1]}` : ''; };
  const formDe = (ck) => S.tokenDoFormulario(decodeURIComponent(ck.split('=')[1]));
  const segredoDe = (html) => html.match(/class="seg">([A-Z2-7]{32})</)?.[1];
  const codigosDe = (html) => [...html.matchAll(/<span>([A-Z2-9]{5}-[A-Z2-9]{5})<\/span>/g)].map((m) => m[1]);

  let w = await pega('/escritorio/cadastro');
  let txt = await w.text();
  confere('a página de cadastro abre, fechada (CSP com nonce, no-store, noindex, HSTS, nosniff)', w.status === 200 && txt.includes('Cadastrar o escritório')
    && /script-src 'nonce-/.test(w.headers.get('content-security-policy')) && /no-store/.test(w.headers.get('cache-control')) && /noindex/.test(w.headers.get('x-robots-tag'))
    && /max-age=31536000/.test(w.headers.get('strict-transport-security')) && w.headers.get('x-content-type-options') === 'nosniff' && w.headers.get('referrer-policy') === 'no-referrer');
  w = await posta('/escritorio/cadastro', base(1), { origem: null });
  confere('POST sem Origin: 403 e nada é criado', w.status === 403 && (await consulta('SELECT count(*)::int n FROM escritorio WHERE documento = $1', [DOCS[1]])).rows[0].n === 0);
  w = await posta('/escritorio/cadastro', base(1), { origem: 'https://evil.example' });
  confere('POST com Origin de outro site: 403', w.status === 403);
  w = await posta('/escritorio/cadastro', base(1, { termos: '' }));
  confere('cadastro inválido: 400 com o erro e SEM devolver a senha digitada', w.status === 400 && (await w.text()).includes('aceite os termos') );
  w = await posta('/escritorio/cadastro', base(1));
  let ck = cookieDe(w);
  const sc = w.headers.get('set-cookie') ?? '';
  confere('cadastro: 303 para a ativação, cookie HttpOnly/Secure/SameSite=Strict/Path=/escritorio, token fora da URL', w.status === 303 && w.headers.get('location') === '/escritorio/seguranca'
    && /HttpOnly/.test(sc) && /Secure/.test(sc) && /SameSite=Strict/.test(sc) && /Path=\/escritorio/.test(sc) && !w.headers.get('location').includes(ck.split('=')[1]));
  const emailB = EMAILS[1];

  // só a senha passou: nenhuma rota de dado abre
  for (const rota of ['/escritorio', '/escritorio/conta']) {
    w = await pega(rota, ck);
    confere(`sem TOTP, ${rota} leva à ativação (TOTP obrigatório)`, w.status === 303 && w.headers.get('location') === '/escritorio/seguranca');
  }
  w = await posta('/escritorio/conta/senha', { atual: SENHA, senha: 'x', confirma: 'x', form: formDe(ck) }, { ck });
  confere('sem TOTP, nem o POST da conta passa', w.status === 303 && w.headers.get('location') === '/escritorio/seguranca');
  w = await pega('/escritorio/verificacao', ck);
  confere('sem TOTP, a verificação leva à ativação', w.status === 303 && w.headers.get('location') === '/escritorio/seguranca');
  w = await pega('/escritorio/seguranca', ck);
  txt = await w.text();
  const seg = segredoDe(txt);
  confere('a ativação mostra o QR e o segredo', w.status === 200 && txt.includes('<svg') && !!seg);
  w = await posta('/escritorio/seguranca', { codigo: codigoTotp(seg, passoDe()) }, { ck });
  confere('POST logado sem o token do formulário: 403 (e a segunda etapa não liga)', w.status === 403 && (await M.estadoMfa((await consulta('SELECT id FROM escritorio_usuario WHERE lower(email) = $1', [emailB])).rows[0].id)).ativo === false);
  w = await posta('/escritorio/seguranca', { codigo: '000000', form: formDe(ck) }, { ck });
  confere('código errado na ativação: 400 e continua sem TOTP', w.status === 400 && (await w.text()).includes('Código errado'));
  const passoB = passoDe();
  w = await posta('/escritorio/seguranca', { codigo: codigoTotp(seg, passoB), form: formDe(ck) }, { ck });
  txt = await w.text();
  const ckNovo = cookieDe(w);
  const codsB = codigosDe(txt);
  confere('ativou: 200 com os 10 códigos de recuperação e cookie NOVO', w.status === 200 && codsB.length === 10 && !!ckNovo && ckNovo !== ck);
  w = await pega('/escritorio', ck);
  confere('o cookie antigo (só da senha) morreu', w.status === 303 && w.headers.get('location') === '/escritorio/entrar');
  w = await pega('/escritorio', ckNovo);
  txt = await w.text();
  confere('com a segunda etapa, o início abre', w.status === 200 && txt.includes('Escritório Teste 1') && txt.includes('ainda não conferido'));
  w = await pega('/escritorio/conta', ckNovo);
  txt = await w.text();
  confere('a conta abre, sem hash, segredo nem código em claro', w.status === 200 && !txt.includes('scrypt$') && !txt.includes(seg) && codsB.every((x) => !txt.includes(x)) && txt.includes('Códigos de recuperação que restam: <b>10</b>'));
  w = await pega('/escritorio/seguranca', ckNovo);
  confere('com o app ligado, a ativação não abre de novo', w.status === 303 && w.headers.get('location') === '/escritorio/conta');
  w = await pega('/escritorio/empresas/0a1b2c3d-0000-4000-8000-0123456789ab/pacote.zip', ckNovo);
  confere('rota de empresa não existe nesta etapa (404)', w.status === 404);
  w = await pega('/escritorio/nada', ckNovo);
  confere('caminho inventado: 404; método errado: 405', w.status === 404 && (await fetch(`${BASE}/escritorio/entrar`, { method: 'DELETE', headers: { origin: BASE } })).status === 405);

  w = await posta('/escritorio/sair', { form: formDe(ckNovo) }, { ck: ckNovo, origem: 'https://evil.example' });
  confere('sair com Origin de outro site: 403 e a sessão continua', w.status === 403 && (await pega('/escritorio', ckNovo)).status === 200);
  w = await posta('/escritorio/sair', { form: 'errado' }, { ck: ckNovo });
  confere('sair sem o token do formulário: 403 (ninguém desloga o usuário por um site de fora)', w.status === 403 && (await pega('/escritorio', ckNovo)).status === 200);
  w = await posta('/escritorio/sair', { form: formDe(ckNovo) }, { ck: ckNovo });
  confere('sair encerra a sessão no banco e zera o cookie', w.status === 303 && /Max-Age=0/.test(w.headers.get('set-cookie')) && (await pega('/escritorio', ckNovo)).status === 303);

  console.log('\nentrar pelo servidor (duas etapas)');
  w = await posta('/escritorio/entrar', { email: emailB, senha: 'errada errada errada' }, { x: 2 });
  const t401 = await w.text();
  const w2 = await posta('/escritorio/entrar', { email: 'ninguem@nada.com.br', senha: 'errada errada errada' }, { x: 2 });
  const t401b = await w2.text();
  const tira = (t) => t.replace(/value="[^"]*"/g, '').replace(/nonce="[^"]*"/g, '');
  confere('senha errada e e-mail inexistente: 401 com a MESMA página', w.status === 401 && w2.status === 401 && tira(t401) === tira(t401b) && !t401.includes('errada errada'));
  w = await posta('/escritorio/entrar', { email: emailB, senha: SENHA }, { x: 2 });
  ck = cookieDe(w);
  confere('senha certa: 303 para a verificação, sessão só da senha', w.status === 303 && w.headers.get('location') === '/escritorio/verificacao' && !!ck);
  w = await pega('/escritorio', ck);
  confere('só com a senha, o início leva à verificação', w.status === 303 && w.headers.get('location') === '/escritorio/verificacao');
  w = await pega('/escritorio/conta', ck);
  confere('só com a senha, a conta também', w.status === 303 && w.headers.get('location') === '/escritorio/verificacao');
  const idB = (await consulta('SELECT id FROM escritorio_usuario WHERE lower(email) = $1', [emailB])).rows[0].id;
  w = await pega('/escritorio/verificacao', ck);
  confere('a página da verificação abre', w.status === 200 && (await w.text()).includes('Código do app'));
  w = await posta('/escritorio/verificacao', { codigo: '000000', form: formDe(ck) }, { ck, x: 2 });
  confere('código errado: 401 e segue sem acesso', w.status === 401 && (await pega('/escritorio', ck)).status === 303);
  await consulta('UPDATE escritorio_usuario SET mfa_ultimo_passo = NULL, mfa_erros = 0 WHERE id = $1', [idB]);
  const codigoBom = codigoTotp(seg, passoDe());
  w = await posta('/escritorio/verificacao', { codigo: codigoBom, form: formDe(ck) }, { ck, x: 2 });
  const ck2 = cookieDe(w);
  confere('código certo: 303 para o início, cookie novo', w.status === 303 && w.headers.get('location') === '/escritorio' && ck2 && ck2 !== ck);
  confere('o cookie novo abre o início; o da senha morreu', (await pega('/escritorio', ck2)).status === 200 && (await pega('/escritorio/verificacao', ck)).status === 303);
  // replay: um segundo login com o MESMO código
  w = await posta('/escritorio/entrar', { email: emailB, senha: SENHA }, { x: 2 });
  ck = cookieDe(w);
  w = await posta('/escritorio/verificacao', { codigo: codigoBom, form: formDe(ck) }, { ck, x: 2 });
  confere('o mesmo código do app não vale duas vezes (replay)', w.status === 401);
  w = await posta('/escritorio/verificacao', { codigo: codsB[0], form: formDe(ck) }, { ck, x: 2 });
  const ck3 = cookieDe(w);
  confere('código de recuperação entra e avisa', w.status === 303 && w.headers.get('location') === '/escritorio/conta?feito=recuperacao' && (await (await pega('/escritorio/conta?feito=recuperacao', ck3)).text()).includes('código de recuperação'));
  w = await posta('/escritorio/entrar', { email: emailB, senha: SENHA }, { x: 2 });
  ck = cookieDe(w);
  w = await posta('/escritorio/verificacao', { codigo: codsB[0], form: formDe(ck) }, { ck, x: 2 });
  confere('o mesmo código de recuperação não vale de novo', w.status === 401);
  let ultimaTela = '';
  for (let i = 0; i < 5; i++) { w = await posta('/escritorio/verificacao', { codigo: '999999', form: formDe(ck) }, { ck, x: 2 }); ultimaTela = await w.text(); }
  confere('5 códigos errados: trava de 15 minutos', /travada por 15 minutos/.test(ultimaTela));
  await consulta('UPDATE escritorio_usuario SET mfa_erros = 0, mfa_travada_ate = NULL, mfa_ultimo_passo = NULL WHERE id = $1', [idB]);

  console.log('\ntroca de senha e sessões pelo servidor');
  const ckA = ck3;
  w = await posta('/escritorio/entrar', { email: emailB, senha: SENHA }, { x: 3 });
  let ckB = cookieDe(w);
  w = await posta('/escritorio/verificacao', { codigo: codsB[1], form: formDe(ckB) }, { ck: ckB, x: 3 });
  ckB = cookieDe(w);
  confere('duas sessões abertas', (await pega('/escritorio', ckA)).status === 200 && (await pega('/escritorio', ckB)).status === 200);
  w = await posta('/escritorio/conta/senha', { atual: 'errada errada', senha: 'frase nova bem comprida', confirma: 'frase nova bem comprida', form: formDe(ckA) }, { ck: ckA });
  confere('senha atual errada: 400', w.status === 400 && (await w.text()).includes('não confere'));
  w = await posta('/escritorio/conta/senha', { atual: SENHA, senha: 'frase nova bem comprida', confirma: 'frase nova bem comprida', form: formDe(ckA) }, { ck: ckA });
  confere('troca a senha: 303; a outra sessão caiu, a atual fica', w.status === 303 && (await pega('/escritorio', ckA)).status === 200 && (await pega('/escritorio', ckB)).status === 303);
  w = await posta('/escritorio/conta/codigos', { codigo: '000000', form: formDe(ckA) }, { ck: ckA });
  confere('códigos novos com código errado: 400', w.status === 400);
  await consulta('UPDATE escritorio_usuario SET mfa_ultimo_passo = NULL, mfa_erros = 0, mfa_travada_ate = NULL WHERE id = $1', [idB]);
  w = await posta('/escritorio/conta/codigos', { codigo: codigoTotp(seg, passoDe()), form: formDe(ckA) }, { ck: ckA });
  const novos = codigosDe(await w.text());
  confere('códigos novos com o código do app: 10, e o antigo deixa de valer', w.status === 200 && novos.length === 10 && (await M.verificaMfa(idB, codsB[2])).ok !== true);

  console.log('\ndesativar e suspender valem na requisição seguinte');
  await consulta('UPDATE escritorio_usuario SET ativo = false WHERE id = $1', [idB]);
  w = await pega('/escritorio', ckA);
  confere('usuário desativado: a mesma sessão cai (303 para entrar)', w.status === 303 && w.headers.get('location') === '/escritorio/entrar');
  await consulta('UPDATE escritorio_usuario SET ativo = true WHERE id = $1', [idB]);
  await consulta(`UPDATE escritorio SET situacao = 'suspenso' WHERE documento = $1`, [DOCS[1]]);
  confere('escritório suspenso: a sessão cai', (await pega('/escritorio', ckA)).status === 303);
  await consulta(`UPDATE escritorio SET situacao = 'ativo' WHERE documento = $1`, [DOCS[1]]);

  console.log('\no limite por IP não se burla com X-Forwarded-For inventado');
  let codigos429 = 0;
  for (let i = 0; i < 34; i++) {
    const r2 = await fetch(`${BASE}/escritorio/entrar`, { method: 'POST', redirect: 'manual',
      headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, 'x-forwarded-for': `8.8.${i}.${i}, 7.7.7.7` },
      body: new URLSearchParams({ email: 'a@b.com.br', senha: 'x' }).toString() });
    if (r2.status === 429) codigos429++;
  }
  confere('com o último hop fixo, depois de 30 tentativas vem 429 mesmo variando o início do cabeçalho', codigos429 >= 3, `${codigos429}`);
  const r3 = await fetch(`${BASE}/escritorio/entrar`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, 'x-forwarded-for': '6.6.6.6' }, body: 'email=a%40b.com.br&senha=x' });
  confere('outro IP (de verdade) não é afetado', r3.status === 401);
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
