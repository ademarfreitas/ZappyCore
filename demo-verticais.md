# Demo Verticais — Datasets para /demo

**Data:** 27 de novembro de 2026
**Objetivo:** Três ambientes de demonstração realistas que mostram o Zappy Core em ação para os verticais-alvo

---

## Como integrar ao demo.js existente

O `semeiaDemo(hoje)` atual cria uma empresa genérica ("Empório Vila Nova"). A proposta é adicionar um parâmetro `vertical` que seleciona o dataset:

```javascript
export async function semeiaDemo(hoje, vertical = 'emporio') { ... }
```

A rota `/demo` aceita `?v=petshop`, `?v=oficina`, `?v=distribuidora`. Sem parâmetro, usa o emporio atual (backward compatible).

Cada vertical abaixo segue exatamente a mesma estrutura do código existente: arrays `PRODUTOS`, `FIEIS`, `EMPRESAS`, frases de venda/gasto no formato do parser, e configuração de CRM/funil/etiquetas.

---

## 1. PET SHOP AMIGO FIEL 🐾

**Negócio:** Pet Shop Amigo Fiel
**Tipo:** produto + serviço (banho e tosa)
**Endereço:** Rua dos Pets, 45 - Jardim Esperança, Belo Horizonte
**Dono:** Lucas Ferreira
**Diferencial demo:** Mostra PDV com serviços + produtos, CRM com lembrete de vacinação/aniversário pet, estoque com validade

### PRODUTOS
```javascript
const PRODUTOS_PETSHOP = [
  // [nome, preço, custo, estoque inicial, mínimo, categoria, código de barras, plural]
  ['Ração Premium Cães 15kg', 189.90, 112.00, 40, 8, 'Ração', '7891234567890', 'rações premium'],
  ['Ração Gatos Adultos 10kg', 149.90, 85.00, 35, 6, 'Ração', '7891234567891', 'rações gatos'],
  ['Antipulgas Frontline', 89.90, 42.00, 25, 5, 'Saúde', '7891234567892', 'antipulgas'],
  ['Shampoo Neutro Pet', 34.90, 12.50, 50, 10, 'Higiene', '7891234567893', 'shampoos neutros'],
  ['Brinquedo Mordedor', 29.90, 11.00, 60, 12, 'Acessórios', '7891234567894', 'brinquedos mordedores'],
  ['Coleira Ajustável', 45.90, 18.00, 30, 6, 'Acessórios', '7891234567895', 'coleiras ajustáveis'],
  ['Petisco Natural', 19.90, 7.50, 80, 15, 'Petiscos', '7891234567896', 'petiscos naturais'],
  ['Areia Sanitária Gatos 4kg', 32.90, 14.00, 45, 10, 'Higiene', '7891234567897', 'areias sanitárias'],
];
```

### SERVIÇOS (vendidos como produtos com estoque 0, custo 0)
```javascript
const SERVICOS_PETSHOP = [
  ['Banho Pequeno', 45.00, 0, 0, 0, 'Serviço', null, 'banhos pequenos'],
  ['Banho Grande', 65.00, 0, 0, 0, 'Serviço', null, 'banhos grandes'],
  ['Tosa Higiênica', 35.00, 0, 0, 0, 'Serviço', null, 'tosas higiênicas'],
  ['Tosa Completa', 89.00, 0, 0, 0, 'Serviço', null, 'tosas completas'],
  ['Hidratação', 40.00, 0, 0, 0, 'Serviço', null, 'hidratações'],
];
```

### CLIENTES FIÉIS (com pets!)
```javascript
const FIEIS_PETSHOP = [
  // [nome, produto/serviço, quantidade, a cada N dias, última compra, observação CRM]
  ['Patrícia Mendes', 'Banho Pequeno', 1, 14, 3, 'cachorro: Mel (SRD)'],
  ['Roberto Silva', 'Ração Premium Cães 15kg', 1, 30, 12, 'cachorro: Thor (Labrador)'],
  ['Camila Santos', 'Tosa Completa', 1, 45, 50, 'gato: Luna (Persa) — SUMINDO, reconquistar!'],
  ['Fernando Lima', 'Antipulgas Frontline', 1, 30, 8, 'cachorro: Rex (Pastor Alemão)'],
  ['Amanda Costa', 'Banho Grande', 1, 21, 5, 'cachorro: Bella (Golden)'],
  ['Diego Oliveira', 'Ração Gatos Adultos 10kg', 1, 25, 40, 'gato: Simba — SUMINDO também'],
];
```

