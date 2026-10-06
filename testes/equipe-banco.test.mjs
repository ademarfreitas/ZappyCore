/**
 * Minha Equipe, contra o banco, em empresas descartáveis: funcionários,
 * acesso ao sistema, folha, vendedor da venda — e o servidor de verdade, para
 * o "+ Adicionar usuário" pelo site e o primeiro "oi" do funcionário no WhatsApp.
 */
import { spawn } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const { hoje } = await import('../src/data.js');
const { casaDe } = await import('../src/casa.js');
const { abreSessao } = await import('../src/acesso.js');
const { registraVenda } = await import('../src/registro.js');
const { relatorio } = await import('../src/relatorios.js');
const { validaVenda, opcoesDaVenda } = await import('../src/lancar.js');
const { blocoVenda } = await import('../src/html-lancar.js');
const { planoEfetivo } = await import('../src/planos.js');
const {
  validaMembro, adicionaMembro, atualizaMembro, equipeDaCasa, membroDaCasa, podeGerir,
  vendedoresDaCasa, funcionarioDaPessoa, garanteEquipe,
} = await import('../src/equipe.js');
const { paginaEquipe, paginaMembro } = await import('../src/html-equipe.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = hoje();
const limpo = (h) => !/undefined|NaN|\[object/.test(h);
const dono = { nome: 'Titular', negocio: 'Loja da Equipe' };
const plano = planoEfetivo({ plano: 'pdv' }, HOJE);
// números de teste: DDD 34, fora de qualquer uso real
const TEL_DONO = '5534900001111', TEL_ANA = '5534988887777', TEL_OUTRA = '5534966665555';
const ID_QUALQUER = '0f8fad5b-d9cb-469f-a165-70867728950e';
const casas = [];
const novaCasa = async (nome, planoDaCasa = 'pdv') => {
  const id = (await consulta(
    `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano)
     VALUES ($1,$1,'ambos',true,false,$2) RETURNING id`, [nome, planoDaCasa])).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [id]);
  casas.push(id);
  return id;
};

let filho = null;
try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))',
    [[TEL_DONO, TEL_ANA, TEL_OUTRA, '553488887777', '5534977770000']]);
  await consulta('DELETE FROM conversa WHERE telefone = ANY($1)', [[TEL_DONO, TEL_ANA, TEL_OUTRA, '553488887777', '5534977770000']]);

  console.log('\no formulário');
  const base = { nome: 'Ana Souza', cargo: 'vendedor', telefone: '(34) 98888-7777', acesso: 'sim' };
  confere('nome e cargo bastam (sem acesso)', validaMembro({ nome: 'Zé', cargo: 'escritorio' }).ok);
  confere('cargo fora da lista é recusado', validaMembro({ nome: 'Zé', cargo: 'diretor' }).erros?.cargo === 'Escolha o cargo.');
  confere('sem nome é recusado', !!validaMembro({ cargo: 'gerente' }).erros?.nome);
  confere('acesso sem WhatsApp é recusado, dizendo por quê', /precisa do WhatsApp/.test(validaMembro({ nome: 'Zé', cargo: 'vendedor', acesso: 'sim' }).erros?.telefone ?? ''));
  confere('WhatsApp digitado vira o formato do WhatsApp', validaMembro(base).dados?.telefone === TEL_ANA);
  confere('salário "2.500,00" é R$ 2.500 (não R$ 2,50)', validaMembro({ ...base, salario: '2.500,00' }).dados?.salario === 2500);
  confere('salário negativo é recusado', !!validaMembro({ ...base, salario: '-10' }).erros?.salario);
  confere('e-mail torto é recusado', !!validaMembro({ ...base, email: 'ana@' }).erros?.email);
  confere('e-mail vira minúsculo', validaMembro({ ...base, email: 'Ana@Gmail.COM' }).dados?.email === 'ana@gmail.com');

  console.log('\na equipe');
  const casa = await novaCasa('Loja da Equipe');
  const titular = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao) VALUES ($1,'Titular',$2,'titular','x') RETURNING id`,
    [casa, TEL_DONO])).rows[0].id;
  await garanteEquipe(casa);
  await garanteEquipe(casa);
  let eq = await equipeDaCasa(casa, HOJE);
  confere('o titular entra na equipe como proprietário, uma vez só', eq.membros.length === 1 && eq.membros[0].cargo === 'proprietario' && eq.membros[0].titular);
  confere('titular gere a equipe', await podeGerir(casa, titular));

  const ana = await adicionaMembro(casa, validaMembro({ ...base, salario: '2.500', email: 'ana.equipe@teste.dev' }).dados, { limite: 5 });
  confere('adiciona com acesso', !!ana.id, JSON.stringify(ana));
  const pAna = (await consulta('SELECT id, papel, telefone FROM pessoa WHERE telefone = $1', [TEL_ANA])).rows[0];
  confere('o acesso é uma pessoa da empresa, sem ser titular', pAna?.papel === 'adulto');
  confere('e o funcionário aponta para ela', (await membroDaCasa(casa, ana.id))?.pessoaId === pAna?.id);
  confere('vendedora não gere a equipe', !(await podeGerir(casa, pAna.id)));

  const ze = await adicionaMembro(casa, validaMembro({ nome: 'Zé do Estoque', cargo: 'escritorio', salario: '1.800,50' }).dados, { limite: 5 });
  confere('adiciona sem acesso', !!ze.id && !(await membroDaCasa(casa, ze.id)).acesso);
  const semSal = await adicionaMembro(casa, validaMembro({ nome: 'Bia', cargo: 'gerente' }).dados, { limite: 5 });
  eq = await equipeDaCasa(casa, HOJE);
  confere('gasto com funcionários = soma dos salários', eq.total.folha === 4300.5, String(eq.total.folha));
  confere('e avisa quem está sem salário', eq.total.semSalario === 2, String(eq.total.semSalario));
  confere('com acesso: titular e Ana', eq.total.pessoas === 2);
  confere('a lista não leva o número inteiro', !JSON.stringify(eq).includes(TEL_ANA));

  console.log('\nsegurança');
  const dup = await adicionaMembro(casa, validaMembro({ nome: 'Ana 2', cargo: 'vendedor', telefone: '34 98888-7777' }).dados, { limite: 5 });
  confere('mesmo WhatsApp de alguém da equipe é recusado', /já é de Ana Souza/.test(dup.erros?.telefone ?? ''), JSON.stringify(dup));
  const outraCasa = await novaCasa('Outra Empresa');
  await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,'Dono da Outra',$2,'titular')`, [outraCasa, TEL_OUTRA]);
  const deOutra = await adicionaMembro(casa, validaMembro({ nome: 'Intruso', cargo: 'vendedor', telefone: '34 96666-5555', acesso: 'sim' }).dados, { limite: 5 });
  confere('WhatsApp que já é de outra empresa não ganha acesso', /outra empresa/.test(deOutra.erros?.telefone ?? ''), JSON.stringify(deOutra));
  const deOutraSem9 = await adicionaMembro(casa, validaMembro({ nome: 'Intruso', cargo: 'vendedor', telefone: '+55 34 6666-5555', acesso: 'sim' }).dados, { limite: 5 });
  confere('nem digitado sem o nono dígito', /outra empresa/.test(deOutraSem9.erros?.telefone ?? ''), JSON.stringify(deOutraSem9));
  confere('e nada foi gravado na tentativa', (await consulta('SELECT count(*) n FROM funcionario WHERE casa_id = $1 AND nome = $2', [casa, 'Intruso'])).rows[0].n === '0');
  const emailDup = await adicionaMembro(casa, validaMembro({ nome: 'Carla', cargo: 'vendedor', telefone: '34 97777-0000', email: 'ANA.EQUIPE@teste.dev', acesso: 'sim' }).dados, { limite: 5 });
  confere('e-mail que já é login de outra pessoa é recusado', !!emailDup.erros?.email, JSON.stringify(emailDup));
  const pequena = await novaCasa('Empresa Pequena', 'essencial');
  await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,'Só Eu','5534911112222','titular')`, [pequena]);
  const limite = planoEfetivo({ plano: 'essencial' }, HOJE).limites.pessoas;
  // enche até o limite do plano (o titular já é 1)
  for (let i = 1; i < limite; i++) await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,$2,$3,'adulto')`, [pequena, `Ajudante ${i}`, `55349111122${String(i).padStart(2, '0')}`]);
  const acimaDoLimite = await adicionaMembro(pequena, validaMembro({ nome: 'Ajudante', cargo: 'vendedor', telefone: '34 97777-0000', acesso: 'sim' }).dados, { limite });
  confere(`o plano Essencial (${limite} pessoa) não passa do limite de acesso`, /plano permite/.test(acimaDoLimite.erros?.acesso ?? ''), JSON.stringify(acimaDoLimite));
  const semAcesso = await adicionaMembro(pequena, validaMembro({ nome: 'Ajudante', cargo: 'vendedor', telefone: '34 97777-0000' }).dados, { limite });
  confere('mas cadastra sem acesso (não conta no limite)', !!semAcesso.id);
  await consulta("DELETE FROM pessoa WHERE telefone = '5534911112222' OR telefone LIKE '55349111122%'");

  const tMembro = (await consulta('SELECT id FROM funcionario WHERE pessoa_id = $1', [titular])).rows[0].id;
  const tiraTitular = await atualizaMembro(casa, tMembro, { ...validaMembro({ nome: 'Titular', cargo: 'proprietario', telefone: TEL_DONO }, { editando: true }).dados, acesso: false }, { limite: 5 });
  confere('o titular não perde o acesso', !!tiraTitular.erros?.acesso);
  const deslTitular = await atualizaMembro(casa, tMembro, { ...validaMembro({ nome: 'Titular', cargo: 'proprietario', telefone: TEL_DONO, acesso: 'sim', ativo: 'nao' }, { editando: true }).dados }, { limite: 5 });
  confere('nem é desligado', !!deslTitular.erros?.acesso);

  console.log('\no número do WhatsApp');
  // cadastrado COM o nono dígito; o WhatsApp manda SEM
  const achado = await casaDe('553488887777');
  confere('a mensagem sem o nono dígito acha a Ana', achado?.pessoa_id === pAna.id, JSON.stringify(achado));
  confere('e o cadastro passa a usar o número do WhatsApp', (await consulta('SELECT telefone FROM pessoa WHERE id = $1', [pAna.id])).rows[0].telefone === '553488887777');
  confere('a próxima mensagem acha direto', (await casaDe('553488887777'))?.pessoa_id === pAna.id);
  await consulta('UPDATE pessoa SET telefone = $2 WHERE id = $1', [pAna.id, TEL_ANA]);
  await consulta('UPDATE funcionario SET telefone = $2 WHERE pessoa_id = $1', [pAna.id, TEL_ANA]);

  console.log('\nvenda com vendedor');
  const vendedores = await vendedoresDaCasa(casa);
  confere('a lista de vendedores é a equipe ativa, vendedor primeiro', vendedores.length === 4 && vendedores[0].nome === 'Ana Souza');
  confere('quem lança é o vendedor padrão', (await funcionarioDaPessoa(casa, pAna.id)) === ana.id);
  const vv = validaVenda({ total: '300', forma: 'vista', vendedor: ana.id }, HOJE, null, vendedores);
  confere('o formulário aceita vendedor da equipe', vv.ok && vv.r.vendedorId === ana.id);
  const vOutra = validaVenda({ total: '300', forma: 'vista', vendedor: '00000000-0000-4000-8000-000000000000' }, HOJE, null, vendedores);
  confere('e recusa id de fora da equipe', vOutra.erros?.vendedor === 'Escolha o vendedor na lista.');
  await registraVenda(casa, vv.r, HOJE);
  await registraVenda(casa, { ...vv.r, valor: 200 }, HOJE);
  await registraVenda(casa, { valor: 100, aVista: true, faltando: [] }, HOJE);
  let intrusa = false;
  const vendedorDeOutra = (await adicionaMembro(outraCasa, validaMembro({ nome: 'Vendedor da Outra', cargo: 'vendedor' }).dados)).id;
  try { await registraVenda(casa, { ...vv.r, vendedorId: vendedorDeOutra }, HOJE); } catch { intrusa = true; }
  confere('o banco recusa vendedor de outra empresa', intrusa);
  const rel = await relatorio('vendas', casa, HOJE, 'mes');
  const daAna = rel.porVendedor.find((x) => x.nome === 'Ana Souza');
  confere('o relatório soma por vendedor', daAna?.vendas === 2 && daAna.total === 500, JSON.stringify(rel.porVendedor));
  confere('"sem vendedor" também aparece, e as linhas fecham com o faturamento',
    Math.abs(rel.porVendedor.reduce((s, x) => s + x.total, 0) - rel.total.faturamento) < 0.01 && rel.porVendedor.at(-1).nome === null);
  confere('cada venda diz quem vendeu', rel.linhas.filter((l) => l.vendedor === 'Ana Souza').length === 2);
  eq = await equipeDaCasa(casa, HOJE);
  confere('a equipe mostra as vendas do mês de cada um', eq.membros.find((m) => m.id === ana.id)?.vendidoMes === 500);

  const op = await opcoesDaVenda(casa, pAna.id);
  const form = blocoVenda({ opcoes: op, hoje: HOJE });
  confere('o "+ Nova venda" tem o campo Vendedor', /name="vendedor"/.test(form) && /Sem vendedor/.test(form));
  confere('com quem está lançando já escolhido', form.includes(`value="${ana.id}" selected`));
  confere('voltando com erro, vale o que a pessoa escolheu', blocoVenda({ opcoes: op, hoje: HOJE, valores: { vendedor: '' } }).includes('<option value="">Sem vendedor</option>')
    && !blocoVenda({ opcoes: op, hoje: HOJE, valores: { vendedor: '' } }).includes(' selected>Ana'));

  console.log('\ndesligar e tirar acesso');
  const sessaoAna = await abreSessao(casa, pAna.id, 'teste');
  await consulta(`INSERT INTO conversa (telefone, estado) VALUES ($1, '{"passo":"pronto"}') ON CONFLICT (telefone) DO NOTHING`, [TEL_ANA]);
  const tira = await atualizaMembro(casa, ana.id, validaMembro({ nome: 'Ana Souza', cargo: 'vendedor', telefone: TEL_ANA, salario: '2500', ativo: 'sim' }, { editando: true }).dados, { limite: 5 });
  confere('tirar o acesso salva', !!tira.id, JSON.stringify(tira));
  confere('a pessoa some (e o login com ela)', (await consulta('SELECT count(*) n FROM pessoa WHERE telefone = $1', [TEL_ANA])).rows[0].n === '0');
  confere('as sessões dela caem na hora', (await consulta('SELECT count(*) n FROM sessao WHERE pessoa_id = $1', [pAna.id])).rows[0].n === '0' && !!sessaoAna);
  confere('a conversa dela também', (await consulta('SELECT count(*) n FROM conversa WHERE telefone = $1', [TEL_ANA])).rows[0].n === '0');
  confere('mas ela continua na equipe e nas vendas', (await membroDaCasa(casa, ana.id))?.ativo && (await relatorio('vendas', casa, HOJE, 'mes')).linhas.filter((l) => l.vendedor === 'Ana Souza').length === 2);
  const desl = await atualizaMembro(casa, ze.id, validaMembro({ nome: 'Zé do Estoque', cargo: 'escritorio', salario: '1.800,50', ativo: 'nao' }, { editando: true }).dados, { limite: 5 });
  eq = await equipeDaCasa(casa, HOJE);
  confere('desligado sai da folha', !!desl.id && eq.total.folha === 2500 && eq.total.desligados === 1, JSON.stringify(eq.total));
  confere('e da lista de vendedores', !(await vendedoresDaCasa(casa)).some((x) => x.id === ze.id));
  const volta = await atualizaMembro(casa, ana.id, validaMembro({ nome: 'Ana Souza', cargo: 'gerente', telefone: TEL_ANA, acesso: 'sim', ativo: 'sim' }, { editando: true }).dados, { limite: 5 });
  const pAna2 = (await consulta('SELECT id FROM pessoa WHERE telefone = $1', [TEL_ANA])).rows[0]?.id;
  confere('devolver o acesso cria a pessoa de novo', !!volta.id && !!pAna2);
  confere('e como gerente ela passa a gerir a equipe', await podeGerir(casa, pAna2));

  console.log('\nas telas');
  const pg = paginaEquipe({ dono, dados: eq, plano, gere: true, form: 'f' });
  confere('a tela abre limpa', pg.length > 3000 && limpo(pg));
  confere('tem o "+ Adicionar usuário"', pg.includes('+ Adicionar usuário') && pg.includes('action="/equipe"'));
  confere('o cargo é uma lista com os quatro', ['Proprietário', 'Gerente', 'Vendedor', 'Escritório'].every((c) => pg.includes(`>${c}</option>`)));
  confere('pede nome, WhatsApp, e-mail, endereço e salário', ['name="nome"', 'name="telefone"', 'name="email"', 'name="endereco"', 'name="salario"', 'name="cargo"'].every((c) => pg.includes(c)));
  confere('lista usuários e funcionários, com o gasto total embaixo', pg.includes('Usuários do sistema') && pg.includes('Funcionários') && pg.includes('Gasto total com funcionários') && pg.includes('R$ 2.500,00'));
  const pgVend = paginaEquipe({ dono, dados: eq, plano, gere: false });
  confere('quem não gere não vê salário nem o formulário', !pgVend.includes('R$ 2.500,00') && !pgVend.includes('action="/equipe"') && !pgVend.includes('Gasto total') && limpo(pgVend));
  const ficha = paginaMembro({ dono, membro: await membroDaCasa(casa, tMembro), valores: { nome: 'Titular', cargo: 'proprietario', acesso: 'sim', ativo: 'sim' }, form: 'f' });
  confere('a ficha do titular não deixa tirar o acesso', limpo(ficha) && /name="acesso" value="sim" checked disabled/.test(ficha));

  console.log('\npelo site e pelo WhatsApp');
  const PORTA = 8191, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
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
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-5).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const { sessao } = await abreSessao(casa, titular, 'teste');
  const cookie = `sessao=${sessao}`;
  const tok = createHash('sha256').update(`form:${sessao}`).digest('hex').slice(0, 32);
  const posta = (caminho, dados, ck = cookie) => fetch(BASE + caminho, {
    method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, host: `127.0.0.1:${PORTA}`, cookie: ck },
    body: new URLSearchParams(dados).toString(),
  });
  const tela = await (await fetch(BASE + '/equipe', { headers: { cookie } })).text();
  confere('a Minha Equipe abre pelo site', tela.includes('+ Adicionar usuário') && tela.includes('Ana Souza') && limpo(tela));
  const erro = await (await posta('/equipe', { form: tok, nome: 'Novo', cargo: 'vendedor', acesso: 'sim' })).text();
  confere('erro volta no formulário aberto, com o que foi digitado', /<details class="cad" open/.test(erro) && erro.includes('value="Novo"') && /precisa do WhatsApp/.test(erro));
  const desmarcado = await (await posta('/equipe', { form: tok, nome: 'Novo', cargo: 'xx' })).text();
  confere('acesso desmarcado continua desmarcado depois do erro', !/name="acesso" value="sim" checked/.test(desmarcado));
  const ok = await posta('/equipe', { form: tok, nome: 'Carlos Vendas', cargo: 'vendedor', telefone: '34 97777-0000', email: 'carlos.equipe@teste.dev', endereco: 'Rua A, 1', salario: '3.000', acesso: 'sim' });
  confere('adicionar pelo site redireciona (recarregar não duplica)', ok.status === 303 && /feito=acesso/.test(ok.headers.get('location') ?? ''));
  const depois = await (await fetch(BASE + '/equipe?feito=acesso', { headers: { cookie } })).text();
  confere('e o Carlos aparece, com o salário na folha', depois.includes('Carlos Vendas') && depois.includes('R$ 3.000,00') && /mandar um &quot;oi&quot;/.test(depois));
  confere('token de formulário errado é recusado', (await posta('/equipe', { form: 'errado', nome: 'X', cargo: 'vendedor' })).status === 403);

  // Ana, gerente, pode; Zé nem tem acesso. Uma vendedora com acesso não pode.
  const carlos = (await consulta('SELECT p.id, f.id AS fid FROM pessoa p JOIN funcionario f ON f.pessoa_id = p.id WHERE p.telefone = $1', ['5534977770000'])).rows[0];
  const sc = (await abreSessao(casa, carlos.id, 'teste')).sessao;
  const tokC = createHash('sha256').update(`form:${sc}`).digest('hex').slice(0, 32);
  const telaC = await (await fetch(BASE + '/equipe', { headers: { cookie: `sessao=${sc}` } })).text();
  confere('o vendedor nem entra na Minha Equipe (nem vê salários)', /Sem acesso/.test(telaC) && !telaC.includes('R$ 3.000,00') && !telaC.includes('+ Adicionar usuário'));
  confere('e o POST dele é recusado no servidor', (await posta('/equipe', { form: tokC, nome: 'Hacker', cargo: 'gerente' }, `sessao=${sc}`)).status === 403);
  confere('a ficha também', (await fetch(`${BASE}/equipe/${carlos.fid}`, { headers: { cookie: `sessao=${sc}` }, redirect: 'manual' })).status === 403);
  const fichaWeb = await (await fetch(`${BASE}/equipe/${carlos.fid}`, { headers: { cookie } })).text();
  confere('o titular abre a ficha com o número inteiro para editar', fichaWeb.includes('5534977770000') && limpo(fichaWeb));
  const salvo = await (await posta(`/equipe/${carlos.fid}`, { form: tok, nome: 'Carlos Vendas', cargo: 'vendedor', telefone: '5534977770000', salario: '3.200,00', acesso: 'sim', ativo: 'sim' })).text();
  confere('a ficha salva', salvo.includes('Dados salvos') && salvo.includes('3.200,00'));

  // o primeiro "oi" do Carlos: não pode cair no cadastro de empresa nova
  const nomeAntes = (await consulta('SELECT negocio_nome FROM casa WHERE id = $1', [casa])).rows[0].negocio_nome;
  const evento = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', contacts: [{ profile: { name: 'Carlos' }, wa_id: '553477770000' }],
    messages: [{ from: '553477770000', id: `wamid.equipe.${Date.now()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'oi' } }] } }] }] });
  const r = await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: evento, headers: {
    'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(evento).digest('hex')}` } });
  let resposta = null;
  for (let i = 0; i < 60 && !resposta; i++) {
    resposta = saida.filter((x) => x.startsWith('META>')).map((x) => JSON.parse(x.slice(5))).find((x) => x.para === '553477770000');
    if (!resposta) await new Promise((ok2) => setTimeout(ok2, 250));
  }
  confere('o webhook aceita', r.status === 200);
  confere('o funcionário é recebido como da equipe, com o nome da empresa', /equipe/.test(resposta?.texto ?? '') && (resposta?.texto ?? '').includes('Loja da Equipe'), JSON.stringify(resposta));
  confere('e aceita os termos por conta própria', (resposta?.botoes ?? []).some((b) => b.startsWith('termos_aceito')));
  confere('o nome da empresa não mudou', (await consulta('SELECT negocio_nome FROM casa WHERE id = $1', [casa])).rows[0].negocio_nome === nomeAntes);
  confere('nenhuma empresa nova foi criada para ele', (await consulta('SELECT count(DISTINCT casa_id) n FROM pessoa WHERE telefone = ANY($1)', [['553477770000', '5534977770000']])).rows[0].n === '1');
  // ----------------------------------------------------------------- perfis
  console.log('\nperfis: o vendedor');
  const zapDo = async (tel, texto) => {
    const antes = saida.filter((x) => x.startsWith('META>')).length;
    const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', contacts: [{ profile: { name: 'X' }, wa_id: tel }],
      messages: [{ from: tel, id: `wamid.perfil.${Date.now()}.${Math.random()}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: texto } }] } }] }] });
    await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: ev, headers: {
      'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(ev).digest('hex')}` } });
    for (let i = 0; i < 60; i++) {
      const novas = saida.filter((x) => x.startsWith('META>')).slice(antes).map((x) => JSON.parse(x.slice(5))).filter((x) => x.para === tel);
      if (novas.length) return novas.map((x) => x.texto ?? '').join('\n');
      await new Promise((ok2) => setTimeout(ok2, 250));
    }
    return '';
  };
  const ckC = `sessao=${sc}`;
  const pega = (c, ck) => fetch(BASE + c, { headers: { cookie: ck }, redirect: 'manual' });
  await consulta(`INSERT INTO produto (casa_id, nome, chave, preco, custo) VALUES ($1, 'Camiseta Perfil', 'camiseta perfil', 50, 20)`, [casa]);
  const inicio = await pega('/painel', ckC);
  confere('o link do painel leva o vendedor para Clientes', inicio.status === 302 && inicio.headers.get('location') === '/clientes');
  const fin = await pega('/financeiro', ckC);
  const finTxt = await fin.text();
  confere('Financeiro por URL direta: 403 com o motivo', fin.status === 403 && /Sem acesso/.test(finTxt) && /Vendedor/.test(finTxt));
  confere('Receber por URL direta também', (await pega(`/receber/${ID_QUALQUER}`, ckC)).status === 403);
  const vendasC = await (await pega('/vendas', ckC)).text();
  confere('o menu do vendedor tem Clientes, Produtos e Minhas Vendas, e só', ['href="/clientes"', 'href="/produtos"', 'href="/vendas"'].every((h) => vendasC.includes(h))
    && !['href="/financeiro"', 'href="/painel"', 'href="/equipe"', 'href="/relatorios"', 'href="/perguntar"'].some((h) => vendasC.includes(h)),
    ['href="/clientes"', 'href="/produtos"', 'href="/vendas"', 'href="/financeiro"', 'href="/painel"', 'href="/equipe"', 'href="/relatorios"', 'href="/perguntar"'].filter((h) => vendasC.includes(h)).join(' '));
  confere('Minhas Vendas não mostra as vendas da Ana', !vendasC.includes('Ana Souza') && /Nenhuma venda sua/.test(vendasC));
  const pv = await posta('/vender', { form: tokC, total: '150', forma: 'vista', vendedor: ana.id, envio: `e-${Date.now()}` }, ckC);
  confere('registra venda pelo site', pv.status === 200);
  const ult = (await consulta('SELECT vendedor_id FROM venda WHERE casa_id = $1 ORDER BY numero DESC LIMIT 1', [casa])).rows[0];
  confere('e a venda sai no nome DELE, mesmo mandando o id da Ana', ult?.vendedor_id === carlos.fid);
  const vendasC2 = await (await pega('/vendas', ckC)).text();
  confere('agora Minhas Vendas mostra a venda dele (e só ela)', vendasC2.includes('R$ 150,00') && !vendasC2.includes('Ana Souza') && vendasC2.includes('Só as vendas em que você é o vendedor'));
  const csvV = await (await pega('/relatorios/vendas.csv', ckC)).text();
  confere('a planilha de vendas dele também só tem as dele', csvV.includes('Carlos Vendas') && !csvV.includes('Ana Souza'));
  const prodC = await (await pega('/produtos', ckC)).text();
  confere('Produtos sem custo e margem', prodC.includes('Camiseta Perfil') && !prodC.includes('<th class="d">Custo</th>') && !prodC.includes('R$ 20,00'));
  const csvP = await (await pega('/relatorios/produtos.csv', ckC)).text();
  confere('nem na planilha de produtos', csvP.includes('Camiseta Perfil') && !/Custo|Margem/.test(csvP));
  confere('sem "+ Cadastrar" nem importar produto', !prodC.includes('+ Cadastrar produto') && !prodC.includes('action="/importar/produtos"'));
  const telaTit = await (await pega('/produtos', cookie)).text();
  confere('o proprietário vê custo e margem', telaTit.includes('<th class="d">Custo</th>') && telaTit.includes('R$ 20,00'));

  console.log('\nperfis: o vendedor no WhatsApp');
  await zapDo('553477770000', 'aceito');
  const gasto = await zapDo('553477770000', 'paguei 50 de material');
  confere('gasto pelo WhatsApp é recusado, dizendo o perfil', /🔒/.test(gasto) && /Vendedor/.test(gasto), gasto);
  const caixa = await zapDo('553477770000', 'quanto tenho em caixa?');
  confere('"quanto tenho em caixa" também', /🔒/.test(caixa), caixa);
  confere('nada foi gravado', (await consulta(`SELECT count(*) n FROM movimento WHERE casa_id = $1 AND tipo = 'saida'`, [casa])).rows[0].n === '0');
  const exp = await zapDo('553477770000', 'exportar meus dados');
  confere('"exportar meus dados" traz os dados DELE, não o link da empresa', /seus dados guardados/.test(exp) && !/entrar\?t=/.test(exp), exp);

  console.log('\nperfis: o gerente');
  const pAnaG = (await consulta('SELECT id FROM pessoa WHERE telefone = $1', [TEL_ANA])).rows[0].id;
  const sg = (await abreSessao(casa, pAnaG, 'teste')).sessao;
  const ckG = `sessao=${sg}`, tokG = createHash('sha256').update(`form:${sg}`).digest('hex').slice(0, 32);
  const eqG = await (await pega('/equipe', ckG)).text();
  confere('o gerente vê a equipe e adiciona, mas sem salários', eqG.includes('+ Adicionar usuário') && !eqG.includes('3.200,00') && !eqG.includes('Gasto total') && !eqG.includes('name="salario"'));
  confere('e a tabela "O que cada cargo pode" aparece', eqG.includes('O que cada cargo pode'));
  const promo = await (await posta('/equipe', { form: tokG, nome: 'Outro Gerente', cargo: 'gerente' }, ckG)).text();
  confere('o gerente não cria outro gerente', /não pode dar esse cargo/.test(promo));
  confere('nem abre a ficha do titular', (await pega(`/equipe/${tMembro}`, ckG)).status === 303);
  await posta(`/equipe/${carlos.fid}`, { form: tokG, nome: 'Carlos Vendas', cargo: 'escritorio', telefone: '5534977770000', acesso: 'sim', ativo: 'sim' }, ckG);
  const carlosDepois = await membroDaCasa(casa, carlos.fid);
  confere('muda o cargo do vendedor, e o salário que ele não vê continua', carlosDepois.cargo === 'escritorio' && carlosDepois.salario === 3200, JSON.stringify(carlosDepois));

  console.log('\nperfis: escritório (o Carlos, agora)');
  const vendasE = await (await pega('/vendas', ckC)).text();
  confere('vê todas as vendas, mas sem "+ Nova venda"', vendasE.includes('Ana Souza') && !vendasE.includes('+ Nova venda'));
  confere('entra no Financeiro', (await pega('/financeiro', ckC)).status === 200);
  confere('não entra na Minha Equipe', (await pega('/equipe', ckC)).status === 403);
  const vendaE = await zapDo('553477770000', 'vendi 80 pro Joao, recebi na hora');
  confere('não vende pelo WhatsApp', /🔒/.test(vendaE) && /Escritório/.test(vendaE), vendaE);
  const hist = await (await pega('/historico', ckC)).text();
  confere('no Histórico, desfaz só o que ele lançou', (hist.match(/>Desfazer</g) ?? []).length === 1, String((hist.match(/>Desfazer</g) ?? []).length));

  confere('sem erro no servidor', !saida.some((l) => l.startsWith('ERR') && /erro não tratado|TypeError|ReferenceError/.test(l)), saida.filter((l) => l.startsWith('ERR')).slice(0, 3).join(' | '));
} catch (erro) {
  confere('a suíte quebrou', false, `${erro.message}\n${erro.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (filho) filho.kill();
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await consulta('DELETE FROM conversa WHERE telefone = ANY($1)', [[TEL_DONO, TEL_ANA, '553488887777', '5534977770000', '553477770000']]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
// o servidor filho às vezes segura o processo no Windows depois do kill
setTimeout(() => process.exit(process.exitCode), 3000).unref();
