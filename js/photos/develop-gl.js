// Draws an edit with the graphics chip. The same shader makes the preview and the full-size photo, so they match.
// Large photos are drawn in tiles. Everything that needs a wide view of the photo (soft light, the subject, the blurred
// background) comes from small helper pictures, and fine detail always comes from the full-size photo.
import { makeCanvas } from '../images.js';

const HEAD = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 v; out vec4 o;
const vec3 Y = vec3(.2126,.7152,.0722);
uniform sampler2D uSrc, uGuide, uBlur;
vec3 lin(vec3 c){return mix(c/12.92,pow((c+.055)/1.055,vec3(2.4)),step(.04045,c));}
vec3 enc(vec3 c){c=max(c,0.);return mix(c*12.92,1.055*pow(c,vec3(1./2.4))-.055,step(.0031308,c));}
`;
const VERT = `#version 300 es
in vec2 p; out vec2 v; uniform vec4 uView; uniform float uUp;
void main(){v=uView.xy+p*uView.zw;gl_Position=vec4(p.x*2.-1.,(p.y*2.-1.)*uUp,0.,1.);}`;
// A round, lens-like blur. The subject is left out of the average, so it doesn't smear into the background.
const BLUR = HEAD + `uniform vec2 uR; uniform float uFine;
void main(){
  vec3 s=vec3(0.); float n=0.;
  for(int i=0;i<72;i++){
    float r=sqrt((float(i)+.5)/72.),a=float(i)*2.39996; vec2 u=v+vec2(cos(a),sin(a))*r*uR;
    vec3 c=texture(uSrc,u).rgb; float w=1.;
    if(uFine<.5){vec4 g=texture(uGuide,u); float m=clamp(g.b*dot(c,Y)+g.a,0.,1.); w=max(.002,1.-m)*(1.+2.*pow(dot(c,Y),6.));}
    s+=c*w; n+=w;
  }
  o=vec4(s/n,1.);
}`;
const MAIN = HEAD + `uniform vec4 uTile; uniform vec2 uPx,uSize,uSubject,uSun; uniform vec3 uGain,uDark,uBright;
uniform float exposure,shape,highlights,shadows,contrast,floorUp,light,around,beam,blur,pop,vibrance,saturation,tone,clarity,sharpen,vignette,grain,mono,uMid,uReach,uShow;
vec3 src(vec2 u){return texture(uSrc,(u-uTile.xy)/uTile.zw).rgb;}
float hash(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);}
float curve(float t,float g,float p){return t<p?p*pow(max(t,1e-5)/p,g):1.-(1.-p)*pow(max(1.-t,1e-5)/(1.-p),g);}
void main(){
  vec3 c=src(v); vec4 g=texture(uGuide,v); vec2 asp=uSize/min(uSize.x,uSize.y);
  float m=smoothstep(.12,.88,g.b*dot(c,Y)+g.a);
  // Detail: compared with the pixels right next to it, so it is always done at full size.
  float crisp=sharpen*.9+pop*1.1*m;
  if(crisp>0.){
    vec3 n=(src(v+vec2(uPx.x,0))+src(v-vec2(uPx.x,0))+src(v+vec2(0,uPx.y))+src(v-vec2(0,uPx.y)))*.25;
    float d=dot(c-n,Y); c+=clamp(d*crisp*1.6,-.09,.09)*smoothstep(.004,.02,abs(d));
  }
  if(blur>0.) c=mix(c,texture(uBlur,v).rgb,(1.-smoothstep(.15,.75,g.b*dot(src(v),Y)+g.a))*smoothstep(0.,.12,blur));   // when in doubt, sharp: a soft edge of hair looks worse than a sharp bit of background
  float L=dot(c,Y), base=clamp(g.r*L+g.g,0.,1.), detail=L-base;
  // Light, in photographic stops.
  float ev=exposure*2.;
  ev+=shape*clamp((base-uMid)*2.6,-.75,.75);
  ev+=shadows*1.5*(1.-smoothstep(0.,.55,base))+highlights*1.3*smoothstep(.4,1.,base);
  ev+=detail*(clarity*3.4+pop*m*1.1)*(1.-.5*smoothstep(.6,.95,L));
  float keep=smoothstep(0.,.22,base);               // what is already dark is darkened less
  ev+=light*m*(1.-.6*smoothstep(.45,.85,base))-around*(1.-m)*1.5*(.35+.65*keep);
  vec2 q=(v-mix(vec2(.5),uSubject,.35))*asp; ev-=vignette*1.7*smoothstep(.32,1.05,length(q))*(.4+.6*keep);
  vec3 haze=vec3(0.);
  if(beam>0.){
    vec2 a=uSun*asp,b=uSubject*asp,p=v*asp,d=b-a; float len=max(length(d),.05); d/=len;
    float t=dot(p-a,d)/len, w=mix(.09,.12+uReach*.75,clamp(t,0.,1.4)), side=dot(p-a,vec2(-d.y,d.x))/w;
    float ray=exp(-side*side)*smoothstep(-.18,.12,t)*(1.-.75*smoothstep(1.05,1.7,t));
    float pool=exp(-dot(p-b,p-b)/(uReach*uReach*1.3)), lit=max(ray*(1.-.35*clamp(t,0.,1.)),pool*.85);
    ev+=beam*(1.35*lit*(.3+.7*smoothstep(.06,.6,base))*(1.-.45*m*smoothstep(.45,.85,base))-.55*(1.-lit)*(1.-m*.8)*(.4+.6*keep));
    haze=vec3(1.,.9,.72)*beam*.05*ray*(1.-.7*clamp(t,0.,1.));
  }
  vec3 gain=uGain*exp2(ev), x=lin(c)*gain+haze;
  // Roll the brightest parts off gently, so extra light glows and does not turn into flat white.
  float peak=max(1.,max(gain.r,max(gain.g,gain.b))+max(haze.r,0.)), top=max(x.r,max(x.g,x.b));
  if(peak>1.&&top>.5){float s=(peak-.5)*2.,t=(top-.5)/(peak-.5),y=.5+.5*s*t/(1.+(s-1.)*t);x*=y/top;x=mix(x,vec3(y),clamp((top-1.)*.35,0.,.6));}
  vec3 e=enc(min(x,vec3(1.)));
  if(contrast!=0.){float k=exp2(contrast*(contrast>0.?.95:.6)),p=clamp(uMid,.32,.6);e=vec3(curve(e.r,k,p),curve(e.g,k,p),curve(e.b,k,p));}
  e=mix(vec3(floorUp*.13),vec3(1.),e);
  // Color
  float y=dot(e,Y); vec3 h=e-y; float amount=max(e.r,max(e.g,e.b))-min(e.r,min(e.g,e.b));
  float skin=smoothstep(.02,.12,e.r-e.g)*smoothstep(-.02,.06,e.g-e.b)*(1.-smoothstep(.35,.6,amount));
  h*=max(0.,1.+saturation+vibrance*(1.-smoothstep(.1,.65,amount))*(1.-.65*skin)); h*=1.-mono;
  e=y+h;
  e+=tone*(uDark*.17*(1.-smoothstep(.05,.62,y))*smoothstep(.02,.26,y)+uBright*.15*smoothstep(.3,.8,y)*(1.-smoothstep(.93,1.,y)));
  if(grain>0.){vec2 p=v*uSize*(1700./max(uSize.x,uSize.y));float n=noise(p)+.5*noise(p*2.1+17.)-.75;e+=n*grain*.2*(1.-.75*abs(2.*y-1.));}
  if(uShow>0.) e=mix(e,mix(e*.45,vec3(1.,.8,.12),m*.55),uShow);
  o=vec4(clamp(e+(hash(gl_FragCoord.xy)-.5)/255.,0.,1.),1.);
}`;

const hue = d => { const f = n => { const k = (n + d / 30) % 12; return .5 - .5 * Math.max(-1, Math.min(k - 3, 9 - k, 1)); }, c = [f(0), f(8), f(4)], y = c[0] * .2126 + c[1] * .7152 + c[2] * .0722; return c.map(v => v - y); };
const wide = () => matchMedia('(color-gamut: p3)').matches;

/** One canvas on the graphics chip. Throws when the browser can't do it. */
export function createRenderer(canvas = document.createElement('canvas')) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
  if (!gl) throw new Error('This browser can\'t edit light and color');
  if (wide()) try { gl.drawingBufferColorSpace = gl.unpackColorSpace = 'display-p3'; } catch { /* standard colors */ }
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
  const build = frag => {
    const pr = gl.createProgram();
    for (const [t, s] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) { const sh = gl.createShader(t); gl.shaderSource(sh, s); gl.compileShader(sh); if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(sh)); gl.attachShader(pr, sh); }
    gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(pr));
    const at = {}; return { pr, at: n => n in at ? at[n] : at[n] = gl.getUniformLocation(pr, n) };
  };
  const main = build(MAIN), soft = build(BLUR), quad = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  const tex = () => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, v); return t; };
  const T = { src: tex(), small: tex(), guide: tex(), half: tex(), blur: tex() }, frame = gl.createFramebuffer();
  let size = [1, 1], blurSize = [1, 1], blurred = null, version = 0;
  const bind = (unit, t) => { gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, t); };
  const picture = (t, c) => { bind(0, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c); };
  const samplers = p => { gl.uniform1i(p.at('uSrc'), 0); gl.uniform1i(p.at('uGuide'), 1); gl.uniform1i(p.at('uBlur'), 2); };
  function makeBlur(amount) {
    const key = `${version}|${Math.round(amount * 100)}`; if (blurred === key) return; blurred = key;
    gl.useProgram(soft.pr); samplers(soft); gl.uniform4f(soft.at('uView'), 0, 0, 1, 1); gl.uniform1f(soft.at('uUp'), 1); const [w, h] = blurSize, long = Math.max(w, h), r = (.002 + .02 * amount) * long;
    const pass = (from, to, rad, fine) => {
      bind(2, to); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); bind(2, null); bind(0, from); bind(1, T.guide);
      gl.bindFramebuffer(gl.FRAMEBUFFER, frame); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, to, 0); gl.viewport(0, 0, w, h);
      gl.uniform2f(soft.at('uR'), rad / w, rad / h); gl.uniform1f(soft.at('uFine'), fine); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    };
    pass(T.small, T.half, r, 0); pass(T.half, T.blur, Math.max(1, r * .22), 1); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  return {
    canvas, gl, get lost() { return gl.isContextLost(); }, most: Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 4096),
    /** The small copy of the whole picture, and the helper data that goes with it. */
    setPicture(small, guide, w, h) { size = [w, h]; blurSize = [small.width, small.height]; picture(T.small, small); this.setGuide(guide); },
    setGuide({ data, w, h }) { bind(1, T.guide); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA16F, w, h, 0, gl.RGBA, gl.FLOAT, data); version++; },
    /** Draws one part of the picture. part: { source canvas, tile: [x,y,w,h] of that canvas, view: [x,y,w,h] to draw }, both as fractions of the whole. */
    draw(val, place, { source = null, tile = [0, 0, 1, 1], view = [0, 0, 1, 1], width, height, show = 0 } = {}) {
      if (val.blur > 0) makeBlur(val.blur / 100);
      if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
      if (source) picture(T.src, source);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, width, height); gl.useProgram(main.pr); samplers(main);
      bind(0, source ? T.src : T.small); bind(1, T.guide); bind(2, T.blur);
      const u = (n, v) => gl.uniform1f(main.at(n), v), px = Math.max(1, Math.max(...size) / 2600), wm = val.warmth / 100, tn = val.tint / 100;
      gl.uniform1f(main.at('uUp'), -1); gl.uniform4f(main.at('uView'), ...view); gl.uniform4f(main.at('uTile'), ...tile); gl.uniform2f(main.at('uPx'), px / size[0], px / size[1]); gl.uniform2f(main.at('uSize'), ...size);
      gl.uniform2f(main.at('uSubject'), ...place.subject); gl.uniform2f(main.at('uSun'), ...place.sun); u('uReach', place.reach); u('uMid', place.mid); u('uShow', show);
      gl.uniform3f(main.at('uGain'), 2 ** (wm * .42 + tn * .1), 2 ** (-tn * .22), 2 ** (-wm * .55 + tn * .1));
      gl.uniform3f(main.at('uDark'), ...hue(val.pair.dark)); gl.uniform3f(main.at('uBright'), ...hue(val.pair.bright));
      for (const k of ['exposure', 'shape', 'highlights', 'shadows', 'contrast', 'light', 'around', 'beam', 'blur', 'pop', 'vibrance', 'saturation', 'tone', 'clarity', 'sharpen', 'vignette', 'grain', 'mono']) u(k, val[k] / 100);
      u('floorUp', val.floor / 100); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    },
    free() { gl.getExtension('WEBGL_lose_context')?.loseContext(); canvas.width = canvas.height = 1; },
  };
}

// ---------- Helper data ----------
/** Average of a square around every pixel, in one pass each way. */
function box(src, w, h, r) {
  const mid = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) { let s = 0, n = 0; const o = y * w; for (let x = -r; x < w; x++) { if (x + r < w) { s += src[o + x + r]; n++; } if (x - r - 1 >= 0) { s -= src[o + x - r - 1]; n--; } if (x >= 0) mid[o + x] = s / n; } }
  for (let x = 0; x < w; x++) { let s = 0, n = 0; for (let y = -r; y < h; y++) { if (y + r < h) { s += mid[(y + r) * w + x]; n++; } if (y - r - 1 >= 0) { s -= mid[(y - r - 1) * w + x]; n--; } if (y >= 0) out[y * w + x] = s / n; } }
  return out;
}
/** Guided filter: describes `p` as a·brightness + b in every small area, so its edges follow the photo's own edges at any size. */
function guided(I, p, w, h, r, eps) {
  const mul = (a, b) => a.map((v, i) => v * b[i]), mI = box(I, w, h, r), mp = p === I ? mI : box(p, w, h, r), II = box(mul(I, I), w, h, r), Ip = p === I ? II : box(mul(I, p), w, h, r);
  const a = new Float32Array(w * h), b = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) { a[i] = (Ip[i] - mI[i] * mp[i]) / (II[i] - mI[i] * mI[i] + eps); b[i] = mp[i] - a[i] * mI[i]; }
  return [box(a, w, h, r), box(b, w, h, r)];
}
const SIDE = 640;
/** Brightness of a small copy, and its broad light areas. Reused while the subject changes. */
export function prepare(small) {
  const k = Math.min(1, SIDE / Math.max(small.width, small.height)), w = Math.max(2, Math.round(small.width * k)), h = Math.max(2, Math.round(small.height * k)), c = makeCanvas(w, h);
  const g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.drawImage(small, 0, 0, w, h); const d = g.getImageData(0, 0, w, h).data, I = new Float32Array(w * h);
  for (let i = 0; i < I.length; i++) I[i] = (d[i * 4] * .2126 + d[i * 4 + 1] * .7152 + d[i * 4 + 2] * .0722) / 255;
  c.width = c.height = 0; const [a, b] = guided(I, I, w, h, Math.max(2, Math.round(Math.max(w, h) * .035)), .012);
  return { I, a, b, w, h, pixels: d };
}
/** mask: { data 0-1, w, h } from the subject finder, or null for a soft oval around the point. */
export function guideFor(prep, mask, { subject, reach }) {
  const { I, a, b, w, h } = prep, M = new Float32Array(w * h), out = new Float32Array(w * h * 4), short = Math.min(w, h);
  if (mask) for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const u = Math.max(0, Math.min(mask.w - 1.001, (x + .5) / w * mask.w - .5)), v = Math.max(0, Math.min(mask.h - 1.001, (y + .5) / h * mask.h - .5)), i = u | 0, j = v | 0, f = u - i, g = v - j, at = (p, q) => mask.data[q * mask.w + p];
    M[y * w + x] = (at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g;
  } else for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const d = Math.hypot((x + .5 - subject[0] * w) / short, (y + .5 - subject[1] * h) / short * .8) / reach; M[y * w + x] = d < .55 ? 1 : d > 1.5 ? 0 : (t => 1 - t * t * (3 - 2 * t))((d - .55) / .95); }
  const [ma, mb] = mask ? guided(I, M, w, h, Math.max(2, Math.round(Math.max(w, h) * .0025)), .004) : [new Float32Array(w * h), M];
  // Brightness alone can't follow every edge: dark hair on a dark wall would fade into it. Where the two disagree over more than a few pixels, the outline wins,
  // and single hairs keep the fine edge.
  if (mask) { const miss = box(M.map((v, i) => v - Math.min(1, Math.max(0, ma[i] * I[i] + mb[i]))), w, h, 1); for (let i = 0; i < mb.length; i++) mb[i] += miss[i]; }
  for (let i = 0; i < M.length; i++) { out[i * 4] = a[i]; out[i * 4 + 1] = b[i]; out[i * 4 + 2] = ma[i]; out[i * 4 + 3] = mb[i]; }
  return { data: out, w, h };
}