### EMPRESAS (clínicas veterinárias que compram insumos)
```javascript
const EMPRESAS_PETSHOP = [
  ['Clínica Vet Vida', 890, 30],
  ['Pet Hotel Recanto', 1200, 15],
];
```

### DESPESAS TÍPICAS
```javascript
const DESPESAS_PETSHOP = [
  [25, 'paguei 3200 de aluguel'],
  [22, 'paguei 2800 de salário da banhista'],
  [20, 'paguei 1800 de salário do tosador'],
  [18, 'paguei 520 de luz'],
  [15, 'paguei 189 de internet'],
  [12, 'paguei 4500 de ração para Distribuidora PetBrasil'],
  [10, 'paguei 890 de produtos de higiene para CleanPet'],
  [8, 'paguei 350 de marketing no Instagram'],
  [5, 'paguei 280 de água'],
];
```

### FUNIL DE VENDAS
```javascript
// Oportunidades típicas de pet shop
[
  { titulo: 'Plano mensal de banho - Condomínio Solar', valor: 2400, etapa: 'negociacao', origem: 'indicacao' },
  { titulo: 'Festa de aniversário canina - 20 convidados', valor: 1800, etapa: 'qualificado', origem: 'instagram' },
  { titulo: 'Parceria com clínica veterinária', valor: 3600, etapa: 'orcamento', origem: 'balcao' },
  { titulo: 'Fornecedor de ração premium exclusiva', valor: null, etapa: 'perdido', motivo: 'preco' },
];
```

### ETIQUETAS E CRM
```javascript
// Etiquetas: 'cachorro-pequeno', 'cachorro-grande', 'gato', 'cliente-vip', 'aniversario-pet'
// Aniversários de pets cadastrados como observação no cliente
// Campanha automática: "Seu pet faz aniversário este mês! Ganhe 10% de desconto no banho"
```

### FRASES DE VENDA EXEMPLO (para o parser)
```
"vendi 1 ração premium cães 15kg pra Patrícia Mendes no pix a 189,90 cada"
"vendi 1 banho pequeno pra Patrícia Mendes no cartão a 45,00"
"vendi 2 antipulgas frontline no débito a 89,90 cada"
"vendi 1 tosa completa pra Camila Santos no pix a 89,00"
"vendi 3 brinquedos mordedores no dinheiro a 29,90 cada"
```

---

## 2. OFICINA MECÂNICA TORQUE 🔧

**Negócio:** Oficina Mecânica Torque
**Tipo:** serviço + peças
**Endereço:** Av. Industrial, 880 - Distrito Industrial, Curitiba
**Dono:** Marcos Andrade
**Diferencial demo:** Serviços com mão de obra + peças separadas, controle de ordens de serviço via WhatsApp, estoque de peças com reposição automática

### PRODUTOS (peças)
```javascript
const PRODUTOS_OFICINA = [
  ['Óleo Motor 5W30 1L', 42.90, 22.00, 80, 15, 'Lubrificantes', '7892345678901', 'óleos motor'],
  ['Filtro de Óleo', 28.90, 11.00, 60, 12, 'Filtros', '7892345678902', 'filtros de óleo'],
  ['Filtro de Ar', 35.90, 14.00, 40, 8, 'Filtros', '7892345678903', 'filtros de ar'],
  ['Pastilha de Freio Dianteira', 129.90, 55.00, 20, 4, 'Freios', '7892345678904', 'pastilhas de freio'],
  ['Amortecedor Dianteiro', 289.90, 145.00, 12, 3, 'Suspensão', '7892345678905', 'amortecedores dianteiros'],
  ['Correia Dentada', 89.90, 38.00, 15, 3, 'Motor', '7892345678906', 'correias dentadas'],
  ['Vela de Ignição', 24.90, 9.00, 48, 10, 'Ignição', '7892345678907', 'velas de ignição'],
  ['Fluido de Freio 500ml', 32.90, 13.00, 30, 6, 'Lubrificantes', '7892345678908', 'fluidos de freio'],
];
```

