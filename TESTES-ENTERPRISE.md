# Bateria de testes enterprise — matriz por risco de negócio

_Out/2026 · PROPOSTA-ESTRATEGICA-2026-10.md, seção 8._

**Ponto de partida:** 76 arquivos de teste e cerca de 2.200 verificações automatizadas (sem
banco: `npm run teste`; com banco, no esquema `teste`: `npm run teste:banco`). A bateria
abaixo **não substitui** a atual: reorganiza a cobertura por **risco** e marca o que falta.

Legenda de risco: **A** = perda de dinheiro, de dado ou vazamento (bloqueia a publicação) ·
**M** = funcionalidade errada com caminho de contorno · **B** = incômodo.
Situação: ✅ coberto por teste automático · 🟡 parcial · ⬜ falta.

## Resumo

| Domínio | Cenários | Risco A | ✅ | 🟡 | ⬜ |
|---|---|---|---|---|---|
| 1. Integridade financeira | 60 | 34 | 38 | 12 | 10 |
| 2. Multiempresa e isolamento | 50 | 36 | 24 | 10 | 16 |
| 3. Segurança, acesso e permissões | 60 | 40 | 44 | 8 | 8 |
| 4. Plano, cobrança e limites | 40 | 22 | 30 | 6 | 4 |
| 5. Fiscal | 50 | 28 | 36 | 8 | 6 |
| 6. Estoque e compras | 40 | 16 | 30 | 6 | 4 |
| 7. PDV | 40 | 20 | 32 | 4 | 4 |
| 8. CRM, vendas e crédito | 30 | 10 | 22 | 4 | 4 |
| 9. IA e WhatsApp | 30 | 8 | 24 | 4 | 2 |
| 10. Controladoria e Command Center | 30 | 14 | 18 | 4 | 8 |
| 11. Desempenho e resiliência | 20 | 6 | 6 | 4 | 10 |
| **Total** | **450** | **234** | **302** | **70** | **76** |

## Cenários por domínio

### 1. Integridade financeira (60)
| ID | Cenário | Risco | Situação | Onde |
|---|---|---|---|---|
| FIN-01..08 | Venda à vista, a prazo, parcelada, com desconto, com entrada: movimentos e caixa corretos | A | ✅ | registro, contas-banco, financeiro-banco |
| FIN-09..14 | Baixa parcial, total, em atraso, estorno de baixa | A | ✅ | contas, financeiro-banco |
| FIN-15..20 | Desfazer/corrigir lançamento: nada sobra no caixa, estoque e conta | A | ✅ | operacoes-banco, consertos-banco |
| FIN-21..26 | Competência × caixa (parcelado no mês de cada parcela) | A | ✅ | contas, relatorios |
| FIN-27..32 | DRE simples = DRE gerencial na mesma base | A | 🟡 | gestao-banco (falta a comparação direta) |
| FIN-33..38 | Contas fixas: geração única por mês, fim, reajuste | M | ✅ | recorrentes, contas-banco |
| FIN-39..44 | Cancelamento de venda com recebível de cartão e taxa | A | ✅ | pdv-banco |
| FIN-45..50 | Invariante: saldo do livro caixa = soma das baixas (em toda a base) | A | ⬜ | **falta**: verificação de invariante sobre a base inteira |
| FIN-51..56 | Arredondamento: parcelas fecham o total ao centavo | A | 🟡 | contas (falta caso com 7 e 11 parcelas) |
| FIN-57..60 | Moeda e formato BR em todas as entradas (1.234,56) | M | ✅ | numero, parser |

### 2. Multiempresa e isolamento (50)
| ID | Cenário | Risco | Situação | Onde |
|---|---|---|---|---|
| MUL-01..06 | Filial herda o plano; matriz cai do plano → filial somente leitura | A | ✅ | empresas-banco |
| MUL-07..10 | Limite de empresas por plano | M | ✅ | empresas-banco |
| MUL-11..16 | Troca de empresa só pelo titular da principal; titular de outra conta é recusado | A | ✅ | empresas-banco |
| MUL-17..30 | **Acesso direto por id** de cliente, venda, nota, orçamento, conta de OUTRA empresa (site): 404 em todos | A | 🟡 | ficha do cliente coberta; **falta varrer todas as rotas com id** |
| MUL-31..36 | WhatsApp sempre na empresa principal; filial nunca recebe mensagem de outra | A | ⬜ | **falta** |
| MUL-37..42 | Consolidado = soma das unidades (DRE, painel do grupo) | A | ✅ | gestao-banco, empresas-banco |
| MUL-43..46 | Filial não assina sozinha (/assinatura redireciona) | M | 🟡 | verificado no sandbox; **falta teste automático** |
| MUL-47..50 | Apagar dados (LGPD) da principal apaga as filiais | A | ⬜ | **falta** |

