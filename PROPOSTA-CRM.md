# Proposta: Clientes vira CRM

> O dono de pequeno negócio não quer "um CRM". Ele quer saber **quem ligar
> hoje, o que oferecer e quem está sumindo** — e fazer isso em 2 minutos, pelo
> celular. O Zappy já tem o dado que os CRMs pedem para você digitar: cada
> venda, cada item, cada orçamento, cada fiado. O CRM do Zappy é **ler isso
> por ele e transformar em ação no WhatsApp**.

## 1. Integrar um CRM de fora ou fazer o nosso?

| | RD Station CRM / Pipedrive / HubSpot | Agendor / Kommo | **Zappy (nativo)** |
|---|---|---|---|
| De onde vem o dado | digitado ou integração | digitado + WhatsApp | **das vendas, PDV, orçamentos e caderneta — já está lá** |
| O que o cliente comprou | não sabe (sem ERP) | não sabe | **sabe item a item** |
| Quanto deve | não sabe | não sabe | **sabe** |
| Preço para o MEI | R$ 50–300/usuário | R$ 60–200 | **dentro do plano** |
| Curva de aprendizado | alta | média | **a aba que ele já usa** |

**Recomendação: nativo.** Integrar um CRM de fora obriga o dono a manter dois
sistemas e duplica cliente. Para quem cresce e quer HubSpot/RD depois:
exportação em planilha (já existe) e, mais tarde, webhook "cliente novo /
venda nova". Integração é saída, não o centro.

## 2. A ficha 360 do cliente (`/clientes/<id>`)

O que o dono quer ver **antes de falar com o cliente**, tudo calculado:

- **Números**: total comprado, nº de compras, **ticket médio**, cliente
  desde, última compra ("há 47 dias"), quanto deve.
- **Ritmo**: intervalo médio entre compras → **"próxima compra esperada:
  ~12/10"** e "atrasado 20 dias" quando passa. (Salão, pet shop, gás, água,
  ração, cosmético: é aqui que está o dinheiro.)
- **O que ele compra**: top produtos/serviços com quantidade e última vez;
  categorias preferidas; **o que ele nunca comprou e clientes parecidos
  compram** (sugestão simples: "quem leva X costuma levar Y", calculado das
  vendas da própria loja).
- **Como ele compra**: forma de pagamento preferida, PDV × WhatsApp ×
  orçamento, dia da semana e horário.
- **Interesses (etiquetas)**: automáticas pelas categorias compradas +
  manuais ("noiva", "revenda", "prefere entrega"). Aniversário. Origem
  (indicação, Instagram, balcão, Google).
