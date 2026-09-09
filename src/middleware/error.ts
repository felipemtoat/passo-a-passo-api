import type { NextFunction, Request, Response } from "express"
import { logger } from "firebase-functions"
import { ZodError } from "zod"
import { HttpError } from "../lib/http-error"
import { toFieldErrors } from "../lib/validate"

export function notFoundHandler(req: Request, res: Response) {
  res.status(404).json({
    error: {
      code: "not_found",
      message: `Rota ${req.method} ${req.path} não existe.`,
      fields: {},
    },
  })
}

/**
 * Unico lugar que monta resposta de erro. Erro conhecido sai com mensagem
 * util; qualquer outra coisa sai como 500 genérico e vai inteira para o log,
 * para nao vazar detalhe de implementacao na resposta.
 */
export function errorHandler(
  error: unknown,
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (res.headersSent) return next(error)

  if (error instanceof HttpError) {
    if (error.status >= 500) logger.error(error.message, { path: req.path, error })
    res.status(error.status).json({
      error: { code: error.code, message: error.message, fields: error.fields },
    })
    return
  }

  if (error instanceof ZodError) {
    res.status(422).json({
      error: {
        code: "validation_error",
        message: "Revise os campos enviados.",
        fields: toFieldErrors(error),
      },
    })
    return
  }

  /*
    `message` e `stack` de um Error nao sao enumeraveis, entao passar o erro
    inteiro para o logger gravava so "{}" — foi o que escondeu a causa de um
    500 na rota de upload. Extrair na mao e o que faz o log servir para algo.
  */
  logger.error("Erro não tratado", {
    path: req.path,
    method: req.method,
    name: error instanceof Error ? error.name : typeof error,
    message: error instanceof Error ? error.message : String(error),
    stack: error instanceof Error ? error.stack : undefined,
  })
  res.status(500).json({
    error: {
      code: "internal_error",
      message: "Algo deu errado do nosso lado. Tente novamente.",
      fields: {},
    },
  })
}
