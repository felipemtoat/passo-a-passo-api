# Passo a passo — api

API da biblioteca de tutoriais. Cloud Functions (Node 22) servindo um app Express, com Firestore e Cloud Storage.

Para criar o projeto no Firebase e publicar pela primeira vez, siga o `FIREBASE_SETUP.md`.

## Rodar local

```bash
pnpm install
cp .env.example .env
cp .firebaserc.example .firebaserc     # coloque o id do seu projeto
pnpm dev                                # emuladores de functions, firestore e storage
```

Primeiro administrador (sem ele não há como entrar no painel):

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
GCLOUD_PROJECT=seu-projeto \
ADMIN_USER=admin ADMIN_EMAIL=admin@exemplo.com ADMIN_PASSWORD='uma-senha-forte' \
pnpm seed:admin
```

| Comando | O que faz |
| --- | --- |
| `pnpm dev` | Compila e sobe os emuladores |
| `pnpm build` | Compila `src/` para `lib/` |
| `pnpm typecheck` | Só checagem de tipos |
| `pnpm seed:admin` | Cria o primeiro administrador |
| `pnpm deploy` | Compila e publica a função |
| `pnpm logs` | Logs da função publicada |

### Depurar fora do Cloud Functions

`lib/scripts/serve-local.js` sobe o mesmo app Express num servidor Node comum. É bem mais rápido para iterar rota por rota:

```bash
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
STORAGE_EMULATOR_HOST=http://127.0.0.1:9199 \
GCLOUD_PROJECT=seu-projeto \
JWT_SECRET='uma-frase-longa-e-aleatoria' \
STORAGE_BUCKET=seu-projeto.firebasestorage.app \
node lib/scripts/serve-local.js
```

### Testes

`./test-e2e.sh` exercita o caminho completo contra a API local: login, cargos, validação, soft delete, invalidação de sessão por troca de senha, e visibilidade do catálogo público. Precisa do emulador do Firestore e do `serve-local.js` no ar, com o admin já semeado com a senha `senha-de-teste-123`.

## Rotas

Toda resposta de sucesso vem em `{ "data": ... }` e toda falha em `{ "error": { "code", "message", "fields" } }`. `fields` mapeia campo para mensagem, e o formulário do app consome direto.

### Público

| Método | Rota | |
| --- | --- | --- |
| GET | `/health` | Sinal de vida |
| GET | `/tutorials` | Catálogo. Só publicados e não excluídos. Aceita `?area=` |
| GET | `/tutorials/:id` | Um tutorial publicado |

### Sessão válida (usuário ou administrador)

| Método | Rota | |
| --- | --- | --- |
| POST | `/auth/login` | `{ identifier, password }`. `identifier` aceita usuário ou e-mail |
| GET | `/auth/me` | Dados da sessão atual |
| POST | `/auth/change-password` | `{ currentPassword, newPassword, newPasswordConfirmation }` |
| GET | `/admin/tutorials` | Inclui rascunhos |
| GET/POST/PUT/DELETE | `/admin/tutorials/:id` | CRUD, exclusão lógica |
| PATCH | `/admin/tutorials/:id/publish` | `{ published: boolean }` |
| POST | `/admin/uploads` | `multipart/form-data`, campo `files` |

### Só administrador

| Método | Rota | |
| --- | --- | --- |
| GET | `/admin/users` | `?q=&order=asc|desc&includeDeleted=true` |
| POST | `/admin/users` | Cria com senha inicial |
| GET/PATCH/DELETE | `/admin/users/:id` | Ler, editar, excluir (lógico) |
| POST | `/admin/users/:id/password` | Administrador define nova senha |
| POST | `/admin/users/:id/deactivate` | Inativa |
| POST | `/admin/users/:id/activate` | Reativa |

## Segurança

**Autenticação é própria, não Firebase Auth.** As duas não convivem: o Firebase Auth não guarda um hash bcrypt seu. Senhas ficam no Firestore com bcrypt de custo 12, e a sessão é um JWT HS256 assinado pela API.

- **A verificação recarrega o usuário do banco em toda requisição.** Custa uma leitura e paga por ela: excluir, inativar, rebaixar de cargo ou trocar a senha de alguém passa a valer na hora, sem esperar o token expirar.
- **`passwordChangedAt` invalida tokens antigos.** Um token emitido antes da última troca de senha é recusado.
- **O cargo que vale é o do banco**, não o que está dentro do token.
- **Login não distingue "usuário não existe" de "senha errada"** — nem na mensagem nem no tempo de resposta, que gasta um bcrypt falso quando o login não existe.
- **Conta trava por 15 minutos** após 10 senhas erradas seguidas. O contador fica no documento do usuário, não em memória, então sobrevive entre instâncias.
- **`algorithms: ["HS256"]`** fixo na verificação do JWT, senão um token `alg: none` passaria.
- **Upload confere magic bytes**, não o `Content-Type` declarado. SVG é recusado (pode carregar script).
- **Imagem de tutorial só é aceita se a URL for do nosso Storage** — sem isso o painel poderia gravar uma URL de terceiro que o catálogo público passaria a carregar.
- **Administrador não consegue se excluir, se rebaixar, nem deixar o sistema sem nenhum administrador ativo.**
- **Regras de Firestore e Storage negam tudo.** Nenhum cliente fala direto com o banco; a API usa o Admin SDK depois de validar sessão e cargo.

## Exclusão lógica

`deletedAt` preenchido tira o registro das listagens e do catálogo, mas o documento fica. Em `users`, o login e o e-mail continuam reservados depois da exclusão: liberar permitiria recriar alguém com a mesma identidade e confundir o histórico.

Em `tutorials`, as imagens no Storage também ficam, então dá para recuperar o tutorial inteiro se alguém apagar por engano. Já as imagens que saem de um tutorial **numa edição** são apagadas na hora — senão a conta cresce sozinha com folhas trocadas.

## Imagens no Storage

O upload não usa `makePublic()`. Buckets criados hoje vêm com acesso uniforme no nível do bucket (UBLA), e nesse modo a ACL por objeto é recusada. A API grava o metadado `firebaseStorageDownloadTokens` e monta uma URL de download permanente, que funciona com UBLA e permite manter as regras do Storage fechadas. Trocar o token no metadado revoga a URL.

## Estrutura

```
src/
  index.ts                     a função HTTP
  app.ts                       Express, CORS, montagem das rotas
  config/env.ts                segredos, região, custo do bcrypt
  config/firebase.ts           Admin SDK; bucket resolvido sob demanda
  lib/                         erros, bcrypt, JWT, validação zod, datas
  middleware/auth.ts           sessão e cargo
  middleware/error.ts          único lugar que monta resposta de erro
  modules/
    auth/                      login, sessão, troca de senha
    users/                     repositório, esquemas, rotas
    tutorials/                 catálogo público e painel
    uploads/                   multer e gravação no Storage
  scripts/                     seed do admin, servidor local
```

Uma única função HTTP serve o Express inteiro. Vantagem sobre uma função por rota: uma instância quente atende qualquer endpoint, o que corta partida a frio — e bcrypt em instância fria é o pior caso de latência deste projeto.

## Limitação conhecida

A busca de usuários filtra em memória, porque o Firestore não faz busca por trecho de texto. Para uma coleção do tamanho de uma equipe isso é adequado. Se passar de alguns milhares de registros, o caminho é um índice de busca externo — não paginação aqui.
