import {
  JsonWebTokenError,
  TokenExpiredError,
  sign,
  verify,
  type SignOptions,
} from "jsonwebtoken"
import { getJwtExpiresIn, getJwtSecret } from "../config/env"
import type { Role } from "../modules/users/users.types"
import { HttpError } from "./http-error"

/**
 * O conteudo do token. `sub` e o id do documento em `users`.
 *
 * `user`, `email` e `role` estao aqui so para evitar uma leitura em telas que
 * precisam apenas do nome de quem entrou. Para decidir permissao, vale o que
 * esta no banco: middleware/auth.ts recarrega o usuario e sobrescreve o
 * `role` do token antes de qualquer rota rodar.
 */
export interface SessionPayload {
  sub: string
  role: Role
  user: string
  email: string
  /** Emitido em, em segundos. Comparado com `passwordChangedAt`. */
  iat: number
  /** Expira em, em segundos. */
  exp: number
}

export function signSession(input: {
  id: string
  role: Role
  user: string
  email: string
}): string {
  return sign({ role: input.role, user: input.user, email: input.email }, getJwtSecret(), {
    algorithm: "HS256",
    subject: input.id,
    // O tipo de `expiresIn` e um literal do tipo "12h", e este valor vem de
    // variavel de ambiente — nao ha como conferir na compilacao. Valor
    // malformado faz o proprio `sign` lancar, no primeiro login.
    expiresIn: getJwtExpiresIn() as SignOptions["expiresIn"],
  })
}

/**
 * `algorithms` fixo em HS256 nao e detalhe: sem essa lista, a biblioteca
 * aceitaria um token com `alg: none`, que qualquer pessoa monta a mao.
 */
export function verifySession(token: string): SessionPayload {
  let payload: unknown

  try {
    payload = verify(token, getJwtSecret(), { algorithms: ["HS256"] })
  } catch (error) {
    if (error instanceof TokenExpiredError) {
      throw HttpError.unauthorized("Sua sessão expirou. Entre de novo.")
    }
    if (error instanceof JsonWebTokenError) throw HttpError.unauthorized()
    // Segredo ausente ou curto demais cai aqui. E erro de configuracao
    // nossa, nao credencial invalida: sobe como 500 e vai para o log.
    throw error
  }

  return toSession(payload)
}

/**
 * Token assinado por nos, mas sem os campos esperados, e token de uma versao
 * anterior do formato. Recusar e mais seguro do que preencher no chute — um
 * `role` faltando viraria permissao adivinhada.
 */
function toSession(payload: unknown): SessionPayload {
  const claims = (payload ?? {}) as Record<string, unknown>
  const { sub, role, user, email, iat, exp } = claims

  if (
    typeof sub !== "string" ||
    sub.length === 0 ||
    (role !== "user" && role !== "admin") ||
    typeof user !== "string" ||
    typeof email !== "string" ||
    typeof iat !== "number" ||
    typeof exp !== "number"
  ) {
    throw HttpError.unauthorized("Sua sessão não é mais válida. Entre de novo.")
  }

  return { sub, role, user, email, iat, exp }
}
