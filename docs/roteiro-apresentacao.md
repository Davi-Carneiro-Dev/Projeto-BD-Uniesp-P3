# Roteiro da apresentação

**Integrantes:** Davi Carneiro e Carlos André.

Tempo sugerido: 8 a 10 minutos. Prepare o banco e confirme o acesso das duas contas antes da aula. Use dados fictícios.

## 1. Problema e alternativa escolhida — 1 minuto

Apresente o sistema de restaurante e a alternativa de CRUD com pesquisas interativas. Explique que ele evolui um projeto de APS, com foco novo em Views e Triggers no PostgreSQL. Mostre o modelo relacional em `docs/banco-de-dados.md`.

## 2. Cadastros e pedido — 2 minutos

1. Como gerente, cadastre um produto e edite seu preço.
2. Como funcionário, cadastre e edite um cliente.
3. Registre um pedido com dois produtos e confira o total.
4. Registre o pagamento por Pix.
5. Explique a transação: ou o conjunto completo é gravado, ou ocorre rollback.

## 3. Views e relatórios — 2 minutos

1. Como gerente, abra Relatórios e selecione Resumo de pedidos.
2. Escolha pedido, cliente, situação e total; filtre pagos e ordene pelo total.
3. Mostre a definição de `vw_pedidos_resumo` em `db/views.sql` e explique a agregação antes da junção.
4. Troque para Itens dos pedidos e mostre quantidade, preço praticado e subtotal.
5. Troque para Faturamento diário e explique por que pedidos abertos não entram no dinheiro recebido.
6. Exporte o CSV e abra-o em um editor ou planilha.

## 4. Triggers e auditoria — 2 minutos

1. Altere o preço de um produto no cardápio.
2. Abra Auditoria, atualize e expanda o evento.
3. Mostre preço anterior, preço novo, data e usuário da aplicação.
4. Mostre `trg_auditar_produto`, `trg_auditar_cliente` e `registrar_auditoria()` em `db/triggers.sql`.
5. Explique `OLD`, `NEW`, `AFTER`, `FOR EACH ROW` e `TG_OP`.
6. Se houver tempo, execute o exemplo com `BEGIN`, `UPDATE`, consulta da auditoria e `ROLLBACK` de `docs/banco-de-dados.md` para demonstrar o acionamento por SQL e a atomicidade.

## 5. Histórico e entrega — 1 minuto

Altere novamente o preço atual e mostre que o preço unitário do pedido anterior não mudou. Desative um cliente e explique que novos pedidos são bloqueados, mas o histórico permanece. Finalize mostrando o repositório, os scripts e os testes.

## Perguntas para revisar

- Qual é a diferença entre uma view e uma tabela? A view armazena a consulta; os dados vêm das tabelas.
- Por que usar uma trigger para auditoria? Ela é acionada pelo banco, inclusive para SQL direto.
- Por que não excluir produtos vendidos? Seus registros participam de relações e do histórico.
- Por que guardar `preco_unitario` em `item_pedido`? Para preservar o valor praticado na venda.
- Um update sem mudança gera auditoria? Não, a função ignora esse caso.
- A trigger executa depois do commit? Não. `AFTER` é depois da operação na linha, ainda na mesma transação.
- A auditoria é inviolável? Não. O proprietário do banco pode alterá-la; o objetivo é acadêmico.
- Todas as regras estão em triggers? Não. Há constraints no banco e regras transacionais na aplicação; as triggers implementam auditoria.
