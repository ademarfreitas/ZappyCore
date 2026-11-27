/**
 * A tabela de rotas do ambiente do contador. O despachante (web.js) só roteia
 * o que está aqui, e cada rota diz de que NÍVEL é:
 *
 *   publica   sem sessão (cadastro, entrar);
 *   senha     sessão aberta com a senha, ainda sem a segunda etapa (verificação,
 *             ativação do app, sair);
 *   usuario   sessão com a segunda etapa; fala do usuário e do escritório, nunca
 *             de uma empresa (início, conta, equipe);
 *   empresa   sessão com a segunda etapa E um vínculo que vale para o escopo
 *             pedido; leva `:casa` no padrão. É a única forma de uma rota chegar
 *             a uma empresa: o despachante chama autoriza() antes do handler,
 *             e responde 404 se negar.
 *
 * Parâmetros do padrão: `:casa` (uuid de empresa, só em rota `empresa`), `:id`
 * (uuid de um pedido/vínculo do PRÓPRIO escritório: o SQL confere o escritório do
 * usuário e responde 404 se for de outro) e `:token` (o convite, que nunca vai
 * em cookie).
 *
 * Teste puro (escritorio-rotas.test.mjs): toda rota `empresa` tem escopo válido
 * e `:casa`; nenhuma outra tem `:casa`.
 */
import { escopoValido } from './escopos.js';

export const NIVEIS = ['publica', 'senha', 'usuario', 'empresa'];

export const ROTAS = [
  { id: 'cadastro', metodo: 'GET', padrao: '/escritorio/cadastro', nivel: 'publica' },
  { id: 'cadastra', metodo: 'POST', padrao: '/escritorio/cadastro', nivel: 'publica' },
  { id: 'entrar', metodo: 'GET', padrao: '/escritorio/entrar', nivel: 'publica' },
  { id: 'entra', metodo: 'POST', padrao: '/escritorio/entrar', nivel: 'publica' },
  { id: 'verificacao', metodo: 'GET', padrao: '/escritorio/verificacao', nivel: 'senha' },
  { id: 'verifica', metodo: 'POST', padrao: '/escritorio/verificacao', nivel: 'senha' },
  { id: 'seguranca', metodo: 'GET', padrao: '/escritorio/seguranca', nivel: 'senha' },
  { id: 'ativa', metodo: 'POST', padrao: '/escritorio/seguranca', nivel: 'senha' },
  { id: 'sair', metodo: 'POST', padrao: '/escritorio/sair', nivel: 'senha' },
  { id: 'inicio', metodo: 'GET', padrao: '/escritorio', nivel: 'usuario' },
  { id: 'carteiraCsv', metodo: 'GET', padrao: '/escritorio/carteira.csv', nivel: 'usuario' },
  { id: 'pacotes', metodo: 'GET', padrao: '/escritorio/pacotes.zip', nivel: 'usuario' },
  { id: 'fechaProntas', metodo: 'POST', padrao: '/escritorio/fechar-prontas', nivel: 'usuario' },
  { id: 'pedir', metodo: 'GET', padrao: '/escritorio/pedir', nivel: 'usuario' },
  { id: 'pede', metodo: 'POST', padrao: '/escritorio/pedir', nivel: 'usuario' },
  { id: 'aceitaPedido', metodo: 'POST', padrao: '/escritorio/pedidos/:id/aceitar', nivel: 'usuario' },
  { id: 'recusaPedido', metodo: 'POST', padrao: '/escritorio/pedidos/:id/recusar', nivel: 'usuario' },
  { id: 'convite', metodo: 'GET', padrao: '/escritorio/convite/:token', nivel: 'publica' },
  { id: 'aceitaConvite', metodo: 'POST', padrao: '/escritorio/convite/:token/aceitar', nivel: 'usuario' },
  { id: 'conta', metodo: 'GET', padrao: '/escritorio/conta', nivel: 'usuario' },
  { id: 'trocaSenha', metodo: 'POST', padrao: '/escritorio/conta/senha', nivel: 'usuario' },
  { id: 'novosCodigos', metodo: 'POST', padrao: '/escritorio/conta/codigos', nivel: 'usuario' },
  { id: 'encerraOutras', metodo: 'POST', padrao: '/escritorio/conta/encerrar', nivel: 'usuario' },
  // a equipe (só o admin; o handler confere o perfil) e o link de uso único do colaborador
  { id: 'equipe', metodo: 'GET', padrao: '/escritorio/equipe', nivel: 'usuario' },
  { id: 'convidaColaborador', metodo: 'POST', padrao: '/escritorio/equipe/convidar', nivel: 'usuario' },
  { id: 'zeraColaborador', metodo: 'POST', padrao: '/escritorio/equipe/:id/zerar', nivel: 'usuario' },
  { id: 'mudaColaborador', metodo: 'POST', padrao: '/escritorio/equipe/:id/mudar', nivel: 'usuario' },
  { id: 'acesso', metodo: 'GET', padrao: '/escritorio/acesso/:token', nivel: 'publica' },
  { id: 'usaAcesso', metodo: 'POST', padrao: '/escritorio/acesso/:token', nivel: 'publica' },
  // as rotas de empresa: autoriza() com o escopo da rota, antes de qualquer handler
  { id: 'empresa', metodo: 'GET', padrao: '/escritorio/empresas/:casa', nivel: 'empresa', escopo: 'ver' },
  { id: 'empresaPacote', metodo: 'GET', padrao: '/escritorio/empresas/:casa/pacote.zip', nivel: 'empresa', escopo: 'pacote' },
  { id: 'empresaRelatorio', metodo: 'GET', padrao: '/escritorio/empresas/:casa/relatorio-mei', nivel: 'empresa', escopo: 'pacote' },
  { id: 'empresaLancamentos', metodo: 'GET', padrao: '/escritorio/empresas/:casa/lancamentos', nivel: 'empresa', escopo: 'pacote' },
  { id: 'empresaFiscal', metodo: 'GET', padrao: '/escritorio/empresas/:casa/fiscal.zip', nivel: 'empresa', escopo: 'fiscal' },
  { id: 'empresaPedeDocumento', metodo: 'POST', padrao: '/escritorio/empresas/:casa/pedidos', nivel: 'empresa', escopo: 'ver' },
  { id: 'empresaFechaPedido', metodo: 'POST', padrao: '/escritorio/empresas/:casa/pedidos/resolver', nivel: 'empresa', escopo: 'ver' },
  { id: 'empresaMapa', metodo: 'GET', padrao: '/escritorio/empresas/:casa/mapa', nivel: 'empresa', escopo: 'mapa' },
  { id: 'empresaGravaMapa', metodo: 'POST', padrao: '/escritorio/empresas/:casa/mapa', nivel: 'empresa', escopo: 'mapa' },
  { id: 'empresaFecha', metodo: 'POST', padrao: '/escritorio/empresas/:casa/fechar', nivel: 'empresa', escopo: 'fechar' },
  { id: 'empresaEncerra', metodo: 'POST', padrao: '/escritorio/empresas/:casa/encerrar', nivel: 'empresa', escopo: 'ver' },
  { id: 'empresaAtribui', metodo: 'POST', padrao: '/escritorio/empresas/:casa/atribuir', nivel: 'empresa', escopo: 'ver' },
];

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** "/escritorio/empresas/:casa/pacote.zip" → regex com o uuid capturado em `casa`. */
const compila = (padrao) => new RegExp(`^${padrao.replace(/[.]/g, '\\.').replace(':casa', `(?<casa>${UUID})`).replace(':id', `(?<id>${UUID})`).replace(':token', '(?<token>[A-Za-z0-9_-]{30,64})')}$`, 'i');

