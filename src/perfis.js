/**
 * Perfis de acesso: o que cada cargo da Minha Equipe pode ver e fazer.
 *
 * A matriz mora AQUI e só aqui. O site (rota, menu, botão) e o WhatsApp
 * (cada comando) perguntam a este módulo — perfil que vale num canal e não no
 * outro é porta aberta: o vendedor sem Financeiro no site perguntaria
 * "quanto tenho em caixa" no WhatsApp.
 *
 * Desenho, como nos ERPs de mercado (Bling, Omie, Tiny, Conta Azul, SAP B1):
 *   · permissão por ÁREA e por AÇÃO (ver ≠ lançar ≠ cadastrar), não por tela;
 *   · menor privilégio: cada perfil tem o que o trabalho dele pede;
 *   · segregação de funções: quem vende não dá baixa em dinheiro, quem mexe
 *     no dinheiro não lança venda; custo e margem ficam longe do balcão;
 *   · dado de RH (salário) e dado da conta (CNPJ, exportar tudo, apagar) só
 *     com o dono;
 *   · o titular é sempre Proprietário, qualquer que seja o cargo dele na
 *     equipe — a conta não pode ficar sem ninguém que a administre.
 *
 * Plano e perfil são coisas diferentes e se somam: o plano diz o que a
 * EMPRESA contratou; o perfil diz o que ESTA PESSOA pode, dentro disso.
 */
import { consulta } from './banco.js';

/** Cada permissão, com o texto que aparece na tela de perfis. */
export const PERMISSOES = {
  painel:                 'Painel: caixa, projeção e o que fazer agora',
  empresa:                'Minha Empresa: dados cadastrais, CNPJ e logo',
  'equipe.ver':           'Minha Equipe: ver quem trabalha e quem entra',
  'equipe.gerir':         'Minha Equipe: adicionar, mudar cargo, desligar, dar e tirar acesso',
  'equipe.salarios':      'Minha Equipe: ver e mudar salários',
  'clientes.ver':         'Clientes: lista e ficha, com o que o cliente deve',
  'clientes.editar':      'Clientes: cadastrar, editar e importar',
  cobrar:                 'Cobrança: mandar cobrança e ver a carteira de cobrança',
  'produtos.ver':         'Produtos: lista com preço e estoque',
  'produtos.custo':       'Produtos: ver custo e margem',
  'produtos.editar':      'Produtos: cadastrar, mudar preço e custo, importar',
  'vendas.ver':           'Vendas: ver as de todos',
  'vendas.proprias':      'Vendas: ver só as próprias',
  'vendas.lancar':        'Vendas: registrar venda',
  'orcamentos.ver':       'Orçamentos: ver os de todos',
  'orcamentos.proprios':  'Orçamentos: ver só os próprios',
  'orcamentos.editar':    'Orçamentos: criar, editar, enviar e marcar como aprovado',
  'fiscal.ver':           'Notas fiscais: ver, baixar PDF e XML, pacote do contador',
  'fiscal.emitir':        'Notas fiscais: emitir, cancelar, carta de correção, devolução e inutilização',
  'fiscal.configurar':    'Notas fiscais: configuração, certificado digital e naturezas de operação',
  'fornecedores.ver':     'Fornecedores: lista e quanto se deve',
  'fornecedores.editar':  'Fornecedores: cadastrar, editar e importar',
  'financeiro.ver':       'Financeiro: contas, fluxo de caixa, extrato e livro caixa',
  'financeiro.lancar':    'Financeiro: gastos, recebimentos, pagamentos, caixa e contas fixas',
  'estoque.ver':          'Estoque: posição e o que repor',
  'estoque.movimentar':   'Estoque: entrada de mercadoria e contagem',
  relatorios:             'Relatórios, DRE, Perguntar e simulações',
  historico:              'Histórico: ver tudo o que foi lançado',
  'desfazer.todos':       'Histórico: desfazer lançamento de outra pessoa',
  exportar:               'Exportar todos os dados da empresa',
};
const TODAS = Object.keys(PERMISSOES);

