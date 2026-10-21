/**
 * Uma empresa de teste que entra só com e-mail e senha — sem WhatsApp.
 *
 *   npm run conta-teste -- <email> "<nome da empresa>"
 *   npm run conta-teste -- <email> "<nome da empresa>" --plano crm --ate 2026-11-30
 *   npm run conta-teste -- <email> --link                -> link novo para (re)definir a senha
 *
 * Cria a empresa e o titular SEM telefone (como a filial, em empresas.js),
 * com o e-mail já como login, e imprime um link de uso único (10 minutos) que
 * abre direto em /conta/senha — é ali que a senha nasce, no navegador de quem
 * vai usar. A senha nunca passa por aqui.
 *
 * Sem `--plano` a conta nasce somente leitura, igual a qualquer conta nova.
 * Os termos ficam sem aceite: quem aceita é a pessoa, não o script.
 * O link sai só na tela de quem roda — não vai por e-mail nem mensagem.
 */
import { consulta, transacao, fecha } from '../src/banco.js';
import { criaLink } from '../src/acesso.js';
import { definePlano } from '../src/assinatura.js';
import { normalizaEmail } from '../src/admin-acesso.js';
import { emailValido } from '../src/senha.js';
import { PLANOS } from '../src/planos.js';
import { hoje } from '../src/data.js';

const soArgs = process.argv.slice(2).filter((a, i, l) => !a.startsWith('--') && !['--plano', '--ate'].includes(l[i - 1]));
const opcao = (nome) => { const i = process.argv.indexOf(`--${nome}`); return i > 0 ? process.argv[i + 1] : null; };
const [emailCru, nomeCru] = soArgs;
const email = normalizaEmail(emailCru);
const plano = opcao('plano');
const ate = opcao('ate');
const soLink = process.argv.includes('--link');
const base = (process.env.APP_URL_PUBLICA ?? process.env.APP_URL ?? 'https://financas-262049991504.southamerica-east1.run.app').replace(/\/$/, '');

const uso = 'Uso: npm run conta-teste -- <email> "<nome da empresa>" [--plano essencial|empresa|pdv|crm] [--ate AAAA-MM-DD]\n     npm run conta-teste -- <email> --link';
const para = (msg) => { console.log(msg); process.exitCode = 1; };

async function imprimeLink(p) {
  // link_magico.telefone é NOT NULL e serve só de registro: aqui não há número
  const { token, minutos } = await criaLink({ casaId: p.casa_id, pessoaId: p.id, telefone: '' });
  console.log(`\n${p.negocio_nome ?? p.nome} · ${email}`);
  console.log(`\n${base}/entrar?t=${token}&ir=${encodeURIComponent('/conta/senha')}\n`);
  console.log(`Abre uma vez só e vale ${minutos} minutos. Defina a senha nos primeiros 15 minutos depois de abrir.`);
  console.log(`Depois disso, entre em ${base}/entrar com o e-mail e a senha.`);
}

try {
  if (!emailValido(email)) para(uso);
  else if (plano && !PLANOS[plano]) para(`Plano desconhecido: ${plano}. Use ${Object.keys(PLANOS).join(', ')}.`);
  else if (ate && !/^\d{4}-\d{2}-\d{2}$/.test(ate)) para('Data em AAAA-MM-DD.');
  else if (soLink) {
    const p = (await consulta(
      `SELECT p.id, p.casa_id, p.nome, k.negocio_nome FROM pessoa p JOIN casa k ON k.id = p.casa_id WHERE lower(p.email) = $1`, [email])).rows[0];
    if (!p) para(`Nenhuma pessoa com o e-mail ${email}.`);
    else await imprimeLink(p);
  } else {
    const nome = String(nomeCru ?? '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (nome.length < 2) para(uso);
    else if ((await consulta('SELECT 1 FROM pessoa WHERE lower(email) = $1', [email])).rowCount) {
      para(`O e-mail ${email} já é login de alguém. Use outro (ex.: nome+teste@gmail.com) ou --link para redefinir a senha.`);
    } else {
      const p = await transacao(async (c) => {
        const casaId = (await c.query(
          `INSERT INTO casa (nome, negocio_nome, negocio_tipo, mei, usa_pessoal)
           VALUES ($1, $1, 'ambos', false, false) RETURNING id`, [nome])).rows[0].id;
        const pessoa = (await c.query(
          `INSERT INTO pessoa (casa_id, nome, email, papel, entrou_em)
           VALUES ($1, $2, $3, 'titular', now()) RETURNING id`, [casaId, nome, email])).rows[0];
        await c.query(`INSERT INTO carteira (casa_id, nome, tipo, bolso) VALUES ($1, 'Caixa', 'dinheiro', 'negocio')`, [casaId]);
        return { id: pessoa.id, casa_id: casaId, nome, negocio_nome: nome };
      });
      console.log(`Empresa "${nome}" criada, titular sem telefone, login ${email}.`);
      if (plano) {
        const r = await definePlano(p.casa_id, plano, { ate, hoje: hoje(), origem: 'comando' });
        console.log(`Plano: ${PLANOS[r.para]?.nome ?? r.para}${r.ate ? ` até ${r.ate}` : ' (sem vencimento)'}.`);
      } else {
        console.log('Sem plano: a conta nasce somente leitura.');
      }
      await imprimeLink(p);
    }
  }
} finally {
  await fecha();
}
