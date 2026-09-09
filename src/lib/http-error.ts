/** Mapa de campo para mensagem. O formulario do app consome direto. */
export type FieldErrors = Record<string, string>

/**
 * Erro que ja sabe como virar resposta. Quem lanca escolhe o status, o codigo
 * e a mensagem que a pessoa vai ler; o middleware de erro so serializa.
 *
 * Qualquer outra excecao sai como 500 generico, de proposito — entao
 * mensagem util para quem esta usando o app significa lancar um HttpError.
 */
export class HttpError extends Error {
  readonly status: number
  readonly code: string
  readonly fields: FieldErrors

  constructor(status: number, code: string, message: string, fields: FieldErrors = {}) {
    super(message)
    this.name = "HttpError"
    this.status = status
    this.code = code
    this.fields = fields
  }

  static badRequest(message = "Não conseguimos entender o pedido.", fields: FieldErrors = {}) {
    return new HttpError(400, "bad_request", message, fields)
  }

  /** Sem sessao, sessao expirada, ou sessao que deixou de valer. */
  static unauthorized(message = "Entre para continuar.") {
    return new HttpError(401, "unauthorized", message)
  }

  /** Sessao valida, mas sem permissao para o que foi pedido. */
  static forbidden(message = "Você não tem permissão para isso.") {
    return new HttpError(403, "forbidden", message)
  }

  static notFound(message = "Não encontramos o que você pediu.") {
    return new HttpError(404, "not_found", message)
  }

  static conflict(message: string, fields: FieldErrors = {}) {
    return new HttpError(409, "conflict", message, fields)
  }

  /**
   * Pedido bem formado, conteudo recusado. Usa o mesmo `code` do erro de zod
   * porque, para o formulario do app, os dois sao a mesma coisa: uma lista de
   * campos para corrigir.
   */
  static unprocessable(message: string, fields: FieldErrors = {}) {
    return new HttpError(422, "validation_error", message, fields)
  }

  static tooMany(message = "Muitas tentativas. Espere um pouco e tente de novo.") {
    return new HttpError(429, "too_many_requests", message)
  }

  /** 500 daqui vai inteiro para o log (ver middleware/error.ts). */
  static internal(message = "Algo deu errado do nosso lado. Tente novamente.") {
    return new HttpError(500, "internal_error", message)
  }
}
