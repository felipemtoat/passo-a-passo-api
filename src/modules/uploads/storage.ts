import { randomUUID } from "node:crypto"
import { logger } from "firebase-functions"
import { getBucket } from "../../config/firebase"

export const ACCEPTED_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"]
export const MAX_FILE_BYTES = 8 * 1024 * 1024
export const MAX_FILES_PER_REQUEST = 31

export interface StoredObject {
  url: string
  path: string
  contentType: string
  size: number
}

function extensionFor(contentType: string): string {
  if (contentType === "image/png") return "png"
  if (contentType === "image/webp") return "webp"
  return "jpg"
}

/**
 * Grava o arquivo e devolve uma URL de download do Firebase Storage.
 *
 * Por que nao `makePublic()`: buckets criados hoje vem com acesso uniforme no
 * nivel do bucket (UBLA), e nesse modo a ACL por objeto e recusada. Gravar o
 * metadado `firebaseStorageDownloadTokens` produz uma URL permanente que
 * funciona com UBLA e mantem as regras do Storage fechadas para o cliente.
 * Trocar o token no metadado revoga a URL.
 */
export async function storeImage(input: {
  buffer: Buffer
  contentType: string
  ownerId: string
}): Promise<StoredObject> {
  const token = randomUUID()
  const path = `tutorials/${input.ownerId}/${randomUUID()}.${extensionFor(input.contentType)}`
  const bucket = getBucket()
  const file = bucket.file(path)

  await file.save(input.buffer, {
    resumable: false,
    contentType: input.contentType,
    metadata: {
      contentType: input.contentType,
      cacheControl: "public, max-age=31536000, immutable",
      metadata: { firebaseStorageDownloadTokens: token },
    },
  })

  const url = `https://firebasestorage.googleapis.com/v0/b/${bucket.name}/o/${encodeURIComponent(
    path,
  )}?alt=media&token=${token}`

  return { url, path, contentType: input.contentType, size: input.buffer.byteLength }
}

/**
 * Remove objetos que ficaram sem tutorial. Falha aqui nao derruba a
 * requisicao: o registro no Firestore ja foi salvo, e um objeto orfao e um
 * problema de custo, nao de correcao.
 */
export async function removeObjects(paths: string[]): Promise<void> {
  if (paths.length === 0) return
  await Promise.all(
    paths.map(async (path) => {
      try {
        await getBucket().file(path).delete({ ignoreNotFound: true })
      } catch (error) {
        logger.warn("Não foi possível remover o arquivo do Storage", { path, error })
      }
    }),
  )
}
