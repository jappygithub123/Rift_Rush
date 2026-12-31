import { dimensionColors } from './worlds.js'
import { createCameraFrame } from './camera.js'
import * as T from 'three'
import { courses, sample } from './race.js'
import { createTrack } from './track.js'
import { createSky } from './sky.js'

export const materials = ['Liquid Chrome','Black Mercury','Polished Gold','Iridescent Prisma',
  'Transparent Glass','Supernova','Singularity','Neon Plasma','Obsidian']
export const cameras = ['Chase','Cinematic','FPV','Near Ball','Replay']
const vec = () => new T.Vector3()
const clamp = T.MathUtils.clamp
const damp = T.MathUtils.damp

function makeBall(env) {
  return new T.Mesh(new T.SphereGeometry(1,80,48),new T.ShaderMaterial({
    uniforms:{ env:{value:env},skin:{value:0},time:{value:0},power:{value:0} },
    vertexShader:`
      varying vec3 norm, effect, pos;
      void main(){
        norm=mat3(modelMatrix)*normal;
        pos=(modelMatrix*vec4(position,1.)).xyz;
        effect=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`,
    fragmentShader:`
      uniform samplerCube env;
      uniform int skin;
      uniform float time,power;
      varying vec3 norm, effect, pos;
      void main(){
        vec3 N=normalize(norm), V=normalize(cameraPosition-pos), R=reflect(-V,N);
        vec3 ref=textureCube(env, R).rgb;
        float f=pow(1.-max(0.,dot(N,V)),2.);
        vec3 iridescence=.54+.46*cos(vec3(0.,2.,4.)+f*7.+N.y*3.+time*.5);
        vec3 col=ref*1.72+.022;
        // Wide reflected strip lights and coloured horizon in the chrome.
        float soft=dot(R,normalize(vec3(-.2,.9,-.35)));
        float rim=dot(R,normalize(vec3(.8,.4,-.17)));
        col+=vec3(.77,.85,1.)*(smoothstep(.76,.97,soft)*.62+smoothstep(.92,.98,soft)*.7);
        col+=vec3(.33,.86,1.)*(smoothstep(.84,.99,rim)*.56);
        col+=vec3(.25,.36,.7)*smoothstep(.45,1.,R.y)*.48;
        col+=vec3(.68,.76,1.)*pow(max(R.y,0.),4.)*.52;
        col+=vec3(.27,.16,.3)*smoothstep(-.49,-.02,R.y)*.21;
        if(skin==1) col=col*col*.55+ref*.13;
        if(skin==2) col=col*vec3(1.48,.67,.085)+vec3(.22,.073,.003);
        if(skin==3) col=col*.56+iridescence*iridescence*.88;
        if(skin==4) col=mix(textureCube(env,refract(-V,N,.69)).rgb,ref,.13+.83*f)+.09;
        float swirl=sin(effect.y*17.+sin(effect.x*7.+time)+effect.z*5.+time*2.);
        if(skin==5) col=col*.38+vec3(1.,.12,.01)*(.5+swirl*.44+f);
        if(skin==6) col=col*.045+vec3(.5,.07,.87)*f*2.;
        if(skin==7) col=col*.32+iridescence*(.4+swirl*.38);
        if(skin==8) col=pow(ref,vec3(1.35))*.38+vec3(.014,.007,.023);
        col+=vec3(.54,.91,1.)*(f*.83+power*f*1.4);
        col+=pow(max(dot(R,normalize(vec3(-.4,.51,.73))),0.),480.)*2.;
        gl_FragColor=vec4(col,1.);
        #include <colorspace_fragment>
      }`
  }))
}

