// Portable local playtest. Keep the smaller relative-URL build for the Arcade.
import { build } from 'vite'
import { mkdir,readFile,writeFile } from 'node:fs/promises'
import assert from 'node:assert/strict'

const root='arcade/rift-rush'
const result=await build({root,base:'./',configFile:false,publicDir:false,
  build:{write:false,assetsInlineLimit:4*1024*1024,modulePreload:false,
    rollupOptions:{output:{inlineDynamicImports:true}}}})
const scripts=result.output.filter(a=>a.type==='chunk')
assert.equal(scripts.length,1)
const css=result.output.find(a=>a.fileName.endsWith('.css')).source
const notices=await readFile(root+'/public/THIRD_PARTY_NOTICES.txt','utf8')
const source=result.output.find(a=>a.fileName==='index.html').source
const js=scripts[0].code.replace(/<\/script/gi,'<\\/script')
const html=source.replace(/<script type="module"[^>]+><\/script>/,()=>'<script type="module">'+js+'</script>')
  .replace(/<link rel="stylesheet"[^>]*>/,()=>'<style>'+css+'</style>')
  .replace('</body>',()=>'<!--\n'+notices.replaceAll('--','—')+'\n-->\n</body>')
assert.ok(html.includes('data:audio/mpeg') && html.includes('data:font/woff2'))
await mkdir('artifacts',{recursive:true})
await writeFile('artifacts/Rift-Rush.html',html)
console.log('Offline-Datei: artifacts/Rift-Rush.html ('+Buffer.byteLength(html)+' Bytes)')
