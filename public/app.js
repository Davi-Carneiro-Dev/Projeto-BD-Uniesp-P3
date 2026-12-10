const porId = (id) => document.getElementById(id);
const dinheiro = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const dataHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

const formas = {
  DINHEIRO: 'Dinheiro',
  PIX: 'Pix',
  CARTAO_CREDITO: 'Cartão de crédito',
  CARTAO_DEBITO: 'Cartão de débito',
};

const abas = [...document.querySelectorAll('[data-painel]')];
const carrinho = new Map();
let produtos = [];
let usuario = null;
let produtoEmEdicao = null;
let pedidoEmPagamento = null;
let clienteEmEdicao = null;
let fontesRelatorios = [];
let ultimoRelatorio = null;
let versaoRelatorio = 0;

function elemento(tag, texto = '', classe = '') {
  const item = document.createElement(tag);
  item.textContent = texto;
  item.className = classe;
  return item;
}

function botao(texto, acao, classe = 'secundario') {
  const item = elemento('button', texto, classe);
  item.type = 'button';
  item.addEventListener('click', acao);
  return item;
}

function preencherLista(id, linhas, vazio) {
  porId(id).replaceChildren(...(linhas.length ? linhas : [elemento('li', vazio, 'vazio')]));
}

function avisar(id, texto = '', erro = false) {
  const aviso = porId(id);
  aviso.textContent = texto;
  aviso.dataset.erro = erro;
  aviso.hidden = !texto;
}

function erroNaTela(erro, destino = 'aviso') {
  avisar(usuario ? destino : 'aviso-login', erro.message, true);
}

async function api(caminho, metodo = 'GET', dados) {
  const resposta = await fetch('/api' + caminho, {
    method: metodo,
    headers: dados === undefined ? undefined : { 'Content-Type': 'application/json' },
    body: dados === undefined ? undefined : JSON.stringify(dados),
  });
  if (resposta.status === 204) {
    return;
  }

  const resultado = await resposta.json();
  if (!resposta.ok) {
    if (resposta.status === 401 && caminho !== '/login') {
      mostrarLogin();
    }
    throw new Error(resultado.erro || 'Não foi possível concluir a operação.');
  }
  return resultado;
}

function enviar(id, acao, destino) {
  const form = porId(id);
  const submit = form.querySelector('button[type="submit"]');
  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (submit.disabled) {
      return;
    }

    submit.disabled = true;
    try {
      await acao(Object.fromEntries(new FormData(form)));
    } catch (erro) {
      erroNaTela(erro, destino);
    } finally {
      submit.disabled = false;
    }
  });
}

function mostrarLogin() {
  usuario = null;
  produtos = [];
  carrinho.clear();
  fecharEdicao();
  fecharCliente();
  fontesRelatorios = [];
  invalidarRelatorio();
  porId('relatorio-tabela').hidden = true;
  porId('relatorio-tabela').querySelector('tbody').replaceChildren();
  porId('relatorio-resumo').textContent = 'Escolha as colunas e gere seu relatório.';
  porId('lista-auditoria').replaceChildren();
  porId('form-item').reset();
  porId('form-pedido').reset();
  porId('pagamento').close();
  porId('form-login').reset();
  for (const id of ['lista-clientes', 'lista-pedidos', 'lista-produtos', 'lista-itens', 'pedido-cliente', 'pedido-produto']) {
    porId(id).replaceChildren();
  }
  porId('app').hidden = true;
  porId('login').hidden = false;
  avisar('aviso-login');
  porId('login-usuario').focus();
}

async function mostrarApp(conta) {
  usuario = conta;
  const gerente = conta.cargo === 'GERENTE';
  porId('perfil').textContent = gerente ? 'Gerente' : 'Funcionário';
  for (const aba of abas) {
    aba.hidden = !(gerente ? ['cardapio', 'relatorios', 'auditoria'] : ['clientes', 'pedidos']).includes(aba.dataset.painel);
  }
  porId('form-login').reset();
  porId('login').hidden = true;
  porId('app').hidden = false;
  await abrirPainel(gerente ? 'cardapio' : 'clientes');
}

