import {createHash} from 'node:crypto'
import {features, groupDocuments} from './matching.js'

export function setting(key, fallback, min, max) {
  const value = process.env[key] ?? String(fallback)
  if (typeof fallback==='boolean' && ['true','false'].includes(value)) return value==='true'
  if (Array.isArray(min) && min.includes(value)) return value
  if (typeof fallback==='number' && /^\d+$/.test(value) && +value>=min && +value<=max) return +value
  throw Error('Ungültiger Konfigurationswert für '+key)
}
const pageSize=setting('API_PAGE_SIZE',50,1,100)
const concurrency=setting('API_CONCURRENCY',3,1,16)
const timeoutMs=setting('API_TIMEOUT_SECONDS',45,1,600)*1000
export const minWords=setting('OCR_MIN_WORDS',24,14,10000)

export class Problem extends Error {}

export function baseUrl(input) {
  let u
  try { u = new URL(input) } catch { throw new Problem('Ungültige Paperless-URL.') }
  if (!['http:','https:'].includes(u.protocol) || u.username || u.password || u.search || u.hash)
    throw new Problem('Bitte nur die HTTP(S)-Basisadresse ohne Zugangsdaten eingeben.')
  return u.href.replace(/\/+$/, '').replace(/\/api$/, '')
}

export class Paperless {
  constructor(url, token) {
    this.url = baseUrl(url)
    if (typeof token !== 'string' || !/^[\x21-\x7e]{1,512}$/.test(token))
      throw new Problem('Bitte einen gültigen API-Token eingeben.')
    this.token = token
  }
  async request(path, signal, method='GET') {
    const response = await fetch(this.url + '/api/documents/' + path, {
      method, redirect:'error', signal:Signal(signal),
      headers:{Authorization:'Token '+this.token, Accept: path.endsWith('thumb/') ? '*/*' : 'application/json'}
    })
    if (!response.ok) {
      await response.body?.cancel()
      const reason = {401:'Token ungültig.',403:'Zugriff verweigert. Berechtigungen prüfen.',
        404:'Adresse oder Dokument nicht gefunden.',429:'Zu viele Anfragen. Bitte später erneut versuchen.'}
      throw new Problem('Paperless (HTTP '+response.status+'): '+(reason[response.status] || 'Anfrage fehlgeschlagen.'))
    }
    if (method === 'DELETE') {
      await response.body?.cancel()
      if (response.status !== 204) throw new Problem('Löschung nicht bestätigt. Bitte neu scannen.')
      return
    }
    if (path.endsWith('thumb/')) return response
    return response.json()
  }
  async test() {
    const result = await this.request('?page_size=1')
    if (!Array.isArray(result.results)) throw new Problem('Keine Paperless-Dokumentliste erhalten.')
    return result.count
  }
  async describe(row, signal, ocr) {
    const {id} = row
    if (!Number.isSafeInteger(id) || id<1) throw new Problem('Ungültige Dokument-ID.')
    const meta = await this.request(id+'/metadata/',signal)
    const checksum = meta.original_checksum
    const size = meta.original_size
    if (!checksum || !Number.isSafeInteger(size) || size<=0) throw new Problem('Originaldaten fehlen bei #'+id+'.')
    const fingerprint = createHash('sha256').update(JSON.stringify([
      id,row.title,row.modified,row.content,row.tags,row.archive_serial_number,
      row.correspondent,row.document_type,row.versions,checksum,size
    ])).digest('hex')
    return {id, checksum, size, fingerprint,
      title:row.title || row.original_file_name || 'Dokument #'+id,
      filename:row.original_file_name || meta.original_filename || 'Dokument #'+id,
      added:row.added || '', created:row.created_date || row.created || '',
      pages:row.page_count, asn:row.archive_serial_number, tags:row.tags?.length || 0,
      numbers:ocr ? [...new Set((row.content || '').match(/\d+(?:[.,:/-]\d+)*/g) || [])].slice(0,200) : [],
      grams:ocr ? features(row.content,minWords) : []}
  }
  async scan(threshold, progress, signal) {
    const docs = [], seen = new Set()
    let page=1, total
    do {
      const data = await this.request('?page_size='+pageSize+'&ordering=id&page='+page,signal)
      total ??= data.count
      if (data.count !== total || !Array.isArray(data.results) || !Number.isSafeInteger(total))
        throw new Problem('Dokumentbestand hat sich geändert. Bitte neu scannen.')
      progress.total = total
      const rows = []
      for (const row of data.results) {
        if (seen.has(row.id)) throw new Problem('Doppelte ID in der API-Liste. Bitte neu scannen.')
        seen.add(row.id)
        if (protectedDoc(row)) { progress.excluded++; progress.done++ }
        else rows.push(row)
      }
      for (let i=0;i<rows.length;i+=concurrency) {
        const batch = await Promise.all(rows.slice(i,i+concurrency).map(row=>this.describe(row,signal,threshold)))
        docs.push(...batch)
        progress.done += batch.length
      }
      page++
      if (!data.next || !data.results.length) break
    } while (seen.size < total)
    if (seen.size !== total) throw new Problem('Unvollständige Dokumentliste. Bitte neu scannen.')
    progress.phase = 'Vergleiche Dokumente'
    return groupDocuments(docs, threshold, ()=>signal.throwIfAborted())
  }
  async validate(doc) {
    const row = await this.request(doc.id+'/')
    if (row.id !== doc.id || protectedDoc(row) || (await this.describe(row)).fingerprint !== doc.fingerprint)
      throw new Problem('Dokument #'+doc.id+' hat sich geändert. Bitte erneut scannen.')
  }
}

function protectedDoc(row) {
  return row.deleted_at || row.root_document || row.versions?.some(v=>v.id!==row.id)
}
function Signal(signal) {
  const timeout = AbortSignal.timeout(timeoutMs)
  return signal ? AbortSignal.any([signal,timeout]) : timeout
}
