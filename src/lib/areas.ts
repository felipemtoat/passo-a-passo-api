/*
  Os assuntos do catalogo. A API recusa qualquer `area` fora desta lista (ver
  modules/tutorials/tutorials.schemas.ts), entao um assunto novo precisa
  entrar aqui antes de ser usado.

  O app tem a copia da lista em app/src/lib/areas.ts, com o rotulo e a cor de
  cada assunto. Os ids tem que bater exatamente entre os dois arquivos: id
  que existe so no app faz o tutorial ser recusado ao salvar, e id que existe
  so aqui aparece sem rotulo e sem cor na tela.

  O aplicativo do tutorial (WhatsApp, Caixa, Gov.br...) nao entra aqui: e
  campo livre em cada tutorial, porque a lista de aplicativos muda muito mais
  rapido do que a de assuntos.

  Trocar um id destes depois que existir tutorial publicado exige atualizar o
  campo `area` dos documentos ja gravados — o valor antigo deixa de passar na
  validacao.
*/
export const AREA_IDS = [
  "conversas",
  "fotos",
  "dinheiro",
  "saude",
  "documentos",
  "celular",
] as const

export type AreaId = (typeof AREA_IDS)[number]
