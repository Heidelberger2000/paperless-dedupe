import {setImmediate as yieldLoop} from 'node:timers/promises'

export function words(content) {
  return (content || '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []
}

// Compact fingerprints for OCR candidates only. Never used as file checksums.
export function features(content,minWords=24) {
  const tokens = words(content)
  if (tokens.length < minWords) return []
  const grams = new Set()
  for (let i = 2; i < tokens.length; i++) {
    const gram = tokens[i-2] + ' ' + tokens[i-1] + ' ' + tokens[i]
    let h = 2166136261
    for (let j = 0; j < gram.length; j++) h = Math.imul(h ^ gram.charCodeAt(j), 16777619)
    grams.add(h >>> 0)
  }
  return grams.size < 12 ? [] : Uint32Array.from(grams).sort().subarray(0, 2048).slice()
}

function dice(a,b) {
  let i=0, j=0, common=0
  while (i<a.length && j<b.length) {
    if (a[i] === b[j]) { common++; i++; j++ }
    else if (a[i]<b[j]) i++
    else j++
  }
  return 200 * common / (a.length + b.length)
}

export async function groupDocuments(docs, threshold, checkpoint = () => {}) {
  const exact = new Map(), groups = []
  for (const doc of docs) {
    const key = doc.checksum + '/' + doc.size
    if (!exact.has(key)) exact.set(key, [])
    exact.get(key).push(doc)
  }
  if (threshold) {
    // At Dice >= t at least t/(2-t) of either set is shared. Index a
    // sufficiently long prefix of each sorted set to find candidate groups.
    const index = new Map()
    let n=0
    for (const list of exact.values()) {
      if (++n % 100 === 0) { await yieldLoop(); checkpoint() }
      const doc = list[0], a = doc.grams
      if (!a?.length) {
        if (list.length>1) groups.push({kind:'file', score:100, docs:list})
        continue
      }
      const end = a.length - Math.ceil(a.length * threshold / (200-threshold)) + 1
      const candidates = new Set()
      for (let i=0; i<end; i++) {
        for (const other of index.get(a[i]) || []) candidates.add(other)
      }
      let best, highest = 0
      for (const group of candidates) {
        let minimum = 100
        for (const member of group.representatives) {
          minimum = Math.min(minimum, dice(a,member.grams))
          if (minimum < threshold) break
        }
        if (minimum >= threshold && minimum > highest) { highest = minimum; best = group }
      }
      if (best) {
        if (best.docs.length === 1) groups.push(best)
        best.kind = 'ocr'
        best.score = Math.min(best.score, Math.floor(highest))
        best.docs.push(...list)
        best.representatives.push(doc)
      } else {
        const group = {kind:'file', score:100, docs:list, representatives:[doc]}
        if (list.length>1) groups.push(group)
        for (let i=0; i<end; i++) {
          if (!index.has(a[i])) index.set(a[i], [])
          index.get(a[i]).push(group)
        }
      }
    }
  } else {
    for (const list of exact.values()) {
      if (list.length>1) groups.push({kind:'file', score:100, docs:list})
    }
  }
  for (const group of groups) {
    delete group.representatives
    group.docs.sort((a,b)=>a.added.localeCompare(b.added) || a.id-b.id)
    group.id = group.docs[0].id
    for (const doc of group.docs) delete doc.grams
  }
  return groups.sort((a,b)=>b.id-a.id)
}
