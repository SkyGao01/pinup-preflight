import {mkdirSync,writeFileSync} from 'node:fs';
export function writePages(html,file){
const pages=[
 {slug:'24x36-to-11x17',key:'tabloid',link:'24 × 36 to 11 × 17',title:'24 × 36 to 11 × 17 print scale calculator',q:'Is 11 × 17 half size for a 24 × 36 drawing?',
  a:'No. Exact half size is 12 × 18 inches. On 11 × 17 paper with no margins, the short edge limits the print to 45.83%. A 12 pt label prints at 5.5 pt.',
  b:'Choose Show 50% to see the part that would be cut off. If your plotter needs a quarter inch on each edge, select Use ¼ in. The largest fit drops to 43.75%.'},
 {slug:'a1-to-a3',key:'metric',link:'A1 to A3',title:'A1 to A3 print scale calculator',q:'Will an A1 drawing fit on A3 at 50%?',
  a:'Half of 841 × 594 mm is 420.5 × 297 mm. A3 is 420 × 297 mm, so the drawing extends 0.5 mm past the long dimension. At zero margin the largest fit is about 49.94%.',
  b:'With 5 mm on every edge, the printable area is 410 × 287 mm. The short dimension now limits the fit to 48.32%. If you need a measurable print, verify a scale bar before relying on it.'},
 {slug:'architectural-scale',key:'scale',link:'Drawing scale',title:'Architectural drawing scale calculator',q:'How long should a 24 ft wall be on a quarter-inch scale plan?',
  a:'At ¼ inch per foot, a 24 ft wall measures 6 inches on paper. That is a 1:48 scale. Print the same plan at 50% and the wall measures 3 inches, making the printed scale 1:96.',
  b:'Use Reverse direction to start from a ruler measurement. For a metric example, a 4.8 m span at 1:100 measures 48 mm on the original drawing.'},
 {slug:'print-image-ppi',key:'image',link:'Image resolution',title:'Image resolution and print size calculator',q:'How many pixels do I need to print a rendering 24 inches wide?',
  a:'At 150 pixels per inch, a rendering printed 24 inches wide needs 3,600 pixels across. If you enlarge the same file to 36 inches wide, the print has 100 pixels per inch.',
  b:'Use the width the image occupies on the board. An image that takes up only part of the sheet should be measured at its placed size. Enter the resolution your print shop recommends.'},
 {slug:'printed-type-size',key:'type',link:'Printed type size',title:'Printed font size calculator for architecture boards',q:'How large should a label be before I reduce my drawing?',
  a:'If you want a 9 pt label in the final print, start at 18 pt for a 50% reduction. Fitting 24 × 36 inches onto 11 × 17 inches with no margins needs a slightly larger original label of 19.7 pt.',
  b:'Divide the final size you want by the print percentage expressed as a decimal. Round up when choosing a label size. Check a printed sample at your actual viewing distance.'}
];
const site=file('../calculators/');
mkdirSync(site,{recursive:true});
for (const page of pages) {
 const links=pages.filter(p=>p!==page).map(p=>`<a href="${p.slug}.html">${p.link}</a>`).join('');
 const section=`<article id="guide" class="guide"><h2>${page.q}</h2><p>${page.a}</p><p>${page.b}</p><div>${links}</div></article>`;
 const content=html.replace('<body>',`<body data-entry="${page.key}">`)
 .replace(/<title>.*?<\/title>/,`<title>${page.title} | Pinup Preflight</title>`)
 .replace(/<meta name="description".*?>/,`<meta name="description" content="${page.a}">`)
 .replace('</footer>','</footer>\n'+section)
 .replace(/<div id="headline">[\s\S]*?\n    <\/div>/,'<div id="headline"><div><h2 id="answerTitle"></h2><p class="value"><span id="value"></span><span id="suffix"></span></p></div><p id="takeaway"></p></div>');
 writeFileSync(new URL(page.slug+'.html',site),content);
}
}
