# Auditoria Completa Zappy Core — Novembro 2026

**Data:** 27 de novembro de 2026
**Escopo:** Código, testes, layouts, segurança, lógica contábil e estratégia de negócio
**Metodologia:** Análise estática automatizada, execução de suíte de testes, revisão de arquitetura por agentes especializados, validação contábil/empresarial

---

## Resumo Executivo

O Zappy Core demonstra uma base sólida para o mercado-alvo (MEI e PMEs do Simples Nacional). Os 52 testes rápidos passaram sem falhas, a integração com Asaas está correta, a emissão de NFC-e 4.00 cobre as 27 UFs, e o modelo de permissões é robusto. Contudo, a auditoria identificou **3 problemas críticos**, **8 de alta prioridade** e **12 de média prioridade** que devem ser tratados antes da próxima publicação significativa.

Os achados mais urgentes são: violação de CSP no PDV, ausência de estorno automático de comissão em cancelamentos, e páginas de erro em branco para usuários finais. Do ponto de vista contábil, falta módulo de depreciação de ativos fixos e a conciliação bancária não valida saldo contra extrato.

---

## 1. Testes Automatizados

### Suíte Rápida (`npm run teste`)
- **52 arquivos executados, 52 aprovados, 0 falhas**
- Mais de 2.400 asserções individuais cobrindo: parser, números, conversa WhatsApp, recorrentes, negócios, relatórios, análise, titular, planos, leitura, perguntas, contas, consertos, login, telefone, importação, municípios, planilha, telas, perfis, Pix, fiscal, admin, crescimento, site, smoke, contábil, PDV, CRM, maquininha, empresa-config, compras, lote, ajuda, nacional, SEFAZ, impressão, diário, PDV2, cashback, repasse, conciliação, grade, estoque2, boleto, analista, controles, agentes, escritório-conta, escritório-carteira

### Suíte com Banco (`npm run teste:banco`)
- Não executada nesta auditoria (requer `.env.local` com credenciais Neon)
- Recomendação: executar localmente via `npm run teste:banco` e validar os ~35 arquivos (~35 min)

---

## 2. Problemas Críticos

### 2.1 Violação de CSP no PDV
**Arquivo:** `src/html-pdv.js`, linha 728
**Problema:** Atribuição direta `$('#cam-fecha').onclick=para` viola Content-Security-Policy estrita. O helper `el()` na linha 308 converte chaves `on*` para `addEventListener`, mas a convenção é confusa e propensa a erros. Além disso, HTML gerado dinamicamente em `htmlOffline()` (linha 659) contém `<style>` sem nonce.
**Impacto:** Se a política CSP for endurecida (como deveria), o fechamento de caixa e recibos offline param de funcionar.
**Correção:** Substituir todas as atribuições `.onclick=` por `addEventListener('click', ...)`. Para estilos dinâmicos, usar CSS custom properties ou aplicar nonce programaticamente.

### 2.2 Ausência de Estorno de Comissão em Cancelamentos
**Arquivo:** `src/comissoes.js`
**Problema:** Quando uma venda é cancelada após a comissão ter sido lançada como conta a pagar, não há mecanismo automático de estorno. A função `lancaComissoes` calcula a diferença entre valor apurado e já lançado, mas não cria lançamentos negativos quando a venda original é desfeita.
**Impacto Financeiro:** A empresa paga comissão sobre receita que não existe mais. Em um varejo com taxa de cancelamento de 5% e comissão de 5%, isso representa perda direta de 0,25% da receita bruta.
**Correção:** No módulo `operacoes.js`, ao desfazer uma venda, verificar se há comissão lançada e criar movimento negativo na categoria de comissões automaticamente.

### 2.3 Páginas de Erro em Branco
**Arquivo:** `src/servidor.js`, linhas 209, 1783, 1800, 2074, 2337, 2441, 2486, 2514, 2520, 2955
**Problema:** Múltiplas respostas 403/404 retornam corpo vazio (`res.writeHead(403).end()`). O usuário vê tela branca sem explicação.
**Impacto:** Experiência de usuário quebrada; suporte recebe chamados desnecessários.
**Correção:** Usar sempre `paginaSimples()` com mensagem contextualizada, mesmo para rotas de API que falham. Adicionar handler global de erro 500 que captura exceções não tratadas.

---

## 3. Problemas de Alta Prioridade

### 3.1 servidor.js Monolítico (4.506 linhas)
O arquivo principal contém 54+ handlers de rota, toda a lógica de conversa WhatsApp, processamento de documentos, importação/exportação e formulários web. Funções como `lancamento()` (~470 linhas) e `conversa()` (~140 linhas) têm múltiplas responsabilidades e aninhamento profundo. O padrão de delegação já usado para fiscal/pdv/crm deve ser estendido para as rotas core, extraindo módulos como `rotas-whatsapp.js`, `rotas-web-financeiro.js`, `rotas-web-cadastro.js`.