/**
 * A matriz. Proprietário tem tudo; os outros, o que o trabalho pede.
 * Mudar o que um cargo pode é mudar uma linha aqui (e o teste que a confere).
 */
export const PERFIS = {
  proprietario: {
    rotulo: 'Proprietário',
    resumo: 'Tudo, inclusive salários, dados da empresa e exportar.',
    permissoes: TODAS,
  },
  gerente: {
    rotulo: 'Gerente',
    resumo: 'Toca a operação inteira. Não vê salários nem mexe nos dados da conta.',
    // certificado digital e regime fiscal são dado da conta, como o CNPJ
    permissoes: TODAS.filter((p) => !['equipe.salarios', 'empresa', 'exportar', 'fiscal.configurar'].includes(p)),
  },
  escritorio: {
    rotulo: 'Escritório',
    resumo: 'Administrativo e financeiro: dinheiro, estoque, compras, cadastros, notas fiscais e relatórios. Não registra venda.',
    permissoes: [
      'painel', 'financeiro.ver', 'financeiro.lancar', 'cobrar',
      'estoque.ver', 'estoque.movimentar',
      'produtos.ver', 'produtos.custo', 'produtos.editar',
      'fornecedores.ver', 'fornecedores.editar',
      'clientes.ver', 'clientes.editar',
      'vendas.ver', 'orcamentos.ver', 'relatorios', 'historico',
      // o escritório emite a nota da venda que o vendedor fez
      'fiscal.ver', 'fiscal.emitir',
    ],
  },
  vendedor: {
    rotulo: 'Vendedor',
    resumo: 'Clientes, produtos e serviços (sem custo), as próprias vendas e os próprios orçamentos.',
    permissoes: ['clientes.ver', 'clientes.editar', 'produtos.ver', 'vendas.proprias', 'vendas.lancar', 'orcamentos.proprios', 'orcamentos.editar'],
  },
};

/** As abas do menu, na ordem do menu, e a permissão que abre cada uma. */
const ABA = {
  painel: 'painel',
  comando: 'relatorios',
  empresa: 'empresa',
  equipe: 'equipe.ver',
  clientes: 'clientes.ver',
  produtos: 'produtos.ver',
  servicos: 'produtos.ver',
  vendas: ['vendas.ver', 'vendas.proprias'],
  orcamentos: ['orcamentos.ver', 'orcamentos.proprios'],
  fiscal: 'fiscal.ver',
  fornecedores: 'fornecedores.ver',
  financeiro: 'financeiro.ver',
  estoque: 'estoque.ver',
  relatorios: 'relatorios',
  historico: 'historico',
  contador: 'exportar',
  pdv: 'vendas.lancar',
  crm: 'clientes.ver',
};

// ------------------------------------------------ cargos configuráveis

/**
 * As caixas da tela "Permissões por cargo": cada área com as suas
 * permissões. Vendas e Orçamentos têm uma ESCOLHA (não vê / só as próprias /
 * todas), porque "próprias" e "todas" não fazem sentido juntas.
 * Toda permissão de PERMISSOES aparece aqui exatamente uma vez (teste).
 */
