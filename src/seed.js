const { pool, transacao } = require('./db');
const { texto } = require('./domain');
const { senhaValida, gerarHash } = require('./senhas');

async function prepararConta(cargo, nome) {
  const usuario = texto(process.env[`${cargo}_USUARIO`], `a variável ${cargo}_USUARIO`, 60)
    .toLowerCase();
  const senha = process.env[`${cargo}_SENHA`];
  if (!senhaValida(senha)) {
    throw new Error(`Preencha ${cargo}_SENHA com uma senha de até 256 bytes.`);
  }
  return { cargo, nome, usuario, senhaHash: await gerarHash(senha) };
}

async function configurarContas() {
  const gerente = await prepararConta('GERENTE', 'Gerente');
  const funcionario = await prepararConta('FUNCIONARIO', 'Funcionário');
  if (gerente.usuario === funcionario.usuario) {
    throw new Error('Defina usuários diferentes para gerente e funcionário.');
  }

  await transacao(async (cliente) => {
    for (const conta of [gerente, funcionario]) {
      const { rowCount } = await cliente.query(
        `INSERT INTO funcionario (usuario, nome, senha_hash, cargo)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (usuario) DO UPDATE SET senha_hash = EXCLUDED.senha_hash
         WHERE funcionario.cargo = EXCLUDED.cargo`,
        [conta.usuario, conta.nome, conta.senhaHash, conta.cargo],
      );
      if (rowCount === 0) {
        throw new Error('Já existe uma conta com o usuário informado e outro perfil.');
      }
    }
  });

  console.log('Contas iniciais configuradas.');
}

configurarContas()
  .catch((erro) => {
    console.error(erro.message);
    process.exitCode = 1;
  })
  .finally(() => pool.end());
