const test=require('node:test')
const assert=require('node:assert/strict')
const http=require('node:http')
const {parse,measure,run,summarize,format}=require('../check-health.cjs')
const defaults=parse([], {})
test('porta, limites e modos incompatíveis',()=>{
  assert.equal(parse(['3456'],{PORT:'87'}).port,3456)
  assert.equal(parse([],{PORT:'87'}).port,87)
  for(const bad of [['0'],['65536'],['--tentativas=5'],['--json','--csv'],['--contagem=0'],['--p95=1.1'],['--contagem=2','--contagem=3'],['--url=x']])assert.throws(()=>parse(bad))
  if(defaults.ready)assert.equal(parse(['--pronto']).path,defaults.ready)
})
test('HTTP real em loopback distingue falhas e nunca expõe o corpo',async t=>{
  let mode
  const server=http.createServer((req,res)=>{
    assert.equal(req.url,defaults.path)
    if(mode==='timeout')return
    res.setHeader('content-type',mode==='tipo'?'text/html':'application/json; charset=utf-8')
    if(mode==='http_503')res.statusCode=503
    res.end(mode==='json'?'incompleto':mode==='tamanho'?'X'.repeat(32769):JSON.stringify({status:mode==='contrato'?'outro':'ok',extra:'NUNCA_RETORNAR'}))
  })
  await new Promise(r=>server.listen(0,'127.0.0.1',r))
  t.after(()=>server.close())
  for(mode of ['ok','tipo','tamanho','json','contrato','http_503','timeout']){
    const response=await measure({...defaults,port:server.address().port,timeout:mode==='timeout'?55:2000})
    assert.equal(response.code,mode)
    assert(!JSON.stringify(response).includes('NUNCA_RETORNAR'))
  }
})
test('limites sobre valores brutos e p95 sobre as medições válidas',()=>{
  const values=[1,101,2,3].map(ms=>({ms,ok:true,tries:1})).concat({ok:false,tries:2,code:'timeout'})
  const s=summarize(values,{minimo:80,p95:100})
  assert.deepEqual([s.ok,s.p50,s.p95,s.availability,s.retries],[false,2,101,80,1])
  assert.equal(summarize(values,{minimo:80,p95:101}).ok,true)
  assert.equal(summarize(values.slice(4),{minimo:0,p95:1}).ok,false)
  assert.equal(format(s,{csv:true}).split('\n').length,2)
  assert.equal(JSON.parse(format(s,{json:true})).failures.timeout,1)
})
test('aquecimento fora do total, repete falha transitória, não repete contrato',async()=>{
  const messages=['ok','http_503','ok','contrato']
  const s=await run({...defaults,contagem:2,intervalo:50,tentativas:2,aguardar:150,detalhes:true},async()=>{
    const code=messages.shift()
    return {ok:code==='ok',code,ms:2}
  })
  assert.deepEqual([s.samples,s.passed,s.retries,s.readings[1].code],[2,1,1,'contrato'])
  assert.equal(messages.length,0)
})
const {audit}=require('./validate.cjs')
const {example}=require('./rules.cjs')
test('aceita o exemplo, rejeita repetição e não vaza os valores',()=>{
 const value=audit([example,example,null,{},{
  "clinica": "/",
  "arraydomingo": [
    "25:62"
  ]
}])
 assert.deepEqual([value.total,value.accepted,value.rejected],[5,1,4])
 assert.deepEqual(value.issues.map(i=>i.row),[2,3,4,5])
 assert(!JSON.stringify(value).includes(JSON.stringify(example)))
 assert.throws(()=>audit([]))
 assert.throws(()=>audit(Array(10001).fill(null)))
})
test('agregação do cenário de referência',()=>{
 const result=audit([example])
 assert.deepEqual(result.weeklySlots,11)
})
