import type { Timestamp } from "firebase-admin/firestore"
import { toIso } from "../../lib/dates"

export type Role = "user" | "admin"

/** Formato guardado no Firestore. */
export interface UserDoc {
  user: string
  /** Copia em minusculas, usada para busca e para garantir unicidade. */
  userLower: string
  email: string
  emailLower: string
  role: Role
  passwordHash: string
  createdAt: Timestamp
  updatedAt: Timestamp
  passwordChangedAt: Timestamp | null
  deactivatedAt: Timestamp | null
  deletedAt: Timestamp | null
  failedLoginAttempts: number
  lockedUntil: Timestamp | null
}

/** Formato devolvido pela API. Nunca inclui o hash da senha. */
export interface UserDto {
  id: string
  user: string
  email: string
  role: Role
  createdAt: string | null
  updatedAt: string | null
  passwordChangedAt: string | null
  deactivatedAt: string | null
  deletedAt: string | null
}

export function toUserDto(id: string, doc: UserDoc): UserDto {
  return {
    id,
    user: doc.user,
    email: doc.email,
    role: doc.role,
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
    passwordChangedAt: toIso(doc.passwordChangedAt),
    deactivatedAt: toIso(doc.deactivatedAt),
    deletedAt: toIso(doc.deletedAt),
  }
}

export function isUsable(doc: UserDoc): boolean {
  return !doc.deletedAt && !doc.deactivatedAt
}
