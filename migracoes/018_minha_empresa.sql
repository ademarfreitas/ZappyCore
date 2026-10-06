-- Os dados da empresa: o que vai em documento e o que o cliente precisa para
-- responder uma cobrança.
--
-- O ganho imediato não é a tela, é a mensagem: hoje a cobrança assina só com o
-- nome do negócio. Quem recebe de um número não salvo não tem como responder.
-- Com telefone e e-mail, a assinatura passa a dizer como falar com você.
--
-- Endereço é UM campo de texto, não sete. Sem CEP, sem consulta a serviço
-- externo, sem obrigar ninguém a separar logradouro de complemento. Quando
-- existir nota fiscal, aí vale quebrar — antes disso são seis campos vazios.
ALTER TABLE casa ADD COLUMN IF NOT EXISTS cnpj      text;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS endereco  text;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS telefone  text;
ALTER TABLE casa ADD COLUMN IF NOT EXISTS email     text;

-- Tamanho com folga, para a tela não precisar validar o que o banco já barra.
ALTER TABLE casa ADD CONSTRAINT casa_cnpj_tamanho     CHECK (cnpj IS NULL OR length(cnpj) <= 20)      NOT VALID;
ALTER TABLE casa ADD CONSTRAINT casa_endereco_tamanho CHECK (endereco IS NULL OR length(endereco) <= 300) NOT VALID;
ALTER TABLE casa ADD CONSTRAINT casa_telefone_tamanho CHECK (telefone IS NULL OR length(telefone) <= 30) NOT VALID;
ALTER TABLE casa ADD CONSTRAINT casa_email_tamanho    CHECK (email IS NULL OR length(email) <= 120)   NOT VALID;
