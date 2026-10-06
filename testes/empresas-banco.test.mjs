/**
 * Planos de out/2026 contra o banco: multiempresa (filial usa o plano da
 * matriz, limite de empresas, troca de empresa só pelo titular), o limite de
 * mensagens do WhatsApp no Essencial e a tela de permissões seguindo o plano.
 */
const { consulta, fecha } = await import('../src/banco.js');
const { VERSAO_TERMOS } = await import('../src/juridico.js');
const { planoDaCasa, definePlano } = await import('../src/assinatura.js');
const { leSessao, abreSessao } = await import('../src/acesso.js');
const { quemGere, criaEmpresa, entraNaEmpresa, empresasDoGrupo, consolidado, validaEmpresa } = await import('../src/empresas.js');
const { contaNoPlano, SEMPRE_LIBERADO } = await import('../src/uso-whatsapp.js');
const { acessoDe, perfisDaCasa, cargosQueConfigura, podeConceder } = await import('../src/perfis.js');
const { paginaPerfis } = await import('../src/html-equipe.js');
const { paginaEmpresas } = await import('../src/html-empresas.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 300)}`); }
};
const HOJE = new Date().toISOString().slice(0, 10);
const TELS = ['5534900008801', '5534900008802'];
const casas = [];
try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const cria = async (nome, tel) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal) VALUES ($1,$1,'ambos',false,false) RETURNING id`, [nome])).rows[0].id;
    casas.push(c);
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel, termos_versao, entrou_em) VALUES ($1,'Dona Matriz',$2,'titular',$3,now()) RETURNING id`, [c, tel, VERSAO_TERMOS])).rows[0].id;
    return { casa: c, pessoa: p };
  };
  const m = await cria('Matriz Ltda', TELS[0]);
  const sessao = async (casa, pessoa, dono = null) => leSessao((await abreSessao(casa, pessoa, 'teste', 'senha', dono)).sessao);

  console.log('\nsem plano: nada libera');
  let p = await planoDaCasa(m.casa, HOJE);
  confere('conta nova (sem teste grátis): somente leitura', p.leitura && !p.emTeste);

  console.log('\nEssencial: uma empresa só');
  await definePlano(m.casa, 'essencial', { ciclo: 'mensal', hoje: HOJE, origem: 'pagamento' });
  p = await planoDaCasa(m.casa, HOJE);
  confere('pagou o Essencial: libera na hora', !p.leitura && p.codigo === 'essencial');
  let dona = await sessao(m.casa, m.pessoa);
  const g = await quemGere(dona);
  let r = await criaEmpresa(g.raizId, g.donoPessoaId, validaEmpresa({ nome: 'Filial Centro' }).dados, { limite: p.limites.empresas });
  confere('Essencial: não cria segunda empresa (limite 1)', !!r.erro && /1 empresa/.test(r.erro), JSON.stringify(r));

  console.log('\nEmpresa+: até 3 empresas');
  await definePlano(m.casa, 'empresa', { ciclo: 'mensal', hoje: HOJE, origem: 'troca' });
  p = await planoDaCasa(m.casa, HOJE);
  r = await criaEmpresa(g.raizId, g.donoPessoaId, validaEmpresa({ nome: 'Filial Centro', cnpj: '11.222.333/0001-81' }).dados, { limite: p.limites.empresas });
  confere('cria a filial', r.ok, JSON.stringify(r));
  const filial = r.id; casas.push(filial);
  r = await criaEmpresa(g.raizId, g.donoPessoaId, validaEmpresa({ nome: 'Outra', cnpj: '11222333000181' }).dados, { limite: 3 });
  confere('CNPJ repetido no grupo: recusa', !!r.erros?.cnpj);
  r = await criaEmpresa(g.raizId, g.donoPessoaId, validaEmpresa({ nome: 'Filial Bairro' }).dados, { limite: 3 });
  casas.push(r.id);
  r = await criaEmpresa(g.raizId, g.donoPessoaId, validaEmpresa({ nome: 'Quarta' }).dados, { limite: 3 });
  confere('a quarta passa do limite (3)', !!r.erro && /3 empresas/.test(r.erro));
  const pf = await planoDaCasa(filial, HOJE);
  confere('a filial usa o plano da matriz', pf.codigo === 'empresa' && pf.filial && !pf.leitura);

  console.log('\ntrocar de empresa');
  const t = await entraNaEmpresa(dona, filial, 'teste');
  const naFilial = await leSessao(t.sessao);
  confere('entra na filial como titular, lembrando quem trocou', t.ok && naFilial.casaId === filial && naFilial.donoPessoaId === m.pessoa);
  const acessoFilial = await acessoDe(filial, naFilial.pessoaId);
  confere('na filial é proprietário', acessoFilial.perfil === 'proprietario');
  const volta = await entraNaEmpresa(naFilial, m.casa, 'teste');
  const deVolta = await leSessao(volta.sessao);
  confere('volta para a matriz com a própria pessoa', volta.ok && deVolta.casaId === m.casa && deVolta.pessoaId === m.pessoa && !deVolta.donoPessoaId);
  const estranha = await cria('Empresa de Outro', TELS[1]);
  const fora = await entraNaEmpresa(dona, estranha.casa, 'teste');
  confere('empresa de fora do grupo: recusa', !!fora.erro);
  const outroDono = await sessao(estranha.casa, estranha.pessoa);
  confere('o titular de outra conta não troca para a minha filial', !!(await entraNaEmpresa(outroDono, filial, 'teste')).erro);

  console.log('\npainel consolidado');
  await consulta(`INSERT INTO venda (casa_id, numero, total, forma_pagamento) VALUES ($1, 1, 100, 'pix'), ($2, 1, 250, 'pix')`, [m.casa, filial]);
  const emps = await empresasDoGrupo(g.raizId, HOJE);
  const tot = consolidado(emps);
  confere('3 empresas, a principal primeiro; vendas somadas', emps.length === 3 && emps[0].principal && tot.vendas_mes === 350 && tot.qtd_vendas === 2, JSON.stringify(tot));
  const pagina = paginaEmpresas({ dono: { nome: 'Dona', negocio: 'Matriz', acesso: null }, plano: p, empresas: emps, total: tot, atualId: m.casa, limite: 3, form: 'f' });
  confere('a página: consolidado, cartões e "entrar"; sem formulário (cheio)', /Todas as empresas/.test(pagina) && /Entrar nesta empresa/.test(pagina) && !/Adicionar empresa<\/h2>/.test(pagina));

  console.log('\nplano da matriz cai: filial fica somente leitura');
  await definePlano(m.casa, 'essencial', { ciclo: 'mensal', hoje: HOJE, origem: 'troca' });
  const pf2 = await planoDaCasa(filial, HOJE);
  confere('matriz no Essencial (sem multiempresa): filial somente leitura', pf2.leitura && pf2.filial);
  await definePlano(m.casa, 'empresa', { ciclo: 'mensal', hoje: HOJE, origem: 'troca' });

  console.log('\nWhatsApp: 50 mensagens no Essencial');
  const mes = HOJE.slice(0, 7);
  let u;
  for (let i = 0; i < 50; i++) u = await contaNoPlano(m.casa, mes, 50, HOJE);
  confere('a 50ª ainda passa', !u.acima && u.restam === 0);
  u = await contaNoPlano(m.casa, mes, 50, HOJE);
  confere('a 51ª passa do limite e avisa', u.acima && u.avisar);
  u = await contaNoPlano(m.casa, mes, 50, HOJE);
  confere('a 52ª: acima, sem avisar de novo no mesmo dia', u.acima && !u.avisar);
  u = await contaNoPlano(m.casa, '2099-01', 50, HOJE);
  confere('mês novo: zera', !u.acima && u.usadas === 1);
  confere('Empresa+: sem limite (nem conta)', !(await contaNoPlano(m.casa, mes, Infinity, HOJE)).acima);
  confere('"planos", "senha" e "apagar meus dados" passam sempre', ['planos', 'Senha', 'esqueci a senha', 'apagar meus dados', 'exportar meus dados'].every((x) => SEMPRE_LIBERADO.test(x)) && !SEMPRE_LIBERADO.test('vendi 50 pro joão'));

  console.log('\npermissões por cargo seguem o plano');
  await definePlano(m.casa, 'essencial', { ciclo: 'mensal', hoje: HOJE, origem: 'troca' });
  p = await planoDaCasa(m.casa, HOJE);
  const ac = await acessoDe(m.casa, m.pessoa);
  const tela = paginaPerfis({ dono: { nome: 'Dona', negocio: 'Matriz', acesso: ac }, plano: p, cargo: 'vendedor', perfis: await perfisDaCasa(m.casa),
    editaveis: cargosQueConfigura(ac), limite: podeConceder(ac), form: 'f' });
  confere('Essencial: Notas fiscais travadas, apontando o Empresa+', /class="caixa-p fora" aria-label="Notas fiscais"/.test(tela) && /🔒 Empresa\+</.test(tela));
  confere('e avisa o que falta: PDV, CRM e contador', /O PDV \(frente de caixa\): no <a href="\/planos">Empresa\+ PDV/.test(tela) && /O CRM \(funil e campanhas\): no <a href="\/planos">Empresa\+ CRM/.test(tela) && /Contador e impostos: no/.test(tela));
} catch (e) {
  confere('a suíte quebrou', false, e.stack);
} finally {
  for (const c of casas.reverse()) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
