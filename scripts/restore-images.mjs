// Restaura as imagens .jpg a partir dos arquivos .jpg.b64 (texto base64).
// As imagens vao para o GitHub como texto porque o upload e somente UTF-8;
// este script roda no inicio do build (Render/Docker/local) e recria os .jpg
// originais antes do vite build.
import { readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const imagesDir = join(dirname(fileURLToPath(import.meta.url)), '..', 'src', 'assets', 'images');

for (const name of readdirSync(imagesDir)) {
  if (!name.endsWith('.jpg.b64')) continue;
  const b64 = readFileSync(join(imagesDir, name), 'utf8').replace(/\s+/g, '');
  const target = join(imagesDir, name.slice(0, -'.b64'.length));
  writeFileSync(target, Buffer.from(b64, 'base64'));
  console.log(`[restore-images] ${name} -> ${name.slice(0, -'.b64'.length)}`);
}
