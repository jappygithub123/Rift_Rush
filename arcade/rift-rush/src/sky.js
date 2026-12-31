import * as T from 'three'
import { courses, dimensionAt, sample } from './race.js'
import { aperture } from './portals.js'

const atmosphere = /* glsl */ `
uniform sampler2D field;
uniform float time;

float n(vec2 p) { return texture2D(field, p / 256.).r; }
float shine(float x, float width) { return exp(-abs(x)/width); }
float clouds(vec2 p) {
  float c = 0., a = .55;
  for (int i=0;i<6;i++) {
    c += a * n(p);
    p = mat2(1.63,1.22,-1.22,1.63)*p + 13.4;
    a *= .52;
  }
  return c;
}
float hash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  p3 += dot(p3, p3.yzx+33.33);
  return fract((p3.x+p3.y)*p3.z);
}
vec3 stars(vec2 p, float density) {
  vec2 id = floor(p);
  float seed = hash(id);
  vec2 delta = fract(p) - (.15+.7*vec2(hash(id+32.),hash(id+18.)));
  float r = length(delta);
  float point = .0013 / (.0008+r*r) + .023*exp(-r*7.);
  if(seed>.995) point += .45*exp(-12.*min(abs(delta.x),abs(delta.y)) - 9.*r);
  return mix(vec3(.32,.54,1.),vec3(1.,.8,.72),hash(id+4.)) * point * smoothstep(1.-density,1.,seed);
}`

// A direction-only sky. The accretion disc is seen edge-on through two lensed arcs.
const fragmentShader = /* glsl */ `
${atmosphere}
varying vec3 dir;
uniform vec3 sun;
void main() {
  vec3 d=normalize(dir);
  vec2 uv=vec2(atan(d.x,-d.z), asin(clamp(d.y,-1.,1.)));
  // Convert the back hemisphere to a continuous, periodic field.
  float seam=smoothstep(2.7,3.141593,abs(uv.x));
  float h = uv.y - .16*sin(uv.x*3.-.5);
  vec2 m = uv*vec2(2.4,4.)+vec2(10.2,12.5);
  float neb = clouds(m);
  float fog = clouds(m*2.7 + 4.*neb);
  float dust = clouds(m*9. - neb*3.);
  float gas = exp(-2.2*abs(h+.44*(neb-.5)));
  vec3 c = vec3(.012,.012,.06) + gas*vec3(.027,.047,.14);
  vec3 gasColor = mix(vec3(.09,.31,.79),vec3(.63,.08,.56),smoothstep(.2,.8,neb));
  c += gasColor * pow(max(0.,fog*1.52-.38),2.) * gas * (.32+1.3*dust);
  c *= .53 + .56*smoothstep(.15,.64,dust);
  c += stars(uv*62.,.105) + stars(uv*170.,.075)*.62 + stars(uv*24.,.05)*1.6;

  c=mix(c,vec3(.039,.042,.118)+stars(vec2(d.x,uv.y)*125.,.09),seam);
  vec3 right=normalize(cross(sun,vec3(0,1,0)));
  vec3 vertical=cross(right,sun);
  vec2 q=vec2(dot(d,right),dot(d,vertical));
  q = mat2(.972,-.235,.235,.972)*q;
  float r=length(d-sun);
  float a=atan(q.y,q.x);
  float R=.156;
  float dist=abs(r-R);
  float wav=clouds(vec2(a*3. + .085*time,dist*240.-time*.23));
  vec3 hot=mix(vec3(1.,.16,.22),vec3(1.,.56,.18),clamp(.65-q.x*3.+q.y*.5,0.,1.));
  // Photon ring, corona and the warm light scattered through nearby dust.
  c += vec3(.86,.115,.22)*exp(-4.4*dist)*(.18+.7*dust*dust);
  c += hot*(.16+.85*wav*wav)*exp(-dist*23.);
  c += (hot+.08)*(exp(-dist*98.)*.88 + exp(-dist*330.)*1.5);
  c += vec3(1.,.86,.64)*exp(-dist*455.)*1.65;
  c = mix(vec3(.011,.005,.028)+hot*.033*pow(min(1.,r/R),6.),c,smoothstep(R-.003,R,r));
  if(dot(d,sun)>0. && r<1.1) {
    float x=abs(q.x);
    float arc=pow(max(0.,1.-pow(min(x/.202,1.),2.)),.62);
    float offset=.019 + .006*sin(q.x*10.);
    float l=q.y + offset;
    float wing=abs(l) - arc * (l>0.?.207:.155);
    float ringWidth=.007 + x*.023 + .006*arc;
    float plume = n(vec2(q.x*30.+time*.7, wing*635.));
    float bands = n(vec2(q.x*20.-time*.36, l*940.+.52*sin(q.x*14.)));
    float fade = 1.-smoothstep(.13,.96,r);
    vec3 silk = mix(vec3(1.,.16,.28),vec3(1.,.52,.23),bands);
    float lens = exp(-abs(wing)/ringWidth)*(.22+plume*1.45);
    float disc = exp(-abs(l)*(.41+bands*.34)/ringWidth)*(.35+1.15*bands);
    c += (silk+.1)*fade*(lens*smoothstep(.14,.17,r)+1.4*disc);
    c += vec3(1.,.82,.64)*exp(-abs(l)*550.)*fade*1.75;
    c += hot*fade*(.32+.25*bands)*exp(-14.*abs(l));
  }
  gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
  #include <colorspace_fragment>
}`

