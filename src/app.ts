import cors from "cors"
import express from "express"
import { getCorsOrigins } from "./config/env"
import { HttpError } from "./lib/http-error"
import { errorHandler, notFoundHandler } from "./middleware/error"
import { authRoutes } from "./modules/auth/auth.routes"
import {
  adminTutorialRoutes,
  publicTutorialRoutes,
} from "./modules/tutorials/tutorials.routes"
import { uploadRoutes } from "./modules/uploads/uploads.routes"
import { userRoutes } from "./modules/users/users.routes"

export function createApp() {
  const app = express()

  app.disable("x-powered-by")
  app.set("trust proxy", true)

  const allowed = getCorsOrigins()
  app.use(
    cors({
      origin: (origin, callback) => {
        // Requisicao sem Origin vem de curl, de app nativo ou do proprio
        // servidor; CORS nao se aplica e liberar aqui nao abre nada.
        if (!origin || allowed.includes(origin)) return callback(null, true)
        callback(HttpError.forbidden(`Origem ${origin} não está autorizada.`))
      },
      methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
      allowedHeaders: ["Authorization", "Content-Type"],
      maxAge: 3600,
    }),
  )

  // Limite baixo de propósito: nenhuma rota JSON recebe imagem. As imagens
  // entram por multipart em /admin/uploads, que tem limite proprio e nao
  // passa por aqui (este parser so olha application/json).
  app.use(express.json({ limit: "256kb" }))

  app.get("/health", (_req, res) => {
    res.json({ data: { status: "ok", time: new Date().toISOString() } })
  })

  app.use("/auth", authRoutes)
  app.use("/tutorials", publicTutorialRoutes)
  app.use("/admin/tutorials", adminTutorialRoutes)
  app.use("/admin/uploads", uploadRoutes)
  app.use("/admin/users", userRoutes)

  app.use(notFoundHandler)
  app.use(errorHandler)

  return app
}
