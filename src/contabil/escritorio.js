/**
 * O que sobrou do painel do contador "por parceiro" depois do ambiente do
 * contador (/escritorio, src/escritorio/, etapas 3 a 5):
 *
 *   · a linha de uma empresa no mês (linhaDaEmpresa), que o gateway
 *     src/escritorio/dados.js chama depois de autorizar;
 *   · as regras puras da carteira (situação, filtro, CSV…), que moraram aqui e
 *     agora estão em src/escritorio/carteira.js (reexportadas para quem importava);
 *   · o lado da EMPRESA do vínculo, como a tela /contador usa: procurar o escritório
 *     pelo código, pedir (vira pedido PENDENTE: o escritório aceita; digitar o código
 *     não abre nada na hora) e desconectar. A lógica está em src/escritorio/vinculo.js;
 *   · empresasDoEscritorio, a consulta ANTIGA (contador_empresa e "trouxe + permitiu"),
 *     que só o teste de equivalência da migração 077 ainda usa.
 *
 * Quem pode ver qual empresa NÃO se decide mais aqui: é autoriza.js. O painel do
 * parceiro (/parceiro/…/carteira) redireciona para /escritorio.
 */
import { consulta } from '../banco.js';
import {
  MAXIMO_NO_ZIP, SITUACOES, FILTROS, situacaoDaEmpresa, mesDaCarteira, filtraCarteira, contaCarteira, nomeDeArquivo, csvDaCarteira,
} from '../escritorio/carteira.js';
import { procuraEscritorioPorCodigo, pedeAoEscritorio, revogaTodos } from '../escritorio/vinculo.js';
import { fechamentoDoMes } from './apuracao.js';
import { checklistDoMes, mesEstaFechado } from '../fechamento.js';

export { MAXIMO_NO_ZIP, SITUACOES, FILTROS, situacaoDaEmpresa, mesDaCarteira, filtraCarteira, contaCarteira, nomeDeArquivo, csvDaCarteira };

const cent = (v) => Math.round(Number(v ?? 0) * 100) / 100;

// ------------------------------------------------------------------ o lado da empresa

/** O escritório de um código (ativo), com nome, CNPJ, CRC e se o Zappy já conferiu; ou null. */
export const escritorioPorCodigo = procuraEscritorioPorCodigo;

/** A empresa digita o código: nasce um pedido PENDENTE (o escritório aceita; nada abre na hora). */
export const conectaEscritorio = pedeAoEscritorio;

/** A empresa revoga o que tem com escritórios (pedidos, acesso ativo ou pausado) e os links /c/ caem. */
export const desconectaEscritorio = revogaTodos;

// ------------------------------------------------------------------ a linha da empresa no mês

/** Uma empresa no mês: a situação e os números da linha da carteira. */
export async function linhaDaEmpresa(e, chave, hoje) {
  try {
    const [f, checklist, fechado] = await Promise.all([fechamentoDoMes(e.id, chave), checklistDoMes(e.id, chave), mesEstaFechado(e.id, chave)]);
    const altas = f.pendencias.filter((p) => p.nivel === 'alto').length;
    const falta = [...checklist.itens.filter((i) => i.n > 0).map((i) => `${i.rotulo} (${i.n})`), ...f.pendencias.map((p) => p.titulo)];
    return {
      ...e, regime: f.cfg.regime, receita: cent(f.receitas.total), resultado: cent(f.resultado),
      das: f.simples ? cent(f.simples.dasEstimado) : null, pendencias: f.pendencias.length, altas,
      checklistPendentes: checklist.pendentes, falta, fechado,
      situacao: situacaoDaEmpresa({ fechado, chave, hoje, checklistPendentes: checklist.pendentes, altas }),
    };
  } catch (err) {
    console.error(`carteira do contador (${e.id}):`, err.message);
    return { ...e, situacao: 'erro', falta: [], pendencias: 0, checklistPendentes: 0 };
  }
}

// ------------------------------------------------------------------ antigo (só o teste de equivalência da 077)

const VISIVEIS = `
  SELECT c.id, COALESCE(c.negocio_nome, c.nome) AS empresa, c.cnpj,
         CASE WHEN ce.id IS NOT NULL THEN 'conectou' ELSE 'trouxe' END AS origem
    FROM casa c
    JOIN parceiro p ON p.id = $1 AND p.tipo = 'contador' AND p.ativo
    LEFT JOIN contador_empresa ce ON ce.casa_id = c.id AND ce.parceiro_id = p.id AND ce.revogado_em IS NULL
   WHERE (ce.id IS NOT NULL OR (c.parceiro_id = p.id AND c.parceiro_ve_contador))`;

/** As empresas que o parceiro contador via ANTES do vínculo (contador_empresa e "trouxe + permitiu"). Sai na etapa 9. */
export async function empresasDoEscritorio(parceiroId) {
  return (await consulta(`${VISIVEIS} ORDER BY 2`, [parceiroId])).rows;
}
