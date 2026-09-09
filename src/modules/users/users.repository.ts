import { FieldValue, Timestamp } from "firebase-admin/firestore"
import { COLLECTIONS, db } from "../../config/firebase"
import { HttpError } from "../../lib/http-error"
import { now } from "../../lib/dates"
import { hashPassword } from "../../lib/password"
import type { Role, UserDoc } from "./users.types"

const users = () => db.collection(COLLECTIONS.users)

export interface UserRecord {
  id: string
  doc: UserDoc
}

export async function findById(id: string): Promise<UserRecord | null> {
  const snapshot = await users().doc(id).get()
  if (!snapshot.exists) return null
  return { id: snapshot.id, doc: snapshot.data() as UserDoc }
}

export async function requireById(id: string): Promise<UserRecord> {
  const record = await findById(id)
  if (!record) throw HttpError.notFound("Usuário não encontrado.")
  return record
}

/**
 * Login aceita usuario ou e-mail. As duas buscas usam os campos em
 * minusculas, entao "Maria" e "maria@x.com" encontram o mesmo registro
 * independente de como a pessoa digitou.
 */
export async function findByIdentifier(identifier: string): Promise<UserRecord | null> {
  const needle = identifier.trim().toLowerCase()
  const field = needle.includes("@") ? "emailLower" : "userLower"
  const snapshot = await users().where(field, "==", needle).limit(1).get()
  if (snapshot.empty) return null
  const document = snapshot.docs[0]
  return { id: document.id, doc: document.data() as UserDoc }
}

/**
 * Usuario e e-mail sao reservados mesmo depois da exclusao logica: liberar
 * um login excluido permitiria recriar alguem com a mesma identidade e
 * confundir o historico.
 */
async function assertAvailable(
  transaction: FirebaseFirestore.Transaction,
  { userLower, emailLower, exceptId }: { userLower: string; emailLower: string; exceptId?: string },
) {
  const fields: Record<string, string> = {}

  const [byUser, byEmail] = await Promise.all([
    transaction.get(users().where("userLower", "==", userLower).limit(2)),
    transaction.get(users().where("emailLower", "==", emailLower).limit(2)),
  ])

  if (byUser.docs.some((document) => document.id !== exceptId)) {
    fields.user = "Este usuário já está em uso."
  }
  if (byEmail.docs.some((document) => document.id !== exceptId)) {
    fields.email = "Este e-mail já está em uso."
  }

  if (Object.keys(fields).length > 0) {
    throw HttpError.conflict("Usuário ou e-mail já cadastrado.", fields)
  }
}

export async function createUser(input: {
  user: string
  email: string
  role: Role
  password: string
}): Promise<UserRecord> {
  const passwordHash = await hashPassword(input.password)
  const timestamp = now()
  const reference = users().doc()

  const doc: UserDoc = {
    user: input.user,
    userLower: input.user.toLowerCase(),
    email: input.email,
    emailLower: input.email.toLowerCase(),
    role: input.role,
    passwordHash,
    createdAt: timestamp,
    updatedAt: timestamp,
    passwordChangedAt: timestamp,
    deactivatedAt: null,
    deletedAt: null,
    failedLoginAttempts: 0,
    lockedUntil: null,
  }

  await db.runTransaction(async (transaction) => {
    await assertAvailable(transaction, {
      userLower: doc.userLower,
      emailLower: doc.emailLower,
    })
    transaction.set(reference, doc)
  })

  return { id: reference.id, doc }
}

export async function updateUser(
  id: string,
  input: { user: string; email: string; role: Role },
): Promise<UserRecord> {
  const reference = users().doc(id)

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(reference)
    if (!snapshot.exists) throw HttpError.notFound("Usuário não encontrado.")
    const current = snapshot.data() as UserDoc
    if (current.deletedAt) {
      throw HttpError.conflict("Este usuário foi excluído e não pode ser editado.")
    }

    await assertAvailable(transaction, {
      userLower: input.user.toLowerCase(),
      emailLower: input.email.toLowerCase(),
      exceptId: id,
    })

    transaction.update(reference, {
      user: input.user,
      userLower: input.user.toLowerCase(),
      email: input.email,
      emailLower: input.email.toLowerCase(),
      role: input.role,
      updatedAt: now(),
    })
  })

  return requireById(id)
}

export async function setPassword(id: string, password: string): Promise<UserRecord> {
  const passwordHash = await hashPassword(password)
  const timestamp = now()

  // passwordChangedAt derruba os tokens emitidos antes desta troca; ver
  // src/middleware/auth.ts.
  await users().doc(id).update({
    passwordHash,
    passwordChangedAt: timestamp,
    updatedAt: timestamp,
    failedLoginAttempts: 0,
    lockedUntil: null,
  })

  return requireById(id)
}

export async function setActive(id: string, active: boolean): Promise<UserRecord> {
  const record = await requireById(id)
  if (record.doc.deletedAt) {
    throw HttpError.conflict("Este usuário foi excluído.")
  }

  await users()
    .doc(id)
    .update({
      deactivatedAt: active ? null : now(),
      updatedAt: now(),
      ...(active ? { failedLoginAttempts: 0, lockedUntil: null } : {}),
    })

  return requireById(id)
}

/** Exclusao logica: o documento fica, com a data preenchida. */
export async function softDelete(id: string): Promise<void> {
  const record = await requireById(id)
  if (record.doc.deletedAt) return
  await users().doc(id).update({ deletedAt: now(), updatedAt: now() })
}

export async function registerFailedLogin(id: string, doc: UserDoc, lockMinutes: number, max: number) {
  const attempts = (doc.failedLoginAttempts ?? 0) + 1
  await users()
    .doc(id)
    .update({
      failedLoginAttempts: attempts,
      lockedUntil:
        attempts >= max ? Timestamp.fromMillis(Date.now() + lockMinutes * 60_000) : null,
    })
}

export async function clearFailedLogins(id: string) {
  await users().doc(id).update({ failedLoginAttempts: 0, lockedUntil: FieldValue.delete() })
}

export interface ListOptions {
  search: string
  order: "asc" | "desc"
  includeDeleted: boolean
  limit: number
}

/**
 * O Firestore nao faz busca por trecho de texto. Como a colecao de usuarios
 * e do tamanho de uma equipe, buscamos a pagina ordenada e filtramos em
 * memoria. Se um dia isso passar de alguns milhares de registros, o caminho
 * e um indice de busca externo, nao paginacao aqui.
 */
export async function listUsers(options: ListOptions): Promise<{ items: UserRecord[]; total: number }> {
  let query: FirebaseFirestore.Query = users()
  if (!options.includeDeleted) query = query.where("deletedAt", "==", null)

  const snapshot = await query.orderBy("createdAt", options.order).limit(options.limit).get()

  const all = snapshot.docs.map((document) => ({
    id: document.id,
    doc: document.data() as UserDoc,
  }))

  const needle = options.search.trim().toLowerCase()
  const items = needle
    ? all.filter(
        ({ doc }) => doc.userLower.includes(needle) || doc.emailLower.includes(needle),
      )
    : all

  return { items, total: items.length }
}

export async function countAdmins(exceptId?: string): Promise<number> {
  const snapshot = await users()
    .where("role", "==", "admin")
    .where("deletedAt", "==", null)
    .where("deactivatedAt", "==", null)
    .get()
  return snapshot.docs.filter((document) => document.id !== exceptId).length
}
