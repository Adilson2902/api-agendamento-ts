'use strict'
const text = value => typeof value === 'string' && !!value.trim()
const time = value => typeof value === "string" && /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)

function inspectRow(r, warn, accepted) {
  if (!text(r.clinica)||r.clinica.includes("/")) warn("clinica")
  let available=0
  for(const key of ["arraydiadesemana","arraysabado","arraydomingo"]){
    const arr=r[key]
    if (!Array.isArray(arr)) {warn(key);continue}
    if (!arr.every(time)) warn("horario")
    if (new Set(arr).size!==arr.length) warn("horario_repetido")
    if (arr.some((v,i)=>i>0 && typeof v==="string" && typeof arr[i-1]==="string" && arr[i-1]>v)) warn("ordem")
    available+=arr.length
  }
  if (!available) warn("sem_horarios")
  return String(r.clinica).trim().toLowerCase()
}

function aggregate(rows) {
  return {weeklySlots: rows.reduce((sum,r)=>sum+5*r.arraydiadesemana.length+r.arraysabado.length+r.arraydomingo.length,0)}
}

const example = {
  "clinica": "unidade-demo",
  "arraydiadesemana": [
    "08:00",
    "10:30"
  ],
  "arraysabado": [
    "08:30"
  ],
  "arraydomingo": []
}
module.exports = {inspectRow, aggregate, example}
