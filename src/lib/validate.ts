import type { NextFunction, Request, RequestHandler, Response } from "express"
import type { ZodError, ZodType } from "zod"
import { HttpError } from "./http-error"

/**
 * Achata os problemas do zod em campo para mensagem, que e o formato que o
 * formulario do app espera. So a primeira mensagem de cada campo entra: a
 * tela mostra uma linha por campo, e a primeira e a que precisa ser
 * corrigida agora.
 *
 * Caminho aninhado vira `sheets.0.caption` — a chave que o editor de
 * tutoriais usa para apontar a folha errada.
 */
export function toFieldErrors(error: ZodError): Record<string, string> {
  const fields: Record<string, string> = {}

  for (const issue of error.issues) {
    const key = issue.path.map((part) => String(part)).join(".") || "_"
    if (!(key in fields)) fields[key] = issue.message
  }

  return fields
}

interface Schemas {
  body?: ZodType
  query?: ZodType
  params?: ZodType
}

/*
  Em Express 5 `req.query` e um getter sem setter, definido no prototipo da
  requisicao: escrever ali lanca TypeError. Por isso o resultado da
  validacao fica numa chave propria da requisicao, lida por
  `validatedQuery`. `req.body` continua sendo substituido, que e onde as
  rotas esperam encontrar o valor ja convertido.
*/
const VALIDATED_QUERY = Symbol("validatedQuery")
const VALIDATED_PARAMS = Symbol("validatedParams")

interface ValidatedRequest extends Request {
  [VALIDATED_QUERY]?: unknown
  [VALIDATED_PARAMS]?: Record<string, unknown>
}

/**
 * Valida o que chegou antes da rota rodar. O ZodError sobe cru de proposito:
 * quem monta a resposta 422 com a lista de campos e o middleware de erro,
 * num lugar so.
 */
export function validate(schemas: Schemas): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction) => {
    try {
      const request = req as ValidatedRequest

      if (schemas.params) {
        request[VALIDATED_PARAMS] = schemas.params.parse(req.params) as Record<string, unknown>
      }
      if (schemas.query) {
        request[VALIDATED_QUERY] = schemas.query.parse(req.query)
      }
      if (schemas.body) {
        req.body = schemas.body.parse(req.body ?? {})
      }

      next()
    } catch (error) {
      next(error)
    }
  }
}

/**
 * A query depois do esquema: numero como numero, booleano como booleano e os
 * valores padrao ja preenchidos. Chamar sem ter passado `validate({ query })`
 * na mesma rota devolve undefined, e e erro de programacao, nao de quem
 * chamou a API.
 */
export function validatedQuery<T>(req: Request): T {
  return (req as ValidatedRequest)[VALIDATED_QUERY] as T
}

/**
 * Parametro de rota, depois da validacao quando houve uma. O `:id` existe
 * sempre que a rota casou; a conferencia aqui e para o caso de alguem usar
 * `param` numa rota que nao declara aquele parametro.
 */
export function param(req: Request, name: string): string {
  const validated = (req as ValidatedRequest)[VALIDATED_PARAMS]
  const value = validated?.[name] ?? req.params[name]

  if (typeof value !== "string" || value.length === 0) {
    throw HttpError.badRequest("Identificador ausente.")
  }

  return value
}
