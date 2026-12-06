/**
 * A regra dos planos, sem banco.
 */
import {
  PLANOS, ORDEM, RECURSOS, planoEfetivo, pode, planoQueTem, noLimite, fimDoTeste,
  textoTrancado, textoDosPlanos, DIAS_DE_TESTE, podeLancar, textoSemPlano,
  CICLOS, diasAte, vencimentoDoCiclo, frasePrazo, DIAS_DE_TOLERANCIA, textoDoAtraso,
} from '../src/planos.js';
import { seloDoPlano } from '../src/html.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};
const HOJE = '2026-09-22';

console.log('\nos cinco planos (dez/2026)');
confere('nomes', PLANOS.essencial.nome === 'Essencial' && PLANOS.empresa.nome === 'Empresa+' && PLANOS.pdv.nome === 'Empresa+ PDV' && PLANOS.crm.nome === 'Empresa+ CRM' && PLANOS.enterprise.nome === 'Enterprise');
confere('preços: 89,90 · 199 · 259 · 299 · 699, anual = 10 mensalidades',
  PLANOS.essencial.mensal === 89.9 && PLANOS.empresa.mensal === 199 && PLANOS.pdv.mensal === 259 && PLANOS.crm.mensal === 299 && PLANOS.enterprise.mensal === 699
  && ORDEM.every((k) => Math.abs(PLANOS[k].anual - PLANOS[k].mensal * 10) < 0.01));
confere('na ordem de preço', JSON.stringify(ORDEM) === JSON.stringify(['essencial', 'empresa', 'pdv', 'crm', 'enterprise']));
confere('cada plano tem tudo do anterior', ORDEM.slice(1).every((k, i) => [...PLANOS[ORDEM[i]].recursos].every((r) => PLANOS[k].recursos.has(r))));
confere('o Empresa+ é o recomendado', PLANOS.empresa.recomendado === true && ORDEM.filter((k) => PLANOS[k].recomendado).length === 1);
confere('não existe mais plano pessoal, Plus, Pro ou Premium', !['pessoal', 'plus', 'pro', 'premium'].some((k) => PLANOS[k] || ORDEM.includes(k)));
confere('apenas o Enterprise oferece Open Finance; nenhum oferece cartão ou IA como recurso próprio',
  ORDEM.filter((k) => k !== 'enterprise').every((k) => ![...PLANOS[k].recursos].some((r) => /^(bancos?|open_finance|cartoes?|ia|ia_financeira|investimentos?)$/.test(r)))
  && PLANOS.enterprise.recursos.has('open_finance'));

console.log('\no que cada um libera');
const essencial = planoEfetivo({ plano: 'essencial' }, HOJE);
const plus = planoEfetivo({ plano: 'empresa' }, HOJE);
const pro = planoEfetivo({ plano: 'pdv' }, HOJE);
const crmP = planoEfetivo({ plano: 'crm' }, HOJE);
confere('Essencial: vendas, financeiro, catálogo, equipe, relatório simples',
  ['whatsapp', 'contas', 'painel_mes', 'relatorio_basico', 'servicos', 'orcamentos', 'faturas', 'estoque', 'inadimplencia', 'equipe'].every((r) => pode(essencial, r)));
confere('Essencial NÃO tem contador, notas, multiempresa, estratégicos, PDV, CRM',
  !['contador', 'fiscal', 'multiempresa', 'comparativo', 'projecao', 'planilha', 'pdv', 'crm'].some((r) => pode(essencial, r)));
confere('Essencial: 3 pessoas, 50 mensagens no WhatsApp, 1 empresa, cadastros sem limite',
  essencial.limites.pessoas === 3 && essencial.limites.whatsapp === 50 && essencial.limites.empresas === 1 && noLimite(essencial, 'produtos', 1e6).cheio === false);
confere('Empresa+: contador, notas, multiempresa e estratégicos; sem PDV e CRM',
  ['contador', 'fiscal', 'multiempresa', 'comparativo', 'projecao', 'meta', 'saude', 'relatorio_clientes', 'planilha'].every((r) => pode(plus, r)) && !pode(plus, 'pdv') && !pode(plus, 'crm'));