export const CAIXAS = [
  { area: 'Painel', ic: 'painel', itens: [['painel', 'Ver o painel: caixa, projeção e o que fazer agora']] },
  { area: 'Clientes e CRM', ic: 'clientes', parcial: ['crm', 'O CRM (funil e campanhas)'], itens: [['clientes.ver', 'Ver clientes, a ficha e o CRM'], ['clientes.editar', 'Cadastrar, editar, importar e mexer no funil']] },
  { area: 'Cobrança', ic: 'receber', itens: [['cobrar', 'Mandar cobrança e ver a carteira de cobrança']] },
  { area: 'Produtos e serviços', ic: 'produtos', itens: [['produtos.ver', 'Ver lista, preço e estoque'], ['produtos.custo', 'Ver custo e margem'], ['produtos.editar', 'Cadastrar, mudar preço e custo, importar']] },
  { area: 'Vendas e PDV', ic: 'vendas', parcial: ['pdv', 'O PDV (frente de caixa)'], escolha: { nome: 'vendas', rotulo: 'Quais vendas vê', opcoes: [['', 'Nenhuma'], ['vendas.proprias', 'Só as próprias'], ['vendas.ver', 'Todas']] },
    itens: [['vendas.lancar', 'Registrar venda e operar o PDV (caixa)']] },
  { area: 'Orçamentos', ic: 'orcamentos', escolha: { nome: 'orcamentos', rotulo: 'Quais orçamentos vê', opcoes: [['', 'Nenhum'], ['orcamentos.proprios', 'Só os próprios'], ['orcamentos.ver', 'Todos']] },
    itens: [['orcamentos.editar', 'Criar, editar, enviar e marcar como aprovado']] },
  { area: 'Notas fiscais', ic: 'fiscal', recurso: 'fiscal', itens: [['fiscal.ver', 'Ver e baixar PDF e XML'], ['fiscal.emitir', 'Emitir, cancelar, carta de correção e devolução'], ['fiscal.configurar', 'Configuração e certificado digital']] },
  { area: 'Fornecedores', ic: 'fornecedores', itens: [['fornecedores.ver', 'Ver fornecedores e quanto se deve'], ['fornecedores.editar', 'Cadastrar, editar e importar']] },
  { area: 'Financeiro', ic: 'financeiro', itens: [['financeiro.ver', 'Ver contas, fluxo de caixa, extrato e livro caixa'], ['financeiro.lancar', 'Lançar gastos, recebimentos, pagamentos e caixa']] },
  { area: 'Estoque', ic: 'estoque', itens: [['estoque.ver', 'Ver posição e o que repor'], ['estoque.movimentar', 'Entrada de mercadoria, nota do fornecedor e contagem']] },
  { area: 'Relatórios', ic: 'relatorios', parcial: ['comparativo', 'Os relatórios estratégicos (DRE, curva ABC, margem)'], itens: [['relatorios', 'Relatórios, DRE, Perguntar e simulações']] },
  { area: 'Histórico', ic: 'historico', itens: [['historico', 'Ver tudo o que foi lançado'], ['desfazer.todos', 'Desfazer lançamento de outra pessoa']] },
  { area: 'Minha Equipe', ic: 'equipe', itens: [['equipe.ver', 'Ver a equipe'], ['equipe.gerir', 'Adicionar pessoas, mudar cargo, dar e tirar acesso'], ['equipe.salarios', 'Ver e mudar salários']] },
  { area: 'Empresa e dados', ic: 'empresa', parcial: ['contador', 'Contador e impostos'], itens: [['empresa', 'Minha Empresa: dados, CNPJ, Pix e maquininha'], ['exportar', 'Exportar todos os dados e o pacote do contador']] },
];

/** O que pede cuidado ao dar: dinheiro da equipe, dados da conta, desfazer dos outros. */
export const SENSIVEIS = new Set(['equipe.salarios', 'equipe.gerir', 'empresa', 'exportar', 'fiscal.configurar', 'desfazer.todos', 'produtos.custo']);

/** Quem faz também vê: mexer sem ver não existe. */
const IMPLICA = {
  'clientes.editar': 'clientes.ver', 'produtos.custo': 'produtos.ver', 'produtos.editar': 'produtos.ver',
  'fiscal.emitir': 'fiscal.ver', 'fiscal.configurar': 'fiscal.ver', 'fornecedores.editar': 'fornecedores.ver',
  'estoque.movimentar': 'estoque.ver', 'desfazer.todos': 'historico', 'equipe.gerir': 'equipe.ver', 'equipe.salarios': 'equipe.ver',
};

export const CARGOS_CONFIGURAVEIS = ['gerente', 'escritorio', 'vendedor'];

