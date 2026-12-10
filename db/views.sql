BEGIN;

-- Uma linha por pedido: os itens são somados antes de juntar o pagamento.
CREATE OR REPLACE VIEW vw_pedidos_resumo AS
SELECT p.id AS pedido_id, c.nome AS cliente, f.nome AS funcionario,
       p.data_hora, (p.data_hora AT TIME ZONE 'America/Sao_Paulo')::date AS data,
       p.status, coalesce(i.total, 0::numeric) AS total,
       pg.forma_pagamento, pg.data_hora AS data_pagamento
FROM pedido p
JOIN cliente c ON c.id = p.cliente_id
JOIN funcionario f ON f.id = p.funcionario_id
LEFT JOIN (
    SELECT pedido_id, sum(quantidade * preco_unitario) AS total
    FROM item_pedido GROUP BY pedido_id
) i ON i.pedido_id = p.id
LEFT JOIN pagamento pg ON pg.pedido_id = p.id;

-- Uma linha por produto de cada pedido. O preço é o registrado na venda.
CREATE OR REPLACE VIEW vw_itens_pedidos AS
SELECT p.id AS pedido_id, c.nome AS cliente, p.data_hora,
       (p.data_hora AT TIME ZONE 'America/Sao_Paulo')::date AS data,
       p.status, pr.id AS produto_id, pr.nome AS produto, pr.categoria, i.quantidade,
       i.preco_unitario, i.quantidade * i.preco_unitario AS subtotal
FROM item_pedido i
JOIN pedido p ON p.id = i.pedido_id
JOIN cliente c ON c.id = p.cliente_id
JOIN produto pr ON pr.id = i.produto_id;

-- Recebimentos reais, pela data do pagamento no fuso de São Paulo.
CREATE OR REPLACE VIEW vw_faturamento_diario AS
SELECT (data_hora AT TIME ZONE 'America/Sao_Paulo')::date AS data,
       forma_pagamento, count(*) AS pagamentos, sum(valor) AS faturamento
FROM pagamento
GROUP BY (data_hora AT TIME ZONE 'America/Sao_Paulo')::date, forma_pagamento;

COMMIT;
