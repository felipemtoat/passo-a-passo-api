import type { Timestamp } from "firebase-admin/firestore"
import { z } from "zod"
import { AREA_IDS } from "../../lib/areas"
import { toIso } from "../../lib/dates"
import { downloadHost } from "../uploads/storage"

export interface SheetDoc {
  id: string
  caption: string
  tip: string | null
  imageUrl: string
  storagePath: string | null
}

export interface TutorialDoc {
  title: string
  description: string
  area: string
  app: string
  coverUrl: string | null
  coverPath: string | null
  sheets: SheetDoc[]
  published: boolean
  createdAt: Timestamp
  updatedAt: Timestamp
  deletedAt: Timestamp | null
  createdBy: { id: string; user: string } | null
  updatedBy: { id: string; user: string } | null
}

export interface TutorialDto {
  id: string
  title: string
  description: string
  area: string
  app: string
  coverUrl: string | null
  coverPath: string | null
  sheets: SheetDoc[]
  published: boolean
  createdAt: string | null
  updatedAt: string | null
  createdBy: { id: string; user: string } | null
}

export function toTutorialDto(id: string, doc: TutorialDoc): TutorialDto {
  return {
    id,
    title: doc.title,
    description: doc.description,
    area: doc.area,
    app: doc.app,
    coverUrl: doc.coverUrl ?? null,
    coverPath: doc.coverPath ?? null,
    sheets: doc.sheets ?? [],
    published: Boolean(doc.published),
    createdAt: toIso(doc.createdAt),
    updatedAt: toIso(doc.updatedAt),
    createdBy: doc.createdBy ?? null,
  }
}

/**
 * A imagem tem que ter vindo do nosso proprio Storage. Sem isso, o painel
 * poderia gravar uma URL qualquer e o catalogo publico passaria a carregar
 * imagem de terceiro.
 *
 * Com o emulador, o Admin SDK grava o arquivo em STORAGE_EMULATOR_HOST, e a
 * URL de download (ver downloadHost em modules/uploads/storage.ts) vem de
 * la, nao do Storage de producao — sem aceitar esse host aqui, nenhum
 * upload local passaria na validacao.
 */
const storageUrlSchema = z
  .string()
  .trim()
  .max(1000)
  .refine(
    (value) =>
      value.startsWith("https://firebasestorage.googleapis.com/") ||
      value.startsWith("https://storage.googleapis.com/") ||
      (Boolean(process.env.STORAGE_EMULATOR_HOST) && value.startsWith(`${downloadHost()}/`)),
    "A imagem precisa ter sido enviada pelo próprio painel.",
  )

export const sheetInputSchema = z.object({
  caption: z
    .string()
    .trim()
    .min(3, "Escreva o que fazer nesta folha.")
    .max(280, "A explicação da folha passou de 280 caracteres."),
  tip: z.string().trim().max(280, "A dica passou de 280 caracteres.").nullish(),
  imageUrl: storageUrlSchema,
  storagePath: z.string().trim().max(500).nullish(),
})

export const tutorialInputSchema = z.object({
  title: z
    .string()
    .trim()
    .min(4, "O título precisa de pelo menos 4 caracteres.")
    .max(120, "O título passou de 120 caracteres."),
  description: z
    .string()
    .trim()
    .min(10, "A descrição precisa de pelo menos 10 caracteres.")
    .max(400, "A descrição passou de 400 caracteres."),
  area: z.enum(AREA_IDS, { error: () => ({ message: "Escolha um assunto da lista." }) }),
  app: z
    .string()
    .trim()
    .max(60, "O nome do aplicativo passou de 60 caracteres.")
    .optional()
    .default(""),
  published: z.boolean().optional().default(false),
  coverUrl: storageUrlSchema.nullish(),
  coverPath: z.string().trim().max(500).nullish(),
  sheets: z
    .array(sheetInputSchema)
    .min(1, "Adicione pelo menos uma folha.")
    .max(30, "O máximo é 30 folhas por tutorial."),
})

export const publishSchema = z.object({
  published: z.boolean(),
})

export const listTutorialsSchema = z.object({
  area: z.enum(AREA_IDS).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional().default(200),
})
