const { pool } = require('./db');
const { ErroHttp, formasPagamento } = require('./domain');

const campo = (rotulo, tipo = 'texto') => ({ rotulo, tipo });
// Identificadores SQL vêm somente deste catálogo; valores usam parâmetros.
const fontes = {
  pedidos: {
    nome: 'Resumo de pedidos', view: 'vw_pedidos_resumo',
    descricao: 'Uma linha por pedido. Inclui pedidos em aberto e pagos.',
    campos: {
      pedido_id: campo('Pedido', 'inteiro'), cliente: campo('Cliente'), funcionario: campo('Funcionário'),
      data: campo('Data do pedido', 'data'), status: campo('Situação'), total: campo('Total', 'dinheiro'),
      forma_pagamento: campo('Forma de pagamento'),
    }, filtros: ['inicio', 'fim', 'status', 'forma', 'busca'], busca: ['cliente', 'funcionario'],
    desempate: ['pedido_id'],
  },
  itens: {
    nome: 'Itens dos pedidos', view: 'vw_itens_pedidos',
    descricao: 'Uma linha por produto em cada pedido, com o preço registrado na venda.',
    campos: {
      pedido_id: campo('Pedido', 'inteiro'), cliente: campo('Cliente'), data: campo('Data do pedido', 'data'),
      status: campo('Situação'), produto: campo('Produto'), categoria: campo('Categoria'),
      quantidade: campo('Quantidade', 'inteiro'), preco_unitario: campo('Preço unitário', 'dinheiro'),
      subtotal: campo('Subtotal', 'dinheiro'),
    }, filtros: ['inicio', 'fim', 'status', 'busca'], busca: ['cliente', 'produto', 'categoria'],
    desempate: ['pedido_id', 'produto_id'],
  },
  faturamento: {
    nome: 'Faturamento diário', view: 'vw_faturamento_diario',
    descricao: 'Somente pagamentos recebidos, pela data do pagamento no fuso de São Paulo.',
    campos: {
      data: campo('Data do recebimento', 'data'), forma_pagamento: campo('Forma de pagamento'),
      pagamentos: campo('Pagamentos', 'inteiro'), faturamento: campo('Recebido', 'dinheiro'),
    }, filtros: ['inicio', 'fim', 'forma'], busca: [], desempate: ['data', 'forma_pagamento'],
  },
};

function catalogo() {
  return Object.entries(fontes).map(([id, fonte]) => ({
    id, nome: fonte.nome, descricao: fonte.descricao, filtros: fonte.filtros,
    campos: Object.entries(fonte.campos).map(([id, dados]) => ({ id, ...dados })),
  }));
}