/** Só permissões conhecidas, com o que cada uma implica, na ordem da lista. Pura. */
export function normalizaPermissoes(lista) {
  const s = new Set((lista ?? []).filter((p) => PERMISSOES[p]));
  for (const p of [...s]) if (IMPLICA[p]) s.add(IMPLICA[p]);
  // "todas" já contém "as próprias"
  if (s.has('vendas.ver')) s.delete('vendas.proprias');
  if (s.has('orcamentos.ver')) s.delete('orcamentos.proprios');
  return TODAS.filter((p) => s.has(p));
}

/** Os cargos que esta pessoa pode configurar. */
export function cargosQueConfigura(acesso) {
  if (!acesso) return [];
  if (acesso.perfil === 'proprietario') return [...CARGOS_CONFIGURAVEIS];
  if (acesso.pode('equipe.gerir')) return ['escritorio', 'vendedor'];
  return [];
}

/** O que esta pessoa pode dar: o proprietário, tudo; os outros, só o que eles mesmos têm. */
export const podeConceder = (acesso) => new Set(acesso?.perfil === 'proprietario' ? TODAS : acesso?.permissoes ?? []);

/** As permissões de cada cargo NESTA empresa: o padrão, ou o que o dono configurou. */
export async function perfisDaCasa(casaId) {
  const r = (await consulta(
    `SELECT pc.cargo, pc.permissoes, pc.atualizado_em, p.nome AS por
       FROM perfil_casa pc LEFT JOIN pessoa p ON p.id = pc.atualizado_por WHERE pc.casa_id = $1`, [casaId])).rows;
  const salvo = Object.fromEntries(r.map((x) => [x.cargo, x]));
  return Object.fromEntries(CARGOS_CONFIGURAVEIS.map((c) => [c, salvo[c]
    ? { permissoes: normalizaPermissoes(salvo[c].permissoes), personalizado: true, em: salvo[c].atualizado_em, por: salvo[c].por }
    : { permissoes: [...PERFIS[c].permissoes], personalizado: false }]));
}

/**
 * Salva o que um cargo pode. Quem não é proprietário só mexe no que ele mesmo
 * tem: o resto do cargo (o que o proprietário deu) fica como estava — e ele
 * não consegue dar a ninguém mais do que tem.
 */
export async function salvaPerfil(casaId, cargo, lista, { acesso, pessoaId = null }) {
  if (!cargosQueConfigura(acesso).includes(cargo)) return { erro: 'Você não pode mudar as permissões deste cargo.' };
  const limite = podeConceder(acesso);
  const atual = (await perfisDaCasa(casaId))[cargo].permissoes;
  const pedido = normalizaPermissoes(lista).filter((p) => limite.has(p));
  const final = normalizaPermissoes([...pedido, ...atual.filter((p) => !limite.has(p))]);
  const { audita } = await import('./auditoria.js');
  await audita(casaId, { pessoaId, entidade: 'permissoes', entidadeId: cargo, acao: 'alterou', antes: { permissoes: atual }, depois: { permissoes: final } });
  await consulta(
    `INSERT INTO perfil_casa (casa_id, cargo, permissoes, atualizado_em, atualizado_por) VALUES ($1, $2, $3, now(), $4)
     ON CONFLICT (casa_id, cargo) DO UPDATE SET permissoes = EXCLUDED.permissoes, atualizado_em = now(), atualizado_por = EXCLUDED.atualizado_por`,
    [casaId, cargo, final, pessoaId]);
  return { ok: true, permissoes: final };
}

/** Volta o cargo ao padrão do Zappy Core (se quem pede pode dar tudo o que o padrão tem). */
export async function restauraPerfil(casaId, cargo, { acesso }) {
  if (!cargosQueConfigura(acesso).includes(cargo)) return { erro: 'Você não pode mudar as permissões deste cargo.' };
  const limite = podeConceder(acesso);
  if (PERFIS[cargo].permissoes.some((p) => !limite.has(p))) return { erro: 'O padrão deste cargo tem permissões que só o proprietário pode dar.' };
  await consulta('DELETE FROM perfil_casa WHERE casa_id = $1 AND cargo = $2', [casaId, cargo]);
  return { ok: true };
}

