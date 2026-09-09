import { Timestamp } from "firebase-admin/firestore"

/**
 * Um unico lugar cria "agora". O tipo gravado no Firestore e sempre
 * Timestamp, nunca Date nem numero — misturar os tres na mesma colecao
 * quebra ordenacao e comparacao mais tarde.
 */
export function now(): Timestamp {
  return Timestamp.now()
}

/**
 * Timestamp para ISO 8601, que e o formato de data que a API devolve.
 * Campo nulo ou ausente vira null: documento gravado antes de um campo novo
 * existir nao pode derrubar a resposta.
 */
export function toIso(value: Timestamp | null | undefined): string | null {
  if (!value) return null
  return value.toDate().toISOString()
}
