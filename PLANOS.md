# Planos

> **Out/2026 — quatro planos, cada um contém o anterior, sem teste grátis.**
> Essencial R$ 89,90 · Empresa+ R$ 199 · Empresa+ PDV R$ 259 · Empresa+ CRM R$ 299.
> Os planos antigos (+Empresa Plus, Pro e Premium) foram migrados para o **Empresa+**
> (migração 045). A definição que vale é o código: `src/planos.js`. Este arquivo explica.

## Os quatro planos

Anual = 10 mensalidades (2 meses grátis).

| | Essencial | Empresa+ ⭐ | Empresa+ PDV | Empresa+ CRM |
|---|---|---|---|---|
| **Mensal** | R$ 89,90 | R$ 199,00 | R$ 259,00 | R$ 299,00 |
| **Anual** | R$ 899 | R$ 1.990 | R$ 2.590 | R$ 2.990 |
| Minhas Vendas, orçamentos e fatura com Pix | ✓ | ✓ | ✓ | ✓ |
| Financeiro: contas a pagar e receber, caixa, inadimplentes | ✓ | ✓ | ✓ | ✓ |
| Catálogo: produtos, serviços, estoque, fornecedores, entrada pela NF-e (XML) | ✓ | ✓ | ✓ | ✓ |
| Minha Empresa | ✓ | ✓ | ✓ | ✓ |
| Minha Equipe — pessoas com acesso | 3 | 8 | 8 | 8 |
| Relatórios simples (vendas, a receber, a pagar) | ✓ | ✓ | ✓ | ✓ |
| Mensagens por mês no WhatsApp | 50 | sem limite | sem limite | sem limite |
| **Contador e impostos** (fechamento, pacote do contador) | — | ✓ | ✓ | ✓ |
| **Notas fiscais** (NF-e, NFC-e, NFS-e) por mês | — | 300 | 1.000 | 1.000 |
| **Gestão multiempresas** (empresas na conta) | 1 | 3 | 3 | 3 |
| **Dashboards e relatórios estratégicos** (comparativo, DRE, curva ABC, margem, projeção de 13 semanas, meta, saúde, relatório de clientes, Excel) | — | ✓ | ✓ | ✓ |
| **PDV** (frente de caixa, leitor, maquininha integrada, Pix, caderneta) | — | — | ✓ | ✓ |
| **CRM** (funil, quem está sumindo, campanhas) | — | — | — | ✓ |
| Clientes, fornecedores e produtos | ilimitados | ilimitados | ilimitados | ilimitados |

Recursos no código (`recursos` de cada plano): Essencial = `whatsapp, contas, painel_mes,
relatorio_basico, servicos, orcamentos, faturas, estoque, inadimplencia, equipe, tarefas,
comissoes`; Empresa+ soma `contador, fiscal, multiempresa, comparativo, projecao, meta, saude,
relatorio_clientes, planilha, contratos, aprovacoes, conciliacao, reposicao`; PDV soma `pdv`;
CRM soma `crm, api`.

### Gestão (PROPOSTA-ESTRATEGICA-2026-10.md, horizontes 1 a 3)

| Funcionalidade | Onde | Plano |
|---|---|---|
| Command Center, tarefas (Control Tower, "feito N" no WhatsApp) | `/comando`, `/tarefas` | todos (EBITDA e controladoria no Empresa+) |
| DRE gerencial com EBITDA, por unidade e centro de custo; rentabilidade | `/gerencial/dre`, `/gerencial/centros` | Empresa+ |
| Orçamento × realizado; projeção de 12 meses com cenários; "como foi o mês" | `/gerencial/orcamento`, `/gerencial/projecao`, `/gerencial/mes` | Empresa+ |
| Contratos com reajuste IPCA/IGP-M e receita recorrente | `/contratos` | Empresa+ |
| Alçadas e aprovações ("aprovar N" no WhatsApp); trilha de auditoria | `/aprovacoes`, `/auditoria` | Empresa+ |
| Conciliação bancária por OFX | `/conciliacao` | Empresa+ |
| Reposição sugerida e pedido de compra | `/compras/reposicao` | Empresa+ |
| Comissões (sobre o recebido) e metas por vendedor | `/comissoes` | todos |
| Crédito do cliente (limite, score, trava) | ficha do cliente | todos |
| Verificação em duas etapas (TOTP) | `/conta/senha` | todos |
| API pública e webhooks assinados | `/integracoes`, `/api/v1/…` | Empresa+ CRM |

## Sem teste grátis — liberação automática

- A conta nasce pelo WhatsApp (`/comecar`) e fica **somente leitura** (`plano = 'nenhum'`).
- O cliente escolhe o plano em **/assinatura** (ou manda _planos_ no WhatsApp) e paga por
  Pix, boleto ou cartão (Asaas).
- O aviso de pagamento confirmado do Asaas chama `definePlano` (`pagamento/assinaturas.js`):
  o plano vale **na hora**, sem ninguém mexer. Trocar de plano funciona igual.
- O plano é lido do banco a cada página e a cada mensagem: rotas (`recursoDaRota`), menu,
  WhatsApp (`trancado`) e a tela **Permissões por cargo** seguem o plano automaticamente.
- Vencido sem pagar: volta a somente leitura. **Nada é apagado** em nenhum caso.

## Plano + cargo

O plano diz o que a **empresa** contratou; o cargo (Minha Equipe → Permissões por cargo)
diz o que **cada pessoa** pode, dentro disso. Área fora do plano aparece travada na tela de
permissões, com o plano que a libera; o que o cargo tinha nela fica guardado e volta a valer
quando a empresa sobe de plano.

## Limites

- **WhatsApp (Essencial, 50/mês):** conta cada mensagem que a empresa manda ao bot.
  Passou: o bot avisa uma vez por dia e fica quieto (cada resposta custa); "planos", "senha"
  e os direitos de dados (exportar, apagar) passam sempre. Zera no dia 1º (`uso-whatsapp.js`).
- **Pessoas:** 3 no Essencial, 8 nos Empresa+ (Minha Equipe recusa a 4ª/9ª com acesso).
- **Empresas:** 1 no Essencial, 3 nos Empresa+.

## Multiempresa

- A empresa **principal** assina e paga; as filiais (`casa.matriz_id`) usam o plano dela.
  Se a principal sair dos planos Empresa+, as filiais ficam somente leitura.
- **Minhas empresas** (`/empresas`): painel consolidado (vendas do mês, a receber, a pagar
  em 7 dias, clientes), um cartão por empresa, "Entrar nesta empresa" e "Adicionar empresa".
- Só o **titular da principal** cria e troca. A sessão na filial guarda quem trocou
  (`sessao.dono_pessoa_id`) — é isso que permite voltar. Filial não assina sozinha.
- O WhatsApp fala com a empresa principal.

## Regras que não mudam

1. Plano tranca **recurso**, nunca dado.
2. Exportar e apagar os próprios dados não são recursos — valem em qualquer plano (LGPD).
3. O plano é lido a cada mensagem e a cada página: mudou, vale na hora.