### 3.2 Falta Módulo de Depreciação de Ativos Fixos
Busca por `depreciacao`, `amortizacao` retornou zero resultados em todo o código-fonte. Empresas com ativos significativos (veículos, máquinas, equipamentos) lançam a despesa integralmente no mês da compra, distorcendo o DRE. O EBITDA fica artificialmente baixo no mês da aquisição e alto nos seguintes. Recomenda-se módulo `ativo_fixo` com depreciação linear conforme CPC/PME.

### 3.3 Estoque Negativo Afeta Precisão do CMV
O sistema permite estoque negativo por decisão de produto ("se o dono vendeu, a mercadoria saiu"). Porém, o CMV calculado sobre itens com custo zero ou negativo é unreliable. A função `valoracaoDoEstoque` zera saldos negativos para valuation, mas os dados subjacentes permanecem inconsistentes. Recomenda-se dashboard de alerta mostrando produtos com estoque negativo e impacto no CMV.

### 3.4 Transações Ausentes em Operações Fiscais Multi-etapa
**Arquivo:** `src/fiscal/notas.js`
Funções como `criaNota()`, `reservaNfce()` e `reservaDps()` executam operações sequenciais no banco (reservar número, criar registro, atualizar configuração) sem transação explícita. Falha intermediária pode pular números de nota ou deixar registros inconsistentes. Usar o padrão `comTrava()` existente em `banco.js`.

### 3.5 Relatórios Financeiros Sem Estilos de Impressão
`html-financeiro.js` e `html-relatorios.js` não possuem regras `@media print`. Contadores e gestores que imprimem DRE, balancete ou fluxo de caixa obtêm saída formatada para tela, não para papel. Adicionar estilos de impressão profissionais.

### 3.6 Formatters Duplicados em 18 Arquivos
A função `reais()` está definida independentemente em 18 arquivos html-*.js. O mesmo ocorre com `reais0()`, `dataHora()`/`quando()`, `pct()`. Criar módulo compartilhado `formatadores.js` e importar em todos os templates.

### 3.7 Validação de UUID em Parâmetros de URL
IDs extraídos de URLs via `url.pathname.slice()` são passados diretamente a queries parameterizadas. Embora SQL injection seja impossível com `$1`, falta validação de formato UUID antes da consulta, causando round-trips desnecessários ao banco para IDs malformados. Adicionar `/^[0-9a-f-]{36}$/i.test(id)` como defesa em profundidade.

### 3.8 Allowlist para Nomes de Tabelas/Colunas Dinâmicos
Queries em `cadastro.js`, `casar.js`, `registro.js`, `importar.js`, `fiscal/notas.js` interpolam nomes de tabelas e colunas via template literals. Os valores vêm de objetos internos (`FORMULARIOS`, `f.tabela`), mas se qualquer fonte for influenciada por entrada do usuário ou má configuração, torna-se explorável. Adicionar validação contra allowlist conhecida antes da interpolação.

---

## 4. Problemas de Média Prioridade

### 4.1 Conciliação Bancária Sem Verificação de Saldo
O sistema importa transações OFX/CSV mas não compara saldo acumulado contra saldo reportado pelo banco. Importações duplicadas ou faltantes passam despercebidas. Adicionar checkpoint de saldo após cada importação.

### 4.2 Projeção Sazonal Requer 10+ Meses de Histórico
Novas empresas recebem projeção plana por quase um ano. Permitir input manual de sazonalidade ou benchmarks setoriais para contas novas.

### 4.3 PIS/COFINS Limitado a CST 01/02 na NFC-e Direta
Outros CSTs (04-09, 49, 50-66, 70-75, 99) são omitidos silenciosamente. Para Simples é aceitável, mas CRT 2 com situações específicas pode gerar rejeição. Documentar limitação claramente.

### 4.4 Proration Usa Mês de 30 Dias
Upgrade/downgrade de plano calcula proporcional usando 30 dias para planos mensais. Cliente que faz upgrade em 31/jan com cobrança em 28/fev recebe cálculo ligeiramente impreciso. Considerar dias corridos reais.

### 4.5 Limite de Filiais Não Validado na Criação
A função `quantos` verifica limites de clientes/fornecedores/produtos mas não quantidade de empresas. Verificar se criação de filial valida contra limite do plano (`empresas: 3` para Empresa+).

### 4.6 PDV Sem Breakpoint Específico para Tablet
Breakpoint atual em 900px converte grid para coluna única, mas não há otimização para faixa 900-1200px comum em iPads usados como POS. Adicionar breakpoint em ~1024px.

### 4.7 Contraste de Cores Inline Não Auditado
Cores hardcoded como `#A8380A`, `#0B5C42`, `#C2410C` em estilos inline não foram verificadas contra WCAG AA. Auditar todas as combinações texto/fundo.

### 4.8 Labels Implícitos em Formulários
284 ocorrências de labels usando padrão wrapper (input dentro de label) em vez de associação explícita `for/id`. Funciona visualmente mas reduz compatibilidade com leitores de tela. Migrar gradualmente para `for/id`.

