const $=id=>document.getElementById(id);
const LIMIT=256000;
let beforeUrl=null,afterUrl=null,apngUrl=null,stickerBase=null,job=0,mode='emoji',currentFile=null;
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
  $('beforeVideo').pause();$('beforeVideo').removeAttribute('src');$('beforeVideo').load();
  if(beforeUrl) URL.revokeObjectURL(beforeUrl);
  if(afterUrl) URL.revokeObjectURL(afterUrl);
  if(apngUrl) URL.revokeObjectURL(apngUrl);
  beforeUrl=afterUrl=apngUrl=null;stickerBase=null;
  $('previews').hidden=true;$('download').hidden=true;
  $('makeApng').hidden=true;$('downloadApng').hidden=true;
}
function showResult(blob,fileName,meta,extension='gif') {
  afterUrl=URL.createObjectURL(blob);
  $('after').src=afterUrl;
  $('afterInfo').textContent=size(blob.size)+' · '+meta;
  $('download').href=afterUrl;
  $('download').download=fileName.replace(/\.[^.]+$/,'')+(mode==='sticker'?'-sticker':'-emoji')+'.'+extension;
  $('download').textContent=mode==='sticker'?'Tải sticker GIF':'Tải emoji GIF';
  $('download').hidden=false;$('previews').hidden=false;
}
async function readFrames(g,active,kind) {
  const target=kind==='sticker'?320:128;
  const memorySide=Math.floor(Math.sqrt(96*1024*1024/(4*g.frames.length)));
  const storedTarget=Math.max(1,Math.min(target,memorySide));
  const scale=kind==='sticker'?storedTarget/Math.max(g.width,g.height):Math.min(1,storedTarget/Math.max(g.width,g.height));
  const w=Math.max(1,Math.round(g.width*scale)),h=Math.max(1,Math.round(g.height*scale));
  const side=kind==='sticker'?storedTarget:Math.max(w,h);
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
    sc.clearRect(0,0,side,side);sc.drawImage(full,Math.floor((side-w)/2),Math.floor((side-h)/2),w,h);
    images.push(sc.getImageData(0,0,side,side).data);delays.push(f.delay);
    if(f.disposal===2) {
      ctx.clearRect(f.x,f.y,f.w,f.h);
      if(f.transparent<0 && bg) {ctx.fillStyle=bg;ctx.fillRect(f.x,f.y,f.w,f.h);}
    } else if(previous) ctx.putImageData(previous,0,0);
    if(i%4===0) {status('Đang đọc khung hình '+(i+1)+' / '+g.frames.length,Math.round(30*(i+1)/g.frames.length));await pause();}
  }
  return {w:side,h:side,images,delays};
}
function isVideo(file) {
  return file.type.startsWith('video/') || /\.(mp4|mov|m4v|webm|ogv|avi|mkv)$/i.test(file.name);
}
function waitVideo(video,event) {
  return new Promise((resolve,reject)=>{
    const done=()=>{clearTimeout(timer);video.removeEventListener(event,ok);video.removeEventListener('error',bad);};
    const ok=()=>{done();resolve();};
    const bad=()=>{done();reject(Error('Safari không đọc được định dạng video này.'));};
    const timer=setTimeout(()=>{done();reject(Error('Đọc video quá lâu. Hãy thử MP4 khác.'));},20000);
    video.addEventListener(event,ok,{once:true});video.addEventListener('error',bad,{once:true});
  });
}
async function readVideo(url,active,kind,fps) {
  const video=document.createElement('video');
  video.muted=true;video.playsInline=true;video.preload='auto';
  video.style.cssText='position:fixed;width:1px;height:1px;left:-10px;top:0;pointer-events:none';
  document.body.append(video);
  try {
    const loaded=waitVideo(video,'loadeddata');video.src=url;video.load();
    video.play().then(()=>video.pause()).catch(()=>{});
    await loaded;
    const duration=video.duration,vw=video.videoWidth,vh=video.videoHeight;
    if(!Number.isFinite(duration) || duration<=0 || !vw || !vh) throw Error('Thông tin video không hợp lệ.');
    const count=Math.max(1,Math.ceil(duration*fps));
    if(count>5000) throw Error('Video quá dài ở FPS đã chọn. Hãy giảm FPS hoặc dùng video ngắn hơn.');
    const target=kind==='sticker'?320:128;
    const memorySide=Math.floor(Math.sqrt(96*1024*1024/(4*count)));
    const side=Math.max(1,Math.min(target,memorySide,kind==='sticker'?target:Math.max(vw,vh)));
    const ratio=Math.min(side/vw,side/vh),w=Math.max(1,Math.round(vw*ratio)),h=Math.max(1,Math.round(vh*ratio));
    const c=canvas(side,side),ctx=c.getContext('2d',{willReadFrequently:true}),images=[],delays=[];
    for(let i=0;i<count;i++) {
      if(!active()) throw Error('Đã hủy.');
      const time=Math.min(i/fps,Math.max(0,duration-.001));
      if(Math.abs(video.currentTime-time)>.0001) {
        const seeked=waitVideo(video,'seeked');video.currentTime=time;await seeked;
      }
      ctx.clearRect(0,0,side,side);
      ctx.drawImage(video,Math.floor((side-w)/2),Math.floor((side-h)/2),w,h);
      images.push(ctx.getImageData(0,0,side,side).data);
      delays.push(Math.max(1,Math.round(Math.min((i+1)/fps,duration)*100)-Math.round(i/fps*100)));
      status('Đang lấy khung video '+(i+1)+' / '+count,Math.round(30*(i+1)/count));
      if(i%4===0) await pause();
    }
    return {w:side,h:side,images,delays,info:vw+'×'+vh+' · '+count+' khung tại '+fps+' FPS'};
  } finally {video.pause();video.removeAttribute('src');video.load();video.remove();}
}
function resized(base,w,h,n,contentScale=1) {
  if(n!==base.images.length) throw Error('Không được bỏ khung hình.');
  const src=canvas(base.w,base.h),s=src.getContext('2d'),dst=canvas(w,h),d=dst.getContext('2d',{willReadFrequently:true});
  // Render each frame on demand so large animations do not need a second full copy.
  function frame(j) {
    s.putImageData(new ImageData(base.images[j],base.w,base.h),0,0);
    d.clearRect(0,0,w,h);
    const cw=Math.max(1,Math.round(w*contentScale)),ch=Math.max(1,Math.round(h*contentScale));
    d.drawImage(src,Math.floor((w-cw)/2),Math.floor((h-ch)/2),cw,ch);
    return d.getImageData(0,0,w,h).data;
  }
  const images=new Proxy({length:n},{get:(target,key)=>typeof key==='string' && /^\d+$/.test(key)?frame(Number(key)):target[key]});
  return {images,delays:base.delays};
}
function paletteFrames(base) {
  const n=Math.min(32,base.images.length);
  return Array.from({length:n},(_,i)=>base.images[Math.floor(i*base.images.length/n)]);
}
async function compress(base,active) {
  let scale=1,colors=256,attempt=0;
  const n=base.images.length;
  let cacheKey='',cache=null;
  while(attempt<45) {
    if(!active()) throw Error('Đã hủy.');
    const w=Math.max(1,Math.round(base.w*scale)),h=Math.max(1,Math.round(base.h*scale));
    const key=[w,h,n].join(',');
    status('Đang nén · lần '+(attempt+1),35+Math.min(60,attempt*2));await pause();
    if(key!==cacheKey) {cache=resized(base,w,h,n);cacheKey=key;}
    const bytes=await GifCodec.encode(w,h,cache.images,cache.delays,colors,paletteFrames(base),LIMIT,active);
    if(bytes && bytes.length<LIMIT) return {bytes,w,h,n};
    attempt++;
    if(colors>4) colors/=2;
    else {
      const factor=.75;
      if(scale>.015) scale*=factor;
      else break;
    }
  }
  throw Error('Không thể đạt giới hạn khi giữ đủ khung. Hãy thử GIF ngắn hơn.');
}
async function compressSticker(base,active) {
  const n=base.images.length;
  let colors=256,scale=1;
  for(let attempt=0;attempt<36;attempt++) {
    if(!active()) throw Error('Đã hủy.');
    status('Đang tạo sticker · lần '+(attempt+1),35+Math.min(60,attempt*2));await pause();
    const frames=resized(base,320,320,n,scale);
    const blob=await ApngCodec.encode(320,320,frames.images,frames.delays,colors,paletteFrames(base),512000,active);
    if(blob && blob.size<512000) return {blob,n};
    if(colors>4) colors/=2;
    else if(scale>.015) scale*=.75;
    else break;
  }
  throw Error('Không thể đạt 512 KB khi giữ đủ khung. Hãy thử GIF ngắn hơn.');
}
async function compressStickerGif(base,active) {
  const n=base.images.length;
  let colors=256,scale=1;
  for(let attempt=0;attempt<36;attempt++) {
    if(!active()) throw Error('Đã hủy.');
    status('Đang tạo GIF · lần '+(attempt+1),35+Math.min(60,attempt*2));await pause();
    const frames=resized(base,320,320,n,scale);
    const bytes=await GifCodec.encode(320,320,frames.images,frames.delays,colors,paletteFrames(base),512000,active);
    if(bytes && bytes.length<512000) return {bytes,n};
    if(colors>4) colors/=2;
    else if(scale>.015) scale*=.75;
    else break;
  }
  throw Error('Không thể đạt 512 KB khi giữ đủ khung. Hãy thử GIF ngắn hơn.');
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
    const videoFile=isVideo(file);
    $('videoSettings').hidden=!videoFile;$('before').hidden=videoFile;$('beforeVideo').hidden=!videoFile;
    let base;
    if(videoFile) {
      beforeUrl=URL.createObjectURL(file);$('beforeVideo').src=beforeUrl;
      $('beforeVideo').play().catch(()=>{});
      base=await readVideo(beforeUrl,active,kind,Number($('fps').value));
      if(!active()) return;
      $('beforeInfo').textContent=size(file.size)+' · '+base.info;
    } else {
      const bytes=new Uint8Array(await file.arrayBuffer());
      if(!active()) return;
      const g=GifCodec.parse(bytes);
      beforeUrl=URL.createObjectURL(file);$('before').src=beforeUrl;
      $('beforeInfo').textContent=size(file.size)+' · '+g.width+'×'+g.height+' · '+g.frames.length+' khung';
      if(kind==='emoji' && file.size<LIMIT && g.width===g.height && g.width<=128) {
        showResult(file,file.name,g.width+'×'+g.height+' · '+g.frames.length+' khung');
        status('GIF đã dưới 256 KB. Có thể tải ngay.');return;
      }
      base=await readFrames(g,active,kind);
    }
    if(kind==='sticker') {
      const result=await compressStickerGif(base,active);
      if(!active()) return;
      showResult(new Blob([result.bytes],{type:'image/gif'}),file.name,'320×320 · '+result.n+' khung');
      stickerBase=base;$('makeApng').hidden=false;
      status('GIF đã sẵn sàng · giữ đủ '+result.n+' khung. Discord dùng APNG cho sticker động.');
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
  $('intro').textContent=next==='emoji'?'Chuyển GIF thành emoji động tối đa 128 × 128 px, dưới 256 KB.':'Xuất GIF 320 × 320 px, dưới 512 KB. Có thể tạo APNG cho Discord.';
  if(currentFile) processFile(currentFile);
}
$('emojiMode').onclick=()=>setMode('emoji');
$('stickerMode').onclick=()=>setMode('sticker');
$('fps').onchange=()=>{if(currentFile && isVideo(currentFile)) processFile(currentFile);};
$('makeApng').onclick=async()=>{
  if(!stickerBase) return;
  const id=job,base=stickerBase,active=()=>id===job && mode==='sticker';
  $('makeApng').disabled=true;
  try {
    const result=await compressSticker(base,active);
    if(!active()) return;
    if(apngUrl) URL.revokeObjectURL(apngUrl);
    apngUrl=URL.createObjectURL(result.blob);
    $('downloadApng').href=apngUrl;
    $('downloadApng').download=currentFile.name.replace(/\.[^.]+$/,'')+'-sticker.png';
    $('downloadApng').hidden=false;
    status('APNG cho Discord đã sẵn sàng · '+size(result.blob.size));
  } catch(e) {if(active()) status(e.message || 'Không tạo được APNG.');}
  finally {$('makeApng').disabled=false;}
};
if ('serviceWorker' in navigator && /^https?:$/.test(location.protocol)) {
  navigator.serviceWorker.register('./sw.js').catch(()=>{});
}
