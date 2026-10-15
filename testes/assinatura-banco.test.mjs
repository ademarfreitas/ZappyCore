/**
 * A assinatura paga com banco de verdade e o Asaas de mentira: contratar,
 * pagar (aviso e "já paguei"), aviso repetido, atraso, indicação que vira
 * dias de plano, trocar de plano (subir e descer) e cancelar.
 */
import { iniciaAsaasFalsa } from './asaas-falsa.mjs';

const falsa = await iniciaAsaasFalsa();
process.env.ASAAS_TOKEN = falsa.chave;
process.env.ASAAS_URL = falsa.base;
process.env.ASAAS_AMBIENTE = 'sandbox';

const { consulta, fecha } = await import('../src/banco.js');
const A = await import('../src/pagamento/assinaturas.js');
const { codigoDaCasa, registraIndicacao, codigoDoTexto, resumoDaIndicacao, DIAS_DA_INDICACAO } = await import('../src/indicacao.js');
const { vencimentoDoCiclo } = await import('../src/planos.js');
const { planoDaCasa } = await import('../src/assinatura.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 400)}`); }
};
const TELS = ['5534900008801', '5534900008802', '5534900008803'];
const CPF = '52998224725', CNPJ = '11222333000181';
const casas = [];
const hoje = new Date(Date.now() - 3 * 3600000).toISOString().slice(0, 10);
const soma = (d) => A.somaDias(hoje, d);
const casa = async (id) => (await consulta('SELECT plano, plano_ate::text, plano_ciclo, indicada_por, codigo_indicacao FROM casa WHERE id = $1', [id])).rows[0];
let ev = 0;
const aviso = (evento, pay) => A.processaAviso({ id: `evt_teste_${Date.now()}_${++ev}`, event: evento, payment: { object: 'payment', id: pay } }, { hoje });