async function abrirPainel(painel) {
  avisar('aviso');
  for (const aba of abas) {
    const ativa = aba.dataset.painel === painel;
    porId(aba.dataset.painel).hidden = !ativa;
    if (ativa) {
      aba.setAttribute('aria-current', 'page');
    } else {
      aba.removeAttribute('aria-current');
    }
  }

  const carregar = { cardapio: carregarCardapio, clientes: carregarClientes, pedidos: carregarPedidos,
    relatorios: carregarRelatorios, auditoria: carregarAuditoria };
  await carregar[painel]();
}

async function carregarCardapio() {
  const ativos = await api('/produtos');
  preencherLista('lista-produtos', ativos.map((produto) => {
    const item = elemento('li');
    const linha = elemento('div', '', 'linha');
    linha.append(elemento('strong', produto.nome), elemento('span', dinheiro.format(produto.preco), 'valor'));
    const acoes = elemento('div', '', 'acoes');
    acoes.append(
      botao('Editar', () => editarProduto(produto)),
      botao('Retirar do cardápio', (evento) => retirarProduto(produto.id, evento.currentTarget), 'secundario retirar'),
    );
    item.append(linha, elemento('p', produto.categoria + ' · ' + produto.descricao, 'detalhe'), acoes);
    return item;
  }), 'Nenhum produto ativo no cardápio.');
}

function editarProduto(produto) {
  produtoEmEdicao = produto.id;
  const campos = porId('form-produto').elements;
  campos.nome.value = produto.nome;
  campos.categoria.value = produto.categoria;
  campos.preco.value = produto.preco.replace('.', ',');
  campos.descricao.value = produto.descricao;
  porId('titulo-produto').textContent = 'Editar produto';
  porId('salvar-produto').textContent = 'Salvar alterações';
  porId('cancelar-edicao').hidden = false;
  campos.nome.focus();
}

function fecharEdicao() {
  produtoEmEdicao = null;
  porId('form-produto').reset();
  porId('titulo-produto').textContent = 'Novo produto';
  porId('salvar-produto').textContent = 'Cadastrar produto';
  porId('cancelar-edicao').hidden = true;
}

async function retirarProduto(id, controle) {
  controle.disabled = true;
  try {
    await api('/produtos/' + id, 'DELETE');
    if (produtoEmEdicao === id) {
      fecharEdicao();
    }
    avisar('aviso', 'Produto retirado do cardápio.');
    await carregarCardapio();
  } catch (erro) {
    erroNaTela(erro);
  } finally {
    controle.disabled = false;
  }
}

async function carregarClientes() {
  const clientes = await api('/clientes');
  preencherLista('lista-clientes', clientes.map((cliente) => {
    const item = elemento('li');
    item.append(
      elemento('strong', cliente.nome),
      elemento('p', cliente.telefone + ' · ' + cliente.endereco, 'detalhe'),
    );
    const acoes = elemento('div', '', 'acoes');
    acoes.append(botao('Editar', () => editarCliente(cliente)),
      botao('Desativar', (evento) => desativarCliente(cliente.id, evento.currentTarget), 'secundario retirar'));
    item.append(acoes);
    return item;
  }), 'Nenhum cliente cadastrado.');
}

function editarCliente(cliente) {
  clienteEmEdicao = cliente.id;
  const campos = porId('form-cliente').elements;
  for (const campo of ['nome', 'telefone', 'endereco']) campos[campo].value = cliente[campo];
  porId('titulo-cliente').textContent = 'Editar cliente';
  porId('salvar-cliente').textContent = 'Salvar alterações';
  porId('cancelar-cliente').hidden = false;
  campos.nome.focus();
}

function fecharCliente() {
  clienteEmEdicao = null;
  porId('form-cliente').reset();
  porId('titulo-cliente').textContent = 'Novo cliente';
  porId('salvar-cliente').textContent = 'Cadastrar cliente';
  porId('cancelar-cliente').hidden = true;
}

async function desativarCliente(id, controle) {
  controle.disabled = true;
  try {
    await api('/clientes/' + id, 'DELETE');
    if (clienteEmEdicao === id) fecharCliente();
    await carregarClientes();
    avisar('aviso', 'Cliente desativado. Os pedidos anteriores foram preservados.');
  } catch (erro) { erroNaTela(erro); }
  finally { controle.disabled = false; }
}

function preencherSelect(id, opcoes, instrucao) {
  const campo = porId(id);
  const anterior = campo.value;
  campo.replaceChildren(new Option(instrucao, ''), ...opcoes);
  if (opcoes.some((opcao) => opcao.value === anterior)) {
    campo.value = anterior;
  }
}

