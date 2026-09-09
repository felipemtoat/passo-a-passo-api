import type { Response } from "express"

/**
 * Todo sucesso sai embrulhado em `{ data }`, e todo erro em `{ error }` (ver
 * middleware/error.ts). O cliente sempre sabe onde olhar, e da para
 * acrescentar metadado ao lado de `data` depois sem quebrar quem consome.
 */
export function ok<T>(res: Response, data: T, status = 200): void {
  res.status(status).json({ data })
}

/** 204 nao leva corpo — um `{ data: null }` aqui seria descartado no caminho. */
export function noContent(res: Response): void {
  res.status(204).end()
}
