/* Мех без библиотек. Стена: луч идёт сквозь слои волосков. Alina: шары из многих прозрачных оболочек.
   Всё, у чего есть data-fur="цвет,длина,скругление", вырастает из стены мехом своего цвета. */
const canvas = document.getElementById('fur'), stage = document.getElementById('stage'), title = document.getElementById('title');
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, powerPreference: 'high-performance' });
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const Fur = window.Fur = { dirty: true, talk: 0, close: false, burst() {}, circle: null, scale: 1, dense: 1, queue: [] };

const UNDER = `#version 300 es
precision highp float; out vec4 o; uniform vec2 res; uniform float px; uniform sampler2D tint, len; uniform vec4 blob;
void main(){ vec2 p = vec2(gl_FragCoord.x,res.y*px-gl_FragCoord.y)/px, u = p/res, b = (p-blob.xy)/blob.zw; float l = texture(len,u).r;
  o = vec4(texture(tint,u).rgb*mix(.99,.88,smoothstep(.2,.5,l))*(1.-.35*exp(-dot(b,b)*2.2)),1); }`;
// Одна пушинка: тонкая изогнутая лента из 9 вершин. Растёт снизу вверх по рядам, чтобы верхние ложились на нижние
const HAIR_V = `#version 300 es
precision highp float; out vec4 C; out float E;
uniform vec2 res; uniform float t, gap, reach; uniform ivec2 grid; uniform sampler2D hair, soft, comb, tint, len; uniform vec4 blob;
void main(){
  int id = gl_InstanceID, row = grid.y-1-id/grid.x, cl = id%grid.x;
  vec4 r = texelFetch(hair,ivec2((cl+row*37)&255,(row+cl/256*91)&255),0), r2 = texelFetch(hair,ivec2((cl*3+row*59+11)&255,(row*5+cl/85+7)&255),0);
  vec2 root = (vec2(cl,row)+r.xy*1.6-.3)*gap-vec2(0,30), u = clamp(root/res,.001,.999);
  float l = textureLod(len,u,0.).r; vec3 c = textureLod(comb,u,0.).xyz, base = textureLod(tint,u,0.).rgb;
  vec2 push = (c.xy-.5)*3.2; if(length(push)<.03) push = vec2(0);
  vec2 lock = textureLod(soft,mat2(.8,.6,-.6,.8)*root/760.,0.).xy-.5, big = textureLod(soft,root/2100.+t*.005,0.).xy-.5;
  vec2 dir = vec2(.12,.62)+lock*1.5+big*.8+(r2.xy-.5)*.75+push*1.7+vec2(sin(t*.9+root.x*.01+root.y*.006),0)*.09;
  dir /= max(length(dir),.001); vec2 side = vec2(-dir.y,dir.x);
  float k = float(gl_VertexID/2)/4., s = float(gl_VertexID&1)*2.-1., L = reach*l*l*(.55+.7*r.z)+5.*l; if(gl_VertexID==8) s = 0.;
  L *= 1.-.25*c.z;
  vec2 v = root+dir*L*k+side*L*k*k*(r2.z-.5)*.75; v += side*s*mix(1.15,.45,k);
  float plush = smoothstep(.15,.5,l), sheen = dot(dir,normalize(vec2(-.5,-.85))); vec2 b = (root-blob.xy)/blob.zw;
  vec3 col = base*mix(1.,mix(.88,1.1,k)*(1.+(r.w-.5)*.2),mix(.35,1.,plush));
  col *= 1.+(sheen+.75)*.11*plush-c.z*.1*plush; col = mix(col,vec3(1.,.86,.96),plush*k*k*(.12+.3*step(.8,r2.w)));
  C = vec4(col*(1.-.35*exp(-dot(b,b)*2.2)),mix(.95,.4,k)); E = s;
  gl_Position = vec4(v.x/res.x*2.-1.,1.-v.y/res.y*2.,0,1);
}`;
const HAIR_F = `#version 300 es
precision mediump float; in vec4 C; in float E; out vec4 o; void main(){ o = vec4(C.rgb,C.a*(1.-.45*E*E)); }`;
const PART_V = `#version 300 es
layout(location=0) in vec3 p; out vec3 P, W, Nn; out float H;
uniform mat3 R, Q; uniform vec3 c, r, cam; uniform vec2 view; uniform float shells, fur, t, kind; uniform vec3 touch; uniform vec2 drag;
void main(){
  P = p; H = shells>1. ? float(gl_InstanceID)/(shells-1.) : 0.;
  vec3 n = R*Q*normalize(p/r); float l = fur;
  if(kind>.5&&kind<1.5) l *= 1.-.72*smoothstep(.55,.92,dot(p,normalize(vec3(0,.02,1))));
  vec3 v = R*(c+Q*(p*r)) + n*l*H;
  v += vec3(sin(t*1.3+p.y*4.)*.03,-.34,0)*l*H*H;
  float w = exp(-dot(v.xy-touch.xy,v.xy-touch.xy)*5.)*step(0.,v.z+.3);
  v.xy += drag*w*H*H*l*1.6; v -= n*w*touch.z*H*l*.6;
  W = v; Nn = n; v -= cam; float d = -v.z;
  gl_Position = vec4(v.xy*view,(d*20.1-4.)/19.9,d);
}`;
const PART_F = `#version 300 es
precision highp float; in vec3 P, W, Nn; in float H; out vec4 o;
uniform sampler2D hair, soft; uniform vec3 color; uniform float kind, dens, look; uniform vec2 gaze;
void main(){
  vec3 n = normalize(Nn); float lit = .62+.42*dot(n,normalize(vec3(-.4,.75,.6)));
  if(kind>1.5){
    if(kind<2.5){ // глаз
      vec2 e = P.xy-gaze*.2; float d = length(e*vec2(1.,.92));
      vec3 k = mix(vec3(.13,.02,.09),vec3(.62,.1,.36),smoothstep(.35,-.75,e.y)*smoothstep(.3,.6,d));
      k = mix(k,vec3(.1,.01,.06),smoothstep(.82,.95,length(P.xy)));
      k += smoothstep(.27,.22,length(P.xy-vec2(-.3,.42)))+.75*smoothstep(.13,.09,length(P.xy-vec2(.32,-.3)));
      o = vec4(k,1); return; }
    if(kind<3.5){ // рот
      if(P.y>.12) discard; float tongue = smoothstep(.62,.5,length(P.xy-vec2(0,-.85)));
      o = vec4(mix(vec3(.4,.02,.16),vec3(1.,.42,.55),tongue),1); return; }
    o = vec4(color*lit+pow(max(0.,dot(n,normalize(vec3(-.3,.7,.7)))),24.)*.6,1); return;
  }
  vec3 a = abs(P); vec2 uv = a.z>=a.x&&a.z>=a.y ? P.xy/a.z : a.x>=a.y ? P.zy/a.x+7. : P.xz/a.y+13.;
  uv += (texture(soft,uv*.35).xy-.5)*.3*H;
  vec2 cell = floor(uv*dens), f = fract(uv*dens)-.5; vec4 r = texture(hair,(cell+.5)/256.);
  float k = H/(.45+.55*r.r); if(H>0.&&(k>1.||length(f-(r.gb-.5)*.4)>.68*(1.-k*k)+.1)) discard;
  vec3 base = color;
  if(kind>.5){
    base = mix(base,vec3(1.,.93,.95),smoothstep(.66,.88,dot(P,normalize(vec3(0,-.12,1)))));
    vec2 ch = vec2(abs(P.x)-.56,P.y+.12); base = mix(base,vec3(1.,.42,.62),.75*exp(-dot(ch,ch)*42.)*step(0.,P.z)); }
  vec3 k3 = base*mix(.6,1.08,k)*mix(.76,1.12,lit)*(1.+(r.a-.5)*.2);
  k3 += vec3(1.,.7,.82)*pow(1.-max(0.,n.z),2.5)*.34*k;
  o = vec4(k3,1);
}`;

