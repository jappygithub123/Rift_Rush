import * as T from 'three'
import { sample } from './race.js'
import { dimensionColors } from './worlds.js'

// Both the physical apertures and the view through them use this exact plane.
export function aperture(course, s) {
  const { p, up, forward, right, width } = sample(course, s)
  return {
    center: p.clone().addScaledVector(up, width * .31),
    radius: width * .79,
    forward, right, up,
  }
}

const vertex = /* glsl */ `
  varying vec2 st;
  varying vec3 normalView;
  void main() {
    st = uv;
    normalView = normalMatrix * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
  }`

const casing = /* glsl */ `
  varying vec2 st;
  varying vec3 normalView;
  uniform vec3 destination, source;
  uniform float seconds, band, beat;
  void main() {
    float a = st.x * 6.2831853;
    float cell = abs(fract(st.x * (band==0. ? 12. : 8.))-.5);
    float slat = abs(fract(st.x * 144.)-.5);
    if(band!=0. && cell>.43) discard;
    vec3 n=normalize(normalView);
    float u=cos(st.y*6.2831853);
    vec3 neon=mix(source,destination,band>1.?.2:.92);
    vec3 c=vec3(.017,.016,.047) + vec3(.14,.17,.22) * pow(abs(n.y),3.);
    c += vec3(.45,.5,.68)*pow(abs(dot(n,normalize(vec3(.32,.54,.75)))),22.);
    float edge=1.-smoothstep(.07,.105,abs(abs(u)-.65));
    float led=(1.-smoothstep(.22,.26,abs(u)))*step(.13,slat);
    float pulse=pow(.5+.5*cos(a*6.-3.2*seconds),6.);
    if (cell>.433) c*=.14;
    if (band==0.) led=max(led,step(.35,cell)*.65);
    c += (neon+.17)*(edge+led*(.9+1.6*pulse+beat*.24));
    c += neon * (.06+.22*pulse);
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }`

const vortex = /* glsl */ `
  varying vec2 st;
  uniform vec3 destination, source;
  uniform float seconds, beat;
  float flare(float d,float w) { return w*w/(w*w+d*d); }
  void main() {
    vec2 p=(st-.5)*3.;
    float r=length(p);
    float a=atan(p.y,p.x);
    float twist=5.*a + 15.*r - seconds*2.35;
    float warp=.024*sin(3.*a+seconds*1.41)+.018*sin(twist*2.);
    float d=r-.938-warp;
    float sparks=pow(.5+.5*cos(31.*a+67.*r-seconds*4.),12.);
    float jet=.5+.5*sin(twist + .8*sin(a*7.+seconds));
    float plume=flare(d+.075*jet,.08+.10*jet);
    vec3 c=destination*(.22+.13*beat)*plume;
    c+=mix(destination,source,.35)*flare(d+.041*sin(twist*3.),.011)*.72;
    c+=destination*flare(d+.11*jet,.01)*(.3+.4*jet);
    c+=(destination+.46)*flare(r-.967,.016)*1.3;
    c+=source*flare(r-1.11,.051)*(.38+.55*sparks);
    c+=(source+.26)*flare(r-1.31,.003)*step(.4,fract(a*2.864789+seconds*.15));
    c+=(destination+.24)*flare(sin(twist),.082)*flare(r-1.1,.23);
    // The driving line stays transparent, including the instant of passage.
    float falloff=smoothstep(.57,.84,r)*(1.-smoothstep(1.21,1.49,r));
    gl_FragColor=vec4(c,falloff);
    #include <colorspace_fragment>
  }`

const particleVertex = /* glsl */ `
  uniform float seconds, radius;
  varying float phase;
  void main() {
    float t=fract(position.z+seconds*(.18+.1*position.y));
    float a=6.2831853*position.x+1.8*t+seconds*.32;
    float r=radius*(.86+t*(.4+.68*position.y));
    vec3 p=vec3(r*cos(a),r*sin(a),(position.y-.5)*14.+t*11.);
    vec4 eye=modelViewMatrix*vec4(p,1.);
    gl_Position=projectionMatrix*eye;
    gl_PointSize=clamp((92.+position.y*185.)/max(-eye.z,1.),1.,15.);
    phase=sin(t*3.14159265);
  }`

const spark = /* glsl */ `
  varying float phase;
  uniform vec3 destination,source;
  void main() {
    vec2 p=gl_PointCoord*2.-1.;
    float k=max(0.,1.-dot(p,p));
    gl_FragColor=vec4(mix(destination,source,phase*.6)+.45,phase*k*k);
    #include <colorspace_fragment>
  }`

function gateway(course, s, index) {
  const { center, radius, right, up, forward } = aperture(course,s)
  const group = new T.Group()
  group.name = 'Prisma ' + (index+1)
  group.position.copy(center)
  group.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(right, up, forward.clone().negate()))
  const uniforms = {
    seconds:{value:0}, beat:{value:0}, radius:{value:radius},
    destination:{value:new T.Color(dimensionColors[index+1])},
    source:{value:new T.Color(dimensionColors[index])},
  }
  const rings = [[1,.047,0],[1.16,.058,3.8],[1.34,.04,-6.8]].map(([r,w,z], i) => {
    const mesh = new T.Mesh(new T.TorusGeometry(radius*r,radius*w,12,128), new T.ShaderMaterial({
      vertexShader:vertex, fragmentShader:casing, uniforms:{...uniforms,band:{value:i}},
    }))
    mesh.position.z = z
    group.add(mesh)
    return mesh
  })
  const additive = {uniforms, transparent:true, depthWrite:false, blending:T.AdditiveBlending}
  const glow = new T.Mesh(new T.RingGeometry(radius*.57,radius*1.5,160),new T.ShaderMaterial({
    ...additive, vertexShader:vertex, fragmentShader:vortex, side:T.DoubleSide, forceSinglePass:true,
  }))
  const seeds = new T.BufferGeometry()
  seeds.setAttribute('position',new T.Float32BufferAttribute(
    Array.from({length:3*620},(_,j) => ((j*997 + j*j*503) % 4099)/4099),3))
  seeds.boundingSphere = new T.Sphere(new T.Vector3(),radius*2.2)
  const particles = new T.Points(seeds,new T.ShaderMaterial({
    ...additive, vertexShader:particleVertex, fragmentShader:spark,
  }))
  group.add(glow,particles)
  return {group, s, uniforms, rings, particles}
}

export function createPortals(scene,course) {
  const gates = course.portals.map((s,i) => gateway(course,s,i))
  for (const { group } of gates) scene.add(group)
  return {
    update(state,time,beat,calm) {
      for (const { group, s, uniforms, rings, particles } of gates) {
        group.visible = state.s > s-850 && state.s < s+175
        if (!group.visible) continue
        uniforms.seconds.value = calm ? 0 : time
        uniforms.beat.value = calm ? 0 : beat
        particles.visible = !calm
        rings[1].rotation.z = calm ? 0 : time*.24
        rings[2].rotation.z = calm ? 0 : -.17*time
      }
    },
    hide() { for (const g of gates) g.group.visible = false },
    dispose() {
      for (const { group } of gates) {
        scene.remove(group)
        for (const mesh of group.children) {
          mesh.geometry.dispose()
          mesh.material.dispose()
        }
      }
    },
  }
}