async function carregarPedidos() {
  const [clientes, cardapio] = await Promise.all([api('/clientes'), api('/produtos'), carregarHistorico()]);
  produtos = cardapio;
  preencherSelect('pedido-cliente', clientes.map((cliente) => new Option(cliente.nome, cliente.id)),
    clientes.length ? 'Selecione um cliente' : 'Cadastre um cliente primeiro');
  preencherSelect('pedido-produto', produtos.map((produto) =>
    new Option(produto.nome + ' · ' + dinheiro.format(produto.preco), produto.id)),
  produtos.length ? 'Selecione um produto' : 'O cardápio está vazio');
  mostrarCarrinho();
}

function mostrarCarrinho() {
  const linhas = Array.from(carrinho.values(), ({ produto, quantidade }) => {
    const linha = elemento('li', '', 'linha');
    linha.append(
      elemento('span', quantidade + ' × ' + produto.nome),
      botao('Remover', () => {
        carrinho.delete(produto.id);
        mostrarCarrinho();
      }),
    );
    return linha;
  });
  preencherLista('lista-itens', linhas, 'Adicione um produto do cardápio.');
}

async function carregarHistorico() {
  const pedidos = await api('/pedidos');
  preencherLista('lista-pedidos', pedidos.map((pedido) => {
    const pago = pedido.status === 'PAGO';
    const item = elemento('li');
    const linha = elemento('div', '', 'linha');
    linha.append(elemento('strong', '#' + pedido.id + ' · ' + pedido.cliente),
      elemento('span', pago ? 'Pago' : 'Aberto', pago ? 'status pago' : 'status'));
    item.append(
      linha,
      elemento('p', dataHora.format(new Date(pedido.dataHora)), 'detalhe'),
      elemento('p', pedido.itens.map((item) => item.quantidade + ' × ' + item.produto).join(' · '), 'detalhe'),
      elemento('p', dinheiro.format(pedido.total), 'valor'),
    );

    if (pago) {
      item.append(elemento('p', formas[pedido.formaPagamento], 'detalhe'));
    } else {
      const acoes = elemento('div', '', 'acoes');
      acoes.append(botao('Registrar pagamento', () => abrirPagamento(pedido)));
      item.append(acoes);
    }
    return item;
  }), 'Nenhum pedido registrado.');
}

function abrirPagamento(pedido) {
  pedidoEmPagamento = pedido.id;
  porId('form-pagamento').reset();
  avisar('aviso-pagamento');
  porId('pagamento-total').textContent = 'Pedido #' + pedido.id + ' · ' + dinheiro.format(pedido.total);
  porId('pagamento').showModal();
}

enviar('form-login', async (dados) => {
  avisar('aviso-login');
  const sessao = await api('/login', 'POST', dados);
  await mostrarApp(sessao.usuario);
});

porId('sair').addEventListener('click', async () => {
  try {
    await api('/logout', 'POST');
    mostrarLogin();
  } catch (erro) {
    erroNaTela(erro);
  }
});

for (const aba of abas) {
  aba.addEventListener('click', () => abrirPainel(aba.dataset.painel).catch(erroNaTela));
}

porId('cancelar-edicao').addEventListener('click', fecharEdicao);

enviar('form-produto', async (dados) => {
  const id = produtoEmEdicao;
  await api(id ? '/produtos/' + id : '/produtos', id ? 'PUT' : 'POST', dados);
  fecharEdicao();
  avisar('aviso', id ? 'Produto atualizado.' : 'Produto cadastrado.');
  await carregarCardapio();
});

enviar('form-cliente', async (dados) => {
  const id = clienteEmEdicao;
  await api(id ? '/clientes/' + id : '/clientes', id ? 'PUT' : 'POST', dados);
  fecharCliente();
  avisar('aviso', id ? 'Cliente atualizado.' : 'Cliente cadastrado.');
  await carregarClientes();
});

