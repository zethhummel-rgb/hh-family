import {build} from 'vite';
import react from '@vitejs/plugin-react';
import {copyFile, mkdir, readFile} from 'node:fs/promises';
import {resolve, dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import assert from 'node:assert/strict';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../..');
const outDir = resolve(here, 'www');
const config = JSON.parse(await readFile(resolve(here, 'capacitor.config.json'), 'utf8'));
assert.equal(config.appId, 'ca.hhfamily.app');
assert.equal(config.appName, 'HH Family');
assert.equal(config.webDir, 'www');
assert.deepEqual(config.server, {iosScheme:'hhfamily'}, 'HH must launch its bundled screens.');
assert.equal(process.env.VITE_APP_ENV ?? 'production', 'production', 'HH Family requires production.');
assert(!process.env.VITE_SUPABASE_URL && !process.env.VITE_SUPABASE_PUBLISHABLE_KEY,
  'Remove backend overrides. The iPhone app uses the public live defaults in src/config.ts.');

// Build just the member app. Never inherit site environment files or copy dist into the app.
await build({
  root, base: './', configFile: false, publicDir: false, envFile: false, envPrefix: [],
  define: {'import.meta.env.VITE_APP_ENV': JSON.stringify('production'), __HH_BUNDLED_IOS__: 'true'},
  plugins: [react(), {
    name: 'hh-family-ios',
    transformIndexHtml: {
      order: 'pre',
      handler(html) {
        assert(html.includes('src="/src/main.tsx"'));
        return html.replace('src="/src/main.tsx"', 'src="/mobile/ios/main.ts"')
          .replace(/<title>[^<]*<\/title>/, '<title>HH Family</title>')
          .replace(/<link rel="manifest"[^>]+>/, '');
      }
    }
  }],
  build: {outDir, emptyOutDir: true, sourcemap: false}
});
for (const file of ['favicon.svg','icon.svg','icons/hh-180.png','icons/hh-apple-touch-v2.png','homepage/screens/home.webp']) {
  const dest = resolve(outDir, file);
  await mkdir(dirname(dest), {recursive:true});
  await copyFile(resolve(root,'public',file), dest);
}
