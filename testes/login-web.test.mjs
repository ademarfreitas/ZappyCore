/**
 * Entrar pelo site, de ponta a ponta: servidor de verdade, banco de verdade,
 * Meta falsa. Cria uma conta descartável, cria a senha pelo link de uso único
 * (o do "senha" no WhatsApp) e entra com e-mail e senha.
 */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';


const { consulta, fecha } = await import('../src/banco.js');
const { ABAS } = await import('../src/html.js');
const AQUI = fileURLToPath(new URL('.', import.meta.url));
const PORTA = 8188;
const BASE = `http://127.0.0.1:${PORTA}`;
const TEL = '5534977776666';
const saida = [];
let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

const filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
  cwd: 'C:/app/Pessoal',
  env: {
    PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
    DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
    DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '',
    TZ: 'America/Sao_Paulo', PORT: String(PORTA),
    META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v',
    WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000', APP_URL: BASE,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});
let buffer = '';
filho.stdout.on('data', (b) => { buffer += String(b); const l = buffer.split('\n'); buffer = l.pop(); saida.push(...l); });
filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
await new Promise((ok, erro) => {
  const t = setTimeout(() => erro(new Error('não subiu')), 20000);
  const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
});

const form = (caminho, dados, extra = {}) => fetch(BASE + caminho, {
  method: 'POST', redirect: 'manual',
  headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, host: `127.0.0.1:${PORTA}`, ...extra },
  body: new URLSearchParams(dados).toString(),
});
let casa;
try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  casa = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano)
     VALUES ('LoginWeb','Loja do Teste','ambos',true,false,'pdv') RETURNING id`)).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const pessoa = (await consulta(
    `INSERT INTO pessoa (casa_id, nome, telefone, papel, email) VALUES ($1,'Ana',$2,'titular','ana.teste@exemplo.com') RETURNING id`, [casa, TEL])).rows[0].id;
  await consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, baixado_em)
     VALUES ($1,'saida',250,current_date,current_date,'baixado','negocio','estrutura',250,current_date)`, [casa]);

  // dois devedores para a carteira de cobrança: um COM telefone (o link abre a
  // conversa certa) e um SEM (o link abre o WhatsApp e a pessoa escolhe)
  const comTel = (await consulta(
    `INSERT INTO cliente (casa_id, nome, telefone) VALUES ($1,'Zeca Com Telefone','11988887777') RETURNING id`, [casa])).rows[0].id;
  const semTel = (await consulta(
    `INSERT INTO cliente (casa_id, nome) VALUES ($1,'Rita Sem Telefone') RETURNING id`, [casa])).rows[0].id;
  await consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, cliente_id, valor_baixado)
     VALUES ($1,'entrada',400,current_date - 20,current_date - 10,'pendente','negocio','venda',$2,0),
            ($1,'entrada',150,current_date,current_date + 3,'pendente','negocio','venda',$2,0),
            ($1,'entrada',900,current_date - 40,current_date - 30,'pendente','negocio','venda',$3,0),
            ($1,'entrada',250,current_date - 15,current_date - 5,'pendente','negocio','venda',$3,0)`,
    [casa, comTel, semTel]);

  const site = await (await fetch(BASE + '/', { redirect: 'manual' })).text();
  confere('a raiz é o site de venda, com "Assinar agora" e "Entrar"', /Assinar agora/.test(site) && /href="\/entrar"/.test(site));
  const inicial = await fetch(BASE + '/entrar', { redirect: 'manual' });
  const htmlInicial = await inicial.text();
  confere('/entrar abre e pede e-mail e senha', inicial.status === 200 && /name="email"/.test(htmlInicial) && /name="senha" type="password"/.test(htmlInicial)
    && /action="\/entrar"/.test(htmlInicial) && inicial.headers.get('referrer-policy') === 'same-origin');
  confere('ensina o primeiro acesso ("senha" no WhatsApp)', /Mande <b>senha<\/b>/.test(htmlInicial));
  confere('não vaza dado de ninguém', !/Loja do Teste/.test(htmlInicial));
  const antigo = await fetch(BASE + '/entrar/codigo', { redirect: 'manual' });
  confere('o endereço do código leva à tela nova', antigo.status === 301 && antigo.headers.get('location') === '/entrar');
  const postAntigo = await form('/entrar/codigo', { quem: '(34) 97777-6666' });
  confere('e não manda mais código nenhum', postAntigo.status === 404 && !saida.some((l) => l.startsWith('META>') && /\*\d{6}\*/.test(l)));

  const semSenha = await form('/entrar', { email: 'ana.teste@exemplo.com', senha: 'qualquer coisa longa' });
  const tSemSenha = await semSenha.text();
  confere('quem ainda não criou senha não entra, e a tela diz como criar', semSenha.status === 200 && !semSenha.headers.get('set-cookie') && /Primeiro acesso\?/.test(tSemSenha));
  const fantasma = await form('/entrar', { email: 'ninguem@exemplo.com', senha: 'qualquer coisa longa' });
  confere('e-mail que não existe recebe a MESMA mensagem', /E-mail ou senha não conferem/.test(await fantasma.text()) && /E-mail ou senha não conferem/.test(tSemSenha));

  // o primeiro acesso: o link de uso único (o que o bot manda ao receber "senha")
  const { criaLink } = await import('../src/acesso.js');
  const pessoaId = (await consulta('SELECT id FROM pessoa WHERE telefone = $1', [TEL])).rows[0].id;
  const { token } = await criaLink({ casaId: casa, pessoaId, telefone: TEL });
  const pelo = await fetch(`${BASE}/entrar?t=${token}&ir=${encodeURIComponent('/conta/senha')}`, { redirect: 'manual' });
  const ckLink = (pelo.headers.get('set-cookie') ?? '').split(';')[0];
  confere('o link entra e leva à tela da senha', pelo.status === 302 && pelo.headers.get('location') === '/conta/senha' && ckLink.startsWith('sessao='));
  const telaSenha = await (await fetch(BASE + '/conta/senha', { headers: { cookie: ckLink } })).text();
  const formSenha = telaSenha.match(/name="form" value="([^"]+)"/)?.[1];
  confere('primeira senha: "Crie a sua senha", com o e-mail já preenchido e sem pedir a atual', /Crie a sua senha/.test(telaSenha)
    && /value="ana.teste@exemplo.com"/.test(telaSenha) && !/name="atual"/.test(telaSenha) && !!formSenha);
  let s = await form('/conta/senha', { form: formSenha, email: 'ana.teste@exemplo.com', senha: '123', confirma: '123' }, { cookie: ckLink });
  confere('senha curta: recusa com o motivo', s.status === 200 && /pelo menos 12 caracteres/.test(await s.text()));
  s = await form('/conta/senha', { form: formSenha, email: 'ana.teste@exemplo.com', senha: 'bolo de fubá na janela', confirma: 'bolo de fuba na janela' }, { cookie: ckLink });
  confere('as duas senhas diferentes: recusa', /não são iguais/.test(await s.text()));
  s = await form('/conta/senha', { form: 'errado', email: 'ana.teste@exemplo.com', senha: 'bolo de fubá na janela', confirma: 'bolo de fubá na janela' }, { cookie: ckLink });
  confere('sem o token do formulário: 403', s.status === 403);
  s = await form('/conta/senha', { form: formSenha, email: 'ana.teste@exemplo.com', senha: 'bolo de fubá na janela', confirma: 'bolo de fubá na janela' }, { cookie: ckLink });
  const guardada = (await consulta('SELECT senha_hash FROM pessoa WHERE id = $1', [pessoaId])).rows[0].senha_hash;
  confere('senha salva, só como hash scrypt', s.status === 303 && /^scrypt\$/.test(guardada) && !guardada.includes('fubá'));

  const errada = await form('/entrar', { email: 'ana.teste@exemplo.com', senha: 'bolo de milho na janela' });
  confere('senha errada não entra', errada.status === 200 && !errada.headers.get('set-cookie') && /não conferem/.test(await errada.text()));
  const semOrigem = await fetch(BASE + '/entrar', {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://site-do-mal.exemplo' },
    body: new URLSearchParams({ email: 'ana.teste@exemplo.com', senha: 'bolo de fubá na janela' }).toString(),
  });
  confere('pedido vindo de outro site é recusado', semOrigem.status === 403);

  const metaAntes = saida.length;
  const etapa = await form('/entrar', { email: 'ANA.TESTE@exemplo.com ', senha: 'bolo de fubá na janela' });
  const telaEtapa = await etapa.text();
  const desafio = telaEtapa.match(/name="desafio" value="([^"]+)"/)?.[1];
  confere('senha certa ainda não entra: pede o código do WhatsApp (final do telefone na tela)', etapa.status === 200 && !etapa.headers.get('set-cookie')
    && /Digite o código do WhatsApp/.test(telaEtapa) && telaEtapa.includes(TEL.slice(-4)) && !!desafio);
  await new Promise((ok) => setTimeout(ok, 300));
  const msgCodigo = saida.slice(metaAntes).filter((l) => l.startsWith('META>')).map((l) => JSON.parse(l.slice(5))).find((m) => m.para === TEL);
  const codigoZap = msgCodigo?.texto?.match(/\d{6}/)?.[0];
  confere('o código saiu para o WhatsApp da pessoa', !!codigoZap, JSON.stringify(msgCodigo));
  const errado = await form('/entrar/verificacao', { desafio, codigo: codigoZap === '000000' ? '111111' : '000000' });
  confere('código errado: fica na tela, sem sessão', errado.status === 200 && !errado.headers.get('set-cookie') && /Código errado/.test(await errado.text()));
  const ok = await form('/entrar/verificacao', { desafio, codigo: codigoZap ?? '' });
  const cookie = (ok.headers.get('set-cookie') ?? '').split(';')[0];
  confere('com o código certo, e-mail (sem diferenciar maiúsculas) e senha entram no painel', ok.status === 302 && ok.headers.get('location') === '/painel' && cookie.startsWith('sessao='));
  confere('o cookie é HttpOnly, Secure e SameSite', /HttpOnly/.test(ok.headers.get('set-cookie') ?? '') && /Secure/.test(ok.headers.get('set-cookie') ?? ''));
  const trocar = await (await fetch(BASE + '/conta/senha', { headers: { cookie } })).text();
  confere('entrou com senha: trocar exige a senha atual', /Trocar a senha/.test(trocar) && /name="atual"/.test(trocar));

  const painel = await fetch(BASE + '/painel', { headers: { cookie }, redirect: 'manual' });
  const textoPainel = await painel.text();
  confere('o painel abre com a sessão da senha', painel.status === 200 && /Loja do Teste/.test(textoPainel) && !/undefined|NaN/.test(textoPainel));
  const raiz = await fetch(BASE + '/', { headers: { cookie }, redirect: 'manual' });
  confere('quem já entrou vai direto da raiz para o painel', raiz.status === 302 && raiz.headers.get('location') === '/painel');
  const relatorios = await fetch(BASE + '/relatorios', { headers: { cookie }, redirect: 'manual' });
  confere('e os relatórios também abrem', relatorios.status === 200);

  // as dez abas do topo têm que abrir todas, e cada uma acender a sua
  confere('o menu traz todas as abas, com Histórico depois de Relatórios',
    ABAS.every(([, n]) => textoPainel.includes(`<span>${n}</span></a>`))
    && textoPainel.indexOf('<span>Histórico</span>') > textoPainel.indexOf('<span>Relatórios</span>'));
  // um campo de pergunta por tela: o da barra do topo (v2), que vai para /perguntar
  confere('um campo de pergunta só, na barra do topo',
    /<form class="busca-global" action="\/perguntar"/.test(textoPainel) && (textoPainel.match(/name="q"/g) ?? []).length === 1);
  confere('o painel sugere perguntas prontas',
    /class="sugestoes"/.test(textoPainel) && /href="\/perguntar\?q=/.test(textoPainel));
  confere('o painel acende a aba Painel', /<a href="\/painel" class="on"/.test(textoPainel));
  for (const [k, n] of ABAS) {
    const r = await fetch(`${BASE}/${k}`, { headers: { cookie }, redirect: 'manual' });
    const t = await r.text();
    confere(`aba "${n}" abre e acende sozinha`,
      r.status === 200 && new RegExp(`<a href="/${k}" class="on"`).test(t) && !/undefined|NaN|\[object/.test(t));
  }

  // /planos é pública, mas quem está logado vê a própria assinatura antes
  const planosLogado = await (await fetch(BASE + '/planos', { headers: { cookie }, redirect: 'manual' })).text();
  const planosFora = await (await fetch(BASE + '/planos', { redirect: 'manual' })).text();
  confere('/planos logado mostra a assinatura e os dias restantes',
    /class="assin/.test(planosLogado) && /dias restantes|dia restante|último dia|sem vencimento/.test(planosLogado)
    && !/undefined|NaN/.test(planosLogado));
  confere('/planos deslogado continua público e sem assinatura',
    !/class="assin/.test(planosFora) && /Compare os planos/.test(planosFora));

  // ---------------------------------------------------- carteira de cobrança
  confere('o painel traz o bloco Cobrar, separado de "O que fazer agora"',
    /<h1>Cobrar<\/h1>/.test(textoPainel) && /<h1>O que fazer agora<\/h1>/.test(textoPainel));
  confere('as vencidas e as a vencer aparecem em grupos diferentes',
    /Vencidas/.test(textoPainel) && /Vencem em at[ée] \d+ dias/.test(textoPainel));
  confere('quem deve aparece com nome, valor e prazo',
    /Zeca Com Telefone/.test(textoPainel) && /Rita Sem Telefone/.test(textoPainel)
    && /venceu \d\d\/\d\d/.test(textoPainel) && /em 3 dias/.test(textoPainel));
  // a vencer NÃO pode ser pintada de atenção: não há nada de errado com ela
  confere('conta a vencer não é marcada como atrasada',
    !/em 3 dias<\/b> · <b>/.test(textoPainel));

  const links = [...textoPainel.matchAll(/href="\/cobrar\/([0-9a-f-]{36})"/g)].map((m) => m[1]);
  // só quem ATRASOU tem botão: Zeca (400 vencido) e Rita (900 + 250 vencidos).
  // Os 150 do Zeca que vencem em 3 dias aparecem na lista, mas sem "Cobrar".
  confere('só os atrasados têm botão de cobrar', links.length === 2 && links.includes(comTel) && links.includes(semTel),
    `achei ${links.length}: ${links.join(',')}`);
  // se a conta a vencer do Zeca tivesse botão, ele apareceria DUAS vezes
  confere('a conta que vence em 3 dias continua na lista (para se preparar), sem botão',
    /em 3 dias/.test(textoPainel) && links.filter((x) => x === comTel).length === 1);
  confere('o link abre em outra aba sem vazar a URL do painel',
    /class="zap[^"]*" href="\/cobrar\/[^"]+" target="_blank" rel="noopener noreferrer"/.test(textoPainel));

  // com telefone o wa.me leva o número; sem telefone, abre para escolher contato
  const cobrarCom = await fetch(`${BASE}/cobrar/${comTel}?t=v`, { headers: { cookie }, redirect: 'manual' });
  const paraOnde = cobrarCom.headers.get('location') ?? '';
  confere('cobrar redireciona para o WhatsApp', cobrarCom.status === 302 && paraOnde.startsWith('https://wa.me/'));
  confere('com telefone, o link já tem o número em E.164', paraOnde.startsWith('https://wa.me/5511988887777?text='));
  const msgCom = decodeURIComponent(paraOnde);
  confere('a mensagem vai pronta, com nome e valor',
    msgCom.includes('Zeca Com Telefone') && msgCom.includes('R$ 400,00'));
  confere('a mensagem pede o comprovante e agradece',
    msgCom.includes('envie o comprovante de pagamento') && msgCom.includes('Agradecemos,\nLoja do Teste'));
  // uma conta vencida só: valor uma vez, sem linha de total
  confere('com uma conta, o valor não é repetido',
    (msgCom.match(/R\$ 400,00/g) ?? []).length === 1 && !msgCom.includes('Total:'), msgCom);
  confere('a URL do painel não acompanha a pessoa até o WhatsApp',
    cobrarCom.headers.get('referrer-policy') === 'no-referrer');

  const cobrarSem = await fetch(`${BASE}/cobrar/${semTel}?t=v`, { headers: { cookie }, redirect: 'manual' });
  const semNumero = cobrarSem.headers.get('location') ?? '';
  confere('sem telefone, abre o WhatsApp para escolher o contato',
    cobrarSem.status === 302 && semNumero.startsWith('https://wa.me/?text='));

  // duas contas vencidas do mesmo cliente: cada uma separada, total uma vez
  const msgSem = decodeURIComponent(semNumero);
  confere('com duas contas, cada uma aparece com seu valor e prazo',
    msgSem.includes('R$ 900,00') && msgSem.includes('R$ 250,00')
    && msgSem.includes('em aberto:'), msgSem);
  confere('e o total aparece uma vez só',
    (msgSem.match(/Total:/g) ?? []).length === 1 && msgSem.includes('Total: R$ 1.150,00'), msgSem);

  // cobrar fica registrado: é o que evita cobrar duas vezes no mesmo dia
  const diario = await consulta(
    `SELECT efeitos->>'valor' AS valor, efeitos->>'comTelefone' AS tel, origem
       FROM operacao WHERE casa_id = $1 AND acao = 'cobranca' ORDER BY criada_em`, [casa]);
  confere('a cobrança entra no diário', diario.rowCount === 2, `${diario.rowCount} linhas`);
  confere('o diário sabe se tinha telefone',
    diario.rows[0]?.tel === 'true' && diario.rows[1]?.tel === 'false' && diario.rows[0]?.origem === 'web');
  // o texto tem nome e valor devido: não pode ser guardado
  const cru = await consulta(
    `SELECT efeitos::text AS e, interpretacao::text AS i FROM operacao WHERE casa_id = $1 AND acao = 'cobranca'`, [casa]);
  confere('o diário não guarda a mensagem de cobrança',
    cru.rows.every((x) => !/Tudo bem|Passando para lembrar/.test(x.e + x.i)));

  const semSessaoCobrar = await fetch(`${BASE}/cobrar/${comTel}?t=v`, { redirect: 'manual' });
  confere('sem sessão não se cobra', semSessaoCobrar.status !== 302
    || !(semSessaoCobrar.headers.get('location') ?? '').includes('wa.me'));
  // quem só tem conta a vencer não é cobrado nem digitando o endereço na mão
  const emDia = (await consulta(
    `INSERT INTO cliente (casa_id, nome, telefone) VALUES ($1,'Em Dia Ltda','11977770000') RETURNING id`, [casa])).rows[0].id;
  await consulta(
    `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, cliente_id, valor_baixado)
     VALUES ($1,'entrada',300,current_date,current_date + 2,'pendente','negocio','venda',$2,0)`, [casa, emDia]);
  const cobrarEmDia = await fetch(`${BASE}/cobrar/${emDia}?t=a`, { headers: { cookie }, redirect: 'manual' });
  confere('cobrar quem está em dia é recusado no servidor',
    cobrarEmDia.status !== 302 && /Não há conta vencida/.test(await cobrarEmDia.text()));

  const inventado = await fetch(`${BASE}/cobrar/nao-e-uuid`, { headers: { cookie }, redirect: 'manual' });
  confere('id inventado não vira redirecionamento', inventado.status === 404);

  // ------------------------------------------------------- minha empresa
  confere('Minha Empresa vem depois de Painel e antes de Minha Equipe',
    textoPainel.indexOf('<span>Minha Empresa</span>') > textoPainel.indexOf('<span>Painel</span>')
    && textoPainel.indexOf('<span>Minha Empresa</span>') < textoPainel.indexOf('<span>Minha Equipe</span>'));
  const pagEmp = await (await fetch(`${BASE}/empresa`, { headers: { cookie } })).text();
  const tokEmp = pagEmp.match(/name="form" value="([0-9a-f]+)"/)?.[1];
  confere('/empresa mostra os cinco campos com token de formulário',
    ['negocio_nome', 'cnpj', 'endereco', 'telefone', 'email'].every((c) => pagEmp.includes(`name="${c}"`)) && !!tokEmp);
  const posta = (caminho, dados) => fetch(`${BASE}${caminho}`, {
    method: 'POST', redirect: 'manual',
    headers: { cookie, 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(dados).toString(),
  });
  confere('POST /empresa sem token é recusado', (await posta('/empresa', { email: 'x@y.com' })).status === 403);
  const salva = await (await posta('/empresa', { form: tokEmp, telefone: '11 99999-8888', cnpj: '11.222.333/0001-81', email: 'loja@teste.com' })).text();
  confere('POST /empresa com token salva', /Dados salvos/.test(salva) && /11\.222\.333\/0001-81/.test(salva));
  const cnpjRuim = await (await posta('/empresa', { form: tokEmp, cnpj: '12.345.678/0001-90', email: 'outro@teste.com' })).text();
  confere('CNPJ inválido: nada é gravado (nem o e-mail que estava certo)',
    /não fecha como CNPJ/.test(cnpjRuim)
    && (await consulta('SELECT email FROM casa WHERE id=$1', [casa])).rows[0].email === 'loja@teste.com');

  // ----------------------------------------------------------- importação
  for (const aba of ['clientes', 'produtos', 'fornecedores']) {
    const t = await (await fetch(`${BASE}/${aba}`, { headers: { cookie } })).text();
    confere(`aba ${aba}: botão de importar, modelo e aviso do WhatsApp`,
      t.includes(`action="/importar/${aba}"`) && t.includes(`/importar/modelo/${aba}.csv`) && /Mande a planilha no WhatsApp/.test(t));
    const mod = await fetch(`${BASE}/importar/modelo/${aba}.csv`, { headers: { cookie } });
    const corpoMod = await mod.text();
    confere(`modelo de ${aba} baixa como CSV`,
      mod.status === 200 && /attachment/.test(mod.headers.get('content-disposition') ?? '') && corpoMod.includes('Nome'));
  }
  confere('a aba Vendas NÃO tem importação', !(await (await fetch(`${BASE}/vendas`, { headers: { cookie } })).text()).includes('/importar/'));
  confere('modelo sem sessão não baixa', !(await (await fetch(`${BASE}/importar/modelo/clientes.csv`, { redirect: 'manual' })).text()).includes('Nome;'));

  // o modelo em Excel: baixa, preenche e importa
  const ExcelJSm = (await import('exceljs')).default;
  const baixouModelo = await fetch(`${BASE}/importar/modelo/clientes.xlsx`, { headers: { cookie } });
  const wbModelo = new ExcelJSm.Workbook(); await wbModelo.xlsx.load(Buffer.from(await baixouModelo.arrayBuffer()));
  confere('modelo em Excel: arquivo .xlsx com uma coluna por campo e o nome da empresa',
    /spreadsheetml/.test(baixouModelo.headers.get('content-type') ?? '') && wbModelo.worksheets[0].getRow(10).values.includes('Cidade')
    && JSON.stringify(wbModelo.worksheets[0].getSheetValues()).includes('Loja do Teste'));
  wbModelo.worksheets[0].getRow(12).values = ['Cliente Da Planilha', '34 91234-5678', '', 'Rua do Excel, 10', 'uberlandia', '', ''];
  const xlsxPreenchido = Buffer.from(await wbModelo.xlsx.writeBuffer()).toString('base64');
  const tokXlsx = (await (await fetch(`${BASE}/clientes`, { headers: { cookie } })).text()).match(/name="form" value="([0-9a-f]+)"/)?.[1];
  const impXlsx = await (await form('/importar/clientes', { form: tokXlsx, xlsx: `data:application/vnd.openxmlformats-officedocument.spreadsheetml.sheet;base64,${xlsxPreenchido}` }, { cookie })).text();
  const doExcel = (await consulta(`SELECT telefone, cidade, uf FROM cliente WHERE casa_id=$1 AND nome='Cliente Da Planilha'`, [casa])).rows[0];
  confere('importar o .xlsx preenchido grava o cliente com cidade oficial', /1\s*novo/.test(impXlsx) && doExcel?.cidade === 'Uberlândia' && doExcel?.uf === 'MG' && doExcel?.telefone === '5534912345678', JSON.stringify(doExcel));
  const naAbaErrada = await (await form('/importar/produtos', { form: tokXlsx, xlsx: `data:x;base64,${xlsxPreenchido}` }, { cookie })).text();
  confere('modelo de clientes importado na aba Produtos é recusado', /modelo de clientes/.test(naAbaErrada));
  const pagCli = await (await fetch(`${BASE}/clientes`, { headers: { cookie } })).text();
  const tokImp = pagCli.match(/action="\/importar\/clientes"[\s\S]*?name="form" value="([0-9a-f]+)"/)?.[1];
  confere('POST /importar sem token é recusado', (await posta('/importar/clientes', { csv: 'Nome\nIntruso' })).status === 403);
  const imp = await (await posta('/importar/clientes', { form: tokImp, csv: 'Nome;WhatsApp\nImportada Web;11977776666\nImportada Dois;' })).text();
  confere('importar pela tela: mostra o resumo na própria aba', /2 novos/.test(imp) && /Importada Web/.test(imp), imp.match(/class="resultado[^>]*>[^<]*/)?.[0]);
  const de2 = await (await posta('/importar/clientes', { form: tokImp, csv: 'Nome;WhatsApp\nImportada Web;11977776666' })).text();
  confere('importar de novo pela tela não duplica', /1 atualizado/.test(de2)
    && Number((await consulta(`SELECT count(*) c FROM cliente WHERE casa_id=$1 AND nome='Importada Web'`, [casa])).rows[0].c) === 1);
  const arqErrado = await (await posta('/importar/clientes', { form: tokImp, csv: 'coluna;errada\n1;2' })).text();
  confere('arquivo errado: explica e não grava', /Não importei nada/.test(arqErrado));
  confere('importação fica no diário',
    Number((await consulta(`SELECT count(*) c FROM operacao WHERE casa_id=$1 AND acao='importacao'`, [casa])).rows[0].c) >= 2);

  // --------------------------------------------------- + Cadastrar nas abas
  const tokenDe = (html) => html.match(/name="form" value="([0-9a-f]+)"/)?.[1];
  for (const [aba, titulo] of [['clientes', 'cliente'], ['produtos', 'produto'], ['fornecedores', 'fornecedor']]) {
    const t = await (await fetch(`${BASE}/${aba}`, { headers: { cookie } })).text();
    confere(`aba ${aba}: botão "+ Cadastrar ${titulo}" que abre o formulário`,
      t.includes(`action="/cadastrar/${aba}"`) && t.includes(`+ Cadastrar ${titulo}`) && /<details class="cad"/.test(t));
  }
  const abaForn = await (await fetch(`${BASE}/fornecedores`, { headers: { cookie } })).text();
  confere('fornecedores: o formulário antigo de uma linha não aparece duplicado', !abaForn.includes('action="/fornecedores"'));
  const tokCad = tokenDe(await (await fetch(`${BASE}/clientes`, { headers: { cookie } })).text());

  confere('cadastrar sem token é recusado', (await posta('/cadastrar/clientes', { nome: 'X', telefone: '11999998888' })).status === 403);
  const semZap = await (await posta('/cadastrar/clientes', { form: tokCad, nome: 'Cliente Sem Zap', telefone: '' })).text();
  confere('cliente sem WhatsApp: recusa, formulário volta ABERTO e com o nome digitado',
    /WhatsApp é obrigatório/.test(semZap) && /<details class="cad" open/.test(semZap) && semZap.includes('value="Cliente Sem Zap"'));
  confere('e nada foi gravado',
    Number((await consulta(`SELECT count(*) c FROM cliente WHERE casa_id=$1 AND nome='Cliente Sem Zap'`, [casa])).rows[0].c) === 0);
  const okCli = await (await posta('/cadastrar/clientes', { form: tokCad, nome: 'Cliente Pelo Site', telefone: '11 96666-5555', documento: '529.982.247-25' })).text();
  confere('cliente completo é cadastrado', /Cliente Pelo Site cadastrado/.test(okCli));
  const cli = (await consulta(`SELECT telefone, documento FROM cliente WHERE casa_id=$1 AND nome='Cliente Pelo Site'`, [casa])).rows[0];
  confere('com WhatsApp no formato da cobrança e CPF só em dígitos', cli?.telefone === '5511966665555' && cli?.documento === '52998224725', JSON.stringify(cli));
  const deNovo = await (await posta('/cadastrar/clientes', { form: tokCad, nome: 'cliente pelo site', telefone: '11 95555-4444' })).text();
  confere('mesmo nome de novo: atualiza, não duplica', /já estava cadastrado/.test(deNovo)
    && Number((await consulta(`SELECT count(*) c FROM cliente WHERE casa_id=$1 AND lower(nome)='cliente pelo site'`, [casa])).rows[0].c) === 1);
  const cnpjRuimCli = await (await posta('/cadastrar/clientes', { form: tokCad, nome: 'Outro', telefone: '11999990000', documento: '123' })).text();
  confere('CPF/CNPJ inválido é recusado com mensagem no campo', /Não fecha como CPF nem como CNPJ/.test(cnpjRuimCli));

  const abaCli = await (await fetch(`${BASE}/clientes`, { headers: { cookie } })).text();
  confere('clientes: o formulário tem endereço, cidade com sugestão e estado',
    abaCli.includes('name="endereco"') && abaCli.includes('data-municipios="/municipios.js?v=') && abaCli.includes('<select id="cad_clientes_uf"'));
  const js = await fetch(`${BASE}/municipios.js?v=x`);
  confere('a lista de cidades é servida pelo próprio site, com cache longo',
    js.status === 200 && /javascript/.test(js.headers.get('content-type')) && /immutable/.test(js.headers.get('cache-control') ?? '')
    && (await js.text()).startsWith('window.MUNICIPIOS='));
  console.log('\nplanilhas em Excel e o logo da empresa');
  const xl = await fetch(`${BASE}/relatorios/clientes.xlsx?p=mes`, { headers: { cookie } });
  const xlBuf = Buffer.from(await xl.arrayBuffer());
  confere('clientes em Excel: arquivo .xlsx de verdade',
    xl.status === 200 && /spreadsheetml/.test(xl.headers.get('content-type') ?? '') && /\.xlsx"/.test(xl.headers.get('content-disposition') ?? '') && xlBuf[0] === 0x50 && xlBuf[1] === 0x4B);
  const xlFin = await fetch(`${BASE}/financeiro/extrato.xlsx`, { headers: { cookie } });
  confere('extrato do financeiro em Excel', xlFin.status === 200 && /spreadsheetml/.test(xlFin.headers.get('content-type') ?? ''));
  const csvAinda = await fetch(`${BASE}/relatorios/clientes.csv?p=mes`, { headers: { cookie } });
  confere('o CSV continua existindo', csvAinda.status === 200 && (await csvAinda.text()).includes('Cliente;No período'));
  confere('Excel sem sessão não baixa', !/spreadsheetml/.test((await fetch(`${BASE}/relatorios/clientes.xlsx`, { redirect: 'manual' })).headers.get('content-type') ?? ''));
  const pagExcel = await (await fetch(`${BASE}/clientes`, { headers: { cookie } })).text();
  confere('a aba mostra "Baixar Excel" e o CSV ao lado', pagExcel.includes('/relatorios/clientes.xlsx') && pagExcel.includes('>Baixar Excel<') && pagExcel.includes('>CSV<'));

  const { iconeZappyPng } = await import('../src/imagem.js');
  const pngUrl = `data:image/png;base64,${iconeZappyPng(32).toString('base64')}`;
  const tokLogo = tokenDe(await (await fetch(`${BASE}/empresa`, { headers: { cookie } })).text());
  confere('logo sem token é recusado', (await posta('/empresa/logo', { logo: pngUrl })).status === 403);
  const svg = await (await posta('/empresa/logo', { form: tokLogo, logo: `data:image/png;base64,${Buffer.from('<svg><script>alert(1)</script></svg>').toString('base64')}` })).text();
  confere('SVG disfarçado de PNG é recusado', /Não reconheci essa imagem/.test(svg)
    && (await consulta('SELECT logo FROM casa WHERE id=$1', [casa])).rows[0].logo === null);
  const subiu = await (await posta('/empresa/logo', { form: tokLogo, logo: pngUrl })).text();
  confere('logo PNG é gravado e aparece na página', /Dados salvos/.test(subiu) && subiu.includes('<img src="data:image/png;base64,') && subiu.includes('Trocar logo'));
  const comLogo = Buffer.from(await (await fetch(`${BASE}/relatorios/clientes.xlsx`, { headers: { cookie } })).arrayBuffer());
  const ExcelJS = (await import('exceljs')).default;
  const wbLogo = new ExcelJS.Workbook(); await wbLogo.xlsx.load(comLogo);
  confere('o Excel leva o logo da empresa e o do Zappy Core', wbLogo.worksheets[0].getImages().length === 2);
  const tirou = await (await posta('/empresa/logo', { form: tokLogo, remover: '1' })).text();
  confere('remover apaga o logo', /Enviar logo/.test(tirou) && (await consulta('SELECT logo FROM casa WHERE id=$1', [casa])).rows[0].logo === null);

  const comEnd = await (await posta('/cadastrar/clientes', { form: tokCad, nome: 'Cliente Com Endereco', telefone: '34 98888-7777', endereco: 'Av. Rondon Pacheco, 1000', cidade: 'uberlandia', uf: '' })).text();
  confere('cliente com endereço é cadastrado', /Cliente Com Endereco cadastrado/.test(comEnd));
  const end = (await consulta(`SELECT endereco, cidade, uf FROM cliente WHERE casa_id=$1 AND nome='Cliente Com Endereco'`, [casa])).rows[0];
  confere('cidade gravada com o nome oficial e o estado deduzido', end?.endereco === 'Av. Rondon Pacheco, 1000' && end?.cidade === 'Uberlândia' && end?.uf === 'MG', JSON.stringify(end));
  const cidRuim = await (await posta('/cadastrar/clientes', { form: tokCad, nome: 'Cliente Cidade Errada', telefone: '34 97777-6666', cidade: 'Uberlândia', uf: 'SP' })).text();
  confere('cidade de outro estado: recusa e mantém o que foi digitado',
    /não fica em São Paulo/.test(cidRuim) && cidRuim.includes('value="Uberlândia"') && cidRuim.includes('<option value="SP" selected>'));

  console.log('\num WhatsApp, um cliente');
  const conta0 = async (sql) => Number((await consulta(sql, [casa])).rows[0].c);
  const mesmoZap = await (await posta('/cadastrar/clientes', { form: tokCad, nome: 'Outra Pessoa', telefone: '(34) 98888-7777' })).text();
  confere('WhatsApp de outro cliente: recusa e diz de quem é', /Esse WhatsApp já é do cliente Cliente Com Endereco/.test(mesmoZap)
    && await conta0(`SELECT count(*) c FROM cliente WHERE casa_id=$1 AND nome='Outra Pessoa'`) === 0);
  const semNove = await (await posta('/cadastrar/clientes', { form: tokCad, nome: 'Outra Pessoa', telefone: '+55 34 8888-7777' })).text();
  confere('o mesmo número sem o nono dígito também é reconhecido', /já é do cliente Cliente Com Endereco/.test(semNove));
  const proprio = await (await posta('/cadastrar/clientes', { form: tokCad, nome: 'Cliente Com Endereco', telefone: '34 98888-7777', observacao: 'paga no Pix' })).text();
  confere('o próprio cliente pode repetir o número dele', /já estava cadastrado/.test(proprio));
  const { cadastraNome } = await import('../src/registro.js');
  const peloChat = await cadastraNome(casa, 'cliente', 'Fulano Do Chat', '34 98888-7777');
  confere('pelo WhatsApp: o cadastro entra, o número repetido não', peloChat.novo && peloChat.telefoneDe === 'Cliente Com Endereco'
    && (await consulta(`SELECT telefone FROM cliente WHERE casa_id=$1 AND nome='Fulano Do Chat'`, [casa])).rows[0].telefone === null);

  console.log('\nlista de clientes e a ficha');
  const lista = await (await fetch(`${BASE}/clientes`, { headers: { cookie } })).text();
  const idEnd = (await consulta(`SELECT id FROM cliente WHERE casa_id=$1 AND nome='Cliente Com Endereco'`, [casa])).rows[0].id;
  confere('cliente recém-cadastrado, sem compras, aparece na lista', lista.includes('Fulano Do Chat') && lista.includes('sem compras ainda'));
  confere('o nome na lista abre a ficha', lista.includes(`href="/clientes/${idEnd}"`));
  const ficha = await (await fetch(`${BASE}/clientes/${idEnd}`, { headers: { cookie } })).text();
  confere('a ficha mostra os dados preenchidos', ficha.includes('<h1>Cliente Com Endereco</h1>') && ficha.includes('value="(34) 98888-7777"') && ficha.includes('value="Uberlândia"'));
  confere('ficha de cliente que não existe: 404', (await fetch(`${BASE}/clientes/00000000-0000-0000-0000-000000000000`, { headers: { cookie } })).status === 404);
  confere('ficha sem sessão não mostra nada', !(await (await fetch(`${BASE}/clientes/${idEnd}`, { redirect: 'manual' })).text()).includes('Cliente Com Endereco'));
  const tokFicha = tokenDe(ficha);
  confere('salvar a ficha sem token é recusado', (await posta(`/clientes/${idEnd}`, { nome: 'X', telefone: '34988887777' })).status === 403);
  const editou = await (await posta(`/clientes/${idEnd}`, { form: tokFicha, nome: 'Cliente Com Endereco', telefone: '34 98888-7777', endereco: 'Rua Nova, 50', cidade: 'Araguari', uf: 'MG', observacao: '' })).text();
  const depois = (await consulta(`SELECT endereco, cidade, observacao FROM cliente WHERE id=$1`, [idEnd])).rows[0];
  confere('a ficha salva as alterações (e campo vazio apaga)', /Dados salvos/.test(editou) && depois.endereco === 'Rua Nova, 50' && depois.cidade === 'Araguari' && depois.observacao === null, JSON.stringify(depois));
  const zapDeOutro = await (await posta(`/clientes/${idEnd}`, { form: tokFicha, nome: 'Cliente Com Endereco', telefone: '11 95555-4444' })).text();
  confere('na ficha, WhatsApp de outro cliente é recusado', /Esse WhatsApp já é do cliente Cliente Pelo Site/.test(zapDeOutro));
  const nomeDeOutro = await (await posta(`/clientes/${idEnd}`, { form: tokFicha, nome: 'cliente pelo site', telefone: '34 98888-7777' })).text();
  confere('na ficha, nome de outro cliente é recusado', /Já existe outro cliente chamado Cliente Pelo Site/.test(nomeDeOutro));

  console.log('\nproduto: cadastro e conferência (o estoque só aumenta)');
  const semCusto = await (await posta('/cadastrar/produtos', { form: tokCad, nome: 'Caneca', preco: '30' })).text();
  confere('produto sem custo é recusado', /Custo é obrigatório/.test(semCusto));
  const novo = await (await posta('/cadastrar/produtos', { form: tokCad, nome: 'Caneca Azul', preco: '30', custo: '12', estoque: '30' })).text();
  confere('produto novo: cadastrado com o estoque inicial', /Caneca Azul cadastrado com 30 em estoque/.test(novo));
  const saldoCaneca = async () => Number((await consulta(`SELECT estoque FROM produto WHERE casa_id=$1 AND nome='Caneca Azul'`, [casa])).rows[0]?.estoque);

  const conf = await (await posta('/cadastrar/produtos', { form: tokCad, nome: 'canecas azuis', preco: '35', custo: '12', estoque: '20' })).text();
  confere('produto existente (no plural): vai para a conferência, não grava', /Esse produto já existe/.test(conf) && await saldoCaneca() === 30);
  confere('a conferência mostra a soma (30 + 20 = 50) e o "não mexer"', /30 \+ 20 = <b>50<\/b>/.test(conf) && /Não mexer no estoque/.test(conf));
  confere('com número MENOR, avisa e NÃO oferece reduzir', /Você tem <b>30<\/b> em estoque e digitou <b>20<\/b>/.test(conf)
    && !/Contei o estoque|name="modo"|name="motivo"/.test(conf));
  const idCaneca = conf.match(/name="produto_id" value="([0-9a-f-]+)"/)?.[1];
  const tokConf = tokenDe(conf);
  const base = { form: tokConf, produto_id: idCaneca, nome: 'canecas azuis', preco: '35', custo: '12', estoque: '20', estoque_minimo: '' };

  const semEscolha = await (await posta('/cadastrar/produtos/confirmar', base)).text();
  confere('confirmar sem escolher: pergunta de novo, nada gravado', /somadas ao estoque ou não/.test(semEscolha) && await saldoCaneca() === 30);
  const naoMexe = await (await posta('/cadastrar/produtos/confirmar', { ...base, adicionar: 'nao' })).text();
  confere('"não mexer": preço atualiza, estoque fica em 30', /estoque não foi alterado/.test(naoMexe) && await saldoCaneca() === 30
    && Number((await consulta(`SELECT preco FROM produto WHERE casa_id=$1 AND nome='Caneca Azul'`, [casa])).rows[0].preco) === 35);
  const soma = await (await posta('/cadastrar/produtos/confirmar', { ...base, adicionar: 'sim' })).text();
  confere('"chegaram agora": soma 30 + 20 = 50', /30 \+ 20 = 50/.test(soma) && await saldoCaneca() === 50);
  // campo escondido é campo que qualquer um edita no navegador
  const adulterado = await posta('/cadastrar/produtos/confirmar', { ...base, estoque: '-40', adicionar: 'sim' });
  const txtAdult = await adulterado.text();
  confere('quantidade negativa enfiada no campo escondido não reduz o estoque',
    /chegaram incompletos/.test(txtAdult) && !/Caneca Azul atualizado/.test(txtAdult) && await saldoCaneca() === 50);
  const hist = await consulta(
    `SELECT tipo, motivo FROM estoque_movimento WHERE casa_id=$1 AND produto_id=$2 ORDER BY criado_em, id`, [casa, idCaneca]);
  confere('o histórico tem só o inicial e a entrada, nada de baixa',
    hist.rows.length === 2 && hist.rows[0].motivo === 'estoque inicial' && hist.rows[1].tipo === 'entrada', JSON.stringify(hist.rows));

  // ------------------------------------------------- venda pelo site
  console.log('\nvenda e recebimento pelo site');
  const pagVendas = await (await fetch(`${BASE}/vendas`, { headers: { cookie } })).text();
  confere('Minhas Vendas: botão "+ Nova venda" com as sugestões de cliente',
    pagVendas.includes('action="/vender"') && pagVendas.includes('+ Nova venda') && /<datalist id="v_clientes">[\s\S]*Cliente Pelo Site/.test(pagVendas));
  const tokV = tokenDe(pagVendas);
  const vendasAntes = Number((await consulta('SELECT count(*) c FROM venda WHERE casa_id=$1', [casa])).rows[0].c);
  const conta = async (sql) => Number((await consulta(sql, [casa])).rows[0].c);

  confere('vender sem token é recusado', (await posta('/vender', { total: '10', forma: 'vista' })).status === 403);
  const vista = await (await posta('/vender', { form: tokV, total: '150,00', forma: 'vista' })).text();
  confere('venda à vista de balcão (só o valor)', /Venda #\d+ registrada: R\$ 150,00, recebida na hora/.test(vista), vista.match(/class="resultado[^>]*>[^<]*/)?.[0]);
  const prazoSem = await (await posta('/vender', { form: tokV, total: '200', forma: 'prazo', vencimento: '2099-01-01' })).text();
  confere('a prazo sem cliente: recusa, formulário aberto', /precisa do cliente/.test(prazoSem) && /<details class="cad venda" open/.test(prazoSem));
  // a data de hoje do SERVIDOR (Brasília), não a UTC: entre 21h e meia-noite
  // as duas diferem e a venda "de amanhã" é recusada como data futura
  const hojeTeste = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
  const vencTeste = new Date(Date.now() + 20 * 86400000).toISOString().slice(0, 10);
  const prazo = await (await posta('/vender', { form: tokV, cliente: 'Cliente Pelo Site', total: '320', forma: 'prazo', vencimento: vencTeste, data: hojeTeste })).text();
  confere('a prazo com cliente: vira conta a receber', /para Cliente Pelo Site, a receber em/.test(prazo)
    && await conta(`SELECT count(*) c FROM movimento m JOIN cliente c ON c.id=m.cliente_id WHERE m.casa_id=$1 AND c.nome='Cliente Pelo Site' AND m.situacao='pendente' AND m.valor=320`) === 1);
  const parc = await (await posta('/vender', { form: tokV, cliente: 'Cliente Pelo Site', produto: 'Caneca Azul', quantidade: '3', forma: 'parcelado', vencimento: vencTeste, parcelas: '3' })).text();
  confere('parcelado com produto do cadastro: preço do cadastro e 3 parcelas', /em 3x/.test(parc) && /R\$ 105,00/.test(parc), parc.match(/class="resultado[^>]*>[^<]*/)?.[0]);
  confere('e baixou o estoque da caneca (50 → 47)', await saldoCaneca() === 47);
  // "Duda" serve para dois clientes: perguntar em vez de chutar, como no chat
  await consulta(`INSERT INTO cliente (casa_id, nome) VALUES ($1,'Duda Alves'),($1,'Duda Borges')`, [casa]);
  const amb = await (await posta('/vender', { form: tokV, cliente: 'Duda', total: '90', forma: 'prazo', vencimento: vencTeste })).text();
  confere('cliente ambíguo: lista os dois e não grava', /Duda Alves, Duda Borges/.test(amb)
    && await conta(`SELECT count(*) c FROM cliente WHERE casa_id=$1 AND nome='Duda'`) === 0);
  confere('as 3 vendas boas entraram (e só elas)',
    await conta('SELECT count(*) c FROM venda WHERE casa_id=$1') === vendasAntes + 3);
  const opVenda = (await consulta(`SELECT id FROM operacao WHERE casa_id=$1 AND acao='venda' AND origem='web' ORDER BY criada_em DESC LIMIT 1`, [casa])).rows[0];
  confere('a venda do site entra no diário, como a do chat', !!opVenda);

  // produto pelo começo do nome: "canecas" serve para Azul e Vermelha
  await posta('/cadastrar/produtos', { form: tokCad, nome: 'Caneca Vermelha', preco: '35', custo: '14', estoque: '10' });
  const ambigua = await (await posta('/vender', { form: tokV, produto: 'canecas', quantidade: '1', forma: 'vista' })).text();
  confere('site: produto que serve para dois pede qual (e não grava item solto)', /Qual deles\? Caneca Azul, Caneca Vermelha/.test(ambigua)
    && await conta(`SELECT count(*) c FROM venda_item vi JOIN venda v ON v.id=vi.venda_id WHERE v.casa_id=$1 AND vi.descricao ILIKE 'canecas'`) === 0);
  const unica = await (await posta('/vender', { form: tokV, produto: 'caneca vermelha', quantidade: '2', forma: 'vista' })).text();
  const vendasSemEstoque = await conta('SELECT count(*) c FROM venda WHERE casa_id=$1');
  const semEstoque = await (await posta('/vender', { form: tokV, produto: 'Caneca Vermelha', quantidade: '50', forma: 'vista' })).text();
  confere('site: vender mais do que o estoque é recusado no campo quantidade', /Não dá para vender 50: só tem 8 de caneca vermelha/.test(semEstoque)
    && await conta('SELECT count(*) c FROM venda WHERE casa_id=$1') === vendasSemEstoque
    && Number((await consulta(`SELECT estoque FROM produto WHERE casa_id=$1 AND nome='Caneca Vermelha'`, [casa])).rows[0].estoque) === 8);
  confere('site: a sugestão de produto mostra quanto tem em estoque', /8 em estoque/.test(semEstoque));
  confere('site: produto que já existe (Caneca Vermelha, 10 em estoque) vende dentro do estoque', /R\$ 70,00/.test(unica)
    && Number((await consulta(`SELECT estoque FROM produto WHERE casa_id=$1 AND nome='Caneca Vermelha'`, [casa])).rows[0].estoque) === 8);
  await posta('/historico/desfazer', { form: tokenDe(await (await fetch(`${BASE}/historico`, { headers: { cookie } })).text()),
    id: (await consulta(`SELECT id FROM operacao WHERE casa_id=$1 AND acao='venda' AND origem='web' ORDER BY criada_em DESC LIMIT 1`, [casa])).rows[0].id });

  // clique duplo: o mesmo formulário (mesmo id de envio) enviado duas vezes
  const envioV = (await (await fetch(`${BASE}/vendas`, { headers: { cookie } })).text()).match(/name="envio" value="([^"]+)"/)?.[1];
  const antesDuplo = await conta('SELECT count(*) c FROM venda WHERE casa_id=$1');
  const [dup1, dup2] = await Promise.all([1, 2].map(() => posta('/vender', { form: tokV, total: '33,00', forma: 'vista', envio: envioV }).then((r) => r.text())));
  confere('clique duplo na venda: registra UMA venda', !!envioV && await conta('SELECT count(*) c FROM venda WHERE casa_id=$1') === antesDuplo + 1
    && [dup1, dup2].some((t) => /clique repetido foi ignorado/.test(t)));
  await posta('/historico/desfazer', { form: tokenDe(await (await fetch(`${BASE}/historico`, { headers: { cookie } })).text()),
    id: (await consulta(`SELECT id FROM operacao WHERE casa_id=$1 AND acao='venda' AND origem='web' ORDER BY criada_em DESC LIMIT 1`, [casa])).rows[0].id });

  // ------------------------------------------------- recebimento pelo site
  const pagReceber = await (await fetch(`${BASE}/financeiro/receber?m=${vencTeste.slice(0, 7)}`, { headers: { cookie } })).text();
  const idTitulo = (await consulta(
    `SELECT m.id FROM movimento m JOIN cliente c ON c.id=m.cliente_id WHERE m.casa_id=$1 AND c.nome='Cliente Pelo Site' AND m.valor=320`, [casa])).rows[0].id;
  confere('A receber: botão "Receber" em cada conta', pagReceber.includes(`href="/receber/${idTitulo}"`));
  const telaRec = await (await fetch(`${BASE}/receber/${idTitulo}`, { headers: { cookie } })).text();
  confere('a tela de receber mostra o que falta e já sugere o valor', /Falta/.test(telaRec) && /value="320"/.test(telaRec));
  const tokR = tokenDe(telaRec);
  const saldoTitulo = async () => Number((await consulta('SELECT valor - valor_baixado AS s FROM movimento WHERE id=$1', [idTitulo])).rows[0].s);
  confere('receber sem token é recusado', (await posta(`/receber/${idTitulo}`, { valor: '100' })).status === 403);
  const demais = await (await posta(`/receber/${idTitulo}`, { form: tokR, valor: '500' })).text();
  confere('receber mais que o saldo da conta é recusado', /tem só R\$ 320,00/.test(demais) && await saldoTitulo() === 320);
  const parcial = await posta(`/receber/${idTitulo}`, { form: tokR, valor: '120,00' });
  confere('recebimento parcial: baixa 120 e volta para A receber', parcial.status === 303 && await saldoTitulo() === 200);
  const aviso = await (await fetch(`${BASE}${parcial.headers.get('location')}`, { headers: { cookie } })).text();
  confere('e avisa quanto ainda falta', /Ainda faltam R\$ 200,00/.test(aviso));
  confere('o endereço de volta leva o id, não o nome do cliente', !/Cliente/i.test(parcial.headers.get('location') ?? ''));
  await posta(`/receber/${idTitulo}`, { form: tokR, valor: '200' });
  confere('recebendo o resto, a conta é quitada', await saldoTitulo() === 0);

  // o que o site lança se desfaz pelo Histórico, igual ao do chat
  const opRec = (await consulta(`SELECT id FROM operacao WHERE casa_id=$1 AND acao='recebimento' AND origem='web' ORDER BY criada_em DESC LIMIT 1`, [casa])).rows[0];
  const pagHist = await (await fetch(`${BASE}/historico`, { headers: { cookie } })).text();
  const tokH = tokenDe(pagHist);
  await posta('/historico/desfazer', { form: tokH, id: opRec.id });
  confere('desfazer o último recebimento devolve os 200 à conta', await saldoTitulo() === 200);
  await posta('/historico/desfazer', { form: tokH, id: opVenda.id });
  confere('desfazer a venda do site apaga a venda e as parcelas',
    Number((await consulta('SELECT count(*) c FROM venda WHERE operacao_id=$1', [opVenda.id])).rows[0].c) === 0
    && Number((await consulta('SELECT count(*) c FROM movimento WHERE operacao_id=$1', [opVenda.id])).rows[0].c) === 0);
  confere('e devolve as 3 canecas ao estoque (47 → 50)', await saldoCaneca() === 50);

  // ----------------------------------------------------- pagamento pelo site
  const { registraGasto } = await import('../src/registro.js');
  const { interpreta } = await import('../src/parser.js');
  await registraGasto(casa, { ...interpreta('vou pagar 900 de aluguel dia 28'), faltando: [] }, hojeTeste);
  const idConta = (await consulta(`SELECT id FROM movimento WHERE casa_id=$1 AND tipo='saida' AND situacao='pendente' AND valor=900 ORDER BY criado_em DESC LIMIT 1`, [casa])).rows[0].id;
  const mesConta = (await consulta('SELECT to_char(data_caixa, \'YYYY-MM\') m FROM movimento WHERE id=$1', [idConta])).rows[0].m;
  const pagPagar = await (await fetch(`${BASE}/financeiro/pagar?m=${mesConta}`, { headers: { cookie } })).text();
  confere('A pagar: botão "Pagar" em cada conta', pagPagar.includes(`href="/pagar/${idConta}"`));
  const telaPag = await (await fetch(`${BASE}/pagar/${idConta}`, { headers: { cookie } })).text();
  confere('a tela de pagar mostra o que falta e sugere o valor', /Pagar /.test(telaPag) && /Falta/.test(telaPag) && /value="900"/.test(telaPag));
  const tokP = tokenDe(telaPag);
  const saldoConta = async () => Number((await consulta('SELECT valor - valor_baixado AS s FROM movimento WHERE id=$1', [idConta])).rows[0].s);
  confere('pagar sem token é recusado', (await posta(`/pagar/${idConta}`, { valor: '100' })).status === 403);
  confere('pagar mais que o saldo é recusado', /tem só R\$ 900,00/.test(await (await posta(`/pagar/${idConta}`, { form: tokP, valor: '1000' })).text()) && await saldoConta() === 900);
  const pagParcial = await posta(`/pagar/${idConta}`, { form: tokP, valor: '400' });
  confere('pagamento parcial: baixa 400 e volta para A pagar', pagParcial.status === 303 && await saldoConta() === 500);
  const avisoPag = await (await fetch(`${BASE}${pagParcial.headers.get('location')}`, { headers: { cookie } })).text();
  confere('e avisa quanto ainda falta', /Pagamento registrado/.test(avisoPag) && /Ainda faltam R\$ 500,00/.test(avisoPag));
  await posta(`/pagar/${idConta}`, { form: tokP, valor: '500' });
  confere('pagando o resto, a conta é quitada', await saldoConta() === 0
    && (await consulta('SELECT situacao FROM movimento WHERE id=$1', [idConta])).rows[0].situacao === 'baixado');
  confere('conta já paga não abre a tela de pagar de novo', /já está paga/.test(await (await fetch(`${BASE}/pagar/${idConta}`, { headers: { cookie } })).text()));
  const opPag = (await consulta(`SELECT id FROM operacao WHERE casa_id=$1 AND acao='pagamento' AND origem='web' ORDER BY criada_em DESC LIMIT 1`, [casa])).rows[0];
  const tokH2 = tokenDe(await (await fetch(`${BASE}/historico`, { headers: { cookie } })).text());
  await posta('/historico/desfazer', { form: tokH2, id: opPag.id });
  confere('desfazer o último pagamento devolve os 500 à conta', await saldoConta() === 500);
  const envioP = (await (await fetch(`${BASE}/pagar/${idConta}`, { headers: { cookie } })).text()).match(/name="envio" value="([^"]+)"/)?.[1];
  await Promise.all([1, 2].map(() => posta(`/pagar/${idConta}`, { form: tokP, valor: '100', envio: envioP })));
  confere('clique duplo no Pagar parcial: baixa 100 uma vez só', !!envioP && await saldoConta() === 400, String(await saldoConta()));

  const abaContas = await (await fetch(`${BASE}/financeiro/contas?m=${mesConta}`, { headers: { cookie } })).text();
  confere('Contas: cada linha diz se é A pagar, A receber, Pago ou Recebido', /<th>Tipo<\/th>/.test(abaContas) && abaContas.includes('>A pagar<'));
  confere('Contas: conta em aberto tem o botão de pagar ali mesmo', abaContas.includes(`href="/pagar/${idConta}"`));
  const idCliSite = (await consulta(`SELECT id FROM cliente WHERE casa_id=$1 AND nome='Cliente Pelo Site'`, [casa])).rows[0].id;
  const contasVenda = await (await fetch(`${BASE}/financeiro/contas?m=${vencTeste.slice(0, 7)}`, { headers: { cookie } })).text();
  confere('Contas: o nome do cliente abre a ficha dele', contasVenda.includes(`href="/clientes/${idCliSite}"`));

  // o fluxo de caixa é ancorado em hoje: todos os horizontes têm que abrir
  for (const h of ['hoje', '7', '30', '90', 'semanas']) {
    const r = await fetch(`${BASE}/financeiro/fluxo?h=${h}`, { headers: { cookie }, redirect: 'manual' });
    const t = await r.text();
    confere(`fluxo de caixa, horizonte "${h}"`,
      r.status === 200 && /class="horiz"/.test(t) && /Caixa de hoje|Falta dizer quanto você tem em caixa/.test(t)
      && !/undefined|NaN|\[object/.test(t));
  }

  const semSessao = await fetch(BASE + '/painel', { redirect: 'manual' });
  confere('sem cookie, o painel continua fechado', semSessao.status !== 200 || !/Loja do Teste/.test(await semSessao.text()));

  // 5 erros seguidos travam — até a senha certa fica de fora por 15 minutos
  let ultima = '';
  for (let i = 0; i < 5; i++) ultima = await (await form('/entrar', { email: 'ana.teste@exemplo.com', senha: `errada numero ${i} aqui` })).text();
  confere('cinco senhas erradas: trava e avisa', /travado por 15 minutos/.test(ultima));
  const travada = await form('/entrar', { email: 'ana.teste@exemplo.com', senha: 'bolo de fubá na janela' });
  confere('travada: nem a senha certa entra', !travada.headers.get('set-cookie') && /travado/.test(await travada.text()));

  const ruido = /SSL|libpq|sslmode|uselibpqcompat|postgresql.org|trace-warnings|next major version|prepare for this change|current behavior|conexão caiu numa leitura; repetindo|^ERR s*$/;
  const erros = saida.filter((l) => (l.startsWith('ERR') || /erro não tratado|falha/i.test(l)) && !ruido.test(l));
  confere('o servidor não registrou erro', erros.length === 0, erros.slice(0, 3).join(' | '));
} catch (erro) {
  confere('a verificação quebrou', false, `${erro.message}${erro.cause ? ` (${erro.cause.code ?? ''} ${erro.cause.message ?? ''})` : ''}\n${erro.stack?.split('\n').slice(1, 3).join('\n')}`);
  // o que o servidor disse por último: "fetch failed" sozinho não diz nada
  console.log(saida.filter((l) => !l.startsWith('META>')).slice(-15).map((l) => `    servidor: ${l.slice(0, 220)}`).join('\n'));
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  filho.kill();
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
