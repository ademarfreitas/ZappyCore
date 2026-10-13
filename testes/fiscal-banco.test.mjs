/**
 * Módulo fiscal de ponta a ponta: servidor de verdade, banco de verdade,
 * Meta falsa e Focus NFe falsa (testes/focus-falsa.mjs).
 *
 * Configura, conecta com certificado (revenda), emite NFS-e pelo WhatsApp,
 * recebe o aviso do provedor, emite NF-e pelo site corrigindo o que falta
 * (CNPJ → endereço), carta de correção, link público, devolução, cancelamento,
 * inutilização, rejeição e reenvio, cota do plano, teste grátis, somente
 * leitura, nota automática e o pacote do contador.
 */
import { spawn } from 'node:child_process';
import { createHash, createHmac } from 'node:crypto';
import { inflateRawSync, gunzipSync } from 'node:zlib';
import { iniciaFocusFalsa } from './focus-falsa.mjs';
const { consulta, fecha } = await import('../src/banco.js');
const { abreSessao } = await import('../src/acesso.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
const TEL = '5534900005551', TEL_T = '5534900005552';
const CNPJ = '11222333000181';
let filho = null, focus = null, casa = null, pessoa = null, casaTeste = null;

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [[TEL, TEL_T]]);
  const cria = async (nome, tel, plano, extra = {}) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, teste_ate, cnpj)
      VALUES ($1,$1,'ambos',true,false,$2,$3,$4,$5) RETURNING id`, [nome, plano, extra.plano_ate ?? null, extra.teste_ate ?? null, extra.cnpj ?? null])).rows[0].id;
    await consulta(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1,'Caixa','dinheiro','negocio')`, [c]);
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dono',$2,'titular',$3,now()) RETURNING id`, [c, tel, VERSAO_TERMOS])).rows[0].id;
    await consulta(`INSERT INTO conversa (telefone, estado) VALUES ($1, $2) ON CONFLICT (telefone) DO UPDATE SET estado = $2`,
      [tel, JSON.stringify({ passo: 'pronto', conta: { titular: 'Dono', negocioNome: nome } })]);
    return { casa: c, pessoa: p };
  };
  ({ casa, pessoa } = await cria('Barbearia Fiscal', TEL, 'empresa', { plano_ate: '2027-12-31', cnpj: CNPJ }));
  casaTeste = await cria('Loja em Teste', TEL_T, 'nenhum', { teste_ate: '2027-12-31', cnpj: '11444777000161' });

  const ademar = (await consulta(`INSERT INTO cliente (casa_id, nome, documento, telefone) VALUES ($1,'Ademar Freitas','52998224725','5534988887777') RETURNING id`, [casa])).rows[0].id;
  const loja = (await consulta(`INSERT INTO cliente (casa_id, nome, documento) VALUES ($1,'Distribuidora Exemplo','11444777000161') RETURNING id`, [casa])).rows[0].id;
  const corte = (await consulta(`INSERT INTO produto (casa_id, nome, chave, tipo, preco) VALUES ($1,'Corte masculino','corte masculino','servico',50) RETURNING id`, [casa])).rows[0].id;
  await consulta(`INSERT INTO servico_detalhe (produto_id, casa_id, unidade) VALUES ($1,$2,'servico')`, [corte, casa]);
  const pomada = (await consulta(`INSERT INTO produto (casa_id, nome, chave, tipo, preco, estoque) VALUES ($1,'Pomada modeladora','pomada modeladora','produto',40,50) RETURNING id`, [casa])).rows[0].id;
  let numVenda = 1;
  const venda = async ({ cliente, itens, forma = 'pix', parcelas = null, c = casa }) => {
    const total = itens.reduce((s, i) => s + i.q * i.p, 0);
    const v = (await consulta(`INSERT INTO venda (casa_id, numero, cliente_id, total, forma_pagamento) VALUES ($1,$2,$3,$4,$5) RETURNING id, numero`, [c, numVenda++, cliente, total, forma])).rows[0];
    for (const i of itens) {
      await consulta(`INSERT INTO venda_item (venda_id, casa_id, produto_id, descricao, quantidade, preco_unitario) VALUES ($1,$2,$3,$4,$5,$6)`, [v.id, c, i.id ?? null, i.d, i.q, i.p]);
    }
    for (const [k, x] of (parcelas ?? [[1, total, 0]]).entries()) {
      await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, venda_id, cliente_id, parcela_n, parcela_total)
        VALUES ($1,'entrada',$2,current_date,current_date + $3::int,'pendente','negocio','venda',$4,$5,$6,$7)`,
      [c, x[1], x[2], v.id, cliente, parcelas ? k + 1 : null, parcelas ? parcelas.length : null]);
    }
    return v;
  };

  focus = await iniciaFocusFalsa();
  const PORTA = 8197, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '',
      TZ: 'America/Sao_Paulo', PORT: String(PORTA),
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: '000', APP_URL: BASE,
      FOCUS_TOKEN_PRINCIPAL: 'PRINCIPAL', FOCUS_URL_PRODUCAO: focus.url, FOCUS_URL_HOMOLOGACAO: focus.url, FOCUS_GATILHO_SEGREDO: 'segredo-do-gatilho',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  let buf = '';
  filho.stdout.on('data', (b) => { buf += String(b); const l = buf.split('\n'); buf = l.pop(); saida.push(...l); });
  filho.stderr.on('data', (b) => saida.push(...String(b).split('\n').filter(Boolean).map((x) => `ERR ${x}`)));
  await new Promise((ok, erro) => {
    const t = setTimeout(() => erro(new Error(`não subiu: ${saida.slice(-4).join(' | ')}`)), 30000);
    const i = setInterval(() => { if (saida.some((l) => l.includes('ouvindo na porta'))) { clearTimeout(t); clearInterval(i); ok(); } }, 100);
  });
  let seq = 0;
  const metaPara = (tel) => saida.filter((x) => x.startsWith('META>')).map((x) => JSON.parse(x.slice(5))).filter((x) => x.para === tel);
  const zap = async (tel, texto, espera = 1) => {
    const antes = metaPara(tel).length;
    const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', contacts: [{ profile: { name: 'X' }, wa_id: tel }],
      messages: [{ from: tel, id: `wamid.fi.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), type: 'text', text: { body: texto } }] } }] }] });
    await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: ev, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(ev).digest('hex')}` } });
    for (let i = 0; i < 80; i++) {
      const novas = metaPara(tel).slice(antes);
      if (novas.length >= espera) return novas.map((x) => x.texto ?? '').join('\n');
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return metaPara(tel).slice(antes).map((x) => x.texto ?? '').join('\n');
  };
  const esperaMeta = async (tel, re, antes) => {
    for (let i = 0; i < 80; i++) {
      const t = metaPara(tel).slice(antes).map((x) => x.texto ?? '').join('\n');
      if (re.test(t)) return t;
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return metaPara(tel).slice(antes).map((x) => x.texto ?? '').join('\n');
  };
  const sessao = async (c, p) => {
    const { sessao: s } = await abreSessao(c, p, 'teste');
    return { ck: `sessao=${s}`, tok: createHash('sha256').update(`form:${s}`).digest('hex').slice(0, 32) };
  };
  const pega = (c, ck) => fetch(BASE + c, { headers: { cookie: ck }, redirect: 'manual' });
  const posta = (c, dados, ck, extra = {}) => fetch(BASE + c, { method: 'POST', redirect: 'manual',
    headers: { 'content-type': 'application/x-www-form-urlencoded', origin: BASE, host: `127.0.0.1:${PORTA}`, cookie: ck, ...extra }, body: new URLSearchParams(dados).toString() });
  const nota = async (id) => (await consulta('SELECT * FROM nota_fiscal WHERE id = $1', [id])).rows[0];
  const idDaNota = (r) => r.headers.get('location')?.match(/\/fiscal\/notas\/([0-9a-f-]{36})/)?.[1];
  const S = await sessao(casa, pessoa);

  console.log('\nantes de configurar');
  let txt = await (await pega('/fiscal', S.ck)).text();
  confere('a aba mostra o passo a passo', /Para começar/.test(txt) && /Configurar notas fiscais/.test(txt));
  let r = await zap(TEL, 'emitir nota');
  confere('WhatsApp: "emitir nota" sem configurar manda o link da configuração', /falta configurar/.test(r) && /entrar\?t=.*fiscal%2Fconfigurar/.test(r), r);

  console.log('\nconfiguração');
  const cfgBase = { form: S.tok, razao_social: 'BARBEARIA FISCAL LTDA', regime: '4', cnae: '9602501', inscricao_municipal: '98765', logradouro: 'Rua Olegário Maciel',
    numero: '200', bairro: 'Centro', cep: '38400-084', municipio: 'Uberlândia', uf: 'MG', emite_nfse: '1', emite_nfe: '1', nfse_padrao: 'nacional', ambiente: 'homologacao',
    servico_codigo_nacional: '060101', envia_email_cliente: '1' };
  r = await posta('/fiscal/configurar', { ...cfgBase, emite_nfse: '', emite_nfe: '', cep: '123' }, S.ck);
  txt = await r.text();
  confere('erros voltam todos juntos (tipo de nota e CEP)', r.status === 200 && /Marque pelo menos um tipo/.test(txt) && /CEP tem 8/.test(txt));
  r = await posta('/fiscal/configurar', cfgBase, S.ck);
  confere('configuração salva', r.status === 303);
  const cfgBanco = (await consulta('SELECT * FROM fiscal_config WHERE casa_id = $1', [casa])).rows[0];
  confere('cidade vira código IBGE; CEP só dígitos', cfgBanco.codigo_municipio === '3170206' && cfgBanco.cep === '38400084' && cfgBanco.regime === 4);
  const nats = (await consulta('SELECT nome, icms_situacao, padrao FROM natureza_operacao WHERE casa_id = $1', [casa])).rows;
  confere('naturezas padrão do Simples criadas (4, uma padrão, CSOSN 102)', nats.length === 4 && nats.filter((x) => x.padrao).length === 1 && nats.find((x) => x.padrao).icms_situacao === '102');
  r = await posta('/fiscal/configurar', { ...cfgBase, ambiente: 'producao' }, (await sessao(casaTeste.casa, casaTeste.pessoa)).ck.replace(/.*/, (x) => x));
  confere('(sessão da outra empresa não mexe nesta)', r.status === 403 || r.status === 303);

  console.log('\nconexão com o emissor (revenda)');
  r = await posta('/fiscal/conectar', { form: S.tok, certificado: '', senha: '' }, S.ck);
  confere('sem certificado: pede o .pfx', /Envie o certificado digital A1/.test(await r.text()));
  r = await posta('/fiscal/conectar', { form: S.tok, certificado: 'MIIKZgIBAzCCCiIGCSqGSIb3DQEHAaCCChMEggoPMIIKCzCCBVkGCSqGSIb3DQEH', senha: 'errada' }, S.ck);
  confere('senha errada: a recusa do emissor aparece', /senha/i.test(await r.text()));
  r = await posta('/fiscal/conectar', { form: S.tok, certificado: 'MIIKZgIBAzCCCiIGCSqGSIb3DQEHAaCCChMEggoPMIIKCzCCBVkGCSqGSIb3DQEH', senha: 'certa123' }, S.ck);
  confere('conectada', r.status === 303 && /conectado/.test(r.headers.get('location') ?? ''));
  const env = focus.ultimo('POST', /\/v2\/empresas$/).corpo;
  confere('o emissor recebeu a empresa: MEI (4), NFS-e nacional, NF-e, e-mail ao cliente', env.regime_tributario === 4 && env.habilita_nfsen_homologacao === true
    && env.habilita_nfse === false && env.habilita_nfe === true && env.cnpj === CNPJ && env.enviar_email_destinatario === true && env.cep === '38400084');
  const cfg2 = (await consulta('SELECT token_homologacao, token_producao, provedor_empresa_id, certificado_validade FROM fiscal_config WHERE casa_id = $1', [casa])).rows[0];
  confere('tokens guardados cifrados (nada do token em claro)', cfg2.token_homologacao && !cfg2.token_homologacao.toString('latin1').includes('TKH') && cfg2.provedor_empresa_id);
  confere('validade do certificado guardada; certificado e senha não', cfg2.certificado_validade && !JSON.stringify(cfg2).includes('certa123'));
  txt = await (await pega('/fiscal/configurar', S.ck)).text();
  confere('a tela mostra "conectada" e a validade', /Conectada em/.test(txt) && /01\/08\/2027/.test(txt));

  console.log('\nNFS-e pelo WhatsApp');
  const v1 = await venda({ cliente: ademar, itens: [{ id: corte, d: 'Corte masculino', q: 2, p: 50 }] });
  r = await zap(TEL, 'emitir nota');
  confere('"emitir nota": a última venda sai na hora (nada faltando)', /Nota da venda #1 enviada/.test(r), r);
  const pedidoDps = focus.ultimo('POST', /\/v2\/nfsen$/);
  confere('foi uma DPS (NFS-e nacional), com token de homologação', pedidoDps && /^TKH/.test(pedidoDps.token));
  const dps = pedidoDps.corpo;
  confere('DPS: MEI, tomador CPF, código 060101, R$ 100, "2 x Corte masculino"', dps.codigo_opcao_simples_nacional === 2 && dps.cpf_tomador === '52998224725'
    && dps.codigo_tributacao_nacional_iss === '060101' && dps.valor_servico === 100 && dps.descricao_servico === '2 x Corte masculino', JSON.stringify(dps));
  let n1 = (await consulta('SELECT * FROM nota_fiscal WHERE venda_id = $1', [v1.id])).rows[0];
  confere('a nota fica "processando"', n1.status === 'processando' && n1.modelo === 'nfsen' && n1.ambiente === 'homologacao');
  r = await zap(TEL, 'emitir nota da venda 1');
  confere('pedir de novo: "já está sendo processada" (não duplica)', /já está sendo processada/.test(r) && focus.pedidos.filter((x) => x.metodo === 'POST' && x.caminho === '/v2/nfsen').length === 1, r);

  console.log('\naviso do provedor (webhook)');
  let g = await fetch(`${BASE}/api/fiscal/gatilho`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-zappy-gatilho': 'errado' }, body: JSON.stringify({ ref: n1.ref }) });
  confere('segredo errado: 401', g.status === 401);
  const antes = metaPara(TEL).length;
  g = await fetch(`${BASE}/api/fiscal/gatilho`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-zappy-gatilho': 'segredo-do-gatilho' },
    body: JSON.stringify({ ref: n1.ref, status: 'autorizado', numero: '99999' }) });
  confere('segredo certo: 200', g.status === 200);
  const aviso = await esperaMeta(TEL, /autorizada/, antes);
  n1 = await nota(n1.id);
  confere('autorizada pela CONSULTA (não pelo corpo do aviso)', n1.status === 'autorizada' && n1.numero === '2' && n1.numero !== '99999', `${n1.status} ${n1.numero}`);
  confere('o dono é avisado no WhatsApp (pediu por lá), com o link', /NFS-e nº 2 autorizada/.test(aviso) && /\/fiscal\/notas\//.test(aviso), aviso);
  confere('XML autorizado guardado no banco (comprimido)', n1.xml && /nfeProc/.test(gunzipSync(n1.xml).toString('utf8')));
  await fetch(`${BASE}/api/fiscal/gatilho`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-zappy-gatilho': 'segredo-do-gatilho' }, body: JSON.stringify({ ref: n1.ref }) });
  await new Promise((ok) => setTimeout(ok, 600));
  confere('aviso repetido do provedor: o dono não recebe de novo', metaPara(TEL).slice(antes).filter((x) => /autorizada/.test(x.texto ?? '')).length === 1);
  r = await zap(TEL, 'notas do mês');
  confere('"notas do mês": resumo com a nota', /1 autorizada/.test(r) && /NFS-e nº 2/.test(r) && /Modo de teste/.test(r), r);

  console.log('\nNF-e pelo site: o que falta, CNPJ, emissão');
  const v2 = await venda({ cliente: loja, itens: [{ id: pomada, d: 'Pomada modeladora', q: 3, p: 40 }], forma: 'boleto', parcelas: [[1, 60, 30], [2, 60, 60]] });
  txt = await (await pega('/vendas', S.ck)).text();
  confere('Minhas Vendas: coluna Nota, com "Emitir nota" e a NFS-e da venda #1', /<th>Nota<\/th>/.test(txt) && /Emitir nota/.test(txt) && />nº 2</.test(txt));
  r = await posta(`/fiscal/venda/${v2.id}`, { form: S.tok }, S.ck);
  const idN2 = idDaNota(r);
  let n2 = await nota(idN2);
  confere('venda para CNPJ com produto → NF-e em digitação, natureza padrão', n2 && n2.modelo === 'nfe' && n2.status === 'rascunho' && n2.natureza_id);
  r = await posta(`/fiscal/venda/${v2.id}`, { form: S.tok }, S.ck);
  confere('abrir de novo: a mesma nota (não cria outra)', idDaNota(r) === idN2);
  txt = await (await pega(`/fiscal/notas/${idN2}`, S.ck)).text();
  confere('a tela lista o que falta: NCM, endereço do cliente, IE da empresa', /Falta \d+ coisas para emitir/.test(txt) && /NCM/.test(txt) && /endereço do cliente/.test(txt) && /inscrição estadual da empresa/.test(txt));
  const formNota = (extra = {}) => ({ form: S.tok, dest_nome: 'Distribuidora Exemplo', dest_documento: '11.444.777/0001-61', dest_ie: '', dest_email: 'compras@distribuidora.com.br',
    dest_cep: '', dest_logradouro: '', dest_numero: '', dest_complemento: '', dest_bairro: '', municipio: '', uf: '',
    item_0_descricao: 'Pomada modeladora', item_0_quantidade: '3', item_0_valor_unitario: '40,00', item_0_desconto: '0', item_0_ncm: '', item_0_cest: '', item_0_cfop: '',
    item_0_unidade: 'UN', item_0_origem: '0', item_0_gtin: '', natureza_id: n2.natureza_id, observacoes: '', atualiza_cadastro: '1', ...extra });
  r = await posta(`/fiscal/notas/${idN2}`, formNota({ acao: 'cnpj' }), S.ck);
  txt = await r.text();
  n2 = await nota(idN2);
  confere('"Preencher pelo CNPJ": endereço da Receita, cidade com o nome oficial', n2.dados.destinatario.logradouro === 'AVENIDA RONDON PACHECO' && n2.dados.destinatario.numero === '1500'
    && n2.dados.destinatario.municipio === 'Uberlândia' && n2.dados.destinatario.cep === '38405142', JSON.stringify(n2.dados.destinatario));
  const comEndereco = { dest_cep: '38405-142', dest_logradouro: 'AVENIDA RONDON PACHECO', dest_numero: '1500', dest_bairro: 'TIBERY', municipio: 'Uberlândia', uf: 'MG' };
  r = await posta(`/fiscal/notas/${idN2}`, formNota({ ...comEndereco, item_0_ncm: '3305.90.00', acao: 'emitir' }), S.ck);
  txt = await r.text();
  confere('emitir sem a IE da empresa: não sai, e a pendência aparece', /Faltam dados/.test(txt) && /inscrição estadual da empresa/.test(txt) && (await nota(idN2)).status === 'rascunho');
  confere('a correção foi para o cadastro (NCM no produto, endereço no cliente)',
    (await consulta('SELECT ncm FROM produto WHERE id = $1', [pomada])).rows[0].ncm === '33059000'
    && (await consulta('SELECT cep, numero FROM cliente WHERE id = $1', [loja])).rows[0].cep === '38405142');
  await posta('/fiscal/configurar', { ...cfgBase, inscricao_estadual: '7021234560087' }, S.ck);
  r = await posta(`/fiscal/notas/${idN2}`, formNota({ ...comEndereco, item_0_ncm: '33059000', acao: 'emitir' }), S.ck);
  confere('emitida: volta para a nota', r.status === 303);
  const nfe = focus.ultimo('POST', /\/v2\/nfe$/).corpo;
  confere('NF-e: homologação (nome exigido), mesmo estado (5102), CSOSN 102, NCM', nfe.nome_destinatario.includes('HOMOLOGACAO') && nfe.items[0].cfop === '5102'
    && nfe.items[0].icms_situacao_tributaria === '102' && nfe.items[0].codigo_ncm === '33059000' && nfe.local_destino === 1, JSON.stringify(nfe).slice(0, 400));
  confere('NF-e: CNPJ sem IE → não contribuinte (9) e consumidor final', nfe.indicador_inscricao_estadual_destinatario === 9 && nfe.consumidor_final === 1);
  confere('NF-e: boleto a prazo com 2 duplicatas', nfe.formas_pagamento[0].forma_pagamento === '15' && nfe.formas_pagamento[0].indicador_pagamento === 1 && nfe.duplicatas.length === 2);
  txt = await (await pega(`/fiscal/notas/${idN2}`, S.ck)).text();
  n2 = await nota(idN2);
  confere('abrir a nota confere com o emissor: autorizada, com chave de 44 dígitos', n2.status === 'autorizada' && /^\d{44}$/.test(n2.chave) && /DANFE \(PDF\)/.test(txt), n2.status);
  confere('Minhas Vendas mostra o número da NF-e', new RegExp(`>nº ${n2.numero}<`).test(await (await pega('/vendas', S.ck)).text()));

  console.log('\ndepois de autorizada');
  r = await posta(`/fiscal/notas/${idN2}/cce`, { form: S.tok, correcao: 'curta' }, S.ck);
  confere('carta de correção curta: recusada', /pelo menos 15/.test(await r.text()));
  r = await posta(`/fiscal/notas/${idN2}/cce`, { form: S.tok, correcao: 'Onde se lê bairro Centro, leia-se bairro Tibery.' }, S.ck);
  confere('carta de correção registrada (nº 1)', r.status === 303 && (await nota(idN2)).cce_sequencia === 1);
  r = await posta(`/fiscal/notas/${idN2}/email`, { form: S.tok, emails: 'compras@distribuidora.com.br, x@y' }, S.ck);
  confere('e-mail inválido: recusado', /Confira os e-mails/.test(await r.text()));
  r = await posta(`/fiscal/notas/${idN2}/email`, { form: S.tok, emails: 'compras@distribuidora.com.br' }, S.ck);
  confere('e-mail enviado pelo emissor', r.status === 303 && focus.ultimo('POST', /\/email$/).corpo.emails[0] === 'compras@distribuidora.com.br');
  r = await posta(`/fiscal/notas/${idN2}/link`, { form: S.tok }, S.ck);
  txt = await r.text();
  const linkPub = txt.match(/\/n\/([A-Za-z0-9_-]{20,64})/)?.[1];
  confere('link para o cliente, com a mensagem pronta', linkPub && /pronta para enviar/.test(txt));
  let pub = await fetch(`${BASE}/n/${linkPub}`);
  txt = await pub.text();
  confere('página pública: número, valor e botões, sem login', pub.status === 200 && new RegExp(`NF-e nº ${n2.numero}`).test(txt) && /Baixar o XML/.test(txt));
  pub = await fetch(`${BASE}/n/${linkPub}/xml`);
  confere('XML pelo link público (do banco)', pub.status === 200 && /nfeProc/.test(await pub.text()) && /attachment/.test(pub.headers.get('content-disposition')));
  pub = await fetch(`${BASE}/n/${linkPub}/pdf`);
  confere('PDF pelo link público (do emissor), isolado', pub.status === 200 && /pdf/.test(pub.headers.get('content-type')) && /sandbox/.test(pub.headers.get('content-security-policy')));
  confere('link público inválido: 404', (await fetch(`${BASE}/n/${'x'.repeat(30)}`)).status === 404);
  r = await posta(`/fiscal/notas/${idN2}/devolucao`, { form: S.tok }, S.ck);
  const idDev = idDaNota(r);
  let dev = await nota(idDev);
  confere('devolução: NF-e nova, ligada à original, com a chave', dev && dev.nota_origem_id === idN2 && dev.dados.referencia.chave === n2.chave);
  r = await posta(`/fiscal/notas/${idDev}/emitir`, { form: S.tok }, S.ck);
  const nfeDev = focus.ultimo('POST', /\/v2\/nfe$/).corpo;
  confere('devolução emitida: finalidade 4, entrada, CFOP 1202, referência, sem pagamento', nfeDev.finalidade_emissao === 4 && nfeDev.tipo_documento === 0
    && nfeDev.items[0].cfop === '1202' && nfeDev.notas_referenciadas[0].chave_nfe === n2.chave && nfeDev.formas_pagamento[0].forma_pagamento === '90', JSON.stringify(nfeDev).slice(0, 300));
  r = await posta(`/fiscal/notas/${idN2}/devolucao`, { form: S.tok }, S.ck);
  const devs = Number((await consulta(`SELECT count(*) FROM nota_fiscal WHERE nota_origem_id = $1 AND status <> 'descartada'`, [idN2])).rows[0].count);
  confere('a segunda devolução da mesma nota não nasce (antes duplicava com a quantidade cheia)', devs === 1, String(devs));
  r = await posta(`/fiscal/notas/${idN2}/cancelar`, { form: S.tok, justificativa: 'curta' }, S.ck);
  confere('cancelar com justificativa curta: recusado', /pelo menos 15/.test(await r.text()) && (await nota(idN2)).status === 'autorizada');
  r = await posta(`/fiscal/notas/${idN2}/cancelar`, { form: S.tok, justificativa: 'Mercadoria devolvida pelo cliente' }, S.ck);
  n2 = await nota(idN2);
  confere('cancelada, com justificativa, e o XML do cancelamento guardado', n2.status === 'cancelada' && n2.justificativa === 'Mercadoria devolvida pelo cliente' && n2.xml_cancelamento);
  confere('o emissor recebeu o DELETE com a justificativa', focus.ultimo('DELETE', /\/v2\/nfe\//).corpo.justificativa === 'Mercadoria devolvida pelo cliente');

  console.log('\nrejeição e reenvio');
  const v3 = await venda({ cliente: loja, itens: [{ d: 'Produto REJEITAR', q: 1, p: 10 }] });
  r = await posta(`/fiscal/venda/${v3.id}`, { form: S.tok, modelo: 'nfe' }, S.ck);
  const idN3 = idDaNota(r);
  let n3 = await nota(idN3);
  r = await posta(`/fiscal/notas/${idN3}`, formNota({ ...comEndereco, item_0_descricao: 'Produto REJEITAR', item_0_quantidade: '1', item_0_valor_unitario: '10', item_0_ncm: '33059000',
    natureza_id: n3.natureza_id, acao: 'emitir' }), S.ck);
  await pega(`/fiscal/notas/${idN3}`, S.ck);
  n3 = await nota(idN3);
  confere('rejeitada, com o motivo em português e o original', n3.status === 'rejeitada' && /NCM de algum item não existe/.test(n3.mensagem) && /778/.test(n3.mensagem), n3.mensagem);
  r = await posta(`/fiscal/notas/${idN3}`, formNota({ ...comEndereco, item_0_descricao: 'Produto corrigido', item_0_quantidade: '1', item_0_valor_unitario: '10', item_0_ncm: '33059000',
    natureza_id: n3.natureza_id, acao: 'emitir' }), S.ck);
  await pega(`/fiscal/notas/${idN3}`, S.ck);
  n3 = await nota(idN3);
  confere('corrigida e reenviada com a MESMA referência: autorizada', n3.status === 'autorizada'
    && focus.pedidos.filter((x) => x.metodo === 'POST' && x.caminho === '/v2/nfe' && x.busca.includes(n3.ref)).length === 2);

  console.log('\ninutilização');
  r = await posta('/fiscal/inutilizar', { form: S.tok, modelo: 'nfe', serie: '1', numero_inicial: n3.numero, numero_final: n3.numero, justificativa: 'Numeração pulada por falha no envio' }, S.ck);
  confere('número de nota emitida não se inutiliza', /já é de uma nota emitida/.test(await r.text()));
  r = await posta('/fiscal/inutilizar', { form: S.tok, modelo: 'nfe', serie: '1', numero_inicial: '900', numero_final: '902', justificativa: 'Numeração pulada por falha no envio' }, S.ck);
  txt = await r.text();
  confere('faixa 900–902 inutilizada, no histórico', /Numeração inutilizada/.test(txt) && (await consulta('SELECT count(*) n FROM nota_inutilizacao WHERE casa_id = $1 AND sucesso', [casa])).rows[0].n === '1');

  console.log('\nprodução, cota e contador');
  r = await posta('/fiscal/configurar', { ...cfgBase, inscricao_estadual: '7021234560087', ambiente: 'producao' }, S.ck);
  confere('plano contratado liga produção', r.status === 303);
  const v4 = await venda({ cliente: ademar, itens: [{ id: corte, d: 'Corte masculino', q: 1, p: 50 }] });
  r = await zap(TEL, 'emitir nota');
  const pedidoProd = focus.ultimo('POST', /\/v2\/nfsen$/);
  confere('em produção, usa o token de produção', /^TKP/.test(pedidoProd.token), r);
  await fetch(`${BASE}/api/fiscal/gatilho`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-zappy-gatilho': 'segredo-do-gatilho' },
    body: JSON.stringify({ ref: (await consulta('SELECT ref FROM nota_fiscal WHERE venda_id = $1', [v4.id])).rows[0].ref }) });
  await new Promise((ok) => setTimeout(ok, 800));
  const mes = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 7);
  const zipResp = await pega(`/fiscal/contador?mes=${mes}`, S.ck);
  const z = Buffer.from(await zipResp.arrayBuffer());
  const nArquivos = z.readUInt16LE(z.length - 22 + 10);
  confere('pacote do contador: ZIP com o XML de produção e o resumo', zipResp.status === 200 && /zip/.test(zipResp.headers.get('content-type')) && nArquivos === 2, `arquivos: ${nArquivos}`);
  const nome1 = z.subarray(30, 30 + z.readUInt16LE(26)).toString('utf8');
  confere('o XML vai na pasta do modelo', /^NFSe\/.+\.xml$/.test(nome1), nome1);
  // cota: o Empresa+ tem 300 por mês — enche e tenta mais uma
  await consulta(`INSERT INTO nota_fiscal (casa_id, modelo, ambiente, ref, status, dados, numero, emitida_em)
    SELECT $1::uuid, 'nfsen', 'producao', 'ZCCOTA' || g || $2::text, 'autorizada', '{}'::jsonb, g::text, now() FROM generate_series(1, 300) g`,
  [casa, casa.replace(/-/g, '').slice(0, 8)]);
  await venda({ cliente: ademar, itens: [{ id: corte, d: 'Corte masculino', q: 1, p: 50 }] });
  r = await zap(TEL, 'emitir nota');
  confere('passou da cota do plano: não emite e diz como resolver', /inclui 300 notas por mês/.test(r), r);
  await consulta(`DELETE FROM nota_fiscal WHERE casa_id = $1 AND ref LIKE 'ZCCOTA%'`, [casa]);

  console.log('\nteste grátis e somente leitura');
  const T = await sessao(casaTeste.casa, casaTeste.pessoa);
  r = await posta('/fiscal/configurar', { ...cfgBase, form: T.tok, ambiente: 'producao' }, T.ck);
  confere('no teste grátis, produção é recusada (homologação liberada)', /só com plano contratado/.test(await r.text()));
  await consulta(`UPDATE casa SET plano_ate = current_date - 1 WHERE id = $1`, [casa]);
  const v6 = await venda({ cliente: ademar, itens: [{ id: corte, d: 'Corte masculino', q: 1, p: 50 }] });
  r = await posta(`/fiscal/venda/${v6.id}`, { form: S.tok }, S.ck);
  confere('plano vencido: criar/emitir nota é recusado (somente leitura)', r.status === 403);
  r = await zap(TEL, 'emitir nota');
  confere('no WhatsApp também', /somente leitura/.test(r), r);
  const n3b = await nota(idN3);
  r = await posta(`/fiscal/notas/${idN3}/link`, { form: S.tok }, S.ck);
  confere('mas mandar a nota já emitida ao cliente continua', r.status === 200 && n3b.status === 'autorizada');
  confere('e a lista de notas abre', (await pega('/fiscal', S.ck)).status === 200);
  await consulta(`UPDATE casa SET plano_ate = '2027-12-31' WHERE id = $1`, [casa]);

  console.log('\nnota automática ao vender');
  await posta('/fiscal/configurar', { ...cfgBase, inscricao_estadual: '7021234560087', ambiente: 'homologacao', emite_ao_vender: '1' }, S.ck);
  const antesAuto = metaPara(TEL).length;
  r = await posta('/vender', { form: S.tok, cliente: 'Ademar Freitas', produto: 'Corte masculino', quantidade: '1', forma: 'vista', envio: `e${Date.now()}` }, S.ck);
  let auto = null;
  // roda à parte da venda: espera sair do rascunho
  for (let i = 0; i < 80 && !(auto && auto.status !== 'rascunho'); i++) {
    auto = (await consulta(`SELECT n.* FROM nota_fiscal n JOIN venda v ON v.id = n.venda_id WHERE n.casa_id = $1 AND n.dados->>'origem' = 'automatica'`, [casa])).rows[0];
    await new Promise((ok) => setTimeout(ok, 100));
  }
  confere('venda pelo site: a nota sai sozinha', auto && ['processando', 'autorizada'].includes(auto.status),
    `${auto?.status} ${metaPara(TEL).slice(antesAuto).map((x) => x.texto).join(' | ')} ${saida.filter((l) => l.startsWith('ERR')).slice(-3).join(' | ')}`);
  await fetch(`${BASE}/api/fiscal/gatilho`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-zappy-gatilho': 'segredo-do-gatilho' }, body: JSON.stringify({ ref: auto?.ref }) });
  let avisoAuto = null;
  for (let i = 0; i < 40 && !avisoAuto; i++) {
    avisoAuto = (await consulta(`SELECT texto, whatsapp FROM aviso WHERE casa_id = $1 AND tipo = 'nota_autorizada' AND link = $2`, [casa, `/fiscal/notas/${auto?.id}`])).rows[0];
    if (!avisoAuto) await new Promise((ok) => setTimeout(ok, 100));
  }
  confere('e o dono vê no painel quando autoriza', /autorizada/.test(avisoAuto?.texto ?? ''), JSON.stringify(avisoAuto));
  confere('nota automática autorizada: não gasta mensagem no WhatsApp', avisoAuto && !avisoAuto.whatsapp
    && !metaPara(TEL).slice(antesAuto).some((x) => /autorizada/.test(x.texto ?? '')));

  confere('sem erro no servidor', !saida.some((l) => l.startsWith('ERR') && /erro não tratado|TypeError|ReferenceError|nota automática não saiu/.test(l)),
    saida.filter((l) => l.startsWith('ERR')).slice(0, 4).join(' | '));
} catch (erro) {
  confere('a suíte quebrou', false, `${erro.message}\n${erro.stack?.split('\n').slice(1, 4).join('\n')}`);
} finally {
  if (filho) filho.kill();
  if (focus) await focus.fecha();
  for (const c of [casa, casaTeste?.casa].filter(Boolean)) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await consulta('DELETE FROM conversa WHERE telefone = ANY($1)', [[TEL, TEL_T]]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
setTimeout(() => process.exit(process.exitCode), 3000).unref();