/**
 * O acesso de alguém, a partir do cargo. Sem cargo conhecido, o mínimo
 * (vendedor). `permissoes`: o que a empresa configurou para o cargo (no lugar
 * do padrão) — nunca vale para o Proprietário, que tem tudo.
 */
export function acessoDoPerfil({ cargo = null, titular = false, funcionarioId = null, permissoes = null } = {}) {
  const perfil = titular ? 'proprietario' : PERFIS[cargo] ? cargo : 'vendedor';
  const tem = new Set(perfil !== 'proprietario' && Array.isArray(permissoes) ? normalizaPermissoes(permissoes) : PERFIS[perfil].permissoes);
  const pode = (p) => (Array.isArray(p) ? p.some((x) => tem.has(x)) : tem.has(p));
  const abas = Object.keys(ABA).filter((k) => pode(ABA[k]));
  return {
    perfil,
    rotulo: PERFIS[perfil].rotulo,
    titular,
    funcionarioId,
    pode,
    permissoes: TODAS.filter((p) => tem.has(p)),
    abas,
    // onde a pessoa cai ao entrar: o painel, ou a primeira aba que ela tem
    inicio: `/${abas.includes('painel') ? 'painel' : abas[0] ?? 'planos'}`,
    // vendedor vê só as próprias vendas e os próprios orçamentos
    soProprias: !tem.has('vendas.ver') && tem.has('vendas.proprias'),
    soPropriosOrcamentos: !tem.has('orcamentos.ver') && tem.has('orcamentos.proprios'),
  };
}

/** Quem é, no banco: o papel da pessoa e o cargo do funcionário ligado a ela. */
export async function acessoDe(casaId, pessoaId) {
  if (!pessoaId) return acessoDoPerfil({});
  const r = (await consulta(
    `SELECT p.papel, f.id AS funcionario_id, f.cargo, f.ativo
       FROM pessoa p LEFT JOIN funcionario f ON f.pessoa_id = p.id
      WHERE p.id = $1 AND p.casa_id = $2`, [pessoaId, casaId])).rows[0];
  if (!r) return acessoDoPerfil({});
  // funcionário desligado com acesso esquecido: o mínimo, nunca o que tinha
  const cargo = r.ativo === false ? null : r.cargo;
  // quem entrou antes da Minha Equipe existir e ainda não tem funcionário:
  // o titular é dono; os outros continuam como estavam até o dono ajustar
  const semEquipe = r.funcionario_id === null && r.papel !== 'titular';
  const efetivo = semEquipe ? 'escritorio' : cargo;
  // o que ESTA empresa configurou para o cargo (Minha Equipe → Permissões por cargo)
  const config = r.papel !== 'titular' && CARGOS_CONFIGURAVEIS.includes(efetivo)
    ? (await consulta('SELECT permissoes FROM perfil_casa WHERE casa_id = $1 AND cargo = $2', [casaId, efetivo])).rows[0]?.permissoes ?? null
    : null;
  return acessoDoPerfil({ cargo: efetivo, titular: r.papel === 'titular', funcionarioId: r.funcionario_id, permissoes: config });
}

/**
 * A permissão que uma rota do site exige. `null` = aberta a quem tem sessão
 * (planos, sair). Rota que não está aqui exige Proprietário — o que é novo
 * nasce fechado, não aberto.
 */
