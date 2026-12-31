import * as T from 'three'

// A direction-only sky. The accretion disc is seen edge-on through two lensed arcs.
const fragmentShader = /* glsl */ `
varying vec3 dir;
uniform sampler2D field;
uniform float time;
uniform vec3 sun;

float n(vec2 p) { return texture2D(field, p / 256.).r; }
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
}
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
  return (time,aspect) => {
    uniforms.time.value = time
    uniforms.sun.value.set(Math.min(.39,aspect*.225)-.064,aspect<.94?.04:.185,-1).normalize()
  }
}