### SERVIÇOS
```javascript
const SERVICOS_OFICINA = [
  ['Troca de Óleo', 50.00, 0, 0, 0, 'Serviço', null, 'trocas de óleo'],
  ['Revisão Completa', 250.00, 0, 0, 0, 'Serviço', null, 'revisões completas'],
  ['Alinhamento', 80.00, 0, 0, 0, 'Serviço', null, 'alinhamentos'],
  ['Balanceamento', 60.00, 0, 0, 0, 'Serviço', null, 'balanceamentos'],
  ['Freios (mão de obra)', 120.00, 0, 0, 0, 'Serviço', null, 'serviços de freio'],
  ['Suspensão (mão de obra)', 180.00, 0, 0, 0, 'Serviço', null, 'serviços de suspensão'],
  ['Diagnóstico Computadorizado', 100.00, 0, 0, 0, 'Serviço', null, 'diagnósticos'],
];
```

### CLIENTES FIÉIS
```javascript
const FIEIS_OFICINA = [
  ['Ricardo Gomes', 'Troca de Óleo', 1, 90, 15, 'carro: Civic 2019'],
  ['Ana Paula Torres', 'Revisão Completa', 1, 180, 85, 'carro: Corolla 2020 — SUMINDO'],
  ['Carlos Eduardo', 'Alinhamento', 1, 120, 25, 'carro: HB20 2021'],
  ['Mariana Freitas', 'Freios (mão de obra)', 1, 365, 200, 'carro: Onix 2018 — PERDIDO, reconquistar!'],
  ['João Pedro Alves', 'Troca de Óleo', 1, 90, 45, 'carro: Compass 2022'],
  ['Luciana Barbosa', 'Diagnóstico Computadorizado', 1, 60, 10, 'carro: Polo 2023'],
];
```

### EMPRESAS (frotas)
```javascript
const EMPRESAS_OFICINA = [
  ['Transportadora Rápida Sul', 3500, 30],   // frota de 12 veículos
  ['Locadora CityCar', 2800, 15],            // frota de 8 veículos
  ['Prefeitura Municipal (frota)', 4200, 30], // contrato público
];
```

### DESPESAS TÍPICAS
```javascript
const DESPESAS_OFICINA = [
  [25, 'paguei 4500 de aluguel do galpão'],
  [22, 'paguei 3800 de salário do mecânico chefe'],
  [20, 'paguei 3200 de salário do auxiliar'],
  [18, 'paguei 780 de luz (trifásico)'],
  [15, 'paguei 250 de internet'],
  [12, 'paguei 6800 de peças para AutoPeças Brasil'],
  [10, 'paguei 3200 de lubrificantes para LubMax Distribuidora'],
  [8, 'paguei 450 de marketing local'],
  [5, 'paguei 1200 de equipamento (scanner automotivo)'],
  [3, 'paguei 380 de água'],
];
```

### FUNIL DE VENDAS
```javascript
[
  { titulo: 'Contrato de manutenção frota Transportadora', valor: 42000, etapa: 'negociacao', origem: 'indicacao' },
  { titulo: 'Revisão de 40k km - Honda CR-V', valor: 1800, etapa: 'orcamento', origem: 'whatsapp' },
  { titulo: 'Kit embreagem + mão de obra - Fiat Toro', valor: 2400, etapa: 'qualificado', origem: 'google' },
  { titulo: 'Parceria com seguradora Allianz', valor: null, etapa: 'contato', origem: 'balcao' },
  { titulo: 'Frota da construtora Odebrecht', valor: 85000, etapa: 'perdido', motivo: 'concorrente' },
];
```

