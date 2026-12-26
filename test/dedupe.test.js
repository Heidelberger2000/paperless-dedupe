import test from 'node:test'
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {setTimeout as delay} from 'node:timers/promises'
import {features,groupDocuments} from '../matching.js'
import {Paperless} from '../paperless.js'
import {app} from '../server.js'

const text=Array.from({length:80},(_,i)=>'wort'+i).join(' ')
function doc(id,checksum,content=text,size=100) {
  return {id,checksum,grams:features(content),size,added:'2025-01-01'}
}

test('Prüfsumme und Größe, kein Treffer nur wegen gleichem Titel oder kurzem Text',async()=>{
  const docs=[doc(1,'a',''),doc(2,'a',''),doc(3,'a','',400),doc(4,'b','test'),doc(5,'c','test')]
  const groups=await groupDocuments(docs,90)
  assert.deepEqual(groups.map(g=>[g.kind,g.docs.map(d=>d.id)]),[['file',[1,2]]])
})
test('OCR ignoriert Großschreibung, Umbrüche und Satzzeichen, Schwelle wirkt',async()=>{
  const data=()=>[doc(1,'a'),doc(2,'b',text.toUpperCase().replaceAll(' ',',\n').replace('WORT34','ab'))]
  assert.equal((await groupDocuments(data(),90))[0].score,96)
  assert.equal((await groupDocuments(data(),99)).length,0)
  assert.equal((await groupDocuments(data(),0)).length,0)
})
test('Gemischte Treffer verlangen Sichtprüfung und jedes Dokument erscheint nur einmal',async()=>{
  const groups=await groupDocuments([doc(1,'a'),doc(2,'b'),doc(3,'a'),doc(4,'c','')],90)
  assert.equal(groups.length,1)
  assert.equal(groups[0].kind,'ocr')
  assert.deepEqual(groups[0].docs.map(d=>d.id),[1,2,3])
})
test('Keine Kettenbildung über einen nur teilweise ähnlichen Treffer',async()=>{
  const a=text.replace('wort12','a').replace('wort32','b')
  const b=text.replace('wort42','c').replace('wort62','d')
  const groups=await groupDocuments([doc(1,'1'),doc(2,'2',a),doc(3,'3',b)],90)
  assert.equal(groups[0].docs.length,2)
})

async function listen(t,server) {
  server.listen(0,'127.0.0.1')
  await once(server,'listening')
  t.after(()=>{server.closeAllConnections();server.close()})
  return 'http://127.0.0.1:'+server.address().port
}

async function setup(t) {
  const rows=Array.from({length:7},(_,i)=>({id:i+1,original_file_name:'Datei.pdf',title:'Test '+i,
    content:i<3?'':text,added:'2025-01-01',modified:'2025-01-01',tags:[1],page_count:2,
    versions:i===6?[{id:7},{id:8}]:[]}))
  const removed=[], log=[]
  const remote=await listen(t,createServer((req,res)=>{
    const u=new URL(req.url,'http://localhost')
    log.push(req.url)
    function json(data){res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify(data))}
    if (req.headers.authorization!=='Token example-test-token') {res.writeHead(401);return res.end()}
    if(u.pathname==='/api/documents/') {
      const first=u.searchParams.get('page')!=='2'
      return json({results:first?rows.slice(0,4):rows.slice(4),count:rows.length,next:first?'http://untrusted.invalid/':null})
    }
    const id=Number(u.pathname.split('/')[3])
    if (req.method==='DELETE') {
      if(id===6) {res.writeHead(403);return res.end()}
      removed.push(id);res.writeHead(204);return res.end()
    }
    if(u.pathname.endsWith('/metadata/'))return json({original_checksum:id<=3?'identical-checksum':'file'+id,original_size:500})
    if(u.pathname.endsWith('/thumb/')) {res.writeHead(200,{'Content-Type':'image/webp'});return res.end('image')}
    return json(rows[id-1])
  }))
  const url=await listen(t,app())
  let cookie=''
  async function call(path,data,expected=200) {
    const headers={cookie,'content-type':'application/json','x-dedupe':'1'}
    const res=await fetch(url+'/api/'+path,{method:data?'POST':'GET',headers,body:JSON.stringify(data)})
    if(res.headers.get('set-cookie'))cookie=res.headers.get('set-cookie').split(';')[0]
    const value=await res.json()
    assert.equal(res.status,expected,JSON.stringify(value).slice(0,200))
    assert.ok(!JSON.stringify(value).includes('example-test-token'))
    assert.ok(!JSON.stringify(value).includes('identical-checksum'))
    return value
  }
  assert.equal((await call('state')).demo,true)
  await call('connect',{url:remote,token:'invalid'},400)
  const connected=await call('connect',{url:remote,token:'example-test-token'})
  assert.equal(connected.demo,false)
  let state=await call('scan',{threshold:90})
  for (let i=0;state.progress && i<100;i++){await delay(15);state=await call('state')}
  assert.equal(state.error,'')
  assert.equal(state.excluded,1)
  assert.equal(state.groups.length,2)
  assert.ok(log.some(path=>path.includes('page=2')))
  assert.ok(!log.some(path=>path.includes('/7/metadata')))
  const del=(ids,status=200,extra={})=>call('delete',{revision:state.revision,reviewed:[],confirm:true,ids,...extra},status)
  return {call,del,rows,removed,state,url,cookie}
}

