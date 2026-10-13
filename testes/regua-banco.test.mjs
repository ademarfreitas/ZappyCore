/**
 * Régua de cobrança contra o banco (cobranca/regua.js), com envio falso:
 * cada etapa sai uma vez, conta paga para a régua, parcela da maquininha não
 * é cobrada, o SAIR bloqueia (régua e campanha), nada sai com a régua
 * desligada nem fora do horário, e o modo "aprovar" monta a lista do dono.
 */
import { spawn } from 'node:child_process';
import { createHmac } from 'node:crypto';
const { consulta, fecha } = await import('../src/banco.js');
const R = await import('../src/cobranca/regua.js');
const { clientesComMedidas } = await import('../src/crm/metricas.js');
const { filaDaCampanha } = await import('../src/crm/campanhas.js');
const { paginaRegua } = await import('../src/cobranca/html.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
const V = '2026-11-10';                       // o vencimento das contas
const dia = (n) => new Date(Date.parse(`${V}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const TERCA_10H = new Date('2026-10-13T13:00:00Z');    // terça, 10h em Brasília
const DOMINGO = new Date('2026-10-11T13:00:00Z');
const TERCA_21H = new Date('2026-10-14T00:30:00Z');
const MODELO = 'cobranca_teste';
const NOMES = ['Loja Régua', 'Loja Desligada', 'Loja Aprova'];

// envio falso: guarda o que sairia
const saidas = [];
let falhaNoEnvio = false;
const envia = { modelo: async (para, nome, params) => { if (falhaNoEnvio) return false; saidas.push({ para, nome, params }); return true; } };
const de = (tel) => saidas.filter((s) => s.para === tel);
let filho = null;

const casa = async (nome, cfg, pix = null) => (await consulta(
  `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate, pix_chave, regua_cobranca)
   VALUES ($1, $1, 'ambos', false, false, 'crm', '2099-12-31', $2, $3) RETURNING id`, [nome, pix, JSON.stringify(cfg)])).rows[0].id;
const cliente = async (c, nome, telefone) => (await consulta(
  'INSERT INTO cliente (casa_id, nome, telefone) VALUES ($1, $2, $3) RETURNING id', [c, nome, telefone])).rows[0].id;
const conta = async (c, cl, valor, venc, extra = {}) => (await consulta(
  `INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado, cliente_id, auto_liquida)
   VALUES ($1, 'entrada', $2, $3, $3, 'pendente', 'negocio', 'venda', 0, $4, $5) RETURNING id`,
  [c, valor, venc, cl, extra.auto ?? false])).rows[0].id;
const paga = (m) => consulta(`UPDATE movimento SET situacao = 'baixado', valor_baixado = valor, baixado_em = data_caixa WHERE id = $1`, [m]);

try {
  await consulta('DELETE FROM casa WHERE negocio_nome = ANY($1)', [NOMES]);

  console.log('\nfunções puras');
  confere('etapas padrão D-3, no dia, D+3, D+7', JSON.stringify(R.configDaRegua({}).etapas) === '[-3,0,3,7]' && R.configDaRegua({}).ligada === false && R.configDaRegua({}).modo === 'aprovar');
  confere('etapa do dia: a mais recente dentro da folga', R.etapaDeHoje(-3, [-3, 0, 3, 7]) === -3 && R.etapaDeHoje(4, [-3, 0, 3, 7]) === 3 && R.etapaDeHoje(6, [-3, 0, 3, 7]) === null && R.etapaDeHoje(3, [-3, 0, 3, 7], [3]) === null);
  confere('não volta para uma etapa mais velha', R.etapaDeHoje(1, [-3, 0, 3], [3]) === null);
  confere('horário comercial: terça 10h sim; domingo e 21h não', R.horaComercial(TERCA_10H) && !R.horaComercial(DOMINGO) && !R.horaComercial(TERCA_21H));
  confere('SAIR: só a palavra', R.ehSair('SAIR') && R.ehSair(' sair! ') && R.ehSair('Sair.') && !R.ehSair('quero sair da conta') && !R.ehSair('saída'));
  confere('número com e sem o nono dígito', R.formasDoNumero('553491110003').includes('5534991110003'));
  confere('Pix com o tipo', R.pixDaEmpresa('11.222.333/0001-81') === 'CNPJ 11222333000181');

  // ------------------------------------------------------------ automático
  const A = await casa(NOMES[0], { ligada: true, modo: 'automatico', etapas: [-3, 0, 3, 7] }, '11.222.333/0001-81');
  const ana = await cliente(A, 'Ana Souza', '(34) 99111-0001');
  const bruno = await cliente(A, 'Bruno Lima', '34 99111-0002');
  const carla = await cliente(A, 'Carla Dias', '34 99111-0005');
  const duda = await cliente(A, 'Duda Reis', '34 99111-0003');
  await cliente(A, 'Sem Fone', null);
  const contaAna = await conta(A, ana, 100, V);
  const contaBruno = await conta(A, bruno, 80, V);
  await conta(A, carla, 300, V, { auto: true });        // parcela da maquininha
  await conta(A, duda, 50, V);
  const TA = '5534991110001', TB = '5534991110002', TC = '5534991110005', TD = '5534991110003';

  console.log('\ncada etapa uma vez (de D-6 a D+12, rodando duas vezes por dia)');
  for (let n = -6; n <= 12; n++) {
    if (n === 1) await paga(contaBruno);                 // Bruno paga no dia seguinte ao vencimento
    if (n === -2) {
      // Duda recebeu o lembrete de D-3 e respondeu SAIR (o WhatsApp manda sem o nono dígito)
      const emp = await R.descadastraPorTelefone('553491110003');
      confere('SAIR: descadastra e diz de qual empresa', emp.length === 1 && emp[0] === NOMES[0], JSON.stringify(emp));
      confere('SAIR de quem nunca foi cobrado não faz nada', (await R.descadastraPorTelefone('5511900000000')).length === 0);
    }
    await R.rodaRegua(dia(n), envia, { agora: TERCA_10H, modelo: MODELO });
    await R.rodaRegua(dia(n), envia, { agora: TERCA_10H, modelo: MODELO });
  }
  confere('Ana: 4 mensagens, uma por etapa', de(TA).length === 4, JSON.stringify(de(TA).map((s) => s.params[3])));
  const etapasAna = (await consulta('SELECT etapa FROM regua_envio WHERE movimento_id = $1 ORDER BY etapa', [contaAna])).rows.map((x) => x.etapa);
  confere('etapas gravadas -3, 0, 3, 7', JSON.stringify(etapasAna) === '[-3,0,3,7]', JSON.stringify(etapasAna));
  const p0 = de(TA)[0]?.params ?? [];
  confere('mensagem-modelo: nome, empresa, valor, prazo e Pix', p0[0] === 'Ana' && p0[1] === NOMES[0] && p0[2] === 'R$ 100,00' && p0[3] === 'vence em 10/11/2026' && p0[4] === 'Para pagar por Pix, a chave é CNPJ 11222333000181.', JSON.stringify(p0));
  confere('no dia: "vence hoje"; D+3: "há 3 dias"', de(TA)[1]?.params[3] === 'vence hoje (10/11/2026)' && de(TA)[2]?.params[3] === 'venceu em 10/11/2026, há 3 dias', JSON.stringify(de(TA).map((s) => s.params[3])));
  confere('Bruno pagou no D+1: só D-3 e no dia', de(TB).length === 2, de(TB).length);
  confere('parcela da maquininha não é cobrada', de(TC).length === 0);
  confere('Duda respondeu SAIR depois do D-3: só 1 mensagem', de(TD).length === 1, de(TD).length);
  confere('cliente sem telefone fica de fora', saidas.every((s) => s.para));

  console.log('\nfalha no envio não gasta a etapa');
  const eva = await cliente(A, 'Eva Melo', '34 99111-0004');
  await conta(A, eva, 40, dia(3));
  falhaNoEnvio = true;
  let r = await R.rodaRegua(dia(0), envia, { agora: TERCA_10H, modelo: MODELO });
  confere('falhou: a etapa não fica gravada', r.falharam >= 1 && (await consulta('SELECT count(*)::int n FROM regua_envio WHERE cliente_id = $1', [eva])).rows[0].n === 0, JSON.stringify(r));
  falhaNoEnvio = false;
  r = await R.rodaRegua(dia(0), envia, { agora: TERCA_10H, modelo: MODELO });
  confere('na próxima rodada sai', de('5534991110004').length === 1);

  console.log('\ncampanha respeita o SAIR');
  const medidas = await clientesComMedidas(A, dia(0));
  const fila = await filaDaCampanha(A, { id: '00000000-0000-0000-0000-000000000000', mensagem: 'Oi {nome}', tipo: 'relacionamento', filtro: {} }, medidas, { empresa: NOMES[0] });
  confere('Duda fora da campanha, os outros dentro', !fila.fila.some((x) => x.id === duda) && fila.fila.some((x) => x.id === ana) && fila.saiu === 1, JSON.stringify({ n: fila.fila.length, saiu: fila.saiu }));

  console.log('\nfora do horário e desligada');
  const antes = saidas.length;
  const fora = await R.rodaRegua(dia(7), envia, { agora: DOMINGO, modelo: MODELO });
  confere('domingo: nada sai', fora.fora && saidas.length === antes);
  const B = await casa(NOMES[1], { ligada: false, modo: 'automatico' });
  const fabio = await cliente(B, 'Fábio', '34 99111-0006');
  await conta(B, fabio, 70, V);
  for (const n of [-3, 0, 3, 7]) await R.rodaRegua(dia(n), envia, { agora: TERCA_10H, modelo: MODELO });
  confere('régua desligada: nada sai para ninguém', de('5534991110006').length === 0 && (await consulta('SELECT count(*)::int n FROM regua_envio WHERE casa_id = $1', [B])).rows[0].n === 0);
  await consulta(`UPDATE casa SET regua_cobranca = '{"ligada":true,"modo":"automatico"}', plano = 'nenhum', plano_ate = NULL WHERE id = $1`, [B]);
  await R.rodaRegua(dia(0), envia, { agora: TERCA_10H, modelo: MODELO });
  confere('conta somente leitura não cobra', de('5534991110006').length === 0);

  console.log('\nmodo "aprovar"');
  const C = await casa(NOMES[2], { ligada: true, modo: 'aprovar', etapas: [0, 3] });
  const gil = await cliente(C, 'Gil Prado', '34 99111-0007');
  const hel = await cliente(C, 'Helena Cruz', '34 99111-0008');
  await conta(C, gil, 120, V);
  await conta(C, gil, 30, dia(-3));         // vencida há 3 dias: entra na mesma mensagem
  const contaHel = await conta(C, hel, 60, V);
  const avisos = [];
  const avisa = async (casaId, t) => { if (casaId === C) avisos.push(t); };
  r = await R.rodaRegua(dia(0), envia, { agora: TERCA_10H, modelo: MODELO, avisa, appUrl: 'https://zappy.teste' });
  await R.rodaRegua(dia(0), envia, { agora: TERCA_10H, modelo: MODELO, avisa, appUrl: 'https://zappy.teste' });
  confere('nada sai sozinho', de('5534991110007').length === 0 && de('5534991110008').length === 0);
  confere('o dono é avisado uma vez no dia, com o link', avisos.length === 1 && avisos[0].includes('2 clientes') && avisos[0].includes('https://zappy.teste/cobranca/regua'), JSON.stringify(avisos));
  let lista = await R.listaParaAprovar(C, dia(0));
  const gGil = lista.find((g) => g.clienteId === gil);
  confere('Gil: as duas contas numa mensagem, total R$ 150', lista.length === 2 && gGil?.itens.length === 2 && gGil.total === 150, JSON.stringify(lista.map((g) => [g.cliente, g.total])));
  confere('o texto é o da cobrança, com o SAIR', gGil.texto.includes('Oi, Gil Prado!') && gGil.texto.includes('Total: R$ 150,00') && gGil.texto.includes('responda SAIR'), gGil.texto);
  const html = paginaRegua({ dono: { nome: 'Dono', negocio: NOMES[2] }, plano: null, nonce: 'n', form: 'f', r: { cfg: R.configDaRegua({ ligada: true }), lista, historico: [], saidos: [], temModelo: true, podeConfigurar: true, temPix: false } });
  confere('a tela mostra a lista com os botões', html.includes('Gil Prado') && html.includes('Enviar pelo Zappy') && html.includes(`/cobranca/regua/${gGil.grupo}/abrir`));

  let d = await R.decideGrupo(C, gGil.grupo, 'aprovado', dia(0), { envia, modelo: MODELO });
  confere('aprovado: sai pelo Zappy', d.ok && de('5534991110007').length === 1 && de('5534991110007')[0].params[2] === 'R$ 150,00', JSON.stringify(d));
  d = await R.decideGrupo(C, gGil.grupo, 'aprovado', dia(0), { envia, modelo: MODELO });
  confere('aprovar de novo não manda duas vezes', !!d.erro && de('5534991110007').length === 1);
  await paga(contaHel);
  const gHel = lista.find((g) => g.clienteId === hel);
  d = await R.decideGrupo(C, gHel.grupo, 'link', dia(0));
  confere('Helena pagou antes da aprovação: não sai', !!d.erro && (await consulta(`SELECT status FROM regua_envio WHERE grupo = $1`, [gHel.grupo])).rows[0].status === 'descartado');
  confere('a lista esvaziou', (await R.listaParaAprovar(C, dia(0))).length === 0);

  // D+3: Gil ainda deve. Pelo WhatsApp do dono, o texto é o de sempre (pede comprovante)
  await R.rodaRegua(dia(3), envia, { agora: TERCA_10H, modelo: MODELO, avisa });
  lista = await R.listaParaAprovar(C, dia(3));
  confere('D+3: Gil volta para a lista (só a conta de hoje-3 já está em D+6, fora)', lista.length === 1 && lista[0].clienteId === gil && lista[0].itens.length === 1, JSON.stringify(lista.map((g) => g.itens.length)));
  d = await R.decideGrupo(C, lista[0].grupo, 'link', dia(3));
  const texto = decodeURIComponent(d.link?.split('text=')[1] ?? '');
  confere('abrir no WhatsApp do dono: wa.me com o texto, sem o SAIR', d.ok && d.link.startsWith('https://wa.me/5534991110007?') && texto.includes('comprovante') && !texto.includes('SAIR'), texto);
  confere('fica registrado como enviado pelo WhatsApp do dono', (await consulta(`SELECT canal FROM regua_envio WHERE grupo = $1`, [lista[0].grupo])).rows[0].canal === 'link');
  // o SAIR só vale para quem foi cobrado PELO ZAPPY: Gil foi (aprovado), então vale
  confere('SAIR de quem recebeu pelo Zappy (aprovado) vale', (await R.descadastraPorTelefone('5534991110007'))[0] === NOMES[2]);

  console.log('\nautomático sem a mensagem-modelo cai para a lista');
  await consulta(`UPDATE casa SET regua_cobranca = '{"ligada":true,"modo":"automatico","etapas":[0,3,7]}' WHERE id = $1`, [C]);
  const ivo = await cliente(C, 'Ivo Leal', '34 99111-0009');
  await conta(C, ivo, 25, dia(7));
  await R.rodaRegua(dia(7), envia, { agora: TERCA_10H, modelo: null });
  confere('sem o modelo, nada sai: vai para aprovar', de('5534991110009').length === 0 && (await R.listaParaAprovar(C, dia(7))).some((g) => g.clienteId === ivo));

  console.log('\nSAIR pelo WhatsApp, com o servidor de verdade e a Meta falsa');
  const PORTA = 8200, BASE = `http://127.0.0.1:${PORTA}`;
  const saida = [];
  filho = spawn(process.execPath, ['--import', new URL('meta-falsa.mjs', import.meta.url).href, 'src/servidor.js'], {
    cwd: 'C:/app/Pessoal',
    env: {
      PATH: process.env.PATH, SystemRoot: process.env.SystemRoot,
      DATABASE_URL: process.env.DATABASE_URL_SERVIDOR || process.env.DATABASE_URL,
      DESCRICAO_CHAVE_1: process.env.DESCRICAO_CHAVE_1 ?? '',
      TZ: 'America/Sao_Paulo', PORT: String(PORTA),
      META_APP_SECRET: 'x', WHATSAPP_VERIFY_TOKEN: 'v', WHATSAPP_TOKEN: 'falso', WHATSAPP_PHONE_NUMBER_ID: 'numero-regua', APP_URL: BASE,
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
  const meta = () => saida.filter((x) => x.startsWith('META>')).map((x) => JSON.parse(x.slice(5)));
  const zap = async (tel, mensagem) => {
    const n0 = meta().length;
    const ev = JSON.stringify({ object: 'whatsapp_business_account', entry: [{ id: '0', changes: [{ field: 'messages', value: {
      messaging_product: 'whatsapp', metadata: { phone_number_id: 'numero-regua', display_phone_number: '5534999990000' },
      contacts: [{ profile: { name: 'X' }, wa_id: tel }],
      messages: [{ from: tel, id: `wamid.regua.${Date.now()}.${seq++}`, timestamp: String(Math.floor(Date.now() / 1000)), ...mensagem }] } }] }] });
    await fetch(`${BASE}/api/whatsapp`, { method: 'POST', body: ev, headers: { 'content-type': 'application/json', 'x-hub-signature-256': `sha256=${createHmac('sha256', 'x').update(ev).digest('hex')}` } });
    for (let i = 0; i < 60; i++) {
      if (meta().length > n0) return meta().slice(n0).map((x) => JSON.stringify(x)).join(' ');
      await new Promise((ok) => setTimeout(ok, 100));
    }
    return '';
  };
  await consulta('DELETE FROM conversa WHERE telefone = ANY($1)', [['553491110001', TB, '5534900007799']]);
  let resp = await zap('553491110001', { type: 'text', text: { body: 'Sair' } });
  const anaSaiu = (await consulta('SELECT descadastrado_em, descadastro_origem FROM cliente WHERE id = $1', [ana])).rows[0];
  confere('Ana escreve "Sair" (número sem o 9): descadastrada, com a resposta', anaSaiu.descadastrado_em && anaSaiu.descadastro_origem === 'whatsapp' && resp.includes('não vai mais receber cobranças'), resp);
  resp = await zap(TB, { type: 'button', button: { text: 'SAIR', payload: 'SAIR' } });
  confere('Bruno toca o botão SAIR da mensagem-modelo: descadastrado', !!(await consulta('SELECT descadastrado_em FROM cliente WHERE id = $1', [bruno])).rows[0].descadastrado_em && resp.includes('não vai mais receber'), resp);
  resp = await zap('5534900007799', { type: 'text', text: { body: 'sair' } });
  confere('SAIR de um número que nunca foi cobrado segue a conversa normal', !resp.includes('não vai mais receber'), resp);
  await consulta('DELETE FROM conversa WHERE telefone = ANY($1)', [['553491110001', TB, '5534900007799']]);
} finally {
  if (filho) filho.kill();
  await consulta('DELETE FROM casa WHERE negocio_nome = ANY($1)', [NOMES]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam`);
process.exit(falhou ? 1 : 0);
