/* This Source Code Form is subject to the terms of the Mozilla Public
 * License, v. 2.0. If a copy of the MPL was not distributed with this
 * file, You can obtain one at https://mozilla.org/MPL/2.0/. */

/**
 * Writes the offline worker of a build (#993): the list of files to keep (`src/offline/precache-list.ts`), the build
 * id into index.html, and `sw.js` (`src/offline/sw.ts` bundled on its own with that list in front). Runs last, on the
 * files as they are deployed, so the id changes whenever any of them does. Builds only: the dev server has no worker.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { build, type Plugin } from 'vite';
import { BUILD_META, ICON_FONT_CSS_HOST, OFFLINE_ENABLED, type OfflineManifest } from '../src/offline/config';
import { precacheList } from '../src/offline/precache-list';

async function bundleWorker(viewerDir: string): Promise<string> {
  const result = await build({
    configFile: false,
    root: viewerDir,
    publicDir: false,
    logLevel: 'warn',
    build: { write: false, target: 'es2022', lib: { entry: path.join(viewerDir, 'src/offline/sw.ts'), formats: ['iife'], name: 'ifcsheetOffline', fileName: 'sw' } },
  });
  const output = Array.isArray(result) ? result[0] : result;
  if (!('output' in output) || output.output.length !== 1 || output.output[0].type !== 'chunk') throw new Error('[offline-worker] the worker must be one script');
  return output.output[0].code;
}

export function offlineWorker(viewerDir: string): Plugin {
  let outDir = 'dist';
  let hashedPrefix = '/assets/';
  const staticImports = new Map<string, readonly string[]>();
  return {
    name: 'ifcsheet:offline-worker',
    apply: 'build',
    configResolved(config) {
      outDir = path.resolve(config.root, config.build.outDir);
      hashedPrefix = `/${config.build.assetsDir}/`;
    },
    writeBundle(_options, bundle) {
      for (const [file, item] of Object.entries(bundle)) if (item.type === 'chunk') staticImports.set(file, item.imports);
    },
    closeBundle: {
      order: 'post',
      sequential: true,
      async handler() {
        const page = path.join(outDir, 'index.html');
        // No chunk: this build failed before it wrote anything, and what is in the folder is an older one.
        if (staticImports.size === 0 || !fs.existsSync(page)) return;
        const worker = await bundleWorker(viewerDir);
        if (!OFFLINE_ENABLED) {
          fs.writeFileSync(path.join(outDir, 'sw.js'), `self.__OFFLINE__=null;\n${worker}`);
          return;
        }
        const all = fs.readdirSync(outDir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
          .map((e) => path.relative(outDir, path.join(e.parentPath, e.name)).split(path.sep).join('/'));
        const kept = precacheList(all, staticImports);
        const html = fs.readFileSync(page, 'utf8');
        const hash = crypto.createHash('sha256').update(html);
        let bytes = Buffer.byteLength(html);
        let download = zlib.gzipSync(html).length;
        for (const file of kept) {
          const content = fs.readFileSync(path.join(outDir, file));
          hash.update(file).update(content);
          bytes += content.length;
          download += zlib.gzipSync(content).length;
        }
        const id = hash.digest('hex').slice(0, 16);
        fs.writeFileSync(page, html.replace('</head>', `  <meta name="${BUILD_META}" content="${id}" data-bytes="${bytes}" data-download="${download}">\n</head>`));
        const font = new RegExp(`href="(${ICON_FONT_CSS_HOST}/[^"]+)"`).exec(html)?.[1].replaceAll('&amp;', '&') ?? null;
        const manifest: OfflineManifest = { build: id, files: kept.map((f) => `/${encodeURI(f)}`), hashedPrefix, iconFontCss: font };
        fs.writeFileSync(path.join(outDir, 'sw.js'), `self.__OFFLINE__=${JSON.stringify(manifest)};\n${worker}`);
        console.log(`[offline-worker] build ${id}: ${kept.length} files, ${(bytes / 1e6).toFixed(1)} MB kept, ${(download / 1e6).toFixed(1)} MB compressed; left out ${all.length - kept.length} files`);
      },
    },
  };
}
