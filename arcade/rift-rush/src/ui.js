import { icon as i } from './icons.js'
import { courses } from './race.js'
import { cameras, materials } from './view.js'
import { getRecord, medalTimes } from './records.js'
import logo from './brand.svg'
import { version } from '../../../package.json'

export const modes = {
  time:['Zeitfahren','Schlage deine Bestzeit und hol dir Gold.'],
  practice:['Training','Übe einzelne Abschnitte ab jedem Checkpoint.'],
  ghost:['Ghost Race','Fahre gegen den Geist deiner Bestzeit.'],
  arcade:['Arcade Race','Überhole drei Rivalen und sammle Kombopunkte.'],
  zen:['Zen-Modus','Fahre ohne Zeitdruck mit magnetischen Seitenrändern.']
}

const descriptions = [
  'Weite Panoramakurven, lange Geraden und der Sprung durchs Nadelöhr.',
  '360°-Tunnel, Wandwechsel, Korkenzieher und ein Doppellooping.',
  'Steile Abfahrten, lange Flugphasen und der Flip auf die Unterseite von Orbit.'
]
export function clock(t) {
  const ms=Math.round(t*1000)
  return [Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')+'.'+String(ms%1000).padStart(3,'0')
}
const btn=(action,text,kind='secondary')=>`<button class="${kind}" data-action="${action}">${text}</button>`
const tool=(action,name,svg=action)=>`<button class="tool" data-action="${action}" aria-label="${name}" title="${name}">${i(svg)}</button>`
const row=(action,svg,title,value)=>btn(action,i(svg)+'<span>'+title+'</span><b>'+value+'</b>'+i('right'),'row')
export function home(opts) {
  const {route,mode,settings}=opts
  const best = getRecord(route)
  return `<div class="top">
    <div class="world">${i('planet')} Eclipse <span>Welt 01</span></div>
    <div class="tools">${tool('sound',settings.muted?'Ton an':'Ton aus',settings.muted?'muted':'sound')}
    ${tool('settings','Einstellungen')}${tool('fullscreen','Vollbild',document.fullscreenElement?'shrink':'fullscreen')}</div>
  </div>
  <div class="home">
    <h1><img src="${logo}" alt="Rift Rush"><span>Zero Gravity</span></h1>
    <div class="choices">
      ${btn('start',i('play')+'Rennen starten'+i('arrow'),'primary start')}
      ${row('map','route','Strecke','<em></em>'+courses[route].name)}
      ${row('mode','mode','Modus',modes[mode][0])}
      ${row('garage','ball','Kugel',materials[settings.skin])}
    </div>
  </div>
  <footer>
    ${btn('help',i('keyboard')+'Steuerung','link')}
    ${btn('log','v'+version,'link version')}
    ${best?'<span class="best">'+i('trophy')+'Bestzeit &nbsp; '+clock(best.best)+'</span>':''}
  </footer>`
}

const close=()=>tool('back','Zurück','close')
const header=(title,tag='Rift Rush')=>`<header><div><small>${tag}</small><h2>${title}</h2></div>${close()}</header>`
const option=(action,idx,text,active,disabled=false)=>`<button class="option ${active?'active':''}" data-action="${action}" data-value="${idx}" ${disabled?'disabled':''}>${text}${active?i('check'):''}</button>`
const select=(prop,entries,selected)=>`<select aria-label="${prop}" data-prop="${prop}">${Object.entries(entries).map(([v,name])=>`<option value="${v}" ${v==selected?'selected':''}>${name}</option>`).join('')}</select>`
const range=(prop,value)=>`<input type="range" min="0" max="1" step=".05" data-prop="${prop}" value="${value}">`
const pair=(label,input)=>`<label class="pair">${label}${input}</label>`

export function panel(id,opts) {
  const {route,mode,settings:p}=opts
  if(id==='settings') return header('Einstellungen')+
    pair('Grafik',select('quality',{auto:'Adaptiv',high:'Hoch',low:'Sparsam'},p.quality))+
    pair('Kamera',select('camera',cameras,p.camera))+
    pair('Komfortmodus',`<input type="checkbox" data-prop="comfort" ${p.comfort?'checked':''}>`)+
    pair('Lenkung',select('sensitivity',{'.75':'Sanft','1':'Normal','1.25':'Direkt'},p.sensitivity))+
    pair('Effekte',range('sfx',p.sfx))+pair('Musik',range('music',p.music))+
    btn('back','Fertig','primary')
  if(id==='mode') return header('Spielmodus')+Object.entries(modes).map(([key,[name,info]])=>{
    const locked=key==='ghost' && !getRecord(route)?.data
    return option('select-mode',key,'<div><b>'+name+'</b><p>'+(locked?'Fahre zuerst eine Zeit auf dieser Strecke.':info)+'</p></div>',key===mode,locked)
  }).join('')
  if(id==='help') return header('Steuerung')+
    [['Lenken','A / D &nbsp; oder &nbsp; ← / →'],['Sprung · Wandwechsel','Leertaste'],['Boost','Shift'],['Kamera','C'],['Neustart','R'],['Pause · Zurück','Esc'],['Vollbild','F']].map(([label,key])=>pair(label,'<kbd>'+key+'</kbd>')).join('')+
    '<p>Du beschleunigst automatisch. Rampen lösen Sprünge aus. Triff die mintfarbenen Pfeile für mehr Tempo und spring durch farbige Ringe für Abkürzungen.</p>'+
    '<p>Gamepad mit linkem Stick, A für Sprung, RT für Boost und Start für Pause. Auf Touchscreens steuerst du über die eingeblendeten Tasten.</p>'
  if(id==='log') return header('Version '+version,'Changelog')+
    '<p>Spielbare Entwicklungsversion von Eclipse mit drei Strecken, zwei Abkürzungen, Kugellackierungen, eigener Musik und lokalen Ghosts.</p><p>Bestzeiten und Einstellungen bleiben in diesem Browser.</p>'
  if(id==='pause') return header('Pause',courses[route].name+' / '+modes[mode][0])+btn('resume','Weiterfahren','primary')+
    (mode==='practice'?btn('section','Abschnitt wählen'):'')+btn('restart','Neu starten')+btn('settings','Einstellungen')+btn('home','Hauptmenü')
  if(id==='section') return header('Abschnitt',courses[route].name+' / Training')+
    [0,...courses[route].checkpoints].map((s,idx)=>option('train',s,'<b>'+(idx?'Checkpoint '+idx:'Start')+'</b><span>'+Math.round(s)+' m</span>',false)).join('')
}

export function preview(opts) {
  const {route,settings,view}=opts
  const med=medalTimes(route)
  const map=view==='map'
  const unlock=getRecord(route)?.medal
  return `<div class="preview">${map?header('Strecke','Welt 01 / Eclipse')+
    courses.slice(0,3).map((c,idx)=>option('route',idx,`<div><b><em style="background:#${c.color.toString(16)}"></em>${c.name}</b> <span>${(c.length/1000).toFixed(2).replace('.',',')} km</span><p>${descriptions[idx]}</p></div>`,route===idx)).join('')+
    '<p class="medals">'+i('trophy')+' Gold '+med.gold+' s　 Silber '+med.silver+' s　 Bronze '+med.bronze+' s</p>':
    header('Kugel','Material')+
    '<div class="skins">'+materials.map((m,idx)=>option('skin',idx,'<div class="orb s'+idx+'"></div>'+m,settings.skin===idx)).join('')+'</div>'+
    pair('Leuchtspur',select('trail',{auto:'Streckenfarbe','#94f6ff':'Eisblau','#e143ff':'Violett',...(unlock?{'#ffe982':'Gold'}:{}),off:'Aus'},settings.trail))+
    (!unlock?'<p>Eine Medaille auf dieser Strecke schaltet die goldene Spur frei.</p>':'')}
    ${btn('back','Übernehmen','primary')}</div>
    <div class="drag-hint">${map?'Karte':'Kugel'} zum Drehen ziehen</div>`
}

export function hud(opts) {
  const zen=opts.mode==='zen'
  return `<div class="race-top"><div class="race-info"><small id="routeName"></small>
    <b id="timer" ${zen?'hidden':''}></b><div id="resultLine"></div></div>
    <div class="progress"><div id="distance"></div><div class="bar"><div id="marker"></div>${opts.mode==='ghost'?'<div id="rival"></div>':''}</div></div>
    ${tool('pause','Pause')}</div>
    <div id="notice"></div>
    <div class="speed"><div><strong id="kmh"></strong> KM/H</div><div class="boost">${i('bolt')}<div><div id="energy"></div></div></div></div>
    <div class="pad"><div>${['left','right'].map(k=>btn(k,i(k),'control')).join('')}</div>
    <div>${btn('boost',i('bolt'),'control')}${btn('jump',i('jump'),'control')}</div></div>`
}
export function finish(state,opts,rec,position,hasReplay) {
  const test=opts.bot||opts.modified
  const tag=test?'Testfahrt':rec?.isBest?'Neue Bestzeit':modes[opts.mode][0]
  return header('Ziel',tag)+'<div class="summary">'+
    '<div class="final-time">'+clock(state.time)+'</div>'+
    (rec?pair('Bestzeit','<b>'+clock(rec.best)+'</b>')+pair('Medaille','<b>'+(rec.medal||'–')+'</b>'):'')+
    (opts.mode==='arcade'?pair('Platz','<b>'+position+' / 4</b>'):'')+
    pair('Punkte','<b>'+state.score.toLocaleString('de-DE')+'</b>')+
    pair('Abkürzungen','<b>'+(state.shortcuts.map(id=>courses.find(c=>c.id===id).name).join(' + ')||'–')+'</b>')+
    (rec?.persistent===false?'<p>Speichern blockiert. Der Rekord bleibt nur in dieser Sitzung.</p>':'')+
    '</div><div class="finish-actions">'+btn('restart','Noch einmal','primary')+
    (hasReplay?btn('replay','Wiederholung'):'')+btn('home','Hauptmenü')+'</div>'
}
