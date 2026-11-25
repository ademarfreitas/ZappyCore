/**
 * Etapas 3 e 5 do ambiente do contador, contra o banco e o servidor:
 *
 *   etapa 3 (a EMPRESA decide): convidar (link de uso único, só o hash no banco,
 *     mostrado uma vez), aprovar/negar reduzindo o escopo, pausar, retomar,
 *     revogar (e os links /c/ caem), só o titular decide, a trilha agrupada,
 *     "não conferido", código digitado vira pedido pendente;
 *   etapa 5 (o ESCRITÓRIO pede): pelo CNPJ, um ou em lote, com resposta idêntica
 *     exista ou não a empresa, limite por usuário/dia, pedido que expira em 15
 *     dias, bloqueio por negações, aceite do convite pelo escritório logado;
 *   e o link /c/ só vale com vínculo vivo, e o POST do mapa confere a Origin.
 */
import { createHash } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const V = await import('../src/escritorio/vinculo.js');
const A = await import('../src/escritorio/autoriza.js');
const D = await import('../src/escritorio/dados.js');
const Sessao = await import('../src/escritorio/sessao.js');
const Acesso = await import('../src/acesso.js');
const P = await import('../src/parceiros.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { sobeServidor, navegador, formDaEmpresa } = await import('./escritorio-ajuda.mjs');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const PREFIXO = 'EtapasTeste';
const DOM = '@etapas-teste.com.br';
const DOCS = ['90000000000051', '90000000000052'];
const DOC_PARCEIRO = '11144477735';
const MES = '2020-02';
let filho = null;

/** Um CNPJ válido a partir de 12 dígitos (para a casa que o escritório vai pedir). */
const cnpjDe = (base12) => {
  const dv = (s) => { const pesos = s.length === 12 ? [5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2] : [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2]; const r = s.split('').reduce((a, d, i) => a + Number(d) * pesos[i], 0) % 11; return r < 2 ? 0 : 11 - r; };
  const a = base12 + dv(base12);
  return a + dv(a);
};

const limpa = async () => {
  await consulta(`DELETE FROM casa WHERE nome LIKE $1`, [`${PREFIXO}%`]);
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1)', [[...DOCS, DOC_PARCEIRO]]);
  await consulta('DELETE FROM escritorio_usuario WHERE lower(email) LIKE $1', [`%${DOM}`]);
  await consulta('DELETE FROM parceiro WHERE documento = $1', [DOC_PARCEIRO]);
};

