/*
  Sobe o mesmo app Express num servidor Node comum, sem o Cloud Functions.
  Serve para testar a API contra os emuladores e para depurar rota por rota:

    FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 \
    JWT_SECRET='...' node lib/scripts/serve-local.js
*/
import { createApp } from "../app"

const port = Number(process.env.PORT || 8787)

createApp().listen(port, () => {
  console.log(`API local em http://127.0.0.1:${port}`)
})
