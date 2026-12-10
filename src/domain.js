class ErroHttp extends Error {
  constructor(status, mensagem) {
    super(mensagem);
    this.status = status;
  }
}

function texto(valor, campo, limite) {
  if (typeof valor !== 'string' || !valor.trim() || valor.length > limite || valor.includes('\0')) {
    throw new ErroHttp(400, `Informe ${campo} com até ${limite} caracteres.`);
  }
  return valor.trim();
}

function inteiroPositivo(valor, campo) {
  if (!Number.isInteger(valor) || valor < 1 || valor > 2147483647) {
    throw new ErroHttp(400, `Informe ${campo} como um inteiro positivo válido.`);
  }
  return valor;
}

function precoValido(valor) {
  if (typeof valor === 'number') {
    valor = String(valor);
  }
  if (typeof valor !== 'string' || !/^\d{1,8}(?:[.,]\d{1,2})?$/.test(valor.trim())) {
    throw new ErroHttp(400, 'Informe um preço válido com até duas casas decimais.');
  }
  return valor.trim().replace(',', '.');
}

function itensValidos(itens) {
  if (!Array.isArray(itens) || itens.length === 0) {
    throw new ErroHttp(400, 'Adicione pelo menos um item ao pedido.');
  }

  const validados = itens.map((item) => ({
    produtoId: inteiroPositivo(item?.produtoId, 'o produto'),
    quantidade: inteiroPositivo(item?.quantidade, 'a quantidade'),
  }));

  if (new Set(validados.map((item) => item.produtoId)).size !== validados.length) {
    throw new ErroHttp(400, 'Inclua cada produto uma única vez e ajuste a quantidade.');
  }
  return validados;
}

const formasPagamento = new Set(['DINHEIRO', 'PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO']);

module.exports = { ErroHttp, texto, inteiroPositivo, precoValido, itensValidos, formasPagamento };
