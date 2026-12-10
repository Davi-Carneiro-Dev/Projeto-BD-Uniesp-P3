const { Pool, types } = require('pg');

// DATE é uma data civil, sem conversão pelo fuso da máquina que executa o Node.
types.setTypeParser(1082, (valor) => valor);

const pool = new Pool({ connectionTimeoutMillis: 5000 });

pool.on('error', (erro) => {
  console.error('Conexão ociosa com PostgreSQL interrompida:', erro.message);
});

async function transacao(operacao) {
  const cliente = await pool.connect();
  let erroRollback;

  try {
    await cliente.query('BEGIN');
    const resultado = await operacao(cliente);
    await cliente.query('COMMIT');
    return resultado;
  } catch (erro) {
    try {
      await cliente.query('ROLLBACK');
    } catch (falha) {
      erroRollback = falha;
    }
    throw erro;
  } finally {
    cliente.release(erroRollback);
  }
}

module.exports = { pool, transacao };
