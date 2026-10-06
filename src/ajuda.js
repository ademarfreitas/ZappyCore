/**
 * A central de ajuda: "como faço…?" respondido por artigos curtos, com o
 * caminho e o link direto — sem IA (custo zero) e sem chamar o suporte.
 * Usada no "Pergunte à sua empresa" (site) e no WhatsApp.
 *
 * Cada artigo tem as palavras que o acham (sem acento, minúsculas). A pergunta
 * vira palavras; ganha o artigo com mais palavras-chave batendo.
 */
const semAcento = (s) => String(s ?? '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();

export const ARTIGOS = [
  { chave: 'maquininha', titulo: 'Ligar a maquininha de cartão ao PDV', palavras: ['maquininha', 'maquina', 'cartao', 'point', 'mercado pago', 'tef', 'debito', 'credito'],
    passos: ['Minha empresa → Recebimentos e maquininha.', 'Qualquer maquininha funciona "sem integração": o operador cobra nela e digita a bandeira no PDV.', 'Mercado Pago Point: cole o access token, salve, escolha a maquininha e salve de novo — ela vai para o modo PDV.', 'No PDV, em Débito ou Crédito, aperte "Cobrar na maquininha" (F9).'],
    link: '/empresa/recebimentos', rotulo: 'Abrir Recebimentos' },
  { chave: 'pix', titulo: 'Cadastrar a chave Pix', palavras: ['pix', 'chave', 'qr code', 'qrcode'],
    passos: ['Minha empresa → Dados e Pix: preencha a chave Pix e a cidade.', 'A fatura, a cobrança e o PDV passam a sair com o QR Code.', 'Com o Mercado Pago integrado, o Pix do PDV confirma sozinho.'],
    link: '/empresa', rotulo: 'Abrir Minha empresa' },
  { chave: 'codigo', titulo: 'Código de barras e leitor', palavras: ['codigo de barras', 'barras', 'leitor', 'scanner', 'ean', 'gtin', 'bipar', 'etiqueta'],
    passos: ['Minha empresa → Código de barras e balança.', 'Produto de fábrica: o código vem na embalagem — passe o leitor no PDV, que oferece cadastrar, ou dê entrada pela nota do fornecedor (XML).', 'Produto sem código: "Gerar código interno" e imprima as etiquetas.', 'Teste o leitor no campo "Passe o leitor aqui".'],
    link: '/empresa/codigos', rotulo: 'Abrir Código de barras' },
  { chave: 'balanca', titulo: 'Balança (etiqueta de peso ou preço)', palavras: ['balanca', 'peso', 'quilo', 'kg', 'granel'],
    passos: ['Minha empresa → Código de barras e balança → seção Balança.', 'Informe o prefixo (geralmente 2), quantos dígitos tem o código do produto e se a etiqueta traz preço ou peso.', 'Cadastre no produto o código que a balança usa.'],
    link: '/empresa/codigos#balanca', rotulo: 'Configurar a balança' },
  { chave: 'nota_compra', titulo: 'Dar entrada na nota do fornecedor (XML)', palavras: ['xml', 'nota de compra', 'nota do fornecedor', 'entrada de mercadoria', 'entrada', 'fornecedor', 'compra'],
    passos: ['Estoque → Entrada por nota (XML), ou + Novo → Entrada por nota.', 'Arraste o arquivo .xml que o fornecedor mandou (o PDF não serve).', 'Confira cada item: produto novo ou somar a um que você já tem; a embalagem (caixa com 12) já vem sugerida.', '"Dar entrada": estoque, custo real, código de barras e contas a pagar entram juntos.'],
    link: '/estoque/nota', rotulo: 'Dar entrada pela nota' },
  { chave: 'importar', titulo: 'Importar produtos ou clientes de planilha', palavras: ['importar', 'planilha', 'excel', 'csv', 'cadastrar varios', 'lista'],
    passos: ['Produtos (ou Clientes) → Importar.', 'Baixe o modelo, preencha (a coluna "Código de barras" é opcional) e envie.', 'O que tem formato errado entra em branco, com aviso — nada é perdido.'],
    link: '/produtos', rotulo: 'Abrir Produtos' },
  { chave: 'pdv', titulo: 'Abrir o caixa e vender no PDV', palavras: ['pdv', 'caixa', 'abrir caixa', 'frente de caixa', 'balcao', 'vender no balcao'],
    passos: ['Vender → PDV · Caixa (ou + Novo → Abrir o PDV).', 'Informe o fundo de troco e abra o caixa.', 'Passe o leitor ou toque no produto; F9 para pagar; Alt+1…6 escolhem a forma; F10 começa outra venda.'],
    link: '/pdv', rotulo: 'Abrir o PDV' },
  { chave: 'fechar_caixa', titulo: 'Fechar o caixa, sangria e suprimento', palavras: ['fechar caixa', 'fechamento do caixa', 'fechamento', 'sangria', 'suprimento', 'gaveta', 'diferenca de caixa'],
    passos: ['No PDV, "Fechar caixa": digite o dinheiro contado ANTES de ver o esperado (fechamento cego).', 'Sangria (tirar da gaveta) e suprimento (pôr troco): menu Mais → Sangria / suprimento.', 'O relatório mostra esperado × contado e a diferença.'],
    link: '/pdv', rotulo: 'Abrir o PDV' },
  { chave: 'devolucao', titulo: 'Devolução, troca e vale-troca', palavras: ['devolucao', 'devolver', 'troca', 'trocar', 'vale', 'estorno'],
    passos: ['No PDV: menu Mais → Devolução / troca.', 'Digite o número da venda, marque os itens que voltam.', 'Escolha como devolver: vale-troca, dinheiro, Pix, estorno no cartão ou abater da caderneta. O estoque volta na hora.'],
    link: '/pdv/devolucao', rotulo: 'Abrir devoluções' },
  { chave: 'caderneta', titulo: 'Vender fiado (caderneta) e receber depois', palavras: ['fiado', 'caderneta', 'a prazo', 'pagar depois', 'receber', 'conta do cliente'],
    passos: ['Na venda, escolha Caderneta (PDV) ou "Vai pagar depois" e o cliente.', 'Para receber: Financeiro → Receber, ou no PDV: Mais → Receber caderneta.', 'Quem está atrasado aparece no painel com a cobrança pronta.'],
    link: '/financeiro/receber', rotulo: 'Contas a receber' },
  { chave: 'orcamento', titulo: 'Fazer um orçamento que vira venda', palavras: ['orcamento', 'proposta', 'cotacao'],
    passos: ['+ Novo → Novo orçamento.', 'Escolha o cliente, os itens e a forma de pagamento.', 'Mande o link: o cliente aprova com um clique e vira venda.'],
    link: '/orcamentos/novo', rotulo: 'Novo orçamento' },
  { chave: 'cobrar', titulo: 'Cobrar quem está devendo', palavras: ['cobrar', 'cobranca', 'devendo', 'atrasado', 'inadimplente', 'fatura'],
    passos: ['Painel → "Quem está devendo" (ou Relatórios → Inadimplentes).', 'Toque em Cobrar: o WhatsApp abre com a mensagem e o Pix prontos.', 'A fatura com QR Code também sai pelo botão Fatura.'],
    link: '/painel', rotulo: 'Abrir o painel' },
  { chave: 'nota_fiscal', titulo: 'Emitir nota fiscal (NFS-e, NF-e, NFC-e)', palavras: ['nota fiscal', 'nfe', 'nf-e', 'nfce', 'nfc-e', 'nfse', 'nfs-e', 'emitir nota', 'cupom fiscal', 'certificado'],
    passos: ['Notas Fiscais → Configurar: dados fiscais, regime e o certificado digital A1.', 'Depois, na venda: "Emitir nota" — ou ligue "emitir ao vender" para sair sozinha.', 'Nota rejeitada avisa no painel e no WhatsApp, com o que corrigir.'],
    link: '/fiscal', rotulo: 'Abrir Notas Fiscais' },
  { chave: 'equipe', titulo: 'Colocar a equipe e definir o que cada um vê', palavras: ['equipe', 'funcionario', 'vendedor', 'usuario', 'acesso', 'perfil', 'permissao', 'gerente'],
    passos: ['Minha Equipe → + Pessoa: nome, WhatsApp e o cargo.', 'O cargo define o que a pessoa vê: vendedor só as vendas dele; escritório o financeiro; salários só o dono.', 'Cada um entra com o próprio WhatsApp.'],
    link: '/equipe', rotulo: 'Abrir Minha Equipe' },
  { chave: 'pin', titulo: 'PIN do gerente (desconto, cancelamento)', palavras: ['pin', 'senha do gerente', 'autorizar desconto', 'cancelar venda', 'desconto'],
    passos: ['PDV → Mais → Configurar → PIN do gerente.', 'Defina o desconto máximo sem gerente e o que pede o PIN (desconto, cancelar, devolver).'],
    link: '/pdv/config', rotulo: 'Configurar o PDV' },
  { chave: 'plano', titulo: 'Mudar de plano ou pagar a assinatura', palavras: ['plano', 'assinatura', 'mudar de plano', 'pagar', 'mensalidade', 'cancelar assinatura', 'upgrade'],
    passos: ['Seu nome (canto superior) → Assinatura.', 'Escolha o plano e o ciclo (anual sai 2 meses mais barato) e pague por Pix, boleto ou cartão.', 'A troca vale na hora e nada do que você lançou muda.'],
    link: '/assinatura', rotulo: 'Abrir Assinatura' },
  { chave: 'crm', titulo: 'CRM: quem chamar, funil e campanhas', palavras: ['crm', 'funil', 'oportunidade', 'campanha', 'sumindo', 'aniversario', 'cliente sumido'],
    passos: ['Vender → CRM: "Hoje" mostra quem chamar, com a mensagem pronta.', 'Funil de vendas: arraste o cartão entre as etapas; orçamento enviado entra sozinho.', 'Campanhas: escolha o grupo, a mensagem e mande um a um pelo seu WhatsApp.'],
    link: '/crm', rotulo: 'Abrir o CRM' },
  { chave: 'contador', titulo: 'Mandar o fechamento para o contador / IR', palavras: ['contador', 'contabilidade', 'imposto de renda', 'ir', 'dasn', 'fechamento do mes', 'das'],
    passos: ['Dinheiro → Contador e impostos.', 'Baixe o pacote do mês (planilhas e XMLs das notas) ou gere o link para o contador.', 'O relatório do MEI e o carnê-leão saem por lá.'],
    link: '/contador', rotulo: 'Abrir Contador' },
  { chave: 'avisos', titulo: 'Avisos no WhatsApp', palavras: ['aviso', 'avisos', 'notificacao', 'mensagens demais', 'parar mensagens'],
    passos: ['Minha empresa → Avisos no WhatsApp.', 'Padrão: só o que pede ação (nota rejeitada, orçamento aprovado). Todos os avisos ficam no painel.'],
    link: '/empresa#avisos', rotulo: 'Escolher os avisos' },
  { chave: 'desfazer', titulo: 'Desfazer um lançamento errado', palavras: ['desfazer', 'errei', 'apagar lancamento', 'cancelar lancamento', 'corrigir'],
    passos: ['Mande "desfazer" no WhatsApp, logo depois do lançamento.', 'Ou: Análise → Histórico → Desfazer, em qualquer lançamento.'],
    link: '/historico', rotulo: 'Abrir o Histórico' },
  { chave: 'exportar', titulo: 'Exportar meus dados', palavras: ['exportar', 'backup', 'baixar meus dados', 'portabilidade'],
    passos: ['Rodapé do painel → Exportar meus dados: tudo em planilha/JSON.', 'Cada relatório também tem "Baixar planilha".'],
    link: '/exportar', rotulo: 'Exportar' },
];

/**
 * É pedido de "como fazer" (e não pergunta sobre os números)? "como faço…",
 * "onde configuro…", "como ligo a maquininha" — sim; "como foi o mês?",
 * "quanto vendi?" — não (essas o Pergunte responde com os dados).
 */
const VERBO = String.raw`(faco|faz|fazer|configur\w*|lig[oa]r?|coloc\w*|cadastr\w*|emit\w*|dou|dar|abr\w*|fech\w*|mud\w*|troc\w*|import\w*|export\w*|cobr\w*|conect\w*|integr\w*|us[ao]r?|vejo|ver|acho|tiro|devolv\w*|desfa\w*|apag\w*|mand\w*|envi\w*|ponho|por|boto|botar|gero|gerar|imprim\w*|instal\w*|pag[ao]r?|cancel\w*|receb\w*|vend[oe]r?|registr\w*|lanc\w*|ativ\w*|tir[ao]r?|deix\w*)`;
const PEDE = new RegExp(String.raw`^(como|onde|aonde|qual o jeito|tem como|da pra|consigo|posso)\b(\s+(eu|que|se|a gente|e que|vou|faco pra|faco para|pra|para))*\s+${VERBO}\b|^(ajuda|socorro|tutorial|passo a passo)\b|\bpasso a passo\b`);
export const pedeAjuda = (q) => PEDE.test(semAcento(q).trim().replace(/[?!.]+$/, ''));

/** Os artigos que respondem a pergunta, do melhor para o pior. Pura. */
export function achaAjuda(pergunta, { limite = 3 } = {}) {
  const q = ` ${semAcento(pergunta).replace(/[^a-z0-9\s-]/g, ' ').replace(/\s+/g, ' ')} `;
  return ARTIGOS.map((a) => ({ a, pontos: a.palavras.reduce((s, p) => s + (q.includes(` ${p} `) || q.includes(` ${p}`) ? (p.includes(' ') ? 3 : 2) : 0), 0) }))
    .filter((x) => x.pontos > 0).sort((x, y) => y.pontos - x.pontos).slice(0, limite).map((x) => x.a);
}

/** O artigo em texto (WhatsApp); `link` é o endereço completo (já entrando na conta). */
export function textoDaAjuda(a, link = null) {
  return `💡 *${a.titulo}*\n${a.passos.map((p, i) => `${i + 1}. ${p}`).join('\n')}${link ? `\n\n${a.rotulo}: ${link}` : ''}`;
}
