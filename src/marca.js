/**
 * A marca, num lugar só: o nome, a frase e o símbolo.
 *
 * Zappy é quem conversa (o WhatsApp, o "zap", rápido); Core é o núcleo de
 * gestão por trás da conversa. O símbolo é um Z em três módulos: a barra de
 * cima é a mensagem que chega, a de baixo é a gestão organizada, e a diagonal
 * em menta — o core — é o que transforma uma na outra.
 *
 * Nada de balão de conversa verde: é o desenho do próprio WhatsApp, e marca
 * parecida com a de terceiro confunde o cliente e dá problema de registro.
 *
 * O desenho é SVG escrito aqui, sem arquivo e sem fonte baixada: o site roda
 * com CSP fechado (img-src 'self' data:) e o símbolo precisa aparecer igual
 * no cabeçalho, na página de entrar e na aba do navegador.
 */

export const NOME = 'Zappy Core';
export const FRASE = 'A gestão da sua empresa, direto no WhatsApp.';

const MARINHO = '#12263F';
const MENTA = '#3FD39B';

// grade de 64: barras de 10 de altura, 3 de respiro até a diagonal
const MODULOS =
  `<rect x="12" y="12" width="40" height="10" rx="3" fill="#FFFFFF"/>` +
  `<path d="M32 25h20L32 39H12z" fill="${MENTA}" stroke="${MENTA}" stroke-width="1.6" stroke-linejoin="round"/>` +
  `<rect x="12" y="42" width="40" height="10" rx="3" fill="#FFFFFF"/>`;

/**
 * O símbolo. `fundo` põe o quadrado marinho atrás (ícone de app, favicon,
 * página clara); sem fundo são só os módulos, para usar sobre o marinho.
 */
export function simbolo({ tamanho = 28, fundo = false, rotulo = null } = {}) {
  const aria = rotulo ? `role="img" aria-label="${rotulo}"` : 'aria-hidden="true"';
  const quadro = fundo ? `<rect width="64" height="64" rx="15" fill="${MARINHO}"/>` : '';
  const recorte = fundo ? '' : ' viewBox="10 10 44 44"';
  return `<svg class="simbolo" width="${tamanho}" height="${tamanho}"${recorte || ' viewBox="0 0 64 64"'} ${aria}>${quadro}${MODULOS}</svg>`;
}

/** Ícone da aba do navegador, embutido (data:), para não depender de arquivo. */
export const FAVICON = `data:image/svg+xml,${encodeURIComponent(simbolo({ tamanho: 64, fundo: true }))}`;

/**
 * Nome escrito: "Zappy" forte e "Core" mais leve. Quem colore é o CSS de
 * quem usa (.logo b / .logo span), porque o fundo muda: marinho no
 * cabeçalho, branco na página de entrar.
 */
export function logotipo({ tamanho = 26, fundo = false } = {}) {
  return `<span class="logo">${simbolo({ tamanho, fundo })}<span class="logo-nome"><b>Zappy</b> <span>Core</span></span></span>`;
}
