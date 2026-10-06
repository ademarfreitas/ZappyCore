# Design do Zappy Core (v2 — setembro de 2026)

O sistema é usado por quem vende, atende e cobra no mesmo dia — no celular,
entre um cliente e outro. O layout existe para uma coisa: **achar e fazer em
dois toques**. Moderno aqui quer dizer limpo e rápido, não enfeitado.

Código: `src/html.js` (tokens, casca e componentes), cada tela no seu
`html-*.js`. Sem framework e sem build: HTML do servidor, CSS por tokens, e o
mínimo de JavaScript (com nonce) — tudo funciona sem ele.

## Comparação com os concorrentes

| | Bling | Conta Azul | Omie | Tiny/Olist | Kyte | **Zappy Core** |
|---|---|---|---|---|---|---|
| Navegação | menu no topo, denso | lateral clara com ícones | lateral escura, muitos módulos | menu no topo | app, abas embaixo | **lateral clara com ícones, agrupada por tarefa** |
| Criar algo | dentro de cada módulo | botão "Novo" | dentro de cada módulo | dentro de cada módulo | botão central | **"+ Novo" em toda tela; no celular, botão central** |
| Busca | por módulo | busca de registros | por módulo | por módulo | — | **pergunta em português ("quem me deve?"), Ctrl+K** |
| Celular | site responsivo apertado | app separado | app separado | app separado | é o produto | **a mesma tela, com barra de baixo feita para o polegar** |
| Lançar | formulário | formulário | formulário | formulário | toque | **WhatsApp (texto, áudio, foto) + formulário** |
| Início | números do mês | saldo e contas do dia | painéis densos | pedidos | vendas do dia | **o que fazer agora → daqui pra frente → como foi** |

O que ninguém tem e é nosso: **o WhatsApp como teclado do ERP** e a **pergunta
em português** no lugar da busca. A casca v2 põe os dois em toda tela.

## A casca

- **Menu lateral claro** (252 px): logotipo, a empresa com o plano, os grupos
  Vender · Dinheiro · Catálogo · Análise · Empresa, cada item com ícone e rótulo
  (nunca ícone sozinho). No pé, o lembrete "Lance pelo WhatsApp".
- **Barra do topo** (fixa, translúcida): a pergunta (`Ctrl K` ou `/`), o botão
  do WhatsApp, o **+ Novo** e a conta (assinatura, empresa, exportar, sair).
- **Celular** (< 1024 px): o menu vira gaveta; a barra de baixo tem Início,
  a tela de venda, **+** no meio, o dinheiro e Menu. Tudo o que se faz todo dia
  fica ao alcance do polegar.
- **Permissões mandam na casca**: o "+ Novo", a barra de baixo e a conta só
  mostram o que o perfil pode abrir (o vendedor vê venda, orçamento e cliente).

## Tokens

| Token | Valor | Uso |
|---|---|---|
| `--fundo` | #F4F6F9 | fundo da tela |
| `--papel` | #FFFFFF | cartões |
| `--tinta` / `--meio` / `--fraco` | #0F1B2D / #475467 / #667085 | texto principal / apoio / rótulo |
| `--borda` / `--linha` | #E4E7EC / #EEF0F4 | contorno / divisória |
| `--marinho` | #12263F | a interface: botão principal, item ativo |
| `--entra` | #0F7A57 | **só** dinheiro que entrou ou sobrou |
| `--sai` | #2A78D6 | dinheiro que saiu (não é "ruim") |
| `--barro` / âmbar | #C2410C / #946200 | **só** status: vencido / atenção |
| `--r-g` | 14 px | raio dos cartões (botões e campos: 10 px) |

Regras que não mudam: verde nunca vira cor de botão ou de link; status sempre
com texto, nunca só com cor; número com `tabular-nums`.

## Tipografia

Inter. Título da tela 19–24 px / 650; título de cartão 14,5 px / 600; texto
14 px; tabela 13,5 px; rótulo 12,5 px / 500 **em frase normal** — caixa alta
espaçada fica só nos documentos que vão para o cliente (orçamento, fatura).

## Padrões de tela

- **Lista** (Clientes, Produtos, Vendas): cabeçalho com título, período e
  Excel/CSV; "+ Cadastrar" numa linha; "Importar de uma planilha" fechado numa
  linha; os números; a tabela. A lista é o que se olha todo dia — vem antes do
  que se faz de vez em quando.
- **Início**: bom dia + ações rápidas + sugestões de pergunta → primeiros
  passos (conta nova) → o que fazer agora → daqui pra frente → como foi.
- **Tabela no celular** vira cartão (rótulo à esquerda, dado à direita).

## Próximos passos de design

1. Busca de registros na barra (cliente, produto, venda) junto com a pergunta.
2. Lançar pela barra: "vendi 2 bolos pra Ana 60 no pix" digitado no site vira
   a mesma venda do WhatsApp, com confirmação.
3. Modo escuro (os tokens já separam cor de papel).
4. Console do dono (/admin) na mesma casca.
