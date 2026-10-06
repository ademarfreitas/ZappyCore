/**
 * Vocabulário do produto.
 *
 * Os nomes visíveis seguem o que o mercado usa (Receitas, Despesas, Contas,
 * Cartões, Parcelamentos, Fluxo de caixa...). Os conceitos por baixo são os
 * nossos — bolso, pasta, acerto — e é neles que mora a diferença.
 *
 * Tudo que aparece para o usuário sai daqui. Um nome só, num lugar só.
 */

/** Um movimento é sempre um destes três. Transferência nunca é gasto nem receita. */
export const MOVIMENTO = {
  entrada: { id: 'entrada', rotulo: 'Receita', plural: 'Receitas' },
  saida: { id: 'saida', rotulo: 'Despesa', plural: 'Despesas' },
  transferencia: { id: 'transferencia', rotulo: 'Transferência', plural: 'Transferências' },
};

/** O bolso separa os livros. É o conceito central e não tem equivalente no mercado. */
export const BOLSO = {
  casa: { id: 'casa', rotulo: 'Casa', descricao: 'Todo adulto da casa vê' },
  meu: { id: 'meu', rotulo: 'Meu', descricao: 'Só quem lançou vê' },
  negocio: { id: 'negocio', rotulo: 'Empresa', descricao: 'Livro separado do negócio' },
};

/** "Contas" e "Cartões" da lista do mercado são o mesmo objeto, com tipos. */
export const CARTEIRA = {
  conta: { id: 'conta', rotulo: 'Conta' },
  cartao: { id: 'cartao', rotulo: 'Cartão' },
  dinheiro: { id: 'dinheiro', rotulo: 'Dinheiro' },
};

/**
 * Clientes e Fornecedores são tabelas distintas: o mesmo nome pode ser os dois
 * ao mesmo tempo, e cada um cresce para um lado.
 */
export const CLIENTE = {
  id: 'cliente', rotulo: 'Cliente', plural: 'Clientes', sentido: 'entrada',
  leva: 'Contas a receber',
};
export const FORNECEDOR = {
  id: 'fornecedor', rotulo: 'Fornecedor', plural: 'Fornecedores', sentido: 'saida',
  leva: 'Contas a pagar',
};

/**
 * "Contas a pagar" e "Contas a receber" não são funcionalidades separadas:
 * são movimentos com data de caixa no futuro e situação pendente.
 */
export const SITUACAO = {
  pendente: { id: 'pendente', rotulo: 'Em aberto' },
  baixado: { id: 'baixado', rotulo: 'Pago' },
};

export const PERIODICIDADE = {
  mensal: { id: 'mensal', rotulo: 'Todo mês' },
  semanal: { id: 'semanal', rotulo: 'Toda semana' },
  anual: { id: 'anual', rotulo: 'Todo ano' },
};

/** Categorias pessoais e da casa. Poucas de propósito: cada uma a mais custa erro de parser. */
export const CATEGORIAS_CASA = [
  { id: 'moradia', rotulo: 'Moradia' },
  { id: 'supermercado', rotulo: 'Supermercado' },
  { id: 'alimentacao', rotulo: 'Alimentação', nota: 'restaurante, delivery, lanche' },
  { id: 'transporte', rotulo: 'Transporte' },
  { id: 'utilidades', rotulo: 'Utilidades', nota: 'gás, energia, água, celular, internet' },
  { id: 'saude', rotulo: 'Saúde', sensivel: true, nota: 'médico, dentista, farmácia' },
  { id: 'educacao', rotulo: 'Educação' },
  { id: 'cuidados', rotulo: 'Beleza e cuidados', nota: 'barbearia, salão — sem separar por gênero' },
  { id: 'roupas', rotulo: 'Roupas' },
  { id: 'lazer', rotulo: 'Lazer' },
  { id: 'outros', rotulo: 'Outros' },
];

/** "Categorias empresariais" da lista do mercado. */
export const CATEGORIAS_NEGOCIO = [
  { id: 'mercadoria', rotulo: 'Mercadoria e insumo' },
  { id: 'servico_terceiro', rotulo: 'Serviço de terceiro' },
  { id: 'pessoal', rotulo: 'Pessoal' },
  { id: 'estrutura', rotulo: 'Estrutura', nota: 'aluguel, energia, internet' },
  { id: 'impostos', rotulo: 'Impostos e taxas' },
  { id: 'transporte_neg', rotulo: 'Transporte e frete' },
  { id: 'marketing', rotulo: 'Marketing' },
  { id: 'outros_neg', rotulo: 'Outros' },
];

/** Categorias que capturam dado sensível na LGPD. Ver SEGURANCA.md. */
export const CATEGORIAS_SENSIVEIS = CATEGORIAS_CASA.filter((c) => c.sensivel).map((c) => c.id);

/**
 * De onde cada nome do mercado sai no nosso sistema.
 * Serve de glossário e evita construir quatro coisas onde existe uma.
 */
export const EQUIVALENCIAS = [
  ['Receitas', 'movimento tipo entrada'],
  ['Despesas', 'movimento tipo saída'],
  ['Categorias', 'categoria do movimento'],
  ['Contas', 'carteira tipo conta'],
  ['Cartões', 'carteira tipo cartão, com fatura'],
  ['Parcelamentos', 'movimento com parcela n/total'],
  ['Despesas recorrentes', 'recorrente que gera movimentos'],
  ['Orçamento mensal', 'orçamento: limite por categoria'],
  ['Histórico financeiro', 'movimentos por data do fato'],
  ['Fluxo de caixa', 'movimentos por data de caixa'],
  ['Contas a pagar', 'movimento de saída, data de caixa futura, situação pendente'],
  ['Contas a receber', 'movimento de entrada, data de caixa futura, situação pendente'],
  ['Clientes', 'tabela cliente'],
  ['Fornecedores', 'tabela fornecedor'],
  ['Resultado mensal', 'entradas menos saídas do bolso, por data do fato'],
  ['Cadastro de empresa', 'bolso negócio'],
  ['Categorias empresariais', 'categorias do bolso negócio'],
];

/**
 * Deliberadamente fora. Ver CONCORRENTES.md e ESTUDO-FAMILIA.md.
 */
export const FORA_DE_PROPOSITO = [
  ['Saldo disponível', 'exige todo movimento lançado; saldo errado é pior que saldo nenhum. No lugar: Previsão do mês.'],
  ['Metas financeiras', 'todo concorrente tem e é abandonada; baixa diferenciação'],
  ['DRE simplificado', 'obriga o usuário a separar custo de despesa — vocabulário de contador'],
  ['Registrar frota', 'nenhum concorrente deste mercado tem; quem precisa compra software de frota'],
];

/** Nome visível de uma previsão, no lugar de "Saldo disponível". */
export const PREVISAO = {
  rotulo: 'Previsão do mês',
  explica: 'Entra menos o que ainda vai sair. Não depende de você ter lançado tudo.',
};