enviar('form-item', ({ produtoId, quantidade }) => {
  const id = Number(produtoId);
  const produto = produtos.find((item) => item.id === id);
  const acumulada = (carrinho.get(id)?.quantidade ?? 0) + Number(quantidade);
  if (!produto || !Number.isInteger(acumulada) || acumulada < 1 || acumulada > 2147483647) {
    throw new Error('Selecione um produto e informe uma quantidade válida.');
  }
  carrinho.set(id, { produto, quantidade: acumulada });
  porId('form-item').reset();
  avisar('aviso');
  mostrarCarrinho();
});

enviar('form-pedido', async ({ clienteId }) => {
  const itens = Array.from(carrinho, ([produtoId, item]) => ({ produtoId, quantidade: item.quantidade }));
  const pedido = await api('/pedidos', 'POST', { clienteId: Number(clienteId), itens });
  carrinho.clear();
  porId('form-pedido').reset();
  mostrarCarrinho();
  avisar('aviso', 'Pedido #' + pedido.id + ' registrado. Total: ' + dinheiro.format(pedido.total) + '.');
  await carregarHistorico();
});

porId('cancelar-pagamento').addEventListener('click', () => porId('pagamento').close());
porId('pagamento').addEventListener('close', () => {
  pedidoEmPagamento = null;
});

enviar('form-pagamento', async (dados) => {
  const pagamento = await api('/pedidos/' + pedidoEmPagamento + '/pagamento', 'POST', dados);
  porId('pagamento').close();
  avisar('aviso', 'Pagamento do pedido #' + pagamento.pedidoId + ' registrado.');
  await carregarHistorico();
}, 'aviso-pagamento');

porId('cancelar-cliente').addEventListener('click', fecharCliente);

function invalidarRelatorio() {
  ultimoRelatorio = null;
  versaoRelatorio++;
  porId('exportar-csv').disabled = true;
}

async function carregarRelatorios() {
  if (fontesRelatorios.length) return;
  fontesRelatorios = await api('/relatorios/fontes');
  porId('relatorio-fonte').replaceChildren(...fontesRelatorios.map((f) => new Option(f.nome, f.id)));
  configurarFonte();
}

function configurarFonte() {
  const fonte = fontesRelatorios.find((f) => f.id === porId('relatorio-fonte').value);
  if (!fonte) return;
  invalidarRelatorio();
  porId('relatorio-descricao').textContent = fonte.descricao;
  porId('relatorio-campos').replaceChildren(...fonte.campos.map((campo) => {
    const label = elemento('label');
    const input = document.createElement('input');
    input.type = 'checkbox'; input.value = campo.id; input.checked = true;
    label.append(input, document.createTextNode(campo.rotulo));
    return label;
  }));
  porId('relatorio-ordenar').replaceChildren(...fonte.campos.map((c) => new Option(c.rotulo, c.id)));
  for (const filtro of ['status', 'forma', 'busca']) {
    porId('filtro-' + filtro).hidden = !fonte.filtros.includes(filtro);
    porId('relatorio-' + filtro).value = '';
  }
  porId('filtro-busca').firstChild.textContent = fonte.id === 'pedidos'
    ? 'Buscar cliente ou funcionário' : 'Buscar cliente, produto ou categoria';
  porId('relatorio-tabela').hidden = true;
  porId('relatorio-resumo').textContent = 'Escolha as colunas e gere seu relatório.';
}

function opcoesRelatorio() {
  const filtros = {};
  for (const id of ['inicio', 'fim', 'status', 'forma', 'busca']) {
    if (porId('relatorio-' + id).value) filtros[id] = porId('relatorio-' + id).value;
  }
  return {
    fonte: porId('relatorio-fonte').value,
    campos: [...porId('relatorio-campos').querySelectorAll('input:checked')].map((c) => c.value),
    filtros, ordenar: porId('relatorio-ordenar').value, direcao: porId('relatorio-direcao').value,
    limite: Number(porId('relatorio-limite').value),
  };
}

function valorRelatorio(valor, tipo, campo) {
  if (valor == null) return '—';
  if (tipo === 'dinheiro') return dinheiro.format(valor);
  if (tipo === 'data') return String(valor).slice(0, 10).split('-').reverse().join('/');
  return campo === 'forma_pagamento' && Object.hasOwn(formas, valor) ? formas[valor] : String(valor);
}

