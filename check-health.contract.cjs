'use strict'
// Standalone check. Runs against an ephemeral loopback server, with no app credentials.
const {test} = require('node:test')
const assert = require('node:assert/strict')
const http = require('node:http')
const {parse, run, measure, format, summarize} = require('./check-health.cjs')
const defaults = parse([], {})
const reading = (code, ms=10, tries=1) => ({code, ok:code==='ok', ms, tries})

test('default route and port are preserved', () => {
  assert.equal(defaults.path, '/healthz')
  assert.equal(defaults.port, 5000)
  assert.equal(parse([], {PORT:'4567'}).port, 4567)
  assert.equal(parse(['6789'], {PORT:'4567'}).port, 6789)
  if (defaults.ready) assert.equal(parse(['--pronto'], {}).expected,'ready')
  else assert.throws(() => parse(['--pronto'], {}))
})

test('rejects invalid combinations and ambiguous output', () => {
  for (const args of [['--json','--csv'],['--max-seguidas=101'],['--primeira=-1'],
    ['--contagem=0'],['--primeira=0','--primeira=1'],['--port=123','456'],
    ['--timeout=0'],['--host=example.org'],['--constructor=9']]) {
    assert.throws(() => parse(args, {}))
  }
})

test('measures bursts separately from overall availability', () => {
  const opts = parse(['--minimo=50','--max-seguidas=1'],{})
  const fail = reading('timeout')
  const pass = reading('ok')
  const burst = summarize([pass, fail, fail, pass],opts)
  assert.equal(burst.availability,50)
  assert.equal(burst.maxFailureStreak,2)
  assert.deepEqual(burst.violations,['max-seguidas'])
  assert.equal(burst.ok,false)
  assert.equal(summarize([fail, pass, fail, pass],opts).ok,true)
})

test('a retry cannot hide the first failed request', async () => {
  let calls = 0
  const o = parse(['--tentativas=2','--primeira=100','--detalhes'],{})
  const result = await run(o, async () => reading(++calls===1?'http_503':'ok'))
  assert.equal(result.recovered,1)
  assert.equal(result.availability,100)
  assert.equal(result.firstPass,0)
  assert.deepEqual(result.violations,['primeira'])
  assert.deepEqual(result.attemptFailures,{http_503:1})
  assert.equal(result.ok,false)
  assert.equal(result.p95>=80,true)
  assert.equal(JSON.parse(format(result,{json:true})).retries,1)
  assert.equal(format(result,{csv:true}).split('\n')[0].includes('firstPass'),true)
})

test('permanent failures are not retried and missing data cannot pass', async () => {
  let calls = 0
  const result = await run(parse(['--tentativas=4','--minimo=0'],{}), async () => {
    calls++
    return reading('contrato')
  })
  assert.equal(calls,1)
  assert.equal(result.ok,false)
  assert.equal(result.p95,null)
  assert.equal(summarize([],defaults).ok,false)
})

test('percentiles use successful samples only and respect inclusive limits', () => {
  const opts = parse(['--p95=19'], {})
  const readings = Array.from({length:20}, (_,i)=>reading('ok',i+1))
  const result = summarize(readings,opts)
  assert.equal(result.p95,19)
  assert.equal(result.p50,10)
  assert.equal(result.ok,true)
  assert.deepEqual(summarize(readings,{...opts,p95:18}).violations,['p95'])
})

test('loopback contract, size cap, timeout, redirects and privacy', async t => {
  let reply
  let count=0
  const server = http.createServer((req,res) => {
    assert.equal(req.url, defaults.path)
    count++
    res.setHeader('Content-Type','application/json')
    reply(res)
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  t.after(()=>new Promise(r=>server.close(r)))
  const options = {...defaults,port:server.address().port,timeout:1500}
  const cases = [
    ['ok', res=>res.end('{"status":"ok"}')],
    ['contrato', res=>res.end('{"status":"privado"}')],
    ['tipo', res=>{res.setHeader('Content-Type','text/html');res.end('privado')}],
    ['tamanho', res=>res.end('x'.repeat(32769))],
    ['json', res=>res.end('{privado')],
    ['http_302', res=>{res.writeHead(302,{Location:'/nao-seguir'});res.end()}],
    ['timeout', ()=>{}]
  ]
  for (const [code,fn] of cases) {
    reply=fn
    const item=await measure({...options,timeout:code==='timeout'?80:1500})
    assert.equal(item.code,code)
    assert.doesNotMatch(JSON.stringify(item),/privado/)
  }
  assert.equal(count,cases.length)
})
