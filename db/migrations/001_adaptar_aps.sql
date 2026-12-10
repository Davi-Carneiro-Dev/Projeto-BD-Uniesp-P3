-- Somente para bancos que já possuem o schema original do projeto APS.
-- Depois execute db/views.sql e db/triggers.sql.
BEGIN;
ALTER TABLE cliente ADD COLUMN IF NOT EXISTS ativo boolean NOT NULL DEFAULT true;
CREATE TABLE IF NOT EXISTS auditoria (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tabela text NOT NULL CHECK (tabela IN ('produto', 'cliente')),
    registro_id integer NOT NULL,
    operacao text NOT NULL CHECK (operacao IN ('INSERT', 'UPDATE', 'DELETE')),
    data_hora timestamptz NOT NULL DEFAULT clock_timestamp(),
    usuario_banco text NOT NULL DEFAULT current_user,
    usuario_app text,
    dados_anteriores jsonb,
    dados_novos jsonb
);
CREATE INDEX IF NOT EXISTS auditoria_data_idx ON auditoria (data_hora DESC, id DESC);
COMMIT;
