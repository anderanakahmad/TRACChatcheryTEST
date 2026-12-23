import { loadNests, isDemo, isLive } from './api.js';
import { SITE } from './config.js?v=incubating-v14';
import {translate,localizeRecordText} from './i18n.js?v=v18b-mobile-browse';
import {createQrSvg} from './qr.js';
import {daysSinceRelocation,displayPhase} from './phase.js';
import {initThemeToggle} from './theme.js?v=8-bm';

const $ = (id) => document.getElementById(id);
const output = (id, text) => { $(id).textContent = text; };
const safe = (s) => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const currentDate = () => { const d = new Date(); return new Date(d.getFullYear(),d.getMonth(),d.getDate()); };
const parseDate = (s) => s ? new Date(`${s}T12:00:00`) : null;
const daysBetween = (a,b) => Math.round((Date.UTC(b.getFullYear(),b.getMonth(),b.getDate()) - Date.UTC(a.getFullYear(),a.getMonth(),a.getDate())) / 86400000);
const dateText = (s) => s && !Number.isNaN(parseDate(s)?.getTime()) ? parseDate(s).toLocaleDateString(locale(),{day:'numeric',month:'short',year:'numeric'}) : tr('notRecorded');
const numberText = (n) => Number(n ?? 0).toLocaleString(locale());
const phaseTypes = ['incubating','emergence_soon','awaiting_update','emerged','excavated'];
const filteredStatus = (s) => phaseTypes.includes(s)?tr(s):tr('monitoring');
const statusClass = (s) => phaseTypes.includes(s)?s:'incubating';
const goodNum = (n) => n !== null && n !== undefined && n !== '' && Number.isFinite(Number(n));
let allNests = [];
let viewMode = 'grid';
const NESTS_PER_PAGE=50;
let nestPage=1;
let browseOrder=[];
let openNestId=null;
let dialogReturnElement=null;
let dialogReturnScrollY=null;
let dialogMoved=false;
let dialogSkipRestore=false;
const readStored=(key,fallback)=>{try{return localStorage.getItem(key)||fallback;}catch{return fallback;}};
const saveStored=(key,value)=>{try{localStorage.setItem(key,value);}catch{/* private browsing */}};
let language = readStored('tracc_language','en')==='ms'?'ms':'en';
const tr=(key,params)=>translate(language,key,params);
const locale=()=>language==='ms'?'ms-MY':'en-GB';
const speciesText=s=>tr(({'Green turtle':'green','Hawksbill turtle':'hawksbill','Olive ridley turtle':'olive','Other / unconfirmed':'otherSpecies'})[s]||'unclassified');
const recordText=s=>localizeRecordText(language,s);
const sectorLetter=value=>{
  const match=/^\s*([A-G])(?:[1-9])?\s*$/i.exec(String(value||''));
  return match?match[1].toUpperCase():null;
};
const locationText=s=>sectorLetter(s)?tr('sectorHeadingLetter',{letter:sectorLetter(s)}):tr('sectorUnassigned');
let selectedSector=null;
let selectedSectorFilter='';
let loadFailed=false;
let followed=new Set();
try {const data=JSON.parse(readStored('tracc_followed_nests','[]'));if(Array.isArray(data))followed=new Set(data.filter(id=>typeof id==='string'));}catch{}
function rememberFollowing(){saveStored('tracc_followed_nests',JSON.stringify([...followed]));}
function applyLanguage(){
  if(globalThis.document?.documentElement)document.documentElement.lang=language==='ms'?'ms':'en';
  document.querySelectorAll('[data-i18n]').forEach(el=>{el.textContent=tr(el.dataset.i18n);});
  document.querySelectorAll('[data-i18n-placeholder]').forEach(el=>{el.placeholder=tr(el.dataset.i18nPlaceholder);});
  for(const attr of ['aria-label','title','alt'])document.querySelectorAll('[data-i18n-'+attr+']').forEach(el=>el.setAttribute(attr,tr(el.getAttribute('data-i18n-'+attr))));
  document.title=tr('portalName')+' | TRACC';
  $('copyright').textContent=`© ${new Date().getFullYear()} TRACC · ${tr('portalName')}`;
  document.dispatchEvent(new Event('tracc-language-change'));
  $('languageSwitch').textContent=language==='en'?'BM':'EN';
  $('languageSwitch').setAttribute('aria-label',language==='en'?'View in Bahasa Melayu':'View in English');
}

const sectorCodes = new Set(['A','B','C','D','E','F','G']);
function statusVisual(status) { const icon = SITE.STATUS_ICONS?.[status]; return icon ? `<img class="status-art" src="${safe(icon)}" alt="" loading="lazy">` : `<span class="status-art-fallback" aria-hidden="true">${{incubating:'◔',emergence_soon:'◉',awaiting_update:'◷',emerged:'✦',excavated:'◇'}[status] || '◌'}</span>`; }
function statusBadge(n) { const phase=displayPhase(n);return `<span class="nest-status status-${statusClass(phase)}">${statusVisual(phase)}${safe(filteredStatus(phase))}</span>`; }

// A nesting season is defined by the calendar year of the recorded relocation.
const seasonOf = n => /^\d{4}-\d{2}-\d{2}$/.test(n.date_relocated || '')
  ? Number(n.date_relocated.slice(0,4)) : Number(n.season);
const tagsPresent = n => Boolean(String(n.mother_tag_left||'').trim() || String(n.mother_tag_right||'').trim());


