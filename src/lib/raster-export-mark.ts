const utf8 = new TextEncoder();

// Canvas supplies a freshly encoded image. Splice metadata around the original
// bytes so OUT maps keep even their exact compressed image and alpha data.
function pngCopyright(mark: string) {
 const data = utf8.encode('Copyright\0\0\0\0\0' + mark);
 const chunk = new Uint8Array(12 + data.length);
 const view = new DataView(chunk.buffer);
 view.setUint32(0, data.length);
 chunk.set(utf8.encode('iTXt'), 4);
 chunk.set(data, 8);
 let crc = 0xffffffff;
 for (const byte of chunk.subarray(4, 8 + data.length)) {
  crc ^= byte;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
 }
 view.setUint32(8 + data.length, crc ^ 0xffffffff);
 return chunk;
}

function jpegCopyright(mark: string) {
 const text = mark.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
 const xmp = utf8.encode('http://ns.adobe.com/xap/1.0/\0' +
  '<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">' +
  '<rdf:Description rdf:about="" xmlns:dc="http://purl.org/dc/elements/1.1/">' +
  '<dc:rights><rdf:Alt><rdf:li xml:lang="x-default">' + text +
  '</rdf:li></rdf:Alt></dc:rights></rdf:Description></rdf:RDF></x:xmpmeta>');
 if (xmp.length + 2 > 65535) throw Error('Žyma per ilga JPG metaduomenims.');
 const segment = new Uint8Array(4 + xmp.length);
 segment.set([0xff, 0xe1]);
 new DataView(segment.buffer).setUint16(2, xmp.length + 2);
 segment.set(xmp, 4);
 return segment;
}

export async function addRasterExportMark(image: Blob, mark: string): Promise<Blob> {
 const header = new Uint8Array(await image.slice(0, 16).arrayBuffer());
 if (image.type === 'image/png' && image.size >= 33 &&
  [137,80,78,71,13,10,26,10,0,0,0,13,73,72,68,82].every((byte,i) => header[i] === byte)) {
  // PNG requires IHDR first. Leave all later chunks, including IDAT, intact.
  return new Blob([image.slice(0,33), pngCopyright(mark), image.slice(33)], {type:image.type});
 }
 if (image.type === 'image/jpeg' && header[0] === 0xff && header[1] === 0xd8) {
  // Preserve a leading JFIF APP0 immediately after the start of image.
  let offset = 2;
  if (header[2] === 0xff && header[3] === 0xe0) {
   const length = (header[4] << 8) | header[5];
   if (length < 2 || 4 + length > image.size) throw Error('Netinkama JPG antraštė.');
   offset = 4 + length;
  }
  return new Blob([image.slice(0,offset), jpegCopyright(mark), image.slice(offset)], {type:image.type});
 }
 throw Error('Nepavyko įrašyti žymos į vaizdo failą.');
}
