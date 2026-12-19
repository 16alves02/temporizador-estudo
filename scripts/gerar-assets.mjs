import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
mkdirSync('public', { recursive: true });
for (const nome of ['screenshot-desktop.png', 'screenshot-desktop-en.png', 'screenshot-mobile.png']) {
  const b64 = readFileSync(`assets-b64/${nome}.b64`, 'utf8');
  const buf = Buffer.from(b64, 'base64');
  if (buf.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a') throw new Error(`PNG inválido: ${nome}`);
  writeFileSync(`public/${nome}`, buf);
}
