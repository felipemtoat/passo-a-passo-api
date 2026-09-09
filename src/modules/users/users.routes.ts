import { Router } from "express"
import { HttpError } from "../../lib/http-error"
import { noContent, ok } from "../../lib/respond"
import { param, validate, validatedQuery } from "../../lib/validate"
import { auth, requireAuth, requireRole } from "../../middleware/auth"
import {
  createUser,
  countAdmins,
  listUsers,
  requireById,
  setActive,
  setPassword,
  softDelete,
  updateUser,
} from "./users.repository"
import {
  createUserSchema,
  idParamSchema,
  listUsersSchema,
  setPasswordSchema,
  updateUserSchema,
} from "./users.schemas"
import { toUserDto } from "./users.types"

export const userRoutes = Router()

userRoutes.use(requireAuth, requireRole("admin"))

/** Impede o administrador de se trancar fora do painel. */
function assertNotSelf(req: Parameters<typeof auth>[0], targetId: string, action: string) {
  if (auth(req).currentUser.id === targetId) {
    throw HttpError.badRequest(`Você não pode ${action} a sua própria conta.`)
  }
}

/** Impede o sistema de ficar sem nenhum administrador ativo. */
async function assertNotLastAdmin(targetId: string) {
  const remaining = await countAdmins(targetId)
  if (remaining === 0) {
    throw HttpError.conflict(
      "Este é o único administrador ativo. Promova outra pessoa antes de seguir.",
    )
  }
}

userRoutes.get("/", validate({ query: listUsersSchema }), async (req, res) => {
  const options = validatedQuery<{
    q: string
    order: "asc" | "desc"
    includeDeleted: boolean
    limit: number
  }>(req)

  const { items, total } = await listUsers({
    search: options.q,
    order: options.order,
    includeDeleted: options.includeDeleted,
    limit: options.limit,
  })

  ok(res, { items: items.map(({ id, doc }) => toUserDto(id, doc)), total })
})

userRoutes.get("/:id", validate({ params: idParamSchema }), async (req, res) => {
  const record = await requireById(param(req, "id"))
  ok(res, toUserDto(record.id, record.doc))
})

userRoutes.post("/", validate({ body: createUserSchema }), async (req, res) => {
  const record = await createUser(req.body)
  ok(res, toUserDto(record.id, record.doc), 201)
})

userRoutes.patch(
  "/:id",
  validate({ params: idParamSchema, body: updateUserSchema }),
  async (req, res) => {
    const target = await requireById(param(req, "id"))

    // Rebaixar-se a "usuário" tiraria o acesso a esta propria tela.
    if (target.id === auth(req).currentUser.id && req.body.role !== "admin") {
      throw HttpError.badRequest("Você não pode retirar o seu próprio cargo de administrador.")
    }
    if (target.doc.role === "admin" && req.body.role !== "admin") {
      await assertNotLastAdmin(target.id)
    }

    const record = await updateUser(param(req, "id"), req.body)
    ok(res, toUserDto(record.id, record.doc))
  },
)

userRoutes.post(
  "/:id/password",
  validate({ params: idParamSchema, body: setPasswordSchema }),
  async (req, res) => {
    await requireById(param(req, "id"))
    await setPassword(param(req, "id"), req.body.password)
    noContent(res)
  },
)

userRoutes.post("/:id/deactivate", validate({ params: idParamSchema }), async (req, res) => {
  assertNotSelf(req, param(req, "id"), "inativar")
  const target = await requireById(param(req, "id"))
  if (target.doc.role === "admin") await assertNotLastAdmin(target.id)

  const record = await setActive(param(req, "id"), false)
  ok(res, toUserDto(record.id, record.doc))
})

userRoutes.post("/:id/activate", validate({ params: idParamSchema }), async (req, res) => {
  const record = await setActive(param(req, "id"), true)
  ok(res, toUserDto(record.id, record.doc))
})

userRoutes.delete("/:id", validate({ params: idParamSchema }), async (req, res) => {
  assertNotSelf(req, param(req, "id"), "excluir")
  const target = await requireById(param(req, "id"))
  if (target.doc.role === "admin") await assertNotLastAdmin(target.id)

  await softDelete(param(req, "id"))
  noContent(res)
})
