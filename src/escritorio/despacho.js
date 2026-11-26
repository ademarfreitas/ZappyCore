/**
 * O embrulho das rotas de empresa: `despachaEmpresa` faz autoriza() e só
 * então chama o handler, entregando o selo. Negou (empresa de outro escritório,
 * que não existe, vínculo pendente/pausado/revogado/expirado, escopo faltando,
 * auxiliar sem atribuição, escritório suspenso, usuário desativado): 404, sem
 * dizer nada sobre a empresa. O handler não tem como obter o casaId sem passar
 * por aqui. Se a trilha falhar (TrilhaIndisponivel), nada é entregue (503).
 */
import { autoriza } from './autoriza.js';
import { TrilhaIndisponivel } from './dados.js';
import { resumoDoIp, ipDoCliente } from './sessao.js';

/**
 * handler(req, res, { sel, sessao, ...extra }). Devolve true se o handler rodou.
 * `naoExiste(res)` responde o 404.
 */
export async function despachaEmpresa({ rota, casa, sessao, req, res, handler, naoExiste, extra = {} }) {
  const sel = await autoriza(sessao.usuario.id, casa, rota.escopo, { ipHash: resumoDoIp(ipDoCliente(req)), aparelho: req.headers?.['user-agent'] });
  if (!sel || typeof handler !== 'function') { req.resume?.(); naoExiste(res); return false; }
  try {
    await handler(req, res, { ...extra, sel, sessao });
    return true;
  } catch (e) {
    if (e instanceof TrilhaIndisponivel) {
      console.error('trilha do escritório indisponível:', e.causa?.message ?? e.message);
      if (!res.headersSent) res.writeHead(503, { 'cache-control': 'no-store' });
      res.end();
      return false;
    }
    throw e;
  }
}
