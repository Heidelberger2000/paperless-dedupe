import {createServer} from 'node:http'
import {randomUUID,timingSafeEqual} from 'node:crypto'
import {readFile} from 'node:fs/promises'
import {pathToFileURL} from 'node:url'
import {Paperless, Problem, baseUrl, setting, minWords} from './paperless.js'
import {demoGroups, scanDemo} from './demo.js'

const sessions = new Map()
const fixedUrl = process.env.PAPERLESS_URL ? baseUrl(process.env.PAPERLESS_URL) : ''
const ttl = setting('SESSION_MINUTES',120,1,10080)*60000
const historyLimit=setting('HISTORY_LIMIT',150,0,1000)
const password=process.env.APP_PASSWORD
const auth=password && Buffer.from('Basic '+Buffer.from('admin:'+password).toString('base64'))
const token=process.env.PAPERLESS_TOKEN
if(token && !fixedUrl) throw Error('PAPERLESS_TOKEN benötigt PAPERLESS_URL')
const managed=token ? new Paperless(fixedUrl,token) : null
const publicUrl=process.env.PAPERLESS_PUBLIC_URL ? baseUrl(process.env.PAPERLESS_PUBLIC_URL) : ''
const autoScan=setting('AUTO_SCAN',false)
const options={
  managed:!!managed, minWords, demoEnabled:setting('DEMO_ENABLED',true),
  locked:setting('LOCK_SCAN_SETTINGS',false), threshold:setting('OCR_THRESHOLD',90,75,100),
  allowDelete:setting('ALLOW_DELETE',true), limit:setting('MAX_DELETE_BATCH',0,0,10000),
  order:setting('DEFAULT_SORT','new',['new','score','size','name']),
  filter:setting('DEFAULT_FILTER','all',['all','file','ocr']),
  keep:setting('KEEP_STRATEGY','oldest',['oldest','newest','most_tags','largest'])
}
const defaultThreshold=setting('OCR_ENABLED',true)?options.threshold:0
function prepare(groups) {
  for(const g of groups) {
    if(options.keep==='newest') g.docs.reverse()
    if(options.keep==='most_tags') g.docs.sort((a,b)=>b.tags-a.tags)
    if(options.keep==='largest') g.docs.sort((a,b)=>b.size-a.size)
  }
  return groups
}
let deleting = false

function record(s, message, ids=[]) {
  s.history.unshift({message,ids,at:Date.now()})
  s.history.length = Math.min(historyLimit,s.history.length)
}
function initialize(api=null, threshold=defaultThreshold) {
  const demo=!api && options.demoEnabled
  const s = {api, threshold, revision:randomUUID(), history:[], removed:new Set(), error:'',
    groups:demo?prepare(demoGroups().filter(g=>g.kind==='file'||(threshold && g.score>=threshold))):[], total:demo?2847:0, excluded:0, scanned:demo?Date.now():0, last:Date.now()}
  if (demo) record(s,'Demo-Scan mit '+s.groups.length+' Gruppen')
  return s
}
function snapshot(s) {
  return {options, publicUrl, demo:!s.api, url:s.api?.url || fixedUrl, fixed:!!fixedUrl, threshold:s.threshold,
    total:s.total, excluded:s.excluded, scanned:s.scanned, revision:s.revision, groups:s.groups,
    history:s.history, progress:s.progress, error:s.error, busy:!!s.busy, stale:!!s.stale}
}
function json(res,data,code=200) {
  res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'})
  res.end(JSON.stringify(data,(key,value)=>['checksum','fingerprint','grams'].includes(key)?undefined:value))
}
function errorText(e) {
  if (e instanceof Problem) return e.message
  return 'Paperless nicht erreichbar oder ungültige Antwort. URL, Zertifikat und Netzwerk prüfen.'
}
async function scan(s,threshold) {
  const controller = s.controller = new AbortController()
  const progress = s.progress = {total:0,done:0,excluded:0,phase:'Prüfe Dokumente'}
  s.error = ''
  try {
    const groups = await (s.api ? s.api.scan(threshold,progress,controller.signal)
      : scanDemo(s,threshold,progress,controller.signal))
    controller.signal.throwIfAborted()
    Object.assign(s,{groups:prepare(groups),threshold,total:progress.total,excluded:progress.excluded,
      revision:randomUUID(),scanned:Date.now(),stale:false})
    record(s,'Scan abgeschlossen · '+groups.length+' Gruppen')
  } catch (e) {
    s.error = controller.signal.aborted ? 'Scan abgebrochen.' : errorText(e)
    controller.abort()
    record(s,s.error)
  } finally { s.progress=null; s.controller=null }
}

