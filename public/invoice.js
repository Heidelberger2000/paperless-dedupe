// Hand-drawn example pages for the local demo. No customer files or external assets.
export function invoice(doc) {
  const {brand, amount, title, created, numbers} = doc
  const date = created.split('-').reverse().join('.')
  const color = {Telekom:'#e20074',amazon:'#ef951e',EnBW:'#f68300',Sparkasse:'#e01e23',
    Allianz:'#005598', Vodafone:'#e60000',DB:'#ed142d',AOK:'#139858'}[brand]
  const telecom = brand==='Telekom'
  const logo = telecom ? `<path fill="${color}" d="M41 32H115V57H109Q107 38 90 38H86V88Q86 96 99 96V102H57V96Q70 96 70 88V38H66Q49 38 47 57H41Z M41 64H55V78H41Z M101 64H115V78H101Z"/>`
    : `<text x="40" y="83" font-weight="bold" font-size="49" fill="${brand==='amazon'?'#192537':color}">${brand}</text>
    ${brand==='amazon'?'<path d="M59 88 Q125 123 206 87" fill="none" stroke="#f59b23" stroke-width="6"/>':''}`
  const line = (x,y,w,c='#b9bdc6',h=1)=>`<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`
  const text = (x,y,label,size=11,bold=false,c='#222531',align='start')=>
    `<text x="${x}" y="${y}" font-size="${size}" font-weight="${bold?'bold':'normal'}" fill="${c}" text-anchor="${align}">${label}</text>`
  const row = (y,left,right,bold=false)=>text(47,y,left,13,bold)+text(545,y,right,13,bold,'#202633','end')
  const fine = (x,y,label)=>text(x,y,label,9,false,'#414455')
  const sum = Number(amount.replace(',','.'))
  const euro = val=>val.toFixed(2).replace('.',',')+' €'
  return `<svg class="sheet" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 595 842" font-family="Arial,sans-serif" aria-label="Beispieldokument">
    <rect width="595" height="842" fill="white"/>${logo}
    ${text(548,61,telecom?'Telekom Deutschland GmbH':brand,13,true,color,'end')}
    ${text(548,80,'Kundenservice · 53171 Bonn',10,false,'#333','end')}
    ${fine(46,156,brand+' · Kundenservice · 53171 Bonn')}${line(46,161,201)}
    ${text(46,193,'Max Mustermann',14)}${text(46,212,'Musterstraße 12',14)}${text(46,231,'12345 Musterstadt',14)}
    ${['Rechnungsdatum','Rechnungsnummer','Kundennummer','Buchungskonto'].map((l,i)=>text(336,155+20*i,l,11,true)+text(549,155+20*i,[date,numbers[0],'204 158 940','951 063 742'][i],11,false,'#242631','end')).join('')}
    ${text(46,318,telecom?'Ihre Festnetz-Rechnung':title,24,true,color)}
    ${text(46,351,'Guten Tag Herr Mustermann,',13)}
    ${text(46,373,'vielen Dank, dass Sie unsere Leistungen nutzen. Hier ist Ihre Übersicht.',12)}
    ${line(46,414,503,color,3)}
    ${row(437,'Ihre Leistungen','Betrag',true)}${line(46,448,503)}
    ${row(473,telecom?'MagentaZuhause L':'Grundbetrag',euro(sum/1.19-5))}
    ${row(498,telecom?'Speedport Smart':'Weitere Leistungen','5,00 €')}
    ${line(46,511,503)}${row(534,'Summe netto',euro(sum/1.19))}
    ${row(557,'Umsatzsteuer 19 %',euro(sum-sum/1.19))}
    ${line(46,574,503,color,2)}${line(46,577,503,'#f1f2f4',42)}
    ${text(53,604,'Rechnungsbetrag',16,true)}${text(542,604,amount+' €',17,true,color,'end')}
    ${text(46,661,'Der Betrag wird wie vereinbart von Ihrem Konto abgebucht.',12)}
    ${text(46,685,'Freundliche Grüße',12)}${text(46,703,'Ihr '+brand+' Team',12,true)}
    ${line(46,754,503,color,2)}
    ${[brand+' GmbH','Kontakt','Bankverbindung'].map((label,i)=>text(46+174*i,777,label,10,true)+fine(46+174*i,792,['Musterallee 140','Service 0800 555 1200','Musterbank Bonn'][i])+fine(46+174*i,805,['53171 Bonn','Kundenbetreuung','DE00 0000 0000 0000'][i])).join('')}
  </svg>`
}
