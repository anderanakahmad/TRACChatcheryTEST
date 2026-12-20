import {unlockVault,lockVault,locked,newRecordId,saveRecord,loadRecord,listRecords,deleteRecord,exportEncryptedBackup,importEncryptedBackup} from './field-store.js';
const $=id=>document.getElementById(id);
const form=$('fieldForm');
const names=['nestId','species','foundAt','relocationDate','eggCount','brokenEggs','deformedEggs','hatcheryPlacement','sector','latitude','longitude','accuracy','notes'];
let active=null,saveTimer=null,writeQueue=Promise.resolve(),gpsSource='not recorded',gpsTimestamp=null;
const tidy=value=>String(value||'').trim();
const say=(id,message)=>{if($(id))$(id).textContent=message;};
const localClock=()=>{const d=new Date(),offset=d.getTimezoneOffset();return new Date(d.getTime()-offset*60000).toISOString().slice(0,16);};
const today=()=>localClock().slice(0,10);
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
function connectivity(){
  const online=navigator.onLine;
  $('networkBadge').textContent=online?'● Device reports online':'● Device reports offline';
  $('networkBadge').classList.toggle('offline',!online);
}
window.addEventListener('online',connectivity);
window.addEventListener('offline',connectivity);
connectivity();
async function cacheShell(){
  const label=$('cacheStatus');
  if(!('serviceWorker' in navigator)){label.textContent='not supported by this browser';return;}
  try{
    await navigator.serviceWorker.register('./field-sw.js',{scope:'./'});
    await navigator.serviceWorker.ready;
    label.textContent='offline files cached';
  }catch(e){
    label.textContent='offline setup failed — reconnect and reload';
    console.warn('PWA cache not ready',e);
  }
}
cacheShell();

