# CRM — relacionamento com o cliente

Módulo do plano **+Empresa CRM** (R$ 149,90/mês ou R$ 1.499/ano), acima do
Premium. Menu **Vender → CRM**; na ficha de cada cliente, os blocos de CRM.
Nos outros planos, a aba e a ficha mostram a vitrine ("Conhecer o CRM").

Proposta e decisões: [PROPOSTA-CRM.md](PROPOSTA-CRM.md).

Código: `src/crm/metricas.js` (ritmo, segmentos, perfil de compra,
sugestões), `src/crm/cliente.js` (relacionamento, etiquetas, anotações,
linha do tempo), `src/crm/funil.js` (oportunidades e orçamentos),
`src/crm/acoes.js` ("quem chamar hoje" e as mensagens prontas),
`src/crm/campanhas.js`, `src/crm/zap.js` (WhatsApp do dono),
`src/crm/web.js` (rotas), `src/html-crm.js` (telas). Migração `037_crm.sql`.

## A ideia

O dono não digita nada para o CRM funcionar: tudo sai das vendas (WhatsApp,
painel, PDV, orçamento) que o Zappy já registra. O CRM transforma isso em
**quem chamar hoje, o que oferecer e quem está sumindo**, com a mensagem
pronta no WhatsApp do próprio dono — um clique, sem custo da Meta, sem
disparo em massa.

## Ritmo e segmentos

- **Ritmo** = intervalo médio entre os dias de compra do cliente. Quem compra
  uma vez só usa o ritmo típico da loja (mediana; 30 dias com pouca gente).
- **Próxima compra esperada** = última + ritmo; passou disso, mostra o atraso.
- Segmentos (pelo ritmo de cada um, recalculados a cada abertura):
  **Sumindo** (> 1,5× o ritmo e > 21 dias) · **Perdido** (> 3× e > 60 dias) ·
  **Novo** (1ª compra em 30 dias) · **Fiel** (3+ compras, no ritmo) · **Ativo**
  · **Nunca comprou**. Marcas: 💰 os 20% que mais compram, deve, 🎂.

## CRM → Hoje

Contatos marcados (próximo passo com data), oportunidades com a ação vencida
ou paradas há 5 dias, **chegou mercadoria** (entrou estoque de um produto →
quem costuma comprar), aniversários da semana, sumindo (os maiores primeiro),
orçamentos perto de vencer e o pós-venda dos novos. Cada linha tem o botão do
WhatsApp com a mensagem pronta e a ficha.

## A ficha do cliente

Relacionamento (segmento, ritmo, próxima compra, aniversário, origem,
aceite de ofertas) · o que compra (itens, vezes, ticket, como paga, dia da
semana, por onde) · **para oferecer** (o que clientes parecidos levam e ele
não) · linha do tempo (vendas, pagamentos, orçamentos, devoluções,
cobranças, campanhas, oportunidades, anotações) · próximo passo ·
interesses (etiquetas manuais + as categorias que ele compra) ·
oportunidades.

## Funil de vendas

Contato → Qualificado → Orçamento enviado → Negociando → Ganho / Perdido.
Quadro com arrastar (computador) e "Mover" (celular).

- Orçamento **enviado** entra sozinho (ou se prende à oportunidade aberta do
  cliente); **aprovado** → Ganho; recusado/cancelado → Perdido.
- Perder pede o **motivo** (caro, prazo, concorrente, desistiu, parou de
  responder) — vira o gráfico "Por que perdemos".
- Lead sem cadastro (nome e WhatsApp) vira cliente quando ganha.
- Números: em aberto, previsão ponderada pela etapa, ganhas, conversão, dias
  até fechar, de onde vêm as vendas.
- O vendedor vê só as dele.

## Campanhas

Grupo (segmento, etiqueta, produto comprado, cidade, os que mais compram,
aniversário, devem) + mensagem com `{nome}` e `{empresa}` + tipo:

- **Oferta**: só para quem marcou que aceita ofertas (LGPD);
- **Relacionamento** (pós-venda, aniversário, agradecimento): todos com
  WhatsApp.

Envio um a um pelo WhatsApp do dono (o link registra o envio). **Retorno**:
quem recebeu e comprou nos 7 dias seguintes, e quanto.

## Pelo WhatsApp

_quem eu chamo hoje?_ · _quem sumiu?_ · _aniversariantes_ · _como está meu
funil?_ · _o que a Ana costuma comprar?_ ·
_anota oportunidade: Carla quer 3 bolos pra sábado, uns 300_.

## LGPD

- Aceite de ofertas com data e origem; desmarcar apaga.
- Etiquetas de dado sensível (saúde, religião, política, orientação, raça,
  biometria) são recusadas.
- Exportar meus dados inclui relacionamento, etiquetas, anotações, funil e
  campanhas; apagar a empresa apaga tudo em cascata.

## Quem pode

Ver = "ver clientes"; anotar, funil e campanha = "editar clientes"
(perfis.js). Planilha dos clientes do CRM = "exportar".

## Testes

`testes/crm.test.mjs` (sem banco: ritmo, segmentos, aniversário, etiquetas,
oportunidade, funil, campanha, frases do WhatsApp, telas) e
`testes/crm-banco.test.mjs` (de ponta a ponta, incluindo o plano trancado).
No sandbox: **Pet Shop Amigo Fiel** (5534900000105), no plano CRM.

## Próximos passos

1. No PDV, ao escolher o cliente: o que ele costuma levar e a sugestão.
2. Resumo da manhã no WhatsApp do dono (opcional).
3. Envio automático por mensagem-modelo aprovada pela Meta, com opt-in.
4. Webhook "cliente novo / venda nova" para quem quiser levar a outro CRM.
