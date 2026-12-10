const { pool, transacao } = require('./db');
const { ErroHttp } = require('./domain');

async function totalDoPedido(cliente, pedidoId) {
  const { rows } = await cliente.query(
    'SELECT SUM(quantidade * preco_unitario) AS total FROM item_pedido WHERE pedido_id = $1',
    [pedidoId],
  );
  return rows[0].total;
}

async function registrarPedido(clienteId, funcionarioId, itens) {
  return transacao(async (cliente) => {
    const { rows: [pedido] } = await cliente.query(
      `INSERT INTO pedido (cliente_id, funcionario_id)
       SELECT id, $2 FROM cliente WHERE id = $1 AND ativo
       FOR SHARE
       RETURNING id, status`,
      [clienteId, funcionarioId],
    );
    if (!pedido) {
      throw new ErroHttp(404, 'Cliente não encontrado.');
    }

    const { rowCount } = await cliente.query(
      `INSERT INTO item_pedido (pedido_id, produto_id, quantidade, preco_unitario)
       SELECT $1, p.id, i.quantidade, p.preco
       FROM unnest($2::integer[], $3::integer[]) AS i(produto_id, quantidade)
       JOIN produto AS p ON p.id = i.produto_id
       WHERE p.ativo
       ORDER BY p.id
       FOR SHARE OF p`,
      [pedido.id, itens.map((item) => item.produtoId), itens.map((item) => item.quantidade)],
    );
    if (rowCount !== itens.length) {
      throw new ErroHttp(400, 'Um dos produtos selecionados não está no cardápio.');
    }

    return { ...pedido, total: await totalDoPedido(cliente, pedido.id) };
  });
}

async function listarPedidos() {
  const { rows } = await pool.query(
    `SELECT p.id, p.status, p.data_hora AS "dataHora", c.nome AS cliente,
            SUM(i.quantidade * i.preco_unitario) AS total,
            json_agg(json_build_object('produto', pr.nome, 'quantidade', i.quantidade)
                     ORDER BY pr.nome, pr.id) AS itens,
            pg.forma_pagamento AS "formaPagamento"
     FROM pedido AS p
     JOIN cliente AS c ON c.id = p.cliente_id
     JOIN item_pedido AS i ON i.pedido_id = p.id
     JOIN produto AS pr ON pr.id = i.produto_id
     LEFT JOIN pagamento AS pg ON pg.pedido_id = p.id
     GROUP BY p.id, c.nome, pg.forma_pagamento
     ORDER BY p.id DESC`,
  );
  return rows;
}

async function registrarPagamento(pedidoId, forma) {
  return transacao(async (cliente) => {
    const { rows: [pedido] } = await cliente.query(
      'SELECT status FROM pedido WHERE id = $1 FOR UPDATE',
      [pedidoId],
    );
    if (!pedido) {
      throw new ErroHttp(404, 'Pedido não encontrado.');
    }
    if (pedido.status === 'PAGO') {
      throw new ErroHttp(409, 'Este pedido já foi pago.');
    }

    const total = await totalDoPedido(cliente, pedidoId);
    if (total === null) {
      throw new ErroHttp(409, 'O pedido precisa ter itens para ser pago.');
    }

    const { rows: [pagamento] } = await cliente.query(
      `INSERT INTO pagamento (pedido_id, valor, forma_pagamento)
       VALUES ($1, $2, $3)
       ON CONFLICT (pedido_id) DO NOTHING
       RETURNING id, valor, forma_pagamento AS "formaPagamento"`,
      [pedidoId, total, forma],
    );
    if (!pagamento) {
      throw new ErroHttp(409, 'Este pedido já tem um pagamento registrado.');
    }

    await cliente.query("UPDATE pedido SET status = 'PAGO' WHERE id = $1", [pedidoId]);
    return { ...pagamento, pedidoId, status: 'PAGO' };
  });
}

module.exports = { registrarPedido, listarPedidos, registrarPagamento };
