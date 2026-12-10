-- Executar uma vez, após schema, views, triggers e npm run db:seed.
-- Os dados são fictícios. A transação é revertida se as contas não existirem.
BEGIN;
DO $$
DECLARE
    funcionario_demo integer;
    cliente_demo integer;
    hamburguer integer;
    suco integer;
    pedido_demo integer;
BEGIN
    SELECT id INTO funcionario_demo FROM funcionario
    WHERE cargo = 'FUNCIONARIO' ORDER BY id LIMIT 1;
    IF funcionario_demo IS NULL THEN
        RAISE EXCEPTION 'Execute npm run db:seed antes dos dados de demonstração.';
    END IF;
    PERFORM set_config('app.usuario', 'carga-demonstracao', true);
    INSERT INTO cliente (nome, telefone, endereco)
    VALUES ('Ana Demonstração', '(83) 99999-0001', 'Rua Exemplo, 100')
    RETURNING id INTO cliente_demo;
    INSERT INTO produto (nome, descricao, preco, categoria)
    VALUES ('Hambúrguer artesanal', 'Pão, carne e queijo', 18.50, 'Lanches')
    RETURNING id INTO hamburguer;
    INSERT INTO produto (nome, descricao, preco, categoria)
    VALUES ('Suco de laranja', 'Copo de 300 ml', 7.00, 'Bebidas')
    RETURNING id INTO suco;
    INSERT INTO pedido (cliente_id, funcionario_id)
    VALUES (cliente_demo, funcionario_demo) RETURNING id INTO pedido_demo;
    INSERT INTO item_pedido VALUES
        (pedido_demo, hamburguer, 2, 18.50), (pedido_demo, suco, 1, 7.00);
    INSERT INTO pagamento (pedido_id, valor, forma_pagamento)
    VALUES (pedido_demo, 44.00, 'PIX');
    UPDATE pedido SET status = 'PAGO' WHERE id = pedido_demo;
    INSERT INTO pedido (cliente_id, funcionario_id)
    VALUES (cliente_demo, funcionario_demo) RETURNING id INTO pedido_demo;
    INSERT INTO item_pedido VALUES (pedido_demo, suco, 2, 7.00);
END;
$$;
COMMIT;
