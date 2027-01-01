import icons from './icons.js'
import {invoice} from './invoice.js'

const $ = selector => document.querySelector(selector)
const dialog = $('#dialog')
const icon = name => `<svg class="ico" aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`
const esc = value => String(value??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;')
const num = n=>n.toLocaleString('de-DE')
const size = n=>n>=1e9 ? (n/1e9).toLocaleString('de-DE',{maximumFractionDigits:2})+' GB' : n>=1e6 ? (n/1e6).toLocaleString('de-DE',{maximumFractionDigits:2})+' MB' : num(Math.round(n/1000))+' KB'
const date = value=>value ? new Date(value).toLocaleDateString('de-DE',{day:'2-digit',month:'2-digit',year:'numeric'}) : '–'
const time = value=>(date(value)===date(Date.now())?'Heute':date(value))+', '+new Date(value).toLocaleTimeString('de-DE',{hour:'2-digit',minute:'2-digit'})+' Uhr'
const button = (action,name,title,disabled=false)=>`<button class="icon" data-act="${action}" title="${title}" aria-label="${title}" ${disabled?'disabled':''}>${icon(name)}</button>`
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)))

let state, current, filter='all', order='new', polling, toastTimer, pending=false, threshold=90
const keepers=new Map(), selected=new Set(), reviewed=new Set(), skipped=new Set()
const keeper=g=>keepers.get(g.id)??g.docs[0].id
const copies=g=>g.docs.filter(d=>d.id!==keeper(g))
const saved=g=>copies(g).reduce((sum,d)=>sum+d.size,0)
const group=()=>state.groups.find(g=>g.id===current)
const checked=g=>copies(g).every(d=>selected.has(d.id))
const enabled=g=>g.kind==='file'||reviewed.has(g.id)
function toast(message) {
  $('#toast').textContent=message
  clearTimeout(toastTimer)
  toastTimer=setTimeout(()=>$('#toast').textContent='',4500)
}
async function request(path,data) {
  const res=await fetch('/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json','X-Dedupe':'1'},body:JSON.stringify(data)}:{})
  const result=await res.json()
  if (!res.ok) throw Error(result.error)
  return result
}
function reset() {
  keepers.clear(); selected.clear(); reviewed.clear(); skipped.clear()
  current=null; filter=state.options.filter; order=state.options.order; $('#search').value=''; $('#list').scrollTop=0
}
function visible() {
  const q=$('#search').value.trim().toLowerCase()
  const groups=state.groups.filter(g=>
    (filter==='all'||filter===g.kind||(filter==='selected'&&g.docs.some(d=>selected.has(d.id)))||(filter==='skipped'&&skipped.has(g.id))) &&
    g.docs.some(d=>[d.title,d.filename,'#'+d.id].join(' ').toLowerCase().includes(q)))
  if(order==='score') groups.sort((a,b)=>b.score-a.score)
  if(order==='size') groups.sort((a,b)=>saved(b)-saved(a))
  if(order==='name') groups.sort((a,b)=>a.docs[0].title.localeCompare(b.docs[0].title,'de'))
  return groups
}
function preview(d) {
  return state.demo?invoice(d):`<img class="sheet" alt="Vorschau #${d.id}" loading="lazy" src="/api/thumb/${d.id}?v=${state.revision}">`
}
function stats() {
  const count=state.groups.reduce((n,g)=>n+copies(g).length,0)
  const space=state.groups.reduce((n,g)=>n+saved(g),0)
  const items=[
    ['Files','Geprüfte Dokumente',num(state.scanned?state.total-state.excluded:0),'blue'],
    ['Layers','Duplikatgruppen',num(state.groups.length),'violet'],
    ['Copy','Duplikate',num(count),'orange'],
    ['HardDrive','Einsparpotenzial',size(space),'green']]
  $('#metrics').innerHTML=items.map(([i,label,value,color])=>`<article class="panel"><div class="tile ${color}">${icon(i)}</div><div><span>${label}</span><strong>${value}</strong></div></article>`).join('')
}
function render() {
  const locked=!!(state.progress||state.busy)
  $('#status').innerHTML=(state.demo?state.options.demoEnabled?icon('FlaskConical')+'Demo-Modus':'Verbinden':state.error?'Paperless prüfen':'<i></i>Verbunden')+icon('ChevronDown')
  $('#status').title=state.demo?'Mit Paperless-ngx verbinden':state.url
  $('#time').innerHTML=icon('Clock3')+(state.scanned?'Letzter Scan: '+time(state.scanned):'Noch kein Scan')
  $('#scan').disabled=locked
  $('#scan').innerHTML=locked?icon('LoaderCircle')+'Bitte warten':icon('ScanLine')+'Scan starten'
  $('#progress').innerHTML=state.progress?progressHtml():state.error?`<div class="notice warning">${icon('TriangleAlert')}${esc(state.error)}${button('dismiss','X','Schließen')}</div>`:
    state.excluded?`<div class="notice">${state.excluded} Dokumente mit Versionen oder Löschvermerk ausgelassen.</div>`:''
  stats()
  renderList()
}
function renderList() {
  const groups=visible(), exact=groups.filter(g=>g.kind==='file')
  if(!groups.some(g=>g.id===current)) current=groups[0]?.id
  $('#count').textContent=groups.length
  $('[data-act="filter"]').classList.toggle('highlight',filter!=='all'||order!=='new')
  $('#bulk').innerHTML=`<label><input type="checkbox" id="all" ${!exact.length?'disabled':''} ${exact.length&&exact.every(checked)?'checked':''}>Alle identischen auswählen</label><span>${exact.length}</span>`
  $('#all').indeterminate=exact.some(g=>copies(g).some(d=>selected.has(d.id)))&&!$('#all').checked
  $('#list').innerHTML=groups.map(g=>{
    const d=g.docs[0]
    return `<div class="row ${current===g.id?'chosen':''}" data-row="${g.id}">
      <input type="checkbox" data-select="${g.id}" aria-label="Duplikate von ${esc(d.title)} auswählen" ${checked(g)?'checked':''}>
      <button data-act="open" data-id="${g.id}" aria-pressed="${current===g.id}">
        <span class="mini">${preview(d)}</span>
        <span class="rowtext"><b title="${esc(d.title)}">${esc(d.title)}</b><small>${g.docs.length} Dokumente <em>·</em> ${size(g.docs.reduce((n,d)=>n+d.size,0))}${skipped.has(g.id)?' · Zurückgestellt':''}</small></span>
        <span class="pill ${g.kind}" title="${g.kind==='file'?'Gleiche Prüfsumme':'OCR-Ähnlichkeit'}">${g.score} %</span>
      </button></div>`
  }).join('') || `<div class="empty">${state.groups.length?'Keine passenden Gruppen.':'Keine offenen Gruppen.'}</div>`
  for(const g of groups) if(!checked(g)&&copies(g).some(d=>selected.has(d.id))) $('[data-select="'+g.id+'"]').indeterminate=true
  compare(groups)
  const n=selected.size
  $('#selection').innerHTML=n?`<div class="batch"><strong>${icon('SquareCheck')}${n} ${n===1?'Dokument':'Dokumente'} ausgewählt</strong><button data-act="clear">Auswahl aufheben</button><button class="danger" data-act="batch" ${state.progress?'disabled':''}>${icon('Trash2')}Auswahl löschen (${n})</button></div>`:''
  document.body.classList.toggle('selecting',!!n)
  if(!state.options.allowDelete) {
    document.querySelectorAll('main .danger,main input[type=checkbox]').forEach(b=>b.disabled=true)
    $('#bulk').textContent='Nur Lesen · Löschungen deaktiviert'
  }
  if(state.stale)document.querySelectorAll('main .danger').forEach(b=>{b.disabled=true;b.title='Neuer Scan erforderlich'})
}
function detailLink(d) {
  return state.demo?'':`<a href="${esc(state.publicUrl||state.url)}/documents/${d.id}/details" target="_blank" rel="noopener noreferrer" title="In Paperless öffnen" aria-label="In Paperless öffnen">${icon('ExternalLink')}</a>`
}
function card(d,g) {
  const keep=d.id===keeper(g)
  return `<article class="doc ${keep?'kept':''}">
    <button class="preview" data-act="preview" data-id="${d.id}" aria-label="Vorschau von #${d.id}">
      <span class="tag">${icon(keep?'CircleCheck':'Copy')}${keep?'Behalten':'Duplikat'}</span>
      <span class="expand">${icon('Maximize2')}</span>${preview(d)}
    </button>
    <div class="details">
      <div class="filename">${icon('FileText')}<strong title="${esc(d.filename)}">${esc(d.filename)}</strong>${detailLink(d)}</div>
      ${!state.demo?'<div class="doc-title">'+esc(d.title)+'</div>':''}
      <dl>
        <dt>Dokument-ID</dt><dd>#${d.id}</dd>
        <dt>Hinzugefügt</dt><dd>${date(d.added)}</dd>
        <dt>Dateigröße</dt><dd>${size(d.size)}</dd>
        <dt>Seiten</dt><dd>${esc(d.pages??'–')}</dd>
        ${!state.demo?'<dt>Tags / ASN</dt><dd>'+d.tags+' / '+esc(d.asn??'–')+'</dd>':''}
      </dl>
      ${g.docs.length>2?`<div class="choice">${keep?'Behalten':`<button data-act="keep" data-id="${d.id}">Behalten</button><label><input type="checkbox" data-doc="${d.id}" ${selected.has(d.id)?'checked':''}>Löschen</label>`}</div>`:''}
    </div>
  </article>`
}
function compare(groups) {
  const g=group(), el=$('#comparison'), i=groups.indexOf(g)
  if(state.demo&&!state.options.demoEnabled) {
    el.innerHTML='<div class="empty"><button class="primary" data-act="settings">Paperless verbinden</button></div>'
    return
  }
  if(!g) {
    el.innerHTML=`<div class="empty">${icon('FileCheck2')}<h2>${!state.scanned?'Bereit für den ersten Scan':state.groups.length?'Keine passenden Treffer':'Keine offenen Duplikate'}</h2><p>${!state.scanned?num(state.total)+' Dokumente in Paperless-ngx gefunden.':state.groups.length?'Passe die Filter oder die Suche an.':'Starte einen neuen Scan, um den Bestand zu prüfen.'}</p>
    ${state.groups.length?'<button class="secondary" data-act="unfilter">Filter zurücksetzen</button>':''}</div>`
    return
  }
  const exact=g.kind==='file', many=g.docs.length>2
  const marked=copies(g).filter(d=>selected.has(d.id)).length
  const difference=g.docs.map(d=>({id:d.id,values:d.numbers.filter(x=>g.docs.some(o=>!o.numbers.includes(x))).slice(0,8)})).filter(d=>d.values.length)
  el.innerHTML=`<div class="comparehead flex">
    <h2>Dokumentvergleich</h2>
    <span class="pill ${g.kind}">${icon(exact?'CheckCheck':'ScanText')}${exact?'Identische Dateien':g.score+' % OCR-Ähnlichkeit'}</span>
    <div class="pager push">${button('prev','ChevronLeft','Vorherige Gruppe',i===0)}<span>${i+1} von ${groups.length}</span>${button('next','ChevronRight','Nächste Gruppe',i===groups.length-1)}</div>
    </div>
    ${exact?'':`<div class="review">
      <b>OCR-Treffer prüfen</b> · Auch ähnliche Texte können verschiedene Dokumente sein.
      ${difference.length?'<p>Abweichende Zahlen (Auszug)<br>'+difference.map(x=>'#'+x.id+' · '+esc(x.values.join(', '))).join('<br>')+'</p>':''}
      <button data-act="texts">${icon('ScanText')}OCR-Texte vergleichen</button>
      <label><input type="checkbox" id="review" ${enabled(g)?'checked':''}>Ich habe die Dokumente verglichen.</label></div>`}
    <div class="cards ${many?'many':''}">
      ${g.docs.map(d=>card(d,g)).join('')}
      ${many?'':`<button class="swap" data-act="keep" data-id="${copies(g)[0].id}" title="Behaltenes Dokument wechseln" aria-label="Behaltenes Dokument wechseln">${icon('ArrowRightLeft')}</button>`}
    </div>
    <div class="foot flex">
      <button class="secondary" data-act="skip">${icon('SkipForward')}Überspringen</button>
      <button class="danger push" data-act="delete" ${!enabled(g)||state.progress||state.busy||(many&&!marked)?'disabled':''}>${icon('Trash2')}${many?'Löschen ('+marked+')':'Duplikat löschen'}</button>
    </div>`
}
function show(title,body,wide=false) {
  dialog.className=wide?'wide':''
  dialog.innerHTML=`<div class="dialogtitle flex"><h2 id="modal-title">${esc(title)}</h2><div class="push">${button('close','X','Schließen')}</div></div><div class="modalbody">${body}</div><div id="error" role="alert"></div>`
  if(!dialog.open) dialog.showModal()
  dialog.scrollTop=0
}
function settings() {
  show('Einstellungen',`
    <form id="settings">
    <h3>Paperless-ngx</h3>
    <p>${state.options.managed?'Verbindung über docker.yaml · '+esc(state.url):state.demo&&!state.options.demoEnabled?'Bitte Paperless verbinden.':state.demo?'Im Demo-Modus werden nur Beispieldaten geändert. Verbinde deine Instanz für einen echten Scan.':'Verbunden mit '+esc(state.url)+'. Zugangsdaten gelten nur für diese Sitzung.'}</p>
    ${state.demo?`<label>Paperless-URL<input name="url" type="url" placeholder="https://paperless.example.de" value="${esc(state.url)}" required ${state.fixed?'readonly':''}></label>
    <label>API-Token<input name="token" autocomplete="off" type="password" placeholder="Token aus „Mein Profil“" required></label>
    <small>Der Server hält den Token nur im Arbeitsspeicher. Verwende HTTPS oder ein vertrauenswürdiges lokales Netz.</small>`:''}
    <hr>
    <h3>Erkennung</h3>
    <label class="inline"><input id="ocr" type="checkbox" ${threshold?'checked':''}>Ähnliche OCR-Texte einbeziehen</label>
    <label>Mindestähnlichkeit <output>${threshold||state.options.threshold} %</output><input type="range" min="75" max="100" id="threshold" value="${threshold||state.options.threshold}" ${!threshold?'disabled':''}></label>
    <small>Der nächste Scan vergleicht immer Prüfsumme und Dateigröße. OCR nutzt Wortfolgen ab ${state.options.minWords} Wörtern. Ein niedrigerer Wert liefert mehr mögliche Treffer.</small>
    <div class="actions">
      <button type="button" ${state.options.managed?'hidden':''} class="secondary" data-act="demo">${state.demo?'Demo zurücksetzen':'Trennen'}</button>
      ${state.demo?'<button type="button" data-act="apply">Übernehmen</button>':''}
      <button class="primary" type="submit">${state.demo?'Verbinden':'Speichern'}</button>
    </div></form>`)
  if(state.options.managed) dialog.querySelector('[data-act="demo"]').remove()
  if(state.options.locked) {
    $('#ocr').disabled=true
    $('#threshold').disabled=true
    $('#settings h3:last-of-type').textContent='Erkennung · in docker.yaml festgelegt'
  }
}
function showFilter() {
  const options=(obj,val)=>Object.entries(obj).map(([v,label])=>`<option value="${v}" ${v===val?'selected':''}>${label}</option>`).join('')
  show('Filtern und sortieren',`<form id="filters">
    <label>Gruppen anzeigen<select name="filter">${options({all:'Alle Gruppen',file:'Identische Dateien',ocr:'Ähnliche OCR-Texte',selected:'Mit Auswahl',skipped:'Übersprungen'},filter)}</select></label>
    <label>Sortierung<select name="order">${options({new:'Höchste Dokument-ID zuerst',score:'Ähnlichkeit',size:'Einsparpotenzial',name:'Titel A–Z'},order)}</select></label>
    <div class="actions"><button type="button" data-act="unfilter">Zurücksetzen</button><button class="primary">Anwenden</button></div></form>`)
}
function history() {
  show('Verlauf',`<p>Aktivitäten dieser Sitzung${state.demo?' im Demo-Modus':''}.</p>`+state.history.map(h=>`<div class="event"><small>${time(h.at)}</small><b>${esc(h.message)}</b>${h.ids.map(id=>'#'+id).join(', ')}</div>`).join(''))
}
function confirmDelete(ids) {
  if(!ids.length||state.progress||!state.options.allowDelete)return
  if(state.options.limit && ids.length>state.options.limit)return toast('Maximal '+state.options.limit+' Dokumente pro Löschung.')
  const groups=state.groups.filter(g=>g.docs.some(d=>ids.includes(d.id)))
  if (groups.some(g=>!enabled(g))) return toast('Bitte zuerst alle OCR-Treffer prüfen.')
  show(ids.length===1?'Duplikat löschen?':ids.length+' Duplikate löschen?',`
    <p>${state.demo?'Demo-Modus · Die Löschung wird nur simuliert.': 'Die markierten Dokumente werden in den Paperless-Papierkorb verschoben. Tags, Notizen und andere Metadaten werden nicht übertragen.'}</p>
    <div class="confirm-list">${groups.map(g=>`<div class="event"><b>${esc(g.docs[0].title)}</b>${g.docs.map(d=>`<span class="${ids.includes(d.id)?'red':'ok'}">${ids.includes(d.id)?'Löschen':'Behalten'} · #${d.id} · ${esc(d.filename)}</span>`).join('')}</div>`).join('')}</div>
    <form id="confirm"><div class="actions"><button type="button" class="secondary" data-act="close">Abbrechen</button><button class="danger">${icon('Trash2')}Jetzt löschen (${ids.length})</button></div></form>`)
  const body={ids,revision:state.revision,reviewed:[...reviewed],confirm:true}
  $('#confirm').onsubmit=e=>{
    e.preventDefault()
    execute(async()=>{
      $('#confirm .danger').textContent='Löschen läuft …'
      const next=await request('delete',body)
      ids.forEach(id=>selected.delete(id))
      state=next
      dialog.close()
      render()
      if(!state.error) toast(state.demo?'Demo-Löschung abgeschlossen.':ids.length+' im Papierkorb.')
    })
  }
}
function progressHtml() {
  const {done,total,phase}=state.progress
  return `<div class="notice">${icon('ScanLine')}${phase} · ${num(done)} / ${num(total)}<progress value="${done}" max="${total||1}"></progress><button data-act="cancel">Abbrechen</button></div>`
}
async function poll() {
  clearTimeout(polling)
  try {
    const next=await request('state')
    if(next.progress) {
      state.progress=next.progress
      $('#progress').innerHTML=progressHtml()
      polling=setTimeout(poll,450)
    } else {
      if(next.revision!==state.revision) reset()
      state=next; render()
      if(!state.error) toast('Scan abgeschlossen · '+state.groups.length+' Gruppen')
    }
  } catch {toast('Verbindung unterbrochen. Versuche es erneut …'); polling=setTimeout(poll,3000)}
}
async function startScan() {
  state=await request('scan',{threshold})
  dialog.close(); render()
  polling=setTimeout(poll,400)
}
async function execute(fn) {
  if(pending)return
  pending=true
  dialog.querySelectorAll('button').forEach(b=>b.disabled=true)
  try { await fn() } catch(err) {
    const message=err.message==='Failed to fetch'?'Server nicht erreichbar. Bitte Verbindung prüfen.':err.message
    if(dialog.open) $('#error').textContent=message
    else toast(message)
  } finally {pending=false; dialog.querySelectorAll('button').forEach(b=>b.disabled=false)}
}
function openGroup(id,scroll=false) {
  current=id; renderList()
  if(scroll && matchMedia('(max-width: 860px)').matches) $('#comparison').scrollIntoView({behavior:'smooth'})
  else {
    const row=$('.chosen'), list=$('#list')
    if(row&&(row.offsetTop<list.scrollTop||row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)) list.scrollTop=row.offsetTop
  }
}
function selectGroup(g,on) {
  if(!enabled(g)) {openGroup(g.id,true); toast('Bitte zuerst die OCR-Dokumente vergleichen und die Prüfung bestätigen.');return}
  for(const d of copies(g)) on?selected.add(d.id):selected.delete(d.id)
}
function showPreview(id) {
  const d=group().docs.find(d=>d.id===id)
  show(d.filename,`<div class="large">${preview(d)}</div><div class="flex">#${id} · ${esc(d.title)} ${detailLink(d)}</div>`,true)
}
async function showTexts() {
  const g=group()
  show('OCR-Texte vergleichen','<p>Texte werden geladen …</p>',true)
  const texts=[]
  for (const d of g.docs) {
    const content=state.demo?[d.brand,d.title,date(d.created),'Max Mustermann','Rechnungsbetrag '+d.amount+' €'].join('\n')
      :(await request('text/'+d.id)).text
    texts.push(content.split(/(\s+)/))
  }
  const sets=texts.map(tokens=>new Set(tokens.map(w=>w.toLowerCase())))
  $('.modalbody').innerHTML='<p>Markiert sind Wörter und Zahlen, die in mindestens einem anderen Dokument fehlen. Die Markierung berücksichtigt weder Reihenfolge noch Häufigkeit.</p><div class="texts">'+
    texts.map((tokens,i)=>'<section><b>#'+g.docs[i].id+' · '+esc(g.docs[i].filename)+'</b><pre>'+
      tokens.map(w=>w.trim() && sets.some(s=>!s.has(w.toLowerCase()))?'<mark>'+esc(w)+'</mark>':esc(w)).join('')+
      '</pre></section>').join('')+'</div>'
}
const actions={
  home:()=>{dialog.close();window.scrollTo(0,0)}, history, settings, filter:showFilter, close:()=>dialog.close(),
  scan:()=>state.demo&&!state.options.demoEnabled?settings():selected.size?show('Erneut scannen?','<p>Die aktuelle Auswahl wird nach dem Scan aufgehoben.</p><div class="actions"><button data-act="close">Abbrechen</button><button class="primary" data-act="rescan">Scan starten</button></div>'):execute(startScan),
  rescan:()=>execute(startScan),
  cancel:()=>execute(()=>request('cancel',{})),
  dismiss:()=>{state.error=state.stale?'Bitte vor weiteren Löschungen erneut scannen.':''; render()},
  demo:()=>execute(async()=>{state=await request('demo',{});threshold=state.threshold;reset();dialog.close();render()}),
  apply:()=>{threshold=$('#ocr').checked?Number($('#threshold').value):0; dialog.close(); toast('Einstellungen für den nächsten Scan übernommen.')},
  open:id=>openGroup(id,true), preview:showPreview, texts:()=>execute(showTexts),
  prev:()=>openGroup(visible()[visible().indexOf(group())-1].id),
  next:()=>openGroup(visible()[visible().indexOf(group())+1].id),
  skip:()=>{
    const groups=visible(), i=groups.indexOf(group())
    skipped.add(current)
    const next=[...groups.slice(i+1),...groups.slice(0,i)].find(g=>!skipped.has(g.id))
    openGroup(next?.id??groups[(i+1)%groups.length].id)
    if(!next)toast('Alle sichtbaren Gruppen wurden übersprungen.')
  },
  keep:id=>{
    const g=group()
    if(selected.delete(id))selected.add(keeper(g))
    keepers.set(g.id,id); stats(); renderList()
  },
  unfilter:()=>{filter='all';order='new';$('#search').value='';dialog.close();renderList()},
  clear:()=>{selected.clear();renderList()},
  batch:()=>confirmDelete([...selected]),
  delete:()=>{
    const docs=copies(group()), marked=docs.filter(d=>selected.has(d.id))
    confirmDelete((docs.length>1?marked:docs).map(d=>d.id))
  }
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button[data-act]')
  if (!b||pending||!state)return
  actions[b.dataset.act]?.(Number(b.dataset.id))
})
dialog.addEventListener('cancel',e=>{if(pending)e.preventDefault()})
dialog.addEventListener('click',e=>{if(e.target===dialog&&!pending)dialog.close()})
document.addEventListener('change',e=>{
  const el=e.target, on=el.checked
  if(el.id==='ocr') {$('#threshold').disabled=!on;return}
  if(el.id==='all')visible().filter(g=>g.kind==='file').forEach(g=>selectGroup(g,on))
  else if(el.dataset.select)selectGroup(state.groups.find(g=>g.id===Number(el.dataset.select)),on)
  else if(el.id==='review') {
    if(on)reviewed.add(current)
    else {selectGroup(group(),false); reviewed.delete(current)}
  } else if(el.dataset.doc) {
    const id=Number(el.dataset.doc)
    if(!enabled(group()))toast('Bitte zuerst den Vergleich bestätigen.')
    else on?selected.add(id):selected.delete(id)
  } else return
  renderList()
})
document.addEventListener('input',e=>{
  if(e.target.id==='search'&&state)renderList()
  if(e.target.id==='threshold')$('output').textContent=e.target.value+' %'
})
document.addEventListener('submit',e=>{
  e.preventDefault()
  const data=Object.fromEntries(new FormData(e.target))
  if(e.target.id==='filters') {
    filter=data.filter;order=data.order;dialog.close();renderList()
  }
  if(e.target.id==='settings') {
    if(!state.demo)return actions.apply()
    execute(async()=>{
      const t=$('#ocr').checked?Number($('#threshold').value):0
      state=await request('connect',{...data,threshold:t})
      threshold=t;reset();dialog.close();render();if(state.progress)poll();else toast('Verbunden. Der Scan kann jetzt gestartet werden.')
    })
  }
})
async function init() {
  try {
    state=await request('state')
    threshold=state.threshold
    reset();render()
    if(state.demo&&!state.options.demoEnabled)settings()
    if(state.progress||state.busy)poll()
  } catch(e) {$('#progress').innerHTML='<div class="notice warning">Verbindung fehlgeschlagen. <button data-act="retry">Neu laden</button></div>'; $('[data-act="retry"]').onclick=()=>location.reload();console.error(e)}
}
init()
