/**
 * O site de venda sem banco: página inicial, segmentos, começar, robots e
 * sitemap, planos com botão, e as promessas que dependem do que está ligado.
 */
import { paginaInicio, paginaSegmento, paginaComecar, robots, sitemap, SEGMENTOS } from '../src/html-site.js';
import { paginaPlanos } from '../src/html-planos.js';
import { paginaEntrar } from '../src/html-login.js';

let passou = 0, falhou = 0;
const confere = (n, c, d = '') => {
  if (c) { passou++; console.log(`  ok   ${n}`); }
  else { falhou++; console.log(`  FALHOU ${n} ${d}`); }
};

process.env.APP_URL = 'https://zappy.exemplo';
delete process.env.FISCAL_DISPONIVEL;

console.log('\npágina inicial');
let h = paginaInicio({ ref: 'ABC123' });
confere('indexável, com descrição, canônico e Open Graph', /name="robots" content="index, follow"/.test(h) && /name="description" content="Sistema de gestão/.test(h)
  && /rel="canonical" href="https:\/\/zappy\.exemplo\/"/.test(h) && /og:title/.test(h));
confere('o botão leva a /comecar, com plano e indicação', /href="\/comecar\?plano=empresa&amp;ref=ABC123&amp;de=inicio"/.test(h));
confere('mostra os 5 planos com o preço atual', ['Essencial', 'Empresa+', 'Empresa+ PDV', 'Empresa+ CRM', 'Enterprise', 'R$ 89,90', 'R$ 199', 'R$ 259', 'R$ 299', 'R$ 699'].every((t) => h.includes(t)));
confere('sem teste grátis: nenhum "Testar", e o botão é assinar', !/Testar|dias grátis/i.test(h) && /Assinar agora/.test(h) && /Tem teste grátis\?/.test(h));
confere('seções: como funciona, recursos, para quem, planos, dúvidas', ['id="como-funciona"', 'id="recursos"', 'id="para-quem"', 'id="planos"', 'id="duvidas"'].every((t) => h.includes(t)));
confere('nota fiscal marcada "em breve" enquanto não está ligada', /Nota fiscal e contador<span class="breve">em breve<\/span>/.test(h) && /Está chegando/.test(h));
confere('cada recurso diz a partir de qual plano está liberado', /Todos os planos/.test(h) && /A partir do Empresa\+</.test(h) && /A partir do Empresa\+ PDV/.test(h) && /A partir do Empresa\+ CRM/.test(h) && /No Enterprise/.test(h));
confere('mensal/anual sem script, os 5 planos numa linha e o guia "qual plano é para mim"', /id="ci-anual"/.test(h) && /class="precos p5"/.test(h) && /Qual plano é para mim\?/.test(h) && /R\$ 74,91/.test(h));
confere('veja por dentro (painel, PDV, CRM) e o "já é cliente? Entrar"', /id="por-dentro"/.test(h) && /for="ab-crm"/.test(h) && /Já é cliente\? <a href="\/entrar">/.test(h) && !/<script/.test(h));
process.env.FISCAL_DISPONIVEL = '1';
h = paginaInicio({});
confere('ligada (FISCAL_DISPONIVEL=1): nota fiscal sem "em breve" (o dos recursos Enterprise continua)', !/Nota fiscal e contador<span class="breve">em breve<\/span>/.test(h) && /NFS-e \(serviço\)/.test(h));
delete process.env.FISCAL_DISPONIVEL;
confere('sem depoimento inventado: a seção só aparece com depoimento de verdade', !/O que dizem os clientes/.test(paginaInicio({}))
  && /O que dizem os clientes/.test(paginaInicio({ depoimentos: [{ nome: 'Ana', empresa: 'Salão da Ana', cidade: 'Uberlândia', texto: 'Uso todo dia.' }] })));
confere('link para entrar e para os segmentos', /href="\/entrar"/.test(h) && Object.keys(SEGMENTOS).every((k) => h.includes(`/para/${k}`)));
confere('sem script (CSP fechado)', !/<script/.test(h));

console.log('\nsegmentos');
for (const k of Object.keys(SEGMENTOS)) {
  const p = paginaSegmento(k);
  confere(`/para/${k}: título, canônico e botão com a origem`, p && p.includes(SEGMENTOS[k].nome) && p.includes(`/para/${k}"`) && p.includes(`de=${k}`));
}
confere('segmento que não existe: null', paginaSegmento('xyz') === null);

console.log('\ncomeçar');
const link = 'https://wa.me/5534999998888?text=Oi';
let c = paginaComecar({ link, qr: '<svg id="qr"></svg>', plano: 'pdv' });
confere('botão para o WhatsApp e o QR Code', c.includes(`href="${link}"`) && c.includes('<svg id="qr">') && /O plano escolhido é o <b>Empresa\+ PDV<\/b>/.test(c) && !/grátis/.test(c));
confere('sem número configurado: "em breve", sem botão quebrado', /Estamos abrindo as vagas/.test(paginaComecar({})) && !/wa\.me/.test(paginaComecar({})));
confere('a página de começar não é indexada', /noindex/.test(c));

console.log('\nbuscadores');
const r = robots();
confere('robots: libera o site de venda, fecha o resto, aponta o sitemap', /Allow: \/\$/.test(r) && /Allow: \/para\//.test(r) && /Disallow: \//.test(r) && /Sitemap: https:\/\/zappy\.exemplo\/sitemap\.xml/.test(r));
const s = sitemap('2026-09-28');
confere('sitemap: início, planos e segmentos', /<loc>https:\/\/zappy\.exemplo\/<\/loc>/.test(s) && /\/planos</.test(s) && /\/para\/beleza</.test(s));

console.log('\nplanos e entrar');
const pp = paginaPlanos({});
confere('planos (público): botão "Assinar" em cada plano, sem teste grátis', (pp.match(/href="\/comecar\?plano=/g) ?? []).length === 5 && !/Testar grátis|dias grátis/.test(pp));
confere('planos: nota fiscal "em breve" e na lista do que ainda não temos', /em breve/.test(pp) && /Nota fiscal: em fase final/.test(pp));
const pl = paginaPlanos({ dono: { nome: 'A', negocio: 'B', acesso: null }, plano: { codigo: 'empresa', contratado: 'empresa', nome: 'Empresa+', recursos: new Set(), limites: {}, ate: null } });
confere('planos (logado): "Assinar" leva para a assinatura', /href="\/assinatura\?plano=pdv"/.test(pl) && /Seu plano/.test(pl));
const e = paginaEntrar({});
confere('entrar: "assine" e o logo leva ao site', /href="\/comecar"/.test(e) && /<a href="\/" aria-label="Zappy Core, início">/.test(e));

console.log(`\n${passou} ok, ${falhou} falharam\n`);
process.exitCode = falhou ? 1 : 0;
