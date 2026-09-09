import { setGlobalOptions } from "firebase-functions"
import { onRequest } from "firebase-functions/https"
import { createApp } from "./app"
import { REGION, jwtSecret } from "./config/env"

setGlobalOptions({ region: REGION, maxInstances: 10 })

/**
 * Uma unica funcao HTTP servindo o Express inteiro. Vantagem sobre uma funcao
 * por rota: uma instancia quente atende qualquer endpoint, o que corta a
 * partida a frio — e o bcrypt em cima de uma instancia fria e o pior caso de
 * latencia deste projeto.
 */
export const api = onRequest(
  {
    // Amarrar o segredo aqui e o que faz o Cloud Functions injetar
    // JWT_SECRET em process.env na execucao.
    secrets: [jwtSecret],
    memory: "512MiB",
    timeoutSeconds: 60,
    concurrency: 40,
    // O CORS e tratado pelo Express, com a lista de origens do ambiente.
    cors: false,
    // Explicito de proposito: sem isso, o CLI so tenta conceder acesso
    // publico ao consultar a conta de servico padrao do Compute Engine, e
    // essa chamada falha se a API do Compute nunca foi habilitada no
    // projeto — deixando a funcao inacessivel (403 do proprio Google, antes
    // de chegar no Express). A autenticacao de verdade e por sessao (JWT),
    // nao por IAM; ver middleware/auth.ts.
    invoker: "public",
  },
  createApp(),
)
