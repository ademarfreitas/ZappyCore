/**
 * Os dados da empresa: um lugar só para a definição dos campos.
 *
 * O WhatsApp pergunta e a aba Minha Empresa edita — os dois leem DAQUI o que
 * existe, como se valida e como se pergunta. Se a definição morasse em dois
 * lugares, o chat aceitaria um CNPJ que a tela recusa, ou pior: o contrário.
 *
 * Nenhum campo é obrigatório. O sistema funciona inteiro sem nada disto
 * preenchido, e é assim que tem que ser — a virtude do produto é começar a
 * lançar antes de cadastrar qualquer coisa. Estes dados servem para a cobrança
 * assinar dizendo como falar com você, e para o dia em que houver documento.
 */
import { consulta } from './banco.js';
import { paraWhats, bonito } from './telefone.js';
import { leImagem } from './imagem.js';
import { chavePix, ROTULO_CHAVE } from './pix.js';

/** CNPJ (14) ou CPF (11) — o MEI usa o CPF, e recusar isso seria implicância. */
export function documentoValido(texto) {
  const d = String(texto ?? '').replace(/\D/g, '');
  if (d.length === 11) return cpfOk(d);
  if (d.length === 14) return cnpjOk(d);
  return false;
}

function cpfOk(d) {
  if (/^(\d)\1{10}$/.test(d)) return false;
  for (const [ate, pos] of [[9, 10], [10, 11]]) {
    let s = 0;
    for (let i = 0; i < ate; i++) s += Number(d[i]) * (pos - i);
    const r = (s * 10) % 11 % 10;
    if (r !== Number(d[ate])) return false;
  }
  return true;
}

function cnpjOk(d) {
  if (/^(\d)\1{13}$/.test(d)) return false;
  const pesos = [6, 5, 4, 3, 2, 9, 8, 7, 6, 5, 4, 3, 2];
  for (const ate of [12, 13]) {
    const p = pesos.slice(pesos.length - ate);
    let s = 0;
    for (let i = 0; i < ate; i++) s += Number(d[i]) * p[i];
    const r = s % 11;
    if ((r < 2 ? 0 : 11 - r) !== Number(d[ate])) return false;
  }
  return true;
}

/** "12345678000190" → "12.345.678/0001-90"; CPF → "123.456.789-00" */
export function documentoBonito(texto) {
  const d = String(texto ?? '').replace(/\D/g, '');
  if (d.length === 14) return `${d.slice(0, 2)}.${d.slice(2, 5)}.${d.slice(5, 8)}/${d.slice(8, 12)}-${d.slice(12)}`;
  if (d.length === 11) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
  return texto ?? null;
}

const emailValido = (t) => /^[^\s@]{1,64}@[^\s@.]+(\.[^\s@.]+)+$/.test(String(t ?? '').trim().toLowerCase())
  && String(t).trim().length <= 120;

/**
 * Os campos, na ordem em que são perguntados. A ordem importa: começa pelo que
 * a pessoa sabe de cor (nome) e termina no que ela talvez precise procurar
 * (CNPJ), para a desistência cair no fim e não no começo.
 */
export const CAMPOS = [
  {
    campo: 'negocio_nome', rotulo: 'Nome da empresa', tipo: 'texto', max: 60,
    pergunta: 'Qual o nome da sua empresa, como o cliente conhece?',
    exemplo: 'Loja do Bairro',
  },
  {
    campo: 'telefone', rotulo: 'Celular', tipo: 'telefone',
    pergunta: 'Qual o celular de contato da empresa? É ele que vai na cobrança, para o cliente saber como te responder.',
    exemplo: '(11) 99999-8888',
  },
  {
    campo: 'email', rotulo: 'E-mail', tipo: 'email',
    pergunta: 'E o e-mail da empresa?',
    exemplo: 'contato@loja.com.br',
  },
  {
    campo: 'endereco', rotulo: 'Endereço', tipo: 'texto', max: 300,
    pergunta: 'Qual o endereço? Pode mandar tudo numa linha só.',
    exemplo: 'Rua das Flores, 123 — Centro, São Paulo/SP',
  },
  {
    campo: 'cnpj', rotulo: 'CNPJ', tipo: 'documento',
    pergunta: 'Por último: qual o CNPJ? Se você é MEI e prefere, pode mandar o CPF.',
    exemplo: '12.345.678/0001-90',
  },
  {
    campo: 'pix_chave', rotulo: 'Chave Pix', tipo: 'pix',
    pergunta: 'Qual a chave Pix da empresa? Ela vai no QR Code das faturas, para o cliente pagar direto. Pode ser CNPJ, CPF, celular, e-mail ou chave aleatória.',
    exemplo: 'CNPJ, CPF, +55 11 99999-8888, e-mail ou chave aleatória',
  },
  {
    campo: 'pix_cidade', rotulo: 'Cidade (para o Pix)', tipo: 'texto', max: 15,
    pergunta: 'Em que cidade fica a empresa? O Pix pede a cidade de quem recebe.',
    exemplo: 'Uberlândia',
  },
];

const POR_CAMPO = Object.fromEntries(CAMPOS.map((c) => [c.campo, c]));

/**
 * Valida e normaliza um valor. Devolve `{ ok, valor }` ou `{ ok: false, erro }`.
 * Texto vazio é sempre aceito e significa "apagar" — quem preencheu errado
 * precisa poder limpar.
 */