function makeTrail(scene) {
  const count = 24
  const trail = new T.BufferGeometry()
  const positions = new T.BufferAttribute(new Float32Array(count*6),3)
  const colors = new T.BufferAttribute(new Float32Array(count*6),3)
  trail.setAttribute('position',positions)
  trail.setAttribute('color',colors)
  const indices = []
  for (let i=2;i<count*2;i++) indices.push(i-2,i-1,i)
  trail.setIndex(indices)
  const mesh = new T.Mesh(trail,new T.MeshBasicMaterial({side:T.DoubleSide, vertexColors:true,
    transparent:true, depthWrite:false, blending:T.AdditiveBlending, forceSinglePass:true}))
  mesh.frustumCulled = false
  scene.add(mesh)
  const last = vec()
  const color = new T.Color()
  const update = (s,tint,reset,show) => {
    mesh.visible = show && tint !== 'off'
    if(!mesh.visible) { last.setScalar(1e6); return }
    const distance = last.distanceTo(s.pos)
    if(distance < .26 && !reset) return
    const a=positions.array
    a.copyWithin(6,0)
    for (let j=0;j<2;j++) {
      const p=vec().copy(s.pos).addScaledVector(s.up,-.61).addScaledVector(s.right,(j?1:-1)*(s.boosting?.29:.18))
      positions.setXYZ(j,p.x,p.y,p.z)
    }
    if(reset || distance>12) for(let j=6;j<a.length;j+=6) a.copyWithin(j,0,6)
    last.copy(s.pos)
    color.set(tint==='auto'?(s.index===5?dimensionColors[s.dimension]:courses[s.index].color):tint)
    for(let i=0;i<count*2;i++) {
      const f=Math.pow(1-Math.floor(i/2)/count,4)*(s.boosting?1.3:.39)
      colors.setXYZ(i,color.r*f,color.g*f,color.b*f)
    }
    positions.needsUpdate = colors.needsUpdate = true
  }
  return Object.assign(update,{mesh})
}

// Centred separately so the Eclipse courses and Prisma never overlap.
function makeMap() {
  const scene = new T.Scene(), camera = new T.OrthographicCamera(-1,1,1,-1,1,15000)
  const root = new T.Group()
  scene.add(root)
  const worlds = [new T.Group(), new T.Group()]
  const lines = []
  root.add(...worlds)
  courses.forEach((c,i)=>{
    const parent=worlds[Number(i===5)]
    const edges=[0,...c.portals,c.length]
    for(let n=0;n<edges.length-1;n++) {
      const start=edges[n], length=edges[n+1]-start
      const count=Math.ceil(length/15)
      const points=Array.from({length:count+1},(_,j)=>sample(c,start+length*j/count).p)
      const color=i===5?dimensionColors[n]:c.color
      const mesh=new T.Mesh(new T.TubeGeometry(new T.CatmullRomCurve3(points),count,i===5?16:10,6,false),
        new T.MeshBasicMaterial({ color, transparent:true }))
      parent.add(mesh)
      lines.push({mesh,i})
      const marker=new T.Mesh(n?new T.OctahedronGeometry(76):new T.SphereGeometry(38,12,10),
        new T.MeshBasicMaterial({color:n?0xffffff:color}))
      marker.position.copy(points[0])
      parent.add(marker)
    }
  })
  for(const group of worlds) {
    const bounds=new T.Box3().setFromObject(group)
    group.position.copy(bounds.getCenter(vec())).negate()
    group.userData.radius=bounds.getBoundingSphere(new T.Sphere()).radius
  }
  return (renderer,index,angle,tilt,aspect) => {
    const selected=Number(index===5)
    worlds.forEach((group,i)=>group.visible=i===selected)
    const size = worlds[selected].userData.radius*.92/Math.min(aspect,1)
    camera.left=-size*aspect; camera.right=size*aspect
    camera.top=size; camera.bottom=-size
    camera.position.set(0,Math.sin(tilt)*6000,Math.cos(tilt)*6000)
    camera.lookAt(0,0,0)
    camera.updateProjectionMatrix()
    root.rotation.y=angle
    lines.forEach(({mesh,i})=>mesh.material.opacity=i===index || i>2 ? 1 : .4)
    renderer.clearDepth()
    renderer.render(scene,camera)
  }
}

