# Banco de dados do restaurante

## Modelo relacional

```mermaid
erDiagram
    CLIENTE ||--o{ PEDIDO : realiza
    FUNCIONARIO ||--o{ PEDIDO : registra
    PEDIDO ||--o{ ITEM_PEDIDO : contem
    PRODUTO ||--o{ ITEM_PEDIDO : compoe
    PEDIDO ||--o| PAGAMENTO : recebe

    CLIENTE {
        integer id PK
        varchar nome
        varchar telefone
        varchar endereco
        boolean ativo
    }
    FUNCIONARIO {
        integer id PK
        varchar usuario UK
        varchar nome
        text senha_hash
        varchar cargo
    }
    PRODUTO {
        integer id PK
        varchar nome
        varchar descricao
        numeric preco
        varchar categoria
        boolean ativo
    }
    PEDIDO {
        integer id PK
        integer cliente_id FK
        integer funcionario_id FK
        timestamptz data_hora
        varchar status
    }
    ITEM_PEDIDO {
        integer pedido_id PK,FK
        integer produto_id PK,FK
        integer quantidade
        numeric preco_unitario
    }
    PAGAMENTO {
        integer id PK
        integer pedido_id FK,UK
        numeric valor
        timestamptz data_hora
        varchar forma_pagamento
    }
    AUDITORIA {
        bigint id PK
        text tabela
        integer registro_id
        text operacao
        timestamptz data_hora
        text usuario_banco
        text usuario_app
        jsonb dados_anteriores
        jsonb dados_novos
    }
```

`auditoria` não tem uma chave estrangeira para as entidades auditadas: o histórico deve sobreviver até a uma exclusão física. A aplicação usa exclusão lógica para preservar as relações de pedidos. O banco permite um pedido sem itens; o fluxo da aplicação garante pelo menos um item na transação de criação. Categoria é um atributo textual de produto neste escopo.

## Views

| View | Granularidade | Origem | Uso |
|---|---|---|---|
| `vw_pedidos_resumo` | Um pedido | pedido, cliente, funcionario, itens agregados e pagamento opcional | Total, situação, cliente e funcionário |
| `vw_itens_pedidos` | Um produto em um pedido | item_pedido, pedido, produto e cliente | Quantidade, preço praticado e subtotal |
| `vw_faturamento_diario` | Um dia e uma forma de pagamento | pagamento | Quantidade de pagamentos e soma recebida |

Em `vw_pedidos_resumo`, os itens são agrupados antes do `LEFT JOIN` com o pagamento para evitar multiplicação de valores. Um pedido sem pagamento continua na view. Em `vw_faturamento_diario`, o agrupamento usa explicitamente São Paulo e a data do pagamento; a sessão do cliente não muda o dia civil do relatório.

As views são consultas armazenadas, não cópias dos dados. Alterações confirmadas nas tabelas aparecem nas consultas seguintes. A seleção de campos, os filtros e a ordenação são aplicados pelo módulo `src/relatorios.js` sobre essas views.

```sql
SELECT pedido_id, cliente, total
FROM vw_pedidos_resumo
WHERE status = 'PAGO'
ORDER BY total DESC, pedido_id;

SELECT produto, quantidade, preco_unitario, subtotal
FROM vw_itens_pedidos
ORDER BY pedido_id, produto_id;

SELECT * FROM vw_faturamento_diario ORDER BY data, forma_pagamento;
```

## Triggers

`trg_auditar_produto` e `trg_auditar_cliente` executam a função `registrar_auditoria()` após cada linha inserida, alterada ou excluída. A função utiliza `TG_TABLE_NAME`, `TG_OP`, `OLD` e `NEW`; os valores são convertidos em `jsonb`.

| Operação | Antes | Depois |
|---|---|---|
| `INSERT` | Nulo | Registro criado |
| `UPDATE` | Registro anterior | Registro atualizado |
| `DELETE` | Registro excluído | Nulo |

O registro de auditoria participa da transação original. `ROLLBACK` desfaz a alteração e o evento, preservando a atomicidade. `clock_timestamp()` registra o instante da execução, enquanto `current_user` identifica a conta SQL. A aplicação compartilha uma conta de conexão, portanto também fornece o login autenticado em `app.usuario`, com escopo local à transação.

```sql
BEGIN;
UPDATE produto SET preco = preco + 1 WHERE id = 1;
SELECT operacao, usuario_banco, usuario_app, dados_anteriores, dados_novos
FROM auditoria ORDER BY id DESC LIMIT 1;
ROLLBACK;
```

Esse exemplo mostra o evento dentro da transação e, ao final, desfaz a modificação e sua auditoria. SQL direto não precisa definir `app.usuario`; nesse caso a tela identifica a origem como SQL direto.

## Integridade e transações

Chaves primárias identificam registros; chaves estrangeiras preservam relacionamentos. `UNIQUE` limita a um pagamento por pedido e impede logins duplicados. `CHECK` valida quantidades, valores, situação e forma de pagamento. Valores monetários usam `numeric`, com cálculos feitos no PostgreSQL.

`src/pedidos.js` registra cabeçalho e itens na mesma transação, bloqueia cadastros consultados para evitar sua desativação durante a gravação e usa `FOR UPDATE` no recebimento para serializar pagamentos do mesmo pedido. A consistência entre pagamento integral e situação é garantida por esse fluxo da aplicação; as triggers desta entrega têm a finalidade específica de auditoria.

## Migração e instalação

Banco novo: `schema.sql` → `views.sql` → `triggers.sql` → contas → dados fictícios opcionais.

Banco APS existente: backup/cópia → `migrations/001_adaptar_aps.sql` → `views.sql` → `triggers.sql`. A migração não reconstrói o banco nem audita alterações anteriores à instalação das triggers.
