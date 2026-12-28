'use strict'
// Only loopback, no credentials, redirects or response bodies in the diagnostics.
const http = require('http')
const { performance } = require('perf_hooks')
const delay = ms => new Promise(resolve => setTimeout(resolve, ms))
const defaults = {
  "port": 5000,
  "service": "api-agendamento-ts",
  "path": "/healthz",
  "expected": "ok"
}
const usage = [
  'node check-health.cjs [porta] [--json] [--contagem=5] [--intervalo=500]',
  '  [--timeout=4000] [--p95=300] [--minimo=100] [--aguardar=0]',
  '  [--tentativas=1] [--csv] [--detalhes] [--ipv6]' + (defaults.ready ? ' [--pronto]' : ''),
  '  [--primeira=0] [--max-seguidas=100]',
  '  --primeira exige um percentual mínimo de sucesso sem repetição.',
  '  --max-seguidas limita a sequência de amostras com falha definitiva.',
  'Tempos em ms. --minimo é a disponibilidade percentual aceitável.',
  'O modo de espera não entra na amostra. Repetições entram no tempo da amostra.',
  'Padrão local de ' + defaults.service + ' · porta ' + defaults.port + ', rota ' + defaults.path
].join('\n')
function parse(args, env = process.env) {
  const opts = { ...defaults, contagem: 1, intervalo: 500, timeout: 4000,
    minimo: 100, primeira: 0, 'max-seguidas': 100, tentativas: 1, aguardar: 0, p95: Infinity }
  const bounds = { port: [1,65535], contagem: [1,100], intervalo: [50,60000],
    timeout: [20,60000], minimo: [0,100], primeira: [0,100], 'max-seguidas': [0,100], tentativas: [1,4], aguardar: [0,120000], p95: [1,240000] }
  const seen = new Set()
  const set = (key, value) => {
    if (seen.has(key) || !Object.prototype.hasOwnProperty.call(bounds,key)) throw new Error('Opção repetida ou desconhecida.')
    const [lo,hi] = bounds[key]
    if (!/^\d+$/.test(value) || Number(value)<lo || Number(value)>hi) throw new Error('Valor fora do intervalo de '+key)
    opts[key] = Number(value)
    seen.add(key)
  }
  for (const arg of args) {
    if (/^\d+$/.test(arg)) { set('port',arg); continue }
    if (['--json','--detalhes','--csv','--ipv6'].includes(arg) || (opts.ready && arg === '--pronto')) {
      if (seen.has(arg)) throw new Error('Opção repetida.')
      opts[arg.slice(2)] = true
      seen.add(arg)
      continue
    }
    if (!arg.startsWith('--') || !arg.includes('=')) throw new Error('Opção inválida.')
    set(arg.slice(2,arg.indexOf('=')),arg.slice(arg.indexOf('=')+1))
  }
  if (!seen.has('port') && env.PORT?.trim()) set('port',env.PORT.trim())
  if (opts.json && opts.csv) throw new Error('Escolha CSV ou JSON.')
  if (opts.pronto) { opts.path = opts.ready; opts.expected = 'ready' }
  return opts
}

