import type { Request } from "express"
import { Router } from "express"
import Busboy from "busboy"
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

interface ReceivedFile {
  filename: string
  mimeType: string
  buffer: Buffer
}

/*
  Por que busboy na mao, e nao multer:

  Dentro do Cloud Functions o corpo da requisicao chega ja lido, num Buffer
  em `req.rawBody` (esta no tipo Request de firebase-functions: "the wire
  format representation of the request body"). O multer faz
  `req.pipe(busboy)` — e o stream ja terminou. O busboy nunca ve o
  multipart, aborta com um Error comum (nao um MulterError, entao escapava
  de todos os `instanceof` do middleware de erro) e a resposta saia como 500
  generico.

  Isso passava despercebido no desenvolvimento porque o serve-local.js e um
  servidor Node comum, com stream de verdade: o upload funcionava local e
  falhava publicado.

  Aqui o busboy e alimentado do rawBody quando ele existe, e do stream
  quando nao — assim os dois ambientes usam o mesmo caminho de codigo.
*/
function receiveFiles(req: Request): Promise<ReceivedFile[]> {
  return new Promise((resolve, reject) => {
    let busboy: ReturnType<typeof Busboy>

    try {
      busboy = Busboy({
        headers: req.headers,
        limits: { fileSize: MAX_FILE_BYTES, files: MAX_FILES_PER_REQUEST },
      })
    } catch {
      // Content-Type ausente, ou multipart sem boundary.
      reject(HttpError.badRequest("Não conseguimos ler o formulário de envio."))
      return
    }

    const files: ReceivedFile[] = []
    let settled = false

    function fail(error: unknown) {
      if (settled) return
      settled = true
      reject(error)
    }

    busboy.on("file", (field, stream, info) => {
      // Campo com outro nome nao interessa, mas precisa ser drenado: stream
      // parado trava o parser e a requisicao morre no timeout.
      if (field !== "files") {
        stream.resume()
        return
      }

      const chunks: Buffer[] = []
      stream.on("data", (chunk: Buffer) => chunks.push(chunk))
      stream.on("error", fail)
      stream.on("limit", () => {
        fail(HttpError.badRequest(`"${info.filename}" passou de 8 MB.`))
      })
      stream.on("close", () => {
        if (settled || stream.truncated) return
        files.push({
          filename: info.filename,
          mimeType: info.mimeType,
          buffer: Buffer.concat(chunks),
        })
      })
    })

    busboy.on("filesLimit", () => {
      fail(HttpError.badRequest("Você enviou imagens demais de uma vez."))
    })
    busboy.on("error", fail)
    busboy.on("close", () => {
      if (settled) return
      settled = true
      resolve(files)
    })

    const rawBody = (req as Request & { rawBody?: Buffer }).rawBody
    if (Buffer.isBuffer(rawBody)) busboy.end(rawBody)
    else req.pipe(busboy)
  })
}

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

uploadRoutes.post("/", requireAuth, async (req, res) => {
  const files = await receiveFiles(req)

  if (files.length === 0) {
    throw HttpError.badRequest("Nenhuma imagem foi enviada.")
  }

  const { currentUser } = auth(req)

  const stored = []
  for (const file of files) {
    // Recusa cedo pelo tipo declarado, so para dar mensagem melhor; quem
    // decide de fato e o magic byte logo abaixo.
    if (!ACCEPTED_MIME_TYPES.includes(file.mimeType)) {
      throw HttpError.badRequest(`"${file.filename}" não é JPG, PNG ou WEBP.`)
    }

    const actualType = sniffImageType(file.buffer)
    if (!actualType) {
      throw HttpError.badRequest(
        `"${file.filename}" não parece ser uma imagem JPG, PNG ou WEBP.`,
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