let wall, coat, part, W = 0, H = 0, tex = {}, sphere, ball;
const tintC = document.createElement('canvas'), lenC = document.createElement('canvas'), tx = tintC.getContext('2d'), lx = lenC.getContext('2d');
function program(v, f) {
  const p = gl.createProgram();
  for (const [k, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) {
    const x = gl.createShader(k); gl.shaderSource(x, s); gl.compileShader(x);
    if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x);
  }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
  const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
  for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a] = gl.getUniformLocation(p, a); }
  return { p, u };
}
function texture(unit, filter, wrap) {
  const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, x);
  for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, filter], [gl.TEXTURE_MAG_FILTER, filter], [gl.TEXTURE_WRAP_S, wrap], [gl.TEXTURE_WRAP_T, wrap]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
  return unit;
}
function bytes(unit, w, h, data) { gl.activeTexture(gl.TEXTURE0 + unit); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data); }
function setup() {
  wall = program(`#version 300 es\nvoid main(){vec2 p=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(p,0,1);}`, UNDER);
  coat = program(HAIR_V, HAIR_F);
  part = program(PART_V, PART_F);
  tex = { hair: texture(0, gl.NEAREST, gl.REPEAT), soft: texture(1, gl.LINEAR, gl.REPEAT), comb: texture(2, gl.LINEAR, gl.CLAMP_TO_EDGE), tint: texture(3, gl.LINEAR, gl.CLAMP_TO_EDGE), len: texture(4, gl.LINEAR, gl.CLAMP_TO_EDGE) };
  bytes(0, 256, 256, Uint8Array.from({ length: 262144 }, () => Math.random() * 256));
  // мягкий шум: крупные пряди. Плавно сшит по краям
  const n = 64, g = Array.from({ length: 2 }, () => Float32Array.from({ length: 64 }, Math.random)), s = new Uint8Array(n * n * 4);
  const at = (a, x, y) => { const X = x / 8, Y = y / 8, i = X | 0, j = Y | 0, e = v => v * v * (3 - 2 * v), u = e(X - i), v = e(Y - j), q = (i, j) => a[(j & 7) * 8 + (i & 7)]; return (q(i, j) * (1 - u) + q(i + 1, j) * u) * (1 - v) + (q(i, j + 1) * (1 - u) + q(i + 1, j + 1) * u) * v; };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = (y * n + x) * 4; s[i] = at(g[0], x, y) * 255; s[i + 1] = at(g[1], x, y) * 255; s[i + 3] = 255; }
  bytes(1, n, n, s);
  const v = [], ix = [], A = 40, B = 26;
  for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) { const a = i / A * 2 * Math.PI, b = j / B * Math.PI; v.push(Math.sin(b) * Math.cos(a), Math.cos(b), Math.sin(b) * Math.sin(a)); if (i < A && j < B) { const k = j * (A + 1) + i; ix.push(k, k + 1, k + A + 1, k + 1, k + A + 2, k + A + 1); } }
  ball = gl.createVertexArray(); gl.bindVertexArray(ball);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(v), gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(ix), gl.STATIC_DRAW);
  sphere = ix.length; Fur.dirty = true;
}

