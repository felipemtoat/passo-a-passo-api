import type { NextFunction, Request, Response } from "express"
import { HttpError } from "../lib/http-error"
import { verifySession, type SessionPayload } from "../lib/jwt"
import { findById } from "../modules/users/users.repository"
import type { Role, UserDoc } from "../modules/users/users.types"

export interface AuthenticatedRequest extends Request {
  session: SessionPayload
  currentUser: { id: string; doc: UserDoc }
}

function readToken(req: Request): string {
  const header = req.header("authorization") ?? ""
  const [scheme, token] = header.split(" ")
  if (scheme?.toLowerCase() !== "bearer" || !token) throw HttpError.unauthorized()
  return token.trim()
}

/**
 * Valida o token e recarrega o usuario do banco a cada requisicao. Isso custa
 * uma leitura, e paga por ela: excluir, inativar, rebaixar de cargo ou trocar
 * a senha de alguem passa a valer na hora, sem esperar o token expirar.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  try {
    const session = verifySession(readToken(req))
    const record = await findById(session.sub)

    if (!record) throw HttpError.unauthorized()
    if (record.doc.deletedAt) throw HttpError.unauthorized("Este acesso foi excluído.")
    if (record.doc.deactivatedAt) throw HttpError.unauthorized("Este acesso está inativo.")

    // Token emitido antes da ultima troca de senha nao vale mais. Um segundo
    // de folga porque o `iat` do JWT tem resolucao de segundos.
    const changedAt = record.doc.passwordChangedAt
    if (changedAt && session.iat + 1 < Math.floor(changedAt.toMillis() / 1000)) {
      throw HttpError.unauthorized("A senha mudou. Entre de novo.")
    }

    const authenticated = req as AuthenticatedRequest
    // O cargo que vale e o do banco, nao o que estava dentro do token.
    authenticated.session = { ...session, role: record.doc.role }
    authenticated.currentUser = record
    next()
  } catch (error) {
    next(error)
  }
}

export function requireRole(role: Role) {
  return (req: Request, _res: Response, next: NextFunction) => {
    const { session } = req as AuthenticatedRequest
    if (!session) return next(HttpError.unauthorized())
    if (role === "admin" && session.role !== "admin") {
      return next(HttpError.forbidden("Esta área é só para administradores."))
    }
    return next()
  }
}

export function auth(req: Request): AuthenticatedRequest {
  return req as AuthenticatedRequest
}
