import { routes, dimensions, dimensionColors } from './worlds.js'
import './style.css'
import { Vector3 } from 'three'
import { createRace, courses, dimensionAt } from './race.js'
import { createView, cameras } from './view.js'
import { createAudio, soundtrack, trackFor } from './audio.js'
import { createRecorder, getRecord, saveRun, sampleGhost } from './records.js'
import { clock, home, hud, panel, preview, finish } from './ui.js'

const el = id => document.getElementById(id)
const canvas=el('scene'),ui=el('ui'), modal=el('modal')
const defaults = {camera:0, quality:'auto', skin:0, trail:'auto', music:.47, sfx:.68, song:'mix', route:5,
  muted:false, sensitivity:1, comfort:matchMedia('(prefers-reduced-motion: reduce)').matches}
const prefKey='rift-rush.eclipse.preferences.v1'
const settings={...defaults}
try {
  const values=JSON.parse(localStorage.getItem(prefKey))
  for(const name of Object.keys(defaults)) {
    if(typeof values?.[name]===typeof defaults[name]) settings[name]=values[name]
  }
} catch {}
if(!Number.isInteger(settings.skin)||settings.skin<0||settings.skin>8) settings.skin=0
if(!Number.isInteger(settings.camera)||!cameras[settings.camera]) settings.camera=0
if(!['auto','low','high'].includes(settings.quality))settings.quality='auto'
if(![.75,1,1.25].includes(settings.sensitivity))settings.sensitivity=1
if(!['auto','off','#94f6ff','#e143ff','#ffe982'].includes(settings.trail))settings.trail='auto'
if(!routes.includes(settings.route))settings.route=5
if(!soundtrack.some(t=>t.id===settings.song))settings.song='mix'
const opts={settings,route:settings.route,mode:'time',view:'menu',angle:0,tilt:.82,
  bot:false,modified:false,free:false,slow:false,collision:false,replay:false,opponents:[]}