### FRASES DE VENDA EXEMPLO
```
"vendi 1 troca de óleo mais 1 óleo motor 5w30 1l mais 1 filtro de óleo pra Ricardo Gomes no cartão a 121,70"
"vendi 1 revisão completa pra Ana Paula Torres no pix a 250,00"
"vendi 2 pastilhas de freio dianteira mais 1 freios mão de obra no débito a 379,80"
"vendi 1 diagnóstico computadorizado pra Luciana Barbosa no pix a 100,00"
"vendi 4 velas de ignição no dinheiro a 24,90 cada"
```

---

## 3. DISTRIBUIDORA ALIMENTOS DO VALE 📦

**Negócio:** Distribuidora Alimentos do Vale
**Tipo:** produto (atacado/distribuição B2B)
**Endereço:** Rodovia BR-101, Km 42 - Galpão 7 - Joinville
**Dono:** Roberto Nascimento
**Diferencial demo:** Vendas B2B a prazo, multiempresa (matriz + filial), pedidos de compra, estoque alto volume, CRM com gestão de carteira de representantes

### PRODUTOS
```javascript
const PRODUTOS_DISTRIBUIDORA = [
  ['Arroz Tipo 1 5kg', 24.90, 17.80, 500, 100, 'Grãos', '7893456789012', 'arrozes tipo 1'],
  ['Feijão Carioca 1kg', 8.90, 5.20, 800, 200, 'Grãos', '7893456789013', 'feijões carioca'],
  ['Macarrão Espaguete 500g', 4.90, 2.80, 1200, 300, 'Massas', '7893456789014', 'macarrões espaguete'],
  ['Óleo de Soja 900ml', 6.90, 4.10, 600, 150, 'Óleos', '7893456789015', 'óleos de soja'],
  ['Farinha de Trigo 1kg', 5.90, 3.20, 400, 100, 'Farinhas', '7893456789016', 'farinhas de trigo'],
  ['Açúcar Cristal 1kg', 4.90, 2.90, 700, 150, 'Açúcar', '7893456789017', 'açúcares cristal'],
  ['Café Torrado 500g', 14.90, 8.50, 300, 60, 'Café', '7893456789018', 'cafés torrados'],
  ['Leite UHT 1L', 4.50, 3.10, 1000, 250, 'Laticínios', '7893456789019', 'leites UHT'],
];
```

### CLIENTES FIÉIS (mercados e padarias)
```javascript
const FIEIS_DISTRIBUIDORA = [
  ['Mercado São José', 'Arroz Tipo 1 5kg', 20, 7, 2, 'pagamento: boleto 30 dias'],
  ['Padaria Pão Quente', 'Farinha de Trigo 1kg', 50, 3, 1, 'pagamento: boleto 15 dias'],
  ['Supermercado Bom Preço', 'Leite UHT 1L', 100, 7, 5, 'pagamento: boleto 30 dias'],
  ['Minimercado da Esquina', 'Feijão Carioca 1kg', 30, 14, 45, 'SUMINDO — último pedido há 45 dias!'],
  ['Empório Natural Vida', 'Café Torrado 500g', 15, 14, 8, 'pagamento: Pix'],
  ['Restaurante Sabor Caseiro', 'Óleo de Soja 900ml', 24, 7, 3, 'pagamento: boleto 30 dias'],
];
```

### EMPRESAS (grandes contas)
```javascript
const EMPRESAS_DISTRIBUIDORA = [
  ['Rede SuperMais (8 lojas)', 18500, 15],
  ['Grupo Alimentar Sul (5 lojas)', 12800, 15],
  ['Hospital Regional Joinville', 8900, 30],
];
```

### DESPESAS TÍPICAS
```javascript
const DESPESAS_DISTRIBUIDORA = [
  [25, 'paguei 8500 de aluguel do galpão'],
  [22, 'paguei 4200 de salário do gerente'],
  [20, 'paguei 3600 de salário do estoquista'],
  [18, 'paguei 3200 de salário do representante comercial'],
  [15, 'paguei 1200 de luz (galpão refrigerado)'],
  [12, 'paguei 890 de internet + telefone'],
  [10, 'paguei 45000 de mercadoria para Moagem Santa Catarina'],
  [8, 'paguei 32000 de mercadoria para Cooperativa Agrícola Vale'],
  [5, 'paguei 2800 de frete para Transportadora Transul'],
  [3, 'paguei 1500 de combustível (entregas próprias)'],
  [1, 'paguei 680 de seguro do galpão'],
];
```