export function valida(campo, bruto) {
  const def = POR_CAMPO[campo];
  if (!def) return { ok: false, erro: 'campo desconhecido' };
  const t = String(bruto ?? '').replace(/\s+/g, ' ').trim();
  if (!t) return { ok: true, valor: null };

  if (def.tipo === 'telefone') {
    const n = paraWhats(t);
    return n ? { ok: true, valor: n } : { ok: false, erro: 'Não reconheci esse número. Mande com DDD, assim: 11 99999-8888.' };
  }
  if (def.tipo === 'email') {
    return emailValido(t) ? { ok: true, valor: t.toLowerCase() } : { ok: false, erro: 'Esse e-mail não parece certo. Exemplo: contato@loja.com.br' };
  }
  if (def.tipo === 'pix') {
    const k = chavePix(t);
    return k ? { ok: true, valor: k.chave } : { ok: false, erro: 'Não reconheci essa chave Pix. Vale CNPJ, CPF, celular com DDD (+55 11 99999-8888), e-mail ou a chave aleatória.' };
  }
  if (def.tipo === 'documento') {
    const d = t.replace(/\D/g, '');
    if (!documentoValido(d)) {
      return { ok: false, erro: 'Esse número não fecha como CNPJ nem como CPF. Confere e manda de novo — ou escreva _pular_.' };
    }
    return { ok: true, valor: d };
  }
  return { ok: true, valor: t.slice(0, def.max ?? 200) };
}

/** Os dados como estão hoje. */
export async function dadosDaEmpresa(casaId) {
  const r = await consulta(
    'SELECT negocio_nome, cnpj, endereco, telefone, email, pix_chave, pix_cidade FROM casa WHERE id = $1', [casaId]);
  return r.rows[0] ?? null;
}

/** Grava só os campos que vieram. `null` apaga; ausente não mexe. */
export async function salvaEmpresa(casaId, mudancas) {
  const chaves = Object.keys(mudancas).filter((k) => POR_CAMPO[k]);
  if (!chaves.length) return { mudou: 0 };
  await consulta(
    `UPDATE casa SET ${chaves.map((k, i) => `${k} = $${i + 2}`).join(', ')} WHERE id = $1`,
    [casaId, ...chaves.map((k) => mudancas[k])]);
  return { mudou: chaves.length };
}

/** O primeiro campo ainda vazio, ou null quando está tudo preenchido. */
export function proximoCampo(dados, jaPulados = []) {
  return CAMPOS.find((c) => !dados?.[c.campo] && !jaPulados.includes(c.campo)) ?? null;
}

export const quantosFaltam = (dados) => CAMPOS.filter((c) => !dados?.[c.campo]).length;

/** Como o valor aparece na tela e na conferência do chat. */
export function mostra(campo, valor) {
  if (!valor) return null;
  if (campo === 'telefone') return bonito(valor) ?? valor;
  if (campo === 'cnpj') return documentoBonito(valor);
  if (campo === 'pix_chave') {
    const k = chavePix(valor);
    if (!k) return valor;
    const v = k.tipo === 'cpf' || k.tipo === 'cnpj' ? documentoBonito(k.chave) : k.tipo === 'celular' ? bonito(k.chave) ?? k.chave : k.chave;
    return `${v} (${ROTULO_CHAVE[k.tipo]})`;
  }
  return valor;
}

/** O resumo que o WhatsApp manda no fim, e quando se pede "minha empresa". */
export function textoDaEmpresa(dados, base = '') {
  const linhas = ['*Minha empresa*', ''];
  for (const c of CAMPOS) {
    const v = mostra(c.campo, dados?.[c.campo]);
    linhas.push(`${c.rotulo}: ${v ? `*${v}*` : '_não informado_'}`);
  }
  const faltam = quantosFaltam(dados);
  linhas.push('');
  linhas.push(faltam
    ? `Falta${faltam === 1 ? '' : 'm'} ${faltam} ${faltam === 1 ? 'campo' : 'campos'}. Mande _completar empresa_ para preencher por aqui, ou edite no site: ${base}/empresa`
    : `Para mudar algo: _completar empresa_, ou edite no site: ${base}/empresa`);
  return linhas.join('\n');
}

// ------------------------------------------------------------------ logo

export const LOGO_MAX_BYTES = 512 * 1024;
export const LOGO_MAX_LADO = 2000;

/**
 * O logo que chegou do navegador, como data URL. Quem manda o tipo é o
 * CONTEÚDO do arquivo (assinatura PNG ou JPEG), nunca o rótulo do data URL:
 * um SVG com script dentro rotulado de "image/png" não passa.
 */
export function validaLogo(dataUrl) {
  const m = String(dataUrl ?? '').match(/^data:image\/(?:png|jpeg);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return { erro: 'Escolha uma imagem PNG ou JPG.' };
  const bytes = Buffer.from(m[1], 'base64');
  if (bytes.length > LOGO_MAX_BYTES) return { erro: 'A imagem ficou grande demais. Tente um arquivo menor.' };
  const img = leImagem(bytes);
  if (!img) return { erro: 'Não reconheci essa imagem. Use PNG ou JPG.' };
  if (!img.largura || !img.altura || img.largura > LOGO_MAX_LADO || img.altura > LOGO_MAX_LADO) {
    return { erro: 'A imagem tem um tamanho que não dá para usar. Tente outro arquivo.' };
  }
  return { bytes, ...img };
}

/** `{ bytes, tipo, largura, altura }` ou null. */
export async function logoDaEmpresa(casaId) {
  const r = (await consulta('SELECT logo, logo_tipo FROM casa WHERE id = $1', [casaId])).rows[0];
  if (!r?.logo) return null;
  const img = leImagem(r.logo);
  return img ? { bytes: r.logo, ...img } : null;
}

/** `null` apaga o logo. */
export async function salvaLogo(casaId, logo) {
  await consulta('UPDATE casa SET logo = $2, logo_tipo = $3, logo_em = now() WHERE id = $1',
    [casaId, logo?.bytes ?? null, logo?.tipo ?? null]);
}
