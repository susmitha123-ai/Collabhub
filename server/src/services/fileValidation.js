import path from 'node:path';
import { AppError } from '../middleware/errors.js';

const allowed = new Map([
  ['pdf', 'application/pdf'], ['jpg', 'image/jpeg'], ['png', 'image/png'],
  ['docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  ['csv', 'text/csv'], ['txt', 'text/plain']
]);

export function safeOriginalName(value) {
  const raw=String(value||'');
  if(raw.includes('/')||raw.includes('\\')) throw new AppError(400,'File name must not contain a path');
  const base = path.basename(raw).replace(/[\u0000-\u001f\u007f]/g, '').trim();
  if (!base || base.length > 255 || base === '.' || base === '..') throw new AppError(400, 'File name is invalid');
  return base;
}

export function inspectFile(buffer, originalName) {
  const name = safeOriginalName(originalName);
  const rawExtension = path.extname(name).slice(1).toLowerCase();
  const ext = rawExtension==='jpeg'?'jpg':rawExtension;
  if (!allowed.has(ext)) throw new AppError(400, 'Allowed files: PDF, JPG, PNG, DOCX, CSV, and TXT');
  if (!Buffer.isBuffer(buffer) || buffer.length === 0) throw new AppError(400, 'The uploaded file is empty');
  let contentType;
  if (ext === 'pdf' && buffer.subarray(0, 5).toString('ascii') === '%PDF-') contentType = allowed.get(ext);
  if (ext === 'jpg' && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer.at(-2) === 0xff && buffer.at(-1) === 0xd9) contentType = allowed.get(ext);
  if (ext === 'png' && buffer.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10])) && buffer.length >= 24 && buffer.toString('ascii',12,16)==='IHDR') contentType = allowed.get(ext);
  if (ext === 'docx' && buffer.subarray(0, 4).equals(Buffer.from([0x50,0x4b,0x03,0x04])) && buffer.includes(Buffer.from('[Content_Types].xml')) && buffer.includes(Buffer.from('word/document.xml'))) contentType = allowed.get(ext);
  if (ext === 'txt' || ext === 'csv') {
    const text = buffer.toString('utf8');
    const roundTrip = Buffer.from(text, 'utf8').equals(buffer);
    const clean = !text.includes('\u0000') && !/[\u0001-\u0008\u000b\u000c\u000e-\u001f]/.test(text);
    if (roundTrip && clean) contentType = allowed.get(ext);
  }
  if (!contentType) throw new AppError(400, 'The file contents do not match the selected file type');
  return { originalName: name, extension: ext, contentType, size: buffer.length };
}
