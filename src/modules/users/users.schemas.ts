import { z } from "zod"

export const roleSchema = z.enum(["user", "admin"], {
  error: () => ({ message: "Escolha entre usuário e administrador." }),
})

export const passwordSchema = z
  .string()
  .min(8, "A senha precisa de pelo menos 8 caracteres.")
  .max(128, "A senha passou de 128 caracteres.")

export const userNameSchema = z
  .string()
  .trim()
  .min(3, "O usuário precisa de pelo menos 3 caracteres.")
  .max(32, "O usuário passou de 32 caracteres.")
  .regex(
    /^[a-zA-Z0-9._-]+$/,
    "Use apenas letras, números, ponto, hífen ou traço, sem espaços.",
  )

export const emailSchema = z
  .string()
  .trim()
  .max(160, "O e-mail passou de 160 caracteres.")
  .pipe(z.email("Informe um e-mail válido."))

export const createUserSchema = z
  .object({
    user: userNameSchema,
    email: emailSchema,
    role: roleSchema,
    password: passwordSchema,
    passwordConfirmation: z.string().optional(),
  })
  .refine(
    (value) =>
      value.passwordConfirmation === undefined ||
      value.password === value.passwordConfirmation,
    { message: "As duas senhas não são iguais.", path: ["passwordConfirmation"] },
  )

export const updateUserSchema = z.object({
  user: userNameSchema,
  email: emailSchema,
  role: roleSchema,
})

export const setPasswordSchema = z
  .object({
    password: passwordSchema,
    passwordConfirmation: z.string(),
  })
  .refine((value) => value.password === value.passwordConfirmation, {
    message: "As duas senhas não são iguais.",
    path: ["passwordConfirmation"],
  })

export const listUsersSchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  sort: z.literal("createdAt").optional().default("createdAt"),
  order: z.enum(["asc", "desc"]).optional().default("desc"),
  includeDeleted: z
    .union([z.literal("true"), z.literal("false"), z.boolean()])
    .optional()
    .default(false)
    .transform((value) => value === true || value === "true"),
  limit: z.coerce.number().int().min(1).max(500).optional().default(500),
})

export const idParamSchema = z.object({
  id: z.string().trim().min(1, "Identificador ausente."),
})

export const loginSchema = z.object({
  identifier: z.string().trim().min(1, "Informe seu usuário ou e-mail.").max(160),
  password: z.string().min(1, "Informe sua senha.").max(128),
})

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Informe a senha que você usa hoje."),
    newPassword: passwordSchema,
    newPasswordConfirmation: z.string(),
  })
  .refine((value) => value.newPassword === value.newPasswordConfirmation, {
    message: "As duas senhas não são iguais.",
    path: ["newPasswordConfirmation"],
  })
  .refine((value) => value.newPassword !== value.currentPassword, {
    message: "A nova senha precisa ser diferente da atual.",
    path: ["newPassword"],
  })
