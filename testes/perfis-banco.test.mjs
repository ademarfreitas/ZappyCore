/**
 * Permissões por cargo, configuráveis por empresa, contra o banco: o dono muda
 * o que o Vendedor pode e vale na hora (acessoDe — o mesmo do site e do
 * WhatsApp); o gerente só mexe em Escritório e Vendedor, e só com o que tem;
 * outra empresa não é afetada; voltar ao padrão.
 */
const { consulta, fecha } = await import('../src/banco.js');
const { acessoDe, perfisDaCasa, salvaPerfil, restauraPerfil, permissaoDaRota, permissaoDaIntencao, PERFIS } = await import('../src/perfis.js');
const { paginaPerfis } = await import('../src/html-equipe.js');
const { podeConceder, cargosQueConfigura } = await import('../src/perfis.js');

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${String(d).slice(0, 300)}`); }
};
const TELS = ['5534900007701', '5534900007702', '5534900007703', '5534900007704'];
const casas = [];
try {
  await consulta('DELETE FROM casa WHERE id IN (SELECT casa_id FROM pessoa WHERE telefone = ANY($1))', [TELS]);
  const novaCasa = async (nome) => {
    const c = (await consulta(`INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal, plano, plano_ate) VALUES ($1,$1,'produto',false,false,'pdv','2027-12-31') RETURNING id`, [nome])).rows[0].id;
    casas.push(c);
    return c;
  };
  const pessoa = async (casa, nome, tel, cargo, titular = false) => {
    const p = (await consulta(`INSERT INTO pessoa (casa_id, nome, telefone, papel) VALUES ($1,$2,$3,$4) RETURNING id`, [casa, nome, tel, titular ? 'titular' : 'adulto'])).rows[0].id;
    await consulta(`INSERT INTO funcionario (casa_id, pessoa_id, nome, telefone, cargo) VALUES ($1,$2,$3,$4,$5)`, [casa, p, nome, tel, cargo]);
    return p;
  };
  const casa = await novaCasa('Loja Permissões');
  const pDono = await pessoa(casa, 'Dona', TELS[0], 'proprietario', true);
  const pGer = await pessoa(casa, 'Gerson Gerente', TELS[1], 'gerente');
  const pVen = await pessoa(casa, 'Vera Vendedora', TELS[2], 'vendedor');
  const outra = await novaCasa('Outra Loja');
  const pVenOutra = await pessoa(outra, 'Vendedor da Outra', TELS[3], 'vendedor');
  const pode = (a, m, c) => { const p = permissaoDaRota(m, c); return !p || a.pode(p); };

  console.log('\npadrão');
  let p = await perfisDaCasa(casa);
  confere('sem configuração: os três cargos no padrão', ['gerente', 'escritorio', 'vendedor'].every((c) => !p[c].personalizado) && p.vendedor.permissoes.join() === PERFIS.vendedor.permissoes.join());
  let vera = await acessoDe(casa, pVen);
  confere('vendedora no padrão: só as próprias vendas, sem financeiro', vera.soProprias && !vera.pode('financeiro.ver'));

  console.log('\no dono personaliza o Vendedor');
  const dona = await acessoDe(casa, pDono);
  let r = await salvaPerfil(casa, 'vendedor', ['vendas.ver', 'vendas.lancar', 'clientes.ver', 'financeiro.ver', 'cobrar', 'produtos.ver'], { acesso: dona, pessoaId: pDono });
  confere('salvo', r.ok, JSON.stringify(r));
  vera = await acessoDe(casa, pVen);
  confere('vale na hora: vê todas as vendas, o financeiro e cobra', !vera.soProprias && vera.pode('financeiro.ver') && vera.pode('cobrar'));
  confere('e perdeu o que foi desmarcado (cadastrar cliente, orçamentos)', !vera.pode('clientes.editar') && !vera.pode('orcamentos.editar') && !vera.abas.includes('orcamentos'));
  confere('site: abre o fluxo de caixa; não abre novo orçamento', pode(vera, 'GET', '/financeiro/fluxo') && !pode(vera, 'GET', '/orcamentos/novo'));
  confere('WhatsApp: "quanto tenho a pagar" sim; cadastrar cliente não', vera.pode(permissaoDaIntencao({ intencao: 'fixas' })) && !vera.pode(permissaoDaIntencao({ intencao: 'cadastro_cliente' })));
  p = await perfisDaCasa(casa);
  confere('a tela mostra "personalizado por Dona"', p.vendedor.personalizado && p.vendedor.por === 'Dona');
  const outroVend = await acessoDe(outra, pVenOutra);
  confere('outra empresa não muda nada', outroVend.soProprias && !outroVend.pode('financeiro.ver'));

  console.log('\no gerente');
  const ger = await acessoDe(casa, pGer);
  confere('configura Escritório e Vendedor, não o próprio cargo', cargosQueConfigura(ger).join() === 'escritorio,vendedor');
  r = await salvaPerfil(casa, 'gerente', ['exportar', 'equipe.salarios'], { acesso: ger, pessoaId: pGer });
  confere('mexer no cargo de gerente: recusado', !!r.erro);
  // o dono deu "exportar" ao vendedor; o gerente edita o vendedor sem poder dar exportar
  await salvaPerfil(casa, 'vendedor', ['vendas.ver', 'vendas.lancar', 'exportar'], { acesso: dona, pessoaId: pDono });
  r = await salvaPerfil(casa, 'vendedor', ['vendas.proprias', 'vendas.lancar', 'clientes.editar', 'equipe.salarios'], { acesso: ger, pessoaId: pGer });
  vera = await acessoDe(casa, pVen);
  confere('gerente não dá o que não tem (salários)', r.ok && !vera.pode('equipe.salarios'));
  confere('e não tira o que só o dono deu (exportar continua)', vera.pode('exportar'), JSON.stringify(vera.permissoes));
  confere('o que ele pode mudar, muda (só as próprias, cadastra cliente)', vera.soProprias && vera.pode('clientes.editar') && vera.pode('clientes.ver'));
  r = await restauraPerfil(casa, 'escritorio', { acesso: ger });
  confere('gerente volta Escritório ao padrão (o padrão cabe no que ele tem)', r.ok);

  console.log('\na tela');
  const html = paginaPerfis({ dono: { nome: 'Gerson', negocio: 'Loja', acesso: ger }, cargo: 'vendedor', perfis: await perfisDaCasa(casa),
    editaveis: cargosQueConfigura(ger), limite: podeConceder(ger), form: 'tk' });
  confere('caixas por área, com o cargo e "personalizado"', /Permissões por cargo/.test(html) && /aria-label="Vendas e PDV"/.test(html) && /personalizado/.test(html));
  confere('para o gerente: Gerente travado, salários travado', /Gerente <small>só o proprietário<\/small>/.test(html) && /value="equipe.salarios"[^>]*disabled/.test(html));
  confere('marcado o que o cargo tem (cadastrar cliente)', /value="clientes.editar" checked/.test(html));

  console.log('\nvoltar ao padrão');
  r = await restauraPerfil(casa, 'vendedor', { acesso: dona });
  vera = await acessoDe(casa, pVen);
  confere('o dono volta o Vendedor ao padrão', r.ok && vera.permissoes.join() === PERFIS.vendedor.permissoes.join() && !(await perfisDaCasa(casa)).vendedor.personalizado);
  const donaDepois = await acessoDe(casa, pDono);
  confere('o titular tem tudo, sempre', donaDepois.perfil === 'proprietario' && donaDepois.pode('equipe.salarios') && donaDepois.pode('exportar'));
} catch (e) {
  confere('a suíte quebrou', false, e.stack);
} finally {
  for (const c of casas) await consulta('DELETE FROM casa WHERE id = $1', [c]).catch(() => {});
  await fecha();
}
console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
