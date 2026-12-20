/* RGBA APNG writer for Discord stickers. */
const ApngCodec=(()=>{
  const crcTable=Uint32Array.from({length:256},(_,i)=>{
    let c=i;for(let j=0;j<8;j++) c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;
  });
  const be32=n=>Uint8Array.of(n>>>24,n>>>16,n>>>8,n);
  const be16=n=>Uint8Array.of(n>>>8,n);
  const ascii=s=>Uint8Array.from(s,c=>c.charCodeAt(0));
  function concat(parts) {
    const out=new Uint8Array(parts.reduce((n,p)=>n+p.length,0));let i=0;
    for(const p of parts){out.set(p,i);i+=p.length;}return out;
  }
  function chunk(type,data) {
    const t=ascii(type);let crc=0xffffffff;
    for(const a of [t,data]) for(const b of a) crc=crcTable[(crc^b)&255]^(crc>>>8);
    return concat([be32(data.length),t,data,be32((crc^0xffffffff)>>>0)]);
  }
  function scanlines(rgba,w,h) {
    const stride=w*4,out=new Uint8Array((stride+1)*h);
    for(let y=0;y<h;y++) {
      const row=y*stride,d=y*(stride+1);
      let raw=0,sub=0,up=0;
      for(let x=0;x<stride;x++) {
        const v=rgba[row+x],a=x>=4?(v-rgba[row+x-4])&255:v,b=y?(v-rgba[row+x-stride])&255:v;
        raw+=Math.min(v,256-v);sub+=Math.min(a,256-a);up+=Math.min(b,256-b);
      }
      const filter=sub<raw && sub<=up?1:up<raw?2:0;out[d]=filter;
      for(let x=0;x<stride;x++) {
        const v=rgba[row+x];
        out[d+1+x]=filter===1?v-(x>=4?rgba[row+x-4]:0):filter===2?v-(y?rgba[row+x-stride]:0):v;
      }
    }
    return out;
  }
  async function encode(w,h,images,delays,colors,paletteImages=images,limit=Infinity,active=()=>true) {
    if(typeof CompressionStream==='undefined') throw Error('Safari cần phiên bản mới hơn để xuất sticker APNG.');
    const pal=GifCodec.quantize(paletteImages,colors-1),cache=new Int16Array(32768);cache.fill(-1);
    function nearest(r,g,b) {
      const k=((r>>3)<<10)|((g>>3)<<5)|(b>>3);
      if(cache[k]>=0) return cache[k];
      let best=1,dist=Infinity;
      for(let i=1;i<pal.length;i++) {
        const c=pal[i],d=(r-c[0])**2+(g-c[1])**2+(b-c[2])**2;
        if(d<dist){dist=d;best=i;}
      }
      cache[k]=best;return best;
    }
    const parts=[Uint8Array.of(137,80,78,71,13,10,26,10),
      chunk('IHDR',concat([be32(w),be32(h),Uint8Array.of(8,6,0,0,0)])),
      chunk('acTL',concat([be32(images.length),be32(0)]))];
    let seq=0,total=parts.reduce((n,p)=>n+p.length,0);
    for(let f=0;f<images.length;f++) {
      if(!active()) throw Error('Đã hủy.');
      const source=images[f],rgba=new Uint8Array(w*h*4);
      for(let i=0;i<source.length;i+=4) if(source[i+3]>=128) {
        const c=pal[nearest(source[i],source[i+1],source[i+2])];
        rgba[i]=c[0];rgba[i+1]=c[1];rgba[i+2]=c[2];rgba[i+3]=255;
      }
      const control=concat([be32(seq++),be32(w),be32(h),be32(0),be32(0),
        be16(Math.min(65535,Math.max(0,delays[f]))),be16(100),Uint8Array.of(0,0)]);
      parts.push(chunk('fcTL',control));
      const stream=new Blob([scanlines(rgba,w,h)]).stream().pipeThrough(new CompressionStream('deflate'));
      const data=new Uint8Array(await new Response(stream).arrayBuffer());
      parts.push(f===0?chunk('IDAT',data):chunk('fdAT',concat([be32(seq++),data])));
      total+=12+control.length+parts.at(-1).length;
      if(total+12>=limit) return null;
      if(f%8===0) await new Promise(resolve=>setTimeout(resolve,0));
    }
    parts.push(chunk('IEND',new Uint8Array()));
    return new Blob(parts,{type:'image/png'});
  }
  return {encode};
})();
if(typeof module!=='undefined' && module.exports) module.exports=ApngCodec;
