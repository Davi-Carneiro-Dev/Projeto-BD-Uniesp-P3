# Projeto-BD-Uniesp-P3

Sistema de restaurante para a segunda nota de **Banco de Dados 2**, com PostgreSQL, CRUD, pesquisas interativas e exportação CSV. Os dois assuntos principais são **Views** e **Triggers**.

**Autores:** Davi Carneiro e Carlos André. Os dois integrantes devem entregar o link do projeto conforme o enunciado.

O projeto parte do [Projeto APS Uniesp P3](https://github.com/Davi-Carneiro-Dev/Projeto-APS-Uniesp-P3/tree/entrega/sistema-restaurante). Esta versão acrescenta três views utilizadas nos relatórios, duas triggers de auditoria, CRUD completo de clientes, pesquisas personalizadas e CSV. O repositório original permanece independente.

## Requisitos da disciplina

| Requisito | Implementação |
|---|---|
| Aplicação conectada ao banco | Node.js + Express + PostgreSQL, consultas SQL pelo `pg` |
| CRUD | Produtos e clientes: criação, consulta, edição e exclusão lógica |
| Views obrigatórias | `vw_pedidos_resumo`, `vw_itens_pedidos`, `vw_faturamento_diario` |
| Segundo assunto: Triggers | `trg_auditar_produto` e `trg_auditar_cliente` |
| Pesquisa interativa | Escolha da fonte, colunas, filtros, ordenação e limite |
| Relatório personalizado | Resultado tabular construído a partir das opções do usuário |
| Exportação | CSV UTF-8 com BOM, separador `;` e valores monetários com vírgula |
| Apresentação do banco | [Modelo e decisões](docs/banco-de-dados.md) e [roteiro](docs/roteiro-apresentacao.md) |

Foi escolhida a alternativa **CRUD + Pesquisas interativas**. A alternativa de modelagem dimensional com dois bancos não faz parte deste escopo.

## Executar em uma instalação nova

Requisitos: Node.js 24 ou superior, npm e PostgreSQL. Validado com PostgreSQL 18. O frontend usa HTML, CSS e JavaScript, sem etapa de build.

### 1. Criar uma conta e um banco exclusivos

Abra `psql` com uma conta administradora:

```sh
psql -h 127.0.0.1 -p 5432 -U postgres -d postgres
```

No prompt SQL:

```sql
CREATE ROLE restaurante_app LOGIN;
\password restaurante_app
CREATE DATABASE projeto_bd_uniesp_p3 OWNER restaurante_app;
\q
```

No Windows, se `psql` não estiver no PATH, use o executável da pasta `bin` da instalação do PostgreSQL ou execute os comandos no editor SQL do DBeaver. Não use o banco de outro projeto para a instalação nova.

### 2. Configurar o ambiente

```powershell
Copy-Item .env.example .env
npm ci
```

No `.env`, preencha `PGPASSWORD`, `GERENTE_SENHA`, `FUNCIONARIO_SENHA` e `SESSION_SECRET`. Ajuste as variáveis `PG*` para seu servidor. Para gerar um segredo:

```sh
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Os nomes padrão das contas são `gerente` e `funcionario`. As senhas ficam somente no `.env` local e são gravadas como hashes no banco. Use aspas no `.env` quando o valor incluir `#` ou espaços nas extremidades. O arquivo não é enviado ao GitHub.

### 3. Instalar o banco e carregar a demonstração

```sh
npm run db:init
npm run db:seed
npm run db:demo
npm start
```

- `db:init`: executa `db/schema.sql`, `db/views.sql` e `db/triggers.sql`, nessa ordem. Use em um banco vazio.
- `db:seed`: cria as contas; pode ser repetido para atualizar suas senhas, mantendo usuário e perfil.
- `db:demo`: carga fictícia opcional para executar **uma vez**. Repetir acrescenta novos registros. Depende de `db:seed`.
- `npm start`: abre o serviço em [http://127.0.0.1:3000](http://127.0.0.1:3000). `npm run dev` reinicia o backend ao editar arquivos.

A carga fictícia cria um pedido pago de **R$ 44,00** (dois hambúrgueres a R$ 18,50 e um suco a R$ 7,00) e outro pedido aberto de **R$ 14,00**. O relatório de pedidos deve listar ambos; o faturamento deve considerar somente os R$ 44,00 recebidos.

### Atualizar um banco do projeto APS

Faça backup e configure o `.env` apontando para uma **cópia** do banco original. Depois:

```sh
npm run db:migrate
```

Esse comando acrescenta `cliente.ativo` e `auditoria`, instala as views e as triggers. Preserva os registros existentes e pode ser reaplicado. Não execute `db:init` em um banco com as tabelas originais. Os dados antigos não recebem auditoria retroativa.

## Como usar

**Gerente:** gerencia o cardápio, monta relatórios e consulta auditoria.

**Funcionário:** cadastra, edita e desativa clientes; registra pedidos e pagamentos.

Em **Relatórios**, escolha a fonte, marque as colunas, aplique filtros e clique em **Gerar relatório**. Depois use **Exportar CSV**. Ao mudar a configuração, gere o relatório novamente. O limite é explícito (200, 1.000 ou 5.000 linhas); quando atingido, refine os filtros ou aumente-o. O CSV executa novamente a consulta com as mesmas opções e o mesmo limite; alterações concorrentes no banco podem mudar os dados entre a visualização e a exportação.

Em **Auditoria**, veja os últimos 100 eventos e expanda os valores anteriores e posteriores. A desativação aparece como `UPDATE` no banco e como desativação na tela.

## Regras do banco

- Cada pedido pertence a um cliente e a um funcionário e possui itens com quantidade e preço unitário da venda.
- O preço histórico não acompanha alterações no preço atual do cardápio. Nomes e categorias exibidos refletem os cadastros atuais.
- Produtos e clientes são desativados com `ativo = false`. Seus pedidos anteriores permanecem consultáveis.
- As transações impedem gravação parcial de pedidos e de pagamentos. O pagamento integral é único por pedido.
- As views de pedidos incluem abertos e pagos; o faturamento usa a tabela `pagamento` e a data do recebimento em `America/Sao_Paulo`.
- As triggers são executadas no PostgreSQL para `INSERT`, `UPDATE` e `DELETE`, inclusive em SQL direto. Uma operação revertida também reverte sua auditoria. Updates sem mudanças não geram evento.
- A aplicação identifica o usuário por uma configuração local à transação (`set_config`); SQL direto registra a conta do banco e deixa o usuário da aplicação vazio.
- Campos e fontes dos relatórios pertencem a um catálogo permitido; filtros usam parâmetros. Hashes e dados de autenticação não fazem parte dos relatórios.

## Verificação

```sh
npm test
```

Os testes unitários verificam validação das pesquisas, parâmetros e CSV. Para integração, crie um banco **exclusivo para testes**, com nome iniciado por `bd2_test_` e proprietário igual à conta configurada:

```sql
CREATE DATABASE bd2_test_integracao OWNER restaurante_app;
```

No PowerShell, com as demais credenciais vindas do `.env`:

```powershell
$env:PGDATABASE = 'bd2_test_integracao'
npm run test:integration
Remove-Item Env:\PGDATABASE
```

O teste cria e remove apenas um schema temporário nesse banco, sobe um servidor HTTP em porta livre e verifica CRUD, perfis, auditoria, rollback, views, filtros, CSV, preservação do histórico e fuso dos recebimentos. O prefixo obrigatório reduz o risco de executar no banco de demonstração.

## Estrutura

```text
db/                 Tabelas, views, triggers, migração e dados fictícios
docs/               Modelo do banco e roteiro da apresentação
public/             Interface HTML, CSS e JavaScript
src/                API, conexão, operações transacionais e relatórios
tests/              Testes unitários e integração com PostgreSQL real
.env.example        Modelo de configuração, sem credenciais
```

## Limites desta entrega

Aplicação acadêmica para execução local. As sessões ficam em memória; reiniciar o servidor exige novo login. A auditoria é um histórico didático, sem proteção contra alterações pelo proprietário do banco. Não há integração com operadoras de pagamento, gestão de estoque, cancelamento de vendas ou demonstração de modelagem dimensional.
