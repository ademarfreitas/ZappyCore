# Roteiro de demonstração do Zappy Core

Dois jeitos de mostrar o sistema:

| | Quem usa | Onde | O que dá para fazer |
|---|---|---|---|
| **Apresentação ao vivo** | você, mostrando para um cliente | sandbox (`npm run sandbox` → http://127.0.0.1:8100/sandbox) | tudo: WhatsApp simulado, PDV, maquininha e Pix simulados, nota em homologação |
| **Demonstração aberta** | o visitante do site, sozinho | botão **Ver a demonstração** → `/demo` | só ver: a empresa de exemplo com 90 dias de movimento |

---

## 1. Antes de apresentar (5 minutos)

1. `npm run sandbox -- --zerar` na véspera: as empresas de exemplo voltam com as
   datas em volta de hoje.
2. Abra três abas: **/sandbox** (a lista de empresas), o **WhatsApp simulado**
   do Pet Shop Amigo Fiel e o **painel** dele ("Painel" na lista entra sem senha).
3. Deixe o **PDV** aberto com o caixa aberto (fundo de troco R$ 200).
4. Se for mostrar o WhatsApp de verdade (no seu celular, e não no simulado),
   confira **antes** que o bot responde: mande "painel". O token da Meta já
   venceu 4 vezes; o token permanente (usuário do sistema no Business Manager)
   resolve de vez.
5. Feche o que não vai mostrar. Tela cheia, zoom do navegador em 110%.

## 2. Os 10 minutos

O fio da conversa: **"o dono de pequena empresa não tem tempo de alimentar
sistema; o Zappy aprende com o que ele já faz e devolve decisão pronta."**

### Minuto 0–2 · Lançar sem sistema (WhatsApp)
No WhatsApp simulado do Pet Shop, mande, uma de cada vez:

- `vendi 2 rações premium pra Marta Alves no pix a 189,90 cada`
- `gastei 50 reais e 30 centavos de material de limpeza`
- `quem está me devendo?`

**O que dizer:** "Ele escreveu como fala. O estoque baixou, o caixa entrou, a
cliente ficou com a compra no histórico. Sem abrir sistema nenhum."

### Minuto 2–4 · O painel que diz o que fazer
Abra o **Painel** do Pet Shop.

- **O que fazer agora:** cobranças com a mensagem pronta, contas da semana.
- Volte ao WhatsApp e mostre que a venda de agora já está lá.

**O que dizer:** "Não é um relatório para ele interpretar. É a lista do que
fazer hoje, em ordem."

### Minuto 4–6 · Balcão (PDV)
No **PDV**:

1. Bipe ou digite um produto, `3*` + produto para quantidade.
2. **F9** → Pix: o QR aparece e a confirmação chega sozinha em 4 segundos.
3. Segunda venda no **Crédito → Cobrar na maquininha** (simulada).
4. Mostre o **cupom** e o **fechamento do caixa** às cegas.

**O que dizer:** "Funciona sem internet: a venda fica guardada e sobe sozinha
quando a conexão volta, sem duplicar." (Se quiser provar: desligue o Wi-Fi,
venda, religue.)

### Minuto 6–8 · CRM que vende sozinho
Abra **CRM → Hoje**.

- **Sumindo:** clientes que passaram do ritmo de compra, com a mensagem pronta.
- **Aniversário** da Marta em 2 dias.
- **Chegou mercadoria:** quem costuma comprar antipulgas.
- **Funil** com a oportunidade do canil (R$ 1.700).

**O que dizer:** "Ninguém cadastrou nada disso. Saiu das vendas."

### Minuto 8–9 · Perguntar ao sistema
Na caixa **Pergunte à sua empresa**:

- `qual produto mais vendo?`
- `quanto tenho para pagar esta semana?`
- `e se eu vender 20% mais?` (simulação dos próximos meses)

### Minuto 9–10 · Fechar
- **Relatórios → Resultado (DRE)**: o lucro de verdade, com o custo do que foi
  vendido.
- **Contador e impostos**: o contador recebe tudo pronto, com o painel dele.
- Planos: **Essencial R$ 89,90 · Empresa+ R$ 199 · Empresa+ PDV R$ 259 ·
  Empresa+ CRM R$ 299**. Sem fidelidade; libera na hora do pagamento.

**Pergunta para fechar:** "Qual destas três coisas te faria economizar mais
tempo na sua semana: lançar pelo WhatsApp, o caixa do balcão ou saber quem
cobrar hoje?"

## 3. Perguntas difíceis

| Pergunta | Resposta |
|---|---|
| Tem teste grátis? | Não. Tem a demonstração aberta no site e não tem fidelidade: cancela quando quiser, e os dados ficam para consulta e exportação. |
| Emite nota? | NFS-e e NF-e/NFC-e pelo provedor (Focus). A NFC-e direta na SEFAZ está em piloto. |
| E se a internet cair? | O PDV abre e vende sem internet; sobe tudo quando volta. |
| Meus dados estão seguros? | Cada empresa só vê os seus dados, login com senha e código em duas etapas, dados cifrados. Detalhes em SEGURANCA.md. |
| Tenho sistema hoje (Bling, MarketUP, GestãoClick, planilha). | Migração em um clique: cadastros, estoque inicial e contas em aberto, com prévia. |
| Vende no Mercado Livre? | Ainda não. O foco é loja física, distribuidora, serviço e B2B. |

## 4. A demonstração aberta (`/demo`)

- **Liga com `DEMO_ABERTA=1`** no ambiente. Sem ela, o botão não aparece no site
  e `/demo` leva à página inicial.
- A empresa é o **Empório Vila Nova** (empório com mercearia, frios, vinhos e
  cestas), no plano Empresa+ CRM, com 90 dias de vendas, clientes fiéis e
  sumindo, empresas a prazo (uma atrasada), contas a pagar, um item abaixo do
  mínimo e um funil de cestas de Natal. Código em `src/demo.js`.
- **Só para ver:** nenhum formulário grava, nem assinatura, senha ou conta. Os
  telefones dela começam com 5500 (não existem) e nenhum WhatsApp sai para eles.
- **Refeita todo dia:** a primeira visita do dia monta a nova (alguns segundos)
  enquanto a de ontem continua no ar; depois, a velha é apagada.
- **IA:** cada visitante faz até 8 perguntas por hora ao analista; depois disso,
  as respostas prontas continuam valendo.
- No sandbox ela também funciona: http://127.0.0.1:8100/demo.

O que o visitante deve achar sozinho (e o que vale conferir antes de divulgar):
Painel → O que fazer agora · CRM → Hoje · Relatórios → DRE e Curva ABC ·
Estoque (mel abaixo do mínimo) · Financeiro → A receber.
