import { compare, hash } from "bcryptjs"
import { BCRYPT_ROUNDS } from "../config/env"

export async function hashPassword(plain: string): Promise<string> {
  return hash(plain, BCRYPT_ROUNDS)
}

/**
 * Hash vazio ou corrompido conta como senha errada, nunca como excecao: um
 * documento estragado no banco tem que dar "senha incorreta" na tela, e nao
 * erro 500 na cara de quem esta tentando entrar.
 */
export async function verifyPassword(plain: string, passwordHash: string): Promise<boolean> {
  if (!plain || !passwordHash) return false
  try {
    return await compare(plain, passwordHash)
  } catch {
    return false
  }
}

/*
  Hash descartavel para gastar tempo de bcrypt quando o login nem existe.

  Sem isso, "usuario inexistente" responde em milissegundos e "senha errada"
  em ~250ms; medir a diferenca entrega a lista de logins validos, mesmo com a
  mensagem sendo a mesma nos dois casos.

  Esta fixo no codigo porque gerar um na carga do modulo custaria um bcrypt
  inteiro em toda partida a frio. O custo dele e 12, igual ao BCRYPT_ROUNDS
  daqui — ao mudar aquele valor, gere outro hash com o mesmo custo, senao os
  tempos deixam de bater. E o hash de uma frase aleatoria jogada fora na
  geracao: nenhuma senha bate com ele.
*/
const DUMMY_HASH = "$2b$12$Rykbc08gEfud28iHquFZ6Oh8qjyIjzTLlyUofb6niLdcoDpUBeHS."

export async function fakeVerify(plain: string): Promise<void> {
  try {
    await compare(plain, DUMMY_HASH)
  } catch {
    // O resultado e descartado de proposito: aqui so interessa o tempo.
  }
}