export function permissaoDaRota(metodo, caminho) {
  const c = caminho.replace(/\/+$/, '') || '/';
  const post = metodo === 'POST';
  const id = '[0-9a-f-]{36}';
  if (['/', '/sair', '/planos', '/entrar', '/entrar/codigo', '/entrar/verificacao', '/conta/senha', '/conta/mfa'].includes(c)) return null;
  if (c === '/painel') return 'painel';
  if (c === '/gerencial/orcamento' || c === '/gerencial/projecao' || c === '/gerencial/mes') return post && c === '/gerencial/orcamento' ? 'financeiro.lancar' : 'relatorios';
  if (c === '/tarefas') return 'painel';
  // sugestões dos agentes: cada tipo confere a permissão dele ao aprovar (agentes.js); ligar e desligar, a rota confere 'empresa'
  if (c === '/sugestoes') return 'painel';
  // créditos de campanha: comprar é gastar dinheiro da empresa
  if (c === '/creditos') return post ? 'empresa' : 'clientes.ver';
  if (c === '/aprovacoes') return 'financeiro.ver';
  if (c === '/auditoria') return 'exportar';
  if (c === '/contratos') return post ? 'financeiro.lancar' : 'financeiro.ver';
  if (c === '/comissoes') return 'equipe.ver';
  if (c === '/conciliacao' || c === '/conciliacao/maquininha') return 'financeiro.lancar';
  if (c === '/integracoes') return 'empresa';
  if (c === '/compras/reposicao') return post ? 'estoque.movimentar' : 'estoque.ver';
  if (c === '/comando' || c === '/gerencial/dre' || c === '/gerencial/lancamentos') return 'relatorios';
  if (c === '/gerencial/centros') return post ? 'financeiro.lancar' : 'relatorios';
  if (/^\/clientes\/[0-9a-f-]{36}\/credito$/i.test(c)) return 'clientes.editar';
  if (c === '/empresas' || /^\/empresas\/[0-9a-f-]{36}\/entrar$/i.test(c)) return 'empresa';
  // o balcão: quem lança venda opera o caixa (o relatório de um caixa é do financeiro, conferido na rota)
  if (c === '/pdv' || c.startsWith('/pdv/')) return 'vendas.lancar';
  // CRM: quem vê clientes vê o CRM; mudar (anotar, funil, campanha) é de quem edita clientes
  if (c === '/crm/cashback' && post) return 'empresa';
  if (c === '/crm' || c.startsWith('/crm/')) return post || /^\/crm\/campanhas\/[0-9a-f-]{36}\/enviar\//i.test(c) ? 'clientes.editar' : 'clientes.ver';
  // levar os números da empresa ao contador é do dono (a mesma permissão de exportar)
  if (c === '/contador' || c.startsWith('/contador/')) return 'exportar';
  if (c === '/empresa' || c === '/empresa/logo' || c === '/empresa/recebimentos' || c === '/empresa/codigos' || c === '/empresa/avisos' || c === '/empresa/resumo' || c === '/avisos/lidos') return 'empresa';
  // o que cada cargo pode: quem gere a equipe configura (dentro do que tem — salvaPerfil)
  if (c === '/equipe/perfis') return 'equipe.gerir';
  if (c === '/equipe') return post ? 'equipe.gerir' : 'equipe.ver';
  if (new RegExp(`^/equipe/${id}$`, 'i').test(c)) return 'equipe.gerir';
  if (c === '/clientes') return 'clientes.ver';
  if (new RegExp(`^/clientes/${id}$`, 'i').test(c)) return post ? 'clientes.editar' : 'clientes.ver';
  if (c === '/produtos') return 'produtos.ver';
  // grade (tamanho e cor): ver é de quem vê produtos; criar e dar entrada, de quem edita
  if (c === '/produtos/grades' || new RegExp(`^/produtos/grades/${id}$`, 'i').test(c)) return post ? 'produtos.editar' : 'produtos.ver';
  // estoque nas lojas: ver é do estoque; transferir e receber, de quem movimenta
  if (c === '/estoque/lojas') return 'estoque.ver';
  if (c === '/estoque/transferencias' || new RegExp(`^/estoque/transferencias/${id}$`, 'i').test(c)) return post ? 'estoque.movimentar' : 'estoque.ver';
  if (c === '/vendas') return ['vendas.ver', 'vendas.proprias'];
  if (c === '/vender') return 'vendas.lancar';
  // serviços: o mesmo catálogo dos produtos, as mesmas permissões
  if (c === '/servicos') return post ? 'produtos.editar' : 'produtos.ver';
  if (new RegExp(`^/servicos/${id}$`, 'i').test(c)) return post ? 'produtos.editar' : 'produtos.ver';
  // orçamentos: ver (todos ou os próprios); criar, editar, enviar e aprovar
  if (c === '/orcamentos') return post ? 'orcamentos.editar' : ['orcamentos.ver', 'orcamentos.proprios'];
  if (c === '/orcamentos/novo') return 'orcamentos.editar';
  if (new RegExp(`^/orcamentos/${id}$`, 'i').test(c)) return post ? 'orcamentos.editar' : ['orcamentos.ver', 'orcamentos.proprios'];
  if (new RegExp(`^/orcamentos/${id}/(editar|enviar|cancelar)$`, 'i').test(c)) return 'orcamentos.editar';
  if (new RegExp(`^/orcamentos/${id}/aprovar$`, 'i').test(c)) return ['orcamentos.editar'];
  // fatura: ver e mandar o link é cobrança
  if (new RegExp(`^/faturas/${id}(/enviar)?$`, 'i').test(c)) return 'cobrar';
  // notas fiscais: ver e baixar; emitir e tudo o que mexe numa nota; configurar é do dono
  if (c === '/fiscal' || c === '/fiscal/contador') return 'fiscal.ver';
  if (c === '/fiscal/configurar' || c === '/fiscal/conectar' || c === '/fiscal/direto' || c === '/fiscal/nfce-direta') return 'fiscal.configurar';
  if (c === '/fiscal/naturezas') return post ? 'fiscal.configurar' : 'fiscal.ver';
  if (new RegExp(`^/fiscal/naturezas/${id}$`, 'i').test(c)) return 'fiscal.configurar';
  if (c === '/fiscal/inutilizar') return post ? 'fiscal.emitir' : 'fiscal.ver';
  if (new RegExp(`^/fiscal/venda/${id}$`, 'i').test(c)) return 'fiscal.emitir';
  if (new RegExp(`^/fiscal/notas/${id}(/(pdf|xml))?$`, 'i').test(c)) return post ? 'fiscal.emitir' : 'fiscal.ver';
  if (new RegExp(`^/fiscal/notas/${id}/[a-z]+$`, 'i').test(c)) return 'fiscal.emitir';
  if (c === '/fornecedores') return post ? 'fornecedores.editar' : 'fornecedores.ver';
  if (c === '/estoque') return 'estoque.ver';
  // entrada pela NF-e de compra: quem dá entrada de mercadoria (as contas a pagar, só com financeiro.lancar — conferido na rota)
  if (c === '/estoque/nota') return 'estoque.movimentar';
  // devolução ao fornecedor: tira do estoque (a conta a receber, só com financeiro.lancar — conferido na rota)
  if (c === '/compras/devolucao') return post ? 'estoque.movimentar' : 'estoque.ver';
  // depósitos e lotes: ver é do estoque; criar depósito, transferir e dar entrada com lote, de quem movimenta
  if (c === '/estoque/depositos' || c === '/estoque/lotes') return post ? 'estoque.movimentar' : 'estoque.ver';
  if (c === '/financeiro' || c.startsWith('/financeiro/')) return 'financeiro.ver';
  if (c.startsWith('/receber/') || c.startsWith('/pagar/')) return 'financeiro.lancar';
  if (c.startsWith('/cobrar/')) return 'cobrar';
  // cobrança automática e boletos (cobranca/web.js): é cobrar; ligar a régua é conferido lá ("empresa")
  if (c === '/cobranca' || c.startsWith('/cobranca/')) return 'cobrar';
  if (c === '/historico') return 'historico';
  if (c === '/historico/desfazer') return 'historico';
  if (c === '/perguntar') return 'relatorios';
  if (c === '/exportar' || c === '/exportar.json') return 'exportar';
  const cad = c.match(/^\/(?:cadastrar|importar|importar\/modelo)\/(clientes|produtos|fornecedores)(?:\/confirmar|\.(?:csv|xlsx))?$/);
  if (cad) return `${cad[1]}.editar`;
  // os relatórios que são a planilha de uma aba seguem a aba; os outros, Relatórios
  const rel = c.match(/^\/relatorios(?:\/([a-z]+)(?:\.(?:csv|xlsx))?)?$/);
  if (rel) {
    const daAba = { clientes: 'clientes.ver', produtos: 'produtos.ver', vendas: ['vendas.ver', 'vendas.proprias'], fornecedores: 'fornecedores.ver', estoque: 'estoque.ver' };
    return daAba[rel[1]] ?? 'relatorios';
  }
  return 'exportar';
}

