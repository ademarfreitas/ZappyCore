# Pronto para testar — roteiro, piloto e ida ao ar

Três camadas de teste, da mais barata à mais valiosa. Nenhuma delas liga nada
de verdade (WhatsApp, cobrança, nota) até a última seção.

| Camada | Comando | O que prova | Quanto tempo |
|---|---|---|---|
| Automática, sem banco | `npm run teste` | regras, textos, cálculos, páginas | ~1 min |
| Automática, com banco | `npm run teste:banco` | o sistema inteiro de ponta a ponta, no esquema `teste` | ~30 min |
| Fumaça do ambiente | `node testes/sandbox-jornada.mjs` (com o sandbox no ar) | a jornada teste → lembrete → assinar → pagar → voltar a lançar | ~20 s |
| Você usando | `npm run sandbox` → <http://127.0.0.1:8100/sandbox> | se um dono de negócio entende e resolve a vida | o roteiro abaixo |
| Piloto | 5 a 10 empresas reais | se alguém paga | 30 dias |

## O ambiente de teste (sandbox)

`npm run sandbox` sobe o Zappy Core de verdade com o mundo de fora simulado:

- **Banco:** o mesmo Neon, outro esquema (`sandbox`). O dado de produção nem é
  lido. As baterias automáticas usam um terceiro esquema (`teste`), para uma
  não bagunçar a outra.
- **WhatsApp:** a página *WhatsApp* de cada empresa é um celular simulado:
  escreva, toque nos botões, abra os links que o bot manda (já entram logados).
- **Pagamento:** o link "Pagar agora" abre uma página do Asaas **simulado**:
  pagar com Pix, com cartão ou deixar vencer. O aviso chega ao Zappy como o do
  Asaas de verdade.
- **Nota fiscal:** Focus NFe simulada (autoriza na hora; descrição com
  "REJEITAR" é recusada, para ver o erro).
- **IA de foto e áudio:** desligada. `npm run sandbox -- --com-ia` liga (custa
  centavos por leitura).
- **Tempo:** botões "Teste acaba em 2 dias", "Acaba hoje", "Vencer tudo" e
  "Mandar os lembretes de hoje" — o que levaria uma semana, em um clique.
- **Recomeçar:** `npm run sandbox:zerar` apaga tudo e recria as empresas.

Nada disso está dentro do servidor: o `src/servidor.js` é o mesmo que vai para
o ar, sem nenhum "se for teste". O que é simulado mora em `scripts/` e
`testes/`, que não sobem para produção.

### As empresas de demonstração

| Empresa | Situação | Serve para testar |
|---|---|---|
| **Salão da Ana** (MEI, beleza) | conta nova, sem plano (somente leitura) | serviços, venda rápida, assinar pela primeira vez, indicação |
| **Estilo Moda** (loja) | Empresa+ PDV mensal, pago | estoque (calça abaixo do mínimo), fiado, 2 clientes atrasados, trocar/cancelar plano |
| **Refrigeração Silva** (prestador) | Empresa+ PDV anual | orçamento → aprovação → venda, nota fiscal (NFS-e), equipe |
| **Doceria da Bia** (MEI) | Essencial **vencido há 10 dias** | conta somente leitura (nada apagado), renovar para voltar; veio por indicação da Ana |
| **Pet Shop Amigo Fiel** (loja) | Empresa+ CRM | PDV, clientes sumindo, aniversário, funil, campanha |

A demonstração aberta do site (**Empório Vila Nova**, `/demo`) é outra coisa: vem de `src/demo.js` e está em ROTEIRO-DEMONSTRACAO.md.

## Roteiro de teste (o que fazer e o que TEM que acontecer)

Faça como o dono faria: pelo celular, sem ler manual. Anote cada vez que
precisou pensar mais de 5 segundos — isso é defeito, mesmo sem erro na tela.

### 1. Chegar e começar (cliente novo)
1. Abra o site (`/`), leia como um dono de salão leria. Clique **Testar grátis**.
2. No WhatsApp simulado: aceite os termos, responda nome, negócio, tipo, MEI.
3. Mande `vendi 2 escovas pra Juliana, 100 no pix`.

**Tem que:** o cadastro levar menos de 2 minutos; a primeira venda sair
registrada com cliente cadastrado; `painel` devolver um link que abre o painel
com a venda e a lista de **Primeiros passos**.

### 2. Indicação
1. No Salão da Ana, mande `indicar`. Copie o link (`/?ref=…`).
2. Abra o link, clique Testar grátis, faça o cadastro de uma empresa nova.
3. Pela nova empresa: `planos` → assinar → pagar com Pix.