function dataValida(valor) {
  if (typeof valor !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const data = new Date(`${valor}T00:00:00Z`);
  return Number.isFinite(data.getTime()) && data.toISOString().slice(0, 10) === valor
    && valor >= '0001-01-01';
}

function montarConsulta(dados = {}) {
  const fonte = typeof dados.fonte === 'string' && Object.hasOwn(fontes, dados.fonte) ? fontes[dados.fonte] : null;
  if (!fonte) throw new ErroHttp(400, 'Selecione uma fonte de relatório válida.');
  const campos = dados.campos;
  if (!Array.isArray(campos) || !campos.length || campos.length > Object.keys(fonte.campos).length
      || campos.some((id) => typeof id !== 'string' || !Object.hasOwn(fonte.campos, id))
      || new Set(campos).size !== campos.length) {
    throw new ErroHttp(400, 'Selecione campos válidos, sem repetições.');
  }
  const filtros = dados.filtros ?? {};
  if (!filtros || typeof filtros !== 'object' || Array.isArray(filtros)) {
    throw new ErroHttp(400, 'Informe filtros válidos.');
  }
  for (const [chave, valor] of Object.entries(filtros)) {
    if (valor !== '' && valor != null && !fonte.filtros.includes(chave)) {
      throw new ErroHttp(400, 'Filtro incompatível com a fonte selecionada.');
    }
  }
  const valores = [];
  const condicoes = [];
  const parametro = (valor) => { valores.push(valor); return `$${valores.length}`; };
  for (const [chave, operador] of [['inicio', '>='], ['fim', '<=']]) {
    if (filtros[chave]) {
      if (!dataValida(filtros[chave])) throw new ErroHttp(400, 'Informe uma data válida.');
      condicoes.push(`data ${operador} ${parametro(filtros[chave])}::date`);
    }
  }
  if (filtros.inicio && filtros.fim && filtros.inicio > filtros.fim) {
    throw new ErroHttp(400, 'A data inicial deve ser anterior ou igual à data final.');
  }
  if (filtros.status) {
    if (!['ABERTO', 'PAGO'].includes(filtros.status)) throw new ErroHttp(400, 'Situação inválida.');
    condicoes.push(`status = ${parametro(filtros.status)}`);
  }
  if (filtros.forma) {
    if (!formasPagamento.has(filtros.forma)) throw new ErroHttp(400, 'Forma de pagamento inválida.');
    condicoes.push(`forma_pagamento = ${parametro(filtros.forma)}`);
  }
  if (filtros.busca) {
    if (typeof filtros.busca !== 'string' || filtros.busca.length > 120) {
      throw new ErroHttp(400, 'Use até 120 caracteres na busca.');
    }
    const parametroBusca = parametro(filtros.busca.trim());
    condicoes.push(`(${fonte.busca.map((id) => `position(lower(${parametroBusca}) in lower(${id})) > 0`).join(' OR ')})`);
  }
  const ordenar = dados.ordenar ?? campos[0];
  const direcao = dados.direcao ?? 'ASC';
  const limite = dados.limite ?? 200;
  if (typeof ordenar !== 'string' || !Object.hasOwn(fonte.campos, ordenar) || !['ASC', 'DESC'].includes(direcao)) {
    throw new ErroHttp(400, 'Ordenação inválida.');
  }
  if (!Number.isInteger(limite) || limite < 1 || limite > 5000) {
    throw new ErroHttp(400, 'O limite deve estar entre 1 e 5000 linhas.');
  }
  return {
    sql: `SELECT ${campos.join(', ')} FROM ${fonte.view}
      ${condicoes.length ? `WHERE ${condicoes.join(' AND ')}` : ''}
      ORDER BY ${ordenar} ${direcao}, ${fonte.desempate.join(', ')} LIMIT ${parametro(limite + 1)}`,
    valores, limite, colunas: campos.map((id) => ({ campo: id, ...fonte.campos[id] })),
  };
}

async function consultar(dados) {
  const consulta = montarConsulta(dados);
  const { rows } = await pool.query(consulta.sql, consulta.valores);
  return { colunas: consulta.colunas, linhas: rows.slice(0, consulta.limite),
    limitado: rows.length > consulta.limite, limite: consulta.limite };
}

function celulaCsv(valor, tipo) {
  let texto = valor == null ? '' : valor instanceof Date ? valor.toISOString() : String(valor);
  // Neutraliza fórmulas em campos de texto ao abrir o CSV em planilhas.
  if (tipo === 'texto' && /^[\s\u0000-\u001f]*[=+@-]/.test(texto)) texto = `'${texto}`;
  if (tipo === 'dinheiro') texto = texto.replace('.', ',');
  return `"${texto.replaceAll('"', '""')}"`;
}

function gerarCsv(resultado) {
  const linhas = [resultado.colunas.map((c) => celulaCsv(c.rotulo, 'texto')).join(';')];
  for (const linha of resultado.linhas) {
    linhas.push(resultado.colunas.map((c) => celulaCsv(linha[c.campo], c.tipo)).join(';'));
  }
  return '\uFEFF' + linhas.join('\r\n') + '\r\n';
}

module.exports = { catalogo, montarConsulta, consultar, gerarCsv };