/* ---------- какие места стены какого цвета и длины ---------- */
function paint() {
  const k = .5, w = Math.ceil(W * k), h = Math.ceil(H * k), log = document.getElementById('log');
  for (const c of [tintC, lenC]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
  for (const c of [tx, lx]) { c.setTransform(k, 0, 0, k, 0, 0); }
  const g = tx.createLinearGradient(0, 0, W, H); g.addColorStop(0, '#ffabdf'); g.addColorStop(.55, '#ff98d6'); g.addColorStop(1, '#ff8acd');
  tx.fillStyle = g; tx.fillRect(0, 0, W, H); lx.fillStyle = 'rgb(178,178,178)'; lx.fillRect(0, 0, W, H);
  const grey = l => `rgb(${l * 255 | 0},${l * 255 | 0},${l * 255 | 0})`;
  const r = title.getBoundingClientRect(), st = getComputedStyle(title);
  for (const [c, f] of [[tx, '#e0216f'], [lx, grey(.5)]]) { c.font = `${st.fontWeight} ${st.fontSize} ${st.fontFamily}`; c.letterSpacing = st.letterSpacing; c.textBaseline = 'alphabetic'; c.fillStyle = c.strokeStyle = f; c.lineJoin = 'round'; if (c === lx) { c.strokeStyle = grey(.34); c.lineWidth = Math.max(20, r.height * .16); c.strokeText('Alina', r.left + parseFloat(st.paddingLeft), r.top + r.height * .86); } c.fillText('Alina', r.left + parseFloat(st.paddingLeft), r.top + r.height * .86); }
  const L = log.getBoundingClientRect();
  for (const e of document.querySelectorAll('[data-fur]')) {
    const b = e.getBoundingClientRect(), [color, len, rad] = e.dataset.fur.split(','), inside = log.contains(e);
    if (!b.width || b.bottom < 0 || b.top > H || inside && (b.bottom < L.top || b.top > L.bottom)) continue;
    for (const [c, f] of [[tx, color], [lx, grey(+len)]]) {
      c.save(); if (inside) { c.beginPath(); c.rect(L.left - 20, L.top, L.width + 40, L.height); c.clip(); }
      c.fillStyle = f; c.beginPath(); c.roundRect(b.left, b.top, b.width, b.height, Math.min(+rad, b.height / 2, b.width / 2)); if (c === lx) { c.strokeStyle = grey(.36); c.lineWidth = 34; c.stroke(); } c.fill(); c.restore();
    }
  }
  for (const [u, c] of [[3, tintC], [4, lenC]]) { gl.activeTexture(gl.TEXTURE0 + u); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, c); }
}

