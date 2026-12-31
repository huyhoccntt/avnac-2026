// Uncompressed ZIP, for local browser exports.
export function zipStore(files: {name:string; data:Uint8Array}[]): ArrayBuffer {
  const enc=new TextEncoder(), entries=files.map(f=>({...f, nameBytes:enc.encode(f.name)}));
  let offset=0;
  const locals:Uint8Array[] = [], central:Uint8Array[] = [];
  function crc(data:Uint8Array) {
    let c=0xffffffff;
    for(const b of data){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}
    return (c^0xffffffff)>>>0;
  }
  for(const e of entries){
    const sum=crc(e.data), local=new Uint8Array(30+e.nameBytes.length+e.data.length), l=new DataView(local.buffer);
    l.setUint32(0,0x04034b50,true);l.setUint16(4,20,true);l.setUint16(6,0x800,true);
    l.setUint32(14,sum,true);l.setUint32(18,e.data.length,true);l.setUint32(22,e.data.length,true);
    l.setUint16(26,e.nameBytes.length,true);local.set(e.nameBytes,30);local.set(e.data,30+e.nameBytes.length);
    const cd=new Uint8Array(46+e.nameBytes.length), d=new DataView(cd.buffer);
    d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);d.setUint16(6,20,true);d.setUint16(8,0x800,true);
    d.setUint32(16,sum,true);d.setUint32(20,e.data.length,true);d.setUint32(24,e.data.length,true);
    d.setUint16(28,e.nameBytes.length,true);d.setUint32(42,offset,true);cd.set(e.nameBytes,46);
    locals.push(local);central.push(cd);offset+=local.length;
  }
  const centralSize=central.reduce((n,b)=>n+b.length,0), end=new Uint8Array(22), d=new DataView(end.buffer);
  d.setUint32(0,0x06054b50,true);d.setUint16(8,entries.length,true);d.setUint16(10,entries.length,true);
  d.setUint32(12,centralSize,true);d.setUint32(16,offset,true);
  const result=new Uint8Array(offset+centralSize+22);let pos=0;
  for(const b of [...locals,...central,end]){result.set(b,pos);pos+=b.length;}
  return result.buffer;
}