test('API über zwei Seiten, Sitzungsgrenzen, ungültige Löschpläne und Mehrfachauswahl',async t=>{
  const {del,removed,url,cookie}=await setup(t)
  const thumb=await fetch(url+'/api/thumb/1',{headers:{cookie}})
  assert.equal(await thumb.text(),'image')
  assert.equal((await (await fetch(url+'/api/text/4',{headers:{cookie}})).json()).text,text)
  assert.equal((await fetch(url+'/api/text/7',{headers:{cookie}})).status,404)
  assert.equal((await fetch(url+'/api/thumb/1')).status,401)
  assert.equal((await fetch(url+'/api/state',{headers:{origin:'https://example.org'}})).status,403)
  await del([1,2,3],400)
  await del([1,2,4],400)
  await del([1,1],400)
  await del([2,42],400)
  await del([2],400,{confirm:false})
  await del([2],400,{revision:'invalid'})
  assert.deepEqual(removed,[])
  const after=await del([2,3,5],200,{reviewed:[4]})
  assert.deepEqual(removed.sort(),[2,3,5])
  assert.deepEqual(after.groups[0].docs.map(d=>d.id),[4,6])
  await del([4],400,{reviewed:[4]})
})
test('Änderung des zu behaltenden Exemplars stoppt die Löschung',async t=>{
  const {rows,del,removed}=await setup(t)
  rows[0].tags=[3]
  assert.match((await del([2])).error,/geändert/)
  assert.deepEqual(removed,[])
})
test('Änderung des Löschkandidaten stoppt die Löschung',async t=>{
  const {rows,del,removed}=await setup(t)
  rows[1].content='Editiert'
  assert.match((await del([2])).error,/geändert/)
  assert.deepEqual(removed,[])
})
test('Teilfehler im Stapel lässt bestätigte und offene IDs unterscheidbar',async t=>{
  const {del,removed}=await setup(t)
  const after=await del([5,6,2],200,{reviewed:[4]})
  assert.match(after.error,/403.*1 von 3/)
  assert.equal(after.stale,true)
  await del([2],400,{revision:after.revision})
  assert.deepEqual(removed,[5])
  assert.deepEqual(after.history[0].ids,[5])
})
test('Abbruch der Demo und fehlerhafte Verbindungsdaten',async t=>{
  assert.throws(()=>new Paperless('file:///etc','x'))
  assert.throws(()=>new Paperless('https://user:pass@localhost','x'))
  const {call}=await setup(t)
  const demo=await call('demo',{})
  await call('scan',{})
  await call('cancel',{})
  await delay(50)
  const after=await call('state')
  assert.equal(after.revision,demo.revision)
  assert.match(after.error,/abgebrochen/)
})