/**
 * A permissão de cada comando do WhatsApp. `null` = qualquer um (painel,
 * planos, e-mail, desfazer o PRÓPRIO lançamento). Comando que não está aqui
 * exige Proprietário.
 */
export function permissaoDaIntencao(r) {
  switch (r.intencao) {
    case 'contador': return 'exportar';
    case 'crm': return r.acao === 'oportunidade' ? 'clientes.editar' : 'clientes.ver';
    case 'desconhecido': case 'planos': case 'indicar': case 'painel': case 'email': case 'privacidade': case 'pedido':
    case 'desfazer': case 'corrigir': case 'apagar_dados': case 'exportar_dados':
      return null;
    case 'venda': return 'vendas.lancar';
    case 'cadastro_cliente': return 'clientes.editar';
    case 'cadastro_fornecedor': return 'fornecedores.editar';
    case 'gasto': case 'recebimento': case 'nao_pagou': case 'caixa': case 'fixa': case 'fixa_fim':
      return 'financeiro.lancar';
    case 'fixas': return 'financeiro.ver';
    case 'cobrancas': return 'cobrar';
    case 'produto': case 'minimo': return 'produtos.editar';
    case 'entrada_estoque': case 'contagem': return 'estoque.movimentar';
    case 'empresa': return 'empresa';
    case 'pergunta': case 'simulacao': return 'relatorios';
    case 'nota_fiscal': return r.acao === 'lista' ? 'fiscal.ver' : 'fiscal.emitir';
    case 'relatorio':
      // "vendas da semana": o vendedor recebe as dele
      return r.qual === 'vendas' ? ['vendas.ver', 'vendas.proprias'] : 'relatorios';
    default: return 'exportar';
  }
}