function elapsed(nest) {
  const start = parseDate(nest.date_relocated);
  return start ? Math.max(0,daysBetween(start,currentDate())) : null;
}
function expectedProgress(nest) {
  const start = parseDate(nest.date_relocated);
  const end = parseDate(nest.expected_start);
  if (!start || !end || end <= start) return null;
  return Math.min(100,Math.max(0,Math.round(100 * daysBetween(start,currentDate()) / daysBetween(start,end))));
}
function ratesReady(n) { return Boolean(n.excavation_date); }
function rate(value, total, confirmed) { return confirmed && goodNum(value) && Number(total) > 0 ? `${(100*Number(value)/Number(total)).toFixed(1)}%` : tr('pending'); }
function estimatedLabel(n) {
  if (n.expected_start && n.expected_end) return `${dateText(n.expected_start)} – ${dateText(n.expected_end)}`;
  if (n.expected_start) return `${tr('from')} ${dateText(n.expected_start)}`;
  if (n.expected_end) return `${tr('byDate')} ${dateText(n.expected_end)}`;
  return tr('notSet');
}
function timeCard(n) {
  const phase=displayPhase(n);
  const elapsedDays = daysSinceRelocation(n);
  const progress = expectedProgress(n);
  if (n.status !== 'incubating') return `<div class="progress-head"><strong>${safe(filteredStatus(n.status))}</strong><span>${tr('observedMilestone')}</span></div><div class="progress-track"><div class="progress-fill" style="width:100%"></div></div>`;
  const phaseHint = phase==='emergence_soon'?tr('emergenceEstimate') : phase==='awaiting_update'?tr('awaitingObservation') : '';
  if (progress === null) return `<div class="progress-head"><strong>${tr('day')} ${elapsedDays ?? '—'} ${tr('sinceRelocation')}</strong></div><div class="progress-unknown">${phaseHint||tr('incubationEstimate')}</div>`;
  return `<div class="progress-head"><strong>${tr('day')} ${elapsedDays ?? '—'} ${tr('sinceRelocation')}</strong><span>${progress}% ${tr('estimatedTime')}</span></div><div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>${phaseHint?`<p class="phase-hint">${phaseHint}</p>`:''}`;
}
function nestReleaseShown(n){return ['emerged','excavated'].includes(n.status) && goodNum(n.released_hatchlings) && Number(n.released_hatchlings)>0;}
function renderCard(n) {
  return `<button class="nest-card" type="button" data-nest="${safe(n.id)}" aria-label="${safe(tr('openNest'))} ${safe(n.id)}">
  <div class="nest-card-intro"><div class="card-top"><span class="card-season">${tr('season').toUpperCase()} ${safe(seasonOf(n))}</span>${statusBadge(n)}</div>
  ${SITE.CARD_ART_URLS?.[displayPhase(n)] ? `<span class="nest-card-illustration" aria-hidden="true" style="background-image:url('${safe(SITE.CARD_ART_URLS[displayPhase(n)])}')"></span>` : ''}
  <h3 class="card-title">${tr('nest')} ${safe(n.id)}</h3><span class="card-species">${safe(speciesText(n.species))} · ${safe(locationText(n.island_sector_found))}</span></div>
  <div class="nest-card-progress">${timeCard(n)}</div><div class="card-detail-row"><div><span class="card-meta-label">${tr('eggsRelocated')}</span><span class="card-meta-value">${numberText(n.egg_count)}</span></div>${nestReleaseShown(n)?`<div><span class="card-meta-label">${tr('hatchlingsReleased')}</span><span class="card-meta-value hatchlings-value">${numberText(n.released_hatchlings)}</span></div>`:''}<div><span class="card-meta-label">${tr('relocatedOn')}</span><span class="card-meta-value">${dateText(n.date_relocated)}</span></div></div>
  <div class="card-footer"><span>${followed.has(n.id)?'★ ':''}${tr('viewJourney')}</span><span aria-hidden="true">↗</span></div></button>`;
}
function countStats(rows) {
  const sum = key => rows.reduce((t,n)=>t+(goodNum(n[key]) ? Number(n[key]) : 0),0);
  const releaseKnown=rows.filter(n=>goodNum(n.released_hatchlings)).length;
  return { nests:rows.length,eggs:sum('egg_count'),released:releaseKnown?sum('released_hatchlings'):null,
    active:rows.filter(n=>n.status==='incubating').length,releaseKnown };
}
function breakdownTable(elementId, rows, key) {
  const grouped = new Map();
  for(const nest of rows) {
    const label=String(key==='season'?seasonOf(nest):(nest[key]??tr('unclassified')));
    if(!grouped.has(label))grouped.set(label,[]);
    grouped.get(label).push(nest);
  }
  const table=$(elementId);table.replaceChildren();
  if(!grouped.size) {
    const row=document.createElement('tr'),cell=document.createElement('td');
    cell.colSpan=4;cell.className='empty-breakdown';cell.textContent=tr('noApproved');
    row.append(cell);table.append(row);return;
  }
  const sorted=[...grouped].sort((a,b)=>key==='season'?Number(b[0])-Number(a[0]):a[0].localeCompare(b[0]));
  for(const [label,entries] of sorted) {
    const stat=countStats(entries),row=document.createElement('tr');
    for(const val of [key==='species'?speciesText(label):label,numberText(stat.nests),numberText(stat.eggs),stat.released===null?'—':numberText(stat.released)]) {
      const cell=document.createElement('td');cell.textContent=val;row.append(cell);
    }
    table.append(row);
  }
}
function renderTrend(rows, selectedYear, selectedSpecies) {
  const monthly=Boolean(selectedYear);
  const labels=monthly ? ['jMonth','fMonth','mMonth','aMonth','mayMonth','junMonth','julMonth','augMonth','sepMonth','octMonth','novMonth','decMonth'].map(k=>tr(k)) : null;
  const years=[...new Set(allNests.map(seasonOf).filter(y=>Number.isInteger(y)&&y>=2000&&y<=2100))].sort((a,b)=>a-b);
  const xValues=monthly ? Array.from({length:12},(_,i)=>i+1) : (years.length ? Array.from({length:years.at(-1)-years[0]+1},(_,i)=>years[0]+i) : []);
  const counts=xValues.map(x=>rows.filter(n=>monthly ? Number((n.date_relocated||'').slice(5,7))===x : seasonOf(n)===x).length);
  const title=monthly?`${tr('trendMonth')} · ${selectedYear}`:tr('trendYear');
  output('trendTitle',title);
  output('trendSubtitle',selectedSpecies?speciesText(selectedSpecies):tr('allTurtles'));
  const wrap=$('trendChart');
  if(!xValues.length){wrap.innerHTML=`<p class="chart-note">${safe(tr('noGraph'))}</p>`;output('trendInspector',tr('graphUpdates'));$('trendTooltip').hidden=true;output('trendNote',tr('graphUpdates'));return;}
  const W=680,H=260,left=43,right=18,top=19,bottom=46;
  const max=Math.max(1,...counts),peak=max<=4?4:Math.ceil(max/4)*4;
  const x=i=>left+(xValues.length===1?(W-left-right)/2:i*(W-left-right)/(xValues.length-1));
  const y=count=>top+(peak-count)*(H-top-bottom)/peak;
  let markup='';
  for(let step=0;step<=4;step++){
    const value=Math.round(peak*step/4),yy=y(value);
    markup+=`<line class="grid-line" x1="${left}" y1="${yy.toFixed(1)}" x2="${W-right}" y2="${yy.toFixed(1)}"/><text class="y-label" x="${left-11}" y="${(yy+4).toFixed(1)}" text-anchor="end">${value}</text>`;
  }
  for(let i=0;i<xValues.length;i++){
    if(xValues.length>13 && i%Math.ceil(xValues.length/9)!==0 && i!==xValues.length-1)continue;
    markup+=`<text class="axis-label" x="${x(i).toFixed(1)}" y="${H-19}" text-anchor="middle">${monthly?labels[i]:xValues[i]}</text>`;
  }
  const path=counts.map((c,i)=>`${i?'L':'M'}${x(i).toFixed(1)},${y(c).toFixed(1)}`).join(' ');
  markup+=`<path class="series-line" d="${path}"/>`;
  // Larger transparent hit targets make the plotted data usable on phones as well as desktop.
  const pointLabels=counts.map((_,i)=>monthly?`${labels[i]} ${selectedYear}`:String(xValues[i]));
  counts.forEach((count,i)=>{
    const pointText=`${pointLabels[i]}: ${numberText(count)} ${tr('nestsRelocated').toLowerCase()}`;
    const px=x(i).toFixed(1),py=y(count).toFixed(1);
    markup+=`<g class="trend-point" data-index="${i}" role="button" tabindex="0" aria-label="${safe(pointText)}" aria-pressed="false"><circle class="trend-point-hit" cx="${px}" cy="${py}" r="17"/><circle class="series-dot" cx="${px}" cy="${py}" r="4.7"/></g>`;
  });
  wrap.innerHTML=`<svg viewBox="0 0 ${W} ${H}" role="group" aria-label="${safe(title)}"><title>${safe(title)}</title>${markup}</svg>`;
  const inspector=$('trendInspector'),tooltip=$('trendTooltip');
  const pointElements=[...wrap.querySelectorAll('.trend-point')];
  let chosen=null;
  const pointText=i=>`${pointLabels[i]}: ${numberText(counts[i])} ${tr('nestsRelocated').toLowerCase()}`;
  function showPoint(i,showBubble=false){
    inspector.textContent=pointText(i);
    pointElements.forEach((point,j)=>{
      point.classList.toggle('trend-point-active',j===i);
      point.setAttribute('aria-pressed',String(chosen===j));
    });
    tooltip.hidden=!showBubble;
    if(!showBubble)return;
    tooltip.textContent=pointText(i);
    const dot=pointElements[i].querySelector('.series-dot');
    const card=wrap.closest('.impact-chart-card');
    if(!card||!dot)return;
    const dotRect=dot.getBoundingClientRect(),cardRect=card.getBoundingClientRect();
    const tooltipHalf=92;
    const leftPos=Math.min(Math.max(dotRect.left+dotRect.width/2-cardRect.left,tooltipHalf),Math.max(tooltipHalf,card.clientWidth-tooltipHalf));
    tooltip.style.left=`${leftPos}px`;
    tooltip.style.top=`${Math.max(78,dotRect.top-cardRect.top-7)}px`;
  }
  function restorePoint(){
    tooltip.hidden=true;
    if(chosen!==null){showPoint(chosen,false);return;}
    inspector.textContent=tr('graphInteractionHint');
    pointElements.forEach(point=>{point.classList.remove('trend-point-active');point.setAttribute('aria-pressed','false');});
  }
  inspector.textContent=tr('graphInteractionHint');
  tooltip.hidden=true;
  pointElements.forEach((point,i)=>{
    point.addEventListener('pointerenter',()=>showPoint(i,true));
    point.addEventListener('pointerleave',restorePoint);
    point.addEventListener('focus',()=>showPoint(i,true));
    point.addEventListener('blur',restorePoint);
    point.addEventListener('click',()=>{
      chosen=chosen===i?null:i;
      if(chosen===null)restorePoint();
      else showPoint(chosen,true);
    });
    point.addEventListener('keydown',event=>{
      if(event.key==='Enter'||event.key===' '){event.preventDefault();point.click();}
      else if(event.key==='ArrowRight'||event.key==='ArrowDown'){event.preventDefault();pointElements[(i+1)%pointElements.length].focus();}
      else if(event.key==='ArrowLeft'||event.key==='ArrowUp'){event.preventDefault();pointElements[(i-1+pointElements.length)%pointElements.length].focus();}
      else if(event.key==='Escape'){chosen=null;restorePoint();}
    });
  });
  output('trendNote',[tr('graphSpan',{n:counts.reduce((a,b)=>a+b,0),period:monthly?tr('janDec'):`${xValues[0]}–${xValues.at(-1)}`}),selectedSpecies?tr('graphFiltered',{species:speciesText(selectedSpecies)}):'',tr('graphHover')].filter(Boolean).join(' '));
}
function populateComparisonYears(){
  const years=[...new Set(allNests.map(seasonOf))].filter(Number.isInteger).sort((a,b)=>a-b);
  const recent=years.at(-1),earlier=years.at(-2)??recent;
  for(const [id,defaultYear] of [['compareYearA',earlier],['compareYearB',recent]]){
    const select=$(id),prior=select.value;select.replaceChildren();
    for(const year of years){const option=document.createElement('option');option.value=String(year);option.textContent=tr('compareSeasonLabel',{year});select.append(option);}
    if(years.includes(Number(prior)))select.value=prior;
    else if(defaultYear!==undefined)select.value=String(defaultYear);
  }
}
function renderSeasonCompare(){
  const yearA=Number($('compareYearA').value),yearB=Number($('compareYearB').value),species=$('statSpeciesFilter').value;
  const inYear=year=>allNests.filter(n=>seasonOf(n)===year&&(!species||n.species===species));
  const a=countStats(inYear(yearA)),b=countStats(inYear(yearB));
  const host=$('compareResults');host.replaceChildren();
  for(const metric of [
    {key:'nests',label:tr('nestsRelocated')},
    {key:'eggs',label:tr('eggsRelocated')},
    {key:'released',label:tr('hatchlingsReleased')}
  ]){
    const first=a[metric.key],second=b[metric.key],isRelease=metric.key==='released';
    const complete=!isRelease||(a.releaseKnown===a.nests&&b.releaseKnown===b.nests);
    const comparable=first!==null&&second!==null&&complete;
    const box=document.createElement('article');box.className='compare-metric';
    const heading=document.createElement('div');heading.className='compare-metric-head';
    const label=document.createElement('h4');label.textContent=metric.label;
    const delta=document.createElement('span');delta.className='compare-delta';
    if(!comparable)delta.textContent=tr('compareIncomplete');
    else if(first===0)delta.textContent=second===0?tr('compareEqual'):tr('compareFromZero');
    else {
      const change=100*(second-first)/first;
      delta.textContent=(change>0?'+':'')+change.toFixed(1)+'%';
      if(change>0)delta.classList.add('is-up');
      if(change<0)delta.classList.add('is-down');
    }
    heading.append(label,delta);box.append(heading);
    const ceiling=Math.max(1,Number(first)||0,Number(second)||0);
    for(const [year,value,stat,last] of [[yearA,first,a,false],[yearB,second,b,true]]){
      const row=document.createElement('div');row.className='compare-bar-row';
      const caption=document.createElement('span');caption.className='compare-bar-label';caption.textContent=String(year);
      const track=document.createElement('div');track.className='compare-bar-track';
      const bar=document.createElement('span');bar.className='compare-bar-fill'+(last?' compare-bar-second':'');
      bar.style.width=100*(Number(value)||0)/ceiling+'%';track.append(bar);
      const total=document.createElement('span');total.className='compare-bar-value';
      total.textContent=value===null?'—':numberText(value);
      row.append(caption,track,total);
      if(isRelease){
        const coverage=document.createElement('small');coverage.className='compare-coverage';
        coverage.textContent=tr('compareDocumented',{known:numberText(stat.releaseKnown),total:numberText(stat.nests)});
        row.append(coverage);
      }
      box.append(row);
    }
    host.append(box);
  }
  $('compareDisclaimer').textContent=tr('compareCoverage')+(yearA===yearB?' '+tr('compareSameSeason'):'');
}
function renderStats() {
  const season=$('statSeasonFilter').value,species=$('statSpeciesFilter').value;
  const visible=allNests.filter(n=>(!season||String(seasonOf(n))===season)&&(!species||n.species===species));
  const totals=countStats(visible);
  output('statRecords',numberText(totals.nests));
  output('statEggs',numberText(totals.eggs));
  output('statReleased',totals.released===null?'—':numberText(totals.released));
  output('statActive',numberText(totals.active));
  output('statFootnote',tr('statsNote',{n:numberText(visible.length),r:numberText(totals.releaseKnown)}));
  breakdownTable('speciesBreakdown',visible,'species');
  renderTrend(visible, season, species);
  renderSeasonCompare();
  output('dataLabel',isDemo()?tr('preview'):tr(isLive()?'liveLabel':'staticLabel'));
}
function fillFilters() {
  const seasons=[...new Set(allNests.map(seasonOf))].filter(y=>Number.isInteger(y)).sort((a,b)=>b-a);
  const species=[...new Set(allNests.map(n=>n.species))].sort();
  for(const [ids,values,caption] of [[['seasonFilter','statSeasonFilter'],seasons,v=>tr('seasonOption',{year:v})],[['speciesFilter','statSpeciesFilter'],species,speciesText]]){
    for(const id of ids){const select=$(id),previous=select.value;while(select.options.length>1)select.remove(1);
      for(const value of values){const opt=document.createElement('option');opt.value=String(value);opt.textContent=caption(value);select.append(opt);}
      if([...select.options].some(o=>o.value===previous))select.value=previous;
    }
  }
}
function renderPagination(count){
  const pages=Math.max(1,Math.ceil(count/NESTS_PER_PAGE));
  nestPage=Math.min(Math.max(1,nestPage),pages);
  const nav=$('nestPagination'),container=$('pageControls');
  nav.hidden=pages<=1;
  container.replaceChildren();
  if(count===0){output('pageRange','');return;}
  const first=(nestPage-1)*NESTS_PER_PAGE+1,last=Math.min(count,nestPage*NESTS_PER_PAGE);
  output('pageRange',tr('showingRange',{start:numberText(first),end:numberText(last),total:numberText(count)}));
  if(pages<=1)return;
  function add(label,page,disabled=false,current=false,aria=''){
    const button=document.createElement('button');
    button.type='button';button.className='page-button'+(current?' is-current':'');
    button.textContent=label;button.dataset.page=String(page);button.disabled=disabled;
    button.setAttribute('aria-label',aria||tr('goToPage',{page}));
    if(current)button.setAttribute('aria-current','page');
    container.append(button);
  }
  add('‹',nestPage-1,nestPage===1,false,tr('previousPage'));
  const available=pages<=7?Array.from({length:pages},(_,i)=>i+1):[1,2,nestPage-1,nestPage,nestPage+1,pages-1,pages].filter(n=>n>0&&n<=pages);
  let previous=0;
  for(const page of [...new Set(available)].sort((a,b)=>a-b)){
    if(previous && page-previous>1){
      const dots=document.createElement('span');dots.className='page-ellipsis';
      dots.textContent='…';dots.setAttribute('aria-hidden','true');container.append(dots);
    }
    add(String(page),page,false,page===nestPage);previous=page;
  }
  add('›',nestPage+1,nestPage===pages,false,tr('nextPage'));
}
function renderStatusOverview(){
  const query=$('nestSearch').value.trim().toLowerCase();
  const season=$('seasonFilter').value,species=$('speciesFilter').value;
  const scoped=allNests.filter(n=>(!$('followedOnly').checked||followed.has(n.id))
    &&(!query||`${n.id} ${n.warden_public_name??''} ${n.species} ${speciesText(n.species)} ${recordText(n.warden_public_name||'')}`.toLowerCase().includes(query))
    &&(!season||String(seasonOf(n))===season)
    &&(!species||n.species===species)
    &&(!selectedSectorFilter||sectorMatches(n,selectedSectorFilter)));
  const selected=$('statusFilter').value;
  const entries=[{phase:'',label:tr('allStatuses'),count:scoped.length},
    ...phaseTypes.map(phase=>({phase,label:tr(phase==='emergence_soon'?'emergenceCombined':phase),
      count:scoped.filter(n=>phase==='emergence_soon'?['emergence_soon','awaiting_update'].includes(displayPhase(n)):displayPhase(n)===phase).length}))];
  const host=$('statusQuickFilters');host.replaceChildren();
  for(const entry of entries){
    const btn=document.createElement('button');btn.type='button';
    btn.className='phase-chip'+(entry.phase===selected?' is-active':'');
    btn.dataset.phase=entry.phase;btn.setAttribute('aria-pressed',String(entry.phase===selected));
    const dot=document.createElement('span');dot.className='phase-chip-dot phase-chip-'+(entry.phase||'all');dot.setAttribute('aria-hidden','true');
    const label=document.createElement('span');label.textContent=entry.label;
    const count=document.createElement('strong');count.textContent=numberText(entry.count);
    btn.append(dot,label,count);host.append(btn);
  }
}
function sectorMatches(n,code){return sectorLetter(n.island_sector_found)===code;}
function updateSectorSelect(){
  const code=selectedSector||'';
  const list=code?allNests.filter(n=>sectorMatches(n,code)):allNests;
  output('sectorSelectedTitle',code?tr('sectorHeadingLetter',{letter:code}):tr('allSectorSummary'));
  output('sectorSelectedCount',tr('sectorNestTotal',{count:numberText(list.length)}));
  const missing=list.filter(n=>!sectorLetter(n.island_sector_found)).length;
  output('sectorSelectedCaption',code?tr('sectorSelectedHint'):missing?
    tr('sectorAllWithUnassigned',{n:numberText(missing)}):tr('sectorOverviewHint'));
  const kinds=new Map();
  for(const n of list)kinds.set(n.species,(kinds.get(n.species)||0)+1);
  const display=$('sectorSpeciesCounts');display.replaceChildren();
  for(const [species,count] of [...kinds].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))){
    const pill=document.createElement('span');pill.className='sector-species-pill';
    const label=document.createElement('span');label.textContent=speciesText(species);
    const val=document.createElement('strong');val.textContent=numberText(count);
    pill.append(label,val);display.append(pill);
  }
  for(const b of $('sectorQuickList').querySelectorAll('button[data-sector]')){
    const active=b.dataset.sector===code;
    b.classList.toggle('is-active',active);b.setAttribute('aria-pressed',String(active));
  }
  $('showAllSectors').classList.toggle('is-active',!code);
  $('showAllSectors').setAttribute('aria-pressed',String(!code));
  $('showSectorNests').textContent=code?tr('viewSectorRecords',{letter:code}):tr('browseSectorResults');
}
function renderSectorExplorer(){
  const area=$('sectorQuickList');area.replaceChildren();
  for(const code of sectorCodes){
    const count=allNests.filter(n=>sectorMatches(n,code)).length;
    const btn=document.createElement('button');
    btn.type='button';btn.className='sector-chip';btn.dataset.sector=code;
    btn.textContent=code;btn.setAttribute('aria-pressed','false');
    btn.setAttribute('aria-label',tr('sectorOptionCount',{sector:code,count:numberText(count)}));
    area.append(btn);
  }
  updateSectorSelect();
}
function showSector(sector,scroll=true){
  const code=sectorLetter(sector)||'';
  selectedSector=code;selectedSectorFilter=code;
  updateSectorSelect();
  resetNestPage();
  if(scroll)$('sectors').scrollIntoView({behavior:'smooth',block:'start'});
}
function updateSectorScope(){
  $('activeSectorScope').hidden=!selectedSectorFilter;
  if(selectedSectorFilter)output('sectorScopeText',tr('sectorActive',{sector:selectedSectorFilter}));
}
function renderGrid(){
  const query=$('nestSearch').value.trim().toLowerCase();
  const season=$('seasonFilter').value,status=$('statusFilter').value,species=$('speciesFilter').value;
  const filtered=allNests.filter(n=>{
    const phase=displayPhase(n);
    return (!$('followedOnly').checked||followed.has(n.id))
      && (!query||`${n.id} ${n.warden_public_name??''} ${n.species} ${speciesText(n.species)} ${recordText(n.warden_public_name||'')}`.toLowerCase().includes(query))
      && (!season||String(seasonOf(n))===season)
      && (!status||(status==='emergence_soon'?(phase==='emergence_soon'||phase==='awaiting_update'):phase===status))
      && (!species||n.species===species)
      && (!selectedSectorFilter||sectorMatches(n,selectedSectorFilter));
  });
  const soonSort=$('sortNests').value==='soon';
  filtered.sort((a,b)=>{
    if(soonSort){
      const phaseA=displayPhase(a),phaseB=displayPhase(b);
      const rank=phase=>phase==='awaiting_update'?0:phase==='emergence_soon'?1:phase==='incubating'?2:phase==='emerged'?3:4;
      const difference=rank(phaseA)-rank(phaseB);
      if(difference)return difference;
      if(rank(phaseA)<=2){
        const expected=n=>String(n.expected_start||n.date_relocated||'');
        const order=phaseA==='awaiting_update'?
          String(a.date_relocated||'').localeCompare(String(b.date_relocated||'')):
          expected(a).localeCompare(expected(b));
        if(order)return order;
      }
    }
    return String(b.date_relocated||'').localeCompare(String(a.date_relocated||''))||
      String(a.id||'').localeCompare(String(b.id||''));
  });
  browseOrder=filtered.map(n=>n.id);
  const pages=Math.max(1,Math.ceil(filtered.length/NESTS_PER_PAGE));
  nestPage=Math.min(Math.max(1,nestPage),pages);
  const offset=(nestPage-1)*NESTS_PER_PAGE;
  $('nestGrid').innerHTML=filtered.slice(offset,offset+NESTS_PER_PAGE).map(renderCard).join('');
  $('nestGrid').classList.toggle('list-layout',viewMode==='list');
  $('emptyState').hidden=filtered.length>0;
  output('resultCount',`${numberText(filtered.length)} ${tr(filtered.length===1?'foundNest':'foundNests')}`);
  renderPagination(filtered.length);
  renderStatusOverview();
  updateSectorScope();
}
function resetNestPage(){nestPage=1;renderGrid();}
function resetFilters() { for (const id of ['nestSearch','seasonFilter','statusFilter','speciesFilter']) $(id).value=''; $('sortNests').value='latest'; $('followedOnly').checked=false;selectedSectorFilter='';selectedSector='';updateSectorSelect();resetNestPage(); }
function setView(mode) {
  viewMode=mode;
  $('gridView').classList.toggle('view-active', mode==='grid');
  $('listView').classList.toggle('view-active', mode==='list');
  $('gridView').setAttribute('aria-pressed',String(mode==='grid'));
  $('listView').setAttribute('aria-pressed',String(mode==='list'));
  renderGrid();
}
function recordField(label, value) { return `<div class="detail-pair"><span class="detail-key">${safe(label)}</span><span class="detail-value">${safe(value)}</span></div>`; }
function renderNestJourney(nest){
  const releaseKnown=goodNum(nest.released_hatchlings);
  const steps=[
    {label:tr('journeyRelocation'),detail:dateText(nest.date_relocated),state:'observed',art:SITE.CARD_ART_URLS?.incubating},
    {label:tr('journeyEstimate'),detail:estimatedLabel(nest),state:'estimate',art:SITE.CARD_ART_URLS?.emergence_soon},
    {label:tr('journeyEmergence'),detail:nest.emergence_date?dateText(nest.emergence_date):tr('journeyNotObserved'),state:nest.emergence_date?'observed':'pending',art:SITE.CARD_ART_URLS?.emergence_soon},
    {label:tr('journeyRelease'),detail:releaseKnown?tr('journeyReleasedCount',{count:numberText(nest.released_hatchlings)}):tr('journeyNoRelease'),state:releaseKnown?'observed':'pending',art:SITE.CARD_ART_URLS?.emerged},
    {label:tr('journeyExcavation'),detail:nest.excavation_date?dateText(nest.excavation_date):tr('journeyNotExcavated'),state:nest.excavation_date?'observed':'pending',art:SITE.CARD_ART_URLS?.excavated}
  ];
  return `<section class="nest-journey" aria-labelledby="journeyHeading"><div class="nest-journey-heading">
      <h3 id="journeyHeading">${safe(tr('journeyTimeline'))}</h3><p>${safe(tr('journeyGuide'))}</p>
    </div><ol class="journey-steps">${steps.map((step,i)=>`<li class="journey-step journey-${step.state}">
      <span class="journey-marker">${step.art?`<img src="${safe(step.art)}" alt="" loading="lazy">`:'✦'}</span>
      <div class="journey-step-content"><span class="journey-step-label">${i+1} · ${safe(step.label)}</span>
      <strong>${safe(step.detail)}</strong><small>${safe(tr('journey_'+step.state))}</small></div></li>`).join('')}
    </ol></section>`;
}
function refreshDialogBrowse(){
  const index=browseOrder.indexOf(openNestId);
  const available=index>=0;
  $('dialogPrev').disabled=!available||index===0;
  $('dialogNext').disabled=!available||index===browseOrder.length-1;
  output('dialogBrowsePosition',available?
    tr('browseNestCount',{index:numberText(index+1),count:numberText(browseOrder.length)}):
    tr('browseOutsideResults'));
}
function moveDialogNest(direction){
  const currentIndex=browseOrder.indexOf(openNestId);
  if(currentIndex<0)return;
  const target=currentIndex+direction;
  if(target<0||target>=browseOrder.length)return;
  const nest=allNests.find(n=>n.id===browseOrder[target]);
  if(!nest)return;
  dialogMoved=true;
  const page=Math.floor(target/NESTS_PER_PAGE)+1;
  if(page!==nestPage){nestPage=page;renderGrid();}
  showNest(nest,true);
  $('nestDialog').scrollTop=0;
}
function dialogClosed(){
  if(new URL(location.href).searchParams.has('nest'))
    history.replaceState(null,'',`${location.pathname}${location.hash}`);
  const skip=dialogSkipRestore,origin=dialogReturnElement,wasMoved=dialogMoved;
  const scroll=dialogReturnScrollY,last=openNestId;
  dialogSkipRestore=false;dialogReturnElement=null;dialogReturnScrollY=null;
  dialogMoved=false;openNestId=null;
  if(skip)return;
  requestAnimationFrame(()=>{
    const found=[...$('nestGrid').querySelectorAll('[data-nest]')].find(el=>el.dataset.nest===last);
    if(wasMoved&&found){
      found.focus({preventScroll:true});
      found.scrollIntoView({block:'center',behavior:'auto'});
    }else if(origin?.isConnected){
      origin.focus({preventScroll:true});
      if(Number.isFinite(scroll))window.scrollTo(0,scroll);
    }else if(found){
      found.focus({preventScroll:true});
      if(Number.isFinite(scroll))window.scrollTo(0,scroll);
    }else if(Number.isFinite(scroll))window.scrollTo(0,scroll);
  });
}
function showNest(nest,updateHistory=true,opener=null) {
  if(!$('nestDialog').open){
    dialogReturnElement=opener||(document.activeElement instanceof HTMLElement&&document.activeElement!==document.body?document.activeElement:null);
    dialogReturnScrollY=window.scrollY;
    dialogMoved=false;
    dialogSkipRestore=false;
  }
  openNestId=nest.id;
  const progress = expectedProgress(nest);
  const time = daysSinceRelocation(nest);
  const phase = displayPhase(nest);
  const estimate = nest.status === 'incubating' && progress !== null;
  const hasAssessment = ratesReady(nest);
  $('dialogContent').innerHTML = `<div class="dialog-kicker">${tr('dialogKicker')}</div>
    <h2 class="dialog-title" id="dialogTitle">${tr('nest')} ${safe(nest.id)}</h2>
    <div class="dialog-subtitle">${safe(speciesText(nest.species))} · ${tr('season')} ${safe(seasonOf(nest))} · ${tr('island')}</div>
    <div class="dialog-status">${statusBadge(nest)}</div>
    <div class="dialog-timeline"><div class="timeline-heading"><span>${nest.status==='incubating' ? `${tr('day')} ${time ?? '—'} ${tr('sinceRelocation')}` : tr('latestStatus')}</span><span>${estimate ? `${progress}% ${tr('estimatedTime')}` : safe(filteredStatus(phase))}</span></div>
      ${estimate ? `<div class="progress-track"><div class="progress-fill" style="width:${progress}%"></div></div>` : ''}
      <p class="timeline-note">${nest.status==='incubating' ? tr('timelineEstimate') : tr('timelineObserved')} ${phase==='emergence_soon'?tr('timelineSoon'):phase==='awaiting_update'?tr('timelineLate'):''}</p></div>
    ${renderNestJourney(nest)}
    <div class="dialog-details">
      ${recordField(tr('nestId'),nest.id)}${recordField(tr('species'),speciesText(nest.species))}
      ${recordField(tr('eggsRelocated'),numberText(nest.egg_count))}${recordField(tr('responsible'),recordText(nest.warden_public_name) || tr('notPublished'))}
      ${recordField(tr('dateLaid'),dateText(nest.date_laid))}${recordField(tr('dateRelocated'),dateText(nest.date_relocated))}
      ${recordField(tr('sectorFound'),locationText(nest.island_sector_found))}
      ${recordField(tr('expected'),estimatedLabel(nest))}${recordField(tr('firstEmergence'),dateText(nest.emergence_date))}
      ${recordField(tr('hatchDate'),dateText(nest.hatch_date))}${recordField(tr('excavationDate'),dateText(nest.excavation_date))}
    </div>
    ${sectorLetter(nest.island_sector_found) ? `<p class="dialog-map-link"><a href="#sectors" data-jump-sector="${safe(sectorLetter(nest.island_sector_found))}">${safe(tr('seeSector',{sector:locationText(nest.island_sector_found)}))} ↗</a></p>` : ''}
    <h3 class="outcome-title">${tr('hatchingOutcomes')}</h3>
    <div class="outcome-grid"><div class="outcome-box"><strong>${rate(nest.hatched_eggs,nest.egg_count,hasAssessment)}</strong><span>${tr('hatchingSuccess')}</span></div><div class="outcome-box"><strong>${rate(nest.emerged_hatchlings,nest.egg_count,hasAssessment)}</strong><span>${tr('emergenceSuccess')}</span></div><div class="outcome-box"><strong>${goodNum(nest.released_hatchlings) ? numberText(nest.released_hatchlings) : tr('pending')}</strong><span>${tr('hatchlingsReleased')}</span></div><div class="outcome-box"><strong>${hasAssessment && goodNum(nest.hatched_eggs) ? numberText(nest.hatched_eggs) : tr('pending')}</strong><span>${tr('hatchedEggs')}</span></div></div>
    ${tagsPresent(nest) ? `<section class="mother-section"><h3>${tr('identifiedMother')}</h3><div class="dialog-details">
      ${nest.mother_tag_left ? recordField(tr('leftTag'),nest.mother_tag_left) : ''}
      ${nest.mother_tag_right ? recordField(tr('rightTag'),nest.mother_tag_right) : ''}
      ${goodNum(nest.mother_ccl_cm)?recordField(tr('ccl'),`${numberText(nest.mother_ccl_cm)} cm`):''}
      ${goodNum(nest.mother_ccw_cm)?recordField(tr('ccw'),`${numberText(nest.mother_ccw_cm)} cm`):''}
      </div>${nest.mother_note_public?`<p>${safe(recordText(nest.mother_note_public))}</p>`:''}</section>` : ''}
    ${Array.isArray(nest.public_metadata) && nest.public_metadata.length ? `<section class="mother-section"><h3>${tr('more')}</h3><div class="custom-metadata-list">${nest.public_metadata.filter(m=>m && typeof m.label==='string'&&typeof m.value==='string'&&m.label.trim()&&m.value.trim()).slice(0,20).map(m=>recordField(recordText(m.label),recordText(m.value))).join('')}</div></section>` : ''}
    ${nest.notes_public ? `<div class="dialog-note"><strong>${tr('wardenUpdate')}</strong><div>${safe(recordText(nest.notes_public))}</div></div>` : ''}
    <div class="dialog-foot"><span>${tr('lastUpdated')}: ${nest.updated_at ? new Date(nest.updated_at).toLocaleDateString(locale(),{day:'numeric',month:'short',year:'numeric'}) : tr('notRecorded')}</span><button type="button" id="shareNest">${tr('copyLink')}</button>
      <button type="button" id="followNest" aria-pressed="${followed.has(nest.id)}">${tr(followed.has(nest.id)?'following':'follow')}</button>
      <button type="button" id="toggleQr">QR</button></div>
    <div id="nestQrPanel" class="nest-qr-panel" hidden><strong>${tr('qrTitle')}</strong><div id="nestQrCode" class="nest-qr-code"></div><p class="qr-hint">${safe(nest.id)} · ${safe(SITE.ORGANIZATION_NAME)}</p>
      <button class="btn btn-outline" type="button" id="downloadQr">${tr('downloadQr')} · SVG</button></div>`;
  if(!$('nestDialog').open)$('nestDialog').showModal();
  refreshDialogBrowse();
  $('shareNest').addEventListener('click',async()=>{
    const url = `${location.origin}${location.pathname}?nest=${encodeURIComponent(nest.id)}`;
    try {await navigator.clipboard.writeText(url);$('shareNest') .textContent=tr('linkCopied');} catch {prompt(tr('copyPrompt'),url);}
  });
  $('followNest').addEventListener('click',()=>{
    if(followed.has(nest.id))followed.delete(nest.id);else followed.add(nest.id);
    rememberFollowing();$('followNest').textContent=tr(followed.has(nest.id)?'following':'follow');
    $('followNest').setAttribute('aria-pressed',String(followed.has(nest.id)));renderGrid();
  });
  const nestUrl=`${location.origin}${location.pathname}?nest=${encodeURIComponent(nest.id)}`;
  $('toggleQr').addEventListener('click',()=>{
    const panel=$('nestQrPanel');panel.hidden=!panel.hidden;
    if(!panel.hidden){try{$('nestQrCode').innerHTML=createQrSvg(nestUrl,5);}catch(e){$('nestQrCode').textContent=tr('qrError');}}
  });
  $('downloadQr').addEventListener('click',()=>{
    try{
      const svg=createQrSvg(nestUrl,7),blob=new Blob([svg],{type:'image/svg+xml'}),url=URL.createObjectURL(blob);
      const a=document.createElement('a');a.href=url;a.download=`TRACC-nest-${nest.id}-QR.svg`;a.click();
      setTimeout(()=>URL.revokeObjectURL(url),1500);
    }catch(e){alert(tr('qrError'));}
  });
  if (updateHistory) history.replaceState(null,'',`${location.pathname}?nest=${encodeURIComponent(nest.id)}${location.hash}`);
}
function closeNest(restoreResults=true) { dialogSkipRestore=!restoreResults; if($('nestDialog').open)$('nestDialog').close(); }
function renderActivity() {
  const today=currentDate();
  const events=[];
  for(const n of allNests){
    for(const [field,label] of [['date_relocated','eventRelocated'],['emergence_date','eventEmerged'],['excavation_date','eventExcavated']]){
      const date=parseDate(n[field]);
      if(!date || date>today)continue;
      events.push({id:n.id,date:n[field],label,species:n.species});
    }
  }
  events.sort((a,b)=>b.date.localeCompare(a.date) || a.id.localeCompare(b.id));
  const activityHost = $('activityFeed');
  if (!activityHost) return;
  activityHost.innerHTML = events.length ? events.slice(0,4).map(e => `<button class="activity-item" type="button" data-activity-nest="${safe(e.id)}"><span class="activity-date">${dateText(e.date)}</span><strong>${safe(tr(e.label))}</strong><span>${safe(e.id)} · ${safe(speciesText(e.species))}</span><span class="activity-arrow" aria-hidden="true">↗</span></button>`).join('') : `<p class="activity-empty">${safe(tr('noActivity'))}</p>`;
}
function configureHeroArtwork(){
  if(!SITE.HERO_ART_URL)return;
  const host=$('heroArtwork');if(!host)return;
  const img=document.createElement('img');
  img.alt='';img.className='hero-custom-art';
  img.decoding='async';img.loading='eager';
  const show=()=>{if(img.naturalWidth>0)host.replaceChildren(img);};
  // Register handlers before setting the source; cover images restored from cache too.
  img.addEventListener('load',show);
  img.addEventListener('error',()=>console.warn('Custom turtle illustration unavailable:',img.src));
  img.src=SITE.HERO_ART_URL;
  if(img.complete)show();
}
async function start() {
  $('demoBanner').hidden = !isDemo();
  configureHeroArtwork();
  initThemeToggle('themeSwitch');
  applyLanguage();
  $('languageSwitch').addEventListener('click',()=>{
    language=language==='en'?'ms':'en';saveStored('tracc_language',language);
    applyLanguage();
    $('compareToggleLabel').textContent=tr($('seasonCompare').open?'compareCollapse':'compareExpand');
    if(loadFailed){output('resultCount',tr('recordsUnavailable'));output('dataLabel',tr('dataUnavailable'));}
    else {fillFilters();populateComparisonYears();renderSectorExplorer();renderStats();renderGrid();renderActivity();}
    if(selectedSector!==null)showSector(selectedSector,false);
    if($('nestDialog')?.open){const id=new URL(location.href).searchParams.get('nest');const nest=allNests.find(n=>n.id===id);if(nest)showNest(nest,false);}
  });
  $('followedOnly').addEventListener('change',resetNestPage);
  $('statusQuickFilters').addEventListener('click',event=>{
    const button=event.target.closest('button[data-phase]');
    if(!button)return;
    $('statusFilter').value=button.dataset.phase;resetNestPage();
  });
  $('copyright').textContent = `© ${new Date().getFullYear()} TRACC · ${tr('portalName')}`;
  $('brandLogoLink').href=SITE.WEBSITE_URL;
  $('instagramLink').href=SITE.INSTAGRAM_URL;
  $('websiteLink').href=SITE.WEBSITE_URL;
  for (const id of ['nestSearch','seasonFilter','statusFilter','speciesFilter','sortNests']) $(id).addEventListener(id==='nestSearch'?'input':'change',resetNestPage);
  $('pageControls').addEventListener('click',event=>{
    const btn=event.target.closest('button[data-page]');
    if(!btn||btn.disabled)return;
    const requested=Number(btn.dataset.page);
    if(!Number.isSafeInteger(requested)||requested===nestPage)return;
    nestPage=requested;renderGrid();
    $('nestGrid').focus({preventScroll:true});
    $('nestGrid').scrollIntoView({behavior:'smooth',block:'start'});
  });
  for (const id of ['statSeasonFilter','statSpeciesFilter']) $(id).addEventListener('change',renderStats);
  for(const id of ['compareYearA','compareYearB'])$(id).addEventListener('change',renderSeasonCompare);
  $('seasonCompare').addEventListener('toggle',()=>{
    $('compareToggleLabel').textContent=tr($('seasonCompare').open?'compareCollapse':'compareExpand');
  });
  $('sectorQuickList').addEventListener('click',event=>{
    const b=event.target.closest('button[data-sector]');
    if(b)showSector(b.dataset.sector,false);
  });
  $('showAllSectors').addEventListener('click',()=>showSector('',false));
  $('showSectorNests').addEventListener('click',()=>$('nests').scrollIntoView({behavior:'smooth',block:'start'}));
  $('clearSectorFilter').addEventListener('click',()=>showSector('',false));
  $('clearFilters').addEventListener('click',resetFilters);$('emptyClear').addEventListener('click',resetFilters);
  $('activityFeed')?.addEventListener('click',event=>{const button=event.target.closest('[data-activity-nest]');if(!button)return;const nest=allNests.find(n=>n.id===button.dataset.activityNest);if(nest)showNest(nest,true,button);});
  $('dialogContent').addEventListener('click',event=>{const link=event.target.closest('[data-jump-sector]');if(!link)return;event.preventDefault();closeNest(false);showSector(link.dataset.jumpSector);});
  $('gridView').addEventListener('click',()=>setView('grid'));
  $('listView').addEventListener('click',()=>setView('list'));
  $('nestGrid').addEventListener('click',event=>{const button=event.target.closest('[data-nest]');if(!button)return;const nest=allNests.find(n=>n.id===button.dataset.nest);if(nest)showNest(nest,true,button);});
  $('dialogClose').addEventListener('click',()=>closeNest());
  $('dialogBack').addEventListener('click',()=>closeNest());
  $('dialogPrev').addEventListener('click',()=>moveDialogNest(-1));
  $('dialogNext').addEventListener('click',()=>moveDialogNest(1));
  $('nestDialog').addEventListener('click',e=>{if(e.target === $('nestDialog'))closeNest();});
  $('nestDialog').addEventListener('close',dialogClosed);
  try {
    allNests = await loadNests();
    fillFilters();populateComparisonYears();renderSectorExplorer();renderStats();renderGrid();renderActivity();
    const selected = new URL(location.href).searchParams.get('nest');
    const match = allNests.find(n=>n.id===selected);
    if(match)showNest(match,false);
  } catch(error) {
    console.error('Nest fetch failed:',error);
    $('loadError').hidden=false;
    loadFailed=true;
    output('resultCount',tr('recordsUnavailable'));
    output('dataLabel',tr('dataUnavailable'));
  }
}
start().catch(error => {
  console.error('Portal initialization failed:', error);
  const label = document.getElementById('resultCount');
  if (label) label.textContent = tr('initError');
  const warning = document.getElementById('loadError');
  if (warning) warning.hidden = false;
});