**Tem que:** o Salão da Ana ganhar 30 dias (em **Assinatura**, "dias
ganhos"); a indicada só contar depois de pagar.

### 3. Vender a prazo e cobrar (Estilo Moda)
1. `quem me deve?` · abra o painel: **O que fazer agora** e **Quem te deve**.
2. `recebi 300 do Carlos Ribeiro`.
3. `vendi 2 calças jeans pra Paula a 139,90 cada no pix`.

**Tem que:** mostrar Carlos atrasado há 12 dias com a mensagem de cobrança
pronta; o recebimento baixar a dívida; o estoque da calça avisar que está
abaixo do mínimo.

### 4. Orçamento e nota (Refrigeração Silva)
1. No painel: Orçamentos → novo → Manutenção preventiva para Clínica Sorriso → enviar.
2. Abra o link do orçamento (como o cliente) e aprove.
3. Na venda criada: emitir NFS-e.

**Tem que:** a aprovação virar venda sozinha; a nota sair "autorizada" (modo
homologação) com PDF; o dono receber o aviso no WhatsApp.

### 5. Plano vencido e renovação (Doceria da Bia)
1. A Bia já começa com o Essencial vencido. Tente `vendi 30` no WhatsApp; abra o painel.
2. `planos` → link → escolher Essencial mensal → CPF → Pagar agora → Pix simulado.

**Tem que:** a mensagem ser clara e não assustar ("nada é apagado"); a conta
ficar somente leitura com o motivo e o caminho para voltar; depois de pagar, o
plano valer na hora e `vendi 30` funcionar.

### 6. Atraso, troca e cancelamento (Estilo Moda)
1. Assinatura → Trocar para o Empresa+ CRM. Depois para o Essencial.
2. Pague a próxima cobrança com "Deixar vencer" e depois com Pix.
3. Cancelar a assinatura.

**Tem que:** subir de plano valer na hora sem cobrança nova; descer valer só na
próxima; atraso aparecer como "Pagamento atrasado" com o link; cancelar manter
o que já foi pago até o fim.

### 7. O dono do Zappy (console)
1. Na tela do sandbox: **Abrir o console** → defina uma senha (vale só aqui).
2. Visão geral, Clientes (triagem), Custos, Depoimentos.

**Tem que:** dar para dizer em 1 minuto quem precisa de atenção hoje e quanto
cada plano rende.

### 8. Direitos (LGPD)
`exportar meus dados` e `apagar meus dados` numa empresa criada por você.
**Tem que:** exportar tudo; apagar pedir confirmação e apagar de verdade.

## Como avaliar (além de "funcionou")

Para o pequeno negócio brasileiro, o que decide é:

1. **Tempo até o primeiro valor:** do "oi" à primeira venda registrada — meta:
   menos de 3 minutos.
2. **Palavras:** o bot fala como o dono fala? ("fiado", "a prazo", "no Pix",
   "quem me deve"). Toda palavra de contador ou de sistema é defeito.
3. **Zero surpresa com dinheiro:** preço, vencimento e o que acontece se não
   pagar sempre à vista, antes do clique.
4. **Celular primeiro:** cada tela usada num celular de 5,5", com o polegar.
5. **Nada se perde:** mesmo sem plano, o dado fica; o dono sempre sabe como voltar.

## O piloto (depois do sandbox, antes de abrir para todos)

- **Quem:** 5 a 10 negócios conhecidos, de 3 segmentos (beleza, loja,
  prestador). Donos que já vendem pelo WhatsApp e anotam em caderno ou planilha.
- **Oferta:** 30 dias grátis + preço de fundador (ex.: 50% nos 6 primeiros
  meses) em troca de uma conversa de 15 minutos por semana.
- **O que medir (o console já mostra):**
  - ativação: primeira venda nas primeiras 24 h (meta ≥ 70%);
  - uso: dias por semana com lançamento (meta ≥ 3);
  - conversão teste → pago (meta ≥ 30% no piloto);
  - custo por cliente (aba Custos) abaixo de 20% do preço do plano.
- **A pergunta que importa**, no dia 21: "Se o Zappy sumisse amanhã, você
  sentiria falta?" Menos de 40% de "muita falta" = ajustar antes de escalar.
- **Rotina:** uma planilha simples com o que cada um pediu; toda sexta, escolher
  no máximo 3 coisas para a semana seguinte. Não construir o que só um pediu.

## Ligar o mundo de verdade (a ordem importa)

1. **Domínio** (ex.: zappycore.com.br) apontado para o Cloud Run; `APP_URL` com https.
2. **Termos e privacidade:** incluir o Asaas (dados de cobrança) e a nota fiscal;
   subir `VERSAO_TERMOS` (todos aceitam de novo pelo WhatsApp).
3. **WhatsApp:** número definitivo verificado na Meta; `WHATSAPP_NUMERO_PUBLICO`;
   modelos aprovados — código de entrada (Autenticação) e lembrete do teste (Utilidade).
4. **Asaas sandbox** → testar com a URL pública (ASSINATURA.md) → **Asaas produção**.
5. **Focus NFe homologação** → uma nota de teste por tipo → produção por empresa
   (SETUP-FOCUS.md); só então `FISCAL_DISPONIVEL=1`.
6. **Publicar**, e rodar o roteiro 1, 2 e 5 no ambiente real com seu próprio CPF
   (plano Essencial mensal — R$ 29,90, estorne depois).
7. **Piloto.** Só depois dele: anúncio, preço cheio, indicação aberta.
