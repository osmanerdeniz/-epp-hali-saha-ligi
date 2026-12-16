import fs from 'node:fs';
import jpeg from 'jpeg-js';
import pngjs from 'pngjs';
const {PNG}=pngjs;
const svg=fs.readFileSync(new URL('../public/epp-logo.svg',import.meta.url),'utf8');
const encoded=svg.match(/data:image\/jpeg;base64,([^"']+)/)?.[1];
if(!encoded)throw new Error('EPP logo source missing');
const img=jpeg.decode(Buffer.from(encoded,'base64'),{useTArray:true});
for(const size of [180,192,512]){
 const png=new PNG({width:size,height:size});
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const sx=Math.min(img.width-1,Math.floor(x*img.width/size)),sy=Math.min(img.height-1,Math.floor(y*img.height/size));
  const src=(sy*img.width+sx)*4,dst=(y*size+x)*4;
  png.data[dst]=img.data[src];png.data[dst+1]=img.data[src+1];png.data[dst+2]=img.data[src+2];png.data[dst+3]=255;
 }
 fs.writeFileSync(new URL('../public/epp-icon-'+size+'.png',import.meta.url),PNG.sync.write(png));
}
