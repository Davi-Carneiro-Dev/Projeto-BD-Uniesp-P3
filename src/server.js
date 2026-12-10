const express = require('express');
const session = require('express-session');
const { once } = require('node:events');
const path = require('node:path');
const { pool } = require('./db');
const { ErroHttp } = require('./domain');
const { router, cookieSessao } = require('./routes');

const app = express();
const host = process.env.HOST ?? '127.0.0.1';
const port = Number(process.env.PORT ?? 3000);
const segredo = process.env.SESSION_SECRET;
const producao = process.env.NODE_ENV === 'production';

if (!segredo || segredo.length < 32) {
  console.error('Defina SESSION_SECRET com pelo menos 32 caracteres no .env.');
  process.exit(1);
}

app.disable('x-powered-by');
if (producao) {
  app.set('trust proxy', 1);
}
app.use('/api', express.json({ limit: '100kb' }), session({
  name: cookieSessao,
  secret: segredo,
  resave: false,
  saveUninitialized: false,
  cookie: { httpOnly: true, secure: producao, sameSite: 'strict', maxAge: 8 * 60 * 60 * 1000 },
}), router);
app.use('/api', (req, res) => res.status(404).json({ erro: 'Rota não encontrada.' }));

app.use(express.static(path.join(__dirname, '..', 'public')));

app.use((erro, req, res, next) => {
  if (res.headersSent) {
    return next(erro);
  }
  if (erro instanceof ErroHttp) {
    return res.status(erro.status).json({ erro: erro.message });
  }
  if (erro.type === 'entity.parse.failed') {
    return res.status(400).json({ erro: 'O corpo da requisição deve ser um JSON válido.' });
  }
  if (erro.type === 'entity.too.large') {
    return res.status(413).json({ erro: 'A requisição é muito grande.' });
  }
  if (['23503', '23505'].includes(erro.code)) {
    return res.status(409).json({ erro: 'A operação conflita com registros existentes.' });
  }
  if (['23514', '23502'].includes(erro.code)) {
    return res.status(400).json({ erro: 'Os dados não atendem às regras do banco.' });
  }
  console.error(erro);
  res.status(500).json({ erro: 'Não foi possível concluir a operação.' });
});

async function iniciar() {
  await pool.query('SELECT 1');
  const server = app.listen(port, host);
  await once(server, 'listening');
  console.log(`Sistema de Restaurante em http://${host}:${server.address().port}`);
}

iniciar().catch(async (erro) => {
  console.error('Não foi possível iniciar o servidor:', erro.message);
  await pool.end();
  process.exitCode = 1;
});
