#!/usr/bin/env bash
# Exercita o caminho completo da API contra o emulador.
set -u
BASE=http://127.0.0.1:8787
pass=0; fail=0

check() { # nome, esperado, obtido
  if [ "$2" = "$3" ]; then
    printf '  ok   %s\n' "$1"; pass=$((pass+1))
  else
    printf '  FALHA %s (esperado %s, obtido %s)\n' "$1" "$2" "$3"; fail=$((fail+1))
  fi
}

status() { curl -s -o /tmp/body.json -w '%{http_code}' "$@"; }

echo "— autenticação"
code=$(status -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d '{"identifier":"admin","password":"errada"}')
check "senha errada é recusada" 401 "$code"

code=$(status -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d '{"identifier":"nao-existe","password":"qualquer"}')
check "usuário inexistente dá a mesma resposta" 401 "$code"

code=$(status -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d '{"identifier":"ADMIN@Exemplo.com","password":"senha-de-teste-123"}')
check "login por e-mail ignora maiúsculas" 200 "$code"
TOKEN=$(node -e 'console.log(require("/tmp/body.json").data.token)')
ADMIN_ID=$(node -e 'console.log(require("/tmp/body.json").data.user.id)')

code=$(status "$BASE/auth/me" -H "Authorization: Bearer $TOKEN")
check "sessão atual" 200 "$code"

code=$(status "$BASE/auth/me")
check "sem token dá 401" 401 "$code"

code=$(status "$BASE/auth/me" -H "Authorization: Bearer $TOKEN.forjado")
check "token adulterado dá 401" 401 "$code"

echo "— validação"
code=$(status -X POST "$BASE/admin/users" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"user":"ab","email":"nao-e-email","role":"chefe","password":"123"}')
check "campos inválidos dão 422" 422 "$code"
node -e '
const f = require("/tmp/body.json").error.fields;
const need = ["user","email","role","password"];
const missing = need.filter((k) => !f[k]);
if (missing.length) { console.log("  FALHA erro por campo faltou:", missing.join(",")); process.exit(1) }
console.log("  ok   erro vem separado por campo:", Object.keys(f).join(", "));
' || fail=$((fail+1))

echo "— usuários"
code=$(status -X POST "$BASE/admin/users" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"user":"maria","email":"maria@exemplo.com","role":"user","password":"senha-da-maria-1"}')
check "cria usuário comum" 201 "$code"
MARIA=$(node -e 'console.log(require("/tmp/body.json").data.id)')
node -e '
const d = require("/tmp/body.json").data;
if ("passwordHash" in d) { console.log("  FALHA hash da senha vazou na resposta"); process.exit(1) }
console.log("  ok   resposta não traz o hash da senha");
' || fail=$((fail+1))

code=$(status -X POST "$BASE/admin/users" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"user":"MARIA","email":"outra@exemplo.com","role":"user","password":"senha-qualquer-1"}')
check "usuário duplicado dá 409" 409 "$code"

code=$(status "$BASE/admin/users?q=mari&order=asc" -H "Authorization: Bearer $TOKEN")
check "busca por trecho do nome" 200 "$code"
node -e '
const items = require("/tmp/body.json").data.items;
if (items.length !== 1 || items[0].user !== "maria") { console.log("  FALHA busca retornou", JSON.stringify(items.map(i=>i.user))); process.exit(1) }
console.log("  ok   busca filtrou para 1 resultado");
' || fail=$((fail+1))

code=$(status -X DELETE "$BASE/admin/users/$ADMIN_ID" -H "Authorization: Bearer $TOKEN")
check "admin não exclui a si mesmo" 400 "$code"

code=$(status -X PATCH "$BASE/admin/users/$ADMIN_ID" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"user":"admin","email":"admin@exemplo.com","role":"user"}')
check "admin não se rebaixa" 400 "$code"

echo "— cargo"
code=$(status -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d '{"identifier":"maria","password":"senha-da-maria-1"}')
check "usuário comum entra" 200 "$code"
MARIA_TOKEN=$(node -e 'console.log(require("/tmp/body.json").data.token)')

code=$(status "$BASE/admin/users" -H "Authorization: Bearer $MARIA_TOKEN")
check "usuário comum não vê a lista de usuários" 403 "$code"

code=$(status "$BASE/admin/tutorials" -H "Authorization: Bearer $MARIA_TOKEN")
check "usuário comum acessa tutoriais" 200 "$code"

echo "— tutoriais"
SHEETS='{"title":"Como fazer uma chamada de vídeo","description":"Um passo por vez, com foto de cada tela.","area":"conversas","app":"WhatsApp","published":true,"sheets":[{"caption":"Abra o aplicativo verde","imageUrl":"https://firebasestorage.googleapis.com/v0/b/x/o/a.webp?alt=media&token=1","storagePath":"tutorials/a.webp"},{"caption":"Toque no nome da pessoa","imageUrl":"https://firebasestorage.googleapis.com/v0/b/x/o/b.webp?alt=media&token=2","storagePath":"tutorials/b.webp"}]}'
code=$(status -X POST "$BASE/admin/tutorials" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d "$SHEETS")
check "cria tutorial publicado" 201 "$code"
TUT=$(node -e 'console.log(require("/tmp/body.json").data.id)')