/** O "não" com o motivo e o que a pessoa PODE fazer — nunca um "erro" seco. */
export function textoSemPermissao(acesso, canal = 'whatsapp') {
  const pode = {
    vendedor: 'Por aqui você registra vendas (_vendi 3 camisetas pro João_), cadastra clientes e pede as suas vendas (_minhas vendas do mês_).',
    escritorio: 'Por aqui você lança gastos, recebimentos e pagamentos, mexe no estoque e pede relatórios.',
    gerente: 'Isso fica com o proprietário da conta.',
  }[acesso.perfil] ?? '';
  const quem = 'Se precisar, peça ao proprietário para mudar o seu cargo na Minha Equipe.';
  return canal === 'whatsapp'
    ? `🔒 Seu perfil (*${acesso.rotulo}*) não tem acesso a isso. ${pode}\n\n${quem}`
    : `Seu perfil (${acesso.rotulo}) não tem acesso a esta área. ${quem}`;
}

/**
 * Quem pode dar qual cargo. O gerente monta o time (vendedor e escritório),
 * mas não cria outro gerente nem proprietário, e não mexe em quem está acima
 * ou ao lado dele — senão ele mesmo se promoveria.
 */
export function cargosQueAtribui(acesso) {
  if (acesso.perfil === 'proprietario') return ['proprietario', 'gerente', 'vendedor', 'escritorio'];
  if (acesso.pode('equipe.gerir')) return ['vendedor', 'escritorio'];
  return [];
}