export async function removeSelected(s,body) {
  const {ids,revision,reviewed} = body
  if (deleting || s.busy || s.stale || s.progress || revision!==s.revision || body.confirm!==true)
    throw new Problem('Auswahl veraltet oder Aktion läuft. Ansicht aktualisieren.')
  if (!Array.isArray(ids) || !ids.length || new Set(ids).size!==ids.length || !Array.isArray(reviewed))
    throw new Problem('Ungültige Auswahl.')
  if(!options.allowDelete) throw new Problem('Löschen ist deaktiviert.')
  if(options.limit && ids.length>options.limit) throw new Problem('Maximal '+options.limit+' Dokumente pro Löschung.')
  const chosen = new Set(ids), plan=[]
  for (const group of s.groups) {
    const keep = group.docs.find(d=>!chosen.has(d.id))
    if (!keep) throw new Problem('Pro Gruppe muss mindestens ein Dokument erhalten bleiben.')
    for (const doc of group.docs.filter(d=>chosen.has(d.id))) {
      if (group.kind==='ocr' && !reviewed.includes(group.id)) throw new Problem('OCR-Treffer zuerst prüfen.')
      plan.push({doc,keep,group})
    }
  }
  if (plan.length!==ids.length) throw new Problem('Unbekannte Dokument-ID.')
  deleting = s.busy = true
  const removed=[]
  s.error=''
  try {
    for (const {doc,keep,group} of plan) {
      if (s.api) {
        await s.api.validate(doc)
        await s.api.validate(keep)
        await s.api.request(doc.id+'/',undefined,'DELETE')
      } else s.removed.add(doc.id)
      removed.push(doc.id)
      group.docs = group.docs.filter(d=>d!==doc)
    }
  } catch(e) {
    s.stale=true
    s.error = errorText(e)+' '+removed.length+' von '+plan.length+' Löschungen bestätigt. Bitte neu scannen.'
    record(s,s.error)
  } finally {
    if (removed.length) record(s,(s.api?'Papierkorb':'Demo-Löschung')+' · '+removed.length+' gelöscht',removed)
    s.groups = s.groups.filter(g=>g.docs.length>1)
    s.revision=randomUUID()
    deleting = s.busy = false
  }
}

async function parseBody(req) {
  if (req.headers['content-type']!=='application/json' || req.headers['x-dedupe']!=='1')
    throw new Problem('Ungültiger Aufruf.')
  let body=''
  req.setEncoding('utf8')
  for await (const chunk of req) {
    body+=chunk
    if (body.length>512000) throw new Problem('Anfrage zu groß.')
  }
  try {return JSON.parse(body)} catch {throw new Problem('Ungültige Anfrage.')}
}
const types = {html:'text/html; charset=utf-8',js:'text/javascript; charset=utf-8',css:'text/css; charset=utf-8',woff2:'font/woff2',svg:'image/svg+xml'}
const assets = ['/index.html','/style.css','/app.js','/icons.js','/invoice.js','/inter.woff2','/logo.svg']
const hosts = new Set(['localhost','127.0.0.1','[::1]',process.env.APP_HOSTNAME].filter(Boolean))