### 3. Segurança, acesso e permissões (60)
| ID | Cenário | Risco | Situação | Onde |
|---|---|---|---|---|
| SEG-01..12 | Cada cargo × cada rota (site) | A | ✅ | perfis, equipe-banco |
| SEG-13..20 | Cada cargo × cada comando (WhatsApp) | A | ✅ | perfis, equipe-banco |
| SEG-21..26 | Permissões por cargo configuráveis; gerente não escala | A | ✅ | perfis-banco |
| SEG-27..34 | Login: senha, bloqueio após 5 erros, recuperação pelo WhatsApp, mesma resposta para e-mail inexistente | A | ✅ | login-web, login |
| SEG-35..40 | Duas etapas: ligar, código repetido, desafio de uso único, expiração | A | ✅ | gestao-banco |
| SEG-41..46 | CSRF (token do formulário) e origem em todo POST | A | 🟡 | coberto nas rotas principais; **falta varredura automática de todos os POST** |
| SEG-47..50 | CSP sem script inline fora do nonce; cabeçalhos de segurança | M | ✅ | smoke, site |
| SEG-51..56 | Segredos nunca em log, erro ou resposta (tokens, certificado) | A | 🟡 | fiscal/nacional; **falta grep automático nos logs dos testes** |
| SEG-57..60 | Sessão: expira, "sair de todos", troca de senha | M | ⬜ | **falta derrubar as outras sessões ao trocar a senha** |

### 4. Plano, cobrança e limites (40)
| ID | Cenário | Risco | Situação | Onde |
|---|---|---|---|---|
| PLA-01..08 | Pagamento confirmado libera na hora; troca de plano; vencido = leitura | A | ✅ | assinatura-banco, mercado-banco |
| PLA-09..16 | Cada recurso trancado no plano certo (site e WhatsApp) | A | ✅ | planos, planos-banco |
| PLA-17..22 | Limites: pessoas, empresas, mensagens do WhatsApp, fotos, notas | M | ✅ | empresas-banco, planos-banco |
| PLA-23..28 | Sem teste grátis: conta nova somente leitura | A | ✅ | planos, empresas-banco |
| PLA-29..34 | Webhook do Asaas repetido, fora de ordem, estornado | A | 🟡 | assinatura-banco (falta fora de ordem) |
| PLA-35..40 | Códigos antigos (plus/pro/premium) migrados | M | ✅ | planos |

### 5. Fiscal (50)
| ID | Cenário | Risco | Situação | Onde |
|---|---|---|---|---|
| FIS-01..14 | NF-e, NFC-e, NFS-e: emitir, rejeitar, reenviar, cancelar, CC-e, devolução | A | ✅ | fiscal, fiscal-banco |
| FIS-15..22 | Nota automática ao vender; aviso por plano | M | ✅ | fiscal-banco |
| FIS-23..30 | NFS-e Nacional direta: DPS, assinatura, queda de rede, cancelamento | A | ✅ | nacional, nacional-banco |
| FIS-31..36 | Cota do plano; Essencial sem fiscal | M | ✅ | fiscal, planos |
| FIS-37..44 | Homologação real com certificado A1 (fora do CI) | A | ⬜ | **falta**: roteiro manual por UF (FISCAL-DIRETO.md) |
| FIS-45..50 | Pacote do contador: XMLs completos do mês | A | 🟡 | contador-banco |

### 6. Estoque e compras (40) · 7. PDV (40)
Cobertos em `estoque`, `compras`, `compras-banco`, `pdv`, `pdv-banco`, `maquininha`:
entrada pela NF-e (custo real, embalagem), venda sem estoque, inventário, caixa cego,
sangria, maquininha (aprovação, recusa, estorno, relógio), devolução e vale-troca.
**Faltam:** concorrência (duas vendas do último item ao mesmo tempo), PDV offline.

### 8. CRM, vendas e crédito (30)
Cobertos em `crm`, `crm-banco`, `propostas-banco`, `venda-guiada-banco`, `gestao-banco`
(limite de crédito, atraso, score). **Faltam:** caderneta no PDV acima do limite (teste com
caixa aberto), comissão (ainda não existe).

### 9. IA e WhatsApp (30)
Cobertos em `leitura`, `leitura-banco`, `lote`, `conversa`, `parser`, `ajuda`.
**Faltam:** limite de 50 mensagens ponta a ponta pelo webhook.

### 10. Controladoria e Command Center (30)
| ID | Cenário | Risco | Situação | Onde |
|---|---|---|---|---|
| CTL-01..08 | DRE gerencial: receita → MC → EBITDA → resultado (conta feita à mão) | A | ✅ | gestao-banco |
| CTL-09..12 | Centros de custo: padrão por categoria e por lançamento | M | 🟡 | gestao-banco (falta centro no lançamento) |
| CTL-13..16 | Drill-down: soma dos lançamentos = linha da DRE | A | 🟡 | gestao-banco (falta a igualdade para toda linha) |
| CTL-17..22 | Rentabilidade por cliente, vendedor e unidade | M | ✅ | gestao-banco |
| CTL-23..30 | Orçamento × realizado, forecast (onda 2) | M | ⬜ | **a construir** |

### 11. Desempenho e resiliência (20)
`pesado.test.mjs` e `scripts/estresse.mjs` cobrem volume de mensagens e listas grandes.
**Faltam:** 50 vendas/min no PDV, relatórios com 100 mil lançamentos, 500 contas
simultâneas, queda do banco no meio de uma venda (transação inteira ou nada).

## Próximos passos

1. Os ⬜ de risco **A** primeiro: invariante do livro caixa (FIN-45), varredura de acesso por
   id entre empresas (MUL-17), isolamento do WhatsApp (MUL-31), LGPD com filiais (MUL-47),
   varredura de CSRF (SEG-41) e segredos nos logs (SEG-51).
2. Marcar no código cada teste com o ID da matriz (`// MUL-17`) para a matriz se manter viva.
3. Os de risco A passam a bloquear a publicação (já é assim para os testes atuais).
