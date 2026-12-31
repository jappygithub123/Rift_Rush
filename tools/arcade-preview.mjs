// Work exclusively on a fresh, ignored copy. Never edit the website checkout.
import { readFile,writeFile,mkdir,mkdtemp,cp,lstat } from 'node:fs/promises'
import path from 'node:path'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'

const root=fileURLToPath(new URL('../',import.meta.url))
const build=path.join(root,'dist/arcade/rift-rush')
const gameID='rift-rush'
const read=p=>readFile(p,'utf8')
const json=async p=>JSON.parse(await read(p))

export async function makePreview(sourceDir) {
  if(!sourceDir)throw new Error('Bitte den Pfad zum bestehenden Mega-Chip-Verzeichnis angeben.')
  const source=path.resolve(sourceDir)
  const {version}=await json(path.join(root,'package.json'))
  const assets=path.join(source,'assets')
  const history=await json(path.join(assets,'game-history.json'))
  const mirror=await read(path.join(assets,'game-history.js'))
  const active=JSON.parse(mirror.replace(/^window\.MegaChipGameHistory\s*=\s*/,'').trim().replace(/;$/,''))
  // The runtime manifest can lead the JSON mirror by newly prepended games only.
  assert.ok(active.games.length>=history.games.length)
  assert.deepEqual({...active,games:active.games.slice(active.games.length-history.games.length)},history)
  assert.equal(new Set(active.games.map(g=>g.id)).size,active.games.length)
  const previous=active.games.find(g=>g.id===gameID)
  const library=await read(path.join(assets,'library-upgrade.js'))
  const marker='const CUSTOM_GAMES = {'
  const registration="'rift-rush': './games/rift-rush/'"
  assert.equal(library.split(marker).length,2,'Unbekannte Arcade-Version')
  assert.equal(library.includes(registration),!!previous,'Unvollständige Registrierung')
  assert.match(await read(path.join(build,'index.html')),/noindex,nofollow,noarchive/)
  const output=path.join(root,'.local')
  assert.ok(!output.startsWith(source+path.sep))
  await mkdir(output,{recursive:true})
  const temp=await mkdtemp(path.join(output,'arcade-preview-'))
  const folder=path.join(temp,'mega-chip')
  const date=new Intl.DateTimeFormat('de-DE',{dateStyle:'medium',timeZone:'Europe/Berlin'}).format(new Date())
  const entry={
    id:gameID,shortTitle:'Rift Rush',subtitle:'Zero Gravity',version,
    releaseOrder:10+Math.max(...active.games.map(g=>g.releaseOrder)),releaseLabel:date,
    genre:'Racing',tags:['Neu','Arcade','3D'],status:'ALPHA',accent:'#cdff36',
    description:'Rase in Neon Abyss durch drei Dimensionsportale. Spring an die Wand, lande kopfüber und jage auf vier Strecken in zwei Welten deine Bestzeit.',
    history:[{version,date,title:'Neon Abyss',changes:[
      'Prisma mit drei Dimensionswechseln, 360°-Tunneln und 12,5 % mehr Grundtempo.',
      'Vier neue Tracks und das Original aus Eclipse. Mit M wechselst du die Musik.',
      'Orbit, Helix und Dive bleiben mit ihren bisherigen Rekorden spielbar.'
    ],cue:'Das nächste Portal bringt dich an die Wand.'},...(previous?.history||[])]
  }
  const next=previous?.version===version?active:{...active,games:[entry,...active.games.filter(g=>g.id!==gameID)]}
  const exclude=new Set(['.git','node_modules','.env','.DS_Store'])
  const filter=async name=>name!==path.join(source,'games',gameID)&&!exclude.has(path.basename(name))&&!(await lstat(name)).isSymbolicLink()
  await cp(source,folder,{recursive:true,filter})
  await cp(build,path.join(folder,'games',gameID),{recursive:true,filter})
  const out=path.join(folder,'assets')
  const str=JSON.stringify(next,null,2)
  await writeFile(path.join(out,'game-history.json'),str+'\n')
  await writeFile(path.join(out,'game-history.js'),'window.MegaChipGameHistory = '+str+';\n')
  if(!previous)await writeFile(path.join(out,'library-upgrade.js'),library.replace(marker,marker+'\n    '+registration+','))
  for(const name of ['library-upgrade.js','klipp-upgrade.js']) {
    const file=path.join(out,name)
    const code=await read(file)
    const changed=code.replace(/for \(let route = 0; route < 3; route\+\+\) \{(?=\s+try \{\s+const value = JSON.parse\(localStorage.getItem\('rift-rush\.eclipse)/,
      'for (const route of [0, 1, 2, 5]) {')
    if(changed!==code)await writeFile(file,changed)
  }
  const arcade=await read(path.join(source,'arcade.html'))
  const scripts=/(assets\/(?:game-history|library-upgrade|klipp-upgrade)\.js\?v=)[^"]+/g
  assert.equal(arcade.match(scripts)?.length,3)
  if(previous?.version!==version)await writeFile(path.join(folder,'arcade.html'),arcade.replace(scripts,(_,prefix)=>prefix+active.build+'-alpha-rift-rush-'+version))
  assert.equal(await read(path.join(source,'index.html')),await read(path.join(folder,'index.html')))
  assert.deepEqual(next.games.filter(g=>g.id!==gameID),active.games.filter(g=>g.id!==gameID))
  console.log('Lokale Kopie mit '+next.games.length+' Spielen:',folder)
  return temp
}

if(path.resolve(process.argv[1])===fileURLToPath(import.meta.url))await makePreview(process.argv[2])
