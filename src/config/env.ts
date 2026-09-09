import { defineSecret } from "firebase-functions/params"

/**
 * O segredo do JWT vive no Secret Manager. Ao declarar o parametro e amarrar
 * ele na funcao (veja src/index.ts), o Cloud Functions injeta o valor em
 * process.env.JWT_SECRET no momento da execucao. No emulador o valor vem do
 * arquivo .secret.local.
 */
export const jwtSecret = defineSecret("JWT_SECRET")

/**
 * Lido sob demanda, nunca no carregamento do modulo: durante a analise do
 * deploy o Cloud Functions carrega o arquivo sem os segredos disponiveis, e
 * ler no topo faria o deploy falhar.
 */
export function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET
  if (!secret || secret.length < 16) {
    throw new Error(
      "JWT_SECRET ausente ou curto demais. Configure o segredo antes de subir a API.",
    )
  }
  return secret
}

export function getJwtExpiresIn(): string {
  return process.env.JWT_EXPIRES_IN || "12h"
}

export function getCorsOrigins(): string[] {
  const raw = process.env.CORS_ORIGINS || "http://localhost:5173,http://127.0.0.1:5173"
  return raw
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
}

export function getStorageBucket(): string | undefined {
  return process.env.STORAGE_BUCKET || undefined
}

export const REGION = "southamerica-east1"

/** Custo do bcrypt. 12 leva ~250ms num Cloud Function de 512 MiB. */
export const BCRYPT_ROUNDS = 12

/** Depois deste numero de senhas erradas seguidas, a conta trava por um tempo. */
export const MAX_LOGIN_ATTEMPTS = 10
export const LOGIN_LOCK_MINUTES = 15
