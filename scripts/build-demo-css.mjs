// Builds docs/assets/app.css for the online demo from the real app's styles
// (app/globals.css + tailwind.config.js), so the demo looks exactly like the POS.
// Run after changing the demo or the app's styles:  node scripts/build-demo-css.mjs
import fs from 'fs'
import os from 'os'
import path from 'path'
import { spawnSync } from 'child_process'

const root = process.cwd()
const fontFile = 'atkinson-hyperlegible-next-latin-wght-normal.woff2'
const fontSource = path.join(root, 'node_modules/@fontsource-variable/atkinson-hyperlegible-next/files', fontFile)

fs.mkdirSync(path.join(root, 'docs/assets'), { recursive: true })
fs.mkdirSync(path.join(root, 'docs/fonts'), { recursive: true })
fs.copyFileSync(fontSource, path.join(root, 'docs/fonts', fontFile))

// The app imports the font from node_modules; the demo serves its own copy.
const globals = fs
  .readFileSync(path.join(root, 'app/globals.css'), 'utf8')
  .replace(/^@import\s+'@fontsource-variable[^;]*;\s*/m, '')
const input = `@font-face {
  font-family: 'Atkinson Hyperlegible Next Variable';
  font-style: normal;
  font-display: swap;
  font-weight: 200 800;
  src: url('../fonts/${fontFile}') format('woff2-variations');
}
${globals}`

const inputPath = path.join(os.tmpdir(), 'greencross-demo-input.css')
fs.writeFileSync(inputPath, input)

const result = spawnSync(
  process.execPath,
  [
    path.join(root, 'node_modules/tailwindcss/lib/cli.js'),
    '-c', path.join(root, 'tailwind.config.js'),
    '-i', inputPath,
    '-o', path.join(root, 'docs/assets/app.css'),
    '--content', './docs/**/*.{html,js}',
    '--minify',
  ],
  { cwd: root, stdio: 'inherit' }
)
process.exit(result.status ?? 1)
