import { randomUUID } from "node:crypto"
import { Router } from "express"
import { COLLECTIONS, db } from "../../config/firebase"
import { now } from "../../lib/dates"
import { HttpError } from "../../lib/http-error"
import { noContent, ok } from "../../lib/respond"
import { param, validate, validatedQuery } from "../../lib/validate"
import { auth, requireAuth } from "../../middleware/auth"
import { idParamSchema } from "../users/users.schemas"
import { removeObjects } from "../uploads/storage"
import {
  listTutorialsSchema,
  publishSchema,
  toTutorialDto,
  tutorialInputSchema,
  type SheetDoc,
  type TutorialDoc,
} from "./tutorials.schemas"

const tutorials = () => db.collection(COLLECTIONS.tutorials)

type TutorialInput = ReturnType<typeof tutorialInputSchema.parse>

/** A ordem das folhas e a ordem do array recebido. Nada de campo `order`. */
function toSheetDocs(input: TutorialInput["sheets"]): SheetDoc[] {
  return input.map((sheet) => ({
    id: randomUUID(),
    caption: sheet.caption,
    tip: sheet.tip?.trim() ? sheet.tip.trim() : null,
    imageUrl: sheet.imageUrl,
    storagePath: sheet.storagePath ?? null,
  }))
}

/* ------------------------------------------------------------------ */
/* Catalogo publico                                                    */
/* ------------------------------------------------------------------ */

export const publicTutorialRoutes = Router()

publicTutorialRoutes.get("/", validate({ query: listTutorialsSchema }), async (req, res) => {
  const options = validatedQuery<{ area?: string; limit: number }>(req)

  let query = tutorials()
    .where("deletedAt", "==", null)
    .where("published", "==", true)
    .orderBy("createdAt", "desc") as FirebaseFirestore.Query

  if (options.area) query = query.where("area", "==", options.area)

  const snapshot = await query.limit(options.limit).get()
  const items = snapshot.docs.map((document) =>
    toTutorialDto(document.id, document.data() as TutorialDoc),
  )

  // Cache curto na borda: o catalogo muda pouco e a tela inicial e a mais
  // acessada. `stale-while-revalidate` deixa a pagina abrir na hora mesmo
  // quando o cache acabou de vencer.
  res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
  ok(res, { items, total: items.length })
})

publicTutorialRoutes.get("/:id", validate({ params: idParamSchema }), async (req, res) => {
  const snapshot = await tutorials().doc(param(req, "id")).get()
  const doc = snapshot.data() as TutorialDoc | undefined

  if (!snapshot.exists || !doc || doc.deletedAt || !doc.published) {
    throw HttpError.notFound("Tutorial não encontrado.")
  }

  res.set("Cache-Control", "public, max-age=60, stale-while-revalidate=300")
  ok(res, toTutorialDto(snapshot.id, doc))
})

/* ------------------------------------------------------------------ */
/* Painel                                                              */
/* ------------------------------------------------------------------ */

export const adminTutorialRoutes = Router()

// Qualquer sessao valida edita tutoriais; so a area de usuarios e restrita
// a administradores.
adminTutorialRoutes.use(requireAuth)

adminTutorialRoutes.get("/", async (_req, res) => {
  const snapshot = await tutorials()
    .where("deletedAt", "==", null)
    .orderBy("updatedAt", "desc")
    .limit(300)
    .get()

  const items = snapshot.docs.map((document) =>
    toTutorialDto(document.id, document.data() as TutorialDoc),
  )
  ok(res, { items, total: items.length })
})

adminTutorialRoutes.get("/:id", validate({ params: idParamSchema }), async (req, res) => {
  const snapshot = await tutorials().doc(param(req, "id")).get()
  const doc = snapshot.data() as TutorialDoc | undefined
  if (!snapshot.exists || !doc || doc.deletedAt) {
    throw HttpError.notFound("Tutorial não encontrado.")
  }
  ok(res, toTutorialDto(snapshot.id, doc))
})

adminTutorialRoutes.post("/", validate({ body: tutorialInputSchema }), async (req, res) => {
  const input = req.body as TutorialInput
  const { currentUser } = auth(req)
  const author = { id: currentUser.id, user: currentUser.doc.user }
  const timestamp = now()

  const doc: TutorialDoc = {
    title: input.title,
    description: input.description,
    area: input.area,
    app: input.app,
    coverUrl: input.coverUrl ?? null,
    coverPath: input.coverPath ?? null,
    sheets: toSheetDocs(input.sheets),
    published: input.published,
    createdAt: timestamp,
    updatedAt: timestamp,
    deletedAt: null,
    createdBy: author,
    updatedBy: author,
  }

  const reference = await tutorials().add(doc)
  ok(res, toTutorialDto(reference.id, doc), 201)
})

adminTutorialRoutes.put(
  "/:id",
  validate({ params: idParamSchema, body: tutorialInputSchema }),
  async (req, res) => {
    const input = req.body as TutorialInput
    const { currentUser } = auth(req)
    const reference = tutorials().doc(param(req, "id"))

    const snapshot = await reference.get()
    const current = snapshot.data() as TutorialDoc | undefined
    if (!snapshot.exists || !current || current.deletedAt) {
      throw HttpError.notFound("Tutorial não encontrado.")
    }

    const sheets = toSheetDocs(input.sheets)
    const patch = {
      title: input.title,
      description: input.description,
      area: input.area,
      app: input.app,
      coverUrl: input.coverUrl ?? null,
      coverPath: input.coverPath ?? null,
      sheets,
      published: input.published,
      updatedAt: now(),
      updatedBy: { id: currentUser.id, user: currentUser.doc.user },
    }

    await reference.update(patch)

    // Imagens que sairam do tutorial nesta edicao viram lixo no Storage.
    // Apagar aqui evita a conta crescer sozinha com folhas trocadas.
    const keptPaths = new Set(
      [...sheets.map((sheet) => sheet.storagePath), patch.coverPath].filter(
        (path): path is string => Boolean(path),
      ),
    )
    const orphaned = [
      ...(current.sheets ?? []).map((sheet) => sheet.storagePath),
      current.coverPath,
    ].filter((path): path is string => Boolean(path) && !keptPaths.has(path as string))

    await removeObjects(orphaned)

    ok(res, toTutorialDto(snapshot.id, { ...current, ...patch }))
  },
)

adminTutorialRoutes.patch(
  "/:id/publish",
  validate({ params: idParamSchema, body: publishSchema }),
  async (req, res) => {
    const reference = tutorials().doc(param(req, "id"))
    const snapshot = await reference.get()
    const current = snapshot.data() as TutorialDoc | undefined
    if (!snapshot.exists || !current || current.deletedAt) {
      throw HttpError.notFound("Tutorial não encontrado.")
    }
    if (req.body.published && (current.sheets ?? []).length === 0) {
      throw HttpError.conflict("Um tutorial sem folhas não pode ser publicado.")
    }

    const patch = { published: Boolean(req.body.published), updatedAt: now() }
    await reference.update(patch)
    ok(res, toTutorialDto(snapshot.id, { ...current, ...patch }))
  },
)

adminTutorialRoutes.delete("/:id", validate({ params: idParamSchema }), async (req, res) => {
  const reference = tutorials().doc(param(req, "id"))
  const snapshot = await reference.get()
  if (!snapshot.exists) throw HttpError.notFound("Tutorial não encontrado.")

  // Exclusao logica: as imagens ficam no Storage, entao dá para recuperar o
  // tutorial inteiro depois se alguem apagar por engano.
  await reference.update({ deletedAt: now(), published: false, updatedAt: now() })
  noContent(res)
})
