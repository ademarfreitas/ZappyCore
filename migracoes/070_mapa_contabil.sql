-- Mapa de contas contábil (contabil/mapa.js): cada categoria do Zappy cai
-- numa conta do plano referencial simples, e o contador pode trocar o código
-- e o nome da conta para os do plano dele. Aqui fica SÓ o que foi trocado: o
-- padrão vive no código, e empresa sem linha nenhuma usa o padrão inteiro.
--
-- Só cria uma tabela nova (vazia): não muda nenhum dado existente. Idempotente.

CREATE TABLE IF NOT EXISTS mapa_contabil (
  casa_id        uuid NOT NULL REFERENCES casa (id) ON DELETE CASCADE,
  -- a categoria (venda, mercadoria, estrutura…) ou a contrapartida (caixa, clientes, fornecedores, contas_pagar)
  chave          text NOT NULL CHECK (chave ~ '^[a-z_]{2,40}$'),
  conta          text NOT NULL CHECK (conta ~ '^[0-9A-Za-z.\-]{1,30}$'),
  nome           text NOT NULL CHECK (length(nome) BETWEEN 1 AND 120),
  -- quem trocou: o dono (pessoa) ou o contador (pelo link)
  atualizado_por text CHECK (atualizado_por IS NULL OR length(atualizado_por) <= 60),
  atualizado_em  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (casa_id, chave)
);
