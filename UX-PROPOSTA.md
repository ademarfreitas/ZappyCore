# UX do Zappy Core — diagnóstico e proposta (outubro de 2026)

Olhar de produto de big tech (Shopify, Square, Stripe, HubSpot) aplicado a
ERP/CRM/PDV para pequena empresa no Brasil. Base: as telas usadas e testadas
nesta rodada (painel, PDV, CRM, Minha Empresa, entrada por nota, menu, celular)
e o site de venda.

## O que já está no nível de big tech

- **Entrar sem senha** (código no WhatsApp ou e-mail) — melhor que a maioria dos ERPs.
- **Linguagem de gente** ("o que fazer agora", "quem chamar hoje", "sem comprar há 70 dias").
- **Ação no lugar da informação**: cobrança pronta, mensagem pronta, "Feito".
- **Teclado primeiro no PDV** (leitor a qualquer momento, F-teclas, Alt+1…6).
- **Nada some ao trocar de plano**: o recurso aparece com cadeado e o caminho.

## Feito nesta rodada

| Onde | Antes | Agora |
|---|---|---|
| Site — recursos | lista sem dizer em que plano | **selo por recurso**: "Todos os planos", "A partir do Plus", "No +Empresa CRM" |
| Site — produto | só a conversa do WhatsApp | **"Por dentro"**: painel, PDV e CRM em abas (CSS puro, sem script) |
| Site — planos | 5 cartões numa fila | **mensal/anual** (preço mensal equivalente), **dois níveis** e **"Qual plano é para mim?"** |
| Site — celular | "Entrar" sumia abaixo de 560 px | "Entrar" sempre no topo + "Já é cliente? Entrar" no hero |
| Site — conteúdo | sem CRM, maquininha, nota XML | recursos e dúvidas atualizados |
| App — recurso trancado | "Está no plano X" | **paywall contextual**: o que resolve, o que mais vem junto, preço, "Mudar para o X" (dono) ou "peça ao dono" (equipe) |
| App — configuração | maquininha e código de barras escondidos no PDV | **Minha Empresa → Recebimentos / Código de barras** com teste de conexão e do leitor |
| App — nota de compra | — | conferência item a item com fator da embalagem e preço por unidade sugeridos |

## Proposta para o próximo nível (por prioridade)

### P1 — Estrutura e navegação

1. **Menu de 17 abas → 5 áreas** (o padrão de Shopify/Square): **Início · Vender
   (PDV, Vendas, Orçamentos, Notas) · Clientes (Clientes, CRM) · Dinheiro
   (Financeiro, Contador) · Estoque (Produtos, Serviços, Estoque, Fornecedores)**,
   com sub-abas no topo de cada área. Relatórios e Histórico viram atalhos
   dentro de cada área. *Por quê*: lei de Hick — hoje a pessoa lê 17 itens
   para achar 1.
2. **Paleta de comandos (Ctrl+K)** que também **navega e cria**: "nova venda",
   "abrir PDV", "cliente Ana", "importar nota". Hoje o Ctrl+K só pergunta.
3. **Início por papel**: vendedor cai no PDV ou em Minhas Vendas; dono no
   painel; escritório no financeiro (já existe `acesso.inicio` — completar).
4. **Barra de baixo no celular** com o que o perfil mais usa (hoje é fixa:
   Início, Vendas, +, Dinheiro, Menu — PDV e CRM ficam a 2 toques).

### P1 — Um "Hoje" só

5. **Caixa de entrada única de ações** no Início, juntando o que hoje está em
   quatro lugares: cobranças vencidas, contatos do CRM, estoque abaixo do
   mínimo, contas a pagar da semana, oportunidades paradas, caixas abertos.
   Cada linha com **uma ação** (Cobrar, Avisar, Repor, Pagar) e "Feito".
   *Referência*: Shopify Home, HubSpot Tasks.

### P2 — Sistema de design

6. **Um conjunto só de componentes**: hoje convivem `.bt/.bt2/.bt3/.bp`,
   `.campo/.campo-c/.campo-m/.cfg`, `.cx/.kpi/.mini-k/.nums`. Consolidar em
   botão (primário, secundário, perigo, link), campo, cartão, KPI, selo,
   tabela e estado vazio — com tokens já existentes (`--marinho`, `--menta`…).
   *Ganho*: consistência visual e telas novas em metade do tempo.
7. **Retorno de ação como toast** (canto inferior, some sozinho, com
   "Desfazer" quando der), no lugar dos avisos `?feito=` no topo da página.
8. **Estados vazios que ensinam**: toda lista vazia com a próxima ação e um
   exemplo ("Ainda sem produtos — importe a nota do fornecedor ou a
   planilha").

### P2 — Onboarding e ativação

9. **Primeiros passos por segmento** (loja: chave Pix → importar nota/planilha →
   abrir o PDV; serviço: catálogo → primeiro orçamento → fatura). Hoje a
   lista é a mesma para todos.
10. **Conta de demonstração no site** ("Ver por dentro com dados de
    exemplo", só leitura) — o sandbox já tem as 5 empresas; é a conversão
    mais forte de SaaS B2B pequeno.

### P3 — Acessibilidade e qualidade

11. **Foco visível e ordem de tabulação** em todas as telas (PDV já está bom;
    formulários antigos não).
12. **Contraste**: textos `--fraco` em fundos cinza ficam abaixo de 4,5:1 em
    alguns cartões — ajustar o token.
13. **Tabelas no celular**: padronizar o `data-r` (rótulo por célula) em
    todas — achei telas novas sem ele e corrigi; falta uma revisão geral.
14. **Medir**: eventos de produto (abriu PDV, primeira venda, importou nota,
    upgrade a partir do paywall) para saber o que ajustar — hoje não há funil
    de ativação.

## Ordem recomendada

**5 (Hoje único) → 1 (5 áreas) → 6/7 (design system e toast) → 10 (demo no site)**.
O "Hoje único" é o que o dono sente na primeira semana; as 5 áreas tiram a
sensação de "sistema grande"; o design system acelera tudo o que vem depois;
a demo aumenta a conversão do site sem custo de mídia.