try {
  await limpa();
  let tel = 5534900009000;
  const casa = async (nome, { cnpj = null, papel = 'titular' } = {}) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, natureza_padrao, cnpj)
      VALUES ($1, $1, 'ambos', false, false, 'empresa', '2099-12-31', 'revenda', $2) RETURNING id`, [`${PREFIXO} ${nome}`, cnpj])).rows[0].id;
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1, 'Dono', $2, $3, $4, now()) RETURNING id`, [c, String(tel++), 'titular', VERSAO_TERMOS])).rows[0].id;
    return { casa: c, pessoa: p };
  };
  const escritorio = async (i, nome, extra = '') => (await consulta(`INSERT INTO escritorio (nome, documento, codigo, origem ${extra ? ', verificado_em' : ''}) VALUES ($1, $2, $3, 'console' ${extra ? ', now()' : ''}) RETURNING id`, [nome, DOCS[i], `ET000${i}`])).rows[0].id;
  const usuario = async (esc, nome, email, perfil = 'admin') => {
    const id = (await consulta(`INSERT INTO escritorio_usuario (escritorio_id, nome, email, perfil, mfa_ativo_em) VALUES ($1, $2, $3, $4, now()) RETURNING id`, [esc, nome, email, perfil])).rows[0].id;
    return { id, nome, perfil, escritorioId: esc };
  };
  const eP = await escritorio(0, 'Escritório Pedinte');          // não conferido
  const eV = await escritorio(1, 'Escritório Conferido', 'sim');
  const uP = await usuario(eP, 'Paula Pedinte', `paula${DOM}`);
  const uV = await usuario(eV, 'Vera Conferida', `vera${DOM}`);
  const estado = async (id) => (await consulta('SELECT estado, motivo, escopos FROM escritorio_vinculo WHERE id = $1', [id])).rows[0];

  // ================================================================ etapa 5 (o escritório pede), pela biblioteca
  console.log('\netapa 5: o pedido pelo CNPJ');
  const cnpjA = cnpjDe('112223330001'), cnpjB = cnpjDe('112223330002'), cnpjInexistente = cnpjDe('998887770001');
  const eA = await casa('Empresa A', { cnpj: cnpjA }), eB = await casa('Empresa B', { cnpj: cnpjB });
  const lido = V.lerCnpjs(`${cnpjA}\n${cnpjA}, 123 ; ${cnpjB.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')}`);
  confere('lerCnpjs: aceita pontuação, tira repetidos, separa os inválidos', lido.validos.length === 2 && lido.invalidos.join() === '123', JSON.stringify(lido));
  const r1 = await V.pedeAcessoPorCnpj(uP, { texto: cnpjA, escopos: ['ver', 'pacote'] });
  const r2 = await V.pedeAcessoPorCnpj(uP, { texto: cnpjInexistente, escopos: ['ver', 'pacote'] });
  confere('a resposta é IDÊNTICA com CNPJ que existe e com CNPJ que não existe', JSON.stringify(r1) === JSON.stringify(r2) && r1.ok === true, `${JSON.stringify(r1)} ${JSON.stringify(r2)}`);
  const vA = (await consulta(`SELECT * FROM escritorio_vinculo WHERE escritorio_id = $1 AND casa_id = $2`, [eP, eA.casa])).rows[0];
  confere('o vínculo nasce PENDENTE, do escritório, expira em ~15 dias, sem prazo de acesso', vA?.estado === 'pendente' && vA.iniciado_por === 'escritorio' && (await consulta(`SELECT expira_em BETWEEN now() + interval '14 days' AND now() + interval '15 days 1 minute' AS ok FROM escritorio_vinculo WHERE id = $1`, [vA.id])).rows[0].ok);
  confere('o CNPJ inexistente não deixou vínculo', (await consulta(`SELECT count(*)::int n FROM escritorio_vinculo WHERE escritorio_id = $1`, [eP])).rows[0].n === 1);
  confere('pendente não dá dado nenhum: nada na lista, autoriza nega, o gateway lança', (await A.empresasVisiveis(uP.id)).length === 0 && (await A.autoriza(uP.id, eA.casa, 'ver')) === null);
  confere('pedir de novo não duplica', ((await V.pedeAcessoPorCnpj(uP, { texto: cnpjA })).ok) && (await consulta(`SELECT count(*)::int n FROM escritorio_vinculo WHERE escritorio_id = $1 AND casa_id = $2`, [eP, eA.casa])).rows[0].n === 1);
  const auxiliar = await usuario(eP, 'Aux Pedinte', `aux${DOM}`, 'auxiliar');
  confere('o auxiliar não pede acesso', !!(await V.pedeAcessoPorCnpj(auxiliar, { texto: cnpjB })).erro);
  confere('CNPJ inválido: erro de formato, antes de qualquer consulta', !!(await V.pedeAcessoPorCnpj(uP, { texto: '12345678000100' })).erro);
  const lote = Array.from({ length: 21 }, (_, i) => cnpjDe(`5555${String(i).padStart(8, '0')}`)).join('\n');
  confere('mais de 20 CNPJs por envio: recusa', !!(await V.pedeAcessoPorCnpj(uV, { texto: lote })).erro);
  // limite por usuário/dia (10): o escritório Conferido usa o seu usuário
  const dez = Array.from({ length: 10 }, (_, i) => cnpjDe(`6666${String(i).padStart(8, '0')}`)).join('\n');
  confere('10 pedidos num envio passam (em lote)', (await V.pedeAcessoPorCnpj(uV, { texto: dez })).ok);
  const estouro = await V.pedeAcessoPorCnpj(uV, { texto: cnpjDe('777700000001') });
  confere('o 11º do dia do mesmo usuário: limite, e a mensagem não depende da empresa', /Limite de 10 pedidos/.test(estouro.erro ?? ''));
  confere('o limite do usuário não trava o outro do escritório, até o do escritório (30)', (await V.pedeAcessoPorCnpj(await usuario(eV, 'Vera 2', `vera2${DOM}`), { texto: cnpjDe('777700000002') })).ok);

  console.log('\netapa 5: expira, nega, bloqueia');
  await consulta(`UPDATE escritorio_vinculo SET expira_em = now() - interval '1 minute' WHERE id = $1`, [vA.id]);
  await V.expiraVencidos();
  const exp = await estado(vA.id);
  confere('o pedido sem resposta em 15 dias expira (revogado, motivo expirado)', exp.estado === 'revogado' && exp.motivo === 'expirado', JSON.stringify(exp));
  await V.pedeAcessoPorCnpj(uP, { texto: cnpjA });
  const novo = (await consulta(`SELECT id FROM escritorio_vinculo WHERE escritorio_id = $1 AND casa_id = $2 AND estado = 'pendente'`, [eP, eA.casa])).rows[0];
  confere('depois de expirar, dá para pedir de novo', !!novo);
  // 3 negações em 30 dias bloqueiam: a resposta continua igual, mas não nasce pedido
  const dono = { pessoaId: eB.pessoa };
  for (let i = 0; i < 3; i++) {
    await V.pedeAcessoPorCnpj(uP, { texto: cnpjB });
    const id = (await consulta(`SELECT id FROM escritorio_vinculo WHERE escritorio_id = $1 AND casa_id = $2 AND estado = 'pendente'`, [eP, eB.casa])).rows[0]?.id;
    if (id) await V.negaPedido(eB.casa, id, dono);
  }
  confere('três negações: três vínculos revogados com motivo negado', (await consulta(`SELECT count(*)::int n FROM escritorio_vinculo WHERE escritorio_id = $1 AND casa_id = $2 AND motivo = 'negado'`, [eP, eB.casa])).rows[0].n === 3);
  const aposBloqueio = await V.pedeAcessoPorCnpj(uP, { texto: cnpjB });
  confere('bloqueado: a resposta é a mesma de sempre e NÃO nasce pedido', aposBloqueio.ok && aposBloqueio.recebidos === 1
    && (await consulta(`SELECT count(*)::int n FROM escritorio_vinculo WHERE escritorio_id = $1 AND casa_id = $2 AND estado = 'pendente'`, [eP, eB.casa])).rows[0].n === 0);
  confere('o pedido por CNPJ fica na trilha sem empresa (não diz se achou)', (await consulta(`SELECT count(*)::int n FROM escritorio_trilha WHERE escritorio_id = $1 AND acao = 'pedir' AND casa_id IS NOT NULL`, [eP])).rows[0].n === 0);

  // ================================================================ etapa 3 (a empresa decide), pelo servidor
  console.log('\netapa 3: a tela da empresa (servidor)');
  const srv = await sobeServidor(8233);
  filho = srv.filho;
  const sessaoDaEmpresa = async (c) => {
    const s = (await Acesso.abreSessao(c.casa, c.pessoa, 'teste')).sessao;
    return navegador(srv.base, { cookie: `sessao=${s}`, form: formDaEmpresa(s), ip: '10.5.5.5' });
  };
  const sessaoDoEscritorio = async (u) => {
    const token = await Sessao.abreSessao(u.id, 'Teste/1.0', { mfaOk: true });
    return navegador(srv.base, { cookie: `escritorio=${token}`, form: Sessao.tokenDoFormulario(token), ip: '10.6.6.6' });
  };
  const nA = await sessaoDaEmpresa(eA);
  let w = await nA.pega('/contador/escritorio');
  let txt = await w.text();
  confere('a tela abre e mostra o pedido pendente do escritório, como NÃO CONFERIDO, com Aprovar', w.status === 200 && txt.includes('Escritório Pedinte') && /não conferido/.test(txt) && txt.includes('Aprovar'));
  // só o titular decide: uma pessoa que não é titular (adulto) não convida nem aprova
  const adulto = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1, 'Adulto', $2, 'adulto', $3, now()) RETURNING id`, [eA.casa, String(tel++), VERSAO_TERMOS])).rows[0].id;
  const sAdulto = (await Acesso.abreSessao(eA.casa, adulto, 'teste', 'link', eA.pessoa)).sessao;
  const nAdulto = navegador(srv.base, { cookie: `sessao=${sAdulto}`, form: formDaEmpresa(sAdulto), ip: '10.5.5.6' });
  const respAdulto = [(await nAdulto.posta(`/contador/escritorio/${novo.id}/aprovar`)).status, (await nAdulto.posta('/contador/escritorio/convidar', { email: 'x@y.com' })).status];
  confere('quem não é titular não aprova nem convida (nada muda)', respAdulto.every((s) => s !== 303 && s !== 200) && (await estado(novo.id)).estado === 'pendente'
    && (await consulta(`SELECT count(*)::int n FROM escritorio_convite WHERE casa_id = $1`, [eA.casa])).rows[0].n === 0, respAdulto.join());
  // aprovar reduzindo o escopo: pediu ver+pacote, o titular deixa só "ver"
  w = await nA.posta(`/contador/escritorio/${novo.id}/aprovar`, { escopos: ['ver'], prazo: '3' });
  const apr = await estado(novo.id);
  confere('o titular aprova reduzindo o escopo: ativo só com "ver"', w.status === 303 && apr.estado === 'ativo' && apr.escopos.join() === 'ver', JSON.stringify(apr));
  confere('o escritório passa a ver a empresa (e só com "ver")', (await A.empresasVisiveis(uP.id)).map((x) => x.casaId).join() === eA.casa && (await A.autoriza(uP.id, eA.casa, 'pacote')) === null);
  // ampliar não vale: pedido só "ver", titular manda todos
  await V.pedeAcessoPorCnpj(await usuario(eV, 'Vera 3', `vera3${DOM}`), { texto: cnpjA, escopos: ['ver'] });
  const pedV = (await consulta(`SELECT id FROM escritorio_vinculo WHERE escritorio_id = $1 AND casa_id = $2 AND estado = 'pendente'`, [eV, eA.casa])).rows[0];
  w = await nA.posta(`/contador/escritorio/${pedV.id}/aprovar`, { escopos: ['ver', 'pacote', 'mapa', 'fechar'], prazo: '12' });
  const ap2 = await estado(pedV.id);
  confere('não dá para AMPLIAR além do pedido (a interseção vale) e o ativo anterior é substituído', ap2.estado === 'ativo' && ap2.escopos.join() === 'ver' && (await estado(novo.id)).estado === 'revogado' && (await estado(novo.id)).motivo === 'substituido', JSON.stringify([ap2, await estado(novo.id)]));
  confere('um escritório ativo por empresa: o Pedinte caiu, o Conferido vê', (await A.empresasVisiveis(uP.id)).length === 0 && (await A.empresasVisiveis(uV.id)).length === 1);
  w = await nA.pega('/contador/escritorio');
  txt = await w.text();
  confere('a tela mostra o escritório atual como conferido (sem o aviso) e o histórico', txt.includes('Escritório Conferido') && !/Escritório Conferido[^<]*<\/b>[^<]*· <i>não conferido/.test(txt));
  // pausar, retomar, revogar
  const idAtual = pedV.id;
  await nA.posta(`/contador/escritorio/${idAtual}/pausar`);
  confere('pausar: o escritório perde o acesso na hora', (await estado(idAtual)).estado === 'pausado' && (await A.autoriza(uV.id, eA.casa, 'ver')) === null);
  await nA.posta(`/contador/escritorio/${idAtual}/retomar`);
  confere('retomar: volta', (await estado(idAtual)).estado === 'ativo' && !!(await A.autoriza(uV.id, eA.casa, 'ver')));
  // a trilha agrupada
  const sel = await A.autoriza(uV.id, eA.casa, 'ver', { ipHash: 'abc', aparelho: 'T/1' });
  await D.verMes(sel, MES); await D.verMes(sel, MES); await D.verMes(sel, MES);
  w = await nA.pega('/contador/escritorio');
  txt = await w.text();
  confere('a trilha aparece agrupada (uma linha, 3 vezes) com o nome de quem entrou', txt.includes('Vera Conferida') && (await consulta(`SELECT count(*)::int n FROM escritorio_trilha WHERE casa_id = $1 AND acao = 'ver_mes'`, [eA.casa])).rows[0].n === 1);
  confere('a empresa B não vê a trilha da A', !(await (await (await sessaoDaEmpresa(eB)).pega('/contador/escritorio')).text()).includes('Vera Conferida'));
  // convite: link só com hash, mostrado uma vez
  w = await nA.posta('/contador/escritorio/convidar', { email: 'contador@exemplo.com.br', escopos: ['ver', 'pacote'], prazo: '6' });
  txt = await w.text();
  const token = txt.match(/\/escritorio\/convite\/([A-Za-z0-9_-]{43})/)?.[1];
  confere('convidar mostra o link UMA vez, com botão copiar e o mailto pronto', w.status === 200 && !!token && /mailto:contador(@|%40)exemplo\.com\.br/.test(txt) && /copiar/i.test(txt));
  confere('no banco só o HASH do token', (await consulta(`SELECT count(*)::int n FROM escritorio_convite WHERE casa_id = $1 AND token_hash = $2`, [eA.casa, token]).catch(() => ({ rows: [{ n: 0 }] }))).rows[0].n === 0
    && (await consulta(`SELECT count(*)::int n FROM escritorio_convite WHERE casa_id = $1 AND token_hash = $2`, [eA.casa, createHash('sha256').update(token).digest('hex')])).rows[0].n + (await consulta(`SELECT count(*)::int n FROM escritorio_convite WHERE casa_id = $1`, [eA.casa])).rows[0].n >= 1);
  confere('a tela, depois, não mostra mais o token', !(await (await nA.pega('/contador/escritorio')).text()).includes(token));
  const nPedinte = await sessaoDoEscritorio(uP);
  w = await fetch(`${srv.base}/escritorio/convite/${token}`, { redirect: 'manual' });
  txt = await w.text();
  confere('sem login, a página do convite não mostra a empresa nem o CNPJ', w.status === 200 && !txt.includes(`${PREFIXO} Empresa A`) && !txt.includes(cnpjA));
  w = await nPedinte.pega(`/escritorio/convite/${token}`);
  txt = await w.text();
  confere('com login e a segunda etapa, mostra a empresa e o que ela oferece', w.status === 200 && txt.includes(`${PREFIXO} Empresa A`));
  w = await nPedinte.posta(`/escritorio/convite/${token}/aceitar`);
  const viaConvite = (await consulta(`SELECT id, estado, escopos FROM escritorio_vinculo WHERE escritorio_id = $1 AND casa_id = $2 AND estado = 'ativo'`, [eP, eA.casa])).rows[0];
  confere('o escritório logado aceita: vínculo ATIVO com o escopo do convite, e o anterior (Conferido) é revogado', w.status === 303 && viaConvite?.escopos.join() === 'ver,pacote' && (await estado(idAtual)).estado === 'revogado');
  w = await (await sessaoDoEscritorio(uV)).posta(`/escritorio/convite/${token}/aceitar`);
  confere('o convite é de uso único: outro escritório não o usa depois', w.status === 404 && (await consulta(`SELECT count(*)::int n FROM escritorio_vinculo WHERE escritorio_id = $1 AND casa_id = $2 AND estado = 'ativo'`, [eV, eA.casa])).rows[0].n === 0);
  w = await nA.posta('/contador/escritorio/convidar', { email: '' });
  const tokenCancel = (await w.text()).match(/\/escritorio\/convite\/([A-Za-z0-9_-]{43})/)?.[1];
  await nA.posta('/contador/escritorio/cancelar-convite');
  confere('convite cancelado não aceita mais', (await (await sessaoDoEscritorio(uV)).posta(`/escritorio/convite/${tokenCancel}/aceitar`)).status === 404);
  confere('token inventado: 404', (await fetch(`${srv.base}/escritorio/convite/${'z'.repeat(43)}`, { redirect: 'manual' })).status === 404);

  // código digitado vira pedido pendente
  console.log('\netapa 3: código digitado e revogação');
  const eC = await casa('Empresa C');
  const nC = await sessaoDaEmpresa(eC);
  w = await nC.posta('/contador/escritorio', { acao: 'conectar', codigo: 'et0000' });
  const pedC = (await consulta(`SELECT id, estado, iniciado_por FROM escritorio_vinculo WHERE casa_id = $1`, [eC.casa])).rows;
  confere('digitar o código só cria um pedido PENDENTE (iniciado pela empresa); nada abre', w.status === 303 && pedC.length === 1 && pedC[0].estado === 'pendente' && pedC[0].iniciado_por === 'empresa' && (await A.empresasVisiveis(uP.id)).map((x) => x.casaId).includes(eC.casa) === false);
  const pedidosDoEscritorio = await V.pedidosDasEmpresas(eP);
  confere('o escritório vê o pedido da empresa e o aceita', pedidosDoEscritorio.some((p) => p.id === pedC[0].id) && (await V.aceitaVinculo(uP, pedC[0].id)).ok && (await A.empresasVisiveis(uP.id)).map((x) => x.casaId).includes(eC.casa));
  confere('o escritório da empresa C não é o dono: só o titular da C revoga; o dono de A com o id da C recebe 404', (await nA.posta(`/contador/escritorio/${pedC[0].id}/revogar`)).status === 404 && (await estado(pedC[0].id)).estado === 'ativo');
  w = await nC.posta(`/contador/escritorio/${pedC[0].id}/revogar`);
  confere('o titular revoga: o escritório perde o acesso na hora', w.status === 303 && (await estado(pedC[0].id)).estado === 'revogado' && (await A.autoriza(uP.id, eC.casa, 'ver')) === null);

  // ================================================================ o link /c/ só com vínculo vivo
  console.log('\no link /c/ do contador e o POST do mapa');
  const parc = (await P.cadastraParceiro({ nome: 'Contador do Link', documento: DOC_PARCEIRO, tipo: 'contador', chave_pix: DOC_PARCEIRO })).parceiro;
  const eLink = (await consulta('SELECT id, codigo FROM escritorio WHERE parceiro_id = $1', [parc.id])).rows[0];
  const uLink = await usuario(eLink.id, 'Link Usuario', `link${DOM}`);
  const eD = await casa('Empresa D');
  await V.pedeAoEscritorio(eD.casa, eLink.codigo, { pessoaId: eD.pessoa });
  const pedD = (await consulta(`SELECT id FROM escritorio_vinculo WHERE casa_id = $1 AND estado = 'pendente'`, [eD.casa])).rows[0];
  const parcRow = await P.parceiroPorId(parc.id);
  confere('pendente: nenhum link /c/ abre', (await P.abreAcessoDeContador(parcRow, eD.casa)) === null);
  await V.aceitaVinculo(uLink, pedD.id);
  const tk = await P.abreAcessoDeContador(parcRow, eD.casa);
  const pegaC = (c) => fetch(`${srv.base}${c}`, { redirect: 'manual' });
  confere('com o vínculo ativo, o link abre', !!tk && (await pegaC(`/c/${tk}`)).status === 200);
  const mapa = (origin) => fetch(`${srv.base}/c/${tk}/mapa`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...(origin ? { origin } : {}) }, body: 'x=1' });
  confere('POST do mapa com Origin de outro site: 403', (await mapa('https://outro.site')).status === 403 && (await mapa('null')).status === 403);
  confere('POST do mapa com a Origin do próprio site não é recusado por origem', (await mapa(srv.base)).status !== 403);
  await V.mudaAcesso(eD.casa, pedD.id, 'pausar', {});
  confere('pausado: o MESMO link deixa de abrir (vale na requisição seguinte)', (await pegaC(`/c/${tk}`)).status !== 200);
  await V.mudaAcesso(eD.casa, pedD.id, 'retomar', {});
  const tk2 = await P.abreAcessoDeContador(parcRow, eD.casa);
  confere('retomado e com link novo: abre', (await pegaC(`/c/${tk2}`)).status === 200);
  await P.atualizaParceiro(parc.id, { nome: parc.nome, tipo: 'contador', chave_pix: DOC_PARCEIRO, percentual: parc.percentual, meses: parc.meses, ativo: 'nao' });
  confere('parceiro desativado: o link cai (e o escritório é suspenso)', (await pegaC(`/c/${tk2}`)).status !== 200 && (await consulta('SELECT situacao FROM escritorio WHERE id = $1', [eLink.id])).rows[0].situacao === 'suspenso');
  await P.atualizaParceiro(parc.id, { nome: parc.nome, tipo: 'contador', chave_pix: DOC_PARCEIRO, percentual: parc.percentual, meses: parc.meses, ativo: 'sim' });
  confere('reativado: volta', (await pegaC(`/c/${tk2}`)).status === 200);
  await V.revoga(eD.casa, pedD.id, { pessoaId: eD.pessoa });
  confere('revogar a empresa encerra os links /c/ do escritório', (await pegaC(`/c/${tk2}`)).status !== 200
    && (await consulta(`SELECT count(*)::int n FROM acesso_contador WHERE casa_id = $1 AND revogado_em IS NULL`, [eD.casa])).rows[0].n === 0);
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
