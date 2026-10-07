/**
 * Zappy Diário e IA proativa contra o banco: os alertas viram tarefas sem
 * repetir, o caixa fora do padrão aparece, o resumo do dia confere com o SQL,
 * sai uma vez só por dia, e a configuração é salva.
 */
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const D = await import('../src/diario.js');
const { detecta } = await import('../src/alertas.js');
const { tarefasDaCasa } = await import('../src/tarefas.js');
const { paginaEmpresa } = await import('../src/html-empresa.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 600)}`); }
};
const HOJE = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const dia = (n) => new Date(Date.parse(`${HOJE}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
const TEL = '5534900007711', TEL_G = '5534900007712';
let casa = null;
try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [[TEL, TEL_G]]);
  casa = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate) VALUES ('Di','Loja Diária','ambos',false,false,'crm','2099-12-31') RETURNING id`)).rows[0].id;
  const dona = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dora Lima',$2,'titular',$3,now()) RETURNING id`, [casa, TEL, VERSAO_TERMOS])).rows[0].id;
  const ger = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Gil Souza',$2,'adulto',$3,now()) RETURNING id`, [casa, TEL_G, VERSAO_TERMOS])).rows[0].id;
  await consulta(`INSERT INTO funcionario (casa_id, nome, telefone, cargo, pessoa_id) VALUES ($1,'Gil Souza',$2,'gerente',$3)`, [casa, TEL_G, ger]);

  // histórico: 4 semanas de ~R$ 1.400 (14 vendas de 100) e, nos últimos 7 dias, só 4 vendas
  let n = 0;
  const venda = (data, total, custo = total * 0.6, extra = {}) => consulta(
    `INSERT INTO venda (casa_id, numero, total, custo_total, forma_pagamento, data, cliente_id, caixa_sessao_id, desconto, status)
     VALUES ($1,$2,$3,$4,'pix',$5,$6,$7,$8,$9) RETURNING id`,
    [casa, ++n, total, custo, data, extra.cliente ?? null, extra.sessao ?? null, extra.desconto ?? 0, extra.status ?? 'confirmada']).then((r) => r.rows[0].id);
  for (let d = 8; d <= 35; d++) for (let k = 0; k < 2; k++) await venda(dia(-d), 100);
  for (let d = 1; d <= 4; d++) await venda(dia(-d), 100);
  // ontem: 1 venda a mais (sem caixa) para o resumo
  await venda(dia(-1), 250, 150);
  await consulta(`INSERT INTO produto (casa_id, nome, chave, tipo, preco, custo, estoque, estoque_minimo) VALUES ($1,'Ração','racao','produto',100,60,1,5)`, [casa]);
  await consulta(`INSERT INTO movimento (casa_id, tipo, valor, data_fato, data_caixa, situacao, bolso, categoria, valor_baixado)
                  VALUES ($1,'entrada',800,$2,$2,'pendente','negocio','venda',0), ($1,'entrada',500,$3,$3,'pendente','negocio','venda',0),
                         ($1,'saida',320,$4,$4,'pendente','negocio','estrutura',0)`, [casa, dia(-10), dia(5), HOJE]);

  // PDV: 8 turnos normais e um turno ontem com cancelamentos, desconto e gaveta
  for (let i = 1; i <= 8; i++) {
    const s = (await consulta(`INSERT INTO caixa_sessao (casa_id, numero, operador, aberto_em, fechado_em, diferenca) VALUES ($1,$2,'Bia',$3::date + time '09:00',$3::date + time '18:00',0) RETURNING id`, [casa, i, dia(-10 - i)])).rows[0].id;
    for (let k = 0; k < 10; k++) await venda(dia(-10 - i), 100, 60, { sessao: s, desconto: k === 0 ? 2 : 0 });
  }
  const ruim = (await consulta(`INSERT INTO caixa_sessao (casa_id, numero, operador, aberto_em, fechado_em, diferenca, pessoa_id) VALUES ($1,9,'Caio',$2::date + time '09:00',$2::date + time '18:00',-60,$3) RETURNING id`, [casa, dia(-1), dona])).rows[0].id;
  for (let k = 0; k < 5; k++) await venda(dia(-1), 100, 60, { sessao: ruim, desconto: 20 });
  for (let k = 0; k < 4; k++) {
    const v = await venda(dia(-1), 100, 60, { sessao: ruim, status: 'cancelada' });
    await consulta(`INSERT INTO caixa_operacao (casa_id, sessao_id, tipo, valor, motivo) VALUES ($1,$2,'cancelamento',100,$3)`, [casa, ruim, `Venda ${v}`]);
  }
  for (let k = 0; k < 6; k++) await consulta(`INSERT INTO auditoria (casa_id, entidade, entidade_id, acao, depois) VALUES ($1,'gaveta',$2,'abriu','{"motivo":"troco"}')`, [casa, ruim]);

  console.log('\nalertas');
  const al = await detecta(casa, HOJE);
  confere('queda de vendas detectada', al.some((a) => a.chave.startsWith('ia:queda:')), al.map((a) => a.chave).join(','));
  confere('caixa do Caio: cancelamentos e gaveta', al.some((a) => a.chave === `pdv:cancel:${ruim}`) && al.some((a) => a.chave === `pdv:gaveta:${ruim}`), al.map((a) => a.chave).join(','));
  const avisos = [];
  let r = await D.alertasDaCasa(casa, HOJE, { avisa: async (c, t) => { avisos.push(t); } });
  const ts = await tarefasDaCasa(casa);
  confere('os alertas viram tarefas com dono e prazo', r.novas.length >= 3 && ts.some((t) => t.origem === 'ia') && ts.some((t) => t.origem === 'pdv') && ts.every((t) => t.prazo), ts.map((t) => `${t.origem}:${t.titulo}`).join(' | '));
  const vermelhas = r.novas.filter((x) => x.nivel === 'vermelho').length;
  const noPainel = (await consulta(`SELECT count(*)::int n FROM aviso WHERE casa_id = $1 AND tipo = 'alerta'`, [casa])).rows[0].n;
  confere('as vermelhas novas vão para o painel e, pela preferência, ao WhatsApp', noPainel === vermelhas && avisos.length === vermelhas, `${noPainel} / ${avisos.length} / ${vermelhas}`);
  r = await D.alertasDaCasa(casa, HOJE, { avisa: async (c, t) => { avisos.push(t); } });
  confere('rodar de novo não repete nem avisa de novo', r.novas.length === 0 && (await tarefasDaCasa(casa)).length === ts.length && avisos.length === vermelhas);
  await consulta(`UPDATE casa SET plano = 'essencial' WHERE id = $1`, [casa]);
  confere('Essencial: sem CRM e sem PDV, não procura cliente sumindo nem caixa', !(await detecta(casa, HOJE, { crm: false, pdv: false })).some((a) => a.origem === 'pdv'));
  await consulta(`UPDATE casa SET plano = 'crm' WHERE id = $1`, [casa]);

  console.log('\nresumo do dia');
  const d = await D.dadosDoDia(casa, HOJE);
  const sql = (await consulta(`SELECT count(*)::int n, sum(total)::float r FROM venda WHERE casa_id = $1 AND status = 'confirmada' AND data = $2`, [casa, dia(-1)])).rows[0];
  confere('vendas de ontem conferem com o SQL', d.dia.vendas === sql.n && d.dia.receita === sql.r, JSON.stringify(d.dia));
  confere('vencido R$ 800, a pagar hoje R$ 320, 1 produto crítico', d.receber.vencido === 800 && d.pagarHoje.valor === 320 && d.estoqueCritico === 1, JSON.stringify(d));
  confere('caixa de ontem: 1 turno, −R$ 60', d.caixa?.turnos === 1 && d.caixa.diferenca === -60, JSON.stringify(d.caixa));
  confere('os pontos de atenção são as tarefas abertas', d.totalDePontos >= 3 && d.pontos.length === 3 && d.pontos[0].nivel === 'vermelho', JSON.stringify(d.pontos));
  const texto = D.textoDoDia(d, { nome: 'Dora', empresa: 'Loja Diária' });
  confere('o texto sai inteiro', /Bom dia, Dora/.test(texto) && /vencido: R\$ 800,00/.test(texto) && !/undefined|NaN/.test(texto), texto);

  console.log('\nenvio');
  const saiu = [];
  const envia = { texto: async (para, t) => { saiu.push({ para, t, tipo: 'texto' }); return true; }, modelo: async (para, nome, p) => { saiu.push({ para, nome, p, tipo: 'modelo' }); return true; } };
  const casaRow = { id: casa, negocio_nome: 'Loja Diária', resumo_diario: {} };
  delete process.env.WHATSAPP_MODELO_RESUMO;
  let e = await D.mandaResumo(casaRow, HOJE, envia);
  confere('fora da janela e sem modelo: não sai e pode tentar de novo', e.saiu === 0 && (await consulta(`SELECT count(*)::int n FROM envio_diario WHERE casa_id = $1`, [casa])).rows[0].n === 0);
  await consulta(`INSERT INTO uso (telefone, dia, mensagens) VALUES ($1, $2, 1) ON CONFLICT DO NOTHING`, [TEL, HOJE]);
  e = await D.mandaResumo(casaRow, HOJE, envia);
  confere('na janela: o texto completo vai para a dona (só ela)', e.saiu === 1 && saiu.length === 1 && saiu[0].para === TEL && saiu[0].tipo === 'texto' && /Bom dia, Dora/.test(saiu[0].t), JSON.stringify(saiu));
  e = await D.mandaResumo(casaRow, HOJE, envia);
  confere('no mesmo dia, não sai de novo', e.ja === true && saiu.length === 1);
  process.env.WHATSAPP_MODELO_RESUMO = 'resumo_diario';
  await consulta(`DELETE FROM envio_diario WHERE casa_id = $1`, [casa]);
  e = await D.mandaResumo({ ...casaRow, resumo_diario: { para: 'gerentes' } }, HOJE, envia);
  const g = saiu.find((x) => x.para === TEL_G);
  confere('com gerentes: o gerente fora da janela recebe o modelo, com a linha do resumo', e.saiu === 2 && g?.tipo === 'modelo' && g.nome === 'resumo_diario' && g.p[0] === 'Gil' && !/\n/.test(g.p[1]), JSON.stringify(g));
  delete process.env.WHATSAPP_MODELO_RESUMO;

  console.log('\nagenda e configuração');
  await consulta(`DELETE FROM envio_diario WHERE casa_id = $1`, [casa]);
  await D.salvaResumo(casa, { ligado: '1', hora: '9', para: 'dono' });
  confere('salva a configuração', JSON.stringify(await D.resumoDaCasa(casa)) === JSON.stringify({ ligado: true, hora: 9, para: 'dono' }));
  const antes = saiu.length;
  await D.rodaAgenda(HOJE, envia, { agora: new Date(`${HOJE}T10:10:00Z`) }); // 7h10 em Brasília: antes das 9h
  confere('antes da hora escolhida: não manda', saiu.filter((x) => x.t && /Loja Diária/.test(x.t)).length === saiu.slice(0, antes).filter((x) => x.t && /Loja Diária/.test(x.t)).length);
  await D.rodaAgenda(HOJE, envia, { agora: new Date(`${HOJE}T12:20:00Z`) }); // 9h20
  confere('na hora: manda', saiu.length === antes + 1 && saiu.at(-1).para === TEL, JSON.stringify(saiu.at(-1)));
  await D.salvaResumo(casa, { hora: '9' });
  confere('desmarcar = desligado', (await D.resumoDaCasa(casa)).ligado === false);

  const tela = paginaEmpresa({ dono: { nome: 'Dora', negocio: 'Loja Diária', casaId: casa }, dados: {}, plano: null, form: 'f', resumo: { ligado: true, hora: 9, para: 'dono', destinos: D.DESTINOS, salvo: true } });
  confere('Minha Empresa mostra o resumo diário, com a hora escolhida', /Resumo diário no WhatsApp/.test(tela) && /<option value="9" selected>9h/.test(tela) && /action="\/empresa\/resumo"/.test(tela));
} catch (e) {
  confere('a suíte quebrou', false, e.stack);
} finally {
  if (casa) await consulta('DELETE FROM casa WHERE id = $1', [casa]).catch(() => {});
  await consulta(`DELETE FROM uso WHERE telefone = ANY($1)`, [[TEL, TEL_G]]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
