/*
  Cria o primeiro administrador. Rode uma vez, por fora do painel — sem isso
  nao existe ninguem para entrar e criar os outros acessos.

  Emulador:
    FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
    ADMIN_USER=admin ADMIN_EMAIL=admin@exemplo.com ADMIN_PASSWORD='senha-forte' \
    pnpm seed:admin

  Producao:
    GOOGLE_APPLICATION_CREDENTIALS=./service-account.json \
    ADMIN_USER=... ADMIN_EMAIL=... ADMIN_PASSWORD='...' \
    pnpm seed:admin
*/
import { createUser, findByIdentifier } from "../modules/users/users.repository"

async function main() {
  const user = process.env.ADMIN_USER?.trim()
  const email = process.env.ADMIN_EMAIL?.trim()
  const password = process.env.ADMIN_PASSWORD

  if (!user || !email || !password) {
    throw new Error("Informe ADMIN_USER, ADMIN_EMAIL e ADMIN_PASSWORD.")
  }
  if (password.length < 8) {
    throw new Error("ADMIN_PASSWORD precisa de pelo menos 8 caracteres.")
  }

  const existing = (await findByIdentifier(email)) ?? (await findByIdentifier(user))
  if (existing) {
    console.log(`Já existe um acesso com esse usuário ou e-mail (id ${existing.id}).`)
    console.log("Para trocar a senha dele, use o painel ou o Console do Firebase.")
    return
  }

  const created = await createUser({ user, email, role: "admin", password })
  console.log(`Administrador criado: ${created.doc.user} <${created.doc.email}>`)
  console.log(`Id: ${created.id}`)
  console.log("Entre em /admin/entrar e troque a senha na primeira sessão.")
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error instanceof Error ? error.message : error)
    process.exit(1)
  })