export function createView(canvas) {
  const renderer = new T.WebGLRenderer({canvas,antialias:true,alpha:false,powerPreference:'high-performance'})
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(54,1,.08,6000)
  const sky = createSky(scene)
  const track = createTrack(scene,courses)
  const cube = new T.WebGLCubeRenderTarget(192,{generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  const probe = new T.CubeCamera(.11,6000,cube)
  const ball = makeBall(cube.texture)
  const trail = makeTrail(scene)
  const ghost = new T.Mesh(new T.SphereGeometry(1,24,16),new T.MeshBasicMaterial({
    color:0xb6fcff,wireframe:true,opacity:.43,transparent:true,blending:T.AdditiveBlending}))
  scene.add(ball,ghost)
  const opponents=[0xff713b,0xff3fd4,0x89e2ff].map(color=>{
    const mesh=new T.Mesh(ghost.geometry,new T.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.42,roughness:.27}))
    const ring=new T.Mesh(new T.TorusGeometry(1.09,.043,5,36),new T.MeshBasicMaterial({color}))
    mesh.add(ring)
    scene.add(mesh)
    return mesh
  })
  const collider = new T.Mesh(new T.SphereGeometry(1.05,16,12),
    new T.MeshBasicMaterial({color:0xe9ff56,wireframe:true}))
  scene.add(collider)
  const look = vec(), desired=vec(), temp=vec()
  const cameraFrame = createCameraFrame()
  let lastTime=-10, lastDistance=0, lastCourse=-1, lastRespawn=-1, lastView='', frames=0
  let scale=1, avg=.016, quality, map, lastW=0, lastH=0
  const debug = { fps:0,ms:0,calls:0,triangles:0 }
  function resize() {
    const w=innerWidth, h=innerHeight
    camera.aspect=w/h
    let ratio=quality==='low'?.76:quality==='high'?Math.min(devicePixelRatio,2):Math.min(devicePixelRatio,1.45)*scale
    ratio=Math.min(Math.sqrt((quality==='high'?4100000:2200000)/(w*h)),ratio)
    renderer.setPixelRatio(ratio)
    renderer.setSize(w,h,false)
    lastW=w; lastH=h
    camera.updateProjectionMatrix()
  }
  function render(s,opts,dt,time,beat,rival) {
    const {view,settings,route}=opts
    const menu=view==='menu' || view==='map' || view==='garage'
    const reset=lastView!==view || lastRespawn!==s.respawns || lastCourse!==s.index || s.time<lastTime ||
      Math.abs(s.s-lastDistance)>32
    lastCourse=s.index; lastView=view; lastTime=s.time; lastDistance=s.s; lastRespawn=s.respawns
    frames++
    avg += (Math.min(.2,dt)-avg)*.05
    if(frames%100===0 && settings.quality==='auto') {
      const next = clamp(scale+(avg>.023?-.15:avg<.017?.08:0),.55,1)
      if(next!==scale) {scale=next;resize()}
    }
    if(quality!==settings.quality || lastW!==innerWidth || lastH!==innerHeight) {
      quality=settings.quality; resize()
    }
    const aspect=camera.aspect
    const mode=opts.replay ? 4 : settings.camera
    const calm=settings.comfort
    const rollTime=calm?0:time
    const narrow=aspect<.94
    sky(rollTime,aspect,s)
    track.update(s, time, calm?0:beat,calm)
    ball.position.copy(s.pos)
    ball.rotation.x=menu?0:-s.s
    ball.rotation.y=menu ? opts.angle : s.x*.32
    ball.material.uniforms.skin.value=settings.skin
    ball.material.uniforms.time.value=time
    ball.material.uniforms.power.value=Number(s.boosting)
    collider.visible=!!opts.collision
    collider.position.copy(s.pos)
    ghost.visible=!!rival && !menu && rival.pos.distanceToSquared(s.pos)>2
    if(ghost.visible) ghost.position.copy(rival.pos)
    opponents.forEach((mesh,i)=>{
      const racer=opts.opponents?.[i]?.state
      mesh.visible=!!racer && !racer.finished && !menu && !opts.replay
      if(mesh.visible) {
        mesh.position.copy(racer.pos)
        mesh.visible=mesh.position.distanceToSquared(s.pos)>2.25
        mesh.lookAt(look.copy(racer.pos).add(racer.up))
      }
    })
    trail(s,settings.trail,reset,!menu && mode!==2)
    if(menu) {
      const motion=calm ? 0 : .12*Math.sin(time*.23)
      const close=view==='garage'
      const side=narrow?-.52:(close?-1.35:-2.1)*Math.min(1.4,aspect/1.65)
      camera.fov=narrow?72:54
      camera.position.copy(s.pos).addScaledVector(s.forward,narrow?-7.3:close?-4.1:-5.85)
        .addScaledVector(s.up,narrow?.79:close?.55:1.41+motion).addScaledVector(s.right,side+motion)
      look.copy(camera.position).add(s.forward).addScaledVector(s.up,narrow?(close?-.57:-.39):-.055)
        .addScaledVector(s.right,narrow?.007:-.062)
      if(close){
        const offset=camera.position.clone().sub(s.pos).applyAxisAngle(s.up,opts.angle)
        const aim=look.sub(camera.position).applyAxisAngle(s.up,opts.angle)
        camera.position.copy(s.pos).add(offset)
        look.copy(camera.position).add(aim)
      }
      camera.up.copy(s.up)
      camera.lookAt(look)
    } else {
      const speed=s.speed/100
      const flying=s.grounded?0:Math.min(1,Math.max(0,s.height)/6)
      const fpv=mode===2
      const targetFov=(narrow?83:65)+(calm?0:12*speed+5*flying+(s.boosting?5:0))+(fpv?7:0)
      camera.fov=reset?targetFov:damp(camera.fov,targetFov,6,dt)
      const { up, right }=cameraFrame(s,dt,calm,reset)
      const dist=fpv?-.32:mode===3?4.3:mode===1?12:mode===4?8:7.6
      const height=fpv?.39:mode===3?1.9:mode===1?5.8:3.36
      const lateral = mode===4?Math.sin(time*.6)*4.2:mode===1?2.45:-s.lateralSpeed*.046
      desired.copy(s.pos).addScaledVector(s.forward,-dist*(1+.18*speed+.19*flying))
        .addScaledVector(up,height+(fpv?0:flying*1.25)).addScaledVector(right,fpv?0:lateral)
      const ahead=sample(courses[s.index],s.s+20)
      look.copy(s.pos).addScaledVector(s.forward,fpv?15:10).addScaledVector(up,fpv?.26:-.4-flying*2.7)
        .addScaledVector(temp.copy(ahead.forward).sub(s.forward),5.5)
      camera.position.copy(desired)
      if(opts.free) {
        camera.position.copy(s.pos).addScaledVector(s.forward,-19*Math.cos(opts.angle))
          .addScaledVector(s.right,19*Math.sin(opts.angle)).addScaledVector(up,6+opts.tilt*6)
        look.copy(s.pos)
      }
      camera.up.copy(up)
      camera.lookAt(look)
    }
    camera.updateProjectionMatrix()
    const showBall=menu || mode!==2 || opts.free
    const interval=menu?14:quality==='low'||scale<.74?16:quality==='high'?3:7
    if(showBall && (reset || frames%interval===0)) {
      ball.visible=false; collider.visible=false
      const visibleTrail=trail.mesh.visible
      trail.mesh.visible=false
      probe.position.copy(s.pos)
      track.setProbe(true)
      probe.update(renderer,scene)
      track.setProbe(false)
      trail.mesh.visible=visibleTrail
      collider.visible=!!opts.collision
    }
    ball.visible=showBall
    if(view==='map') {
      renderer.setClearColor(0x080a1b)
      renderer.clear()
      map ||= makeMap()
      const split=narrow ? 0 : Math.min(Math.round(lastW*.53),Math.round(lastW*.06)+460)
      const bottom=narrow?Math.round(lastH*.54):0
      const width=lastW-split, height=lastH-bottom
      renderer.setViewport(split,bottom,width,height)
      renderer.autoClear=false
      map(renderer,route,opts.angle+rollTime*.08,opts.tilt,width/height)
      renderer.setViewport(0,0,lastW,lastH)
      renderer.autoClear=true
    } else renderer.render(scene,camera)
    Object.assign(debug,{fps:Math.round(1/avg),ms:(avg*1000).toFixed(1),calls:renderer.info.render.calls,
      triangles:renderer.info.render.triangles,scale:renderer.getPixelRatio(),rotation:camera.quaternion.toArray()})
    return debug
  }
  return {render,debug}
}