confere('Empresa+: 8 pessoas, 3 empresas, WhatsApp sem limite', plus.limites.pessoas === 8 && plus.limites.empresas === 3 && plus.limites.whatsapp === Infinity);
confere('Empresa+ PDV: o PDV; sem CRM', pode(pro, 'pdv') && !pode(pro, 'crm'));
confere('Empresa+ CRM: tudo', pode(crmP, 'pdv') && pode(crmP, 'crm') && pode(crmP, 'contador'));
confere('"onde está" aponta o menor plano que tem',
  planoQueTem('contador').codigo === 'empresa' && planoQueTem('orcamentos').codigo === 'essencial' && planoQueTem('pdv').codigo === 'pdv' && planoQueTem('crm').codigo === 'crm');
confere('código antigo no banco (pro) vale como Empresa+', planoEfetivo({ plano: 'pro' }, HOJE).recursos.has('contador') && planoEfetivo({ plano: 'plus' }, HOJE).nome === 'Empresa+');

console.log('\nsem teste grátis, vencimento e somente leitura');
confere('teste grátis: 0 dias', DIAS_DE_TESTE === 0);
const depois = planoEfetivo({ plano: 'nenhum' }, HOJE);
confere('conta nova (sem plano): somente leitura até pagar', depois.codigo === 'nenhum' && depois.leitura && !podeLancar(depois) && !depois.emTeste && !depois.venceu);
confere('somente leitura ainda vê painel e relatórios', ['painel_mes', 'relatorio_basico', 'contas'].every((r) => pode(depois, r)));
confere('somente leitura não lê foto nem áudio', depois.limites.fotos === 0 && depois.limites.audios === 0);
confere('contrato vale até a data', planoEfetivo({ plano: 'pdv', plano_ate: '2026-10-22' }, '2026-10-22').codigo === 'pdv');
const venceu = planoEfetivo({ plano: 'pdv', plano_ate: '2026-10-22' }, '2026-10-23');
confere('contrato vencido: somente leitura, e avisa qual venceu', venceu.codigo === 'nenhum' && venceu.leitura && venceu.venceu === true && venceu.contratado === 'pdv');
confere('sem vencimento, vale para sempre', planoEfetivo({ plano: 'empresa', plano_ate: null }, '2030-01-01').codigo === 'empresa');
confere('plano estranho no banco não abre nada', planoEfetivo({ plano: 'ouro' }, HOJE).leitura === true);
confere('plano "pessoal" antigo no banco também não', planoEfetivo({ plano: 'pessoal' }, HOJE).leitura === true);
confere('casa sem linha: somente leitura', planoEfetivo(null, HOJE).leitura === true);
confere('data vinda do banco com hora também funciona', planoEfetivo({ plano: 'pdv', plano_ate: '2026-10-22T00:00:00.000Z' }, '2026-10-22').codigo === 'pdv');

console.log('\nas mensagens');
const t = textoTrancado('contador', essencial);
confere('trancado diz o que é, onde está e o preço', t.includes('Contador e impostos') && t.includes('Empresa+') && t.includes('R$ 199,00'));
confere('e como contratar', /_planos_/.test(t));
confere('PDV trancado aponta o Empresa+ PDV', textoTrancado('pdv', plus).includes('Empresa+ PDV') && textoTrancado('pdv', plus).includes('R$ 259,00'));
const semPlano = textoSemPlano(depois);
confere('sem plano explica: nada apagado, exporta, preço de entrada, libera ao pagar', /somente leitura/.test(semPlano) && /nada foi apagado/.test(semPlano) && /exporta/.test(semPlano) && /R\$ 89,90/.test(semPlano) && /pagamento/.test(semPlano) && /_planos_/.test(semPlano));
confere('vencido diz qual plano venceu', textoSemPlano(venceu).includes('Empresa+ PDV venceu'));
confere('trancado sem plano ativo vira a mensagem de somente leitura', textoTrancado('estoque', depois) === semPlano);
const lista = textoDosPlanos(plus, 'https://x.test');
confere('"planos" mostra os quatro e marca o atual', ['Essencial', 'Empresa+', 'Empresa+ PDV', 'Empresa+ CRM'].every((n) => lista.includes(n)) && lista.includes('▶ *Empresa+*') && !lista.includes('Pessoal'));
confere('e o link da comparação', lista.includes('https://x.test/planos'));
confere('"planos" sem plano ativo diz que está somente leitura', /somente leitura/.test(textoDosPlanos(depois)));
confere('mensagens sem undefined', !/undefined|NaN/.test(t + lista + textoDosPlanos(venceu) + textoDosPlanos(depois) + semPlano));

