import assert from 'node:assert/strict'
import { mkdir, writeFile } from 'node:fs/promises'
import { chromium } from 'playwright-core'
import { preview } from 'vite'

const full = process.argv.includes('--full')
const server=await preview({configFile:false,root:process.cwd(),preview:{host:'127.0.0.1',port:0,open:false},build:{outDir:'dist'}})
const url='http://127.0.0.1:'+server.httpServer.address().port+'/arcade/rift-rush/'
const path='artifacts/'+(full?'full':'smoke')
await mkdir(path,{recursive:true})
const errors=[], report={errors}
let browser
try {
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  async function create(width,height,touch=false){
    const p=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch,deviceScaleFactor:1})
    p.on('pageerror',err=>errors.push(err.message))
    p.on('console',m=>{ if(m.type()==='error')errors.push(m.text()) })
    p.on('response',r=>{if(r.status()>=400)errors.push([r.status(),r.url()])})
    p.on('request',r=>{if(!r.url().startsWith(url)&&r.url().startsWith('http'))errors.push('Unexpected request: '+r.url())})
    // Audio elements are streamed off-DOM. Observe actual playback events,
    // never substitute a player or skip decoding.
    await p.addInitScript(()=>{
      window.played=[]
      const AudioElement=window.Audio
      window.Audio=class extends AudioElement {
        constructor(...args) {
          super(...args)
          this.addEventListener('playing',()=>window.played.push(this.currentSrc.split('/').at(-1)))
        }
      }
    })
    p.setDefaultTimeout(11000)
    await p.goto(url)
    await p.waitForSelector('h1')
    await p.evaluate(()=>document.fonts.ready)
    return p
  }
  const action=(p,a,v)=>p.locator('[data-action="'+a+'"]'+(v===undefined?'':'[data-value="'+v+'"]')).first()
  const shot=async(p,name)=>{
    await p.waitForTimeout(300)
    await p.screenshot({path:path+'/'+name+'.png'})
  }
  const page=await create(full?800:1366,full?450:768)
  const click=(a,v)=>action(page,a,v).click()
  const key=k=>page.keyboard.press(k)
  const isDialog=async title=>{
    await page.locator('dialog[open] h2',{hasText:title}).waitFor()
  }
  report.load=await page.evaluate(()=>({navigationMs:performance.getEntriesByType('navigation')[0].duration,
    heapMiB:performance.memory?.usedJSHeapSize/1048576, webgl2:!!document.querySelector('canvas').getContext('webgl2')}))
  assert.ok(report.load.webgl2)
  assert.match(await page.getAttribute('meta[name=robots]','content'),/noindex/)
  if(full) {
    await click('start')
    assert.equal(await page.textContent('#routeName'),'Prisma')
    await key('F3')
    const limit=Date.now()+240000
    report.frames=[]
    while(Date.now()<limit && !await page.locator('dialog').isVisible()) {
      await page.waitForTimeout(5000)
      const sample=await page.locator('#debug').textContent()
      assert.doesNotMatch(sample,/NaN|Infinity/)
      report.frames.push(sample.split('\n').slice(0,3))
      console.log(report.frames.at(-1))
      if(report.frames.length%4===0)await shot(page,'run-'+report.frames.length)
    }
    await isDialog('Ziel')
    assert.deepEqual([...new Set((await page.evaluate(()=>window.played)).map(s=>s.split('-')[0]))].slice(0,2),['photon','solar'])
    report.time=await page.locator('.final-time').innerText()
    await shot(page,'finish')
    await click('replay')
    await page.waitForFunction(()=>document.querySelector('#routeName').textContent.includes('Replay'))
    await shot(page,'replay')
    await key('Escape')
    await isDialog('Ziel')
    await click('home')
    await page.reload()
    await page.locator('.best').waitFor()
    await click('mode')
    await click('select-mode','ghost')
    await click('start')
    await page.keyboard.down('Shift')
    await page.waitForTimeout(1300)
    await page.keyboard.up('Shift')
    await shot(page,'ghost')
    await key('Escape')
    await isDialog('Pause')
  } else {
    await shot(page,'menu')
    await click('radio')
    await isDialog('Soundtrack')
    for (const id of ['photon','solar','amethyst','horizon','eclipse']) {
      await click('song',id)
      await page.waitForFunction(id=>window.played.at(-1)?.startsWith(id+'-'),id)
    }
    await click('song','mix')
    await page.waitForFunction(()=>window.played.at(-1)?.startsWith('photon-'))
    report.audio=await page.evaluate(()=>window.played)
    await shot(page,'radio')
    await key('Escape')
    await click('map')
    await shot(page,'prisma-map')
    await page.locator('.preview .primary').click()
    await click('start')
    await page.waitForFunction(()=>document.querySelector('#dimension')?.textContent==='Neon Abyss')
    await key('m')
    await page.waitForFunction(()=>window.played.at(-1)?.startsWith('solar-'))
    await page.waitForFunction(()=>document.querySelector('#notice')?.textContent.startsWith('Portal 1'))
    await shot(page,'portal')
    await page.waitForFunction(()=>document.querySelector('#dimension')?.textContent==='Solar Rift')
    await page.waitForTimeout(2400)
    await shot(page,'solar')
    await key('Escape');await click('home')
    await click('mode');await click('select-mode','practice')
    for(const [idx,realm] of [[3,'Amethyst'],[7,'Neon Abyss']]) {
      await page.locator('[data-action=train]').nth(idx).click()
      await page.waitForFunction(name=>document.querySelector('#dimension')?.textContent===name,realm)
      await page.waitForTimeout(2400)
      await shot(page,'portal-'+idx)
      await key('Escape')
      if(idx===3)await click('section')
      else await click('home')
    }
    await click('mode');await click('select-mode','time')
    await click('help');await isDialog('Steuerung');await key('Escape')
    await click('log');await isDialog('Version');await key('Escape')
    await click('sound'); await click('sound')
    await click('settings')
    await page.selectOption('[data-prop=quality]','auto')
    await page.locator('[data-prop=comfort]').click()
    await key('Escape')
    await click('garage')
    for(let i=8;i>=0;i--)await click('skin',i)
    await page.selectOption('[data-prop=trail]','#e143ff')
    await shot(page,'garage')
    await page.locator('.preview .primary').click()
    await click('map')
    await click('route',1)
    await shot(page,'map')
    await page.locator('.preview .primary').click()
    await click('mode')
    assert.ok(await action(page,'select-mode','ghost').isDisabled())
    await click('select-mode','practice')
    await page.locator('[data-action=train]').nth(1).click()
    await page.waitForFunction(()=>document.getElementById('routeName')?.textContent==='Helix')
    await shot(page,'tunnel')
    await page.keyboard.down('ArrowLeft')
    await key('Space')
    await page.waitForTimeout(350)
    await page.keyboard.up('ArrowLeft')
    await shot(page,'wall')
    await key('Escape');await isDialog('Pause')
    const split=await page.textContent('#timer')
    await shot(page,'pause')
    assert.equal(await page.textContent('#timer'),split)
    await click('resume')
    for(let i=0;i<5;i++) await key('c')
    await key('r')
    await page.waitForFunction(()=>Number(document.querySelector('#kmh').textContent)>50)
    await key('Escape');await isDialog('Pause');await click('home')
    for(const [index,mode] of [[2,'zen'],[0,'arcade'],[0,'time']]){
      await click('map');await click('route',index);await page.locator('.preview .primary').click()
      await click('mode');await click('select-mode',mode)
      await click('start')
      await page.keyboard.down('Shift')
      await page.waitForFunction(()=>!document.querySelector('#energy').style.width.startsWith('100'))
      await page.keyboard.up('Shift')
      await shot(page,mode)
      await key('Escape');await isDialog('Pause');await click('home')
    }
    await click('start');await key('F3');await key('b')
    await page.waitForFunction(()=>document.getElementById('debug').textContent.includes('Bot aktiv'))
    await key('5');await key('v');await key('t');await key('g')
    await shot(page,'diagnostics')
    report.debug=await page.textContent('#debug')
    await page.close()
    const mobile=await create(844,390,true)
    await shot(mobile,'landscape')
    await action(mobile,'start').tap()
    await mobile.locator('.control').first().waitFor()
    await action(mobile,'jump').tap()
    await mobile.getByText('Sprung',{exact:true}).waitFor()
    await action(mobile,'left').tap()
    await shot(mobile,'touch')
    await action(mobile,'pause').tap()
    await action(mobile,'home').tap()
    await mobile.setViewportSize({width:390,height:844})
    await shot(mobile,'portrait')
    await action(mobile,'start').tap()
    await shot(mobile,'touch-portrait')
    await action(mobile,'pause').tap()
    await action(mobile,'home').tap()
    assert.equal(await mobile.evaluate(()=>document.documentElement.scrollWidth),390)
  }
  assert.deepEqual(errors,[])
  console.log('Chrome passed', report)
} finally {
  await writeFile(path+'/report.json',JSON.stringify(report,null,2))
  await browser?.close()
  await server.close()
}
