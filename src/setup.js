const fs = require('node:fs/promises');
const path = require('node:path');
const { pool } = require('./db');

async function preparar() {
  const argumentos = process.argv.slice(2);
  if (argumentos.some((arg) => !['--migrate', '--demo'].includes(arg)) || argumentos.length > 1) {
    throw new Error('Use sem argumentos, --migrate ou --demo.');
  }
  const arquivos = argumentos.includes('--demo') ? ['dados_demonstracao.sql']
    : [argumentos.includes('--migrate') ? 'migrations/001_adaptar_aps.sql' : 'schema.sql', 'views.sql', 'triggers.sql'];
  for (const arquivo of arquivos) {
    const sql = await fs.readFile(path.join(__dirname, '..', 'db', arquivo), 'utf8');
    await pool.query(sql);
    console.log(`Executado: db/${arquivo}`);
  }
}

preparar().catch((erro) => {
  console.error('Falha ao preparar o banco:', erro.message);
  process.exitCode = 1;
}).finally(() => pool.end());
