const { Router } = require('express');
const { pool, transacao } = require('./db');
const relatorios = require('./relatorios');
const { ErroHttp, texto, inteiroPositivo, precoValido, itensValidos, formasPagamento } = require('./domain');
const { senhaValida, verificarSenha } = require('./senhas');
const { registrarPedido, listarPedidos, registrarPagamento } = require('./pedidos');

const router = Router();
const cookieSessao = 'restaurante.sid';

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
});

function autorizar(cargo) {
  return (req, res, next) => {
    if (!req.session.usuario) {
      throw new ErroHttp(401, 'Entre para continuar.');
    }
    if (cargo && req.session.usuario.cargo !== cargo) {
      throw new ErroHttp(403, 'Seu perfil não tem permissão para esta operação.');
    }
    next();
  };
}

router.get('/sessao', (req, res) => {
  res.json({ usuario: req.session.usuario ?? null });
});

router.post('/login', async (req, res) => {
  const { usuario, senha } = req.body ?? {};
  const login = texto(usuario, 'o usuário', 60).toLowerCase();
  if (!senhaValida(senha)) {
    throw new ErroHttp(400, 'Informe uma senha válida.');
  }

  const { rows: [conta] } = await pool.query(
    'SELECT id, nome, cargo, senha_hash FROM funcionario WHERE usuario = $1',
    [login],
  );
  const senhaCorreta = await verificarSenha(senha, conta?.senha_hash);
  if (!conta || !senhaCorreta) {
    throw new ErroHttp(401, 'Usuário ou senha inválidos.');
  }

  await new Promise((resolve, reject) => {
    req.session.regenerate((erro) => (erro ? reject(erro) : resolve()));
  });
  req.session.usuario = { id: conta.id, nome: conta.nome, cargo: conta.cargo, usuario: login };
  res.json({ usuario: req.session.usuario });
});

router.post('/logout', (req, res, next) => {
  req.session.destroy((erro) => {
    if (erro) {
      next(erro);
      return;
    }
    res.clearCookie(cookieSessao).sendStatus(204);
  });
});

router.get('/produtos', autorizar(), async (req, res) => {
  const { rows } = await pool.query(
    'SELECT id, nome, descricao, preco, categoria FROM produto WHERE ativo ORDER BY nome, id',
  );
  res.json(rows);
});

function dadosProduto(dados = {}) {
  return [
    texto(dados.nome, 'o nome', 120),
    texto(dados.descricao, 'a descrição', 500),
    precoValido(dados.preco),
    texto(dados.categoria, 'a categoria', 80),
  ];
}

async function consultarAuditado(req, sql, parametros) {
  return transacao(async (cliente) => {
    await cliente.query("SELECT set_config('app.usuario', $1, true)", [req.session.usuario.usuario]);
    return cliente.query(sql, parametros);
  });
}

router.post('/produtos', autorizar('GERENTE'), async (req, res) => {
  const { rows: [produto] } = await consultarAuditado(req,
    `INSERT INTO produto (nome, descricao, preco, categoria)
     VALUES ($1, $2, $3, $4)
     RETURNING id, nome, descricao, preco, categoria`,
    dadosProduto(req.body ?? {}),
  );
  res.status(201).json(produto);
});

router.put('/produtos/:id', autorizar('GERENTE'), async (req, res) => {
  const id = inteiroPositivo(Number(req.params.id), 'o produto');
  const { rows: [produto] } = await consultarAuditado(req,
    `UPDATE produto SET nome = $1, descricao = $2, preco = $3, categoria = $4
     WHERE id = $5 AND ativo
     RETURNING id, nome, descricao, preco, categoria`,
    [...dadosProduto(req.body ?? {}), id],
  );
  if (!produto) {
    throw new ErroHttp(404, 'Produto ativo não encontrado.');
  }
  res.json(produto);
});

router.delete('/produtos/:id', autorizar('GERENTE'), async (req, res) => {
  const id = inteiroPositivo(Number(req.params.id), 'o produto');
  const { rowCount } = await consultarAuditado(req, 'UPDATE produto SET ativo = false WHERE id = $1 AND ativo', [id]);
  if (rowCount === 0) {
    throw new ErroHttp(404, 'Produto ativo não encontrado.');
  }
  res.sendStatus(204);
});

