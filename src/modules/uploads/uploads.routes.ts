import { Router } from "express"
import multer from "multer"
import { HttpError } from "../../lib/http-error"
import { ok } from "../../lib/respond"
import { auth, requireAuth } from "../../middleware/auth"
import {
  ACCEPTED_MIME_TYPES,
  MAX_FILES_PER_REQUEST,
  MAX_FILE_BYTES,
  storeImage,
} from "./storage"

export const uploadRoutes = Router()

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES_PER_REQUEST },
  fileFilter: (_req, file, callback) => {
    if (!ACCEPTED_MIME_TYPES.includes(file.mimetype)) {
      callback(HttpError.badRequest(`"${file.originalname}" não é JPG, PNG ou WEBP.`))
      return
    }
    callback(null, true)
  },
})

/**
 * O `Content-Type` declarado no envio nao prova nada: quem chama a API pode
 * escrever o que quiser ali. Conferimos os primeiros bytes do arquivo, que
 * sao o formato de verdade.
 */
function sniffImageType(buffer: Buffer): string | null {
  if (buffer.length < 12) return null
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return "image/jpeg"
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47
  ) {
    return "image/png"
  }
  if (
    buffer.toString("ascii", 0, 4) === "RIFF" &&
    buffer.toString("ascii", 8, 12) === "WEBP"
  ) {
    return "image/webp"
  }
  return null
}

uploadRoutes.post("/", requireAuth, upload.array("files"), async (req, res) => {
  const files = (req.files as Express.Multer.File[] | undefined) ?? []
  if (files.length === 0) {
    throw HttpError.badRequest("Nenhuma imagem foi enviada.")
  }

  const { currentUser } = auth(req)

  const stored = []
  for (const file of files) {
    const actualType = sniffImageType(file.buffer)
    if (!actualType) {
      throw HttpError.badRequest(
        `"${file.originalname}" não parece ser uma imagem JPG, PNG ou WEBP.`,
      )
    }
    stored.push(
      await storeImage({
        buffer: file.buffer,
        contentType: actualType,
        ownerId: currentUser.id,
      }),
    )
  }

  ok(res, { files: stored }, 201)
})
