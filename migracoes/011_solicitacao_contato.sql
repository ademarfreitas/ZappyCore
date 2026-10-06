-- Para responder a um pedido de contato é preciso o número inteiro. Só o pedido
-- de EXCLUSÃO fica com os 4 últimos dígitos: ele sobrevive à conta apagada e
-- não pode ser o jeito de o número continuar guardado.
ALTER TABLE solicitacao ADD COLUMN IF NOT EXISTS telefone text;
ALTER TABLE solicitacao ADD CONSTRAINT exclusao_sem_telefone CHECK (tipo <> 'exclusao' OR telefone IS NULL);
