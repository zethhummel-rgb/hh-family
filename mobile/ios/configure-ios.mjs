import {readFile, copyFile} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';

const target = 'ios/App/App';
const config = JSON.parse(await readFile(target + '/capacitor.config.json', 'utf8'));
assert.equal(config.appId, 'ca.hhfamily.app');
assert.equal(config.appName, 'HH Family');
assert.equal(config.loggingBehavior, 'none');
assert.deepEqual(config.server, {iosScheme:'hhfamily'});
assert.equal(await readFile(target + '/public/index.html','utf8'), await readFile('www/index.html','utf8'));
if (process.platform === 'darwin') {
  // Reuse the existing HH artwork at the resolution expected by the Xcode template.
  const icons = target + '/Assets.xcassets/AppIcon.appiconset';
  const {images} = JSON.parse(await readFile(icons + '/Contents.json','utf8'));
  const icon = images.find(i => i.size === '1024x1024');
  const exported = icons + '/' + icon.filename;
  execFileSync('xcrun', ['swift','icon.swift','../../public/icons/hh-512.png',exported]);
  const png = await readFile(exported);
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 1024);
  assert.equal(png[25], 2, 'App icon must be an RGB PNG without alpha');
  console.log('Verified 1024 x 1024 opaque HH app icon.');
  // The template fills the entire display with this square. Centre the mark well inside its safe area.
  const splash = target + '/Assets.xcassets/Splash.imageset/splash-2732x2732';
  execFileSync('sips',['-p','2732','2732','--padColor','F9FBF7','../../public/icons/hh-512.png','--out',splash+'.png']);
  for (const suffix of ['-1','-2']) {
    await copyFile(splash+'.png',splash+suffix+'.png');
  }
}