/** Acha a rota de (método, caminho): { rota, casa, id, token } ou null. Caminho já sem a barra final. */
export function achaRota(metodo, caminho, tabela = ROTAS) {
  for (const rota of tabela) {
    if (rota.metodo !== metodo) continue;
    const m = (rota.re ??= compila(rota.padrao)).exec(caminho);
    if (m) return { rota, casa: m.groups?.casa?.toLowerCase() ?? null, id: m.groups?.id?.toLowerCase() ?? null, token: m.groups?.token ?? null };
  }
  return null;
}

/** O caminho existe com outro método? (para responder 405 em vez de 404) */
export const existeComOutroMetodo = (metodo, caminho, tabela = ROTAS) => tabela.some((r) => r.metodo !== metodo && compila(r.padrao).test(caminho));

/** Confere a tabela (pura). Devolve a lista de problemas; vazia = tudo certo. */
export function problemasDaTabela(tabela = ROTAS) {
  const p = [];
  const vistas = new Set();
  for (const r of tabela) {
    const chave = `${r.metodo} ${r.padrao}`;
    if (vistas.has(chave)) p.push(`rota repetida: ${chave}`);
    vistas.add(chave);
    if (!NIVEIS.includes(r.nivel)) p.push(`${chave}: nível inválido "${r.nivel}"`);
    const temCasa = r.padrao.includes(':casa');
    if (r.nivel === 'empresa') {
      if (!temCasa) p.push(`${chave}: rota de empresa sem :casa`);
      if (!escopoValido(r.escopo)) p.push(`${chave}: escopo inválido "${r.escopo}"`);
      if (/:id|:token/.test(r.padrao)) p.push(`${chave}: rota de empresa não leva :id nem :token`);
    } else {
      if (temCasa) p.push(`${chave}: só rota de empresa pode ter :casa`);
      if (r.escopo) p.push(`${chave}: escopo em rota que não é de empresa`);
    }
    if (!r.id) p.push(`${chave}: sem id`);
  }
  return p;
}
