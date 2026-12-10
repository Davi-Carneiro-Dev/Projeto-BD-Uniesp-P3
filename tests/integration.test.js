const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { spawn } = require('node:child_process');
const net = require('node:net');
const { Client } = require('pg');
const { gerarHash } = require('../src/senhas');

test('integração PostgreSQL + HTTP: CRUD, views, triggers, permissões e CSV', { timeout: 90000 }, async (t) => {
  const database = process.env.PGDATABASE ?? '';
  assert.match(database, /^bd2_test_/, 'Use um banco de testes separado com nome iniciado por bd2_test_.');
  const schema = `teste_${Date.now()}`;
  const cliente = new Client();
  await cliente.connect();
  let server;
  let saidaServidor = '';
  try {
    await cliente.query(`CREATE SCHEMA ${schema}`);
    await cliente.query(`SET search_path TO ${schema}`);
    for (const arquivo of ['schema.sql', 'views.sql', 'triggers.sql']) {
      await cliente.query(await fs.readFile(path.join(__dirname, '..', 'db', arquivo), 'utf8'));
    }
    // Verifica também a reaplicação da migração sobre a estrutura atual.
    await cliente.query(await fs.readFile(path.join(__dirname, '..', 'db/migrations/001_adaptar_aps.sql'), 'utf8'));
    await cliente.query(await fs.readFile(path.join(__dirname, '..', 'db/triggers.sql'), 'utf8'));
    const senha = 'Senha-sintetica-integracao';
    const hash = await gerarHash(senha);
    await cliente.query(`INSERT INTO funcionario (usuario,nome,senha_hash,cargo) VALUES
      ('gerente','Gerente teste',$1,'GERENTE'),('funcionario','Funcionário teste',$1,'FUNCIONARIO')`, [hash]);
    const reserva = net.createServer();
    await new Promise((resolve) => reserva.listen(0, '127.0.0.1', resolve));
    const porta = reserva.address().port;
    await new Promise((resolve) => reserva.close(resolve));
    server = spawn(process.execPath, ['src/server.js'], { cwd: path.join(__dirname, '..'),
      env: { ...process.env, HOST: '127.0.0.1', PORT: String(porta), NODE_ENV: 'test',
        PGOPTIONS: `-c search_path=${schema}`, SESSION_SECRET: 'segredo-apenas-para-testes-com-32-caracteres' },
      stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true });
    server.stdout.on('data', (dados) => { saidaServidor += dados.toString(); });
    server.stderr.on('data', (dados) => { saidaServidor += dados.toString(); });
    const base = `http://127.0.0.1:${porta}`;
    let pronto = false;
    for (let tentativa = 0; tentativa < 100; tentativa++) {
      try { if ((await fetch(base + '/api/sessao')).ok) { pronto = true; break; } } catch {}
      if (server.exitCode != null) break;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    assert.ok(pronto, saidaServidor);
    async function requisicao(caminho, metodo = 'GET', dados, cookie) {
      return fetch(base + '/api' + caminho, { method: metodo,
        headers: { ...(dados === undefined ? {} : { 'Content-Type': 'application/json' }), ...(cookie ? { Cookie: cookie } : {}) },
        body: dados === undefined ? undefined : JSON.stringify(dados) });
    }
    async function login(usuario) {
      const res = await requisicao('/login', 'POST', { usuario, senha });
      assert.equal(res.status, 200);
      return res.headers.get('set-cookie').split(';')[0];
    }
    const gerente = await login('gerente');
    const funcionario = await login('funcionario');
    const produto = { nome: 'Hambúrguer teste', descricao: 'Teste', categoria: 'Lanches', preco: '18.50' };
    let produtoId;
    let clienteId;
    let pedidoId;

    await t.test('protege relatórios, auditoria e operações por perfil', async () => {
      assert.equal((await requisicao('/auditoria')).status, 401);
      assert.equal((await requisicao('/relatorios/fontes', 'GET', undefined, funcionario)).status, 403);
      assert.equal((await requisicao('/relatorios/consultar', 'POST', {}, funcionario)).status, 403);
      assert.equal((await requisicao('/relatorios/exportar', 'POST', {}, funcionario)).status, 403);
      assert.equal((await requisicao('/produtos', 'POST', produto, funcionario)).status, 403);
    });

    await t.test('CRUD e auditoria identificam usuários da aplicação', async () => {
      let res = await requisicao('/produtos', 'POST', produto, gerente);
      assert.equal(res.status, 201); produtoId = (await res.json()).id;
      res = await requisicao('/clientes', 'POST', { nome: 'Ana teste', telefone: '830000', endereco: 'Rua teste' }, funcionario);
      assert.equal(res.status, 201); clienteId = (await res.json()).id;
      res = await requisicao('/clientes/' + clienteId, 'PUT', { nome: 'Ana atualizada', telefone: '831111', endereco: 'Rua teste' }, funcionario);
      assert.equal(res.status, 200);
      const { rows } = await cliente.query('SELECT tabela, operacao, usuario_app FROM auditoria ORDER BY id');
      assert.deepEqual(rows.map((r) => r.usuario_app), ['gerente', 'funcionario', 'funcionario']);
      assert.equal(rows[2].operacao, 'UPDATE');
    });

    await t.test('views somam vários itens sem duplicar recebimentos', async () => {
      const resProduto = await requisicao('/produtos', 'POST', { ...produto, nome: 'Suco teste', preco: '7.00' }, gerente);
      const suco = (await resProduto.json()).id;
      let res = await requisicao('/pedidos', 'POST', { clienteId, itens: [
        { produtoId, quantidade: 2 }, { produtoId: suco, quantidade: 1 }] }, funcionario);
      assert.equal(res.status, 201, await res.clone().text());
      const pedido = await res.json(); pedidoId = pedido.id;
      assert.equal(pedido.total, '44.00');
      assert.equal((await cliente.query('SELECT * FROM vw_faturamento_diario')).rowCount, 0);
      res = await requisicao(`/pedidos/${pedidoId}/pagamento`, 'POST', { formaPagamento: 'PIX' }, funcionario);
      assert.equal(res.status, 201);
      const resumo = (await cliente.query('SELECT * FROM vw_pedidos_resumo')).rows;
      assert.equal(resumo.length, 1); assert.equal(resumo[0].total, '44.00');
      const faturamento = (await cliente.query('SELECT * FROM vw_faturamento_diario')).rows;
      assert.equal(faturamento[0].faturamento, '44.00'); assert.equal(faturamento[0].pagamentos, '1');
      assert.equal((await cliente.query('SELECT * FROM vw_itens_pedidos')).rowCount, 2);
      assert.equal((await requisicao(`/pedidos/${pedidoId}/pagamento`, 'POST', { formaPagamento: 'PIX' }, funcionario)).status, 409);
      await requisicao('/produtos/' + produtoId, 'PUT', { ...produto, preco: '25.00' }, gerente);
      assert.equal((await cliente.query('SELECT total FROM vw_pedidos_resumo')).rows[0].total, '44.00');
    });

    await t.test('consulta personalizada, datas, limites e CSV usam as views', async () => {
      const dados = { fonte: 'pedidos', campos: ['cliente', 'total'], filtros: { status: 'PAGO', busca: 'atualizada' }, ordenar: 'total', direcao: 'DESC' };
      let res = await requisicao('/relatorios/consultar', 'POST', dados, gerente);
      assert.equal(res.status, 200);
      const resultado = await res.json();
      assert.deepEqual(Object.keys(resultado.linhas[0]), ['cliente', 'total']);
      assert.equal(resultado.linhas[0].total, '44.00');
      res = await requisicao('/relatorios/exportar', 'POST', dados, gerente);
      assert.match(res.headers.get('content-type'), /text\/csv/);
      assert.match(await res.text(), /"Ana atualizada";"44,00"/);
      for (const fonte of ['itens', 'faturamento']) {
        res = await requisicao('/relatorios/consultar', 'POST', { fonte, campos: ['data'] }, gerente);
        assert.equal(res.status, 200);
        assert.match((await res.json()).linhas[0].data, /^\d{4}-\d{2}-\d{2}$/);
      }
      res = await requisicao('/relatorios/consultar', 'POST', { fonte: 'itens', campos: ['produto'], limite: 1 }, gerente);
      const limitado = await res.json(); assert.equal(limitado.linhas.length, 1); assert.equal(limitado.limitado, true);
      assert.equal((await requisicao('/relatorios/consultar', 'POST', { ...dados, campos: ['senha_hash'] }, gerente)).status, 400);
      res = await requisicao('/relatorios/consultar', 'POST', { ...dados, filtros: { busca: "' OR 1=1 --" } }, gerente);
      assert.deepEqual((await res.json()).linhas, []);
      res = await requisicao('/relatorios/consultar', 'POST', { ...dados, filtros: { fim: '1900-01-01' } }, gerente);
      assert.deepEqual((await res.json()).linhas, []);
    });

    await t.test('desativações preservam histórico e bloqueiam novos pedidos', async () => {
      assert.equal((await requisicao('/clientes/' + clienteId, 'DELETE', undefined, funcionario)).status, 204);
      assert.equal((await requisicao('/produtos/' + produtoId, 'DELETE', undefined, gerente)).status, 204);
      assert.equal((await cliente.query('SELECT * FROM vw_pedidos_resumo')).rowCount, 1);
      assert.equal((await requisicao('/pedidos', 'POST', { clienteId, itens: [{ produtoId, quantidade: 1 }] }, funcionario)).status, 404);
      assert.equal((await cliente.query('SELECT * FROM pedido')).rowCount, 1);
      assert.equal((await (await requisicao('/clientes', 'GET', undefined, funcionario)).json()).length, 0);
      const logs = await (await requisicao('/auditoria', 'GET', undefined, gerente)).json();
      assert.ok(logs.some((r) => r.tabela === 'cliente' && r.dados_novos?.ativo === false));
    });

    await t.test('SQL direto dispara trigger e rollback também desfaz auditoria', async () => {
      const antes = (await cliente.query('SELECT count(*)::int AS n FROM auditoria')).rows[0].n;
      await cliente.query('BEGIN');
      await cliente.query("UPDATE produto SET preco=99 WHERE id=$1", [produtoId]);
      assert.equal((await cliente.query('SELECT count(*)::int AS n FROM auditoria')).rows[0].n, antes + 1);
      await cliente.query('ROLLBACK');
      assert.equal((await cliente.query('SELECT count(*)::int AS n FROM auditoria')).rows[0].n, antes);
      const { rows: [temporario] } = await cliente.query("INSERT INTO produto (nome,descricao,preco,categoria) VALUES ('Temporário','Teste',1,'Teste') RETURNING id");
      await cliente.query('DELETE FROM produto WHERE id=$1', [temporario.id]);
      const log = (await cliente.query('SELECT * FROM auditoria ORDER BY id DESC LIMIT 1')).rows[0];
      assert.equal(log.operacao, 'DELETE'); assert.equal(log.usuario_app, null);
      assert.equal(log.dados_novos, null); assert.equal(log.dados_anteriores.id, temporario.id);
    });

    await t.test('faturamento agrupa pela data de São Paulo', async () => {
      await cliente.query("UPDATE pagamento SET data_hora='2026-12-10 01:00:00+00'");
      assert.equal((await cliente.query('SELECT data::text FROM vw_faturamento_diario')).rows[0].data, '2026-12-09');
    });

    await t.test('migração acrescenta os objetos ao banco APS e preserva os dados', async () => {
      const legado = `${schema}_aps`;
      await cliente.query(`CREATE SCHEMA ${legado}`);
      try {
        await cliente.query(`SET search_path TO ${legado}`);
        await cliente.query(await fs.readFile(path.join(__dirname, '..', 'db/schema.sql'), 'utf8'));
        // A versão APS não tinha a tabela de auditoria nem cliente.ativo.
        await cliente.query('DROP TABLE auditoria');
        await cliente.query('ALTER TABLE cliente DROP COLUMN ativo');
        await cliente.query("INSERT INTO cliente (nome,telefone,endereco) VALUES ('Cliente legado','123','Rua antiga')");
        const migracao = await fs.readFile(path.join(__dirname, '..', 'db/migrations/001_adaptar_aps.sql'), 'utf8');
        await cliente.query(migracao);
        await cliente.query(migracao);
        for (const arquivo of ['views.sql', 'triggers.sql']) {
          await cliente.query(await fs.readFile(path.join(__dirname, '..', 'db', arquivo), 'utf8'));
        }
        const legadoCliente = (await cliente.query('SELECT nome,ativo FROM cliente')).rows[0];
        assert.deepEqual(legadoCliente, { nome: 'Cliente legado', ativo: true });
        await cliente.query("UPDATE cliente SET nome='Cliente migrado'");
        assert.equal((await cliente.query('SELECT * FROM auditoria')).rowCount, 1);
        assert.equal((await cliente.query('SELECT * FROM vw_pedidos_resumo')).rowCount, 0);
      } finally {
        await cliente.query('ROLLBACK');
        await cliente.query(`SET search_path TO ${schema}`);
        await cliente.query(`DROP SCHEMA ${legado} CASCADE`);
      }
    });
  } finally {
    if (server && server.exitCode == null) {
      const encerrado = new Promise((resolve) => server.once('exit', resolve));
      server.kill(); await encerrado;
    }
    await cliente.query('ROLLBACK');
    await cliente.query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`);
    await cliente.end();
  }
});