export function createSky(scene) {
  let seed = 984938
  function rand() { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296 }
  const noise = new T.DataTexture(Uint8Array.from({ length: 65536 }, () => rand()*256), 256, 256, T.RedFormat)
  noise.magFilter = noise.minFilter = T.LinearFilter
  noise.wrapS = noise.wrapT = T.RepeatWrapping
  noise.needsUpdate = true
  const uniforms = { field: { value:noise }, time:{ value:0 }, sun:{value:new T.Vector3()} }
  const sky = new T.Mesh(new T.SphereGeometry(4900,32,20),new T.ShaderMaterial({
    uniforms, side:T.BackSide, depthWrite:false,
    vertexShader:`varying vec3 dir;
      void main() {
        dir=position;
        gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
      }`,
    fragmentShader,
  }))
  sky.frustumCulled = false
  sky.renderOrder = 5
  scene.add(sky)
  const rock = new T.IcosahedronGeometry(1,1)
  const field = new T.InstancedMesh(rock,new T.MeshStandardMaterial({color:0x241d42,flatShading:true,roughness:.88}),550)
  const dummy = new T.Object3D()
  for (let i=0;i<field.count;i++) {
    const radius = rand()<.6 ? 1680+rand()*380 : 230+rand()*370
    const a=rand()*Math.PI*2
    dummy.position.set(-1080+radius*Math.cos(a),(rand()-.49)*1100,radius*Math.sin(a))
    const size = 1 + 29*Math.pow(rand(),4)
    dummy.scale.set(size,size*(.4+rand()*.6),size*(.6+rand()*.9))
    dummy.rotation.set(rand()*6,rand()*6,rand()*6)
    dummy.updateMatrix()
    field.setMatrixAt(i,dummy.matrix)
  }
  scene.add(field,new T.HemisphereLight(0x9ca3ff,0x684690,.65))
  const key = new T.DirectionalLight(0xff9a78,4)
  key.position.set(1,1,-1)
  const fill = new T.DirectionalLight(0x427bff,1.8)
  fill.position.set(-2,.4,.4)
  scene.add(key,fill)
  const eclipse = sky.material
  const dimension = {
    ...uniforms, realm:{value:0}, gateCenter:{value:new T.Vector3()},
    gateNormal:{value:new T.Vector3()}, gateRadius:{value:0},
  }
  const prisma = new T.ShaderMaterial({
    uniforms:dimension, vertexShader:eclipse.vertexShader, fragmentShader:prismaSky,
    side:T.BackSide, depthWrite:false,
  })
  let gates, pieces
  return (time,aspect,state) => {
    uniforms.time.value = time
    uniforms.sun.value.set(Math.min(.39,aspect*.225)-.064,aspect<.94?.04:.185,-1).normalize()
    const course = courses[state?.index]
    const city = course?.id === 'prisma'
    field.visible = !city
    sky.material = city ? prisma : eclipse
    if (!city) {
      if (pieces) for (const mesh of pieces) mesh.visible = false
      return
    }
    gates ||= course.portals.map(s => aperture(course,s))
    pieces ||= scenery(scene,course,dimension,rand)
    const near = course.portals.findIndex(s => state.s > s-850 && state.s < s+30)
    if (near<0) {
      dimension.realm.value = dimensionAt(course,state.s)%3
      dimension.gateRadius.value = 0
    } else {
      const { center, radius, forward } = gates[near]
      dimension.realm.value = near
      dimension.gateCenter.value.copy(center)
      dimension.gateNormal.value.copy(forward)
      dimension.gateRadius.value = radius
    }
    pieces.forEach((mesh,i) => {
      mesh.visible = i===dimension.realm.value || (near>=0 && i===(near+1)%3)
    })
  }
}

