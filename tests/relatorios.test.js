const { test, after } = require('node:test');
const assert = require('node:assert/strict');
const { montarConsulta, gerarCsv } = require('../src/relatorios');
const { pool } = require('../src/db');
after(() => pool.end());

test('rejeita identificadores SQL e ordenações fora do catálogo', () => {
  for (const alteracao of [
    { fonte: '__proto__' }, { fonte: ['pedidos'] }, { campos: ['senha_hash'] }, { campos: ['total; DROP TABLE cliente'] },
    { campos: ['total', 'total'] }, { ordenar: 'total DESC; SELECT 1' },
    { ordenar: ['total'] }, { direcao: 'DESC; SELECT 1' }, { limite: 5001 }, { campos: [] },
  ]) {
    assert.throws(() => montarConsulta({ fonte: 'pedidos', campos: ['total'], ...alteracao }), { status: 400 });
  }
});

test('texto de busca é parâmetro e não altera o SQL', () => {
  const busca = "' OR 1=1; --";
  const consulta = montarConsulta({ fonte: 'pedidos', campos: ['cliente'], filtros: { busca } });
  assert.equal(consulta.valores[0], busca);
  assert.ok(!consulta.sql.includes(busca));
});

test('valida datas civis, intervalo e compatibilidade de filtros', () => {
  for (const filtros of [{ inicio: '2026-02-30' }, { inicio: '2026-12-10', fim: '2026-12-01' },
    { status: 'CANCELADO' }, { forma: 'BOLETO' }]) {
    assert.throws(() => montarConsulta({ fonte: 'pedidos', campos: ['total'], filtros }), { status: 400 });
  }
  assert.throws(() => montarConsulta({ fonte: 'faturamento', campos: ['data'], filtros: { status: 'PAGO' } }), { status: 400 });
});

test('CSV preserva aspas, quebras de linha, acentos e neutraliza fórmulas', () => {
  const csv = gerarCsv({ colunas: [
    { campo: 'nome', rotulo: 'Descrição', tipo: 'texto' },
    { campo: 'valor', rotulo: 'Valor', tipo: 'dinheiro' },
  ], linhas: [{ nome: '=SUM(1;2)', valor: '18.50' }, { nome: 'João "A"\nSilva', valor: '0.00' }] });
  assert.ok(csv.startsWith('\uFEFF'));
  assert.ok(csv.includes('"\'=SUM(1;2)";"18,50"'));
  assert.ok(csv.includes('"João ""A""\nSilva"'));
});