let musicUntil=0
const sound=createAudio(song=>{
  if(settings.song==='mix')opts.mixTrack=song
  const label=el('nowPlaying')
  if(!label||settings.muted||!settings.music)return
  label.querySelector('span').textContent=song.title
  label.hidden=false
  musicUntil=time+3.4
})
function playSelected() {
  const mix=settings.song==='mix'
  sound.resume(mix&&opts.mixTrack || trackFor(opts.route,settings.song),mix)
}
function preferences() {
  sound.setVolume(settings.muted?0:settings.sfx,settings.muted?0:settings.music)
  try { localStorage.setItem(prefKey,JSON.stringify(settings)) } catch {}
}
preferences()
let renderer
try { renderer=createView(canvas) } catch(error) {
  el('loading').textContent='WebGL 2 konnte nicht starten. Aktiviere die Grafikbeschleunigung und lade das Spiel neu.'
  throw error
}
const keys=new Set(), pointers=new Map()
const fixed=1/120
let race=createRace(), paused=false, dialog='', recorder, data, rival, replayTime=0
let accumulator=0, noticeUntil=0, event=0, resultHTML='', dragging, practiceStart=0, jumpQueued=false
let stats=false,gamepadPause=false,confirmHeld=false,lastFrame=performance.now(),time=0
function accent(index,dimension=0) {
  document.documentElement.style.setProperty('--route',index===5?dimensionColors[dimension]:'#'+courses[index].color.toString(16).padStart(6,'0'))
}
function clearInput() { keys.clear(); pointers.clear(); dragging=null; jumpQueued=false }
function closeDialog() {
  if(modal.open) modal.close()
  dialog=''
  modal.innerHTML=''
  clearInput()
}
function openDialog(id) {
  dialog=id
  modal.dataset.dialog=id
  modal.innerHTML=id==='finish'?resultHTML:panel(id,opts)
  if(!modal.open) modal.showModal()
  if(id==='finish'||id==='pause') modal.querySelector('.primary').focus()
  modal.scrollTop=0
}
function menu() {
  closeDialog()
  paused=false
  sound.pause()
  opts.replay=opts.free=opts.bot=opts.slow=opts.collision=opts.modified=false
  opts.opponents=[]
  opts.view='menu'
  race=createRace(opts.route)
  accent(opts.route)
  ui.dataset.view='menu'
  ui.innerHTML=home(opts)
  el('speedfx').hidden=true
}
function showPreview(id) {
  opts.view=id
  ui.dataset.view=id
  ui.innerHTML=preview(opts)
  accent(opts.route)
}
function start(restart=false) {
  closeDialog()
  if(!restart) practiceStart=0
  race=createRace(opts.route,opts.mode)
  if(opts.mode==='practice' && practiceStart) race.teleport(opts.route,practiceStart)
  opts.view='race'
  opts.bot=opts.collision=opts.free=opts.slow=opts.modified=opts.replay=false
  opts.opponents=opts.mode==='arcade'?[0,1,2].map((n)=>{
    const opponent=createRace(opts.route)
    opponent.teleport(opts.route,6+n*4)
    opponent.state.speed=12
    opponent.state.x=[-4.3,4.3,0][n]
    return opponent
  }):[]
  rival=opts.mode==='ghost'?getRecord(opts.route)?.data:null
  recorder=createRecorder()
  recorder.record(race.state)
  event=noticeUntil=accumulator=0
  paused=false
  ui.dataset.view='race'
  ui.innerHTML=hud(opts)
  playSelected()
  lastFrame=performance.now()
  updateHUD(race.state)
  notice(opts.mode==='zen'?'Los!':courses[opts.route].name+'  /  '+(opts.mode==='practice'?'Training':'Los!'),1.3)
}
function pause() {
  if(opts.view!=='race'||paused||race.state.finished)return
  clearInput()
  paused=true
  sound.pause()
  openDialog('pause')
}
function resume() {
  closeDialog()
  paused=false
  lastFrame=performance.now()
  sound.resume()
}
function back() {
  if(dialog==='radio'){
    sound.pause()
    if(paused)openDialog('pause')
    else menu()
    return
  }
  if(dialog==='finish') menu()
  else if(dialog==='pause') resume()
  else if(dialog && paused) openDialog('pause')
  else if(dialog) closeDialog()
  else if(opts.replay) stopReplay()
  else if(opts.view==='race') pause()
  else if(opts.view!=='menu') { preferences();menu() }
}
function toggleFull() {
  if(!document.fullscreenEnabled) {
    if(!document.documentElement.webkitRequestFullscreen) {
      openDialog('help')
      modal.querySelector('h2').textContent='Vollbild'
      modal.querySelectorAll('.pair,p').forEach(item=>item.remove())
      modal.insertAdjacentHTML('beforeend','<p>Dieser Browser unterstützt kein Vollbild. Öffne das Spiel im Querformat für mehr Platz.</p>')
      return
    }
    document.documentElement.webkitRequestFullscreen()
    return
  }
  const request = document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.()
  request?.catch(()=>notice('Vollbild nicht verfügbar'))
}
function act(action,value) {
  switch(action) {
    case 'back':back();break
    case 'start':opts.mode==='practice'?openDialog('section'):start();break
    case 'restart':start(true);break
    case 'home':menu();break
    case 'pause':opts.replay?stopReplay():pause();break
    case 'resume':resume();break
    case 'sound':
      settings.muted=!settings.muted
      preferences()
      ui.innerHTML=home(opts); break
    case 'fullscreen':toggleFull();break
    case 'settings':case 'mode':case 'section':case 'help':case 'log':case 'radio':openDialog(action);break
    case 'song':
      opts.mixTrack=null
      settings.song=value
      settings.muted=false
      if(!settings.music)settings.music=defaults.music
      preferences()
      playSelected()
      modal.innerHTML=panel('radio',opts)
      modal.querySelector('.active').focus({preventScroll:true})
      break
    case 'select-mode':
      opts.mode=value
      closeDialog()
      menu()
      if(value==='practice') openDialog('section')
      break
    case 'train':practiceStart=Number(value);start(true);break
    case 'map':case 'garage':showPreview(action);break
    case 'route':
      if((opts.route===5)!==(Number(value)===5))opts.mixTrack=null
      opts.route=settings.route=Number(value)
      if(!getRecord(opts.route)?.data && opts.mode==='ghost') opts.mode='time'
      if(!getRecord(opts.route)?.medal && settings.trail==='#ffe982') settings.trail='auto'
      race=createRace(opts.route)
      showPreview('map')
      break
    case 'skin': settings.skin=Number(value);preferences();showPreview('garage');break
    case 'replay':
      closeDialog()
      opts.replay=true
      paused=false
      replayTime=0
      ui.innerHTML=hud(opts)
      break
  }
}
document.addEventListener('click',e=>{
  const action=e.target.closest('button[data-action]')
  if(action) act(action.dataset.action,action.dataset.value)
})
document.addEventListener('input',e=>{
  const key=e.target.dataset.prop
  if(!Object.hasOwn(defaults,key)) return
  const value=e.target.value
  settings[key]=e.target.type==='checkbox'?e.target.checked:typeof defaults[key]==='number'?Number(value):value
  if(key==='sfx'||key==='music') settings.muted=false
  preferences()
  if(!paused && opts.view==='menu') ui.innerHTML=home(opts)
})
modal.addEventListener('cancel',e=>{ e.preventDefault();back() })
document.addEventListener('fullscreenchange',()=>{
  if(opts.view==='menu') ui.innerHTML=home(opts)
  if(!document.fullscreenElement) pause()
})
function notice(text,duration=1.1) {
  if(!el('notice')) return
  el('notice').textContent=text
  noticeUntil=time+duration
}
function toggleDebug(key) {
  if(key==='F3') {stats=!stats;el('debug').hidden=!stats; return}
  if(!stats||opts.view!=='race'||dialog||opts.replay)return
  if(key==='KeyB') opts.bot=!opts.bot
  else if(key==='KeyV') opts.collision=!opts.collision
  else if(key==='KeyG') opts.free=!opts.free
  else if(key==='KeyT') opts.slow=!opts.slow
  else if(/^Digit[0-8]$/.test(key) && +key[5]<=courses[opts.route].checkpoints.length) race.teleport(opts.route,[0,...courses[opts.route].checkpoints][+key[5]])
  else return
  opts.modified=true
}
addEventListener('keydown',e=>{
  if(e.ctrlKey||e.altKey||e.metaKey) return
  const k=e.code
  if(dialog) {
    if(k==='KeyR' && ['pause','finish'].includes(dialog)) start(true)
    return
  }
  if(['Space','ArrowLeft','ArrowRight','F3'].includes(k))e.preventDefault()
  if(e.repeat) return
  keys.add(k)
  if(k==='Escape'){ e.preventDefault();back() }
  else if(k==='KeyF')toggleFull()
  else if(k==='KeyR'&&opts.view==='race')start(true)
  else if(k==='KeyM'&&opts.view==='race'&&!opts.replay) sound.next()
  else if(k==='KeyC'&&opts.view==='race') {
    settings.camera=(settings.camera+1)%cameras.length
    preferences();notice(cameras[settings.camera])
  } else if(k==='Space'&&opts.view==='race')jumpQueued=true
  else if(k==='Enter'&&opts.view==='menu'&&!e.target.closest('button'))start()
  else toggleDebug(k)
})
addEventListener('keyup',e=>keys.delete(e.code))
addEventListener('blur',()=>{clearInput();pause()})
document.addEventListener('visibilitychange',()=>{
  if(document.hidden){clearInput();pause();if(dialog==='radio')sound.pause()}
})
document.addEventListener('pointerdown',e=>{
  const control=e.target.closest('.control')
  if(control){
    control.setPointerCapture(e.pointerId)
    pointers.set(e.pointerId,control.dataset.action)
    if(control.dataset.action==='jump') jumpQueued=true
  }else if(e.target===canvas && (opts.free||['map','garage'].includes(opts.view))) {
    canvas.setPointerCapture(e.pointerId)
    dragging=[e.clientX,e.clientY]
  }
})
addEventListener('pointermove',e=>{
  if(!dragging)return
  opts.angle+=(e.clientX-dragging[0])*.012
  opts.tilt=Math.max(.08,Math.min(1.55,opts.tilt+(e.clientY-dragging[1])*.007))
  dragging=[e.clientX,e.clientY]
})
for(const type of ['pointerup','pointercancel','lostpointercapture'])addEventListener(type,e=>{
  pointers.delete(e.pointerId)
  dragging=null
})
function input() {
  const pad=Array.from(navigator.getGamepads?.()||[]).find(g=>g?.connected)
  const press=n=>!!pad?.buttons[n]?.pressed
  const confirm=press(0)
  if(press(9)&&!gamepadPause) {
    if(opts.view==='menu'&&!dialog)start()
    else back()
  }
  if(confirm&&!confirmHeld && (dialog==='pause'||dialog==='finish')) act(dialog==='pause'?'resume':'restart')
  else if(confirm&&!confirmHeld && opts.view==='menu'&&!dialog)start()
  gamepadPause=press(9);confirmHeld=confirm
  const touches=Array.from(pointers.values())
  const left=keys.has('KeyA')||keys.has('ArrowLeft')||touches.includes('left')||press(14)
  const right=keys.has('KeyD')||keys.has('ArrowRight')||touches.includes('right')||press(15)
  const stick=pad?.axes[0]||0
  return {
    steer:(+right- +left+(Math.abs(stick)>.15?stick:0))*settings.sensitivity,
    jump:keys.has('Space')||touches.includes('jump')||confirm,
    boost:keys.has('ShiftLeft')||keys.has('ShiftRight')||touches.includes('boost')||press(7)
  }
}
function rank(s) {
  return 1+opts.opponents.filter(o=>o.state.finished||o.state.progress>s.progress).length
}
function racingLine(s) {
  if(s.index===5) {
    const distance=courses[5].portals[s.dimension]-s.s
    return distance<175?'Portal '+(s.dimension+1)+'  ·  '+Math.ceil(distance)+' m':''
  }
  const gate=courses[s.index].gate
  if(!gate || opts.replay || opts.mode==='zen')return ''
  const remaining=gate.s-s.s
  if(remaining<0||remaining>195)return ''
  const target=courses[gate.index]
  const error=s.x-gate.x
  const aligned=Math.abs(error)<1.5
  const direction=aligned?'':error>0?'← ':'→ '
  const jump=aligned && remaining<.65*s.speed && s.grounded
  return direction+target.name+'  ·  '+(jump?'Jetzt springen':Math.round(remaining)+' m')
}
function updateHUD(s) {
  accent(s.index,s.dimension)
  el('dimension').textContent=s.index===5?dimensions[s.dimension]:''
  if(time>musicUntil)el('nowPlaying').hidden=true
  const zen=opts.mode==='zen'
  el('routeName').textContent=(opts.replay?'Replay  /  ':'')+courses[s.index].name
  el('timer').textContent=clock(s.time)
  el('kmh').textContent=Math.round(s.speed*3.6)
  el('energy').style.width=s.boost*100+'%'
  el('marker').style.width=s.progress*100+'%'
  el('distance').textContent=Math.floor(s.progress*100)+' %'
  el('resultLine').textContent=zen||opts.replay?'':(opts.mode==='arcade'?rank(s)+' / 4   ·   ':'')+
    s.score.toLocaleString('de-DE')+' Pkt.  ×'+s.combo
  el('speedfx').hidden=!s.boosting || settings.comfort
  if(event!==s.eventId && !opts.replay) {
    event=s.eventId
    notice(s.event+(s.eventType==='checkpoint'&&!zen?'  ·  '+clock(s.splits.at(-1)):''))
  }
  const guide=racingLine(s)
  if(guide||time>noticeUntil)el('notice').textContent=guide
  el('notice').style.color=guide?(s.index===5?dimensionColors[s.dimension+1]:'#'+courses[courses[s.index].gate.index].color.toString(16)):''
}
function finishRun(s) {
  paused=true
  data=recorder.finish()
  const scored=!opts.modified && ['time','arcade','ghost'].includes(opts.mode)
  const rec=scored?saveRun(opts.route,s.time,s.score,data):null
  resultHTML=finish(s,opts,rec,rank(s),Boolean(data))
  openDialog('finish')
}
function stopReplay() {
  opts.replay=false
  paused=true
  updateHUD(race.state)
  openDialog('finish')
}
function replayFrame(dt) {
  replayTime+=dt
  const pose=sampleGhost(data,replayTime)
  if(!pose){stopReplay();return race.state}
  return {...race.state,...pose,time:replayTime,right:new Vector3().crossVectors(pose.forward,pose.up),
    lateralSpeed:0,tunnel:courses[pose.index].frame(pose.s).tunnel,dimension:dimensionAt(courses[pose.index],pose.s)}
}
function advance(dt,controls) {
  accumulator+=dt*(opts.slow?.25:1)
  const s=race.state
  while(accumulator>=fixed && !s.finished) {
    const command=opts.bot?race.bot():controls
    if(jumpQueued && !opts.bot)command.jump=true
    jumpQueued=false
    race.step(fixed,command)
    recorder.record(s)
    opts.opponents.forEach((op,n)=>{
      const cmd=op.bot(false)
      if(n===0)cmd.boost=false
      if(n===1)cmd.boost&&=op.state.s%800<355
      if(!op.state.tunnel)cmd.steer+=Math.sin(op.state.s*.016+n*2.09)*.59
      op.step(fixed,cmd)
    })
    accumulator-=fixed
  }
  sound.update(s,dt)
  updateHUD(s)
  if(s.finished)finishRun(s)
}
function animate(now) {
  const dt=Math.max(.001,Math.min(.2,(now-lastFrame)/1000))
  lastFrame=now
  time+=dt
  const controls=input()
  let s=race.state
  if(opts.replay) {
    s=replayFrame(dt)
    updateHUD(s)
  } else if(opts.view==='race'&&!paused) advance(dt,controls)
  const ghost=opts.view==='race'&&!opts.replay&&rival?sampleGhost(rival,s.time):null
  if(opts.mode==='ghost' && opts.view==='race' && !opts.replay) {
    const gap=s.progress-(ghost?.progress??1)
    el('distance').textContent=ghost?(gap<0?'Rückstand ':'Vorsprung ')+Math.abs(gap*100).toFixed(1)+' %':'Geist im Ziel'
    el('rival').style.left=((ghost?.progress??1)*100)+'%'
  }
  const d=renderer.render(s,opts,dt,time,sound.getBeat(),ghost)
  if(stats) el('debug').textContent=`${d.fps} FPS  ${d.ms} ms  DPR ${d.scale.toFixed(2)}
${d.calls} Draw Calls  ${d.triangles} Dreiecke
${courses[s.index].name}  s ${s.s.toFixed(1)}  x ${s.x.toFixed(2)}  h ${s.height.toFixed(2)}
${s.grounded?'Kontakt':'Flug'}  ${s.tunnel?'Tunnel':''}  ${opts.bot?'Bot aktiv':''}
B Bot · T Zeitlupe · V Kollision
G Orbitkamera · 0–${courses[opts.route].checkpoints.length} Checkpoint`
  requestAnimationFrame(animate)
}
canvas.addEventListener('webglcontextlost',e=>{
  e.preventDefault(); pause()
  el('loading').hidden=false
  el('loading').textContent='Grafikverbindung unterbrochen'
})
canvas.addEventListener('webglcontextrestored',()=>{ el('loading').hidden=true })
menu()
el('loading').hidden=true
requestAnimationFrame(animate)
