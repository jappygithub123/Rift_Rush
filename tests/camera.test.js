import test from 'node:test'
import assert from 'node:assert/strict'
import { createCameraFrame } from '../arcade/rift-rush/src/camera.js'
import { createRace, courses, dimensionAt } from '../arcade/rift-rush/src/race.js'
import { createRecorder, sampleGhost } from '../arcade/rift-rush/src/records.js'

for (const index of [1,5]) test(courses[index].name+' camera frame stays orthogonal through walls, portals and inverted sections',()=>{
  const {state, step, bot}=createRace(index)
  const filters=[false,true].map(comfort=>({comfort,follow:createCameraFrame(),max:0}))
  const walls=new Set()
  let tick=0
  while(!state.finished && state.time<170) {
    if(tick%2===0) {
      for(const f of filters) {
        const {up,right,rotation}=f.follow(state,1/60,f.comfort,tick===0)
        assert.ok(Math.abs(up.length()-1)<1e-6 && Math.abs(right.length()-1)<1e-6)
        assert.ok(Math.abs(up.dot(state.forward))<1e-6 && Math.abs(right.dot(state.forward))<1e-6)
        assert.ok(Math.abs(up.dot(right))<1e-6)
        if(f.last)f.max=Math.max(f.max,rotation.angleTo(f.last))
        f.last=rotation.clone()
      }
    }
    const command=bot(false)
    const tunnel=courses[index].tunnels.find(([a,b])=>state.s>a+50 && state.s<b-240)
    if(tunnel&&!walls.has(tunnel)){ command.jump=true; walls.add(tunnel) }
    step(1/120,command)
    tick++
  }
  assert.ok(state.finished)
  assert.equal(walls.size,3)
  assert.equal(state.respawns,0)
  for(const f of filters)assert.ok(f.max<.31,'Maximum angle per 60 Hz frame '+f.max)
})

test('Prisma replay preserves the route and all three gravity changes on disk',()=>{
  const race=createRace(5)
  const recorder=createRecorder()
  let dimension=0
  const samples=[]
  do {
    const s=race.state
    recorder.record(s)
    if(s.dimension!==dimension || samples.length===0) {
      dimension=s.dimension
      samples.push({time:s.time+.025,dimension})
    }
    if(s.finished)break
    race.step(1/120,race.bot(false))
  }while(race.state.time<160)
  const data=JSON.parse(JSON.stringify(recorder.finish()))
  assert.equal(samples.length,4)
  for(const sample of samples){
    const ghost=sampleGhost(data,sample.time)
    assert.equal(ghost.index,5)
    assert.equal(dimensionAt(courses[ghost.index],ghost.s),sample.dimension)
    assert.ok(ghost.forward.length()>.99)
  }
  assert.equal(sampleGhost(data,race.state.time).progress,1)
})