console.log('\nmensal e anual: quantos dias faltam');
confere('dias até: hoje é 0, amanhã 1, ontem −1',
  diasAte(HOJE, HOJE) === 0 && diasAte('2026-09-23', HOJE) === 1 && diasAte('2026-09-21', HOJE) === -1);
confere('dias até sem data é null', diasAte(null, HOJE) === null && diasAte('lixo', HOJE) === null);
confere('mensal anda um mês', vencimentoDoCiclo('2026-09-22', 'mensal') === '2026-10-22');
confere('anual anda doze meses', vencimentoDoCiclo('2026-09-22', 'anual') === '2027-09-22');
confere('dia que não existe no mês seguinte cai no último',
  vencimentoDoCiclo('2026-01-31', 'mensal') === '2026-02-28', vencimentoDoCiclo('2026-01-31', 'mensal'));
confere('ano bissexto respeitado', vencimentoDoCiclo('2028-01-31', 'mensal') === '2028-02-29');
confere('ciclo desconhecido não inventa data', vencimentoDoCiclo('2026-09-22', 'semanal') === null);
confere('o anual vira o ano certo', vencimentoDoCiclo('2028-02-29', 'anual') === '2029-02-28');

const mensal = planoEfetivo({ plano: 'empresa', plano_ciclo: 'mensal', plano_ate: '2026-10-05', plano_desde: '2026-09-05' }, HOJE);
const anual = planoEfetivo({ plano: 'pdv', plano_ciclo: 'anual', plano_ate: '2027-03-10', plano_desde: '2026-03-10' }, HOJE);
confere('mensal sabe o ciclo, o preço e os dias', mensal.ciclo === 'mensal' && mensal.preco === PLANOS.empresa.mensal && mensal.restam === 13);
confere('anual sabe o ciclo, o preço e os dias', anual.ciclo === 'anual' && anual.preco === PLANOS.pdv.anual && anual.restam === 169);
confere('o período do mensal tem ~30 dias', mensal.totalDoPeriodo === 30 && mensal.inicioDoPeriodo === '2026-09-05');
confere('o período do anual tem 365 dias', anual.totalDoPeriodo === 365 && anual.inicioDoPeriodo === '2026-03-10');
confere('quanto já passou nunca passa do total',
  mensal.passouDoPeriodo === 17 && anual.passouDoPeriodo === anual.totalDoPeriodo - anual.restam);
confere('mensal avisa na última semana', planoEfetivo({ plano: 'empresa', plano_ciclo: 'mensal', plano_ate: '2026-09-27' }, HOJE).perto);
confere('mensal não avisa faltando 20 dias', !planoEfetivo({ plano: 'empresa', plano_ciclo: 'mensal', plano_ate: '2026-10-12' }, HOJE).perto);
confere('anual avisa no último mês', planoEfetivo({ plano: 'pdv', plano_ciclo: 'anual', plano_ate: '2026-10-10' }, HOJE).perto);
confere('sem vencimento não tem dias nem aviso', essencial.restam === null && !essencial.perto);
confere('plano vencido continua sabendo quando venceu',
  planoEfetivo({ plano: 'pdv', plano_ciclo: 'anual', plano_ate: '2026-09-19' }, HOJE).restam === -3);
confere('vencido fica somente leitura mas guarda o contratado',
  planoEfetivo({ plano: 'pdv', plano_ate: '2026-09-19' }, HOJE).codigo === 'nenhum'
  && planoEfetivo({ plano: 'pdv', plano_ate: '2026-09-19' }, HOJE).contratado === 'pdv');
confere('ciclo inválido no banco não vira ciclo', planoEfetivo({ plano: 'empresa', plano_ciclo: 'quinzenal' }, HOJE).ciclo === null);
confere('os dois ciclos têm nome, passo e preço',
  Object.entries(CICLOS).every(([, c]) => c.nome && c.meses > 0 && ORDEM.every((k) => typeof PLANOS[k][c.campo] === 'number')));