code=$(status -X POST "$BASE/admin/tutorials" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"title":"Teste","description":"Descrição comprida o bastante","area":"conversas","app":"App","sheets":[{"caption":"Passo","imageUrl":"https://malicioso.example.com/a.png"}]}')
check "imagem de fora do Storage é recusada" 422 "$code"

code=$(status "$BASE/tutorials")
check "catálogo público não pede token" 200 "$code"
node -e '
const items = require("/tmp/body.json").data.items;
if (items.length !== 1) { console.log("  FALHA catálogo trouxe", items.length, "itens"); process.exit(1) }
if (items[0].sheets.length !== 2) { console.log("  FALHA folhas", items[0].sheets.length); process.exit(1) }
if (items[0].sheets[0].caption !== "Abra o aplicativo verde") { console.log("  FALHA ordem das folhas mudou"); process.exit(1) }
console.log("  ok   catálogo devolve o tutorial com as folhas em ordem");
' || fail=$((fail+1))

code=$(status -X PATCH "$BASE/admin/tutorials/$TUT/publish" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' -d '{"published":false}')
check "volta para rascunho" 200 "$code"

code=$(status "$BASE/tutorials")
check "catálogo público responde" 200 "$code"
node -e '
const items = require("/tmp/body.json").data.items;
if (items.length !== 0) { console.log("  FALHA rascunho apareceu no catálogo público"); process.exit(1) }
console.log("  ok   rascunho não aparece no catálogo público");
' || fail=$((fail+1))

code=$(status "$BASE/tutorials/$TUT")
check "rascunho não é acessível por id" 404 "$code"

echo "— troca de senha invalida a sessão"
code=$(status -X POST "$BASE/auth/change-password" -H "Authorization: Bearer $MARIA_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"currentPassword":"errada","newPassword":"nova-senha-maria","newPasswordConfirmation":"nova-senha-maria"}')
check "senha atual errada é recusada" 422 "$code"

code=$(status -X POST "$BASE/auth/change-password" -H "Authorization: Bearer $MARIA_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"currentPassword":"senha-da-maria-1","newPassword":"nova-senha-maria","newPasswordConfirmation":"nova-senha-maria"}')
check "troca a senha" 204 "$code"

sleep 2
code=$(status "$BASE/auth/me" -H "Authorization: Bearer $MARIA_TOKEN")
check "token antigo deixa de valer" 401 "$code"

code=$(status -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d '{"identifier":"maria","password":"nova-senha-maria"}')
check "entra com a senha nova" 200 "$code"
MARIA_TOKEN=$(node -e 'console.log(require("/tmp/body.json").data.token)')

echo "— inativação e exclusão"
code=$(status -X POST "$BASE/admin/users/$MARIA/deactivate" -H "Authorization: Bearer $TOKEN")
check "inativa usuário" 200 "$code"

code=$(status "$BASE/auth/me" -H "Authorization: Bearer $MARIA_TOKEN")
check "sessão de inativo para de valer na hora" 401 "$code"

code=$(status -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d '{"identifier":"maria","password":"nova-senha-maria"}')
check "inativo não entra" 403 "$code"

code=$(status "$BASE/admin/users" -H "Authorization: Bearer $TOKEN")
node -e '
const items = require("/tmp/body.json").data.items;
const maria = items.find((i) => i.user === "maria");
if (!maria || !maria.deactivatedAt) { console.log("  FALHA deactivatedAt não voltou na listagem"); process.exit(1) }
console.log("  ok   listagem marca o inativo com deactivatedAt");
' || fail=$((fail+1))

code=$(status -X POST "$BASE/admin/users/$MARIA/activate" -H "Authorization: Bearer $TOKEN")
check "reativa usuário" 200 "$code"

code=$(status -X DELETE "$BASE/admin/users/$MARIA" -H "Authorization: Bearer $TOKEN")
check "exclui usuário" 204 "$code"

code=$(status -X POST "$BASE/auth/login" -H 'Content-Type: application/json' \
  -d '{"identifier":"maria","password":"nova-senha-maria"}')
check "excluído não entra" 401 "$code"

code=$(status "$BASE/admin/users?includeDeleted=false" -H "Authorization: Bearer $TOKEN")
node -e '
const items = require("/tmp/body.json").data.items;
if (items.some((i) => i.user === "maria")) { console.log("  FALHA excluído apareceu sem includeDeleted"); process.exit(1) }
console.log("  ok   excluído fica fora da lista por padrão");
' || fail=$((fail+1))

code=$(status "$BASE/admin/users?includeDeleted=true" -H "Authorization: Bearer $TOKEN")
node -e '
const items = require("/tmp/body.json").data.items;
const maria = items.find((i) => i.user === "maria");
if (!maria || !maria.deletedAt) { console.log("  FALHA includeDeleted não trouxe o excluído"); process.exit(1) }
console.log("  ok   includeDeleted traz o excluído com deletedAt");
' || fail=$((fail+1))

code=$(status -X POST "$BASE/admin/users" -H "Authorization: Bearer $TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{"user":"maria","email":"nova@exemplo.com","role":"user","password":"senha-qualquer-1"}')
check "usuário de excluído segue reservado" 409 "$code"

echo "— rota inexistente"
code=$(status "$BASE/nao-existe")
check "404 com corpo de erro" 404 "$code"

echo
echo "$pass ok, $fail falha(s)"
[ "$fail" -eq 0 ]