// A ray through the aperture sees the destination even before crossing the
// plane. This also handles the six different views of the reflection probe.
const throughGate = /* glsl */ `
uniform vec3 gateCenter, gateNormal;
uniform float gateRadius, realm;
float worldAt(vec3 ray) {
  if (gateRadius>0.) {
    vec3 toGate=gateCenter-cameraPosition;
    float depth=dot(toGate,gateNormal);
    float face=dot(ray,gateNormal);
    if(depth<=0. || (face>.001 && length(ray*(depth/face)-toGate)<gateRadius))
      return mod(realm+1.,3.);
  }
  return realm;
}`

const prismaSky = /* glsl */ `
${atmosphere}
${throughGate}
varying vec3 dir;

vec2 plane(vec3 d, vec3 axis) {
  vec3 right=normalize(cross(axis,vec3(0,1,0)));
  return vec2(dot(right,d),dot(cross(right,axis),d));
}

// Gas giant with an oblique, partially occluded ice ring and fine cloud belts.
vec3 abyss(vec3 d, vec3 c, float dust) {
  vec3 axis=normalize(d.z<0. ? vec3(.34,.21,-1.) : vec3(.325,-.20,1.));
  vec2 p=plane(d,axis);
  p=mat2(.945,-.327,.327,.945)*p;
  float r=length(p);
  float R=.171;
  float h=d.y+.15*sin(d.x*3.1+d.z)-.069*clouds(d.xz*4.+time*.015);
  vec3 mint=vec3(.11,1.,.85);
  c+=mix(vec3(.135,.15,1.),mint,dust)*shine(h,.134)*(.15+.3*dust);
  float aurora=n(vec2(73.*d.x+61.*d.z,time*.18))*.45+n(d.xz*23.)*.55;
  c+=mint*shine(h-.036,.018+.08*aurora)*.3*aurora;
  if(dot(axis,d)<.61)return c;
  float limb=r-R;
  c+=mint*(shine(limb,.021)*.39+shine(limb,.14)*.23);
  if(limb<0.) {
    vec3 normal=vec3(p/R,sqrt(max(0.,1.-r*r/(R*R))));
    float belts=n(vec2(normal.x*.52+time*.016,normal.y*44.+2.*dust));
    float foam=clouds(p*32.+belts*.16+time*.025);
    float lit=max(0.,dot(normal,normalize(vec3(-.8,.72,-.25))));
    c=mix(vec3(.008,.025,.104),mint,lit*(.35+.64*foam+.21*belts));
    c+=vec3(.23,.44,1.)*pow(1.-normal.z,2.);
  }
  c+=(mint+.39)*shine(limb,.0026);
  float ring=length(vec2(p.x,p.y*4.85));
  if((limb>0. || p.y<0.) && ring>.208 && ring<.392) {
    float silver=.19+.56*n(vec2(1.,ring*1150.))+.38*n(vec2(2.,ring*68.));
    float bands=shine(ring-.287,.036)+.8*shine(ring-.238,.012);
    c+=vec3(.55,.95,1.)*(bands*silver+shine(ring-.34,.0017)*1.1);
  }
  return c;
}

// A fractured star, turbulent photosphere and two arcing prominences.
vec3 rift(vec3 d, vec3 c, float dust) {
  vec3 axis=normalize(d.z<0. ? vec3(.061,.18,-1.) : vec3(-.91,-.28,.8));
  vec2 p=plane(d,axis);
  float r=length(d-axis);
  float R=.198;
  float limb=r-R;
  vec3 fire=vec3(1.,.32,.034);
  c+=fire*shine(limb,.19)*(.21+dust*.24);
  if(r>.72)return c;
  vec2 outward=normalize(p+vec2(.0001));
  float turbulence=clouds(outward*4.+vec2(1.,.54)*time*.14);
  float burst=clouds(outward*17.+limb*3.-time*.15);
  float flame=shine(limb,.013+.12*burst*turbulence);
  c+=fire*(.4+burst)*flame;
  if(limb<0.) {
    vec2 uv=p*22.+outward*turbulence;
    float lava=clouds(uv+clouds(uv*1.6+time*.13)*2.+time*.045);
    float crack=abs(lava-.47);
    c=mix(vec3(.45,.03,.021),vec3(1.,.49,.03),smoothstep(.19,.62,lava));
    c+=vec3(1.,.53,.14)*shine(crack,.038);
    c+=vec3(.81,.55,.3)*shine(limb,.03);
  }
  c+=vec3(1.,.78,.45)*shine(limb,.0045);
  for(int i=0;i<2;i++){
    vec2 center=i==0 ? vec2(-.147,.123) : vec2(.15,-.113);
    float arc=length(p-center)-.073-.012*turbulence;
    c+=fire*(.6*shine(arc,.022)+shine(arc,.004)*burst);
  }
  float moon=length(p-vec2(.094,-.095))-.073;
  c=mix(vec3(.091,.018,.039),c,smoothstep(-.001,.001,moon));
  c+=vec3(1.,.42,.09)*shine(moon,.0024);
  return c;
}

// The faceted heart of the geode hangs inside three engraved orbital hoops.
vec3 geode(vec3 d, vec3 c) {
  vec3 axis=normalize(d.x<0. ? vec3(-1.,.168,.061) : vec3(1.,.3,-.48));
  if(dot(axis,d)<.5)return c;
  vec2 p=plane(d,axis);
  p=mat2(.978,.208,-.208,.978)*p;
  vec3 pink=vec3(.96,.27,1.);
  float r=length(p), a=atan(p.y,p.x);
  c+=pink*shine(r,.24)*.46;
  float tick=step(.49,fract(a*15.27887+time*.035));
  c+=pink*(shine(r-.216,.002)+shine(r-.245,.007)*tick+shine(r-.264,.001));
  c+=vec3(.56,.38,1.)*shine(p.x,.002)*shine(p.y,.48);
  vec2 q=vec2(p.x/.119,p.y/.206);
  float outer=abs(q.x)+abs(q.y);
  float fold=abs(q.x+.34*sin(time*.24+.64)*(1.-abs(q.y)));
  if(outer<1.){
    float facet=step(.0,q.x+.34*sin(time*.24+.64)*(1.-abs(q.y)));
    float shineThrough=clouds(p*38.+time*.044);
    vec3 hue=mix(vec3(.14,.11,.73),pink,facet*.68+step(.0,q.y)*.27);
    c=hue*(.3+shineThrough+.42*step(.24,fold));
    c+=vec3(.78,.87,1.)*(shine(fold,.021)+shine(q.y,.024));
    c+=pink*shine(outer-.58,.025)*.52;
  }
  c+=vec3(.95,.68,1.)*shine(outer-1.,.022);
  return c;
}

void main() {
  vec3 d=normalize(dir);
  float world=worldAt(d);
  bool magma=world==1.;
  bool shards=world==2.;
  // Two continuous projections keep the sky seamless across longitude.
  vec2 uv=d.xy*vec2(2.4,3.8)+d.z*vec2(.59,.48)+vec2(31.,11.);
  float haze=clouds(uv);
  float dust=clouds(uv*3.3+haze*2.);
  float strand=clouds(uv*11.+dust);
  float gas=pow(max(0.,1.61*dust-.41),2.)*(.42+.75*strand);
  vec3 c=magma ? vec3(.095,.012,.026) : vec3(.012,.017,.089);
  vec3 tint=magma ? vec3(.9,.19,.021) : shards ? vec3(.59,.069,.78) : vec3(.026,.35,.76);
  c+=mix(vec3(.14,.036,.33),tint,smoothstep(.15,.83,haze))*gas;
  c+=stars(uv*18.,.078)+stars(d.zy*149.,.059)*.58*smoothstep(.04,.31,abs(d.x));
  if(magma) c=rift(d,c,dust);
  else if(shards) c=geode(d,c);
  else c=abyss(d,c,dust);
  gl_FragColor=vec4(pow(max(c,vec3(0.)),vec3(2.2)),1.);
  #include <colorspace_fragment>
}`