async function handler(req,res) {
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Referrer-Policy','no-referrer')
  res.setHeader('Content-Security-Policy',"default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'")
  const host=req.headers.host || ''
  const origin=req.headers.origin
  if (!hosts.has(host.replace(/:\d+$/,'')) || (origin && !['https://'+host,'http://'+host].includes(origin)))
    return json(res,{error:'Zugriff verweigert.'},403)
  const path = req.url.split('?')[0].replace(/^\/$/,'/index.html')
  if (req.method==='GET' && path==='/health') return json(res,{ok:true})
  if(auth) {
    const supplied=Buffer.from(req.headers.authorization || '')
    if(auth.length!==supplied.length || !timingSafeEqual(auth,supplied)) {
      res.setHeader('WWW-Authenticate','Basic realm="Paperless Dedupe", charset="UTF-8"')
      return json(res,{error:'Anmeldung erforderlich.'},401)
    }
  }
  if (req.method==='GET' && assets.includes(path)) {
    const data=await readFile(new URL('./public'+path,import.meta.url))
    res.writeHead(200,{'Content-Type':types[path.split('.').pop()]})
    return res.end(data)
  }
  const sid=req.headers.cookie?.match(/(?:^|; )dedupe=([\da-f-]+)/)?.[1]
  let s=sessions.get(sid)
  function replace(next) {
    const id=randomUUID()
    sessions.delete(sid)
    sessions.set(id,next)
    s=next
    res.setHeader('Set-Cookie','dedupe='+id+'; HttpOnly; Path=/; SameSite=Strict'+(origin?.startsWith('https:')?'; Secure':''))
  }
  if (req.method==='GET' && path==='/api/state') {
    if (!s) {
      replace(initialize(managed))
      if(managed) {
        try {
          s.total=await managed.test()
          record(s,'Verbindung hergestellt')
          if(autoScan) void scan(s,s.threshold)
        } catch(e) { s.error=errorText(e) }
      }
    }
    s.last=Date.now()
    return json(res,snapshot(s))
  }
  if (!s) return json(res,{error:'Sitzung abgelaufen. Bitte Seite neu laden.'},401)
  s.last=Date.now()
  const asset=path.match(/^\/api\/(thumb|text)\/(\d+)$/)
  if (req.method==='GET' && asset && s.api && s.groups.some(g=>g.docs.some(d=>d.id===Number(asset[2])))) {
    if (asset[1]==='text') {
      const row=await s.api.request(asset[2]+'/')
      return json(res,{text:row.content || ''})
    }
    const response=await s.api.request(asset[2]+'/thumb/')
    const type=response.headers.get('content-type')
    if (!['image/webp','image/jpeg','image/png'].includes(type)) throw new Problem('Keine Vorschau verfügbar.')
    const bytes=Buffer.from(await response.arrayBuffer())
    res.setHeader('Cache-Control','private, max-age=120')
    res.writeHead(200,{'Content-Type':type})
    return res.end(bytes)
  }
  if (req.method!=='POST') return json(res,{error:'Nicht gefunden.'},404)
  const body=await parseBody(req)
  if (s.busy || (s.progress && path!=='/api/cancel')) throw new Problem('Bitte laufende Aktion abwarten.')
  if(managed && ['/api/connect','/api/demo'].includes(path)) throw new Problem('Verbindung in docker.yaml festgelegt.')
  if(!s.api && !options.demoEnabled && path!=='/api/connect') throw new Problem('Bitte Paperless verbinden.')
  const t=options.locked ? defaultThreshold : (body.threshold ?? s.threshold)
  if (!Number.isInteger(t) || (t!==0 && (t<75 || t>100))) throw new Problem('Ungültiger OCR-Schwellenwert.')
  switch (path) {
    case '/api/connect': {
      const api=new Paperless(fixedUrl || body.url,body.token)
      const current=s
      current.busy=true
      try {
        const next=initialize(api,t)
        next.total=await api.test()
        record(next,'Verbindung hergestellt')
        replace(next)
        if(autoScan) void scan(next,t)
      } finally { current.busy=false }
      break
    }
    case '/api/demo': replace(initialize()); break
    case '/api/scan': void scan(s,t); break
    case '/api/cancel': s.controller?.abort(); break
    case '/api/delete': await removeSelected(s,body); break
    default: throw new Problem('Unbekannte Aktion.')
  }
  return json(res,snapshot(s))
}

setInterval(()=>{
  for (const [id,s] of sessions) if (!s.busy && !s.progress && Date.now()-s.last>ttl) sessions.delete(id)
},60000).unref()

export function app() {
  return createServer((req,res)=>handler(req,res).catch(e=>json(res,{error:errorText(e)},400)))
}
if (process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) {
  const port=Number(process.env.PORT||8787)
  app().listen(port,process.env.BIND||'127.0.0.1',()=>console.log('Paperless Dedupe · http://localhost:'+port))
}
