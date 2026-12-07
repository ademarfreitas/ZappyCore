/**
 * Programa de parceiros com banco de verdade e o Asaas de mentira: cadastro,
 * vínculo pelo código da primeira mensagem, comissão de 15% sobre cada
 * mensalidade paga por 12 pagamentos (e nada no 13º), estorno que desconta,
 * anual que gasta a janela inteira, pagar a comissão, o acesso de contador e
 * as telas. A indicação de 30 dias continua igual e separada.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { iniciaAsaasFalsa } from './asaas-falsa.mjs';

const falsa = await iniciaAsaasFalsa();
process.env.ASAAS_TOKEN = falsa.chave;
process.env.ASAAS_URL = falsa.base;
process.env.ASAAS_AMBIENTE = 'sandbox';

const { consulta, fecha } = await import('../src/banco.js');
const A = await import('../src/pagamento/assinaturas.js');
const P = await import('../src/parceiros.js');
const { paginaPainelDoParceiro, paginaParceiroNoConsole, paginaParceiroDaEmpresa } = await import('../src/html-parceiros.js');
const { codigoDoTexto } = await import('../src/indicacao.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const TELS = ['5534900008861', '5534900008862', '5534900008863'];
const DOCS = ['52998224725', '11222333000181'];
const casas = [];
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
let ev = 0;
let filho = null;
const aviso = (evento, pay) => A.processaAviso({ id: `evt_teste_parc_${Date.now()}_${++ev}`, event: evento, payment: { object: 'payment', id: pay } }, { hoje });
const comissoes = async (casaId) => (await consulta(
  `SELECT tipo, valor::float AS valor, meses::float AS meses, status FROM parceiro_comissao WHERE casa_id = $1 ORDER BY criado_em, tipo`, [casaId])).rows;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1)', [DOCS]); // o cadastro do parceiro contador cria o escritório
  await consulta('DELETE FROM parceiro WHERE documento = ANY($1)', [DOCS]);
  const cria = async (nome, tel) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, teste_ate)
      VALUES ($1,$1,'ambos',true,false,'nenhum',$2) RETURNING id`, [nome, hoje])).rows[0].id;
    await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, entrou_em) VALUES ($1,'Titular',$2,'titular',now())`, [c, tel]);
    casas.push(c);
    return c;
  };

  console.log('\nregra pura');
  confere('nome do programa numa constante só (provisório)', P.NOME_PROGRAMA === 'Elo Zappy');
  confere('mensal: 15% de 199 = 29,85, gasta 1 mês', JSON.stringify(P.calculaComissao({ valor: 199, ciclo: 'mensal', usados: 0 })) === JSON.stringify({ base: 199, meses: 1, valor: 29.85 }));
  confere('13º pagamento (12 meses usados): nada', P.calculaComissao({ valor: 199, ciclo: 'mensal', usados: 12 }) === null);
  confere('anual com 5 meses restando: 5/12 de 1990 = 829,17 → 124,38', JSON.stringify(P.calculaComissao({ valor: 1990, ciclo: 'anual', usados: 7 })) === JSON.stringify({ base: 829.17, meses: 5, valor: 124.38 }));
  confere('diferença de subir de plano: comissão sem gastar mês', JSON.stringify(P.calculaComissao({ valor: 30, ciclo: 'mensal', diferenca: true, usados: 3 })) === JSON.stringify({ base: 30, meses: 0, valor: 4.5 }));
  confere('percentual do parceiro (15%)', P.calculaComissao({ valor: 100, ciclo: 'mensal', percentual: 15 }).valor === 15);
  confere('código lido da primeira mensagem, sem confundir com a indicação',
    P.codigoDeParceiroDoTexto('Oi! Quero testar o Zappy Core. Parceiro: ab12cd') === 'AB12CD' && codigoDoTexto('Oi! Parceiro: AB12CD') === null
    && P.codigoDeParceiroDoTexto('Oi! Quero testar o Zappy Core. Indicação: XY34ZW') === null);

  console.log('\ncadastro');
  let r = await P.cadastraParceiro({ nome: 'C', documento: '123', tipo: 'x', chave_pix: '' });
  confere('validação: nome, CPF/CNPJ, tipo e Pix', r.erros?.nome && r.erros.documento && r.erros.tipo && r.erros.chave_pix, JSON.stringify(r));
  r = await P.cadastraParceiro({ nome: 'Contábil Exata', documento: '529.982.247-25', tipo: 'contador', email: 'exata@exemplo.com', telefone: '34 99999-0001', chave_pix: 'exata@exemplo.com' });
  const exata = r.parceiro;
  confere('cadastrou com o padrão: 15% por 12 meses, código próprio', exata && Number(exata.percentual) === 15 && exata.meses === 12 && /^[A-HJKMNP-Z2-9]{6}$/.test(exata.codigo), JSON.stringify(r));
  confere('telefone guardado no formato do WhatsApp', exata.telefone === '5534999990001');
  r = await P.cadastraParceiro({ nome: 'Outro', documento: DOCS[0], tipo: 'consultor', chave_pix: 'x' });
  confere('mesmo CPF/CNPJ não vira dois parceiros', /Já existe/.test(r.erros?.documento ?? ''));
  const agencia = (await P.cadastraParceiro({ nome: 'Agência Norte', documento: DOCS[1], tipo: 'agencia', chave_pix: '11222333000181', percentual: '20', meses: '6' })).parceiro;

  console.log('\nvínculo');
  const ana = await cria('Parceria Ana Ltda', TELS[0]);
  const bia = await cria('Parceria Bia ME', TELS[1]);
  const caio = await cria('Parceria Caio ME', TELS[2]);
  confere('código que não existe não liga', !(await P.vinculaParceiro(ana, 'ZZZZZZ')));
  confere('cadastro pelo link: a Ana fica ligada à Contábil Exata', await P.vinculaParceiro(ana, exata.codigo)
    && (await consulta('SELECT parceiro_id FROM casa WHERE id = $1', [ana])).rows[0].parceiro_id === exata.id);
  confere('já ligada não troca de parceiro', !(await P.vinculaParceiro(ana, agencia.codigo)) && !(await P.vinculaPeloConsole(ana, agencia.id)));
  confere('a indicação de 30 dias continua separada (indicada_por intacto)', (await consulta('SELECT indicada_por FROM casa WHERE id = $1', [ana])).rows[0].indicada_por === null);
  await consulta('UPDATE parceiro SET ativo = false WHERE id = $1', [agencia.id]);
  confere('parceiro desativado não ganha cliente novo', !(await P.vinculaParceiro(bia, agencia.codigo)));
  await consulta('UPDATE parceiro SET ativo = true WHERE id = $1', [agencia.id]);
  confere('o console vincula à mão', await P.vinculaPeloConsole(bia, agencia.id));

  console.log('\ncomissão: 12 mensalidades e parada no 13º');
  r = await A.contrata(ana, { plano: 'empresa', ciclo: 'mensal', hoje, documento: DOCS[0] });
  const sub = [...falsa.assinaturas.values()].find((s) => s.externalReference === ana);
  confere('Ana contrata o Empresa+ mensal (R$ 199)', sub?.value === 199, JSON.stringify(r));
  confere('contratar sem pagar não rende comissão', (await comissoes(ana)).length === 0);
  const pagos = [];
  for (let i = 1; i <= 13; i++) {
    const pay = falsa.abertasDe(sub.id)[0];
    falsa.paga(pay.id);
    await aviso('PAYMENT_RECEIVED', pay.id);
    pagos.push(pay.id);
  }
  let k = await comissoes(ana);
  confere('12 linhas de comissão, todas de R$ 29,85 (15% de 199)', k.length === 12 && k.every((l) => l.tipo === 'comissao' && l.valor === 29.85 && l.meses === 1), JSON.stringify(k));
  confere('o 13º pagamento não rendeu nada', !(await consulta('SELECT 1 FROM parceiro_comissao WHERE pagamento_id = $1', [pagos[12]])).rowCount);
  await aviso('PAYMENT_CONFIRMED', pagos[3]);
  confere('aviso repetido do mesmo pagamento não duplica', (await comissoes(ana)).length === 12);
  let x = await P.painelDoParceiro(exata.id, hoje);
  confere('a pagar: 12 × 29,85 = R$ 358,20', x.aPagar === 358.2 && x.paga === 0, JSON.stringify({ a: x.aPagar, p: x.paga }));
  const escId = (await consulta('SELECT id FROM escritorio WHERE parceiro_id = $1', [exata.id])).rows[0]?.id;
  const ce = escId ? await P.comissoesDoEscritorio(escId) : null;
  confere('o escritório do parceiro vê as comissões dele (a pagar = R$ 358,20)', !!ce?.parceiro && ce.parceiro.id === exata.id && ce.aPagar === 358.2 && ce.linhas.length === 12, JSON.stringify({ a: ce?.aPagar, n: ce?.linhas?.length }));
  confere('painel: 1 cliente, pagando, 12 de 12 meses, comissão encerrada',
    x.clientes.length === 1 && x.clientes[0].situacao === 'Pagando' && x.clientes[0].meses_usados === 12 && x.clientes[0].janelaAcabou, JSON.stringify(x.clientes));

  console.log('\nestorno desconta');
  falsa.estorna(pagos[11], 'REFUNDED');
  x = await aviso('PAYMENT_REFUNDED', pagos[11]);
  k = await comissoes(ana);
  const est = k.filter((l) => l.tipo === 'estorno');
  confere('estorno do 12º pagamento: linha de −29,85', est.length === 1 && est[0].valor === -29.85, JSON.stringify(k));
  x = await P.painelDoParceiro(exata.id, hoje);
  confere('a pagar caiu para R$ 328,35', x.aPagar === 328.35, x.aPagar);
  confere('o mês estornado volta para a janela (11 de 12)', x.clientes[0].meses_usados === 11 && !x.clientes[0].janelaAcabou);
  await aviso('PAYMENT_CHARGEBACK_REQUESTED', pagos[11]);
  confere('contestação do mesmo pagamento não desconta duas vezes', (await comissoes(ana)).filter((l) => l.tipo === 'estorno').length === 1);

  console.log('\npagar a comissão');
  r = await P.marcaComoPaga(exata.id, 'admin@zappy.teste');
  x = await P.painelDoParceiro(exata.id, hoje);
  confere('o console paga o líquido: R$ 328,35; a pagar zera', r.pago === 328.35 && x.aPagar === 0 && x.paga === 328.35, JSON.stringify(r));
  confere('pagar de novo: nada a pagar', (await P.marcaComoPaga(exata.id, 'admin')).nada === true);
  // estorno de uma comissão JÁ paga: desconta da próxima
  falsa.estorna(pagos[0], 'CHARGEBACK_REQUESTED');
  await aviso('PAYMENT_CHARGEBACK_REQUESTED', pagos[0]);
  x = await P.painelDoParceiro(exata.id, hoje);
  confere('contestação de comissão já paga: a pagar fica −29,85 (desconta da próxima)', x.aPagar === -29.85 && x.paga === 328.35, x.aPagar);
  confere('saldo negativo não se paga', (await P.marcaComoPaga(exata.id, 'admin')).nada === true);

  console.log('\nanual e regra do parceiro');
  r = await A.contrata(bia, { plano: 'essencial', ciclo: 'anual', hoje, documento: DOCS[1] });
  const subB = [...falsa.assinaturas.values()].find((s) => s.externalReference === bia);
  const payB = falsa.abertasDe(subB.id)[0];
  falsa.paga(payB.id);
  await aviso('PAYMENT_RECEIVED', payB.id);
  k = await comissoes(bia);
  // agência: 20% por 6 meses; o anual (R$ 899) vale 12 → só 6/12 entram: 449,50 × 20% = 89,90
  confere('anual na agência (20% por 6 meses): 6/12 de 899 × 20% = R$ 89,90', k.length === 1 && k[0].valor === 89.9 && k[0].meses === 6, JSON.stringify(k));
  const payB2 = falsa.abertasDe(subB.id)[0];
  falsa.paga(payB2.id);
  await aviso('PAYMENT_RECEIVED', payB2.id);
  confere('segundo ano: janela acabou, nada', (await comissoes(bia)).length === 1);
  r = await A.contrata(caio, { plano: 'empresa', ciclo: 'mensal', hoje, documento: '39053344705' });
  const subC = [...falsa.assinaturas.values()].find((s) => s.externalReference === caio);
  const payC = falsa.abertasDe(subC.id)[0];
  falsa.paga(payC.id);
  await aviso('PAYMENT_RECEIVED', payC.id);
  confere('empresa sem parceiro: pagamento não gera comissão', (await comissoes(caio)).length === 0);

  console.log('\nacesso de contador');
  const exataP = await P.parceiroPorId(exata.id);
  confere('sem a permissão da empresa: não abre', (await P.abreAcessoDeContador(exataP, ana)) === null);
  await P.permiteContador(ana, true);
  confere('com a permissão, nasce um pedido PENDENTE: ainda não abre', (await P.abreAcessoDeContador(exataP, ana)) === null
    && (await consulta(`SELECT count(*)::int n FROM escritorio_vinculo WHERE casa_id = $1 AND estado = 'pendente'`, [ana])).rows[0].n === 1);
  await consulta(`UPDATE escritorio_vinculo SET estado = 'ativo', aprovado_em = now(), expira_em = now() + interval '6 months' WHERE casa_id = $1 AND estado = 'pendente'`, [ana]); // o escritório aceitou
  const tok = await P.abreAcessoDeContador(exataP, ana);
  const ac = tok && (await consulta(`SELECT parceiro_id, revogado_em, expira_em > now() AS vale FROM acesso_contador WHERE casa_id = $1 AND parceiro_id IS NOT NULL`, [ana])).rows[0];
  confere('com permissão: abre o acesso de contador de sempre, marcado do parceiro', /^[A-Za-z0-9_-]{43}$/.test(tok ?? '') && ac?.parceiro_id === exata.id && ac.vale);
  confere('cliente de outro parceiro: não abre', (await P.abreAcessoDeContador(exataP, bia)) === null);
  confere('parceiro que não é contador: não abre', (await P.abreAcessoDeContador(await P.parceiroPorId(agencia.id), bia)) === null);
  await P.permiteContador(ana, false);
  confere('a empresa tira a permissão: o acesso aberto cai na hora',
    (await consulta(`SELECT revogado_em FROM acesso_contador WHERE casa_id = $1 AND parceiro_id IS NOT NULL`, [ana])).rows.every((l) => l.revogado_em));

  console.log('\npainel do parceiro (link secreto)');
  const token = await P.novoLinkDoPainel(exata.id);
  confere('o link abre o painel do parceiro', (await P.parceiroDoPainel(token))?.id === exata.id);
  const token2 = await P.novoLinkDoPainel(exata.id);
  confere('link novo corta o anterior', !(await P.parceiroDoPainel(token)) && (await P.parceiroDoPainel(token2))?.id === exata.id);
  confere('link inventado não abre', !(await P.parceiroDoPainel('x'.repeat(43))));

  console.log('\ntelas');
  x = await P.painelDoParceiro(exata.id, hoje);
  const h = paginaPainelDoParceiro({ x, base: `/parceiro/${token2}`, link: `https://z.exemplo/p/${exata.codigo}` });
  confere('painel: nome do programa, link, cliente, a pagar e pago', h.includes('Elo Zappy') && h.includes(`/p/${exata.codigo}`) && h.includes('Parceria Ana Ltda') && h.includes('R$ 328,35') && h.includes('-R$ 29,85') === false && h.includes('R$ -29,85'));
  const hc = paginaParceiroNoConsole({ admin: { email: 'a@b' }, x, form: 'f', link: 'l' });
  confere('console: botão de pagar some com saldo negativo', !hc.includes('/pagar"') && hc.includes('Gerar link do painel'));
  const he = paginaParceiroDaEmpresa({ dono: { nome: 'Ana', negocio: 'Ana' }, plano: null, p: await P.parceiroDaEmpresa(ana), form: 'f' });
  confere('página da empresa: quem trouxe e a permissão do contador', he.includes('Contábil Exata') && he.includes('name="contador"'));

  console.log('\nde ponta a ponta (servidor)');
  const PORTA = 8197, BASE = `http://127.0.0.1:${PORTA}`;
  const ADMIN = 'admin-parceiros@zappy.test';
  process.env.ADMIN_EMAILS = ADMIN;
  await consulta('DELETE FROM admin_usuario WHERE email = $1', [ADMIN]);
  const { convida, defineSenha, entra } = await import('../src/admin-acesso.js');
  await defineSenha(await convida(ADMIN), 'cavalo correto bateria grampo parceiro');
  const adm = await entra(ADMIN, 'cavalo correto bateria grampo parceiro');
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    env: {
      PATH: process.env.PATH, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '', TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000',
      WHATSAPP_NUMERO_PUBLICO: '5534999990000', ADMIN_EMAILS: ADMIN,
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
  const posta = (c, dados, ck = '') => fetch(BASE + c, { method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, host: `127.0.0.1:${PORTA}`, cookie: ck }, body: new URLSearchParams(dados).toString() });
  let w = await pega(`/p/${exata.codigo.toLowerCase()}`);
  confere('/p/CODIGO leva ao começo com o código', w.status === 302 && w.headers.get('location') === `/comecar?parceiro=${exata.codigo}`);
  w = await pega(`/comecar?parceiro=${exata.codigo}`);
  const txtC = await w.text();
  confere('o WhatsApp abre com "Parceiro: CODIGO" na mensagem', txtC.includes(encodeURIComponent(`Parceiro: ${exata.codigo}`)));
  w = await pega('/p/ZZZZZZ');
  confere('código que não existe: volta ao site', w.status === 302 && w.headers.get('location') === '/');
  w = await pega(`/parceiro/${token2}`);
  const txtP = await w.text();
  confere('painel do parceiro abre pelo link: noindex, sem referrer', w.status === 200 && txtP.includes('Parceria Ana Ltda') && /noindex/.test(w.headers.get('x-robots-tag') ?? '') && w.headers.get('referrer-policy') === 'no-referrer');
  w = await pega(`/parceiro/${'y'.repeat(43)}`);
  confere('link inventado: 404', w.status === 404);
  await P.permiteContador(ana, true);
  w = await posta(`/parceiro/${token2}/contador/${ana}`, {});
  const loc = w.headers.get('location') ?? '';
  confere('a rota antiga "Abrir como contador" só redireciona para /escritorio (o acesso é do vínculo)', w.status === 303 && loc === '/escritorio', `${w.status} ${loc}`);
  const ckA = `zadmin=${adm.sessao}`;
  w = await pega('/admin/parceiros', ckA);
  const txtA = await w.text();
  confere('console: a lista de parceiros com o nome do programa', w.status === 200 && txtA.includes('Elo Zappy') && txtA.includes('Contábil Exata'));
  confere('console sem sessão: vai entrar', (await pega('/admin/parceiros')).status === 303);
  const formA = txtA.match(/name="form" value="([^"]+)"/)?.[1];
  w = await posta('/admin/parceiros', { form: formA, nome: 'Consultoria Sul', documento: '390.533.447-05', tipo: 'consultor', chave_pix: '39053344705' }, ckA);
  const novaId = (w.headers.get('location') ?? '').match(/parceiros\/([0-9a-f-]{36})/)?.[1];
  confere('console cadastra o parceiro', w.status === 303 && !!novaId, `${w.status}`);
  w = await posta(`/admin/parceiros/${novaId}/painel`, { form: formA }, ckA);
  confere('console gera o link do painel (mostra uma vez)', w.status === 200 && /\/parceiro\/[A-Za-z0-9_-]{43}/.test(await w.text()));
  w = await posta(`/admin/parceiros/${novaId}/vincular`, { form: formA, casa: caio }, ckA);
  confere('console vincula a empresa', w.status === 303 && (await consulta('SELECT parceiro_id FROM casa WHERE id = $1', [caio])).rows[0].parceiro_id === novaId);
  await consulta('DELETE FROM parceiro WHERE id = $1', [novaId]);
  await consulta('DELETE FROM admin_usuario WHERE email = $1', [ADMIN]);
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  if (filho) filho.kill();
  for (const c of casas) {
    await consulta('DELETE FROM pagamento WHERE casa_id = $1', [c]).catch(() => {});
    await consulta('DELETE FROM casa WHERE id = $1', [c]).catch((e) => console.log('limpeza:', e.message));
  }
  await consulta('DELETE FROM escritorio WHERE documento = ANY($1)', [DOCS]).catch(() => {});
  await consulta('DELETE FROM parceiro WHERE documento = ANY($1)', [DOCS]).catch(() => {});
  await consulta(`DELETE FROM evento_cobranca WHERE id LIKE 'evt_teste_parc_%'`).catch(() => {});
  await falsa.fecha();
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