/* ---------- примятый мех: помнит руку и медленно распрямляется ---------- */
const GW = 112, GH = 70, dx = new Float32Array(GW * GH), dy = dx.slice(), vx = dx.slice(), vy = dx.slice(), pr = dx.slice(), out = new Uint8Array(GW * GH * 4);
function each(x, y, R, f) {
  const cw = W / GW, ch = H / GH;
  for (let j = Math.max(0, (y - R) / ch | 0); j <= Math.min(GH - 1, (y + R) / ch); j++) for (let i = Math.max(0, (x - R) / cw | 0); i <= Math.min(GW - 1, (x + R) / cw); i++) {
    const a = (i + .5) * cw - x, b = (j + .5) * ch - y, d = Math.hypot(a, b) / R; if (d < 1) f(j * GW + i, (1 - d * d) ** 2, a, b, d);
  }
}
function stroke(x, y, mx, my, down) {
  const n = Math.max(1, Math.ceil(Math.hypot(mx, my) / 22)), R = down ? 92 : 70, g = (down ? .05 : .034);
  for (let s = 1; s <= n; s++) each(x - mx * (1 - s / n), y - my * (1 - s / n), R, (i, w) => { dx[i] += mx / n * g * w; dy[i] += my / n * g * w; const m = Math.hypot(dx[i], dy[i]); if (m > 1.35) { dx[i] *= 1.35 / m; dy[i] *= 1.35 / m; } vx[i] *= 1 - w; vy[i] *= 1 - w; pr[i] = Math.max(pr[i], w * (down ? 1 : .55)); });
}
Fur.burst = (x, y, R = 130, f = 9) => each(x, y, R, (i, w, a, b, d) => { const m = Math.hypot(a, b) || 1, q = Math.sin(d * Math.PI) * f; vx[i] += a / m * q; vy[i] += b / m * q; });
function relax(dt) {
  const k = 5.5, c = 2.6;
  for (let i = 0; i < dx.length; i++) {
    vx[i] += (-k * dx[i] - c * vx[i]) * dt; vy[i] += (-k * dy[i] - c * vy[i]) * dt; dx[i] += vx[i] * dt; dy[i] += vy[i] * dt; pr[i] *= 1 - .9 * dt;
    const o = i * 4; out[o] = 127.5 + dx[i] / 1.6 * 127.5; out[o + 1] = 127.5 + dy[i] / 1.6 * 127.5; out[o + 2] = pr[i] * 255; out[o + 3] = 255;
  }
  bytes(2, GW, GH, out);
}

