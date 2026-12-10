BEGIN;

CREATE OR REPLACE FUNCTION registrar_auditoria()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
    -- UPDATE sem mudança efetiva não gera ruído na auditoria.
    IF TG_OP = 'UPDATE' AND NEW IS NOT DISTINCT FROM OLD THEN
        RETURN NEW;
    END IF;

    INSERT INTO auditoria
        (tabela, registro_id, operacao, usuario_app, dados_anteriores, dados_novos)
    VALUES
        (TG_TABLE_NAME,
         CASE WHEN TG_OP = 'DELETE' THEN OLD.id ELSE NEW.id END,
         TG_OP, nullif(current_setting('app.usuario', true), ''),
         CASE WHEN TG_OP <> 'INSERT' THEN to_jsonb(OLD) END,
         CASE WHEN TG_OP <> 'DELETE' THEN to_jsonb(NEW) END);

    IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_auditar_produto ON produto;
CREATE TRIGGER trg_auditar_produto
AFTER INSERT OR UPDATE OR DELETE ON produto
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();

DROP TRIGGER IF EXISTS trg_auditar_cliente ON cliente;
CREATE TRIGGER trg_auditar_cliente
AFTER INSERT OR UPDATE OR DELETE ON cliente
FOR EACH ROW EXECUTE FUNCTION registrar_auditoria();

COMMIT;
