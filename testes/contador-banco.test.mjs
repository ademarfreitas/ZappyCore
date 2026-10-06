/**
 * Contador e impostos de ponta a ponta (servidor, banco e Meta de mentira):
 * a apuração de um MEI (natureza, nota, PF/PJ, pendências), o ano (limite,
 * DASN, IR do dono), a tela, a configuração, o pacote ZIP, o relatório
 * mensal, o link do contador (abre, conta acesso, baixa, cancela) e o
 * "contador" pelo WhatsApp.
 */
import { spawn } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { abreSessao } = await import('../src/acesso.js');
const { interpreta, completa } = await import('../src/parser.js');
const { registraVenda, registraGasto } = await import('../src/registro.js');
const { salvaServico } = await import('../src/servicos.js');
const A = await import('../src/contabil/apuracao.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 500)}`); }
};
const TEL = '5534900007771';
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const mes = hoje.slice(0, 7);
let casa = null, filho = null;

/** Os nomes dos arquivos dentro de um ZIP (diretório central). */
function nomesDoZip(buf) {
  const nomes = [];
  let i = buf.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  const total = buf.readUInt16LE(i + 10);
  let p = buf.readUInt32LE(i + 16);
  for (let k = 0; k < total; k++) {
    const n = buf.readUInt16LE(p + 28), e = buf.readUInt16LE(p + 30), c = buf.readUInt16LE(p + 32);
    nomes.push(buf.slice(p + 46, p + 46 + n).toString('utf8'));
    p += 46 + n + e + c;
  }
  return nomes;
}
void inflateRawSync;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = $1)', [TEL]);
  casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, cnpj)
    VALUES ('MEI Contador Teste','MEI Contador Teste','ambos',true,false,'empresa',$1,'11222333000181') RETURNING id`, [`${Number(hoje.slice(0, 4)) + 1}-12-31`])).rows[0].id;
  await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [casa]);
  const pessoa = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Carla Dona',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
  await consulta(`INSERT INTO conversa (telefone, estado) VALUES ($1, $2) ON CONFLICT (telefone) DO UPDATE SET estado = $2`,
    [TEL, JSON.stringify({ passo: 'pronto', conta: { titular: 'Carla Dona', negocioNome: 'MEI Contador Teste' } })]);
  await salvaServico(casa, { nome: 'Corte feminino', preco: 80, custo: null, unidade: 'servico', duracao: 60, descricao: null, fiscal: {} });
  await consulta(`INSERT INTO cliente (casa_id, nome, documento) VALUES ($1, 'Clínica Empresa', '11444777000161'), ($1, 'Juliana Pessoa', '52998224725')`, [casa]);
  const vende = async (frase) => { let r = interpreta(frase, hoje); if (r.faltando.length) r = completa(r, 'a vista'); return registraVenda(casa, r, hoje); };
  await vende('vendi 2 corte feminino pra Juliana Pessoa a 80 cada no pix');   // serviço cadastrado, PF — 160
  await vende('vendi 500 pra Clínica Empresa no pix');                // sem item, PJ, sem nota — 500 (a classificar: "ambos")
  await vende('vendi 90 no dinheiro');                                // sem item, balcão — 90
  await registraGasto(casa, interpreta('paguei 700 de aluguel', hoje), hoje);
  await registraGasto(casa, interpreta('paguei 50 de coisa qualquer', hoje), hoje);
  await registraGasto(casa, interpreta('paguei meu pró-labore 1000', hoje), hoje);

  console.log('\napuração do mês');
  let f = await A.fechamentoDoMes(casa, mes);
  confere('regime deduzido: MEI', f.cfg.regime === 'mei');
  confere('receita bruta = soma das vendas (750)', f.receitas.total === 750, f.receitas.total);
  confere('serviço cadastrado vira serviço; venda sem item de empresa "ambos" fica a classificar', f.receitas.porNatureza.servico === 160 && f.receitas.porNatureza.a_classificar === 590, JSON.stringify(f.receitas.porNatureza));
  confere('cliente PJ, PF e balcão separados', f.receitas.porCliente.pj === 500 && f.receitas.porCliente.pf === 160 && f.receitas.porCliente.sem === 90);
  const chaves = f.pendencias.map((p) => p.chave);
  confere('pendências: natureza, "Outros", venda para CNPJ sem nota', ['natureza', 'outros', 'nota_pj'].every((k) => chaves.includes(k)), chaves.join(','));
  confere('pró-labore separado, fora de "Outros"', f.despesas.some((d) => d.categoria === 'prolabore' && d.valor === 1000) && f.caixa.prolabore === 1000);

  console.log('\no ano (MEI)');
  let y = await A.resumoDoAno(casa, Number(mes.slice(0, 4)));
  confere('limite cheio de R$ 81 mil (sem supor a data de abertura)', y.mei.limite === 81000 && y.mei.nivel === 'dentro');
  confere('DASN: serviços, comércio e o que falta classificar', y.dasn.servicos === 160 && y.dasn.aClassificar === 590 && y.dasn.total === 750);
  confere('IR do dono: lucro pelos lançamentos sem o pró-labore', y.lucroEvidenciado === 750 - 750 && y.prolabore === 1000, JSON.stringify({ l: y.lucroEvidenciado, p: y.prolabore }));

  // servidor
  const PORTA = 8196, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '', TZ: 'America/Sao_Paulo', PORT: String(PORTA), APP_URL: BASE,
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-contador' },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  const s = (await abreSessao(casa, pessoa, 'teste')).sessao;
  const ck = `sessao=${s}`, form = createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32);
  const pega = (c, cookie = ck) => fetch(BASE + c, { headers: { cookie }, redirect: 'manual' });
  const posta = (c, dados) => fetch(BASE + c, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, cookie: ck }, body: new URLSearchParams(dados).toString() });

  console.log('\na tela');
  let r = await pega(`/contador?mes=${mes}`);
  let t = await r.text();
  confere('abre para o dono, com CSP, e acende a aba', r.status === 200 && /default-src 'none'/.test(r.headers.get('content-security-policy') ?? '') && /<a href="\/contador" class="on"/.test(t));
  confere('mostra pendências, receita por natureza, relatório do MEI, DASN e IR do dono', ['Antes de mandar ao contador', 'Receita por natureza', 'Relatório mensal das receitas brutas', 'DASN-SIMEI', 'IR do dono'].every((x) => t.includes(x)));
  r = await posta('/contador/config', { form: 'errado', regime: 'simples' });
  confere('configurar sem o token: 403', r.status === 403);
  r = await posta('/contador/config', { form, regime: 'mei', produtos_origem: 'revenda', natureza_padrao: 'servico', contador_nome: 'Escritório Teste', contador_email: 'contador@teste.exemplo', contador_telefone: '(34) 99999-0000' });
  confere('salvar: natureza padrão serviço e o contato do contador', r.status === 303 && (await consulta('SELECT natureza_padrao, contador_nome FROM casa WHERE id = $1', [casa])).rows[0].natureza_padrao === 'servico');
  f = await A.fechamentoDoMes(casa, mes);
  confere('com o padrão, nada fica a classificar: tudo serviço (750)', f.receitas.porNatureza.servico === 750 && !f.receitas.porNatureza.a_classificar && !f.pendencias.some((p) => p.chave === 'natureza'));

  console.log('\no pacote e o relatório');
  r = await pega(`/contador/pacote.zip?mes=${mes}`);
  const zip = Buffer.from(await r.arrayBuffer());
  const nomes = nomesDoZip(zip);
  confere('ZIP com o nome da empresa e do mês', r.status === 200 && r.headers.get('content-type') === 'application/zip' && /contador-mei-contador-teste-\d{4}-\d{2}\.zip/.test(r.headers.get('content-disposition') ?? ''));
  confere('dentro: LEIA-ME, resumo, receitas, despesas, livro-caixa, contas em aberto (xlsx e csv) e o relatório do MEI',
    ['LEIA-ME.txt', '01-resumo.xlsx', '01-resumo.csv', '02-receitas.csv', '03-despesas.xlsx', '04-livro-caixa.csv', '05-contas-em-aberto.xlsx', 'relatorio-mensal-MEI.html'].every((n) => nomes.includes(n)), nomes.join(','));
  r = await pega(`/contador/relatorio-mei?mes=${mes}`);
  t = await r.text();
  confere('relatório mensal: linhas oficiais e o total do mês', r.status === 200 && t.includes('RELATÓRIO MENSAL DAS RECEITAS BRUTAS') && t.includes('X – Total geral') && t.includes('R$ 750,00'));

  console.log('\no link do contador');
  r = await posta('/contador/link', { form });
  t = await r.text();
  const link = t.match(/(http:\/\/127\.0\.0\.1:\d+\/c\/[A-Za-z0-9_-]{30,64})/)?.[1];
  confere('criar: o link aparece uma vez, com o botão para o WhatsApp do contador', r.status === 200 && !!link && /wa\.me\/5534999990000/.test(t));
  const token = link.split('/c/')[1];
  const doBanco = (await consulta('SELECT token_hash FROM acesso_contador WHERE casa_id = $1', [casa])).rows[0].token_hash;
  confere('no banco só o hash do código', doBanco === createHash('sha256').update(token).digest('hex') && doBanco !== token);
  r = await pega(`/c/${token}?mes=${mes}`, '');
  t = await r.text();
  confere('o contador abre sem login: só leitura, sem configuração nem links, fora do Google', r.status === 200 && /Acesso do contador/.test(t) && !/name="regime"/.test(t) && !/Criar link/.test(t)
    && /noindex/.test(r.headers.get('x-robots-tag') ?? '') && r.headers.get('referrer-policy') === 'no-referrer');
  confere('baixa o pacote e o relatório pelo link', (await pega(`/c/${token}/pacote.zip?mes=${mes}`, '')).status === 200 && (await pega(`/c/${token}/relatorio-mei?mes=${mes}`, '')).status === 200);
  confere('o acesso fica contado (a tela; os downloads não inflam a conta)', (await consulta('SELECT acessos FROM acesso_contador WHERE casa_id = $1', [casa])).rows[0].acessos === 1);
  const id = (await consulta('SELECT id FROM acesso_contador WHERE casa_id = $1', [casa])).rows[0].id;
  r = await posta(`/contador/link/${id}/cancelar`, { form });
  confere('cancelar: o link para de abrir', r.status === 303 && !/Acesso do contador/.test(await (await pega(`/c/${token}`, '')).text()));
  confere('código inventado não abre', !/Acesso do contador/.test(await (await pega(`/c/${'x'.repeat(43)}`, '')).text()));

  console.log('\nWhatsApp');
  let seq = 0;
  const meta = () => saida.filter((x) => x.startsWith('META>')).map((x) => JSON.parse(x.slice(5)));
  const n0 = meta().length;
  const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
    messaging_product: 'whatsapp', metadata: { phone_number_id: 'numero-contador', display_phone_number: '5534999990000' },
    contacts: [{ profile: { name: 'X' }, wa_id: TEL }],
    messages: [{ from: TEL, id: `wamid.cont.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: 'fechamento do mês' } }] } }] }] });
  await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: ev, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(ev).digest('hex')}` } });
  for (let i = 0; i < 80 && meta().length === n0; i++) await new Promise((ok) => setTimeout(ok, 100));
  const resp = meta().slice(n0).map((m) => m.texto).join('\n');
  confere('"fechamento do mês": receita, DAS do MEI e o link que já entra logado', /Fechamento de \d{2}\/\d{4}/.test(resp) && /R\$ 750,00/.test(resp) && /DAS até o dia 20/.test(resp) && /\/entrar\?t=[^&]+&ir=%2Fcontador/.test(resp), resp);
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  if (filho) filho.kill();
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await consulta('DELETE FROM conversa WHERE telefone = $1', [TEL]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
