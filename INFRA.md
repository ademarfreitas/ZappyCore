# Infraestrutura

## Projeto Google Cloud

| | |
|---|---|
| **ID do projeto** | `financas-da-casa-2026` *(permanente, não muda)* |
| **Nome de exibição** | Financas Pessoal *(pode mudar quando a marca for decidida)* |
| **Conta** | demazinho@gmail.com |
| **Faturamento** | `01C8EE-9B4FA5-5D6A37` — ligado |
| **APIs ligadas** | Secret Manager, Cloud Run |
| **Criado em** | 19/09/2026 |

`financas-pessoal-2026` estava tomado por outra conta no mundo; por isso o ID ficou `financas-da-casa-2026`.

## Separação do Minha Lida

Exigência do usuário: **segregação total**, sem interferência nem impacto em nenhuma direção.

| | Minha Lida | Finanças |
|---|---|---|
| Projeto Google | `powerful-atlas-508118-t2` | `financas-da-casa-2026` |
| Configuração gcloud | `default` | `financas` |
| Pasta | `C:\app\agroflux` | `C:\app\Pessoal` |
| Segredos, serviço, banco, número, código, repositório | — nada em comum — | |

### Como a separação é garantida

**1. A pasta manda, em qualquer terminal.** `scripts/segredos.ps1` e `scripts/publicar.ps1` definem `CLOUDSDK_ACTIVE_CONFIG_NAME=financas` **no próprio processo** antes de qualquer comando. Não alteram a configuração ativa da máquina, então o terminal do Minha Lida fica como estava.

*Testado 19/09/2026:* com a máquina ativa em `default`, `npm run publicar` publicou em `financas-da-casa-2026`. A configuração da máquina continuou `default`.

**2. Confere depois de definir.** Se o projeto alcançado não for `financas-da-casa-2026`, os dois scripts param com código 1 sem escrever nada — cobre o caso de a configuração `financas` não existir na máquina.

**3. Sessão do Claude nesta pasta.** `.claude/settings.json` define a mesma variável, então qualquer comando solto também acerta.

**4. Configuração ativa da máquina = `default`.** O padrão é o Minha Lida, que é o que está em produção. Este projeto só é alcançado de propósito.

