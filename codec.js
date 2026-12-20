/* GIF reader and writer. All processing stays in the browser. */
const GifCodec = (() => {
  function parse(bytes) {
    let p=0;
    const u8=()=>{ if(p>=bytes.length) throw Error('GIF bị thiếu dữ liệu.'); return bytes[p++]; };
    const u16=()=>u8() | (u8()<<8);
    const str=n=>String.fromCharCode(...Array.from({length:n},u8));
    const palette=n=>{const a=new Uint8Array(n*3); for(let i=0;i<a.length;i++) a[i]=u8(); return a;};
    const blocks=()=>{const chunks=[]; let n,total=0; while((n=u8())) {if(p+n>bytes.length) throw Error('GIF bị thiếu dữ liệu.'); chunks.push(bytes.subarray(p,p+n)); p+=n; total+=n;} const out=new Uint8Array(total); let i=0; for(const c of chunks){out.set(c,i);i+=c.length;} return out;};
    if(!['GIF87a','GIF89a'].includes(str(6))) throw Error('File không phải GIF.');
    const width=u16(),height=u16(),flags=u8(),background=u8(); u8();
    if(!width || !height || width*height>16777216) throw Error('Kích thước GIF quá lớn (tối đa 16 megapixel).');
    const global=flags&128 ? palette(1<<((flags&7)+1)) : null;
    const frames=[]; let control={delay:10,disposal:0,transparent:-1};
    while(p<bytes.length) {
      const tag=u8();
      if(tag===0x3b) break;
      if(tag===0x21) {
        const label=u8();
        if(label===0xf9) {
          const size=u8(); if(size!==4) throw Error('Thông tin GIF không hợp lệ.');
          const f=u8(),delay=u16(),t=u8(); u8();
          control={delay,disposal:(f>>2)&7,transparent:f&1?t:-1};
        } else blocks();
      } else if(tag===0x2c) {
        const x=u16(),y=u16(),w=u16(),h=u16(),f=u8();
        if(!w || !h || x+w>width || y+h>height) throw Error('Khung hình GIF không hợp lệ.');
        const colors=f&128 ? palette(1<<((f&7)+1)) : global;
        if(!colors) throw Error('GIF thiếu bảng màu.');
        const min=u8(),data=blocks();
        frames.push({x,y,w,h,interlaced:!!(f&64),colors,min,data,...control});
        control={delay:10,disposal:0,transparent:-1};
        if(frames.length>5000) throw Error('GIF có quá nhiều khung hình.');
      } else throw Error('Cấu trúc GIF không hợp lệ.');
    }
    if(!frames.length) throw Error('GIF không có khung hình.');
    return {width,height,global,background,frames};
  }
  function decode(data,min,expected) {
    if(min<2 || min>8) throw Error('Dữ liệu LZW không hợp lệ.');
    const clear=1<<min,end=clear+1,pre=new Uint16Array(4096),suf=new Uint8Array(4096),stack=new Uint8Array(4097),out=new Uint8Array(expected);
    let pos=0,bit=0,bits=min+1,next=end+1,prev=-1,first=0;
    function read() {let v=0; for(let k=0;k<bits;k++,bit++) {if((bit>>3)>=data.length) return -1; v|=((data[bit>>3]>>(bit&7))&1)<<k;} return v;}
    while(pos<expected) {
      let code=read(); if(code<0 || code===end) break;
      if(code===clear) {bits=min+1;next=end+1;prev=-1;continue;}
      const original=code; let top=0;
      if(code===next && prev>=0) {stack[top++]=first;code=prev;}
      else if(code>=next) throw Error('Dữ liệu LZW bị hỏng.');
      while(code>=clear) {
        if(code>=next || top>=4096) throw Error('Dữ liệu LZW bị hỏng.');
        stack[top++]=suf[code];code=pre[code];
      }
      first=code;stack[top++]=first;
      while(top && pos<expected) out[pos++]=stack[--top];
      if(prev>=0 && next<4096) {
        pre[next]=prev;suf[next]=first;next++;
        if(next===(1<<bits) && bits<12) bits++;
      }
      prev=original;
    }
    if(pos!==expected) throw Error('Khung GIF bị thiếu dữ liệu.');
    return out;
  }
  function lzw(indices,min) {
    const clear=1<<min,end=clear+1,out=[];
    let bits=min+1,next=clear+2,prev=false,buffer=0,used=0;
    function emit(code) {
      buffer|=code<<used;used+=bits;
      while(used>=8) {out.push(buffer&255);buffer>>>=8;used-=8;}
      if(code===clear) {bits=min+1;next=clear+2;prev=false;}
      else if(code!==end) {
        if(prev && next<4096) {next++;if(next===(1<<bits) && bits<12) bits++;}
        prev=true;
      }
    }
    emit(clear);
    if(indices.length) {
      let prefix=indices[0],free=clear+2;
      const dict=new Map();
      for(let i=1;i<indices.length;i++) {
        const c=indices[i],key=prefix*256+c,found=dict.get(key);
        if(found!==undefined) {prefix=found;continue;}
        emit(prefix);
        if(free<4096) dict.set(key,free++);
        else {emit(clear);dict.clear();free=clear+2;}
        prefix=c;
      }
      emit(prefix);
    }
    emit(end);if(used) out.push(buffer&255);
    return Uint8Array.from(out);
  }
  function quantize(images,limit) {
    const hist=new Uint32Array(32768);
    for(const data of images) for(let i=0;i<data.length;i+=16) {
      if(data[i+3]<128) continue;
      hist[((data[i]>>3)<<10)|((data[i+1]>>3)<<5)|(data[i+2]>>3)]++;
    }
    const colors=[];
    for(let k=0;k<hist.length;k++) if(hist[k]) colors.push({r:(k>>10)*8+4,g:((k>>5)&31)*8+4,b:(k&31)*8+4,n:hist[k]});
    function box(list) {
      const lo=[255,255,255],hi=[0,0,0];let n=0;
      for(const c of list) {const v=[c.r,c.g,c.b];n+=c.n;for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],v[j]);hi[j]=Math.max(hi[j],v[j]);}}
      const ranges=hi.map((v,j)=>v-lo[j]),axis=ranges.indexOf(Math.max(...ranges));
      return {list,n,axis,score:ranges[axis]*Math.sqrt(n)};
    }
    const boxes=colors.length?[box(colors)]:[];
    while(boxes.length<limit) {
      let best=-1;
      for(let i=0;i<boxes.length;i++) if(boxes[i].list.length>1 && (best<0 || boxes[i].score>boxes[best].score)) best=i;
      if(best<0) break;
      const b=boxes.splice(best,1)[0],key=['r','g','b'][b.axis];
      b.list.sort((a,c)=>a[key]-c[key]);let sum=0,cut=1;
      for(let i=0;i<b.list.length-1;i++){sum+=b.list[i].n;cut=i+1;if(sum>=b.n/2) break;}
      boxes.push(box(b.list.slice(0,cut)),box(b.list.slice(cut)));
    }
    const pal=[[0,0,0]];
    for(const b of boxes) {
      let r=0,g=0,bl=0;
      for(const c of b.list){r+=c.r*c.n;g+=c.g*c.n;bl+=c.b*c.n;}
      pal.push([Math.round(r/b.n),Math.round(g/b.n),Math.round(bl/b.n)]);
    }
    if(pal.length===1) pal.push([0,0,0]);
    return pal;
  }
  async function encode(width,height,images,delays,maxColors,paletteImages=images,limit=Infinity,active=()=>true) {
    const pal=quantize(paletteImages,maxColors-1);
    const bits=Math.max(1,Math.ceil(Math.log2(pal.length))),tableSize=1<<bits,min=Math.max(2,bits);
    const out=[],put=(...v)=>out.push(...v),word=n=>put(n&255,(n>>8)&255),ascii=s=>{for(const c of s) put(c.charCodeAt(0));};
    ascii('GIF89a');word(width);word(height);put(0x80|0x70|(bits-1),0,0);
    for(let i=0;i<tableSize;i++) put(...(pal[i]||[0,0,0]));
    put(0x21,0xff,11);ascii('NETSCAPE2.0');put(3,1,0,0,0);
    const cache=new Int16Array(32768);cache.fill(-1);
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
    for(let f=0;f<images.length;f++) {
      if(!active()) throw Error('Đã hủy.');
      const data=images[f],indices=new Uint8Array(width*height);
      for(let i=0,j=0;i<data.length;i+=4,j++) if(data[i+3]>=128) indices[j]=nearest(data[i],data[i+1],data[i+2]);
      put(0x21,0xf9,4,0x09);word(Math.min(65535,Math.max(0,delays[f])));put(0,0);
      put(0x2c);word(0);word(0);word(width);word(height);put(0,min);
      const compressed=lzw(indices,min);
      for(let i=0;i<compressed.length;i+=255) {
        const n=Math.min(255,compressed.length-i);put(n);
        for(let j=0;j<n;j++) put(compressed[i+j]);
      }
      put(0);
      if(out.length>=limit) return null;
      if(f%16===0) await new Promise(resolve=>setTimeout(resolve,0));
    }
    put(0x3b);return Uint8Array.from(out);
  }
  return {parse,decode,encode,lzw,quantize};
})();
if(typeof module!=='undefined' && module.exports) module.exports=GifCodec;