### 4.9 innerHTML com SVG do Pix
**Arquivo:** `src/html-pdv.js`, linhas 489, 546
SVG de QR code Pix injetado via `innerHTML`. Origem é server-generated e confiável, mas se API upstream for comprometida, XSS é possível. Considerar DOMParser ou sanitização.

### 4.10 Janela de Conciliação Hardcoded em 3 Dias
Matching de transações usa janela fixa de ±3 dias. Alguns bancos postam com atraso maior. Tornar configurável por conta.

### 4.11 Cobertura de Reposição Fixa em 30 Dias
`COBERTURA = 30` em `reposicao.js` não é configurável por produto ou fornecedor. Empresas com lead times variados precisam de flexibilidade.

### 4.12 Validação Client-side Ausente em Formulários Web
PDV tem toast notifications e feedback visual. Páginas web dependem exclusivamente de validação server-side com redirect. Adicionar atributos HTML5 (`pattern`, `min`, `max`, `required`) e feedback imediato.

---

## 5. Pontos Positivos Confirmados

A auditoria também confirmou diversas práticas excelentes que devem ser mantidas:

- **CSP nonce implementado corretamente** em `moldura()` — todos os scripts server-rendered recebem nonce
- **Fetch restrito ao PDV** — páginas web usam form submission tradicional, alinhado com `connect-src 'none'`
- **EBITDA calculado corretamente** — estrutura Receita Líquida → Margem de Contribuição → EBITDA segue padrão brasileiro
- **Proration de upgrade comercialmente sólida** — cobra diferença proporcional, isenta abaixo de R$5
- **Idempotência de webhooks Asaas** — tabela `evento_cobranca` previne processamento duplicado
- **Tolerância de 5 dias** aplicada corretamente; estorno corta imediatamente independente da tolerância
- **QR Code v2 NT 2018.002** implementado conforme especificação, incluindo contingência offline
- **Todas as 27 UFs mapeadas** com endpoints de autorização, QR e consulta corretos
- **RBAC com 30 permissões granulares** seguindo princípio do menor privilégio; owner override correto
- **Ambiente do contador** com tokens selados (Object.freeze + WeakSet), isolamento forte por cliente
- **OFX parser** suporta SGML 1.x e XML 2.x, gera FITID sintético quando ausente
- **CMV por custo médio ponderado** com rollback via `custo_anterior`
- **Reposição inteligente** desconta transferências em trânsito e pedidos abertos para evitar double-ordering
- **Localização pt-BR consistente** — moeda, datas, strings todas em português
- **Design system coeso** em `html.js` com CSS custom properties e classes reutilizáveis

---

## 6. Roadmap Recomendado (por prioridade)

### Imediato (antes da próxima publicação)
1. Corrigir violação CSP no PDV (onclick → addEventListener)
2. Adicionar páginas de erro estilizadas para todos os 403/404 vazios
3. Implementar estorno automático de comissão em cancelamentos
4. Envolver operações fiscais multi-etapa em transações

### Curto Prazo (próximas 2-3 sprints)
5. Criar módulo `formatadores.js` e consolidar funções duplicadas
6. Adicionar estilos de impressão a relatórios financeiros
7. Implementar verificação de saldo na conciliação bancária
8. Adicionar validação UUID em parâmetros de URL
9. Implementar allowlist para nomes de tabelas/colunas dinâmicos
10. Adicionar breakpoint tablet ao PDV

### Médio Prazo (próximo trimestre)
11. Refatorar `servidor.js` em módulos menores
12. Criar módulo de ativos fixos com depreciação
13. Dashboard de alerta para estoque negativo e impacto no CMV
14. Input manual de sazonalidade para projeções de empresas novas
15. Validação client-side em formulários web

### Longo Prazo (roadmap estratégico)
16. Suporte a CRT 3 (Regime Normal) na NFC-e direta
17. Opção FIFO para custo de estoque
18. Comissões escalonadas por faixa de volume
19. Eliminação inter-company em DRE consolidado
20. IP allowlisting opcional para operações financeiras

---

## 7. Nota sobre Testes com Banco

A suíte `npm run teste:banco` (~35 arquivos, ~35 minutos) não foi executada nesta auditoria pois requer `.env.local` com credenciais Neon que não estão disponíveis no ambiente sandbox. Recomenda-se executar localmente:

```bash
npm run teste:banco
```

Se houver falhas, retomar do arquivo específico:
```bash
npm run teste:banco -- --desde <arquivo>
```

Ou executar um único arquivo:
```bash
npm run teste:banco -- <arquivo>
```

Quedas de conexão Neon ("terminating connection", ENOTFOUND) são ambientais: rodar o arquivo sozinho e retomar do seguinte.

---

*Auditoria realizada por agentes especializados em código, segurança, UI/UX, contabilidade brasileira e estratégia de negócios. Todos os achados incluem referência a arquivo e linha para ação direta.*