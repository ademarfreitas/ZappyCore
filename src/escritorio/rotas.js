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
  { id: 'conta', metodo: 'GET', padrao: '/escritorio/conta', nivel: 'usuario' },
  { id: 'trocaSenha', metodo: 'POST', padrao: '/escritorio/conta/senha', nivel: 'usuario' },
  { id: 'novosCodigos', metodo: 'POST', padrao: '/escritorio/conta/codigos', nivel: 'usuario' },
  { id: 'encerraOutras', metodo: 'POST', padrao: '/escritorio/conta/encerrar', nivel: 'usuario' },
];

const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
/** "/escritorio/empresas/:casa/pacote.zip" → regex com o uuid capturado em `casa`. */
const compila = (padrao) => new RegExp(`^${padrao.replace(/[.]/g, '\\.').replace(':casa', `(?<casa>${UUID})`)}$`, 'i');

/** Acha a rota de (método, caminho): { rota, casa } ou null. Caminho já sem a barra final. */
export function achaRota(metodo, caminho, tabela = ROTAS) {
  for (const rota of tabela) {
    if (rota.metodo !== metodo) continue;
    const m = (rota.re ??= compila(rota.padrao)).exec(caminho);
    if (m) return { rota, casa: m.groups?.casa?.toLowerCase() ?? null };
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
    } else {
      if (temCasa) p.push(`${chave}: só rota de empresa pode ter :casa`);
      if (r.escopo) p.push(`${chave}: escopo em rota que não é de empresa`);
    }
    if (!r.id) p.push(`${chave}: sem id`);
  }
  return p;
}
