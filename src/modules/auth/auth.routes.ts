import { Router } from "express"
import { LOGIN_LOCK_MINUTES, MAX_LOGIN_ATTEMPTS } from "../../config/env"
import { HttpError } from "../../lib/http-error"
import { signSession } from "../../lib/jwt"
import { fakeVerify, verifyPassword } from "../../lib/password"
import { noContent, ok } from "../../lib/respond"
import { validate } from "../../lib/validate"
import { auth, requireAuth } from "../../middleware/auth"
import {
  changePasswordSchema,
  loginSchema,
} from "../users/users.schemas"
import {
  clearFailedLogins,
  findByIdentifier,
  registerFailedLogin,
  setPassword,
} from "../users/users.repository"
import { toUserDto } from "../users/users.types"

export const authRoutes = Router()

/*
  Mensagem unica para usuario inexistente e senha errada: dizer qual dos dois
  falhou entrega a lista de logins validos para quem esta tentando adivinhar.
*/
const GENERIC_FAILURE = "Usuário ou senha incorretos."

authRoutes.post("/login", validate({ body: loginSchema }), async (req, res) => {
  const { identifier, password } = req.body as { identifier: string; password: string }

  const record = await findByIdentifier(identifier)

  if (!record) {
    // Gasta o mesmo tempo de um bcrypt real, para o tempo de resposta nao
    // diferenciar "nao existe" de "senha errada".
    await fakeVerify(password)
    throw HttpError.unauthorized(GENERIC_FAILURE)
  }

  const { id, doc } = record

  if (doc.deletedAt) throw HttpError.unauthorized(GENERIC_FAILURE)
  if (doc.deactivatedAt) {
    throw HttpError.forbidden("Este acesso está inativo. Fale com um administrador.")
  }

  if (doc.lockedUntil && doc.lockedUntil.toMillis() > Date.now()) {
    const minutes = Math.max(1, Math.ceil((doc.lockedUntil.toMillis() - Date.now()) / 60_000))
    throw HttpError.tooMany(
      `Muitas tentativas erradas. Tente de novo em ${minutes} minuto(s).`,
    )
  }

  const matches = await verifyPassword(password, doc.passwordHash)
  if (!matches) {
    await registerFailedLogin(id, doc, LOGIN_LOCK_MINUTES, MAX_LOGIN_ATTEMPTS)
    throw HttpError.unauthorized(GENERIC_FAILURE)
  }

  // Cargo desconhecido significa registro corrompido; melhor recusar do que
  // adivinhar uma permissao.
  if (doc.role !== "user" && doc.role !== "admin") {
    throw HttpError.forbidden("Este acesso está sem cargo definido. Fale com um administrador.")
  }

  if ((doc.failedLoginAttempts ?? 0) > 0 || doc.lockedUntil) {
    await clearFailedLogins(id)
  }

  const token = signSession({ id, role: doc.role, user: doc.user, email: doc.email })
  ok(res, { token, user: toUserDto(id, doc) })
})

authRoutes.get("/me", requireAuth, async (req, res) => {
  const { currentUser } = auth(req)
  ok(res, toUserDto(currentUser.id, currentUser.doc))
})

authRoutes.post(
  "/change-password",
  requireAuth,
  validate({ body: changePasswordSchema }),
  async (req, res) => {
    const { currentUser } = auth(req)
    const { currentPassword, newPassword } = req.body as {
      currentPassword: string
      newPassword: string
    }

    const matches = await verifyPassword(currentPassword, currentUser.doc.passwordHash)
    if (!matches) {
      throw HttpError.unprocessable("A senha atual está incorreta.", {
        currentPassword: "A senha atual está incorreta.",
      })
    }

    await setPassword(currentUser.id, newPassword)
    // 204 de proposito: o token que veio nesta chamada acabou de ser
    // invalidado, entao nao ha sessao para devolver.
    noContent(res)
  },
)
