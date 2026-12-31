import { readFile, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'

const root=fileURLToPath(new URL('../',import.meta.url))
const build=join(root,'dist/arcade/rift-rush')
const snapshot=join(root,'release/mega-chip/games/rift-rush')

async function files(dir) {
  const result=[]
  for(const entry of await readdir(dir,{withFileTypes:true})) {
    if(entry.isDirectory()) {
      for(const child of await files(join(dir,entry.name)))result.push(join(entry.name,child))
    } else {
      assert.ok(entry.isFile(),entry.name)
      result.push(entry.name)
    }
  }
  return result.sort()
}

const names=await files(build)
assert.ok(names.includes('index.html')&&names.includes('THIRD_PARTY_NOTICES.txt'))
for(const song of ['photon','solar','amethyst','horizon','eclipse']){
  const asset=names.find(file=>file.startsWith('assets/'+song+'-')&&file.endsWith('.mp3'))
  assert.ok(asset,'Fehlender Soundtrack '+song)
  const source=await readFile(join(root,'arcade/rift-rush/src/sound',song+'.mp3'))
  assert.ok(source.equals(await readFile(join(build,asset))),'Abweichender Track '+song)
}
assert.deepEqual(await files(snapshot),names,'Abweichende Dateien im Release')
for(const name of names) {
  const actual=await readFile(join(snapshot,name))
  assert.ok(actual.equals(await readFile(join(build,name))),'Abweichender Inhalt in '+name)
}
console.log(names.length+' Dateien im Release entsprechen dem Vite-Build.')
