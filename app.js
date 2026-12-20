const $=id=>document.getElementById(id);
const LIMIT=256000;
let beforeUrl=null,afterUrl=null,job=0,mode='emoji',currentFile=null;
const pause=()=>new Promise(resolve=>setTimeout(resolve,0));
const size=n=>n.toLocaleString('vi-VN')+' byte ('+(n/1000).toFixed(1)+' KB)';
function status(text,progress=null) {
  $('status').textContent=text;
  $('progress').hidden=progress===null;
  if(progress!==null) $('progress').value=progress;
}
function canvas(w,h) {
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
function cleanup() {
  if(beforeUrl) URL.revokeObjectURL(beforeUrl);
  if(afterUrl) URL.revokeObjectURL(afterUrl);
  beforeUrl=afterUrl=null;
  $('previews').hidden=true;$('download').hidden=true;
}
function showResult(blob,fileName,meta,extension='gif') {
  afterUrl=URL.createObjectURL(blob);
  $('after').src=afterUrl;
  $('afterInfo').textContent=size(blob.size)+' · '+meta;
  $('download').href=afterUrl;
  $('download').download=fileName.replace(/\.gif$/i,'')+(extension==='png'?'-sticker':'-emoji')+'.'+extension;
  $('download').textContent=extension==='png'?'Tải sticker APNG':'Tải emoji GIF';
  $('download').hidden=false;$('previews').hidden=false;
}
async function readFrames(g,active,kind) {
  const target=kind==='sticker'?320:128;
  const scale=kind==='sticker'?target/Math.max(g.width,g.height):Math.min(1,target/Math.max(g.width,g.height));
  const w=Math.max(1,Math.round(g.width*scale)),h=Math.max(1,Math.round(g.height*scale));
  const side=kind==='sticker'?320:Math.max(w,h);
  const maxFrames=Math.max(1,Math.min(120,Math.floor(96*1024*1024/(side*side*4))));
  const count=Math.min(g.frames.length,maxFrames);
  const picks=new Set(Array.from({length:count},(_,i)=>Math.floor(i*g.frames.length/count)));
  const full=canvas(g.width,g.height),ctx=full.getContext('2d',{willReadFrequently:true});
  const small=canvas(side,side),sc=small.getContext('2d',{willReadFrequently:true});
  const patch=canvas(1,1),pc=patch.getContext('2d');
  const images=[],delays=[];
  const bg=g.global && g.background*3+2<g.global.length ?
    'rgb('+Array.from(g.global.slice(g.background*3,g.background*3+3)).join(',')+')':null;
  if(bg && g.frames[0].transparent<0) {ctx.fillStyle=bg;ctx.fillRect(0,0,g.width,g.height);}
  for(let i=0;i<g.frames.length;i++) {
    if(!active()) throw Error('Đã hủy.');
    const f=g.frames[i];
    const previous=f.disposal===3?ctx.getImageData(0,0,g.width,g.height):null;
    const indices=GifCodec.decode(f.data,f.min,f.w*f.h);
    patch.width=f.w;patch.height=f.h;
    const pixels=pc.createImageData(f.w,f.h);
    let src=0;
    const rows=[];
    if(f.interlaced) {
      for(const [start,step] of [[0,8],[4,8],[2,4],[1,2]]) for(let y=start;y<f.h;y+=step) rows.push(y);
    }
    for(let line=0;line<f.h;line++) {
      const y=f.interlaced?rows[line]:line;
      for(let x=0;x<f.w;x++) {
        const index=indices[src++],d=(y*f.w+x)*4,k=index*3;
        if(index===f.transparent || k+2>=f.colors.length) continue;
        pixels.data[d]=f.colors[k];pixels.data[d+1]=f.colors[k+1];pixels.data[d+2]=f.colors[k+2];pixels.data[d+3]=255;
      }
    }
    pc.putImageData(pixels,0,0);ctx.drawImage(patch,f.x,f.y);
    if(picks.has(i)) {
      sc.clearRect(0,0,side,side);sc.drawImage(full,Math.floor((side-w)/2),Math.floor((side-h)/2),w,h);
      images.push(sc.getImageData(0,0,side,side).data);delays.push(0);
    }
    if(delays.length) delays[delays.length-1]+=f.delay;
    if(f.disposal===2) {
      ctx.clearRect(f.x,f.y,f.w,f.h);
      if(f.transparent<0 && bg) {ctx.fillStyle=bg;ctx.fillRect(f.x,f.y,f.w,f.h);}
    } else if(previous) ctx.putImageData(previous,0,0);
    if(i%4===0) {status('Đang đọc khung hình '+(i+1)+' / '+g.frames.length,Math.round(30*(i+1)/g.frames.length));await pause();}
  }
  return {w:side,h:side,images,delays};
}
function resized(base,w,h,n,contentScale=1) {
  const src=canvas(base.w,base.h),s=src.getContext('2d'),dst=canvas(w,h),d=dst.getContext('2d',{willReadFrequently:true});
  const images=[],delays=[];
  for(let j=0;j<n;j++) {
    const start=Math.floor(j*base.images.length/n),end=Math.floor((j+1)*base.images.length/n);
    s.putImageData(new ImageData(base.images[start],base.w,base.h),0,0);
    d.clearRect(0,0,w,h);
    const cw=Math.max(1,Math.round(w*contentScale)),ch=Math.max(1,Math.round(h*contentScale));
    d.drawImage(src,Math.floor((w-cw)/2),Math.floor((h-ch)/2),cw,ch);
    images.push(d.getImageData(0,0,w,h).data);
    delays.push(base.delays.slice(start,end).reduce((a,b)=>a+b,0));
  }
  return {images,delays};
}
async function compress(base,active) {
  let scale=1,n=base.images.length,colors=256,attempt=0;
  let cacheKey='',cache=null;
  while(attempt<45) {
    if(!active()) throw Error('Đã hủy.');
    const w=Math.max(1,Math.round(base.w*scale)),h=Math.max(1,Math.round(base.h*scale));
    const key=[w,h,n].join(',');
    status('Đang nén · lần '+(attempt+1),35+Math.min(60,attempt*2));await pause();
    if(key!==cacheKey) {cache=resized(base,w,h,n);cacheKey=key;}
    const bytes=GifCodec.encode(w,h,cache.images,cache.delays,colors);
    if(bytes.length<LIMIT) return {bytes,w,h,n};
    attempt++;
    if(colors>64) colors/=2;
    else {
      const factor=Math.min(.88,Math.max(.45,Math.sqrt((LIMIT-1000)/bytes.length)*.94));
      if(n>2 && attempt%2===0) n=Math.max(2,Math.floor(n*Math.max(.5,factor)));
      else if(scale>.015) scale*=factor;
      else if(n>1) n=1;
      else if(colors>2) colors/=2;
      else break;
    }
  }
  throw Error('Không thể nén dưới giới hạn. Hãy thử GIF ngắn hơn.');
}
async function compressSticker(base,active) {
  let n=base.images.length,colors=256,scale=1;
  const minFrames=Math.min(2,n);
  for(let attempt=0;attempt<36;attempt++) {
    if(!active()) throw Error('Đã hủy.');
    status('Đang tạo sticker · lần '+(attempt+1),35+Math.min(60,attempt*2));await pause();
    const frames=resized(base,320,320,n,scale);
    const blob=await ApngCodec.encode(320,320,frames.images,frames.delays,colors);
    if(blob.size<512000) return {blob,n};
    if(colors>16) colors/=2;
    else if(n>minFrames) {n=Math.max(minFrames,Math.floor(n*.7));colors=64;}
    else if(scale>.08) scale*=.75;
    else if(colors>4) colors/=2;
    else break;
  }
  throw Error('Không thể giữ ảnh động dưới 512 KB. Hãy thử GIF ngắn hơn.');
}
async function processFile(file) {
  if(!file) return;
  currentFile=file;
  const kind=mode;
  const id=++job,active=()=>id===job;
  cleanup();
  if(file.size>50*1024*1024) {status('File vượt giới hạn đọc 50 MB.');return;}
  try {
    status('Đang đọc file…',0);
    const bytes=new Uint8Array(await file.arrayBuffer());
    if(!active()) return;
    const g=GifCodec.parse(bytes);
    beforeUrl=URL.createObjectURL(file);$('before').src=beforeUrl;
    $('beforeInfo').textContent=size(file.size)+' · '+g.width+'×'+g.height+' · '+g.frames.length+' khung';
    if(kind==='emoji' && file.size<LIMIT && g.width===g.height && g.width<=128) {
      showResult(file,file.name,g.width+'×'+g.height+' · '+g.frames.length+' khung');
      status('GIF đã dưới 256 KB. Có thể tải ngay.');return;
    }
    const base=await readFrames(g,active,kind);
    if(kind==='sticker') {
      const result=await compressSticker(base,active);
      if(!active()) return;
      showResult(result.blob,file.name,'320×320 · '+result.n+' khung','png');
      status('Đã tạo sticker APNG dưới 512 KB.');
      return;
    }
    const result=await compress(base,active);
    if(!active()) return;
    showResult(new Blob([result.bytes],{type:'image/gif'}),file.name,result.w+'×'+result.h+' · '+result.n+' khung');
    status('Đã tạo emoji dưới 256 KB.');
  } catch(e) {if(active()) status(e.message || 'Không đọc được GIF.');}
}
$('file').addEventListener('change',e=>{processFile(e.target.files[0]);e.target.value='';});
for(const event of ['dragenter','dragover']) $('drop').addEventListener(event,e=>{e.preventDefault();$('drop').classList.add('drag');});
for(const event of ['dragleave','drop']) $('drop').addEventListener(event,e=>{e.preventDefault();$('drop').classList.remove('drag');});
$('drop').addEventListener('drop',e=>processFile(e.dataTransfer.files[0]));
function setMode(next) {
  if(mode===next) return;
  mode=next;
  $('emojiMode').setAttribute('aria-pressed',String(next==='emoji'));
  $('stickerMode').setAttribute('aria-pressed',String(next==='sticker'));
  $('intro').textContent=next==='emoji'?'Chuyển GIF thành emoji động tối đa 128 × 128 px, dưới 256 KB.':'Chuyển GIF thành sticker APNG 320 × 320 px, dưới 512 KB.';
  if(currentFile) processFile(currentFile);
}
$('emojiMode').onclick=()=>setMode('emoji');
$('stickerMode').onclick=()=>setMode('sticker');
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
