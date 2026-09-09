import { getApps, initializeApp } from "firebase-admin/app"
import { getFirestore } from "firebase-admin/firestore"
import { getStorage } from "firebase-admin/storage"
import { getStorageBucket } from "./env"

if (getApps().length === 0) {
  // Sem storageBucket explicito, o Admin SDK usa o bucket padrao do projeto
  // (lido de FIREBASE_CONFIG dentro do Cloud Functions).
  initializeApp({ storageBucket: getStorageBucket() })
}

export const db = getFirestore()

db.settings({ ignoreUndefinedProperties: true })

/**
 * Resolvido sob demanda, e nao no carregamento do modulo: rotas e scripts que
 * so tocam o Firestore (o seed do primeiro admin, por exemplo) precisam
 * funcionar sem nenhum bucket configurado.
 */
let cachedBucket: ReturnType<ReturnType<typeof getStorage>["bucket"]> | null = null

export function getBucket() {
  if (!cachedBucket) cachedBucket = getStorage().bucket()
  return cachedBucket
}

export const COLLECTIONS = {
  users: "users",
  tutorials: "tutorials",
} as const