router.get('/clientes', autorizar('FUNCIONARIO'), async (req, res) => {
  const { rows } = await pool.query('SELECT id, nome, telefone, endereco FROM cliente WHERE ativo ORDER BY nome, id');
  res.json(rows);
});

router.post('/clientes', autorizar('FUNCIONARIO'), async (req, res) => {
  const dados = req.body ?? {};
  const { rows: [cliente] } = await consultarAuditado(req,
    `INSERT INTO cliente (nome, telefone, endereco)
     VALUES ($1, $2, $3) RETURNING id, nome, telefone, endereco`,
    [texto(dados.nome, 'o nome', 120), texto(dados.telefone, 'o telefone', 30),
      texto(dados.endereco, 'o endereço', 250)],
  );
  res.status(201).json(cliente);
});

router.put('/clientes/:id', autorizar('FUNCIONARIO'), async (req, res) => {
  const id = inteiroPositivo(Number(req.params.id), 'o cliente');
  const dados = req.body ?? {};
  const { rows: [cliente] } = await consultarAuditado(req,
    `UPDATE cliente SET nome = $1, telefone = $2, endereco = $3
     WHERE id = $4 AND ativo RETURNING id, nome, telefone, endereco`,
    [texto(dados.nome, 'o nome', 120), texto(dados.telefone, 'o telefone', 30),
      texto(dados.endereco, 'o endereço', 250), id],
  );
  if (!cliente) throw new ErroHttp(404, 'Cliente ativo não encontrado.');
  res.json(cliente);
});

router.delete('/clientes/:id', autorizar('FUNCIONARIO'), async (req, res) => {
  const id = inteiroPositivo(Number(req.params.id), 'o cliente');
  const { rowCount } = await consultarAuditado(req,
    'UPDATE cliente SET ativo = false WHERE id = $1 AND ativo', [id]);
  if (!rowCount) throw new ErroHttp(404, 'Cliente ativo não encontrado.');
  res.sendStatus(204);
});

router.get('/relatorios/fontes', autorizar('GERENTE'), (req, res) => res.json(relatorios.catalogo()));
router.post('/relatorios/consultar', autorizar('GERENTE'), async (req, res) => {
  res.json(await relatorios.consultar(req.body ?? {}));
});
router.post('/relatorios/exportar', autorizar('GERENTE'), async (req, res) => {
  const resultado = await relatorios.consultar(req.body ?? {});
  res.set('Content-Type', 'text/csv; charset=utf-8');
  res.set('Content-Disposition', 'attachment; filename="relatorio-restaurante.csv"');
  res.set('X-Resultado-Limitado', String(resultado.limitado));
  res.send(relatorios.gerarCsv(resultado));
});
router.get('/auditoria', autorizar('GERENTE'), async (req, res) => {
  const { rows } = await pool.query(
    `SELECT id, tabela, registro_id, operacao, data_hora, usuario_banco, usuario_app,
            dados_anteriores, dados_novos FROM auditoria ORDER BY data_hora DESC, id DESC LIMIT 100`);
  res.json(rows);
});

router.get('/pedidos', autorizar('FUNCIONARIO'), async (req, res) => {
  res.json(await listarPedidos());
});

router.post('/pedidos', autorizar('FUNCIONARIO'), async (req, res) => {
  const dados = req.body ?? {};
  const clienteId = inteiroPositivo(dados.clienteId, 'o cliente');
  const itens = itensValidos(dados.itens);
  res.status(201).json(await registrarPedido(clienteId, req.session.usuario.id, itens));
});

router.post('/pedidos/:id/pagamento', autorizar('FUNCIONARIO'), async (req, res) => {
  const id = inteiroPositivo(Number(req.params.id), 'o pedido');
  const forma = req.body?.formaPagamento;
  if (!formasPagamento.has(forma)) {
    throw new ErroHttp(400, 'Selecione uma forma de pagamento válida.');
  }
  res.status(201).json(await registrarPagamento(id, forma));
});

module.exports = { router, cookieSessao };
