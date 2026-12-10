const { randomBytes, scrypt, timingSafeEqual } = require('node:crypto');
const { promisify } = require('node:util');

const derivarChave = promisify(scrypt);
const bytesChave = 64;
const hashInexistente = `${'0'.repeat(32)}:${'0'.repeat(bytesChave * 2)}`;

function senhaValida(senha) {
  return typeof senha === 'string' && senha.length > 0 && Buffer.byteLength(senha) <= 256;
}

async function gerarHash(senha) {
  const salt = randomBytes(16).toString('hex');
  const chave = await derivarChave(senha, salt, bytesChave);
  return `${salt}:${chave.toString('hex')}`;
}

async function verificarSenha(senha, hash = hashInexistente) {
  const [salt, chaveHex] = hash.split(':');
  const esperada = Buffer.from(chaveHex ?? '', 'hex');
  const calculada = await derivarChave(senha, salt, bytesChave);
  return esperada.length === calculada.length && timingSafeEqual(esperada, calculada);
}

module.exports = { senhaValida, gerarHash, verificarSenha };
