import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'

test('Docker configuration: authentication, automatic scan, locked settings and read-only access',async t=>{
  async function listen(server){
    server.listen(0,'127.0.0.1')
    await once(server,'listening')
    t.after(()=>{server.closeAllConnections();server.close()})
    return 'http://127.0.0.1:'+server.address().port
  }
  const remote=await listen(createServer((req,res)=>{
    assert.equal(req.headers.authorization,'Token fake-test-key')
    assert.equal(req.method,'GET')
    res.end(JSON.stringify(req.url.endsWith('/metadata/')?
      {original_checksum:'abc',original_size:100}:
      {count:2,results:[{id:1},{id:2}],next:null}))
  }))
  Object.assign(process.env,{PAPERLESS_URL:remote,PAPERLESS_TOKEN:'fake-test-key',
    APP_PASSWORD:'test-only-password',LOCK_SCAN_SETTINGS:'true',OCR_THRESHOLD:'98',
    AUTO_SCAN:'true',ALLOW_DELETE:'false',KEEP_STRATEGY:'newest'})
  const {app}=await import('../server.js')
  const url=await listen(app())
  assert.equal((await fetch(url+'/api/state')).status,401)
  const headers={authorization:'Basic '+Buffer.from('admin:test-only-password').toString('base64'),
    'content-type':'application/json','x-dedupe':'1'}
  async function call(path,body,status=200){
    const r=await fetch(url+'/api/'+path,{headers,method:body?'POST':'GET',body:JSON.stringify(body)})
    if(r.headers.has('set-cookie')) headers.cookie=r.headers.get('set-cookie').split(';')[0]
    assert.equal(r.status,status)
    const data=await r.text()
    assert.doesNotMatch(data,/fake-test-key|test-only-password/)
    return JSON.parse(data)
  }
  let state=await call('state')
  for(let i=0;i<100 && state.progress;i++){await delay(10);state=await call('state')}
  assert.equal(state.groups[0].docs[0].id,2)
  await call('delete',{revision:state.revision,ids:[1],reviewed:[],confirm:true},400)
  await call('connect',{url:'http://example.invalid'},400)
  assert.equal((await call('scan',{threshold:75})).threshold,98)
  for(let i=0;i<100 && (await call('state')).progress;i++) await delay(10)
})