- **Linha do tempo**: vendas, pagamentos, orçamentos, devoluções, notas,
  cobranças enviadas e **anotações** ("pediu para avisar quando chegar o
  tamanho G").
- **Próximo passo**: "ligar em 15/10 — oferecer a coleção nova". Vira
  lembrete no painel e no WhatsApp do dono.

## 3. A lista vira segmentos (em português de gente)

Classificação automática (RFM: recência, frequência, valor), recalculada à
noite:

| Segmento | Regra (ajustada ao ritmo de cada loja) | Ação sugerida |
|---|---|---|
| ⭐ **Fiéis** | compra com frequência e recente | agradecer, pedir indicação |
| 💰 **Maiores** | top 20% em valor | atendimento VIP, novidade primeiro |
| 🌱 **Novos** | 1ª compra nos últimos 30 dias | pós-venda, 2ª compra |
| ⏰ **Sumindo** | passou do seu ritmo normal | "sentimos sua falta" |
| 🧊 **Perdidos** | sem comprar há 3× o ritmo | reativação com oferta |
| 📒 **Devem** | caderneta em aberto | cobrar (já existe) |
| 🎂 **Aniversário** | nesta semana | mensagem + mimo |

Filtros combináveis (segmento, etiqueta, cidade, produto comprado, "comprou
X e não comprou Y"), e cada filtro é uma **lista de ação**.

## 4. O funil de vendas (oportunidades)

Para quem vende com conversa (serviço, encomenda, B2B, móveis, festa):

**Contato → Qualificado → Orçamento enviado → Negociando → Ganho / Perdido**

- Quadro Kanban (arrasta no computador, botões no celular).
- Cada oportunidade: cliente (ou lead ainda sem cadastro), valor estimado,
  produtos de interesse, origem, **próxima ação com data**, probabilidade.
- **Liga no que existe**: "Orçamento enviado" = a proposta já existente;
  aprovou → vira venda → coluna Ganho sozinha. Recusou → Perdido, pedindo o
  **motivo** (preço, prazo, concorrente, desistiu) — o relatório de motivos
  é ouro para o dono.
- **Pelo WhatsApp**: "anota: a Carla quer 3 bolos pra sábado, uns 300" →
  vira oportunidade com próxima ação. "como está meu funil?" → resumo.
- Métricas: conversão por etapa, tempo médio até fechar, valor no funil,
  ganhos/perdidos do mês, por origem.
- Oportunidade parada há X dias sem próxima ação entra em "o que fazer
  agora".

## 5. Ação: o CRM que faz vender

O ponto que separa uma ferramenta incrível de um cadastro bonito.

- **Mensagem pronta pelo WhatsApp do próprio dono** (link `wa.me` com o
  texto preenchido, um clique por cliente): sem custo da Meta, sem risco de
  bloqueio, com a cara do dono. Modelos por segmento: reativação,
  aniversário, pós-venda, novidade, cobrança.
- **Gatilhos que o ERP sabe e CRM nenhum sabe**:
  - **chegou mercadoria** de um produto → "5 clientes compram isso: avisar?";
  - **ritmo vencido** (o gás, a ração, o corte de cabelo) → lembrete;
  - **orçamento vencendo** sem resposta → follow-up;
  - **aniversário** e **1 mês após a 1ª compra**;
  - devolução/troca → pós-atendimento.
- **Campanha simples**: escolhe o segmento + modelo → fila de envio
  (um clique por cliente) e marca quem respondeu/comprou depois → o
  relatório mostra **quanto a campanha vendeu** (venda do cliente nos 7 dias
  seguintes).
- Mais tarde (plano Pro/Premium): envio automático por mensagem-modelo
  aprovada pela Meta, com opt-in.

## 6. No PDV e no WhatsApp do dono

- No PDV, ao escolher o cliente: "costuma levar: X, Y · deve R$ 80 ·
  aniversário semana que vem" + sugestão de item.
- "o que a Ana costuma comprar?", "quem sumiu?", "aniversariantes" pelo
  WhatsApp.
- Resumo da manhã (opcional): "hoje: 3 clientes no ritmo de compra, 2
  aniversários, 1 orçamento vencendo".

## 7. LGPD (sem isso não vende para empresa séria)

- Campo **"aceita receber ofertas"** (opt-in, com data e origem) — campanha
  só para quem aceitou; cobrança e pós-venda são outra base legal.
- Etiquetas sensíveis (saúde, religião, etc.) bloqueadas por padrão.
- Exportar e apagar o cliente (já existe) passam a incluir anotações,
  oportunidades e campanhas.

## 8. Planos

| | Essencial | Plus | Pro / Premium |
|---|---|---|---|
| Ficha 360, linha do tempo, anotações, etiquetas | ✔ | ✔ | ✔ |
| Segmentos e filtros, aniversários | — | ✔ | ✔ |
| Funil de vendas, motivos de perda | — | ✔ | ✔ |
| Gatilhos e campanhas (um clique) | — | básico | completo + relatório de retorno |
| Envio automático (mensagem-modelo) | — | — | ✔ |

O CRM é o argumento de upgrade mais forte do Essencial para o Plus:
"descubra quem está sumindo".

## 9. Dados (o mínimo novo)

- `cliente`: `aniversario date`, `origem text`, `aceita_ofertas_em
  timestamptz`, `proximo_contato date`, `proximo_passo text`.
- `cliente_etiqueta (casa_id, cliente_id, etiqueta, automatica bool)`.
- `cliente_nota (casa_id, cliente_id, texto, pessoa_id, criado_em)`.
- `oportunidade (casa_id, numero, cliente_id null, contato_nome,
  contato_telefone, titulo, valor, etapa, origem, probabilidade,
  proxima_acao, proxima_data, proposta_id, venda_id, motivo_perda,
  responsavel_id, criado_em, fechado_em)` + `oportunidade_evento`.
- `campanha` / `campanha_envio` (quem, quando, clicou, comprou depois).
- `cliente_metrica` (calculada à noite: rfm, ritmo_dias, proxima_compra,
  ticket, top_itens jsonb) — nada disso é digitado.

## 10. Ordem de entrega

1. **Ficha 360 + anotações + etiquetas + próximo passo** (o que você pediu:
   produtos mais comprados e interesses). Valor imediato para todo plano.
2. **Segmentos na lista + aniversário + mensagens prontas** (reativação).
3. **Funil de vendas** ligado aos orçamentos, com o WhatsApp do dono.
4. **Gatilhos** (chegou mercadoria, ritmo vencido) e **campanhas com
   retorno medido**.
5. PDV mostrando o cliente, resumo da manhã, envio automático (Pro).