⚠️ **Os dois usam os mesmos nomes de segredo** (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID`, `WHATSAPP_VERIFY_TOKEN`). Escrever no projeto errado não daria erro — criaria uma versão nova com os valores do outro app. É a razão de existirem as travas.

### O que falta, e não pode ser feito daqui

**A pasta do Minha Lida não tem nenhuma dessas proteções.** Ela depende da configuração ativa da máquina. Peça no chat do Minha Lida:

> Criar `.claude/settings.json` com `CLOUDSDK_ACTIVE_CONFIG_NAME=default`, e a mesma trava de projeto no `publicar.mjs`.

## Segredos

O Secret Manager deste projeto está **vazio** — nada foi copiado do Minha Lida, de propósito. As chaves de WhatsApp de lá apontam para outro número e outro app; as de IA ficam separadas para dar para medir o custo de cada produto sozinho.

Os nomes que este projeto vai precisar estão no `.env.example`.

### Trava contra escrever no projeto errado

⚠️ **Os dois projetos usam os mesmos nomes de segredo** (`WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_WABA_ID`, `WHATSAPP_VERIFY_TOKEN`). Rodar o script de segredos com a configuração do Minha Lida ativa não daria erro: criaria uma versão nova de cada um com os valores deste app, e o Minha Lida passaria a responder pelo número errado.

Por isso `npm run segredos` e `npm run publicar` **conferem o projeto ativo antes de agir** e param se não for `financas-da-casa-2026`. Testado: com a configuração `default`, os dois saem com código 1 sem escrever nada.

`npm run publicar` também roda os testes antes e aborta se algum falhar.

Criar um segredo à mão (PowerShell), sem quebra de linha no fim:
```
[IO.File]::WriteAllText("$env:TEMP\s.txt", "VALOR"); gcloud secrets create NOME --data-file="$env:TEMP\s.txt"; Remove-Item "$env:TEMP\s.txt"
```

⚠️ Não use `echo "valor" | gcloud ...`: o `echo` acrescenta `\n`, o `\n` entra no segredo, a Meta devolve 401 genérico e o erro parece ser de código.

⚠️ Não leia valores de segredo por um terminal que esteja sendo gravado — rode `gcloud secrets versions access` só no seu terminal.

## Cloud Run

| | |
|---|---|
| Serviço | `financas` |
| Região | `southamerica-east1` |
| URL | https://financas-262049991504.southamerica-east1.run.app |
| Webhook | `<URL>/api/whatsapp` |
| Acesso | público (`--allow-unauthenticated`) — a Meta precisa alcançar |
| Publicado em | 19/09/2026 |

```
gcloud run deploy financas --source . --region southamerica-east1 --allow-unauthenticated
```

Os segredos entram por `--set-secrets` (já gravado na revisão; não precisa repetir a cada deploy) e `GRAPH_VERSAO` por `--set-env-vars`. O Cloud Run **não lê o `.env.local`**.

### O que sobe no deploy

`.gcloudignore` controla isso. **Sem ele, o `--source .` manda a pasta inteira** — inclusive o `.env.local` — para o bucket de origem e para dentro da imagem do container. O gcloud só gera um automático quando a pasta é repositório git, e esta não é.

A revisão 1 (19/09/2026) foi publicada antes do `.gcloudignore` existir, e por um tempo o registro aqui dizia que ela levou o `.env.local`. **Conferido em 22/09/2026: não levou.** Os 19 pacotes de origem no bucket `run-sources-financas-da-casa-2026-southamerica-east1` foram listados (nomes dos arquivos, sem abrir conteúdo) e nenhum contém `.env.local` — só o `.env.example`, cujas únicas linhas com valor são `GRAPH_VERSAO` e `MODO`, nenhuma secreta. A imagem é construída desse mesmo pacote. Nada a apagar e nenhum segredo a trocar por causa disso.

A revisão 2 em diante já sobe limpa.

### Permissões que o primeiro deploy exigiu

Projeto novo vem sem elas, e o erro parece ser de código (`PERMISSION_DENIED: Build failed`). Concedidas à conta padrão `262049991504-compute@developer.gserviceaccount.com`:

| Papel | Para quê |
|---|---|
| `roles/cloudbuild.builds.builder` | construir a imagem a partir do código |
| `roles/secretmanager.secretAccessor` | ler os segredos em tempo de execução |

### Processar antes do 200

O webhook processa a mensagem e **só depois** responde 200 à Meta. No Cloud Run
com CPU por requisição (o padrão, o mais barato), trabalho feito depois de
devolver a resposta roda estrangulado — e ler uma foto leva de 5 a 10 segundos.
A alternativa, CPU sempre alocada, cobra a instância inteira enquanto ela está
de pé. Se a Meta reenviar por demora, `mensagem_vista` descarta a repetida.

### Segredos de foto e áudio

`ANTHROPIC_API_KEY` e `GROQ_API_KEY` já estão no Secret Manager deste projeto e
entram no deploy por `--update-secrets` (`scripts/publicar.ps1`). O modelo de
leitura é configuração pública: `MODELO_LEITURA` no `.env.local`.

### Ordem das mensagens e número de instâncias

Cada mensagem do WhatsApp chega num POST separado. O servidor mantém uma **fila
por telefone** (`naFila` em `src/servidor.js`): mensagens da mesma pessoa são
tratadas na ordem de chegada. Sem isso, "vendi 3 camisetas pro Zé" e "chegou 300
do Zé" mandadas em seguida corriam em paralelo e o pagamento se perdia — o teste
`[15]` da varredura manda as duas com 50 ms de intervalo e confere.

A fila é **da instância**. O Cloud Run sobe instâncias novas sob carga; duas
mensagens da mesma pessoa podem cair em instâncias diferentes e voltar a correr
em paralelo. Para o volume atual isso não acontece na prática. Quando acontecer,
o caminho é trava por telefone no banco — mas **não** trava de sessão
(`pg_advisory_lock`): a `DATABASE_URL` passa pelo pooler do Neon em modo de
transação, que não segura trava de sessão entre comandos.

## Fly.io (migração em andamento)

Plano completo em `MIGRACAO-FLY-IO-PLANO-EXECUTIVO.md`. Resumo do que já está no repositório:

| | |
|---|---|
| Região | `gru` (São Paulo — mesma cidade do Neon, latência 10–30ms, dados no Brasil) |
| App | `zappycore` (nome em `fly.toml`; ajustar se o Fly criar outro) |
| Porta interna | 8080 (o servidor lê `process.env.PORT`) |
| Health check | `GET /saude` (existe, responde 200 sem banco) |
| Máquina | `shared-cpu-1x`, 1GB, `min_machines_running = 1` (sem cold start) |
| Segredos | `fly secrets` (equivalentes ao `--set-secrets` do Cloud Run; nunca em log) |
| Deploy | `npm run publicar:fly` (`fly deploy --remote-only`) ou push no `main` → workflow `deploy-fly.yml` (testes + SAST + aprovação no environment `production`) |

Detalhe importante da imagem: o `Dockerfile` copia também `agente/` — `src/pdv/web.js` serve o instalador e o script do Zappy Agente direto dessa pasta; sem ela o PDV devolve 404 no download do agente.

Pendências do lado do usuário antes do primeiro deploy: criar a app no Fly, gerar o `FLY_API_TOKEN`, cadastrá-lo nos secrets do GitHub e criar o environment `production` com revisão obrigatória.

## Ainda não existe

Domínio próprio, repositório git.