console.log('\no prazo em palavras');
confere('frases do prazo', frasePrazo(0) === 'vence hoje' && frasePrazo(1) === 'vence amanhã'
  && frasePrazo(12) === 'vence em 12 dias' && frasePrazo(-1) === 'venceu há 1 dia' && frasePrazo(-3) === 'venceu há 3 dias');
confere('sem prazo não inventa frase', frasePrazo(null) === null && frasePrazo(undefined) === null);
const txtMensal = textoDosPlanos(mensal, 'https://x.test');
confere('"planos" no WhatsApp diz ciclo, preço e prazo',
  txtMensal.includes('Mensal') && txtMensal.includes('R$ 199,00') && txtMensal.includes('vence em 13 dias') && txtMensal.includes('05/10/2026'));
confere('e não some com o que já existia', txtMensal.includes('▶ *Empresa+*') && !/undefined|NaN/.test(txtMensal));

console.log('\no selo do topo');
confere('selo do mensal mostra os dias', seloDoPlano(mensal).includes('13 dias') && seloDoPlano(mensal).includes('Empresa+'));
confere('selo fica âmbar quando falta pouco', /class="plano perto"/.test(seloDoPlano(planoEfetivo({ plano: 'empresa', plano_ciclo: 'mensal', plano_ate: '2026-09-25' }, HOJE))));
confere('selo do vencido avisa', /class="plano venceu"/.test(seloDoPlano(venceu)));
confere('selo sem plano é vazio', seloDoPlano(null) === '');
confere('selo sem vencimento não fala de dias', !seloDoPlano(essencial).includes('dias'));
confere('nenhum selo tem undefined', ![mensal, anual, venceu, essencial, depois].some((p) => /undefined|NaN/.test(seloDoPlano(p))));

console.log('\ntolerância do atraso (5 dias)');
{
  // venceu em 01/10; a assinatura está viva (tolerancia vem do banco)
  const viva = { plano: 'empresa', plano_ciclo: 'mensal', plano_ate: '2026-10-01', tolerancia: true };
  const dia = (d) => planoEfetivo(viva, `2026-10-${String(d).padStart(2, '0')}`);
  confere('são 5 dias, e o teste grátis continua zerado', DIAS_DE_TOLERANCIA === 5 && DIAS_DE_TESTE === 0);
  const d4 = dia(5);
  confere('dia 4 de atraso: continua liberado, em atraso', d4.codigo === 'empresa' && !d4.leitura && podeLancar(d4) && d4.emAtraso && d4.diasDeAtraso === 4 && !d4.venceu, JSON.stringify(d4));
  confere('dia 4: até 06/10, falta 1 dia de tolerância', d4.toleranciaAte === '2026-10-06' && d4.toleranciaRestam === 1);
  const d5 = dia(6);
  confere('dia 5 de atraso: ainda liberado (último dia)', !d5.leitura && d5.emAtraso && d5.toleranciaRestam === 0);
  const d6 = dia(7);
  confere('dia 6 de atraso: somente leitura, "venceu"', d6.leitura && !podeLancar(d6) && d6.venceu && !d6.emAtraso && d6.codigo === 'nenhum');
  confere('no dia do vencimento não é atraso', !dia(1).emAtraso && !dia(1).leitura && dia(1).restam === 0);
  const semAss = planoEfetivo({ ...viva, tolerancia: false }, '2026-10-02');
  confere('sem assinatura viva (cancelou, estornou): sem tolerância — leitura no dia seguinte', semAss.leitura && semAss.venceu);
  const t = textoDoAtraso(d4);
  confere('o aviso diz há quantos dias, até quando e que o Pix libera na hora', /atrasado há 4 dias/.test(t) && /até 06\/10/.test(t) && /Pix/.test(t) && /na hora/.test(t), t);
  confere('no último dia, o aviso diz que é o último', /Hoje é o último dia/.test(textoDoAtraso(d5)));
  confere('"planos" no WhatsApp leva o aviso do atraso', textoDosPlanos(d4, 'https://x.test').includes('atrasado há 4 dias'));
  confere('selo em atraso avisa, sem dias negativos', /pagamento atrasado/.test(seloDoPlano(d4)) && !/-\d/.test(seloDoPlano(d4)));
  confere('sem undefined no atraso', !/undefined|NaN/.test(t + seloDoPlano(d4) + textoDosPlanos(d4)));
}

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
