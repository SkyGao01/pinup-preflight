import {readFileSync,writeFileSync} from 'node:fs';
import {writePages} from './pages.mjs';
const file=n=>new URL(n,import.meta.url);
const read=n=>readFileSync(file(n),'utf8').replaceAll('\r','');
const rel='../';
const font=n=>readFileSync(file(rel+'src/'+n+'.woff2')).toString('base64');
const license=read(rel+'LICENSE')+'\n'+read(rel+'THIRD_PARTY.txt').split('\nDM Sans (Latin, variable)').map((s,i)=>i?'DM Sans (Latin, variable)'+s:'').join('');
if(!license.includes("Newsreader Project Authors")||!license.includes('SIL OPEN FONT LICENSE'))throw Error('Missing font notices');
const section=read(rel+'src/section.svg').split('  <g stroke="#444" stroke-width=".7">')[0]
   .replace(/<desc>[\s\S]*?<\/desc>/,'').replace('0 0 900 338','0 0 900 310')+'</svg>';
if(section.includes('class="leaders"')||!section.includes('bank-elm'))throw Error('Check illustration');
const items={
  SANS:font('dm-sans'),SERIF:font('newsreader'),
  LOGO:read(rel+'src/index.html').match(/<svg viewBox="0 0 40 42"[\s\S]*?<\/svg>/)[0],
  SECTION:section,NOTICES:license.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;'),
  MATH:read('math.mjs').replaceAll('export ',''),CSS:read('style.css'),FIELDS:read('fields.html'),UI:read('results.js')+'\n'+read('ui.js')
};
const html=read('tools.html').replace(/@@([A-Z]+)@@/g,(_,key)=>items[key]);
if(/@@[A-Z]+@@/.test(html))throw Error('Missing calculator template input');
writeFileSync(file('../Pinup-Print-Calculators.html'),html);
writePages(html,file);
console.log('Wrote offline calculators, '+Buffer.byteLength(html)+' bytes.');
