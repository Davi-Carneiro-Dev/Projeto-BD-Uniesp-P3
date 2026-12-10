BEGIN;

CREATE TABLE cliente (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome varchar(120) NOT NULL,
    telefone varchar(30) NOT NULL,
    endereco varchar(250) NOT NULL,
    ativo boolean NOT NULL DEFAULT true
);

CREATE TABLE funcionario (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    usuario varchar(60) NOT NULL UNIQUE,
    nome varchar(120) NOT NULL,
    senha_hash text NOT NULL,
    cargo varchar(11) NOT NULL CHECK (cargo IN ('GERENTE', 'FUNCIONARIO'))
);

CREATE TABLE produto (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    nome varchar(120) NOT NULL,
    descricao varchar(500) NOT NULL,
    preco numeric(10, 2) NOT NULL CHECK (preco >= 0 AND preco <> 'NaN'::numeric),
    categoria varchar(80) NOT NULL,
    ativo boolean NOT NULL DEFAULT true
);

CREATE TABLE pedido (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    cliente_id integer NOT NULL REFERENCES cliente (id),
    funcionario_id integer NOT NULL REFERENCES funcionario (id),
    data_hora timestamptz NOT NULL DEFAULT now(),
    status varchar(6) NOT NULL DEFAULT 'ABERTO' CHECK (status IN ('ABERTO', 'PAGO'))
);

CREATE TABLE item_pedido (
    pedido_id integer REFERENCES pedido (id),
    produto_id integer REFERENCES produto (id),
    quantidade integer NOT NULL CHECK (quantidade > 0),
    preco_unitario numeric(10, 2) NOT NULL
        CHECK (preco_unitario >= 0 AND preco_unitario <> 'NaN'::numeric),
    PRIMARY KEY (pedido_id, produto_id)
);

CREATE TABLE pagamento (
    id integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    pedido_id integer NOT NULL UNIQUE REFERENCES pedido (id),
    valor numeric(30, 2) NOT NULL CHECK (valor >= 0 AND valor <> 'NaN'::numeric),
    data_hora timestamptz NOT NULL DEFAULT now(),
    forma_pagamento varchar(14) NOT NULL
        CHECK (forma_pagamento IN ('DINHEIRO', 'PIX', 'CARTAO_CREDITO', 'CARTAO_DEBITO'))
);

CREATE INDEX pedido_cliente_idx ON pedido (cliente_id);
CREATE INDEX pedido_funcionario_idx ON pedido (funcionario_id);
CREATE INDEX item_pedido_produto_idx ON item_pedido (produto_id);

CREATE TABLE auditoria (
    id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    tabela text NOT NULL CHECK (tabela IN ('produto', 'cliente')),
    registro_id integer NOT NULL,
    operacao text NOT NULL CHECK (operacao IN ('INSERT', 'UPDATE', 'DELETE')),
    data_hora timestamptz NOT NULL DEFAULT clock_timestamp(),
    usuario_banco text NOT NULL DEFAULT current_user,
    usuario_app text,
    dados_anteriores jsonb,
    dados_novos jsonb
);

CREATE INDEX auditoria_data_idx ON auditoria (data_hora DESC, id DESC);

COMMIT;