/* ---------- Alina ---------- */
const hand = { x: 0, y: 0, on: false, mx: 0, my: 0, touch: 0, pet: 0, down: false }, me = { yaw: 0, pitch: 0, blink: 0, next: 2, hop: 0 };
const I = [1, 0, 0, 0, 1, 0, 0, 0, 1], rz = a => [Math.cos(a), Math.sin(a), 0, -Math.sin(a), Math.cos(a), 0, 0, 0, 1];
let last = null;
addEventListener('pointermove', e => {
  if (last && last.id === e.pointerId) { const mx = e.clientX - last.x, my = e.clientY - last.y; stroke(e.clientX, e.clientY, mx, my, e.buttons > 0); hand.mx += mx; hand.my += my; if (over()) hand.pet = Math.min(1.6, hand.pet + Math.hypot(mx, my) * .0022); }
  last = { id: e.pointerId, x: e.clientX, y: e.clientY }; hand.x = e.clientX; hand.y = e.clientY; hand.on = true;
}, { passive: true });
addEventListener('pointerdown', e => { last = { id: e.pointerId, x: e.clientX, y: e.clientY }; hand.x = e.clientX; hand.y = e.clientY; hand.on = hand.down = true; Fur.burst(e.clientX, e.clientY); if (over()) { me.hop = 1; Fur.onpet?.(); } }, { passive: true });
for (const n of ['pointerup', 'pointercancel']) addEventListener(n, e => { hand.down = false; if (e.pointerType === 'touch') { last = null; hand.on = false; } });
document.documentElement.addEventListener('pointerleave', () => { last = null; hand.on = false; });
const box = () => { const b = stage.getBoundingClientRect(), m = W <= 820, t = title.getBoundingClientRect(), top = m ? b.top : Math.min(t.bottom - t.height * .25, b.bottom - 240); return { x: b.left + (m ? b.width * .3 : 0), y: top, w: b.width * (m ? .7 : 1), h: b.bottom - top }; };
const over = () => { const b = box(), s = Math.min(b.w, b.h); return hand.on && Math.hypot(hand.x - b.x - b.w / 2, hand.y - b.y - b.h * .53) < s * .43; };