try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const cria = async (nome, tel) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, teste_ate)
      VALUES ($1,$1,'ambos',true,false,'nenhum',$2) RETURNING id`, [nome, soma(3)])).rows[0].id;
    await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, entrou_em) VALUES ($1,'Titular',$2,'titular',now())`, [c, tel]);
    casas.push(c);
    return c;
  };
  const ana = await cria('Assinatura Ana Ltda', TELS[0]);
  const bia = await cria('Assinatura Bia ME', TELS[1]);

  console.log('\ncontratar');
  let r = await A.contrata(ana, { plano: 'empresa', ciclo: 'mensal', hoje });
  confere('sem CPF/CNPJ: pede o documento antes de ir ao provedor', r.falta === 'documento' && falsa.pedidos.length === 0);
  r = await A.contrata(ana, { plano: 'empresa', ciclo: 'mensal', hoje, documento: '123.456.789-00' });
  confere('documento inválido: recusa com mensagem', r.falta === 'documento' && /inválido/.test(r.erro));
  r = await A.contrata(ana, { plano: 'empresa', ciclo: 'mensal', hoje, documento: CPF });
  confere('contratou: devolve o link da fatura do provedor', /^http:\/\/127\.0\.0\.1:\d+\/i\/pay_/.test(r.link ?? ''), JSON.stringify(r));
  const cli = [...falsa.clientes.values()][0];
  confere('cliente no provedor: CPF, celular sem 55, referência da empresa', cli?.cpfCnpj === CPF && cli.mobilePhone === '34900008801' && cli.externalReference === ana);
  const sub1 = [...falsa.assinaturas.values()][0];
  confere('assinatura no provedor: valor, ciclo, vencimento hoje, forma a escolher', sub1.value === 199 && sub1.cycle === 'MONTHLY' && sub1.nextDueDate === hoje && sub1.billingType === 'UNDEFINED');
  confere('User-Agent vai em toda chamada', falsa.pedidos.every((p) => /ZappyCore/.test(p.cabecalhos.ua ?? '')));
  let a = await A.assinaturaDaCasa(ana);
  confere('aqui: aguardando o primeiro pagamento, com o link', a.status === 'aguardando' && a.link_pagamento === r.link && a.plano === 'empresa');
  confere('ainda não pagou: o plano não mudou', (await casa(ana)).plano === 'nenhum');
  const n = falsa.pedidos.length;
  const r2 = await A.contrata(ana, { plano: 'empresa', ciclo: 'mensal', hoje });
  confere('pedir de novo o mesmo plano: o mesmo link, sem cobrança nova', r2.link === r.link && falsa.pedidos.length === n);

  console.log('\npagar');
  const pay1 = falsa.abertasDe(sub1.id)[0];
  falsa.paga(pay1.id);
  let x = await aviso('PAYMENT_RECEIVED', pay1.id);
  let c = await casa(ana);
  const ate1 = vencimentoDoCiclo(hoje, 'mensal');
  confere('aviso de pago: plano Empresa+ mensal por um ciclo', x.mudou && c.plano === 'empresa' && c.plano_ate === ate1 && c.plano_ciclo === 'mensal', JSON.stringify({ x, c }));
  a = await A.assinaturaDaCasa(ana);
  confere('assinatura ativa, próximo vencimento o do provedor, sem link pendente', a.status === 'ativa' && a.proximo_vencimento === ate1 && !a.link_pagamento);
  const hist = (await consulta(`SELECT origem FROM plano_historico WHERE casa_id = $1 ORDER BY criado_em DESC LIMIT 1`, [ana])).rows[0];
  confere('histórico do plano: origem pagamento', hist?.origem === 'pagamento');
  const p1 = (await A.pagamentosDaCasa(ana)).find((p) => p.id === pay1.id);
  confere('pagamento gravado: pago, forma Pix, aplicado', p1?.status === 'RECEIVED' && p1.forma === 'PIX' && p1.aplicado_em && p1.pago_em === hoje);
  x = await aviso('PAYMENT_CONFIRMED', pay1.id);
  confere('outro aviso da MESMA cobrança: o plano não anda de novo', !x.mudou && (await casa(ana)).plano_ate === ate1);
  const repetido = { id: 'evt_teste_repetido_' + Date.now(), event: 'PAYMENT_RECEIVED', payment: { id: pay1.id } };
  await A.processaAviso(repetido, { hoje });
  confere('o mesmo evento duas vezes: a segunda é "repetido"', (await A.processaAviso(repetido, { hoje })).repetido === true);
  x = await A.processaAviso({ id: 'evt_teste_estranho_' + Date.now(), event: 'PAYMENT_RECEIVED', payment: { id: 'pay_nao_existe' } }, { hoje }).catch((e) => ({ erro: e }));
  const liberou = (await consulta('SELECT 1 FROM evento_cobranca WHERE id LIKE $1', ['evt_teste_estranho_%'])).rowCount === 0;
  confere('falha ao ler a cobrança: o id do evento é liberado para o reenvio', x.erro && liberou);

  console.log('\nindicação');
  const cod = await codigoDaCasa(ana);
  confere('código de 6, sem letras que confundem, e estável', /^[A-HJKMNP-Z2-9]{6}$/.test(cod) && (await codigoDaCasa(ana)) === cod);
  confere('código lido da primeira mensagem', codigoDoTexto(`Oi! Quero testar o Zappy Core. Indicação: ${cod.toLowerCase()}`) === cod && codigoDoTexto('Oi!') === null);
  confere('não indica a si mesma, código inexistente não liga', !(await registraIndicacao(ana, cod)) && !(await registraIndicacao(bia, 'ZZZZZZ')));
  confere('cadastro pelo link: a Bia fica ligada à Ana', await registraIndicacao(bia, cod) && (await casa(bia)).indicada_por === ana);
  confere('indicada já ligada não troca de indicadora', !(await registraIndicacao(bia, await codigoDaCasa(bia))));
  r = await A.contrata(bia, { plano: 'essencial', ciclo: 'anual', hoje, documento: CNPJ });
  const subB = [...falsa.assinaturas.values()].find((s) => s.externalReference === bia);
  confere('Bia contrata o Essencial anual (R$ 899, YEARLY)', subB?.value === 899 && subB.cycle === 'YEARLY' && !!r.link);
  const proxAntes = (await A.assinaturaDaCasa(ana)).proximo_vencimento;
  const payB = falsa.abertasDe(subB.id)[0];
  falsa.paga(payB.id);
  x = await aviso('PAYMENT_CONFIRMED', payB.id);
  c = await casa(bia);
  confere('Bia pagou: Essencial por um ano', c.plano === 'essencial' && c.plano_ate === vencimentoDoCiclo(hoje, 'anual') && x.primeiro === true);
  const rec = (await consulta('SELECT status, dias FROM indicacao_recompensa WHERE indicada_id = $1', [bia])).rows[0];
  confere(`a Ana ganhou ${DIAS_DA_INDICACAO} dias, já aplicados`, rec?.status === 'aplicada' && rec.dias === DIAS_DA_INDICACAO);
  c = await casa(ana);
  a = await A.assinaturaDaCasa(ana);
  confere('plano da Ana andou 30 dias, e a próxima cobrança no provedor também', c.plano_ate === A.somaDias(ate1, 30) && a.proximo_vencimento === A.somaDias(proxAntes, 30)
    && falsa.assinaturas.get(sub1.id).nextDueDate === A.somaDias(proxAntes, 30), JSON.stringify({ c, a: a.proximo_vencimento, proxAntes }));
  confere('a cobrança em aberto da Ana mudou de data junto', falsa.abertasDe(sub1.id)[0]?.dueDate === A.somaDias(proxAntes, 30));
  const renovou = falsa.abertasDe(subB.id)[0];
  falsa.paga(renovou.id);
  await aviso('PAYMENT_RECEIVED', renovou.id);
  confere('segundo pagamento da Bia: não dá recompensa de novo', Number((await consulta('SELECT count(*) FROM indicacao_recompensa WHERE indicadora_id = $1', [ana])).rows[0].count) === 1);
  const resumo = await resumoDaIndicacao(ana, 'https://z.exemplo');
  confere('resumo: link, 1 indicada, 1 pagante, 30 dias ganhos', resumo.link === `https://z.exemplo/?ref=${cod}` && resumo.indicadas === 1 && resumo.pagantes === 1 && resumo.dias_ganhos === 30);

  console.log('\ntrocar de plano');
  const ateAna = (await casa(ana)).plano_ate;
  const proxAna = (await A.assinaturaDaCasa(ana)).proximo_vencimento;
  r = await A.contrata(ana, { plano: 'pdv', ciclo: 'mensal', hoje });
  const sub2 = [...falsa.assinaturas.values()].find((s) => s.externalReference === ana && !s.deleted);
  const difEsperada = A.diferencaDaTroca({ de: 'empresa', para: 'pdv', ciclo: 'mensal', hoje, ate: ateAna });
  const cobDif = [...falsa.cobrancas.values()].find((x) => !x.subscription && x.externalReference === ana);
  confere('subir para o Empresa+ PDV: a assinatura nova (R$ 259) começa no próximo vencimento', sub2.id !== sub1.id && sub2.value === 259 && sub2.nextDueDate === proxAna);
  confere('e cobra a DIFERENÇA proporcional dos dias que faltam, avulsa', r.diferenca === difEsperada && difEsperada > 5 && cobDif?.value === difEsperada && r.link === cobDif.invoiceUrl, JSON.stringify({ r, difEsperada }));
  confere('a assinatura velha foi encerrada no provedor', falsa.assinaturas.get(sub1.id).deleted);
  c = await casa(ana);
  confere('diferença não paga: continua no Empresa+', c.plano === 'empresa' && c.plano_ate === ateAna);
  falsa.paga(cobDif.id);
  x = await aviso('PAYMENT_RECEIVED', cobDif.id);
  c = await casa(ana);
  confere('pagou a diferença: Empresa+ PDV na hora, até a MESMA data (não anda um ciclo)', x.mudou && c.plano === 'pdv' && c.plano_ate === ateAna, JSON.stringify({ x, c }));
  x = await aviso('PAYMENT_RECEIVED', cobDif.id);
  confere('aviso repetido da diferença: nada muda', !x.mudou && (await casa(ana)).plano_ate === ateAna);
  r = await A.contrata(ana, { plano: 'essencial', ciclo: 'mensal', hoje });
  c = await casa(ana);
  a = await A.assinaturaDaCasa(ana);
  confere('descer para o Essencial: continua Empresa+ PDV até o próximo pagamento', r.ok && c.plano === 'pdv' && a.plano === 'essencial' && a.status === 'ativa');
  const cobrancasAntes = falsa.cobrancas.size;
  r = await A.contrata(ana, { plano: 'pdv', ciclo: 'mensal', hoje });
  confere('voltar ao PDV já pago no período: sem nova diferença', r.ok && !r.diferenca && (await casa(ana)).plano === 'pdv');
  r = await A.contrata(ana, { plano: 'essencial', ciclo: 'mensal', hoje });
  confere('nenhuma diferença foi cobrada nas idas e voltas', [...falsa.cobrancas.values()].filter((x) => !x.subscription).length === 1 && falsa.cobrancas.size >= cobrancasAntes);
  const sub3 = [...falsa.assinaturas.values()].find((s) => s.externalReference === ana && !s.deleted);
  const pay3 = falsa.abertasDe(sub3.id)[0];
  falsa.paga(pay3.id);
  x = await A.sincroniza(ana, { hoje });
  c = await casa(ana);
  confere('"já paguei" (sem aviso): lê o provedor e aplica — agora Essencial', x.mudou && c.plano === 'essencial' && c.plano_ate === vencimentoDoCiclo(ateAna, 'mensal'), JSON.stringify(c));

  console.log('\natraso e cancelamento');
  const aberta = falsa.abertasDe(sub3.id)[0];
  falsa.vence(aberta.id);
  await aviso('PAYMENT_OVERDUE', aberta.id);
  a = await A.assinaturaDaCasa(ana);
  confere('cobrança vencida: assinatura "atrasada", com o link para pagar', a.status === 'atrasada' && a.link_pagamento === aberta.invoiceUrl);
  const ateAntes = (await casa(ana)).plano_ate;
  r = await A.cancela(ana);
  a = await A.assinaturaDaCasa(ana);
  confere('cancelou: encerrada no provedor, o pago vale até o fim', r.ok && r.ate === ateAntes && a.status === 'cancelada' && falsa.assinaturas.get(sub3.id).deleted && (await casa(ana)).plano_ate === ateAntes);
  confere('cancelar de novo não quebra', (await A.cancela(ana)).jaEstava === true);
  confere('texto do WhatsApp: cancelada → convida a contratar', /ainda não tem assinatura ativa/.test(A.textoDaAssinatura(a, 'https://z')));

  console.log('\nestorno e contestação');
  falsa.estorna(pay3.id, 'REFUND_REQUESTED');
  x = await aviso('PAYMENT_REFUND_REQUESTED', pay3.id);
  confere('estorno só PEDIDO: o plano continua', !x.estorno && (await casa(ana)).plano_ate === ateAntes);
  falsa.estorna(pay3.id, 'REFUNDED');
  x = await aviso('PAYMENT_REFUNDED', pay3.id);
  c = await casa(ana);
  confere('estornado: o plano acaba ontem (somente leitura, nada apagado)', x.estorno && c.plano_ate === A.somaDias(hoje, -1), JSON.stringify({ x, c }));
  const histE = (await consulta(`SELECT origem FROM plano_historico WHERE casa_id = $1 ORDER BY criado_em DESC LIMIT 1`, [ana])).rows[0];
  confere('histórico do plano: origem estorno', histE?.origem === 'estorno');
  x = await aviso('PAYMENT_CHARGEBACK_REQUESTED', pay3.id);
  confere('o mesmo pagamento de novo: não tira duas vezes', !x.estorno);

  console.log('\ntolerância de 5 dias no atraso');
  {
    const caio = await cria('Assinatura Caio Ltda', TELS[2]);
    await consulta('UPDATE casa SET teste_ate = NULL WHERE id = $1', [caio]);   // sem teste grátis (DIAS_DE_TESTE = 0)
    const base = soma(-40);
    await A.contrata(caio, { plano: 'essencial', ciclo: 'mensal', hoje: base, documento: CNPJ });
    const subC = [...falsa.assinaturas.values()].find((s) => s.externalReference === caio);
    const primeira = falsa.abertasDe(subC.id)[0];
    falsa.paga(primeira.id);
    await A.processaAviso({ id: `evt_tol_${Date.now()}_1`, event: 'PAYMENT_RECEIVED', payment: { id: primeira.id } }, { hoje: base });
    const V = (await casa(caio)).plano_ate;
    const segunda = falsa.abertasDe(subC.id)[0];
    confere('pagou o primeiro: vence um ciclo depois, e a próxima cobrança é nesse dia', V === vencimentoDoCiclo(base, 'mensal') && segunda?.dueDate === V, JSON.stringify({ V, due: segunda?.dueDate }));
    falsa.vence(segunda.id);
    await A.processaAviso({ id: `evt_tol_${Date.now()}_2`, event: 'PAYMENT_OVERDUE', payment: { id: segunda.id } }, { hoje: A.somaDias(V, 1) });
    confere('a cobrança venceu: assinatura atrasada', (await A.assinaturaDaCasa(caio)).status === 'atrasada');
    const p4 = await planoDaCasa(caio, A.somaDias(V, 4));
    confere('dia 4 de atraso: continua liberado (Essencial), com o aviso', !p4.leitura && p4.codigo === 'essencial' && p4.emAtraso && p4.diasDeAtraso === 4, JSON.stringify(p4));
    const p6 = await planoDaCasa(caio, A.somaDias(V, 6));
    confere('dia 6 de atraso: somente leitura', p6.leitura && p6.venceu && !p6.emAtraso);
    const pix = await A.pixEmAberto(caio);
    confere('o Pix do atraso: copia e cola da cobrança vencida, valor e vencimento', pix?.id === segunda.id && /falsa-pay_/.test(pix.copiaECola ?? '') && pix.valor === 89.9 && pix.vencimento === V, JSON.stringify(pix));
    const pedidosAntes = falsa.pedidos.filter((p) => /pixQrCode/.test(p.caminho)).length;
    await A.pixEmAberto(caio);
    confere('o copia e cola fica guardado: a segunda tela não chama o provedor', falsa.pedidos.filter((p) => /pixQrCode/.test(p.caminho)).length === pedidosAntes);
    // pagou no dia 6 (já em leitura): o aviso do Asaas libera na hora, e o ciclo anda do vencimento
    const dia6 = A.somaDias(V, 6);
    falsa.paga(segunda.id, dia6);
    const xp = await A.processaAviso({ id: `evt_tol_${Date.now()}_3`, event: 'PAYMENT_RECEIVED', payment: { id: segunda.id } }, { hoje: dia6 });
    const pPago = await planoDaCasa(caio, dia6);
    confere('pagou: o plano volta na hora, sem atraso', xp.mudou && !pPago.leitura && !pPago.emAtraso && pPago.codigo === 'essencial', JSON.stringify(xp));
    confere('o novo vencimento anda do vencimento pago (não do dia em que pagou)', (await casa(caio)).plano_ate === vencimentoDoCiclo(V, 'mensal'));
    confere('assinatura ativa de novo', (await A.assinaturaDaCasa(caio)).status === 'ativa');
    // estorno corta sem tolerância, mesmo com a assinatura viva
    falsa.estorna(segunda.id, 'REFUNDED');
    await A.processaAviso({ id: `evt_tol_${Date.now()}_4`, event: 'PAYMENT_REFUNDED', payment: { id: segunda.id } }, { hoje: dia6 });
    const pEst = await planoDaCasa(caio, A.somaDias(dia6, 1));
    confere('estornado: somente leitura no dia seguinte, sem os 5 dias', pEst.leitura && !pEst.emAtraso, JSON.stringify({ ate: (await casa(caio)).plano_ate }));
  }

  console.log('\nsem chave');
  delete process.env.ASAAS_TOKEN;
  r = await A.contrata(bia, { plano: 'pdv', ciclo: 'mensal', hoje });
  confere('sem ASAAS_TOKEN: avisa que o pagamento online não está ligado', /ainda não está ligado/.test(r.erro ?? ''));
  process.env.ASAAS_TOKEN = falsa.chave;
} catch (e) {
  falhou++;
  console.log('  FALHOU (erro)', e.stack);
} finally {
  for (const c of casas) {
    await consulta('DELETE FROM pagamento WHERE casa_id = $1', [c]).catch(() => {});
    await consulta('DELETE FROM casa WHERE id = $1', [c]).catch((e) => console.log('limpeza:', e.message));
  }
  await consulta(`DELETE FROM evento_cobranca WHERE id LIKE 'evt_teste_%'`).catch(() => {});
  await falsa.fecha();
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
