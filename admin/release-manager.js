(() => {
'use strict';
const $=id=>document.getElementById(id),form=$('qrForm');
if(!form)return;
const WORKER='https://echocraft-music-admin.echocraft-aimusic.workers.dev';
const live=['echocraftmusic.com','www.echocraftmusic.com'].includes(location.hostname);
let ready=null,busy=false,urls={};
const status=(msg,bad=false)=>{$('qrStatus').textContent=msg;$('qrStatus').className='status '+(bad?'bad':'good');};
const norm=s=>String(s||'').normalize('NFKC').replace(/[’‘]/g,"'").trim().replace(/\s+/g,' ').toLowerCase();
async function request(path,options={}){
 if(!live)throw Error('Preview only: uploads are disabled outside the official website.');
 const {data,error}=await window.echoAdminAuth.auth.getSession();
 if(error||!data?.session?.access_token)throw Error('Sign in again.');
 const r=await fetch(WORKER+path,{cache:'no-store',...options,headers:{Authorization:'Bearer '+data.session.access_token,...options.headers}});
 const result=await r.json().catch(()=>({}));
 if(!r.ok)throw Error(result.error||'Request failed ('+r.status+')');
 return result;
}
const json=(method,data)=>({method,headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
function setBusy(value){busy=value;for(const el of form.querySelectorAll('input,textarea'))el.disabled=value||Boolean(ready);$('qrStage').disabled=value||Boolean(ready)||!live;$('qrPublish').disabled=value||!ready||!live;}
function file(id){return $(id).files[0];}
function showFile(id){
 const f=file(id),view=$(id+(id==='qrCover'?'Image':'Audio'));
 $(id+'Name').textContent=f?f.name:'';
 if(urls[id])URL.revokeObjectURL(urls[id]);
 if(f){urls[id]=URL.createObjectURL(f);view.src=urls[id];view.hidden=false;}else{view.removeAttribute('src');view.hidden=true;}
 if(id==='qrMaster'&&f&&!$('qrTitle').value)$('qrTitle').value=f.name.replace(/\.mp3$/i,'').replace(/\s*-\s*Mastered$/i,'');
}
for(const id of ['qrMaster','qrPreview','qrCover']){
 const input=$(id),zone=input.closest('.qr-drop');
 input.addEventListener('change',()=>showFile(id));
 zone.addEventListener('dragover',e=>{e.preventDefault();if(!busy&&!ready)zone.classList.add('dragging');});
 zone.addEventListener('dragleave',()=>zone.classList.remove('dragging'));
 zone.addEventListener('drop',e=>{e.preventDefault();zone.classList.remove('dragging');if(busy||ready)return;if(e.dataTransfer.files.length!==1)return status('Drop exactly one file per slot.',true);input.files=e.dataTransfer.files;showFile(id);});
}
async function duration(f){
 const u=URL.createObjectURL(f);
 try{return await new Promise((resolve,reject)=>{const a=new Audio();const t=setTimeout(()=>reject(Error('Audio metadata timed out: '+f.name)),12000);a.preload='metadata';a.onloadedmetadata=()=>{clearTimeout(t);resolve(a.duration);};a.onerror=()=>{clearTimeout(t);reject(Error('Cannot read MP3: '+f.name));};a.src=u;});}finally{URL.revokeObjectURL(u);}
}
async function jpeg(f,max,quality){
 const b=await createImageBitmap(f);
 try{const c=document.createElement('canvas'),scale=Math.min(1,max/Math.max(b.width,b.height));c.width=Math.max(1,Math.round(b.width*scale));c.height=Math.max(1,Math.round(b.height*scale));const ctx=c.getContext('2d');ctx.fillStyle='#fff';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(b,0,0,c.width,c.height);return await new Promise((resolve,reject)=>c.toBlob(v=>v?resolve(v):reject(Error('Artwork conversion failed')),'image/jpeg',quality));}finally{b.close();}
}
async function upload(f,kind,name){
 const bytes=new Uint8Array(await f.arrayBuffer());let binary='';for(let i=0;i<bytes.length;i+=32768)binary+=String.fromCharCode(...bytes.subarray(i,i+32768));
 const r=await request('/api/upload',json('POST',{kind,name,dataBase64:btoa(binary)}));if(!r.assetId||!r.path)throw Error('Upload response missing asset.');
 await request('/api/prepare',json('POST',{assetId:r.assetId}));return r;
}
function catalogMatch(c,title,hyper){return c.items.filter(x=>norm(x.title)===norm(title)||(hyper&&x.hyperfollow===hyper));}
function validLinks(entry){
 for(const [key,host] of [['spotify','open.spotify.com'],['apple','music.apple.com'],['hyperfollow','distrokid.com']]){
  if(!entry[key])continue;const u=new URL(entry[key]);if(u.protocol!=='https:'||u.hostname!==host||u.username||u.password||u.port||(key==='hyperfollow'&&!u.pathname.startsWith('/hyperfollow/')))throw Error('Invalid '+key+' link.');entry[key]=u.href;
 }
}
async function slotFor(title){const p=await request('/api/purchase-files');if(!p.storageReady)throw Error('Private purchase storage is not connected.');const found=p.items.filter(x=>x.type==='single'&&norm(x.title)===norm(title));if(found.length!==1)throw Error('Could not uniquely locate the hidden single.');return {release:found[0],slot:found[0].slots.find(s=>s.slot==='single')};}
form.addEventListener('submit',async e=>{
 e.preventDefault();if(busy||ready||!live)return;
 let stage='validation',hidden=false,attempted=false;
 try{
 const master=file('qrMaster'),preview=file('qrPreview'),cover=file('qrCover');
 const entry={type:'single',title:$('qrTitle').value.trim(),artist:$('qrArtist').value.trim(),price:$('qrPrice').value,releaseDate:$('qrDate').value,description:$('qrDescription').value.trim(),spotify:$('qrSpotify').value.trim(),apple:$('qrApple').value.trim(),hyperfollow:$('qrHyper').value.trim(),publicationStatus:'draft',saleEnabled:false};
 if(!entry.title||!entry.artist||!master||!preview||!cover)throw Error('Complete the title, artist and three files.');
 validLinks(entry);
 if(!/\.mp3$/i.test(master.name)||!master.size||master.size>25*1024*1024)throw Error('Master must be an MP3 under 25 MB.');
 if(!/\.mp3$/i.test(preview.name)||!preview.size||preview.size>1.5*1024*1024)throw Error('Preview must be an MP3 under 1.5 MB.');
 if(cover.size>20*1024*1024||!cover.size||!['image/jpeg','image/png','image/webp'].includes(cover.type))throw Error('Use a JPG, PNG or WEBP under 20 MB.');
 setBusy(true);status('Checking audio durations and storage…');
 const [md,pd]=await Promise.all([duration(master),duration(preview)]);
 if(!Number.isFinite(md)||!Number.isFinite(pd)||pd<28||pd>30.1||md<=pd+1)throw Error('Preview must be approximately 29 seconds and shorter than the full song.');
 const p=await request('/api/purchase-files');if(!p.storageReady)throw Error('Private purchase storage is not connected.');
 if(catalogMatch(await request('/api/catalog'),entry.title,entry.hyperfollow).length)throw Error('A matching release already exists. Use the existing tabs to edit it; this tool never replaces releases.');
 const publicCover=await jpeg(cover,1254,.88),embedded=await jpeg(cover,500,.82);
 if(!confirm('Prepare a NEW hidden single: '+entry.title+'? Its preview and artwork become public repository assets. Full audio remains private.'))return;
 stage='uploading preview and artwork';status('Uploading public preview and artwork to staging…');
 const a=await upload(preview,'preview',entry.title+'.mp3'),b=await upload(publicCover,'cover',entry.title+'.jpg');
 Object.assign(entry,{preview:a.path,cover:b.path,previewAssetId:a.assetId,coverAssetId:b.assetId});
 if(catalogMatch(await request('/api/catalog'),entry.title,entry.hyperfollow).length)throw Error('A matching release appeared. Stopped before creating the catalog entry.');
 stage='creating hidden catalog entry';status('Creating hidden catalog entry…');attempted=true;
 const saved=await request('/api/publish',json('POST',{entry}));hidden=true;
 if(saved.entry?.publicationStatus!=='draft'||saved.entry?.title!==entry.title)throw Error('Unexpected catalog response.');
 stage='uploading private purchase audio';status('Uploading full MP3 privately…');
 const {release,slot}=await slotFor(entry.title);if(!slot||slot.file||release.publicationStatus!=='draft'||release.cover!==b.path)throw Error('Release or purchase slot changed; stopped without replacing audio.');
 const prepared=await request('/api/purchase-cover?release='+encodeURIComponent(release.id),{method:'POST',body:embedded});
 if(!prepared.coverId)throw Error('Cover upload did not return an identifier.');
 const uploaded=await request('/api/purchase-file?release='+encodeURIComponent(release.id)+'&slot=single',{method:'PUT',body:master,headers:{'Content-Type':'audio/mpeg','X-Cover-Id':prepared.coverId}});
 if(!uploaded.file?.coverEmbedded)throw Error('Purchase upload did not confirm embedded artwork.');
 const check=await slotFor(entry.title);if(check.slot?.status!=='ready'||!check.slot?.file?.coverEmbedded)throw Error('Purchase file readiness could not be confirmed.');
 ready={title:entry.title,cover:b.path,preview:a.path,releaseId:release.id};status('Ready: private MP3 and artwork verified. Review your files, then select Publish ready release.');
 }catch(err){status('Stopped during '+stage+': '+err.message+((hidden||attempted)?' A hidden catalog entry may exist; finish it using Releases & Themes and Purchase Files.':' No publication requested.'),true);}finally{setBusy(false);}
});
$('qrPublish').addEventListener('click',async()=>{
 if(!ready||busy||!live)return;
 if(!confirm('Publish '+ready.title+' for sale and public preview on Echo Craft Music?'))return;
 setBusy(true);
 try{
 const current=await request('/api/catalog'),matches=catalogMatch(current,ready.title,'');
 if(matches.length!==1||matches[0].publicationStatus!=='draft'||matches[0].cover!==ready.cover||matches[0].preview!==ready.preview)throw Error('Catalog entry changed. Review in Releases & Themes.');
 const check=await slotFor(ready.title);if(check.release.id!==ready.releaseId||check.slot?.status!=='ready'||!check.slot?.file?.coverEmbedded)throw Error('Private file is no longer confirmed ready.');
 const entry={...matches[0],originalTitle:ready.title,publicationStatus:'published'};
 const result=await request('/api/publish',json('POST',{entry}));if(result.entry?.publicationStatus!=='published')throw Error('Publication response was not confirmed.');
 ready=null;form.reset();for(const id of ['qrMaster','qrPreview','qrCover'])showFile(id);
 status('Publication committed. Check the live website after its deployment completes; checkout has not been tested by this action.');
 }catch(err){status('Publication not confirmed: '+err.message+' Check existing release status before retrying.',true);}finally{setBusy(false);}
});
$('signOut')?.addEventListener('click',()=>{ready=null;form.reset();for(const id of ['qrMaster','qrPreview','qrCover'])showFile(id);setBusy(false);});
setBusy(false);if(!live)status('Preview mode: production writes disabled.',true);
})();