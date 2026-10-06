/**
 * Administradores do console (/admin).
 *
 *   npm run admin -- convite <email>     cria o admin (se não existe) e gera o link para definir a senha
 *   npm run admin -- lista               quem é admin, se já tem senha, último acesso
 *   npm run admin -- remove <email>      tira o acesso (apaga o admin e as sessões)
 *
 * O e-mail também precisa estar em ADMIN_EMAILS (configuração do deploy):
 * sem isso o convite é gerado, mas a senha não é aceita.
 * O link sai só aqui, na tela de quem roda — não vai por e-mail nem mensagem.
 */
import { convida, emailsAutorizados, MINUTOS_DO_CONVITE } from '../src/admin-acesso.js';
import { consulta, fecha } from '../src/banco.js';

const [acao, email] = process.argv.slice(2);
const base = (process.env.APP_URL_PUBLICA ?? 'https://financas-262049991504.southamerica-east1.run.app').replace(/\/$/, '');

try {
  if (acao === 'convite' && email) {
    const token = await convida(email);
    const naLista = emailsAutorizados().includes(email.trim().toLowerCase());
    console.log(`\nConvite para ${email.trim().toLowerCase()} (vale ${MINUTOS_DO_CONVITE} minutos, uma vez):\n\n  ${base}/admin/senha?t=${token}\n`);
    if (!naLista) console.log('  ATENÇÃO: este e-mail não está em ADMIN_EMAILS no .env.local — inclua e publique, senão a senha não é aceita.\n');
  } else if (acao === 'lista') {
    const r = await consulta('SELECT email, senha_em, ultimo_acesso_em, bloqueado_ate FROM admin_usuario ORDER BY criado_em');
    const lista = emailsAutorizados();
    for (const a of r.rows) {
      console.log(`  ${a.email.padEnd(34)} senha: ${a.senha_em ? 'definida' : 'ainda não'}   último acesso: ${a.ultimo_acesso_em ? new Date(a.ultimo_acesso_em).toLocaleString('pt-BR') : '—'}` +
        `${lista.includes(a.email) ? '' : '   (fora de ADMIN_EMAILS)'}${a.bloqueado_ate && new Date(a.bloqueado_ate) > new Date() ? '   TRAVADO' : ''}`);
    }
    if (!r.rowCount) console.log('  nenhum administrador. Crie com: npm run admin -- convite <email>');
  } else if (acao === 'remove' && email) {
    const r = await consulta('DELETE FROM admin_usuario WHERE email = $1', [email.trim().toLowerCase()]);
    console.log(r.rowCount ? 'removido (e as sessões encerradas).' : 'não achei esse e-mail.');
  } else {
    console.log('uso: npm run admin -- convite <email> | lista | remove <email>');
  }
} finally {
  await fecha();
}