enviar('form-relatorio', async () => {
  avisar('aviso');
  invalidarRelatorio();
  const versao = versaoRelatorio;
  const opcoes = opcoesRelatorio();
  const resultado = await api('/relatorios/consultar', 'POST', opcoes);
  if (versao !== versaoRelatorio) return;
  const tabela = porId('relatorio-tabela');
  const cabecalho = elemento('tr');
  for (const coluna of resultado.colunas) {
    const th = elemento('th', coluna.rotulo); th.scope = 'col'; cabecalho.append(th);
  }
  tabela.querySelector('thead').replaceChildren(cabecalho);
  tabela.querySelector('tbody').replaceChildren(...resultado.linhas.map((linha) => {
    const tr = elemento('tr');
    for (const coluna of resultado.colunas) {
      tr.append(elemento('td', valorRelatorio(linha[coluna.campo], coluna.tipo, coluna.campo), coluna.tipo === 'dinheiro' ? 'valor' : ''));
    }
    return tr;
  }));
  tabela.hidden = !resultado.linhas.length;
  porId('relatorio-resumo').textContent = resultado.linhas.length
    ? `${resultado.linhas.length} linha(s).${resultado.limitado ? ' Limite atingido: refine os filtros ou aumente o máximo de linhas.' : ''}`
    : 'Nenhum registro encontrado para os filtros selecionados.';
  ultimoRelatorio = opcoes;
  porId('exportar-csv').disabled = false;
});

porId('form-relatorio').addEventListener('input', () => {
  invalidarRelatorio();
  porId('relatorio-resumo').textContent = 'Configuração alterada. Gere o relatório novamente.';
  porId('relatorio-tabela').hidden = true;
});
porId('relatorio-fonte').addEventListener('change', configurarFonte);

porId('exportar-csv').addEventListener('click', async () => {
  if (!ultimoRelatorio) return;
  const controle = porId('exportar-csv');
  controle.disabled = true;
  try {
    const resposta = await fetch('/api/relatorios/exportar', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(ultimoRelatorio),
    });
    if (!resposta.ok) {
      if (resposta.status === 401) mostrarLogin();
      throw new Error((await resposta.json()).erro || 'Não foi possível exportar.');
    }
    const url = URL.createObjectURL(await resposta.blob());
    const link = document.createElement('a');
    link.href = url; link.download = 'relatorio-restaurante.csv';
    document.body.append(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    avisar('aviso', 'CSV exportado com os mesmos campos, filtros, ordem e limite da consulta.');
  } catch (erro) { erroNaTela(erro); }
  finally { controle.disabled = !ultimoRelatorio; }
});

async function carregarAuditoria() {
  const registros = await api('/auditoria');
  preencherLista('lista-auditoria', registros.map((registro) => {
    const item = elemento('li');
    const operacao = { INSERT: 'Cadastro', UPDATE: 'Alteração', DELETE: 'Exclusão física' }[registro.operacao];
    const desativado = registro.dados_anteriores?.ativo === true && registro.dados_novos?.ativo === false;
    const linha = elemento('div', '', 'linha');
    linha.append(elemento('strong', `${desativado ? 'Desativação' : operacao} · ${registro.tabela} #${registro.registro_id}`),
      elemento('span', dataHora.format(new Date(registro.data_hora)), 'detalhe'));
    item.append(linha, elemento('p', `Responsável: ${registro.usuario_app ?? 'SQL direto'} · Conta do banco: ${registro.usuario_banco}`, 'detalhe'));
    const detalhes = elemento('details');
    detalhes.append(elemento('summary', 'Ver valores anteriores e posteriores'));
    const valores = elemento('div', '', 'auditoria-valores');
    for (const [titulo, dados] of [['Antes', registro.dados_anteriores], ['Depois', registro.dados_novos]]) {
      const painel = elemento('div');
      painel.append(elemento('h3', titulo), elemento('pre', dados ? JSON.stringify(dados, null, 2) : 'Sem registro'));
      valores.append(painel);
    }
    detalhes.append(valores); item.append(detalhes);
    return item;
  }), 'Nenhuma alteração registrada.');
}

porId('atualizar-auditoria').addEventListener('click', async (evento) => {
  evento.currentTarget.disabled = true;
  try { await carregarAuditoria(); } catch (erro) { erroNaTela(erro); }
  finally { porId('atualizar-auditoria').disabled = false; }
});

api('/sessao')
  .then(({ usuario: conta }) => (conta ? mostrarApp(conta) : mostrarLogin()))
  .catch(erroNaTela);