function draw(view, cam, t, wide) {
  const u = part.u, a = me.yaw, b = me.pitch, ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), breathe = Math.sin(t * 1.7) * .012, hop = Math.sin(me.hop * Math.PI) * .13;
  gl.useProgram(part.p); gl.enable(gl.DEPTH_TEST); gl.enable(gl.CULL_FACE); gl.frontFace(gl.CCW);
  gl.uniformMatrix3fv(u.R, false, [ca, sa * sb, -sa * cb, 0, cb, sb, sa, -ca * sb, ca * cb]);
  gl.uniform1i(u.hair, 0); gl.uniform1i(u.soft, 1); gl.uniform1f(u.t, calm ? 0 : t); gl.uniform2f(u.view, ...view); gl.uniform3f(u.cam, cam[0], cam[1] - hop, cam[2]);
  gl.uniform3f(u.touch, wide ? hand.wx || 0 : 9, wide ? hand.wy || 0 : 9, hand.touch); gl.uniform2f(u.drag, hand.dx || 0, hand.dy || 0); gl.uniform2f(u.gaze, me.yaw * 1.6, -me.pitch * 1.6);
  const one = (kind, c, r, color = [1, 1, 1], fur = 0, n = 1, dens = 40, q = I) => {
    gl.uniform1f(u.kind, kind); gl.uniform3f(u.c, ...c); gl.uniform3f(u.r, ...r); gl.uniform3f(u.color, ...color); gl.uniform1f(u.fur, fur); gl.uniform1f(u.shells, n); gl.uniform1f(u.dens, dens); gl.uniformMatrix3fv(u.Q, false, q);
    gl.drawElementsInstanced(gl.TRIANGLES, sphere, gl.UNSIGNED_SHORT, 0, n);
  };
  const pink = [1, .62, .84], deep = [.93, .16, .47], n = Fur.scale < .8 ? 13 : 18, happy = Math.min(1, Math.max(0, hand.pet - .35) * 2.2), wave = Math.sin(t * 2.1) * .06;
  one(1, [0, 0, 0], [1.08, 1 + breathe, 1], pink, .46, n, 56);
  for (const s of [-1, 1]) {
    const e = rz(-s * (.42 + wave * .5 + happy * .16));
    one(0, [s * .66, 1.0, -.05], [.27, .46, .17], pink, .17, n * .7 | 0, 22, e);
    one(0, [s * .67, 1.02, .1], [.14, .3, .1], [1, .5, .68], .07, 10, 20, e);
    one(0, [s * 1.12, -.28 + s * wave + happy * .12, .42], [.25, .34, .25], [1, .8, .88], .15, n * .7 | 0, 20, rz(s * (.55 + happy * .5)));
    one(0, [s * .44, -1.02, .42], [.36, .23, .4], [1, .8, .88], .14, n * .7 | 0, 22);
  }
  const bow = [-.62, 1.0, .5];
  for (const s of [-1, 1]) one(0, [bow[0] + s * .2, bow[1] + s * .06, bow[2]], [.2, .15, .1], deep, .07, 12, 18, rz(s * .35 + .25));
  one(4, [bow[0], bow[1], bow[2] + .12], [.085, .09, .08], [.8, .08, .36]);
  const open = Math.max(.1, 1 - Math.max(me.blink, happy));
  for (const s of [-1, 1]) one(2, [s * .36, .13, 1.08], [.165, .2 * open, .07], [1, 1, 1], 0, 1, 1, rz(s * .06));
  one(4, [0, -.05, 1.14], [.06, .042, .05], [.95, .3, .52]);
  one(3, [0, -.13, 1.12], [.12 + Fur.talk * .02, .07 + Fur.talk * .13 + happy * .05, .05]);
}
let then = 0, slow = 0, fast = 0, frames = 0;
function frame(now) {
  requestAnimationFrame(frame); if (document.hidden || gl.isContextLost()) return;
  const raw = (now - then) / 1000, dt = Math.min(.033, raw), t = now / 1000; then = now; frames++;
  // слабая видеокарта: рисуем меньше точек, а не дёргаемся
  if (frames > 12 && raw < .3) { slow = raw > .036 ? slow + (raw > .1 ? 4 : 1) : Math.max(0, slow - .5); if (slow > 24 && Fur.scale > .6) { Fur.scale -= .14; Fur.dense = Math.max(.6, Fur.dense - .14); slow = 0; size(); } }
  if (innerWidth !== W || innerHeight !== H) size();
  if (Fur.dirty) { Fur.dirty = false; paint(); }
  relax(dt);
  const b = box(), fit = 1 - Math.pow(.02, dt), asp = b.w / b.h, f = 3.05, view = [f * Math.min(1, 1 / asp), f * Math.min(1, asp)];
  hand.dx = (hand.dx || 0) * (1 - 3.2 * dt) + hand.mx * .02; hand.dy = (hand.dy || 0) * (1 - 3.2 * dt) - hand.my * .02; hand.mx = hand.my = 0;
  const dl = Math.hypot(hand.dx, hand.dy); if (dl > 1) { hand.dx /= dl; hand.dy /= dl; }
  const on = over(); hand.touch += ((on ? (hand.down ? 1 : .5) : 0) - hand.touch) * fit; hand.pet = Math.max(0, hand.pet - dt * (on ? .22 : .6)); Fur.petting = on && hand.pet > .35;
  if (on) { hand.wx = ((hand.x - b.x) / b.w * 2 - 1) * 5 / view[0]; hand.wy = (1 - (hand.y - b.y) / b.h * 2) * 5 / view[1] - .02; }
  const tx_ = hand.on ? Math.max(-1, Math.min(1, (hand.x - b.x - b.w / 2) / W * 1.7)) : Math.sin(t * .4) * .3, ty_ = hand.on ? Math.max(-1, Math.min(1, (hand.y - b.y - b.h / 2) / H * 1.5)) : 0;
  me.yaw += (tx_ * .5 - me.yaw) * fit * .6; me.pitch += (ty_ * .28 - me.pitch) * fit * .6; me.hop = Math.max(0, me.hop - dt * 2.4);
  me.next -= dt; me.blink = me.next < .16 ? Math.sin(Math.max(0, me.next) / .16 * Math.PI) : 0; if (me.next < 0) me.next = 2 + Math.random() * 3.5;
  const s = canvas.width / W;
  if (!Fur.circle && Fur.queue.length) { Fur.circle = Fur.queue.shift(); Fur.once = true; } // обложки старых кружков, по одной за кадр
  if (Fur.circle) { // крупный план для видеосообщения: снимаем и переносим в кружок
    const n = Math.min(300, canvas.width, canvas.height); gl.viewport(0, 0, n, n); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, 0, n, n); gl.clearColor(.86, .3, .55, 1); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.SCISSOR_TEST);
    draw([3.2, 3.2], [Math.sin(t * .7) * .06, .18, 5.1], t, false); const c = Fur.circle; c.width = c.height = n; c.getContext('2d').drawImage(canvas, 0, canvas.height - n, n, n, 0, 0, n, n); if (Fur.once) { Fur.once = false; Fur.circle = null; }
  }
  gl.viewport(0, 0, canvas.width, canvas.height); gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.useProgram(wall.p);
  const u = wall.u; gl.uniform2f(u.res, W, H); gl.uniform1f(u.px, s); for (const k in tex) if (u[k]) gl.uniform1i(u[k], tex[k]);
  const m = Math.min(b.w, b.h); gl.uniform4f(u.blob, b.x + b.w / 2 + m * .05, b.y + b.h * .62, m * .5, m * .5);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  const h = coat.u, gap = Math.max(W <= 820 ? 3.6 : 4.6, Math.sqrt(W * H / 46000)) / Math.sqrt(Fur.dense), cols = Math.ceil(W / gap) + 1, rows = Math.ceil((H + 30) / gap) + 1;
  gl.useProgram(coat.p); gl.uniform2f(h.res, W, H); gl.uniform1f(h.t, calm ? 0 : t); gl.uniform1f(h.gap, gap); gl.uniform1f(h.reach, W <= 820 ? 46 : 74); gl.uniform2i(h.grid, cols, rows); for (const k in tex) gl.uniform1i(h[k], tex[k]);
  gl.uniform4f(h.blob, b.x + b.w / 2 + m * .05, b.y + b.h * .62, m * .5, m * .5);
  gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); gl.bindVertexArray(null); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 9, cols * rows); gl.bindVertexArray(ball); gl.disable(gl.BLEND);
  gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.viewport(b.x * s, (H - b.y - b.h) * s, b.w * s, b.h * s); draw(view, [0, .08, 6], t, true);
}
function size() { W = innerWidth; H = innerHeight; const s = Fur.scale * Math.min(1.25, devicePixelRatio || 1); canvas.width = Math.round(W * s); canvas.height = Math.round(H * s); Fur.dirty = true; }
if (gl) {
  setup(); size(); requestAnimationFrame(frame);
  canvas.addEventListener('webglcontextlost', e => e.preventDefault()); canvas.addEventListener('webglcontextrestored', setup);
  document.fonts.load('900 100px Unbounded').finally(() => Fur.dirty = true); document.fonts.ready.then(() => Fur.dirty = true);
  addEventListener('resize', () => Fur.dirty = true); document.getElementById('log').addEventListener('scroll', () => Fur.dirty = true, { passive: true });
  new ResizeObserver(() => Fur.dirty = true).observe(document.getElementById('log'));
} else { title.style.color = '#d62878'; document.body.insertAdjacentHTML('beforeend', '<p style="position:fixed;left:16px;bottom:16px">Браузер не включил 3D (WebGL 2), поэтому меха не видно.</p>'); }