### MULTIEMPRESA
```javascript
// Matriz: Distribuidora Alimentos do Vale (Joinville)
// Filial 1: Alimentos do Vale Norte (Blumenau) — mesmo plano, dados separados
// A demo mostra o painel consolidado com as duas empresas
```

### FUNIL DE VENDAS
```javascript
[
  { titulo: 'Contrato anual Rede SuperMais', valor: 222000, etapa: 'negociacao', origem: 'indicacao' },
  { titulo: 'Novo mercado em São Francisco do Sul', valor: 8500, etapa: 'orcamento', origem: 'prospeccao' },
  { titulo: 'Fornecimento merenda escolar municipal', valor: 45000, etapa: 'qualificado', origem: 'licitacao' },
  { titulo: 'Parceria com rede de hotéis Accor', valor: 15000, etapa: 'contato', origem: 'google' },
  { titulo: 'Distribuição exclusiva marca própria', valor: null, etapa: 'perdido', motivo: 'concorrente' },
];
```

### REPRESENTANTES COMERCIAIS (comissões)
```javascript
// 3 representantes com metas e comissões diferentes:
// - André Souza: região Joinville, comissão 3% sobre receita recebida
// - Carla Mendes: região Blumenau, comissão 4% sobre margem
// - Pedro Henrique: região Florianópolis, comissão 3,5% sobre receita
```

### FRASES DE VENDA EXEMPLO
```
"vendi 20 arrozes tipo 1 5kg pro Mercado São José pra pagar dia 27"
"vendi 50 farinhas de trigo 1kg pra Padaria Pão Quente no boleto a 5,90 cada"
"vendi 100 leites uht 1l pro Supermercado Bom Preço pra pagar dia 28"
"vendi 24 óleos de soja 900ml pro Restaurante Sabor Caseiro no pix a 6,90 cada"
"vendi 15 cafés torrados 500g pro Empório Natural Vida no pix a 14,90 cada"
```

---

## Integração Técnica

### Modificações necessárias em demo.js

1. Adicionar constante `VERTICAIS` com metadata de cada vertical:
```javascript
const VERTICAIS = {
  emporio: { nome: 'Empório Vila Nova', tipo: 'produto', cidade: 'Uberlândia' },
  petshop: { nome: 'Pet Shop Amigo Fiel', tipo: 'produto', cidade: 'Belo Horizonte' },
  oficina: { nome: 'Oficina Mecânica Torque', tipo: 'servico', cidade: 'Curitiba' },
  distribuidora: { nome: 'Distribuidora Alimentos do Vale', tipo: 'produto', cidade: 'Joinville' },
};
```

2. Modificar `semeiaDemo(hoje, vertical = 'emporio')` para selecionar o dataset correto

3. Modificar a rota `/demo` em `servidor.js` para aceitar `?v=` e passar para `demoPronta()`

4. Adicionar página de seleção de vertical em `/demo` quando acessado sem `?v=`:
```html
<h2>Escolha a demonstração</h2>
<a href="/demo?v=emporio">🛒 Empório / Mercearia</a>
<a href="/demo?v=petshop">🐾 Pet Shop</a>
<a href="/demo?v=oficina">🔧 Oficina Mecânica</a>
<a href="/demo?v=distribuidora">📦 Distribuidora / Atacado</a>
```

### Cache e performance
Cada vertical gera sua própria demo diária. Com 4 verticais, são 4 montagens/dia (~2 min cada). A montagem é paralelizável entre verticais. O visitante vê a demo pronta mais recente enquanto a nova é montada.

### Testes
Adicionar teste em `testes/demo.test.mjs` que valida cada vertical:
- Todos os produtos criados corretamente
- Vendas geram movimentos válidos
- CRM tem clientes nos segmentos esperados (fiel, sumindo, perdido)
- Funil tem oportunidades em etapas variadas
- Despesas cobrem categorias típicas do vertical