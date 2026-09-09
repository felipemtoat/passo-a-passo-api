import type { NextFunction, Request, Response } from "express"
import { logger } from "firebase-functions"
import { MulterError } from "multer"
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

  if (error instanceof MulterError) {
    const message =
      error.code === "LIMIT_FILE_SIZE"
        ? "Alguma imagem passou de 8 MB."
        : error.code === "LIMIT_FILE_COUNT"
          ? "Você enviou imagens demais de uma vez."
          : "Não conseguimos receber os arquivos enviados."
    res.status(400).json({ error: { code: "upload_error", message, fields: {} } })
    return
  }

  logger.error("Erro não tratado", { path: req.path, error })
  res.status(500).json({
    error: {
      code: "internal_error",
      message: "Algo deu errado do nosso lado. Tente novamente.",
      fields: {},
    },
  })
}