function measure(opts) {
  return new Promise(resolve => {
    let finished=false
    const start=performance.now()
    let timer
    const finish=(code,status=null)=>{
      if (finished) return
      finished=true
      clearTimeout(timer)
      resolve({ok:code==='ok',code,status,ms:Math.ceil(performance.now()-start)})
    }
    const req=http.get({hostname:opts.ipv6?'::1':'127.0.0.1',port:opts.port,
      path:opts.path,agent:false,headers:{Accept:'application/json','Cache-Control':'no-cache'}},res=>{
      const status=res.statusCode
      const stop=code=>{finish(code,status);res.destroy()}
      if(status!==200)return stop('http_'+status)
      if(!/^application\/(?:[\w.-]+\+)?json(?:\s*;|$)/i.test(res.headers['content-type']||''))return stop('tipo')
      const chunks=[]
      let bytes=0
      res.on('aborted',()=>finish('interrompida',status))
      res.on('error',()=>finish('interrompida',status))
      res.on('data',chunk=>{
        bytes+=chunk.length
        if(bytes>32768)return stop('tamanho')
        chunks.push(chunk)
      })
      res.on('end',()=>{
        if (finished) return
        try {
          const data=JSON.parse(Buffer.concat(chunks).toString('utf8'))
          finish(data?.status===opts.expected?'ok':'contrato',status)
        } catch {finish('json',status)}
      })
    })
    timer=setTimeout(()=>{finish('timeout');req.destroy()},opts.timeout)
    req.on('error',e=>finish(e.code==='ECONNREFUSED'?'recusada':'rede'))
  })
}
const round=value=>Math.round(value*100)/100
function summarize(list,opts){
  const sorted=list.filter(x=>x.ok).map(x=>x.ms).sort((a,b)=>a-b)
  const percentile=q=>sorted[Math.ceil(sorted.length*q)-1]??null
  const availability=list.length ? 100*sorted.length/list.length : 0
  const recovered=list.filter(x=>x.ok && x.tries>1).length
  const firstPass=list.length ? 100*(sorted.length-recovered)/list.length : 0
  const attemptFailures={}
  let streak=0, maxFailureStreak=0
  for(const item of list) {
    streak=item.ok ? 0 : streak+1
    maxFailureStreak=Math.max(streak,maxFailureStreak)
    for(const code of item.errors || (item.ok?[]:[item.code])) {
      attemptFailures[code]=(attemptFailures[code]||0)+1
    }
  }
  const failures={}
  for(const item of list)if(!item.ok)failures[item.code]=(failures[item.code]||0)+1
  const p95=percentile(0.95)
  const violations=[]
  if (!sorted.length) violations.push('sem-sucesso')
  if (availability<opts.minimo) violations.push('minimo')
  if (firstPass<opts.primeira) violations.push('primeira')
  if (maxFailureStreak>opts['max-seguidas']) violations.push('max-seguidas')
  if (p95!==null && p95>opts.p95) violations.push('p95')
  return {service:opts.service,route:opts.path,samples:list.length,passed:sorted.length,
    availability:round(availability),p50:percentile(0.5),p95,failures,
    firstPass:round(firstPass),recovered,maxFailureStreak,attemptFailures,violations,
    retries:list.reduce((sum,r)=>sum+(r.tries||1)-1,0),
    ok:violations.length===0}
}
async function run(o,sample=measure){
  if(o.aguardar) {
    const until=performance.now()+o.aguardar
    while(performance.now()<until){
      if ((await sample({...o,timeout:Math.max(1,Math.min(o.timeout,Math.floor(until-performance.now())))})).ok) break
      await delay(Math.max(0,Math.min(200,until-performance.now())))
    }
  }
  const list=[]
  for(let n=0;n<o.contagem;n++){
    if(n)await delay(o.intervalo)
    const start=performance.now()
    const errors=[]
    for(let tries=1;tries<=o.tentativas;tries++){
      const r=await sample(o)
      if(!r.ok)errors.push(r.code)
      if(r.ok||tries===o.tentativas||!['rede','recusada','timeout','interrompida','http_502','http_503','http_504'].includes(r.code)){
        list.push({...r,tries,errors,ms:Math.max(r.ms,Math.ceil(performance.now()-start))})
        break
      }
      await delay(100*2**(tries-1))
    }
  }
  const summary=summarize(list,o)
  return o.detalhes?{...summary,readings:list}:summary
}
function format(s,o){
  if(o.json)return JSON.stringify(s)
  if(o.csv){
    const fields=['service','route','samples','passed','availability','p50','p95','retries','ok','firstPass','recovered','maxFailureStreak','violations']
    return fields.join(',')+'\n'+fields.map(k=>k==='violations'?s.violations.join('|'):(s[k]??'')).join(',')
  }
  const text=[s.service+' '+s.route+' · '+(s.ok?'OK':'FALHA'),
    s.passed+'/'+s.samples+' válidas · '+s.availability+'% · p50 '+(s.p50??'—')+' ms · p95 '+(s.p95??'—')+' ms',
    'Primeira tentativa '+s.firstPass+'% · Recuperadas '+s.recovered+' · Maior sequência de falhas '+s.maxFailureStreak,
    'Repetições '+s.retries+' · Erros por tentativa '+JSON.stringify(s.attemptFailures),
    'Falhas definitivas '+JSON.stringify(s.failures)]
  if(s.violations.length)text.push('Critérios não atendidos · '+s.violations.join(', '))
  if(s.readings)s.readings.forEach((m,i)=>text.push([i+1,m.code,m.ms+'ms',m.tries+'x'].join('  ')))
  return text.join('\n')
}
if(require.main===module){
  if(process.argv.includes('--help')) console.log(usage)
  else {
    try {
      const opts=parse(process.argv.slice(2))
      run(opts).then(result=>{
        console.log(format(result,opts))
        if(!result.ok)process.exitCode=1
      }).catch(()=>{console.error('Falha na medição local.');process.exitCode=1})
    }catch(e){console.error(e.message+'\n'+usage);process.exitCode=2}
  }
}
module.exports={parse,measure,run,summarize,format}
