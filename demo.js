import {setTimeout as delay} from 'node:timers/promises'

const examples = [
  ['Telekom Rechnung März 2025','Telekom_2025-03.pdf', 'Telekom', 100, 1.24, 2, '2025-03-14'],
  ['Amazon Bestellung 305-1284','Amazon_Rechnung.pdf','amazon', 98, 0.46, 3, '2025-03-10'],
  ['Stromabrechnung 2024','Strom_2024.pdf','EnBW', 100, 3.2, 2, '2025-03-07'],
  ['Kontoauszug Februar 2025','Kontoauszug_02.pdf','Sparkasse', 94, 1.48, 2, '2025-03-01'],
  ['Versicherungsschein Kfz','Police_Kfz.pdf','Allianz', 100, 4.2, 3, '2025-02-24'],
  ['Rechnung Internet Februar','Internet_Februar.pdf','Vodafone', 92, 0.86, 2, '2025-02-14'],
  ['BahnCard Rechnung','BahnCard.pdf','DB', 100, 0.52, 2, '2025-02-11'],
  ['Beitragsbescheid 2025','Beitrag.pdf','AOK', 97, 2.4, 2, '2025-02-04'],
  ['Telekom Rechnung Januar','Telekom_2025-01.pdf','Telekom', 100, 1.12, 2, '2025-01-14'],
  ['Jahreskontoauszug 2024','Jahresauszug.pdf','Sparkasse', 100, 3.88, 3, '2025-01-08'],
  ['Amazon Bestellung 028-7321','Amazon_12.pdf','amazon', 96, 0.63, 2, '2024-12-17'],
  ['Hausratversicherung','Hausrat.pdf','Allianz', 100, 2.1, 2, '2024-12-12']
]

export function demoGroups() {
  return examples.map(([title,file,brand,score,mb,count,date],i)=>{
    const id = 2841 - i*53
    const docs = Array.from({length:count},(_,j)=>{
      const added = new Date(Date.parse(date)+(j+1)*86400000).toISOString()
      const amount = i===0 ? '49,95' : i===1 && j===1 ? '84,90' : (34.9+i*12).toFixed(2).replace('.',',')
      const numbers = [String(id*7201),date,amount]
      return {id:id+j*6, title, brand, amount, added, created:date, numbers,
        filename:j ? file.replace('.pdf',' ('+j+').pdf') : file, pages:1, tags:j?0:2,
        size:Math.round((mb+(score===100?0:j*0.06))*1e6)}
    })
    return {id,kind:score===100?'file':'ocr',score,docs}
  })
}

export async function scanDemo(session,threshold,progress,signal) {
  progress.total = 2847 - session.removed.size
  for (let i=1;i<=12;i++) {
    await delay(105,undefined,{signal})
    progress.done = Math.round(progress.total*i/12)
  }
  return demoGroups().filter(g=>g.kind==='file'||(threshold && g.score>=threshold))
    .map(g=>({...g,docs:g.docs.filter(d=>!session.removed.has(d.id))})).filter(g=>g.docs.length>1)
}