function setMarker(x,y){
  const pin=$('mapPin');
  if(x===null||y===null||!Number.isFinite(x)||!Number.isFinite(y)){pin.hidden=true;return;}
  pin.style.left=(x*100).toFixed(2)+'%';
  pin.style.top=(y*100).toFixed(2)+'%';
  pin.hidden=false;
}
function markMap(x,y){
  if(!active||locked())return;
  active.mapX=+x.toFixed(5);active.mapY=+y.toFixed(5);
  setMarker(x,y);
  say('mapFeedback','Reference pin saved at '+Math.round(x*100)+'% across, '+Math.round(y*100)+'% down the image. This map is not georeferenced: this pin DOES NOT calculate GPS coordinates or island sector.');
  changed();
}
$('mapViewport').addEventListener('click',event=>{
  const rect=$('mapViewport').getBoundingClientRect();
  const x=Math.min(1,Math.max(0,(event.clientX-rect.left)/rect.width));
  const y=Math.min(1,Math.max(0,(event.clientY-rect.top)/rect.height));
  markMap(x,y);
});
$('mapViewport').addEventListener('keydown',event=>{
  if(event.key==='Enter'||event.key===' '){event.preventDefault();markMap(.5,.5);}
});
function blank(){
  form.reset();
  form.elements.namedItem('species').value='Green turtle';
  form.elements.namedItem('foundAt').value=localClock();
  form.elements.namedItem('relocationDate').value=today();
  gpsSource='not recorded';gpsTimestamp=null;
  setMarker(null,null);
  say('mapFeedback','Map stored for offline use. Tap to place a reference pin; GPS coordinates must come from the phone or manual entry.');
  say('gpsDetails','Location source: not recorded.');
  $('recordState').textContent='DRAFT';$('recordState').classList.remove('ready');
  say('saveStatus','New draft — save now or start typing.');
}
function values(){
  const out={};
  for(const name of names)out[name]=tidy(form.elements.namedItem(name).value);
  return out;
}
function fill(record){
  active=record;
  blank();
  for(const name of names){
    const el=form.elements.namedItem(name);
    if(record.fields&&Object.hasOwn(record.fields,name))el.value=record.fields[name]??'';
  }
  gpsSource=record.gpsSource||'not recorded';gpsTimestamp=record.gpsTimestamp||null;
  setMarker(record.mapX??null,record.mapY??null);
  if(record.mapX!=null)say('mapFeedback','Saved map reference marker (not calibrated to GPS).');
  updateGpsLabel();
  showState();
  say('entryTitle',record.fields?.nestId||'New nesting record');
  say('saveStatus','Encrypted locally · '+new Date(record.updatedAt||Date.now()).toLocaleString());
}
function showState(){
  const ready=active?.state==='ready';
  $('recordState').textContent=ready?'READY FOR REVIEW':'DRAFT';
  $('recordState').classList.toggle('ready',ready);
  $('readyButton').textContent=ready?'Ready on this device ✓':'Mark ready to review';
}
function updateGpsLabel(){
  const lat=tidy(form.elements.namedItem('latitude').value),lon=tidy(form.elements.namedItem('longitude').value),accuracy=tidy(form.elements.namedItem('accuracy').value);
  let message='Location source: '+gpsSource+'.';
  if(lat&&lon)message+=' WGS84: '+lat+', '+lon+'.';
  if(accuracy)message+=' Accuracy reported: ±'+accuracy+' m.';
  if(gpsTimestamp)message+=' Captured '+new Date(gpsTimestamp).toLocaleString()+'.';
  say('gpsDetails',message);
}
async function saveActive(){
  if(!active||locked())return;
  if(saveTimer){clearTimeout(saveTimer);saveTimer=null;}
  const record={...active,fields:values(),gpsSource,gpsTimestamp};
  active=record;
  say('entryTitle',record.fields.nestId||'New nesting record');
  say('saveStatus','Saving encrypted draft…');
  writeQueue=writeQueue.catch(()=>{}).then(()=>saveRecord(record));
  try{
    const saved=await writeQueue;
    if(active?.id===saved.id)active.updatedAt=saved.updatedAt;
    say('saveStatus','Encrypted save complete · '+new Date(saved.updatedAt).toLocaleTimeString());
    await renderRecords();
  }catch(e){say('saveStatus','SAVE FAILED: '+e.message);throw e;}
}
function changed(){
  if(!active||locked())return;
  if(active.state==='ready'){active.state='draft';showState();}
  say('saveStatus','Unsaved changes — saving shortly…');
  if(saveTimer)clearTimeout(saveTimer);
  saveTimer=setTimeout(()=>saveActive().catch(e=>alert('Unable to save: '+e.message)),900);
}
form.addEventListener('input',event=>{
  if(event.target.name==='latitude'||event.target.name==='longitude'){
    if(gpsSource==='device GPS'){gpsSource='manual edit of GPS';gpsTimestamp=null;}
    else if(gpsSource==='not recorded')gpsSource='manual entry';
    updateGpsLabel();
  }
  changed();
});
form.addEventListener('change',changed);
async function renderRecords(){
  if(locked())return;
  const rows=await listRecords();
  say('recordCount',rows.length+' independent encrypted nest record'+(rows.length===1?'':'s')+' on this device');
  say('countBadge',String(rows.length));
  const list=$('savedList');list.replaceChildren();
  if(!rows.length){const node=document.createElement('p');node.className='empty-list';node.textContent='No saved records yet. Choose “New nest” to begin your patrol.';list.append(node);return;}
  for(const r of rows){
    const button=document.createElement('button');
    button.type='button';button.className='saved-record'+(r.id===active?.id?' selected':'');
    const title=document.createElement('strong');title.textContent=r.name;
    const sub=document.createElement('span');
    sub.textContent=r.sector+' · '+new Date(r.updatedAt).toLocaleString()+' · ';
    const phase=document.createElement('span');phase.className=r.state==='ready'?'ready-text':'';
    phase.textContent=r.state==='ready'?'READY':'DRAFT';
    button.append(title,sub,phase);
    button.addEventListener('click',async()=>{
      try{await saveActive();const record=await loadRecord(r.id);if(record)fill(record);await renderRecords();$('entryTitle').scrollIntoView({behavior:'smooth',block:'start'});}
      catch(e){alert('Cannot open record: '+e.message);}
    });
    list.append(button);
  }
}
async function createRecord(){
  try{if(active)await saveActive();
    active={id:newRecordId(),state:'draft',mapX:null,mapY:null,fields:{},createdAt:new Date().toISOString()};
    blank();await saveActive();await renderRecords();
    $('entryTitle').scrollIntoView({behavior:'smooth',block:'start'});
  }catch(e){alert('Unable to create new record: '+e.message);}
}
$('newRecord').addEventListener('click',createRecord);
$('saveButton').addEventListener('click',()=>saveActive().catch(e=>alert(e.message)));
$('deleteButton').addEventListener('click',async()=>{
  if(!active)return;
  if(!confirm('Permanently delete this encrypted LOCAL record? This cannot be undone without a previous backup.'))return;
  try{
    if(saveTimer)clearTimeout(saveTimer);saveTimer=null;
    await writeQueue.catch(()=>{});
    await deleteRecord(active.id);
    active=null;blank();
    await renderRecords();const rows=await listRecords();
    if(rows[0]){fill(await loadRecord(rows[0].id));await renderRecords();}
    else await createRecord();
  }catch(e){alert('Could not delete record: '+e.message);}
});
function ensureReady(){
  const d=values(),fail=message=>{throw new Error(message);};
  if(!/^[A-Za-z0-9_-]{3,40}$/.test(d.nestId))fail('Enter a nest ID of 3–40 letters, numbers, hyphens or underscores.');
  if(!d.relocationDate||!/^\d{4}-\d{2}-\d{2}$/.test(d.relocationDate))fail('Enter the relocation date.');
  if(!d.sector)fail('Confirm the nesting island sector.');
  if(!Number.isSafeInteger(Number(d.eggCount))||Number(d.eggCount)<1||!d.eggCount)fail('Eggs relocated must be a positive whole number.');
  for(const k of ['brokenEggs','deformedEggs'])if(d[k]&&(Number(d[k])<0||!Number.isSafeInteger(Number(d[k]))))fail('Broken/deformed egg counts must be whole numbers or blank.');
  const lat=d.latitude,lon=d.longitude;
  if(Boolean(lat)!==Boolean(lon))fail('GPS latitude and longitude must both be filled or both left blank.');
  if(lat&&(!Number.isFinite(Number(lat))||Math.abs(Number(lat))>90||!Number.isFinite(Number(lon))||Math.abs(Number(lon))>180))fail('GPS coordinates are outside WGS84 ranges.');
  if(d.accuracy&&(Number(d.accuracy)<0||!Number.isFinite(Number(d.accuracy))))fail('GPS accuracy must be a non-negative number.');
  return d;
}
$('readyButton').addEventListener('click',async()=>{
  try{
    const d=ensureReady();
    const others=(await listRecords()).filter(r=>r.id!==active.id&&r.name.toLowerCase()===d.nestId.toLowerCase());
    if(others.length)throw new Error('Another local record already uses this nest ID.');
    if(!d.latitude&&!confirm('This record has no precise GPS coordinates. Keep it sector-only and mark ready for review?'))return;
    active.state='ready';showState();
    await saveActive();say('saveStatus','Marked ready on THIS DEVICE. Not sent to administrator.');
  }catch(e){alert('Cannot mark ready: '+e.message);}
});
$('gpsButton').addEventListener('click',async()=>{
  if(!navigator.geolocation){say('gpsDetails','This device or browser does not provide geolocation. Enter coordinates manually.');return;}
  $('gpsButton').disabled=true;say('gpsDetails','Requesting a fresh device GPS fix…');
  try{
    const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,maximumAge:0,timeout:30000}));
    form.elements.namedItem('latitude').value=position.coords.latitude.toFixed(7);
    form.elements.namedItem('longitude').value=position.coords.longitude.toFixed(7);
    form.elements.namedItem('accuracy').value=Math.round(position.coords.accuracy*10)/10;
    gpsSource='device GPS';gpsTimestamp=new Date(position.timestamp).toISOString();
    updateGpsLabel();changed();
    if(position.coords.accuracy>50)alert('GPS accuracy is about '+Math.round(position.coords.accuracy)+' metres. For research use, wait for a more accurate fix if possible.');
  }catch(e){say('gpsDetails','GPS unavailable: '+e.message+'. Use manual coordinates or record the sector.');}
  finally{$('gpsButton').disabled=false;}
});
$('backupButton').addEventListener('click',async()=>{
  try{
    await saveActive();const backup=await exportEncryptedBackup();
    const blob=new Blob([JSON.stringify(backup,null,2)],{type:'application/json'});
    const url=URL.createObjectURL(blob),link=document.createElement('a');
    link.href=url;link.download='TRACC-encrypted-patrol-backup-'+today()+'.json';
    document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),2000);
    say('saveStatus','Encrypted backup downloaded. Store it securely and retain your passphrase.');
  }catch(e){alert('Backup failed: '+e.message);}
});
$('importBackup').addEventListener('change',async(event)=>{
  const file=event.target.files?.[0];event.target.value='';if(!file)return;
  if(!confirm('Restore backup will REPLACE all local patrol records in this installation. Have you already exported a backup of the current vault?'))return;
  const passphrase=prompt('Passphrase used to encrypt the backup:');
  if(!passphrase)return;
  try{
    const payload=JSON.parse(await file.text());
    if(saveTimer)clearTimeout(saveTimer);saveTimer=null;
    await writeQueue.catch(()=>{});
    const count=await importEncryptedBackup(payload,passphrase);
    active=null;blank();const rows=await listRecords();
    if(rows[0])fill(await loadRecord(rows[0].id));else await createRecord();
    await renderRecords();alert('Imported '+count+' encrypted field records. The backup passphrase is now this installation’s vault passphrase.');
  }catch(e){alert('Backup not imported: '+e.message);}
});
$('lockButton').addEventListener('click',async()=>{
  try{await saveActive();lockVault();active=null;$('workspace').hidden=true;$('unlockSection').hidden=false;$('vaultPass').value='';say('unlockNotice','Vault locked.');}
  catch(e){alert('Cannot lock before saving: '+e.message);}
});
$('unlockForm').addEventListener('submit',async event=>{
  event.preventDefault();const button=event.submitter||$('unlockForm').querySelector('button');
  button.disabled=true;say('unlockNotice','Unlocking encrypted local storage…');
  try{
    const pass=$('vaultPass').value;
    const result=await unlockVault(pass);
    $('vaultPass').value='';
    $('unlockSection').hidden=true;$('workspace').hidden=false;
    const rows=await listRecords();
    if(rows[0])fill(await loadRecord(rows[0].id));else await createRecord();
    await renderRecords();
    if(navigator.storage?.persist)navigator.storage.persist().catch(()=>{});
    if(result.created)say('saveStatus','New vault created. Please make a secure encrypted backup after recording nests.');
  }catch(e){say('unlockNotice',e.message);}
  finally{button.disabled=false;}
});
window.addEventListener('beforeunload',event=>{
  if(saveTimer){event.preventDefault();event.returnValue='';}
});
