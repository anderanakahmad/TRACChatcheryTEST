/**
 * TRACC fictional field-test vault. AES-GCM per record, PBKDF2 passphrase,
 * IndexedDB persistence. One vault/passphrase per browser installation.
 * No network requests and no real-data authorization.
 */
const DATABASE='tracc_field_patrol_v1', VERSION=1;
const textEncoder=new TextEncoder(), textDecoder=new TextDecoder();
let dbPromise, vaultKey=null;
const encode64=bytes=>btoa(Array.from(bytes,b=>String.fromCharCode(b)).join(''));
const decode64=str=>Uint8Array.from(atob(str),c=>c.charCodeAt(0));
const bytes=n=>crypto.getRandomValues(new Uint8Array(n));
function openDB(){
  if(dbPromise)return dbPromise;
  if(!('indexedDB' in self))throw new Error('This browser does not support offline storage.');
  dbPromise=new Promise((resolve,reject)=>{
    const request=indexedDB.open(DATABASE,VERSION);
    request.onupgradeneeded=()=>{const db=request.result;if(!db.objectStoreNames.contains('records'))db.createObjectStore('records',{keyPath:'id'});if(!db.objectStoreNames.contains('meta'))db.createObjectStore('meta',{keyPath:'id'});};
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(request.error||new Error('Offline database unavailable'));
  });
  return dbPromise;
}
async function txGet(store,id){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const t=db.transaction(store,'readonly'),req=t.objectStore(store).get(id);
    req.onsuccess=()=>resolve(req.result||null);req.onerror=()=>reject(req.error);
  });
}
async function txPut(store,item){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const t=db.transaction(store,'readwrite');t.objectStore(store).put(item);
    t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);
  });
}
async function txAll(store){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const t=db.transaction(store,'readonly'),req=t.objectStore(store).getAll();
    req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
  });
}
async function txDelete(id){
  const db=await openDB();return new Promise((resolve,reject)=>{
    const t=db.transaction('records','readwrite');t.objectStore('records').delete(id);
    t.oncomplete=()=>resolve();t.onerror=()=>reject(t.error);
  });
}
async function makeKey(passphrase,salt){
  const base=await crypto.subtle.importKey('raw',textEncoder.encode(passphrase),'PBKDF2',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'PBKDF2',hash:'SHA-256',iterations:250000,salt},base,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
async function seal(key,value){
  const iv=bytes(12);
  const payload=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,textEncoder.encode(JSON.stringify(value)));
  return {iv:encode64(iv),ciphertext:encode64(new Uint8Array(payload))};
}
async function unseal(key,box){
  const plain=await crypto.subtle.decrypt({name:'AES-GCM',iv:decode64(box.iv)},key,decode64(box.ciphertext));
  return JSON.parse(textDecoder.decode(plain));
}
const assertVault=()=>{if(!vaultKey)throw new Error('Unlock the field-test vault first.');};
export async function unlockVault(passphrase){
  if(typeof passphrase!=='string'||passphrase.length<12)throw new Error('Use a passphrase of at least 12 characters.');
  if(!crypto?.subtle)throw new Error('Encryption requires HTTPS and a modern browser.');
  let meta=await txGet('meta','vault');
  if(!meta){
    const salt=bytes(16),key=await makeKey(passphrase,salt);
    meta={id:'vault',version:1,salt:encode64(salt),check:await seal(key,{test:'tracc-patrol-v1'})};
    await txPut('meta',meta);
    vaultKey=key;return {created:true};
  }
  const key=await makeKey(passphrase,decode64(meta.salt));
  try{
    const check=await unseal(key,meta.check);
    if(check.test!=='tracc-patrol-v1')throw new Error('Invalid passphrase');
  }catch{throw new Error('Incorrect passphrase. The encrypted records have not been altered.');}
  vaultKey=key;return {created:false};
}
export const locked=()=>!vaultKey;
export const lockVault=()=>{vaultKey=null;};
export const newRecordId=()=>crypto.randomUUID?.()||'field-'+Date.now()+'-'+Math.random().toString(36).slice(2);
export async function saveRecord(record){
  assertVault();
  if(!record||typeof record.id!=='string'||!record.id)throw new Error('Invalid local record ID');
  const clean={...record,updatedAt:new Date().toISOString()};
  const encrypted=await seal(vaultKey,clean);
  await txPut('records',{id:clean.id,updatedAt:clean.updatedAt,state:clean.state==='ready'?'ready':'draft',...encrypted});
  return clean;
}
export async function loadRecord(id){
  assertVault();const record=await txGet('records',id);
  if(!record)return null;return unseal(vaultKey,record);
}
export async function listRecords(){
  assertVault();const entries=await txAll('records');const rows=[];
  for(const entry of entries){
    const plain=await unseal(vaultKey,entry);
    rows.push({id:entry.id,name:plain.nestId||'Unnamed nest',sector:plain.sector||'Sector pending',state:entry.state,updatedAt:entry.updatedAt});
  }
  return rows.sort((a,b)=>b.updatedAt.localeCompare(a.updatedAt));
}
export async function deleteRecord(id){assertVault();await txDelete(id);}
export async function exportEncryptedBackup(){
  assertVault();
  const meta=await txGet('meta','vault'),records=await txAll('records');
  return {type:'tracc-field-test-encrypted-backup',version:1,exportedAt:new Date().toISOString(),vault:meta,records};
}
export async function importEncryptedBackup(backup,passphrase){
  if(backup?.type!=='tracc-field-test-encrypted-backup'||backup.version!==1||!Array.isArray(backup.records)||!backup.vault?.salt||!backup.vault?.check)throw new Error('Not a valid TRACC encrypted backup.');
  const key=await makeKey(passphrase,decode64(backup.vault.salt));
  try{if((await unseal(key,backup.vault.check)).test!=='tracc-patrol-v1')throw Error('wrong key');}
  catch{throw new Error('Incorrect backup passphrase.');}
  if(backup.records.length>2500)throw new Error('Backup contains too many records for this demo.');
  for(const r of backup.records){if(!r||typeof r.id!=='string'||!r.iv||!r.ciphertext)throw new Error('Backup record format invalid');await unseal(key,r);}
  const db=await openDB();
  await new Promise((resolve,reject)=>{
    const t=db.transaction(['records','meta'],'readwrite');
    t.objectStore('records').clear();t.objectStore('meta').clear();
    t.objectStore('meta').put({...backup.vault,id:'vault'});
    for(const r of backup.records)t.objectStore('records').put(r);
    t.oncomplete=resolve;t.onerror=()=>reject(t.error);t.onabort=()=>reject(t.error);
  });
  vaultKey=key;
  return backup.records.length;
}
