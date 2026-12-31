import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { makePreview } from '../tools/arcade-preview.mjs'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'
import assert from 'node:assert/strict'

const folder=await makePreview(process.argv[2])
const server=await preview({configFile:false,root:process.cwd(),preview:{host:'127.0.0.1',port:0,open:false},build:{outDir:folder}})
const url='http://127.0.0.1:'+server.httpServer.address().port+'/mega-chip/'
let browser
try {
  browser=await chromium.launch({channel:'chrome',headless:true,args:['--enable-unsafe-swiftshader']})
  const page=await browser.newPage({viewport:{width:1280,height:720}})
  page.setDefaultTimeout(15000)
  const errors=[]
  page.on('pageerror',err=>errors.push(err.message))
  await page.route('**/*',route=>{
    const ref=route.request().url()
    return ref.startsWith(url)||ref.startsWith('file:')?route.continue():route.abort()
  })
  await page.goto(url)
  await page.waitForURL(/arcade\.html/)
  await page.waitForSelector('input[type=password]')
  assert.equal(await page.locator('iframe').count(),0)
  assert.equal(await page.getByText('Rift Rush',{exact:true}).count(),0)
  await page.screenshot({path:'artifacts/arcade-access.png'})
  console.log('Arcade password screen reached. No access attempt.')
  await page.goto(pathToFileURL(resolve('artifacts/Rift-Rush.html')).href)
  await page.waitForSelector('h1')
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(600)
  await page.screenshot({path:'artifacts/Rift-Rush.png'})
  await page.click('[data-action=start]')
  await page.waitForFunction(()=>Number(document.querySelector('#kmh')?.textContent)>115)
  await page.keyboard.press('Escape')
  await page.waitForSelector('dialog[open]')
  assert.deepEqual(errors,[])
  console.log('Offline file loads, runs and pauses.')
} finally {
  await browser?.close()
  await server.close()
}