// Real geometry at several depths supplies parallax in each sky. Keep all
// instances clear of the sampled racing line, including its high crossovers.
function scenery(scene,course,uniforms,rand) {
  const anchors = []
  for (let s=0; s<course.length; s+=38) anchors.push(sample(course,s).p)
  const vertexShader = /* glsl */ `
    varying vec3 worldPos, facet, local;
    varying float seed;
    void main() {
      local=position;
      facet=normalize(mat3(instanceMatrix)*normal);
      worldPos=(instanceMatrix*vec4(position,1.)).xyz;
      seed=fract(float(gl_InstanceID)*.618034);
      gl_Position=projectionMatrix*viewMatrix*vec4(worldPos,1.);
    }`
  const frag = /* glsl */ `
    ${atmosphere}
    ${throughGate}
    uniform float environment;
    varying vec3 worldPos, facet, local;
    varying float seed;
    void main() {
      vec3 d=worldPos-cameraPosition;
      if(worldAt(normalize(d))!=environment) discard;
      float shade=.52+.48*dot(facet,normalize(vec3(.58,.68,-.46)));
      float haze=smoothstep(220.,2000.,length(d));
      vec3 c;
      if (environment==0.) {
        vec2 face=vec2(abs(facet.x)>.5 ? local.z : local.x,local.y);
        vec2 cells=face*vec2(13.,83.);
        vec2 uv=fract(cells);
        vec3 accent=mix(vec3(.08,.51,1.),vec3(.11,1.,.79),seed);
        if(seed<.11)accent=vec3(.83,.15,1.);
        float windowLight=step(.16,uv.x)*step(.56,uv.y)*step(.72,hash(floor(cells)+seed));
        windowLight*=1.-smoothstep(.2,1.2,fwidth(cells).x);
        float corner=step(.477,abs(face.x));
        float strip=step(.19,face.x)*step(face.x,.253)*step(-.05,face.y);
        float roof=step(.483,face.y);
        c=vec3(.015,.047,.124)*(.37+shade);
        c+=accent*(.47*windowLight+corner*.30+strip*.74+roof*.63);
        c+=accent*.17*shine(local.y-.31,.034);
        c*=smoothstep(-.41,.03,local.y)*.9+.1;
        c=mix(c,vec3(.042,.12,.255),haze*.94);
      } else if (environment==1.) {
        float vein=n(vec2(local.x+local.z,local.y)*4.+seed*96.);
        c=vec3(.23,.042,.034)*(.15+shade*shade);
        c+=vec3(1.,.24,.033)*shine(vein-.48,.012)*(.41+seed*.5);
        c+=vec3(.91,.17,.036)*pow(shade,9.);
        c=mix(c,vec3(.23,.055,.049),haze*.95);
      } else {
        vec3 tint=mix(vec3(.38,.17,.94),vec3(.99,.31,.89),seed);
        float cut=abs(local.y);
        float edge=min(min(abs(local.x),abs(local.z)),cut);
        c=mix(vec3(.063,.028,.12),tint,shade*shade*(.46+.47*cut));
        c+=tint*.47*pow(cut,4.)+vec3(.36,.22,.52)*shine(edge,.021);
        c+=tint*.16*shine(cut-.32,.016);
        c=mix(c,vec3(.13,.043,.206),haze*.93);
      }
      gl_FragColor=vec4(pow(c,vec3(2.2)),1.);
      #include <colorspace_fragment>
    }`
  const dummy = new T.Object3D()
  const pieces = [new T.BoxGeometry(),new T.IcosahedronGeometry(1,0),new T.OctahedronGeometry()].map((geometry,index) => {
    const mesh = new T.InstancedMesh(geometry,new T.ShaderMaterial({
      uniforms:{...uniforms,environment:{value:index}},vertexShader,fragmentShader:frag,
    }),800)
    mesh.count=0
    scene.add(mesh)
    return mesh
  })
  function place(mesh,x,y,z,w,h,rz=0) {
    dummy.position.set(x,y,z)
    dummy.scale.set(w,h,w)
    dummy.rotation.set(0,0,rz)
    dummy.updateMatrix()
    mesh.setMatrixAt(mesh.count++,dummy.matrix)
  }
  for(let i=0;i<320;i++) {
    const x=8400+(rand()-.5)*4100, z=(rand()-.5)*4400
    const width=26+rand()*67
    if(anchors.some(p=>(p.x-x)**2+(p.z-z)**2<(129+width)**2))continue
    const top=rand()*342-213
    place(pieces[0],x,top-382,z,width,764)
    if(i%3===0) {
      place(pieces[0],x,top+17,z,width*.63,34)
      place(pieces[0],x,top+68,z,3.8,68)
    }
  }
  const pos=new T.Vector3()
  for(let i=0;i<340;i++){
    const sector=i%2+1
    const start=course.portals[sector-1]
    const frame=sample(course,T.MathUtils.lerp(start,course.portals[sector],rand()))
    pos.copy(frame.p).addScaledVector(frame.up,1200*(rand()-.5))
      .addScaledVector(frame.right,(rand()<.5?1:-1)*(200+rand()*900))
    const size=4+Math.pow(rand(),3)*(sector===1?52:32)
    const length=sector===1?size*1.12:size*3.6
    if(anchors.some(p=>pos.distanceToSquared(p)<(length+95)**2))continue
    place(pieces[sector],pos.x,pos.y,pos.z,size,length,(rand()-.5)*1.8)
  }
  return pieces
}
