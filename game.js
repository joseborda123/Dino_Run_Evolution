/* Dino Run Evolution — lógica del juego (encapsulada en un IIFE para no contaminar el ámbito global) */
(function () {
"use strict";

/* ============================================================
   DINO RUN EVOLUTION — HTML5 Canvas, archivo único
   Secciones: 1) Constantes  2) Utilidades  3) Datos (personajes/niveles)
   4) Entrada  5) Lógica (update)  6) Dibujo (render)  7) Game Loop
   ============================================================ */

/* ---------- 1) CONSTANTES Y ESTADOS ---------- */
const W = 800, H = 320, GROUND = 264;           // tamaño lógico y altura del suelo
const STATE = { MENU_INICIO:'MENU_INICIO', SELECCION_PERSONAJE:'SELECCION_PERSONAJE',
                JUGANDO:'JUGANDO', GAME_OVER:'GAME_OVER' };
const cv = document.getElementById('game'), ctx = cv.getContext('2d');

/* ---------- HDPI: resolución interna = tamaño CSS × devicePixelRatio; la lógica sigue en 800x320 ---------- */
let K = 1;                                           // factor de escala lógico → píxeles reales
function resize(){
  K = Math.max(1, cv.clientWidth * (window.devicePixelRatio || 1) / W);
  cv.width = Math.round(W*K); cv.height = Math.round(H*K);
  ctx.imageSmoothingEnabled = false;                 // (redimensionar reinicia el contexto)
}
addEventListener('resize', resize);
matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`).addEventListener?.('change', resize);
resize();
cv.focus({ preventScroll:true });                    // captura el teclado desde el primer segundo

/* ---------- AUDIO: sintetizador retro con Web Audio API (sin archivos externos) ---------- */
const Snd = (() => {
  let ac = null, master = null;
  function unlock(){                                 // se llama tras el primer clic/tecla (política de autoplay)
    if (!ac){ const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
      ac = new A(); master = ac.createGain(); master.gain.value = .25; master.connect(ac.destination); }
    if (ac.state === 'suspended') ac.resume();
  }
  function tone(f0, f1, dur, type = 'square', vol = 1, delay = 0){   // oscilador con barrido de frecuencia
    if (!ac) return; const t = ac.currentTime + delay, o = ac.createOscillator(), v = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(f1, 1), t + dur);
    v.gain.setValueAtTime(vol, t); v.gain.exponentialRampToValueAtTime(.001, t + dur);
    o.connect(v); v.connect(master); o.start(t); o.stop(t + dur);
  }
  function noise(dur, vol = 1, fc = 1200){           // ruido filtrado (impactos, rugido)
    if (!ac) return; const n = (ac.sampleRate*dur)|0, buf = ac.createBuffer(1, n, ac.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random()*2 - 1;
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), v = ac.createGain();
    s.buffer = buf; f.type = 'lowpass'; f.frequency.value = fc;
    v.gain.setValueAtTime(vol, ac.currentTime); v.gain.exponentialRampToValueAtTime(.001, ac.currentTime + dur);
    s.connect(f); f.connect(v); v.connect(master); s.start();
  }
  return { unlock,
    jump(){ tone(260, 620, .14, 'square', .5); },
    coin(){ tone(988, 988, .07, 'square', .4); tone(1319, 1319, .16, 'square', .4, .07); },
    skill(){ tone(300, 900, .25, 'sawtooth', .4); tone(600, 1400, .2, 'square', .25, .1); },
    hit(){ noise(.25, .9, 900); tone(160, 40, .25, 'sawtooth', .6); },
    roar(){ noise(.7, .8, 500); tone(120, 50, .7, 'sawtooth', .7); tone(90, 40, .7, 'square', .4); },
    over(){ [440, 370, 311, 247].forEach((f, i) => tone(f, f*.97, .22, 'square', .5, i*.18)); }
  };
})();

/* ---------- BOTONES TÁCTILES (solo en dispositivos táctiles y durante JUGANDO) ---------- */
let touchMode = matchMedia('(pointer:coarse)').matches;
const btnA = document.getElementById('btnA'), btnS = document.getElementById('btnShift');
function bindBtn(b, code){                           // son elementos DOM aparte: no interfieren con saltar/agacharse del canvas
  b.addEventListener('pointerdown', e => { e.preventDefault(); touchMode = true; Snd.unlock(); onPress(code); cv.focus({ preventScroll:true }); });
}
bindBtn(btnA, 'KeyA'); bindBtn(btnS, 'ShiftLeft');
function updateTouchUI(){                            // muestra solo las habilidades del dino elegido y su recarga
  const c = CHARS[sel], play = state === STATE.JUGANDO && touchMode;
  const showA = !!(play && (c.rage || c.scales)), showS = !!(play && c.slow);
  if (btnA.hidden === showA) btnA.hidden = !showA;
  if (btnS.hidden === showS) btnS.hidden = !showS;
  if (play){ btnA.style.opacity = (g.acd > 0 || g.rage > 0) ? .4 : 1; btnS.style.opacity = (g.cool > 0 || g.slowT > 0) ? .4 : 1; }
}

/* ---------- 2) UTILIDADES ---------- */
const wrap = (v, m) => ((v % m) + m) % m;                       // módulo positivo
const rnd  = (a, b) => a + Math.random() * (b - a);             // aleatorio en rango
const pad  = n => String(Math.floor(n)).padStart(5, '0');       // 00042
const overlap = (a, b) => a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y; // AABB
const store = {                                                  // localStorage seguro
  get(k, d){ try { return +localStorage.getItem(k) || d; } catch(e){ return d; } },
  set(k, v){ try { localStorage.setItem(k, v); } catch(e){} }
};
function txt(s, x, y, size, col, al = 'left'){                   // texto con sombra
  ctx.font = `bold ${size}px "Courier New",monospace`; ctx.textAlign = al;
  ctx.shadowColor = '#000'; ctx.shadowBlur = 4; ctx.fillStyle = col;
  ctx.fillText(s, x, y); ctx.shadowBlur = 0;
}

/* ---------- 3) DATOS: PERSONAJES Y NIVELES ---------- */
const CHARS = [
  { id:'trex',   name:'T-REX',        sub:'Clásico',  color:'#4ade80', dark:'#15803d',
    jump:12.5,      grav:0.65,      shield:false, rage:true, desc:['A: ruge y arrasa 3s,','invulnerable (rec. 10s)'] },
  { id:'raptor', name:'VELOCIRAPTOR', sub:'Ágil',     color:'#fb923c', dark:'#b45309',
    jump:12.5*1.15, grav:0.65*1.3,  shield:false, slow:true, desc:['Salto ágil. SHIFT: tiempo','a la mitad 3s (rec. 10s)'] },
  { id:'tricera',name:'TRICERATOPS',  sub:'Tanque',   color:'#60a5fa', dark:'#1d4ed8',
    jump:12.0,      grav:0.65,      shield:true,  desc:['Escudo: rompe el 1er','obstáculo por intento.'] },
  { id:'pter',  name:'PTERODÁCTILO',  sub:'Volador',       color:'#c084fc', dark:'#7e22ce',
    jump:12.5, grav:0.65, glide:true, desc:['Mantén SALTO en el aire','para volar.'] },
  { id:'anky',  name:'ANQUILOSAURIO', sub:'Imán de oro',   color:'#facc15', dark:'#a16207',
    jump:12.0, grav:0.65, mag:100,    desc:['Imán de monedas x2 y','turbo 1s por moneda.'] },
  { id:'steg',  name:'ESTEGOSAURIO',  sub:'Rompe-límites', color:'#f472b6', dark:'#9d174d',
    jump:12.5, grav:0.65, scales:true, desc:['A: se enrolla y lanza','escamas (rec. 8s)'] },
  { id:'spino', name:'ESPINOSAURIO',  sub:'Anfibio',       color:'#2dd4bf', dark:'#0f766e',
    jump:11.5, grav:0.65, sj:true,    desc:['Inmune a lo que tiene agua;','lagunas aceleran. ↓+SALTO x2'] }
];
const LEVELS = [
  { name:'DESIERTO CLÁSICO',  from:0,   sky:['#ff9a5a','#6a3a7a'], ground:'#c98f55', line:'#7a4b22', ink:'#3b2a1e', plant:'#2f9e44' },
  { name:'CAVERNA DE LAVA',   from:300, sky:['#2b0a0a','#7a1d0a'], ground:'#3a1a16', line:'#ff5a1f', ink:'#ffc9a0', plant:'#8a5a45' },
  { name:'CIUDAD FUTURISTA',  from:800, sky:['#05051a','#2a0a4a'], ground:'#0b0b22', line:'#00f0ff', ink:'#ff2bd6', plant:'#ff2bd6' }
];
const CARDS = CHARS.map((c, i) => { const r = i < 4 ? 0 : 1, n = r ? CHARS.length-4 : 4, col = r ? i-4 : i;
  return { x:(W - (n*182 + (n-1)*10))/2 + col*192, y:50 + r*124, w:182, h:116 }; }); // áreas clicables (rejilla 4+3)

/* ---------- VARIABLES GLOBALES ---------- */
let state = STATE.MENU_INICIO, sel = 0;
let hi = store.get('hi', 0), totalCoins = store.get('coins', 0);
let tick = 0, scroll = 0, overT = 0, newRec = false, g;
const keys = {}, ptr = { jump:false, duck:false };

/* Crea una partida nueva con el personaje seleccionado */
function newRun(){
  g = { score:0, speed:6, level:0, prevLevel:0, fade:1, coins:0, dist:0, nextGap:420,
        obs:[], coinsL:[], parts:[], banner:140, inv:0, shield:CHARS[sel].shield, wt:0, slowT:0, cool:0, turbo:0, lag:false, rage:0, roar:0, roll:0, acd:0,
        p:{ x:60, y:GROUND-44, w:40, h:44, vy:0, ground:true, duck:false } };
}
function start(){ newRun(); state = STATE.JUGANDO; }
newRun();

/* ---------- 4) ENTRADA (teclado y puntero/táctil) ---------- */
addEventListener('keydown', e => {
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  if (e.repeat) return;
  keys[e.code] = true; Snd.unlock(); onPress(e.code);
});
addEventListener('keyup', e => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; });

/* Pulsaciones discretas: navegación de menús */
function onPress(k){
  const ok = k === 'Space' || k === 'Enter';
  if (state === STATE.MENU_INICIO){ if (ok) state = STATE.SELECCION_PERSONAJE; }
  else if (state === STATE.SELECCION_PERSONAJE){
    if (k === 'ArrowLeft') sel = (sel + CHARS.length - 1) % CHARS.length;
    else if (k === 'ArrowRight') sel = (sel + 1) % CHARS.length;
    else if (k === 'ArrowUp') sel = sel >= 4 ? sel - 4 : sel;
    else if (k === 'ArrowDown') sel = sel < 4 ? Math.min(sel + 4, CHARS.length - 1) : sel;
    else if (ok) start();
    else if (k === 'Escape') state = STATE.MENU_INICIO;
  }
  else if (state === STATE.GAME_OVER && overT > 30){
    if (ok) start(); else if (k === 'Escape') state = STATE.SELECCION_PERSONAJE;
  }
  else if (state === STATE.JUGANDO){
    if (k === 'Escape') state = STATE.SELECCION_PERSONAJE;
    // Velociraptor: Shift activa el tiempo lento 3 s (si no está en recarga)
    else if ((k === 'ShiftLeft' || k === 'ShiftRight') && CHARS[sel].slow && g.slowT <= 0 && g.cool <= 0){ g.slowT = 180; Snd.skill(); }
    else if (k === 'KeyA' && g.acd <= 0 && g.rage <= 0){             // habilidad activa con la tecla A
      if (CHARS[sel].rage){ g.rage = 180; g.roar = 45; Snd.roar(); }              // T-Rex: ruge y arrasa 3 s
      else if (CHARS[sel].scales){ fireScales(); Snd.skill(); }                       // Estegosaurio: lanza escamas
    }
  }
}

/* Puntero: clic en menús; en juego, mitad superior = saltar, inferior = agacharse */
function toXY(e){ const r = cv.getBoundingClientRect();   // descuenta el borde del canvas
  return [(e.clientX - r.left - cv.clientLeft)*W/cv.clientWidth, (e.clientY - r.top - cv.clientTop)*H/cv.clientHeight]; }
cv.addEventListener('pointerdown', e => {
  Snd.unlock(); cv.focus({ preventScroll:true }); if (e.pointerType === 'touch') touchMode = true;
  const [x, y] = toXY(e);
  if (state === STATE.MENU_INICIO) state = STATE.SELECCION_PERSONAJE;
  else if (state === STATE.SELECCION_PERSONAJE){
    const i = CARDS.findIndex(c => x>c.x && x<c.x+c.w && y>c.y && y<c.y+c.h);
    if (i >= 0){ if (i === sel) start(); else sel = i; }
  }
  else if (state === STATE.JUGANDO){ if (y > H*0.6) ptr.duck = true; else ptr.jump = true; }
  else if (state === STATE.GAME_OVER && overT > 30) start();
});
addEventListener('pointerup', () => { ptr.jump = ptr.duck = false; });

/* Estegosaurio: se enrolla y lanza escamas que destruyen todo lo visible por delante.
   Los pinchos (estalactitas) solo se recortan lo justo para poder pasar de pie. */
function fireScales(){
  const p = g.p; g.roll = 24; g.acd = 480;                                   // animación de bola + recarga 8 s
  for (let i = 0; i < 14; i++) g.parts.push({ x:p.x + p.w, y:p.y + rnd(2, p.h-8), vx:rnd(14,22), vy:rnd(-.5,.5), g:0,
                                              life:45, col:i%2 ? '#f9a8d4' : '#fff', sz:8 });   // escamas volando
  for (let i = g.obs.length-1; i >= 0; i--){
    const o = g.obs[i];
    if (o.t === 'lagoon' || o.x > W || o.x + o.w < p.x) continue;            // solo lo que está en pantalla y por delante
    if (o.t === 'stal'){ o.h = Math.min(o.h, GROUND - 60); burst(o.x + o.w/2, o.h, '#ff7a3a'); }  // recorte mínimo
    else { burst(o.x + o.w/2, o.y + o.h/2, '#f9a8d4'); g.obs.splice(i, 1); }
  }
}

/* ---------- 5) LÓGICA DEL JUEGO ---------- */

/* Crea un obstáculo según el nivel actual (tabla ponderada por nivel) */
function spawn(){
  const x = W + 30;
  const cactus = () => { const k = Math.floor(rnd(0,3)), d = [[18,36],[28,54],[56,40]][k];
    return { t:'cactus', k, x, y:GROUND-d[1], w:d[0], h:d[1], coin:true }; };
  const ptero  = () => ({ t:'ptero', x, y:GROUND-(Math.random()<.5 ? 54 : 94), w:42, h:24, vx:1.5 });
  // Estalactita: llega hasta GROUND-34, obliga a agacharse (saltar choca con ella)
  const stal   = () => ({ t:'stal', x, y:0, w:30, h:GROUND-34 });
  const lava   = () => ({ t:'lava', x, y:GROUND-6, w:rnd(70,110), h:10, ph:rnd(0,6), on:true, coin:true });
  const drone  = () => ({ t:'drone', x, y:GROUND-62, base:GROUND-62, w:34, h:20, vx:3 });
  const laser  = () => ({ t:'laser', x, y:GROUND-(Math.random()<.5 ? 16 : 38), w:64, h:6, vx:6 });
  const pools = [ [cactus,cactus,cactus,ptero],
                  [cactus,ptero,stal,stal,lava,lava],
                  [cactus,drone,drone,laser,laser,laser] ];
  const sj = CHARS[sel].sj;   // el Espinosaurio juega con obstáculos sobre charcos de agua y lagunas
  const wetC = () => Object.assign(cactus(), { wet:true }), wetL = () => Object.assign(lava(), { wet:true });
  const extra = [[wetC,wetC,wetC], [wetC,wetL,wetL], [wetC,wetC]];          // desierto, caverna, ciudad
  const pool = sj ? pools[g.level].concat(extra[g.level]) : pools[g.level], o = pool[Math.floor(Math.random()*pool.length)]();
  g.obs.push(o);
  if (sj && Math.random() < .5){ const lw = rnd(110,170);                     // laguna entre este obstáculo y el siguiente
    g.obs.push({ t:'lagoon', x:x + g.nextGap*.5 - lw/2, y:GROUND, w:lw, h:8 }); }
  if (o.coin && Math.random() < .6) g.coinsL.push({ x:o.x+o.w/2-8, y:GROUND-rnd(90,110) }); // moneda sobre el obstáculo
}

/* Partículas (explosión del escudo) */
function burst(x, y, col){
  for (let i = 0; i < 18; i++) g.parts.push({ x, y, vx:rnd(-4,4), vy:rnd(-6,1), life:rnd(20,40), col });
}

function gameOver(){
  state = STATE.GAME_OVER; overT = 0; Snd.hit(); Snd.over();
  const s = Math.floor(g.score); newRec = s > hi;
  if (newRec){ hi = s; store.set('hi', hi); }
  store.set('coins', totalCoins);
}

/* Actualización por frame. dt = 1 equivale a 1/60 s (independiente de los Hz del monitor) */
function update(dt){
  const p = g.p, c = CHARS[sel];
  // Tiempo lento (Estegosaurio): al terminar los 3 s empieza la recarga de 10 s
  if (g.slowT > 0){ g.slowT -= dt; if (g.slowT <= 0) g.cool = 600; } else if (g.cool > 0) g.cool -= dt;
  const wdt = dt * (g.slowT > 0 ? .5 : 1);               // dt del "mundo" (fondo y obstáculos)
  g.turbo = Math.max(0, g.turbo - dt);
  g.roar = Math.max(0, g.roar - dt); g.roll = Math.max(0, g.roll - dt);
  // Habilidad [A]: furia del T-Rex (3 s, recarga de 10 s al terminar) / escamas (recarga fija)
  if (g.rage > 0){
    for (let k = 0; k < 2; k++) g.parts.push({ x:p.x + rnd(0, p.w), y:GROUND, vx:rnd(-7,-1), vy:rnd(-8,-2),
                                               life:rnd(15,30), col:LEVELS[g.level].line, sz:rnd(4,8) });  // placas del suelo rotas
    g.rage -= dt; if (g.rage <= 0) g.acd = 600;
  } else if (g.acd > 0) g.acd -= dt;                   // turbo del Anquilosaurio (1 s)
  // Velocidad progresiva (+30% con turbo) y puntuación
  g.speed = Math.min(15, 6 + g.score*0.008);
  const sp = g.speed * (g.turbo > 0 ? 1.3 : 1) * (g.lag ? 1.5 : 1) * (g.rage > 0 ? 1.6 : 1);   // laguna: +50% mientras el Espinosaurio está dentro
  g.score += sp*wdt*0.04; scroll += sp*wdt; g.wt += wdt;
  // Nivel actual según puntuación (+ transición de fondo)
  let lv = 0; LEVELS.forEach((l, i) => { if (g.score >= l.from) lv = i; });
  if (lv !== g.level){ g.prevLevel = g.level; g.level = lv; g.fade = 0; g.banner = 150; }
  g.fade = Math.min(1, g.fade + 0.012*dt); g.banner = Math.max(0, g.banner - dt); g.inv = Math.max(0, g.inv - dt);

  // Entrada: saltar / agacharse
  const jumpK = keys.Space || keys.ArrowUp || ptr.jump, duckK = keys.ArrowDown || ptr.duck;
  if (p.ground && jumpK && (!duckK || c.sj)){ p.vy = -c.jump*(duckK ? 1.42 : 1); p.ground = false; Snd.jump(); }
  p.duck = duckK && p.ground;
  p.h = p.duck ? 26 : 44; p.w = p.duck ? 52 : 40;
  // Física (en el aire, ↓ acelera la caída)
  if (!p.ground){
    const gl = c.glide && jumpK && p.vy >= 0; p.glide = gl;   // planeo: gravedad mínima y caída limitada
    p.vy += c.grav*dt*(gl ? 0 : (duckK && p.vy > 0 ? 2.2 : 1));
    if (gl) p.vy = 0;   // vuelo: se sostiene en el aire mientras se presiona SALTO
    p.y += p.vy*dt;
    if (p.y + p.h >= GROUND){ p.y = GROUND - p.h; p.vy = 0; p.ground = true; }
  } else p.y = GROUND - p.h;

  // Generación de obstáculos por distancia recorrida
  g.dist += sp*wdt;
  if (g.dist >= g.nextGap){ g.dist = 0; g.nextGap = 300 + g.speed*rnd(15,30); spawn(); }

  // Hitbox del jugador (algo más pequeña que el dibujo para colisiones justas)
  const pb = { x:p.x+6, y:p.y+4, w:p.w-12, h:p.h-6 };

  // Obstáculos: movimiento, comportamientos especiales y colisión
  let lag = false;   // ¿el jugador está dentro de una laguna este frame?
  for (let i = g.obs.length-1; i >= 0; i--){
    const o = g.obs[i];
    o.x -= (sp + (o.vx || 0))*wdt;
    if (o.t === 'drone') o.y = o.base + Math.sin(g.wt*0.1)*16;     // los drones oscilan
    if (o.t === 'lava')  o.on = Math.sin(g.wt*0.06 + o.ph) > -0.3; // lava intermitente
    if (o.x + o.w < -20){ g.obs.splice(i, 1); continue; }
    if (o.t === 'lagoon'){ if (p.ground && pb.x + pb.w > o.x && pb.x < o.x + o.w) lag = true; continue; }  // no hace daño
    if (c.sj && o.wet) continue;   // Espinosaurio: inmune solo a los obstáculos con agua
    if (o.t === 'lava' && !o.on) continue;                         // lava apagada = segura
    const ins = o.t === 'laser' ? 0 : 3;
    const ob = { x:o.x+ins, y:o.y+ins, w:o.w-ins*2, h:o.h-ins*2 }; // hitbox del obstáculo
    if (g.rage > 0 && overlap(pb, ob)){                               // furia: invulnerable, destruye lo que toca
      burst(o.x + o.w/2, o.y + o.h/2, '#ff9a5a'); g.obs.splice(i, 1); Snd.hit(); continue;
    }
    if (g.inv <= 0 && overlap(pb, ob)){
      if (g.shield){                                               // Triceratops: el escudo rompe el obstáculo
        g.shield = false; g.inv = 45; Snd.hit(); burst(o.x+o.w/2, o.y+o.h/2, '#7dd3fc'); g.obs.splice(i, 1);
      } else { gameOver(); return; }
    }
  }
  g.lag = lag;   // al salir de la laguna la velocidad vuelve a la de antes de entrar
  // Monedas
  for (let i = g.coinsL.length-1; i >= 0; i--){
    const m = g.coinsL[i]; m.x -= sp*wdt;
    const dx = p.x+p.w/2 - (m.x+8), dy = p.y+p.h/2 - (m.y+8), d = Math.hypot(dx, dy);
    if (d < (c.mag || 50) && d > 1){ m.x += dx/d*9*dt; m.y += dy/d*9*dt; }   // atracción hacia el jugador
    if (overlap(pb, { x:m.x, y:m.y, w:16, h:16 })){ g.coins++; totalCoins++; g.score += 5; g.coinsL.splice(i, 1); Snd.coin(); if (c.mag) g.turbo = 60; }
    else if (m.x < -20) g.coinsL.splice(i, 1);
  }
  // Partículas
  for (const q of g.parts){ q.x += q.vx*dt; q.y += q.vy*dt; q.vy += (q.g === undefined ? .4 : q.g)*dt; q.life -= dt; }
  g.parts = g.parts.filter(q => q.life > 0);
}

/* ---------- 6) DIBUJO ---------- */
const CITY  = Array.from({ length:16 }, () => ({ w:rnd(40,80)|0, h:rnd(70,170)|0 }));
const CITY_W = CITY.reduce((a, b) => a + b.w + 6, 0);
const STARS = Array.from({ length:40 }, () => ({ x:rnd(0,W), y:rnd(0,150), r:rnd(1,2.6) }));

/* Fondo + suelo del nivel i con opacidad a (permite fundido entre niveles) */
function drawBG(i, a){
  const L = LEVELS[i]; ctx.globalAlpha = a;
  const gr = ctx.createLinearGradient(0, 0, 0, GROUND);
  gr.addColorStop(0, L.sky[0]); gr.addColorStop(1, L.sky[1]);
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
  if (i === 0){                                   // Atardecer: sol, nubes y dunas
    ctx.fillStyle = '#ffd27a'; ctx.beginPath(); ctx.arc(620, 120, 48, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    for (let k = 0; k < 4; k++){ const x = wrap(k*260 - scroll*.08, W+200) - 100;
      ctx.fillRect(x, 50+k%2*40, 70, 12); ctx.fillRect(x+14, 40+k%2*40, 40, 12); }
    ctx.fillStyle = '#8f4f3a'; ctx.beginPath(); ctx.moveTo(0, GROUND);
    for (let x = 0; x <= W; x += 20) ctx.lineTo(x, GROUND - 34 + Math.sin((x + scroll*.25)*.012)*16);
    ctx.lineTo(W, GROUND); ctx.fill();
  } else if (i === 1){                            // Caverna: techo de roca y brillo de lava
    ctx.fillStyle = '#140505';
    for (let k = 0; k < 12; k++){ const x = wrap(k*80 - scroll*.4, W+160) - 80;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x+80, 0); ctx.lineTo(x+40, 28 + (k%3)*16); ctx.fill(); }
    ctx.fillStyle = 'rgba(255,90,20,.18)'; ctx.fillRect(0, GROUND-50, W, 50);
  } else {                                        // Ciudad neón: estrellas y rascacielos
    ctx.fillStyle = '#fff';
    STARS.forEach(s => { ctx.globalAlpha = a*(.4 + .6*Math.abs(Math.sin(tick*.03 + s.x))); ctx.fillRect(s.x, s.y, s.r, s.r); });
    ctx.globalAlpha = a;
    let x = -wrap(scroll*.25, CITY_W);
    for (let rep = 0; rep < 2; rep++) for (let k = 0; k < CITY.length; k++){
      const b = CITY[k], top = GROUND - b.h;
      ctx.fillStyle = '#0d0d2b'; ctx.fillRect(x, top, b.w, b.h);
      ctx.fillStyle = k%2 ? '#ff2bd6' : '#00f0ff'; ctx.fillRect(x, top, b.w, 2);
      for (let wx = x+6; wx < x+b.w-8; wx += 12) for (let wy = top+10; wy < GROUND-10; wy += 16)
        if (((wx*3 + wy*7 + k)|0) % 5 < 2){ ctx.fillStyle = k%2 ? '#ffb3f0' : '#9ffbff'; ctx.fillRect(wx, wy, 5, 7); }
      x += b.w + 6;
    }
  }
  // Suelo
  ctx.fillStyle = L.ground; ctx.fillRect(0, GROUND, W, H-GROUND);
  ctx.fillStyle = L.line; ctx.shadowColor = L.line; ctx.shadowBlur = i === 2 ? 12 : 0;
  ctx.fillRect(0, GROUND, W, 3); ctx.shadowBlur = 0;
  ctx.globalAlpha = a*.5; ctx.fillStyle = L.line;
  for (let k = 0; k < 24; k++) ctx.fillRect(wrap(k*47 - scroll, W+40) - 20, GROUND + 10 + (k%3)*14, 8 + k%4*4, 3);
  ctx.globalAlpha = 1;
}

/* Dinosaurio pixel-art con rectángulos. o: {s:escala, duck, air, dead} */
function drawDino(x, y, ch, o = {}){
  const { s = 1, duck = false, air = false, dead = false, glide = false } = o, f = Math.floor(tick/5) % 2;
  const C = ch.color, D = ch.dark, id = ch.id;
  const r = (c, a, b, w, h) => { ctx.fillStyle = c; ctx.fillRect(a, b, w, h); };
  ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
  const eye = (ex, ey) => { r('#fff', ex, ey, 6, 6); r(dead ? '#f00' : '#111', ex+3, ey+2, 3, 3); };
  if (!duck){
    r(C, -4, 16, 12, 8);                                  // cola
    r(C, 4, 14, id === 'tricera' ? 30 : 24, 18);          // cuerpo
    r(D, 10, 26, 18, 6);                                  // vientre
    if (id === 'trex'){ r(C, 18, 0, 22, 16); r(D, 28, 12, 12, 2); eye(30, 3); }
    if (id === 'raptor'){ r(C, 22, 4, 18, 10); r(D, 22, 12, 18, 2); eye(30, 5);
      r(D, 8, 14, 3, 8); r(D, 15, 14, 3, 8); r(D, 22, 14, 3, 6); }      // rayas dorsales
    if (id === 'tricera'){ r(D, 20, 4, 10, 22); r(C, 28, 12, 14, 14); eye(33, 14);
      r('#fff', 32, 4, 3, 10); r('#fff', 42, 15, 5, 4); }
    if (id === 'pter'){ r(C, 22, 2, 18, 8); r(D, 38, 4, 10, 3); r(D, 14, 0, 10, 4); eye(29, 3);   // pico y cresta
      if (glide){ ctx.fillStyle = D; const w = f ? -16 : -6;                                     // alas extendidas
        ctx.beginPath(); ctx.moveTo(10, 18); ctx.lineTo(-22, w+10); ctx.lineTo(4, 26); ctx.fill();
        ctx.beginPath(); ctx.moveTo(14, 16); ctx.lineTo(46, w); ctx.lineTo(30, 24); ctx.fill(); }
      else r(D, 8, 14, 14, 10); }                                                                // alas plegadas
    if (id === 'anky'){ r(D, 6, 9, 6, 6); r(D, 14, 8, 6, 7); r(D, 22, 9, 6, 6); r(D, -10, 14, 10, 10);  // placas y maza
      r(C, 30, 17, 12, 11); eye(32, 18); }
    if (id === 'steg'){ r(D, 8, 8, 5, 8); r(D, 15, 3, 5, 13); r(D, 22, 8, 5, 8);              // placas dorsales
      r('#fff', -8, 12, 6, 3); r('#fff', -8, 22, 6, 3); r(C, 30, 18, 12, 10); eye(33, 18); }  // púas de la cola
    if (id === 'spino'){ r(D, 8, 2, 18, 12); r(C, 24, 8, 22, 10); r(D, 24, 16, 22, 2); eye(29, 5); }  // vela y hocico                // gola y cuernos
    r(C, 28, 24, 7, 3);                                   // bracito
    const a = air ? 12 : (f ? 12 : 8), b = air ? 12 : (f ? 8 : 12);
    r(D, 8, 32, 8, a); r(D, 20, 32, 8, b);                // patas alternadas
  } else {                                                // agachado (52x26)
    r(C, -4, 6, 10, 8); r(C, 4, 2, 30, 14); r(D, 8, 12, 22, 4);
    if (id === 'raptor') r(C, 32, 2, 18, 10); else r(C, 30, 0, 22, 14);
    if (id === 'tricera'){ r('#fff', 50, 6, 5, 4); r(D, 28, 0, 6, 12); }
    if (id === 'steg') r(D, 8, -4, 14, 6);
    if (id === 'spino') r(D, 8, -6, 18, 8);
    eye(41, 2);
    r(D, 10, 16, 8, f ? 10 : 6); r(D, 22, 16, 8, f ? 6 : 10);
  }
  ctx.restore();
}

/* Dibuja un obstáculo según su tipo y el nivel */
function drawObs(o){
  const L = LEVELS[g.level], f = Math.floor(tick/8) % 2;
  if (o.wet){ ctx.fillStyle = 'rgba(43,179,255,.85)'; ctx.fillRect(o.x - 14, GROUND - 3, o.w + 28, 9);     // charco de agua
    ctx.fillStyle = '#bfeaff'; ctx.fillRect(o.x - 8 + (f ? 4 : 0), GROUND - 3, 10, 2); }
  if (o.t === 'lagoon'){ ctx.fillStyle = 'rgba(43,179,255,.85)'; ctx.fillRect(o.x, GROUND - 3, o.w, 11);   // laguna
    ctx.fillStyle = '#bfeaff'; for (let k = 8; k < o.w - 8; k += 22) ctx.fillRect(o.x + k + (f ? 6 : 0), GROUND - 2, 10, 2);
    return; }
  if (o.t === 'cactus'){
    const n = o.k === 2 ? 3 : 1, cw = o.w/n; ctx.fillStyle = L.plant;
    for (let i = 0; i < n; i++){
      const cx = o.x + cw*i + cw/2, hh = o.h - (i === 1 ? 0 : i*4), by = o.y + o.h;
      ctx.fillRect(cx-4, by-hh, 8, hh);
      if (cw >= 20){ ctx.fillRect(cx-cw/2+1, by-hh*.6, cw/2-4, 5); ctx.fillRect(cx-cw/2+1, by-hh*.6-10, 5, 15);
                     ctx.fillRect(cx+4, by-hh*.45, cw/2-4, 5); ctx.fillRect(cx+cw/2-5, by-hh*.45-10, 5, 15); }
    }
  } else if (o.t === 'ptero'){
    ctx.fillStyle = L.ink; ctx.fillRect(o.x+8, o.y+8, 26, 10); ctx.fillRect(o.x+34, o.y+10, 8, 4); ctx.fillRect(o.x, o.y+12, 10, 4);
    ctx.beginPath();
    if (f){ ctx.moveTo(o.x+14, o.y+8); ctx.lineTo(o.x+26, o.y-8); ctx.lineTo(o.x+32, o.y+8); }
    else  { ctx.moveTo(o.x+14, o.y+18); ctx.lineTo(o.x+26, o.y+32); ctx.lineTo(o.x+32, o.y+18); }
    ctx.fill();
  } else if (o.t === 'stal'){
    ctx.fillStyle = '#5a2a22'; ctx.strokeStyle = '#ff7a3a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(o.x, 0); ctx.lineTo(o.x+o.w, 0); ctx.lineTo(o.x+o.w/2, o.h); ctx.closePath(); ctx.fill(); ctx.stroke();
  } else if (o.t === 'lava'){
    ctx.fillStyle = o.on ? '#ff5a1f' : '#4a1810';               // encendida = peligrosa
    ctx.shadowColor = '#ff5a1f'; ctx.shadowBlur = o.on ? 14 : 0;
    ctx.fillRect(o.x, o.y, o.w, o.h + 4); ctx.shadowBlur = 0;
    if (o.on){ ctx.fillStyle = '#ffd43b'; for (let k = 6; k < o.w-6; k += 18) ctx.fillRect(o.x+k, o.y + (f ? 1 : 4), 6, 3); }
  } else if (o.t === 'drone'){
    ctx.fillStyle = '#1a1a33'; ctx.strokeStyle = '#00f0ff'; ctx.lineWidth = 2;
    ctx.fillRect(o.x+6, o.y+6, 22, 10); ctx.strokeRect(o.x+6, o.y+6, 22, 10);
    ctx.fillStyle = '#00f0ff'; ctx.fillRect(o.x + (f ? 0 : 2), o.y+2, 12, 3); ctx.fillRect(o.x + (f ? 22 : 20), o.y+2, 12, 3);
    ctx.fillStyle = '#ff2255'; ctx.fillRect(o.x+15, o.y+12, 4, 4);
  } else if (o.t === 'laser'){
    ctx.shadowColor = '#ff2255'; ctx.shadowBlur = 14; ctx.fillStyle = '#ff2255'; ctx.fillRect(o.x, o.y, o.w, o.h);
    ctx.fillStyle = '#fff'; ctx.fillRect(o.x+4, o.y+2, o.w-8, 2); ctx.shadowBlur = 0;
  }
}

/* Interfaz (HUD) durante la partida */
function drawHUD(){
  const L = LEVELS[g.level], c = CHARS[sel];
  txt(`PUNTOS ${pad(g.score)}   RÉCORD ${pad(Math.max(hi, g.score))}`, 14, 24, 16, '#fff');
  txt(`MONEDAS ${g.coins} (TOTAL ${totalCoins})`, W-14, 24, 16, '#ffd43b', 'right');
  txt(`NIVEL ${g.level+1}: ${L.name}`, 14, 46, 14, '#fff');
  txt(`DINO: ${c.name}`, W-14, 46, 14, c.color, 'right');
  const ab = c.shield ? (g.shield ? 'ESCUDO ACTIVO' : 'ESCUDO ROTO')
    : c.slow ? (g.slowT > 0 ? `TIEMPO LENTO ${Math.ceil(g.slowT/60)}s` : g.cool > 0 ? `RECARGA ${Math.ceil(g.cool/60)}s` : 'SHIFT: TIEMPO LISTO')
    : c.rage ? (g.rage > 0 ? `¡FURIA! ${Math.ceil(g.rage/60)}s` : g.acd > 0 ? `RECARGA ${Math.ceil(g.acd/60)}s` : 'A: FURIA LISTA')
    : c.scales ? (g.acd > 0 ? `RECARGA ${Math.ceil(g.acd/60)}s` : 'A: ESCAMAS LISTAS')
    : c.mag ? (g.turbo > 0 ? '¡TURBO!' : 'IMÁN X2') : c.glide ? (g.p.glide ? 'VOLANDO' : 'VUELO: MANTÉN SALTO')
    : c.sj ? (g.lag ? '¡LAGUNA: MÁS VELOCIDAD!' : 'INMUNE A OBSTÁCULOS CON AGUA') : '';
  txt(ab, W-14, 66, 13, '#fff', 'right');
  if (g.banner > 0){                                          // cartel de nivel
    ctx.globalAlpha = Math.min(1, g.banner/40);
    txt(`NIVEL ${g.level+1}`, W/2, 120, 40, '#fff', 'center');
    txt(L.name, W/2, 148, 20, '#ffd43b', 'center'); ctx.globalAlpha = 1;
  }
}

/* Escena de juego completa */
function drawGame(){
  ctx.save(); if (g.roar > 0) ctx.translate(rnd(-4,4), rnd(-3,3));   // temblor del rugido
  if (g.fade < 1) drawBG(g.prevLevel, 1);
  drawBG(g.level, g.fade);
  for (const o of g.obs) drawObs(o);
  for (const m of g.coinsL){                                  // monedas pixel-art
    const by = m.y + Math.sin(tick*.1 + m.x*.05)*3;
    ctx.fillStyle = '#ffd43b'; ctx.fillRect(m.x+4, by, 8, 16); ctx.fillRect(m.x, by+4, 16, 8);
    ctx.fillStyle = '#f59f00'; ctx.fillRect(m.x+6, by+4, 4, 8);
  }
  const p = g.p;
  if (g.roll > 0){                                            // Estegosaurio enrollado en bola
    const cx = p.x + p.w/2, cy = p.y + p.h/2, C = CHARS[sel];
    ctx.fillStyle = C.color; ctx.beginPath(); ctx.arc(cx, cy, 20, 0, 7); ctx.fill(); ctx.fillStyle = C.dark;
    for (let k = 0; k < 8; k++){ const a = tick*.5 + k*.785; ctx.fillRect(cx + Math.cos(a)*22 - 3, cy + Math.sin(a)*22 - 3, 6, 6); }
  }
  else if (!(g.inv > 0 && Math.floor(tick/3) % 2))
    drawDino(p.x, p.y, CHARS[sel], { duck:p.duck, air:!p.ground, glide:p.glide && !p.ground, dead:state === STATE.GAME_OVER });
  if (g.shield){                                              // burbuja del escudo
    ctx.strokeStyle = `rgba(120,220,255,${.6 + .3*Math.sin(tick*.2)})`; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(p.x+p.w/2, p.y+p.h/2, 34, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(120,220,255,.12)'; ctx.fill();
  }
  for (const q of g.parts){ ctx.fillStyle = q.col; const z = q.sz || 4; ctx.fillRect(q.x, q.y, z, z); }
  if (g.rage > 0){ ctx.fillStyle = `rgba(255,70,30,${.18 + .1*Math.sin(tick*.5)})`; ctx.fillRect(p.x - 8, p.y - 6, p.w + 16, p.h + 10); }  // aura de furia
  if (g.roar > 0) txt('¡ROAAAR!', p.x + 4, p.y - 14, 22, '#ff5a3c');
  if (g.slowT > 0){                                           // filtro azulado + parpadeo con el tiempo lento
    ctx.fillStyle = `rgba(60,120,255,${.2 + .1*Math.sin(tick*.3)})`; ctx.fillRect(0, 0, W, H);
    ctx.strokeStyle = 'rgba(140,200,255,.7)'; ctx.lineWidth = 6; ctx.strokeRect(3, 3, W-6, H-6);
  }
  ctx.restore();
  drawHUD();
}

/* Pantalla de título */
function drawMenu(){
  ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.fillRect(0, 0, W, H);
  txt('DINO RUN', W/2, 100, 64, '#fff', 'center');
  txt('EVOLUTION', W/2, 140, 28, '#ffd43b', 'center');
  drawDino(W/2-60, 170 + Math.sin(tick*.1)*4, CHARS[0], { s:3 });
  if (Math.floor(tick/30) % 2) txt('PRESIONA ESPACIO PARA JUGAR', W/2, 255, 20, '#fff', 'center');
  txt(`RÉCORD ${pad(hi)}    MONEDAS ${totalCoins}`, W/2, 285, 14, '#ffd43b', 'center');
  txt('↑ / ESPACIO: Saltar   ↓: Agacharse   A / SHIFT: Habilidad', W/2, 306, 13, '#ddd', 'center');
}

/* Selección de personaje */
function drawSelect(){
  ctx.fillStyle = 'rgba(0,0,0,.45)'; ctx.fillRect(0, 0, W, H);
  txt('ELIGE TU DINO', W/2, 34, 24, '#fff', 'center');
  CARDS.forEach((k, i) => {
    const c = CHARS[i], on = i === sel;
    ctx.fillStyle = on ? 'rgba(20,20,40,.85)' : 'rgba(0,0,0,.55)'; ctx.fillRect(k.x, k.y, k.w, k.h);
    ctx.strokeStyle = on ? c.color : '#555'; ctx.lineWidth = on ? 4 : 2; ctx.strokeRect(k.x, k.y, k.w, k.h);
    drawDino(k.x + k.w/2 - 20, k.y + 8 + (on ? Math.sin(tick*.15)*3 : 0), c, { s:1 });
    txt(c.name, k.x + k.w/2, k.y + 68, 13, c.color, 'center');
    txt(c.sub, k.x + k.w/2, k.y + 82, 11, '#fff', 'center');
    txt(c.desc[0], k.x + k.w/2, k.y + 97, 10, '#ccc', 'center');
    txt(c.desc[1], k.x + k.w/2, k.y + 109, 10, '#ccc', 'center');
  });
  txt('← → ↑ ↓ elegir     ENTER / ESPACIO jugar     ESC volver', W/2, 308, 12, '#ddd', 'center');
}

/* Pantalla de Game Over (sobre la escena congelada) */
function drawOver(){
  ctx.fillStyle = 'rgba(0,0,0,.6)'; ctx.fillRect(0, 0, W, H);
  txt('GAME OVER', W/2, 130, 52, '#ff4d4d', 'center');
  txt(`PUNTOS ${pad(g.score)}    RÉCORD ${pad(hi)}`, W/2, 170, 20, '#fff', 'center');
  if (newRec) txt('¡NUEVO RÉCORD!', W/2, 198, 20, '#ffd43b', 'center');
  txt(`Monedas esta partida: ${g.coins}`, W/2, 224, 14, '#ffd43b', 'center');
  if (overT > 30) txt('ESPACIO: reintentar     ESC: cambiar dino', W/2, 262, 16, '#fff', 'center');
}

/* Render según el estado actual */
function render(){
  ctx.setTransform(K, 0, 0, K, 0, 0);   // escala HDPI transparente: se dibuja en coordenadas lógicas 800x320
  ctx.clearRect(0, 0, W, H);
  if (state === STATE.JUGANDO || state === STATE.GAME_OVER) drawGame(); else drawBG(0, 1);
  if (state === STATE.MENU_INICIO) drawMenu();
  else if (state === STATE.SELECCION_PERSONAJE) drawSelect();
  else if (state === STATE.GAME_OVER) drawOver();
}

/* ---------- 7) GAME LOOP (requestAnimationFrame, normalizado a 60 FPS) ---------- */
let last = performance.now();   // sin salto de físicas en el primer fotograma
function loop(t){
  const dt = Math.min(Math.max((t - last)/16.667, 0), 3);   // 1 = un frame a 60 FPS; tope para pestañas en segundo plano
  last = t; tick += dt;
  if (state === STATE.JUGANDO) update(dt);
  else { scroll += 1.5*dt; if (state === STATE.GAME_OVER) overT += dt; }
  render(); updateTouchUI();
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
document.addEventListener('visibilitychange', () => { last = performance.now(); });   // evita saltos al volver a la pestaña

})();
