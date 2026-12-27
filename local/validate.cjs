'use strict'
// Pré-validação opcional de um lote JSON. Nenhuma chamada de rede.
const { readFileSync } = require("node:fs")
const { inspectRow, aggregate, example } = require("./rules.cjs")

function audit(rows) {
  if (!Array.isArray(rows) || !rows.length || rows.length > 10000)
    throw new Error("Forneça uma lista JSON de 1 a 10000 itens.")
  const accepted = [], seen = new Set(), issues = []
  rows.forEach((row, i) => {
    const errors = new Set()
    const warn = code => errors.add(code)
    if (!row || Array.isArray(row) || typeof row !== "object") warn("estrutura")
    else {
      const id = inspectRow(row, warn, accepted)
      if (!errors.size && seen.has(id)) warn("duplicado")
      if (!errors.size) {
        seen.add(id)
        accepted.push(row)
      }
    }
    if (errors.size) issues.push({row:i+1, errors:[...errors]})
  })
  return {total:rows.length, accepted:accepted.length, rejected:issues.length, ...aggregate(accepted), issues}
}

if (require.main === module) {
  if (process.argv[2] === "--exemplo") console.log(JSON.stringify([example],null,2))
  else {
    try {
      const raw = readFileSync(0,"utf8")
      if (raw.length>5_000_000) throw new Error()
      const result = audit(JSON.parse(raw.replace(/^\uFEFF/,"")))
      console.log(JSON.stringify(result,null,2))
      if (result.rejected) process.exitCode=1
    } catch {
      console.error("Envie uma lista JSON válida por stdin, de 1 a 10000 itens, até 5 milhões de caracteres.")
      process.exitCode=2
    }
  }
}
module.exports={audit}
