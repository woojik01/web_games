'use strict';
/* =============================================================
   NEON BULLET : 위에서 내려오는 걸 피하는 2D 탄막 회피 게임
   (단일 파일 · 외부 라이브러리/이미지 없음 · 캔버스 전용)

[조작]
  · 화면 아무 곳이나 터치한 채 드래그하면 플레이어가 손가락 이동량만큼
    함께 움직인다(상대 이동). 손가락이 플레이어를 가리지 않는다.
  · 흰 점(반지름 4px)이 실제 피격 판정이다. 삼각형 몸통은 판정이 아니다.
  · 우측 상단 일시정지 버튼(P 키·Esc도 가능). 화면을 벗어나면 자동 일시정지.
  · 터치 중 스크롤·확대·새로고침 당기기·길게 눌러 메뉴가 뜨지 않게 차단한다.

[진행]
  · 보스 4명. 보스를 골라 도전하고, 각 보스의 공격(탄막)을 30초 버티면 클리어.
    클리어 후에는 보스 선택 화면으로 돌아와 다음 보스를 고른다.
  · 보스 1~3의 패턴은 주기마다 랜덤으로 섞이고, 보스 4는 정해진 순서로 반복된다.
  · 죽으면 어느 보스의 몇 초에서 죽었는지 표시되고 0.5초 후
    같은 보스 처음부터 즉시 재시작한다.
  · 최고 기록(가장 멀리 간 보스·시간·클리어 수)과 설정은 localStorage에 저장된다.

[보스 패턴] (보스 1~3은 주기마다 순서가 랜덤으로 섞이고, 보스 4는 고정 순서로 반복된다)
  · 1번 PRISM (분홍 삼각형, 12초 주기)
      1) 링 버스트   : 보스 주위로 원형 탄막이 퍼진다. 마다 각도가 어긋난다.
      2) 조준 3연발  : 플레이어를 향한 3방향 하늘색 탄이 6차례.
      3) 비          : 위에서 노란 탄이 결정된 위치로 비처럼 내린다.
  · 2번 SIREN (하늘색 다이아몬드, 16초 주기)
      1) 회전 나선   : 2갈래 나선 탄이 계속 뿜어져 나온다.
      2) 스윕 레이저 : 발사 전 점선 경고선과 쓸고 지나갈 부채꼴 범위가 보이고,
                       그 범위를 좌우로 크게 쓸어가는 레이저 2회. 사이사이 비도 내린다.
      3) 링 + 저격   : 큰 원형 탄막과 빠른 조준탄이 섞인다.
  · 3번 NOVA (노란 육각형, 22초 주기)
      1) 3연 나선    : 3갈래 나선 탄.
      2) 탄막 벽     : 위에서 수직 벽이 내려오고, 벽마다 반드시 통로(틈)가 있다.
      3) 고속 저격   : 매우 빠른 조준탄 + 링.
      4) 레이저 부채꼴: 부채꼴 경고 1.0초 후 3개의 레이저가 시차를 두고 쓸어간다.
                       (경고에 쓸고 지나갈 범위 표시 · 동시 발사 최대 2개)
  · 4번 GRAVITY (주황색 빛 고리가 도는 블랙홀, 고정 24초 주기)
      · 모든 패턴은 무작위 블랙홀을 순차 생성하며 연속 탄막을 발사하는 블랙홀 탄막.
      · 중력은 항상 안쪽으로 당기며 플레이어와 탄에 작용한다.

[기술 메모]
  · requestAnimationFrame + delta time, 물리는 1/120초 고정 스텝이라
    기기 성능과 무관하게 같은 시드에서는 패턴이 똑같이 재현된다
    (패턴 순서 섞기·변형은 시드 기반 난수 사용).
  · 탄은 스프라이트(오프스크린 캔버스)로 미리 구워 drawImage만 하므로
    200개 이상 나와도 60fps를 유지한다.
  ============================================================= */

var TAU = Math.PI * 2;
var HITBOX = 4;            // 플레이어 피격 판정 반지름(px)
var CLEAR_TIME = 30;       // 보스당 버텨야 하는 시간(초)
var INTRO = 1.2;           // 보스 등장 연출 시간(무공격)
var STEP = 1 / 120;        // 고정 물리 스텝
var MAXB = 240;            // 탄 최대 개수(성능 상한)
var LASER_WARN = 0.7;      // 레이저 발사 전 경고 시간(초)
var NOVA_WARN = 1.0;       // NOVA 레이저 부채꼴 경고 시간(더 넉넉하게 부여)
var GRAVITY_WARMUP = 15;
var GRAVITY_WARMUP_SCALE = 0.55;
var GRAVITY_WARN_TIME = 0.8;
var GRAVITY_FORCE_TIME = 0.3;
var GRAVITY_HOLE_MIN = 2;
var GRAVITY_HOLE_MAX = 3;
var GRAVITY_HOLE_SPAWN_MIN = 1.4;
var GRAVITY_HOLE_SPAWN_MAX = 2.0;
var PLAYER_PULL_MAX = 60;
var GRAVITY_BULLET_ACCEL = 55;
var GRAVITY_AIMED_SCALE = 0.25;
var GRAVITY_MINI_ACCEL = 90;
var GRAVITY_MINI_LIFE = 2.0;

var COL = { pink:'#ff5fa2', cyan:'#4fd8ff', yellow:'#ffe14f', orange:'#ff9f43' };

/* ---------- 난수 (패턴 순서 섞기·패턴 변형용, 시드 고정으로 재현 가능) ---------- */
var rngState = 1;
function seedRng(v){ rngState = (v >>> 0) || 1; }
function rand(){
  rngState |= 0; rngState = rngState + 0x6D2B79F5 | 0;
  var t = Math.imul(rngState ^ rngState >>> 15, 1 | rngState);
  t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
  return ((t ^ t >>> 14) >>> 0) / 4294967296;
}
seedRng((Date.now() % 2147483646) + 1);

var STORAGE_MAX_LENGTH = 4096;
function readStorageJSON(key){
  try{
    var raw = localStorage.getItem(key);
    if(typeof raw !== 'string' || raw.length > STORAGE_MAX_LENGTH) return null;
    return JSON.parse(raw);
  }catch(e){ return null; }
}
function isRecord(value){
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
function isFiniteNumber(value){
  return typeof value === 'number' && isFinite(value);
}
function isIntegerInRange(value, min, max){
  return isFiniteNumber(value) && Math.floor(value) === value && value >= min && value <= max;
}

/* ---------- 설정 (localStorage 저장) ---------- */
var settings = loadSettings();
function loadSettings(){
  var s = readStorageJSON('neonbullet_settings');
  if(!isRecord(s)) return { sound: true, shake: true };
  return {
    sound: typeof s.sound === 'boolean' ? s.sound : true,
    shake: typeof s.shake === 'boolean' ? s.shake : true
  };
}
function saveSettings(){
  try{
    localStorage.setItem('neonbullet_settings', JSON.stringify({
      sound: settings.sound === true,
      shake: settings.shake === true
    }));
  }catch(e){}
}

/* ---------- 효과음 (WebAudio 간단 비프, 미지원 환경에서는 무시) ---------- */
var actx = null;
function beep(freq, dur, type, vol){
  if(!settings.sound) return;
  try{
    var AC = window.AudioContext || window.webkitAudioContext;
    if(!AC) return;
    if(!actx) actx = new AC();
    if(actx.state === 'suspended') actx.resume();
    var o = actx.createOscillator(), g = actx.createGain();
    o.type = type || 'square'; o.frequency.value = freq;
    g.gain.value = vol || 0.04;
    o.connect(g); g.connect(actx.destination);
    o.start();
    g.gain.exponentialRampToValueAtTime(0.0001, actx.currentTime + dur);
    o.stop(actx.currentTime + dur);
  }catch(e){}
}

/* ---------- 캔버스 ---------- */
var cvs = document.getElementById('c');
var ctx = cvs.getContext('2d');
var W = 360, H = 640;

function resize(){
  var dpr = Math.min(window.devicePixelRatio || 1, 2);
  W = window.innerWidth; H = window.innerHeight;
  cvs.width = Math.round(W * dpr); cvs.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
resize();
window.addEventListener('resize', function(){
  resize(); initStars();
  P.x = clamp(P.x, 14, W - 14);
  P.y = clamp(P.y, H * 0.32, H - 16);
});

/* ---------- 유틸 ---------- */
function clamp(v,a,b){ return v < a ? a : (v > b ? b : v); }
function frac(x){ return x - Math.floor(x); }
function easeOut(x){ return 1 - (1 - x) * (1 - x); }
function rgba(hex, a){
  var r = parseInt(hex.slice(1,3),16), g = parseInt(hex.slice(3,5),16), b = parseInt(hex.slice(5,7),16);
  return 'rgba(' + r + ',' + g + ',' + b + ',' + a + ')';
}
// 글자가 화면을 넘치지 않도록 폰트 크기를 자동 축소
function fitFont(text, maxWidth, size, weight){
  var s = size;
  ctx.font = (weight ? weight + ' ' : '') + s + 'px sans-serif';
  while(s > 8 && ctx.measureText(text).width > maxWidth){
    s -= 0.5;
    ctx.font = (weight ? weight + ' ' : '') + s + 'px sans-serif';
  }
}

/* ---------- 배경 별 ---------- */
var stars = [];
function initStars(){
  stars.length = 0;
  for(var i = 0; i < 70; i++){
    stars.push({ x:frac(i*0.7548776)*W, y:frac(i*0.367+0.31)*H, r:0.5+frac(i*0.211)*1.3, v:8+frac(i*0.577)*30, a:0.12+frac(i*0.401)*0.45 });
  }
}
initStars();

/* ---------- 탄 스프라이트 캐시 (발광을 미리 구워 drawImage만 사용) ---------- */
var spriteCache = {};
function sprite(color, r){
  var key = color + '_' + r;
  if(spriteCache[key]) return spriteCache[key];
  var pad = 7, size = Math.ceil((r + pad) * 2), S = 2;
  var c = document.createElement('canvas');
  c.width = size * S; c.height = size * S;
  var g = c.getContext('2d');
  var m = size * S / 2, rr = r * S;
  var gr = g.createRadialGradient(m, m, rr * 0.3, m, m, (r + pad) * S);
  gr.addColorStop(0, rgba(color, 0.8));
  gr.addColorStop(0.55, rgba(color, 0.25));
  gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr; g.fillRect(0, 0, size * S, size * S);
  g.beginPath(); g.arc(m, m, rr * 0.82, 0, TAU); g.fillStyle = color; g.fill();
  g.beginPath(); g.arc(m, m, rr * 0.4, 0, TAU); g.fillStyle = '#ffffff'; g.fill();
  spriteCache[key] = c; return c;
}

/* ---------- 상태 ---------- */
var ST = 'title';          // title | select | settings | play | dead | clear | success
var stateTime = 0, nowSec = 0;
var paused = false;        // 일시정지(버튼·자동)
var bossIdx = 0;           // 0..3
var fightT = 0;            // 인트로가 끝난 뒤의 생존 시간(초)
var introT = 0;
var deadBossN = 1, deadTime = 0, newBest = false, deadPattern = '';
var curSeg = -1, patName = '', patT = 0;
var flash = 0, shake = 0;
var noclip = false;        // 테스트용(게임플레이에 영향 없음)
var gravityForce = 1, gravityFlow = 0, playerPullX = 0, playerPullY = 0;
var gravityMiniHoles = [];
var resetConfirmOpen = false, resetHold = 0, resetHoldActive = false;
var resetPointerId = -1, resetNotice = 0;

var P = { x: 180, y: 550 };
function resetPlayer(){ P.x = W / 2; P.y = H - 90; }
resetPlayer();

var boss = { x: 180, y: 100 };

var bullets = [];   // {x,y,vx,vy,r,c}
var lasers = [];    // {ox,oy,a0,dir,sw,tF,dur,hw,c}
var parts = [];     // {x,y,vx,vy,t,c}

/* ---------- 최고 기록 ---------- */
function emptyBest(){
  return { boss: 0, time: 0, clear: 0 };
}
function loadBest(){
  var o = readStorageJSON('neonbullet_best');
  if(!isRecord(o)) return emptyBest();
  var boss = o.boss, time = o.time, clear = o.clear;
  if(!isIntegerInRange(boss, 1, BOSSES.length) || !isFiniteNumber(time) || time < 0 || time > CLEAR_TIME){
    return emptyBest();
  }
  if(clear === undefined) clear = time >= CLEAR_TIME ? boss : boss - 1;
  if(!isIntegerInRange(clear, 0, BOSSES.length) || clear > boss) return emptyBest();
  return { boss: boss, time: time, clear: clear };
}
function saveBest(){
  try{
    localStorage.setItem('neonbullet_best', JSON.stringify({
      boss: best.boss,
      time: best.time,
      clear: best.clear
    }));
  }catch(e){}
}
/* ---------- 생성 헬퍼 ---------- */
var noSpawn = false;   // 시간 점프 시 과거 보충 생성 억제(테스트/복구용, 일반 플레이에서는 항상 false)
var jumped = false;
function bulletLimit(){ return MAXB; }
function spawnB(x, y, vx, vy, r, c, aim){
  if(noSpawn || bullets.length >= bulletLimit()) return;
  bullets.push({ x:x, y:y, vx:vx, vy:vy, r:r, c:c, aim:!!aim });
}
function spawnGravityBullet(x, y, vx, vy, r, c, extra){
  if(noSpawn || bullets.length >= bulletLimit()) return;
  r = r || 4;
  var b = { x:x, y:y, vx:vx, vy:vy, r:r, c:c, aim:false, life:0, maxSpeed:240 };
  if(extra){
    for(var k in extra){
      if(Object.prototype.hasOwnProperty.call(extra, k)) b[k] = extra[k];
    }
  }
  bullets.push(b);
}
function ringB(x, y, n, speed, off, r, c){
  for(var i = 0; i < n; i++){
    var a = off + i * TAU / n;
    spawnB(x + Math.sin(a) * 14, y + Math.cos(a) * 14, Math.sin(a) * speed, Math.cos(a) * speed, r, c);
  }
}
// 각도 규약: 0 = 아래 방향. 방향 벡터 = (sin a, cos a)
function aimedB(x, y, speed, r, c, off){
  var a = Math.atan2(P.x - x, P.y - y) + (off || 0);
  spawnB(x, y, Math.sin(a) * speed, Math.cos(a) * speed, r, c, true);
}
function spawnLaser(ox, oy, a0, dir, sw, tF, dur, hw, c, warn){
  lasers.push({ ox:ox, oy:oy, a0:a0, dir:dir, sw:sw, tF:tF, dur:dur, hw:hw, c:c, warn:warn || LASER_WARN });
}
function gravityWarmupScale(){
  var t = clamp(fightT / GRAVITY_WARMUP, 0, 1), e = t * t * (3 - 2 * t);
  return GRAVITY_WARMUP_SCALE + (1 - GRAVITY_WARMUP_SCALE) * e;
}
function gravityRandomHoleCount(){
  return GRAVITY_HOLE_MIN + Math.floor(rand() * (GRAVITY_HOLE_MAX - GRAVITY_HOLE_MIN + 1));
}
function gravityAddMiniHole(x, y, delay){
  gravityMiniHoles.push({
    x:clamp(x, 24, W - 24), y:clamp(y, H * 0.28, H - 32),
    delay:delay || 0, age:0, strength:0, r:22
  });
}
function gravityRandomMiniHoles(){
  var count = gravityRandomHoleCount();
  for(var i = 0; i < count; i++){
    gravityAddMiniHole(W * (0.16 + rand() * 0.68), H * (0.28 + rand() * 0.40), i * 0.18);
  }
}
function gravityAimedFan(x, y, speed, count, spread, r, c){
  var base = Math.atan2(P.x - x, P.y - y);
  for(var i = 0; i < count; i++){
    var a = base + (i - (count - 1) / 2) * spread;
    spawnGravityBullet(x, y, Math.sin(a) * speed, Math.cos(a) * speed, r, c, { maxSpeed:speed * 1.5, gravityScale:GRAVITY_AIMED_SCALE });
  }
}
function gravityRadialBurst(x, y, count, speed, offset, r, c){
  for(var i = 0; i < count; i++){
    var a = offset + i * TAU / count;
    spawnGravityBullet(x, y, Math.cos(a) * speed, Math.sin(a) * speed, r, c, { maxSpeed:speed * 1.5 });
  }
}
function gravityBlackHoleBarrage(t, st, now){
  if(st.init === undefined){
    st.init = true; st.shotT = GRAVITY_WARN_TIME; st.n = 0; st.holeT = 0;
    gravityMiniHoles.length = 0;
  }
  while(st.holeT <= t){
    gravityRandomMiniHoles();
    st.holeT += GRAVITY_HOLE_SPAWN_MIN + rand() * (GRAVITY_HOLE_SPAWN_MAX - GRAVITY_HOLE_SPAWN_MIN);
  }
  while(st.shotT <= t){
    gravityRadialBurst(boss.x, boss.y, 10, 155 + (st.n % 3) * 15, st.n * 0.37, 4.5, st.n % 2 ? COL.orange : '#ffffff');
    if(st.n % 2 === 0) gravityAimedFan(boss.x, boss.y, 190, 5, 0.13, 4.5, '#ffffff');
    st.shotT += 0.42; st.n++;
  }
}
function burst(x, y, n, color){
  for(var i = 0; i < n; i++){
    var a = TAU * frac(i * 0.7548776 + nowSec * 0.37);
    var s = 60 + 240 * frac(i * 0.367 + 0.19);
    parts.push({ x:x, y:y, vx:Math.cos(a)*s, vy:Math.sin(a)*s, t:0.45 + frac(i*0.631+0.11)*0.45, c:(i % 3 === 0 ? '#ffffff' : color) });
  }
}

/* ---------- 보스 정의 (패턴은 항상 이 순서대로 반복) ---------- */
var BOSSES = [
  { name:'PRISM', shape:3, color:COL.pink, cycle:12, segs:[
    { name:'링 버스트', dur:4, fire:function(t, st, now){
        if(st.t === undefined){ st.t = 0; st.n = 0; }
        while(st.t <= t){
          // 연사마다 탄 수·속도·각도 오프셋을 바꾸고, 가끔 조준탄을 섞어 가만히 있으면 당하게 한다
          var n = 20 + Math.floor(rand() * 10);
          var sp = 125 + rand() * 55;
          ringB(boss.x, boss.y + 26, n, sp, st.n * 0.37 + rand() * TAU, 5, COL.pink);
          if(st.n % 2 === 1) aimedB(boss.x, boss.y + 18, 250, 4.5, COL.cyan, 0);
          st.t += 0.75; st.n++;
        } } },
    { name:'조준 3연발', dur:4, fire:function(t, st, now){
        if(st.t === undefined){ st.t = 0; }
        while(st.t <= t){
          aimedB(boss.x, boss.y + 18, 235, 4.5, COL.cyan, -0.22);
          aimedB(boss.x, boss.y + 18, 235, 4.5, COL.cyan, 0);
          aimedB(boss.x, boss.y + 18, 235, 4.5, COL.cyan, 0.22);
          st.t += 0.75;
        } } },
    { name:'비', dur:4, fire:function(t, st, now){
        if(st.t === undefined){ st.t = 0; st.n = 0; }
        while(st.t <= t){
          spawnB(frac(0.618034 * st.n) * W, -12, Math.sin(st.n * 2.4) * 22, 175 + 25 * (st.n % 3), 4.5, COL.yellow);
          st.t += 0.11; st.n++;
        } } }
  ]},
  { name:'SIREN', shape:4, color:COL.cyan, cycle:16, segs:[
    { name:'회전 나선', dur:5, fire:function(t, st, now){
        if(st.t === undefined){ st.t = 0; }
        while(st.t <= t){
          var a = st.t * 5.2;
          for(var k = 0; k < 2; k++){
            var aa = a + k * Math.PI;
            spawnB(boss.x, boss.y + 10, Math.sin(aa) * 160, Math.cos(aa) * 160, 4.5, COL.cyan);
          }
          st.t += 0.1;
        } } },
    { name:'스윕 레이저', dur:6, fire:function(t, st, now){
        if(st.l1 === undefined){ st.l1 = 0; st.l2 = 0; st.t = 0; st.n = 0; }
        if(!st.l1 && t >= 0.1){ st.l1 = 1; spawnLaser(boss.x, boss.y, -0.55, 1, 0.4, now + LASER_WARN, 3.0, 8, COL.cyan); }
        if(!st.l2 && t >= 3.3){ st.l2 = 1; spawnLaser(boss.x, boss.y, 0.55, -1, 0.4, now + LASER_WARN, 2.2, 8, COL.cyan); }
        while(st.t <= t){
          spawnB(frac(0.7071 * st.n + 0.13) * W, -12, 0, 150, 4.5, COL.yellow);
          st.t += 0.5; st.n++;
        } } },
    { name:'링 + 저격', dur:5, fire:function(t, st, now){
        if(st.r === undefined){ st.r = 0; st.a = 0; }
        while(st.r <= t){ ringB(boss.x, boss.y + 20, 20, 135, st.r * 0.3, 5, COL.pink); st.r += 1.6; }
        while(st.a <= t){ aimedB(boss.x, boss.y + 14, 300, 4.5, COL.yellow, 0); st.a += 0.8; }
        } }
  ]},
  { name:'NOVA', shape:6, color:COL.yellow, cycle:22, segs:[
    { name:'3연 나선', dur:5, fire:function(t, st, now){
        if(st.t === undefined){ st.t = 0; }
        while(st.t <= t){
          var a = st.t * 4.2;
          for(var k = 0; k < 3; k++){
            var aa = a + k * TAU / 3;
            spawnB(boss.x, boss.y + 10, Math.sin(aa) * 175, Math.cos(aa) * 175, 4.5, COL.pink);
          }
          st.t += 0.11;
        } } },
    { name:'탄막 벽', dur:6, fire:function(t, st, now){
        if(st.t === undefined){ st.t = 0; st.n = 0; }
        while(st.t <= t){
          var gx = 70 + frac(0.580033 * st.n) * (W - 140);
          for(var i = 0; i < 13; i++){
            var xw = 14 + (W - 28) * i / 12;
            if(Math.abs(xw - gx) > 55) spawnB(xw, -12, 0, 190, 5, COL.yellow);
          }
          st.t += 1.1; st.n++;
        } } },
    { name:'고속 저격', dur:5, fire:function(t, st, now){
        if(st.a === undefined){ st.a = 0.3; st.r = 0; }
        while(st.a <= t){ aimedB(boss.x, boss.y + 14, 330, 4.5, COL.cyan, 0); st.a += 0.65; }
        while(st.r <= t){ ringB(boss.x, boss.y + 20, 12, 125, st.r * 0.4, 5, COL.pink); st.r += 1.7; }
        } },
    { name:'레이저 부채꼴', dur:6, fire:function(t, st, now){
        if(st.l === undefined){ st.l = 0; st.t = 0; st.n = 0; }
        // 경고 1.0초 + 동시 발사 최대 2개로 조정(기존: 0.7초·3개 겹침)
        if(st.l < 1 && t >= 0.2){ st.l = 1; spawnLaser(boss.x, boss.y, -0.7, 1, 0.30, now + NOVA_WARN, 2.4, 8, COL.yellow, NOVA_WARN); }
        if(st.l < 2 && t >= 1.6){ st.l = 2; spawnLaser(boss.x, boss.y, 0.7, -1, 0.30, now + NOVA_WARN, 2.4, 8, COL.yellow, NOVA_WARN); }
        if(st.l < 3 && t >= 3.4){ st.l = 3; spawnLaser(boss.x, boss.y, 0, 1, 0.35, now + NOVA_WARN, 1.6, 8, COL.yellow, NOVA_WARN); }
        while(st.t <= t){
          spawnB(frac(0.419 * st.n + 0.07) * W, -12, 0, 145, 4.5, COL.pink);
          st.t += 0.55; st.n++;
        } } }
  ]},
  { name:'GRAVITY', shape:0, color:COL.orange, cycle:24, fixedOrder:true, blackHole:true, segs:[
    { name:'블랙홀 탄막', dur:8, fire:gravityBlackHoleBarrage },
    { name:'블랙홀 탄막', dur:8, fire:gravityBlackHoleBarrage },
    { name:'블랙홀 탄막', dur:8, fire:gravityBlackHoleBarrage }
  ]}
];

// 주기마다 패턴 순서를 섞기 위한 상태 초기화
for(var bi = 0; bi < BOSSES.length; bi++){
  var order0 = [];
  for(var k0 = 0; k0 < BOSSES[bi].segs.length; k0++) order0.push(k0);
  BOSSES[bi].order = order0;
  BOSSES[bi].lastCycle = -1;
}
var best = loadBest();

/* ---------- 진행 흐름 ---------- */
function resetSegs(b){
  for(var i = 0; i < b.segs.length; i++) b.segs[i]._st = {};
}
function shuffleOrder(b){
  for(var i = b.order.length - 1; i > 0; i--){
    var j = Math.floor(rand() * (i + 1));
    var tmp = b.order[i]; b.order[i] = b.order[j]; b.order[j] = tmp;
  }
}
function startBoss(i){
  bossIdx = i;
  bullets.length = 0; lasers.length = 0; parts.length = 0;
  gravityMiniHoles.length = 0;
  resetPlayer();
  fightT = 0; introT = 0;
  resetSegs(BOSSES[i]);
  BOSSES[i].lastCycle = -1;   // 새 전투는 항상 패턴 순서부터 섞는다
  curSeg = -1;
  patName = ''; patT = 0; flash = 0; shake = 0;
  gravityForce = 1; gravityFlow = 0; playerPullX = 0; playerPullY = 0;
  paused = false;
  // 재시작 순간에도 손가락을 누르고 있으면, 현재 손가락 위치로 앵커를 재조정한다(튐 방지)
  if(touching){ lastTX = lastPX; lastTY = lastPY; }
  ST = 'play'; stateTime = 0;
}
function die(){
  ST = 'dead'; stateTime = 0;
  if(bossIdx === 3){ gravityMiniHoles.length = 0; }
  flash = 1; shake = 1;
  deadBossN = bossIdx + 1; deadTime = fightT; deadPattern = patName;
  burst(P.x, P.y, 42, BOSSES[bossIdx].color);
  beep(160, 0.35, 'sawtooth', 0.08);
  best.clear = Math.max(best.clear, bossIdx);
  var prog = bossIdx * CLEAR_TIME + fightT;
  if(prog > (best.boss - 1) * CLEAR_TIME + best.time){
    best.boss = bossIdx + 1; best.time = fightT; newBest = true;
  } else { newBest = false; }
  saveBest();
}
function bossCleared(){
  ST = 'clear'; stateTime = 0; flash = 0.6;
  bullets.length = 0; lasers.length = 0;
  if(bossIdx === 3){ gravityMiniHoles.length = 0; }
  burst(boss.x, boss.y, 36, BOSSES[bossIdx].color);
  beep(660, 0.12, 'square', 0.05); beep(990, 0.18, 'square', 0.04);
  best.clear = Math.max(best.clear, bossIdx + 1);
  var prog = (bossIdx + 1) * CLEAR_TIME;
  if(prog > (best.boss - 1) * CLEAR_TIME + best.time){
    best.boss = bossIdx + 1; best.time = CLEAR_TIME;
  }
  saveBest();
}

/* ---------- 패턴 구동 ---------- */
function runPatterns(){
  var b = BOSSES[bossIdx];
  var cycleIdx = Math.floor(fightT / b.cycle);
  if(cycleIdx !== b.lastCycle){
    b.lastCycle = cycleIdx;
    if(!b.fixedOrder) shuffleOrder(b);
    resetSegs(b);
    curSeg = -1;
  }
  var ct = fightT % b.cycle;
  var acc = 0, segIdx = b.order[b.order.length - 1];
  for(var i = 0; i < b.order.length; i++){
    var s = b.segs[b.order[i]];
    if(ct < acc + s.dur){ segIdx = b.order[i]; break; }
    acc += s.dur;
  }
  var seg = b.segs[segIdx];
  if(segIdx !== curSeg){
    curSeg = segIdx;
    resetSegs(b);
    patName = seg.name; patT = 2.0;
    // 시간 점프 직후 세그먼트 중간에 들어왔다면, 지나간 분량의 생성은 억제
    noSpawn = jumped && (ct - acc) > 0.5;
    jumped = false;
  } else {
    noSpawn = false;
  }
  seg.fire(ct - acc, seg._st, fightT);
  noSpawn = false;
}

/* ---------- 업데이트 ---------- */
function updateGravityForce(dt){
  gravityFlow += gravityForce * dt;
}
function gravityCapPull(x, y){
  var mag = Math.sqrt(x * x + y * y);
  if(mag > PLAYER_PULL_MAX) return { x:x / mag * PLAYER_PULL_MAX, y:y / mag * PLAYER_PULL_MAX };
  return { x:x, y:y };
}
function updateGravityPlayer(dt){
  var dx = boss.x - P.x, dy = boss.y - P.y, len = Math.sqrt(dx * dx + dy * dy) || 1;
  var targetX = dx / len * PLAYER_PULL_MAX * gravityForce;
  var targetY = dy / len * PLAYER_PULL_MAX * gravityForce;
  for(var i = 0; i < gravityMiniHoles.length; i++){
    var h = gravityMiniHoles[i]; if(h.strength <= 0) continue;
    var hx = h.x - P.x, hy = h.y - P.y, hd = Math.sqrt(hx * hx + hy * hy) || 1;
    var falloff = clamp(1 - hd / 240, 0, 1), force = PLAYER_PULL_MAX * 0.45 * h.strength * falloff;
    targetX += hx / hd * force; targetY += hy / hd * force;
  }
  var current = gravityCapPull(targetX, targetY); playerPullX = current.x; playerPullY = current.y;
  P.x = clamp(P.x + playerPullX * dt, 14, W - 14);
  P.y = clamp(P.y + playerPullY * dt, H * 0.32, H - 16);
}
function gravityAccelerate(b, dx, dy, accel, dt){
  var len = Math.sqrt(dx * dx + dy * dy); if(len < 0.001 || accel === 0) return;
  b.vx += dx / len * accel * dt; b.vy += dy / len * accel * dt;
}
function gravityCapBullet(b){
  var cap = b.maxSpeed || 240, speed = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
  if(speed > cap){ b.vx *= cap / speed; b.vy *= cap / speed; }
}
function gravityApplyField(b, dt){
  var gravityScale = b.gravityScale === undefined ? 1 : b.gravityScale;
  gravityAccelerate(b, boss.x - b.x, boss.y - b.y, GRAVITY_BULLET_ACCEL * gravityForce * gravityScale, dt);
  for(var i = 0; i < gravityMiniHoles.length; i++){
    var h = gravityMiniHoles[i]; if(h.strength <= 0) continue;
    var dx = h.x - b.x, dy = h.y - b.y, dist = Math.sqrt(dx * dx + dy * dy) || 1;
    var falloff = clamp(1 - dist / 240, 0, 1);
    gravityAccelerate(b, dx, dy, GRAVITY_MINI_ACCEL * h.strength * falloff, dt);
  }
  gravityCapBullet(b);
}
function gravityBulletGone(b){
  return b.x < -40 || b.x > W + 40 || b.y < -40 || b.y > H + 40 || b.life > 5;
}
function updateGravityBullet(b, dt){
  b.life += dt;
  var bd = dt * gravityWarmupScale();
  gravityApplyField(b, bd);
  b.x += b.vx * bd; b.y += b.vy * bd;
}
function moveBullets(dt){
  var m = 40;
  for(var i = bullets.length - 1; i >= 0; i--){
    var b = bullets[i];
    if(bossIdx === 3){
      updateGravityBullet(b, dt);
      if(gravityBulletGone(b)){ bullets[i] = bullets[bullets.length - 1]; bullets.pop(); }
      continue;
    }
    b.x += b.vx * dt; b.y += b.vy * dt;
    if(b.x < -m || b.x > W + m || b.y < -m || b.y > H + m){
      bullets[i] = bullets[bullets.length - 1]; bullets.pop();
    }
  }
}
function updateGravityMiniHoles(dt){
  for(var i = gravityMiniHoles.length - 1; i >= 0; i--){
    var h = gravityMiniHoles[i]; h.age += dt;
    var local = h.age - h.delay;
    if(local < 0){ h.strength = 0; continue; }
    if(local < GRAVITY_WARN_TIME){ h.strength = 0; }
    else if(local < GRAVITY_WARN_TIME + GRAVITY_MINI_LIFE){
      h.strength = clamp((local - GRAVITY_WARN_TIME) / GRAVITY_FORCE_TIME, 0, 1);
    } else if(local < GRAVITY_WARN_TIME + GRAVITY_MINI_LIFE + GRAVITY_FORCE_TIME){
      h.strength = 1 - (local - GRAVITY_WARN_TIME - GRAVITY_MINI_LIFE) / GRAVITY_FORCE_TIME;
    } else { h.strength = 0; gravityMiniHoles.splice(i, 1); }
  }
}

function updateLasers(){
  for(var i = lasers.length - 1; i >= 0; i--){
    var l = lasers[i];
    // 경고 중에는 origin이 보스를 따라가 "보스가 충전하는" 느낌을 주고,
    // 발사 순간에 고정한다(발사 후 보스가 따라오면 스윕이 화면 전체를 덮는 함정이 생김)
    if(fightT < l.tF){ l.ox = boss.x; l.oy = boss.y; }
    if(!l.fired && fightT >= l.tF){
      l.fired = true;               // 발사 순간 보스에서 섬광·파티클·효과음
      burst(l.ox, l.oy, 12, l.c);
      beep(880, 0.08, 'square', 0.04);
    }
    if(fightT > l.tF + l.dur + 0.05) lasers.splice(i, 1);
  }
}
function laserHit(l){
  if(fightT < l.tF || fightT > l.tF + l.dur) return false;
  var a = l.a0 + l.dir * l.sw * (fightT - l.tF);
  var dx = Math.sin(a), dy = Math.cos(a);
  var px = P.x - l.ox, py = P.y - l.oy;
  var proj = px * dx + py * dy;
  if(proj < 10) return false;
  if(proj > 1700 * clamp((fightT - l.tF) / 0.12, 0, 1)) return false;  // 발사 직후 빔이 뻗는 중
  var perp = Math.abs(px * dy - py * dx);
  return perp < l.hw + HITBOX;
}
function checkHits(){
  if(noclip) return false;
  var i, b, dx, dy, rr;
  for(i = 0; i < bullets.length; i++){
    b = bullets[i];
    dx = b.x - P.x; dy = b.y - P.y;
    rr = b.r * 0.8 + HITBOX;   // 판정은 눈에 보이는 탄보다 약간 관대하게(공평성)
    if(dx * dx + dy * dy < rr * rr){ die(); return true; }
  }
  for(i = 0; i < lasers.length; i++){
    if(laserHit(lasers[i])){ die(); return true; }
  }
  return false;
}

/* ---------- 보스 움직임 (보스마다 다른 궤적) ---------- */
function moveBoss(t){
  if(bossIdx === 3){ boss.x = W / 2; boss.y = H * 0.16; return; }
  var ramp = clamp(t / 1.2, 0, 1);   // 등장 직후 부드럽게 이동을 시작
  var dx = 0, dy = 0;
  if(bossIdx === 0){        // PRISM: 원형 궤도
    dx = Math.sin(t * 0.9) * W * 0.24;
    dy = (1 - Math.cos(t * 0.9)) * H * 0.035;
  } else if(bossIdx === 1){ // SIREN: 8자 궤적
    dx = Math.sin(t * 0.7) * W * 0.28;
    dy = Math.sin(t * 1.4) * H * 0.05;
  } else if(bossIdx === 2){ // NOVA: 빠른 불규칙 기동
    dx = Math.sin(t * 1.3) * Math.cos(t * 0.41) * W * 0.30;
    dy = Math.sin(t * 1.9) * H * 0.06;
  }
  boss.x = W / 2 + dx * ramp;
  boss.y = H * 0.16 + dy * ramp;
}

function updateReset(dt){
  if(resetNotice > 0) resetNotice = Math.max(0, resetNotice - dt);
  if(!resetConfirmOpen || !resetHoldActive) return;
  resetHold = Math.min(1, resetHold + dt);
  if(resetHold >= 1) confirmReset();
}
function closeResetDialog(){
  resetConfirmOpen = false; resetHoldActive = false; resetHold = 0; resetPointerId = -1;
}
function confirmReset(){
  best = { boss: 0, time: 0, clear: 0 }; saveBest();
  closeResetDialog(); resetNotice = 2; newBest = false;
  if(settingsFrom === 'pause'){
    settingsFrom = 'title'; paused = false;
    bullets.length = 0; lasers.length = 0; parts.length = 0;
  }
  beep(520, 0.05);
}
function update(dt){
  updateReset(dt);
  if(paused) return;         // 일시정지 중에는 모든 시간·물리 정지
  nowSec += dt; stateTime += dt;
  var i, s, p;
  for(i = 0; i < stars.length; i++){
    s = stars[i]; s.y += s.v * dt;
    if(s.y > H + 2){ s.y = -2; s.x = frac(s.x * 0.618034 + 0.313) * W; }
  }
  for(i = parts.length - 1; i >= 0; i--){
    p = parts[i]; p.t -= dt;
    if(p.t <= 0){ parts[i] = parts[parts.length - 1]; parts.pop(); }
    else { p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= 0.985; p.vy *= 0.985; }
  }
  if(flash > 0) flash = Math.max(0, flash - dt * 2.5);
  if(shake > 0) shake = Math.max(0, shake - dt * 2.5);
  if(patT > 0) patT -= dt;

  if(ST === 'play'){
    if(introT < INTRO){
      introT += dt;
      boss.x = W / 2;
      boss.y = -70 + (H * 0.16 + 70) * easeOut(clamp(introT / INTRO, 0, 1));
      return;
    }
    fightT += dt;
    moveBoss(fightT);
    runPatterns();
    if(bossIdx === 3){
      updateGravityForce(dt);
      updateGravityPlayer(dt);
      updateGravityMiniHoles(dt);
    }
    moveBullets(dt);
    updateLasers();
    if(fightT >= CLEAR_TIME){ bossCleared(); return; }  // 30초 생존이 먼저, 클리어 판정이 사망보다 우선
    if(checkHits()) return;
  } else if(ST === 'dead'){
    moveBullets(dt);
    if(stateTime >= 0.5) startBoss(bossIdx);   // 0.5초 만에 즉시 재시작
  } else if(ST === 'clear'){
    if(stateTime >= 1.4){
      // 클리어 후에는 다음 보스를 자동 시작하지 않고 보스 선택 화면으로
      if(bossIdx >= BOSSES.length - 1 && best.clear >= BOSSES.length){ ST = 'success'; stateTime = 0; }
      else { ST = 'select'; stateTime = 0; }
    }
  }
}

/* ---------- 렌더 ---------- */
function polyPath(r, n){
  for(var i = 0; i < n; i++){
    var a = i * TAU / n - Math.PI / 2;
    var x = Math.cos(a) * r, y = Math.sin(a) * r;
    if(i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
  }
}
function drawGravityIcon(r){
  ctx.save(); ctx.shadowColor = COL.orange; ctx.shadowBlur = 18;
  ctx.fillStyle = '#05050a'; ctx.beginPath(); ctx.arc(0, 0, r * 0.72, 0, TAU); ctx.fill();
  ctx.strokeStyle = COL.orange; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.stroke();
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, r + 4, nowSec * 0.8, nowSec * 0.8 + Math.PI * 1.35); ctx.stroke();
  ctx.restore();
}
function drawGravityField(){
  if(bossIdx !== 3) return;
  ctx.save(); ctx.translate(boss.x, boss.y);
  for(var i = 0; i < 18; i++){
    var phase = frac(gravityFlow * 0.35 + i / 18), radius = 86 - 48 * phase;
    var a = i * TAU / 18 + nowSec * 0.15, x = Math.cos(a) * radius, y = Math.sin(a) * radius;
    ctx.globalAlpha = Math.sin(phase * Math.PI) * 0.9;
    ctx.fillStyle = i % 3 === 0 ? '#ffffff' : COL.orange;
    ctx.beginPath(); ctx.arc(x, y, 1.5, 0, TAU); ctx.fill();
    ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x - Math.cos(a) * 4, y - Math.sin(a) * 4); ctx.stroke();
  }
  ctx.restore();
}
function drawGravityMiniHoles(){
  for(var i = 0; i < gravityMiniHoles.length; i++){
    var h = gravityMiniHoles[i], local = h.age - h.delay; if(local < 0) continue;
    ctx.save(); ctx.translate(h.x, h.y);
    if(local < GRAVITY_WARN_TIME){
      var p = local / GRAVITY_WARN_TIME; ctx.globalAlpha = 0.35 + 0.55 * p;
      ctx.strokeStyle = COL.orange; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
      ctx.beginPath(); ctx.arc(0, 0, h.r + 10 * (1 - p), 0, TAU); ctx.stroke();
    } else {
      var alpha = clamp(h.strength, 0, 1); ctx.globalAlpha = alpha;
      ctx.fillStyle = '#05050a'; ctx.beginPath(); ctx.arc(0, 0, h.r * 0.68, 0, TAU); ctx.fill();
      ctx.strokeStyle = COL.orange; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(0, 0, h.r, 0, TAU); ctx.stroke();
      ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 1; ctx.beginPath(); ctx.arc(0, 0, h.r + 4, nowSec, nowSec + Math.PI * 1.2); ctx.stroke();
      for(var j = 0; j < 8; j++){
        var phase = frac(nowSec * 0.5 + j / 8), radius = h.r + 25 - 20 * phase, a = j * TAU / 8 + nowSec * 0.2;
        ctx.globalAlpha = alpha * Math.sin(phase * Math.PI); ctx.fillStyle = j % 2 ? COL.orange : '#ffffff';
        ctx.beginPath(); ctx.arc(Math.cos(a) * radius, Math.sin(a) * radius, 1.3, 0, TAU); ctx.fill();
      }
    }
    ctx.restore();
  }
}
function drawStars(){
  for(var i = 0; i < stars.length; i++){
    var s = stars[i];
    ctx.globalAlpha = s.a; ctx.fillStyle = '#9fb4ff';
    ctx.fillRect(s.x, s.y, s.r, s.r);
  }
  ctx.globalAlpha = 1;
}
function drawBullets(){
  for(var i = 0; i < bullets.length; i++){
    var b = bullets[i], sp = sprite(b.c, b.r), h = sp.width / (2 * 2);
    ctx.drawImage(sp, b.x - h, b.y - h, h * 2, h * 2);
  }
}
function drawLasers(){
  var i, l, a, dx, dy;
  for(i = 0; i < lasers.length; i++){
    l = lasers[i];
    if(fightT >= l.tF - l.warn && fightT < l.tF){
      // 경고: 시작 각도 점선 + 실제 쓸고 지나갈 부채꼴 범위를 함께 표시
      var aEnd = l.a0 + l.dir * l.sw * l.dur;
      ctx.save();
      ctx.globalAlpha = 0.10 + 0.07 * Math.abs(Math.sin(fightT * 22));
      ctx.fillStyle = l.c;
      ctx.beginPath();
      ctx.moveTo(l.ox, l.oy);
      for(var s = 0; s <= 24; s++){
        var aa = l.a0 + (aEnd - l.a0) * s / 24;
        ctx.lineTo(l.ox + Math.sin(aa) * 1700, l.oy + Math.cos(aa) * 1700);
      }
      ctx.closePath(); ctx.fill();
      a = l.a0; dx = Math.sin(a); dy = Math.cos(a);
      ctx.globalAlpha = 0.3 + 0.35 * Math.abs(Math.sin(fightT * 22));
      ctx.strokeStyle = l.c; ctx.lineWidth = 2; ctx.setLineDash([8, 8]);
      ctx.beginPath(); ctx.moveTo(l.ox, l.oy); ctx.lineTo(l.ox + dx * 1700, l.oy + dy * 1700); ctx.stroke();
      ctx.setLineDash([]);
      // 보스 주변 충전 링: 발사 직전 커지면서 보스가 충전하는 느낌
      var charge = clamp(1 - (l.tF - fightT) / l.warn, 0, 1);
      ctx.globalAlpha = 0.4 + charge * 0.6;
      ctx.strokeStyle = l.c; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(l.ox, l.oy, 8 + charge * 12, 0, TAU); ctx.stroke();
      ctx.restore();
    } else if(fightT >= l.tF && fightT <= l.tF + l.dur){
      a = l.a0 + l.dir * l.sw * (fightT - l.tF);
      dx = Math.sin(a); dy = Math.cos(a);
      var len = 1700 * clamp((fightT - l.tF) / 0.12, 0, 1);   // 발사 직후 보스에서 빔이 뻗는다
      ctx.save();
      ctx.shadowColor = l.c; ctx.shadowBlur = 18;
      ctx.strokeStyle = l.c; ctx.globalAlpha = 0.55; ctx.lineWidth = l.hw * 2;
      ctx.beginPath(); ctx.moveTo(l.ox, l.oy); ctx.lineTo(l.ox + dx * len, l.oy + dy * len); ctx.stroke();
      ctx.globalAlpha = 1; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = l.hw * 0.5;
      ctx.beginPath(); ctx.moveTo(l.ox, l.oy); ctx.lineTo(l.ox + dx * len, l.oy + dy * len); ctx.stroke();
      ctx.restore();
    }
  }
}
function drawBoss(){
  var b = BOSSES[bossIdx];
  var r = 34 + Math.sin(nowSec * 3) * 2;
  ctx.save();
  ctx.translate(boss.x, boss.y);
  ctx.shadowColor = b.color; ctx.shadowBlur = 24;
  if(b.blackHole){
    drawGravityIcon(r);
  } else {
    ctx.rotate(nowSec * 0.6);
    ctx.strokeStyle = b.color; ctx.lineWidth = 3;
    ctx.beginPath(); polyPath(r, b.shape); ctx.closePath(); ctx.stroke();
    ctx.globalAlpha = 0.12; ctx.fillStyle = b.color; ctx.fill();
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    ctx.beginPath(); ctx.arc(0, 0, 7, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
  }
  ctx.restore();
}
function drawPlayer(){
  var x = P.x, y = P.y;
  ctx.save();
  ctx.shadowColor = '#ffffff'; ctx.shadowBlur = 10;
  ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x, y - 12); ctx.lineTo(x + 9, y + 9); ctx.lineTo(x - 9, y + 9); ctx.closePath();
  ctx.stroke();
  ctx.globalAlpha = 0.15; ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.globalAlpha = 1; ctx.shadowBlur = 0;
  // 피격 판정 점: 링 반지름을 실제 판정(HITBOX)과 동일하게 표시
  ctx.beginPath(); ctx.arc(x, y, 2.6, 0, TAU); ctx.fillStyle = '#ffffff'; ctx.fill();
  ctx.beginPath(); ctx.arc(x, y, HITBOX, 0, TAU);
  ctx.strokeStyle = 'rgba(255,255,255,' + (0.30 + 0.15 * Math.sin(nowSec * 6)).toFixed(3) + ')';
  ctx.lineWidth = 1; ctx.stroke();
  ctx.restore();
}
function drawParts(){
  for(var i = 0; i < parts.length; i++){
    var p = parts[i];
    ctx.globalAlpha = clamp(p.t * 1.6, 0, 1);
    ctx.fillStyle = p.c;
    ctx.fillRect(p.x - 1.5, p.y - 1.5, 3, 3);
  }
  ctx.globalAlpha = 1;
}

/* ---------- UI 레이아웃 (그리기·입력 처리가 같은 rect를 공유) ---------- */
function inRect(r, x, y){ return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h; }
function pauseBtnRect(){ return { x: W - 54, y: 10, w: 42, h: 32 }; }
function titleSettingsRect(){ return { x: W - 84, y: 8, w: 76, h: 36 }; }
function selectCardRect(i){
  var gap = H * 0.015, top = H * 0.16, bottom = H * 0.76;
  var h = (bottom - top - gap * (BOSSES.length - 1)) / BOSSES.length;
  return { x: W * 0.08, y: top + i * (h + gap), w: W * 0.84, h: h };
}
function selectBackRect(){ return { x: W * 0.3, y: H * 0.80, w: W * 0.4, h: 44 }; }
function pauseMenuRects(){
  var w = W * 0.6, x = (W - w) / 2, h = 48, y0 = H * 0.44;
  return [
    { id:'resume', x:x, y:y0, w:w, h:h },
    { id:'settings', x:x, y:y0 + 64, w:w, h:h },
    { id:'title', x:x, y:y0 + 128, w:w, h:h }
  ];
}
function settingsRowRects(){
  var w = W * 0.76, x = (W - w) / 2, h = 52, y0 = H * 0.26;
  return [
    { id:'sound', x:x, y:y0, w:w, h:h },
    { id:'shake', x:x, y:y0 + 66, w:w, h:h },
    { id:'reset', x:x, y:y0 + 132, w:w, h:h },
    { id:'back', x:x, y:y0 + 198, w:w, h:h }
  ];
}
var settingsFrom = 'title';   // settings 화면에서 돌아갈 곳 ('title' | 'pause')
function isUnlocked(i){ return i === 0 || i < BOSSES.length && i <= best.clear; }
function resetDialogRects(){
  var w = Math.min(W * 0.86, 340), h = Math.min(260, Math.max(220, H - 24));
  var x = (W - w) / 2, y = (H - h) / 2;
  return {
    panel: { x:x, y:y, w:w, h:h },
    cancel: { x:x + 18, y:y + h - 56, w:w - 36, h:42 },
    confirm: { x:x + 18, y:y + 88, w:112, h:34 },
    gauge: { x:x + 18, y:y + 134, w:112, h:6 }
  };
}

function drawPauseBtn(){
  var r = pauseBtnRect();
  ctx.fillStyle = 'rgba(20,28,52,0.65)'; ctx.fillRect(r.x, r.y, r.w, r.h);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(r.x + 13, r.y + 9, 5, 14);
  ctx.fillRect(r.x + 24, r.y + 9, 5, 14);
}
function pauseOverlay(){
  ctx.fillStyle = 'rgba(4,7,18,0.72)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 30px sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('일시정지', W / 2, H * 0.32);
  var pm = pauseMenuRects();
  var labels = { resume: '계속', settings: '설정', title: '타이틀로' };
  for(var i = 0; i < pm.length; i++){
    var r = pm[i];
    ctx.fillStyle = 'rgba(20,28,52,0.92)'; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = 'rgba(200,215,255,0.4)'; ctx.lineWidth = 1; ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = '#ffffff';
    ctx.fillText(labels[r.id], r.x + r.w / 2, r.y + r.h / 2);
  }
}
function selectScreen(){
  ctx.fillStyle = 'rgba(4,7,18,0.82)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  fitFont('도전할 보스를 선택하세요', W * 0.9, 22, 'bold');
  ctx.fillStyle = '#ffffff'; ctx.fillText('도전할 보스를 선택하세요', W / 2, H * 0.12);
  for(var i = 0; i < BOSSES.length; i++){
    var r = selectCardRect(i), unlocked = isUnlocked(i), cleared = best.clear > i;
    ctx.globalAlpha = unlocked ? 1 : 0.35;
    ctx.fillStyle = 'rgba(20,28,52,0.92)'; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = BOSSES[i].color; ctx.lineWidth = 2; ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.save();
    ctx.translate(r.x + 34, r.y + r.h / 2);
    ctx.strokeStyle = BOSSES[i].color; ctx.lineWidth = 2;
    if(BOSSES[i].blackHole) drawGravityIcon(16);
    else { ctx.beginPath(); polyPath(16, BOSSES[i].shape); ctx.closePath(); ctx.stroke(); }
    ctx.restore();
    ctx.textAlign = 'left';
    ctx.font = 'bold 17px sans-serif'; ctx.fillStyle = BOSSES[i].color;
    ctx.fillText((i + 1) + ' ' + BOSSES[i].name, r.x + 62, r.y + r.h * 0.28);
    var names = [];
    for(var k = 0; k < BOSSES[i].segs.length; k++){
      var name = BOSSES[i].segs[k].name;
      if(names[names.length - 1] !== name) names.push(name);
    }
    fitFont(names.join(' · '), r.w - 76, 11);
    ctx.fillStyle = 'rgba(220,230,255,0.8)';
    ctx.fillText(names.join(' · '), r.x + 62, r.y + r.h * 0.55);
    ctx.font = 'bold 11px sans-serif';
    ctx.fillStyle = cleared ? '#7dffb0' : (unlocked ? 'rgba(200,215,255,0.65)' : 'rgba(200,215,255,0.45)');
    var lockText = i === 3 ? '잠금 · NOVA 클리어 필요' : '잠김 · 이전 보스 클리어 필요';
    ctx.fillText(cleared ? '클리어 완료' : (unlocked ? '도전 가능' : lockText), r.x + 62, r.y + r.h * 0.82);
    ctx.globalAlpha = 1;
  }
  var br = selectBackRect();
  ctx.textAlign = 'center';
  ctx.strokeStyle = 'rgba(200,215,255,0.5)'; ctx.lineWidth = 1;
  ctx.strokeRect(br.x, br.y, br.w, br.h);
  ctx.font = 'bold 14px sans-serif'; ctx.fillStyle = 'rgba(220,230,255,0.85)';
  ctx.fillText('타이틀로', br.x + br.w / 2, br.y + br.h / 2);
}
function drawResetDialog(){
  if(!resetConfirmOpen) return;
  var d = resetDialogRects(), p = d.panel;
  ctx.fillStyle = 'rgba(4,7,18,0.78)'; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = 'rgba(20,28,52,0.98)'; ctx.fillRect(p.x, p.y, p.w, p.h);
  ctx.strokeStyle = 'rgba(200,215,255,0.35)'; ctx.lineWidth = 2; ctx.strokeRect(p.x, p.y, p.w, p.h);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 20px sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('초기화 확인', W / 2, p.y + 26);
  var message = '정말 초기화할까요? 최고 기록과 클리어 기록이 모두 사라져요.';
  var parts = message.split('? ');
  fitFont(parts[0] + '?', p.w - 32, 14, 'bold');
  ctx.fillStyle = '#ffffff'; ctx.fillText(parts[0] + '?', W / 2, p.y + 52);
  fitFont(parts[1], p.w - 32, 13);
  ctx.fillStyle = 'rgba(220,230,255,0.9)'; ctx.fillText(parts[1], W / 2, p.y + 74);
  ctx.fillStyle = 'rgba(255,95,110,0.92)'; ctx.fillRect(d.confirm.x, d.confirm.y, d.confirm.w, d.confirm.h);
  ctx.strokeStyle = '#ff5f6e'; ctx.lineWidth = 1; ctx.strokeRect(d.confirm.x, d.confirm.y, d.confirm.w, d.confirm.h);
  ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('초기화', d.confirm.x + d.confirm.w / 2, d.confirm.y + d.confirm.h / 2);
  ctx.font = '10px sans-serif'; ctx.fillStyle = 'rgba(220,230,255,0.7)';
  ctx.fillText('1초 동안 꾹 누르기', d.confirm.x + d.confirm.w / 2, d.gauge.y - 9);
  ctx.fillStyle = 'rgba(200,215,255,0.18)'; ctx.fillRect(d.gauge.x, d.gauge.y, d.gauge.w, d.gauge.h);
  ctx.fillStyle = '#ff5f6e'; ctx.fillRect(d.gauge.x, d.gauge.y, d.gauge.w * clamp(resetHold, 0, 1), d.gauge.h);
  ctx.fillStyle = 'rgba(79,216,255,0.22)'; ctx.fillRect(d.cancel.x, d.cancel.y, d.cancel.w, d.cancel.h);
  ctx.strokeStyle = COL.cyan; ctx.lineWidth = 2; ctx.strokeRect(d.cancel.x, d.cancel.y, d.cancel.w, d.cancel.h);
  ctx.font = 'bold 16px sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('취소', d.cancel.x + d.cancel.w / 2, d.cancel.y + d.cancel.h / 2);
}
function settingsScreen(){
  ctx.fillStyle = 'rgba(4,7,18,0.88)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  fitFont('설정', W * 0.9, 26, 'bold');
  ctx.fillStyle = '#ffffff'; ctx.fillText('설정', W / 2, H * 0.14);
  var rows = settingsRowRects();
  for(var i = 0; i < rows.length; i++){
    var r = rows[i];
    ctx.fillStyle = 'rgba(20,28,52,0.92)'; ctx.fillRect(r.x, r.y, r.w, r.h);
    ctx.strokeStyle = 'rgba(200,215,255,0.35)'; ctx.lineWidth = 1; ctx.strokeRect(r.x, r.y, r.w, r.h);
    ctx.textAlign = 'left'; ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = '#ffffff';
    var label = r.id === 'sound' ? '사운드' : r.id === 'shake' ? '화면 흔들림' : r.id === 'reset' ? '최고 기록 초기화' : '뒤로';
    ctx.fillText(label, r.x + 18, r.y + r.h / 2);
    if(r.id === 'sound' || r.id === 'shake'){
      var on = r.id === 'sound' ? settings.sound : settings.shake;
      ctx.textAlign = 'right'; ctx.fillStyle = on ? '#7dffb0' : 'rgba(200,215,255,0.5)';
      ctx.fillText(on ? 'ON' : 'OFF', r.x + r.w - 18, r.y + r.h / 2);
    }
  }
  drawResetDialog();
}

function titleScreen(){
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  fitFont('NEON BULLET', W * 0.9, 40, 'bold');
  ctx.shadowColor = '#4fd8ff'; ctx.shadowBlur = 22;
  ctx.fillStyle = '#ffffff'; ctx.fillText('NEON BULLET', W / 2, H * 0.15);
  ctx.shadowBlur = 0;
  fitFont('공격은 없다. 오직 피하기만 하세요', W * 0.9, 13);
  ctx.fillStyle = '#4fd8ff';
  ctx.fillText('공격은 없다. 오직 피하기만 하세요', W / 2, H * 0.15 + 30);

  ctx.fillStyle = 'rgba(220,230,255,0.85)';
  var y = H * 0.27;
  var guides = [
    '터치한 채 드래그 : 플레이어가 손가락 이동량만큼 움직임',
    '흰 점(반지름 4px)이 피격 판정입니다',
    '보스 1~3은 주기별 랜덤, 보스 4는 고정 순서 반복',
    '보스를 골라 30초 생존. 우측 상단 버튼·화면 이탈 시 자동 일시정지'
  ];
  for(var gi = 0; gi < guides.length; gi++){
    fitFont(guides[gi], W * 0.92, 12);
    ctx.fillText(guides[gi], W / 2, y); y += 20;
  }

  y += 42;
  var lines = [
    ['1 PRISM', '링 버스트 · 조준 3연발 · 비', COL.pink],
    ['2 SIREN', '회전 나선 · 스윕 레이저 · 링+저격', COL.cyan],
    ['3 NOVA',  '3연 나선 · 탄막 벽 · 저격 · 레이저 부채꼴', COL.yellow],
    ['4 GRAVITY', '블랙홀 탄막', COL.orange]
  ];
  for(var i = 0; i < lines.length; i++){
    ctx.textAlign = 'left';
    ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = lines[i][2];
    ctx.fillText(lines[i][0], W * 0.1, y);
    fitFont(lines[i][1], W - (W * 0.1 + 78) - 10, 11);
    ctx.fillStyle = 'rgba(220,230,255,0.75)';
    ctx.fillText(lines[i][1], W * 0.1 + 78, y);
    y += 22;
  }
  if(best.boss > 0){
    ctx.textAlign = 'center'; ctx.fillStyle = '#ffe14f';
    fitFont('최고 기록 : BOSS ' + best.boss + ' · ' + best.time.toFixed(1) + '초 · 클리어 ' + best.clear + '/4', W * 0.92, 13, 'bold');
    ctx.fillText('최고 기록 : BOSS ' + best.boss + ' · ' + best.time.toFixed(1) + '초 · 클리어 ' + best.clear + '/4', W / 2, y + 14);
  }
  if(Math.sin(nowSec * 4) > -0.2){
    ctx.font = 'bold 17px sans-serif'; ctx.fillStyle = '#ffffff';
    ctx.fillText('터치하여 보스 선택', W / 2, H * 0.87);
  }
  var sr = titleSettingsRect();
  ctx.textAlign = 'center'; ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = 'rgba(220,230,255,0.8)';
  ctx.fillText('설정', sr.x + sr.w / 2, sr.y + sr.h / 2);
}
function deadOverlay(){
  ctx.fillStyle = 'rgba(4,7,18,0.55)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 34px sans-serif'; ctx.fillStyle = COL.pink;
  ctx.fillText('격추됨', W / 2, H * 0.38);
  ctx.font = 'bold 18px sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('BOSS ' + deadBossN + ' · ' + deadTime.toFixed(1) + '초', W / 2, H * 0.38 + 36);
  fitFont('패턴: ' + deadPattern, W * 0.9, 13);
  ctx.fillStyle = 'rgba(220,230,255,0.85)';
  ctx.fillText('패턴: ' + deadPattern, W / 2, H * 0.38 + 60);
  if(newBest){
    ctx.font = 'bold 13px sans-serif'; ctx.fillStyle = COL.yellow;
    ctx.fillText('최고 기록 갱신!', W / 2, H * 0.38 + 82);
  }
  ctx.font = '12px sans-serif'; ctx.fillStyle = 'rgba(200,215,255,0.7)';
  ctx.fillText('잠시 후 같은 보스부터 다시 시작', W / 2, H * 0.38 + 112);
}
function clearBanner(){
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.globalAlpha = clamp(1.4 - stateTime, 0, 1);
  ctx.font = 'bold 30px sans-serif'; ctx.fillStyle = '#7dffb0';
  ctx.fillText('보스 ' + (bossIdx + 1) + ' 클리어!', W / 2, H * 0.4);
  if(bossIdx < BOSSES.length - 1){
    ctx.font = '13px sans-serif'; ctx.fillStyle = '#ffffff';
    ctx.fillText('보스를 골라 도전하세요', W / 2, H * 0.4 + 34);
  }
  ctx.globalAlpha = 1;
}
function successScreen(){
  ctx.fillStyle = 'rgba(4,7,18,0.6)'; ctx.fillRect(0, 0, W, H);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 44px sans-serif';
  ctx.shadowColor = '#7dffb0'; ctx.shadowBlur = 24;
  ctx.fillStyle = '#7dffb0'; ctx.fillText('성공!', W / 2, H * 0.34);
  ctx.shadowBlur = 0;
  ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = '#ffffff';
  ctx.fillText('4인의 보스를 모두 돌파했습니다', W / 2, H * 0.34 + 44);
  if(best.boss > 0){
    ctx.font = '13px sans-serif'; ctx.fillStyle = COL.yellow;
    ctx.fillText('최고 기록 : BOSS ' + best.boss + ' · ' + best.time.toFixed(1) + '초', W / 2, H * 0.34 + 72);
  }
  if(Math.sin(nowSec * 4) > -0.2){
    ctx.font = '14px sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillText('터치하여 보스 선택으로', W / 2, H * 0.72);
  }
}
function drawResetNotice(){
  if(resetNotice <= 0) return;
  ctx.save();
  ctx.globalAlpha = clamp(resetNotice, 0, 1);
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = '#7dffb0';
  ctx.fillText('초기화했어요', W / 2, H * 0.90);
  ctx.restore();
}
function drawHUD(){
  ctx.textBaseline = 'middle';
  if(ST === 'play' || ST === 'dead' || ST === 'clear'){
    var b = BOSSES[bossIdx];
    ctx.textAlign = 'left';
    ctx.font = 'bold 12px sans-serif'; ctx.fillStyle = 'rgba(200,215,255,0.75)';
    ctx.fillText('BOSS ' + (bossIdx + 1) + '/' + BOSSES.length + ' · ' + b.name, 12, 18);
    ctx.textAlign = 'center';
    var tt = (ST === 'dead') ? deadTime : Math.min(fightT, CLEAR_TIME);
    ctx.font = 'bold 30px sans-serif'; ctx.fillStyle = b.color;
    ctx.fillText(ST === 'clear' ? 'CLEAR!' : tt.toFixed(1), W / 2, 26);
    if(ST === 'play'){
      ctx.font = '11px sans-serif'; ctx.fillStyle = 'rgba(200,215,255,0.5)';
      ctx.fillText('/ ' + CLEAR_TIME + '초 생존', W / 2, 48);
      var bw = 120, bx = W / 2 - bw / 2;
      ctx.fillStyle = 'rgba(200,215,255,0.18)';
      ctx.fillRect(bx, 58, bw, 3);
      ctx.fillStyle = b.color;
      ctx.fillRect(bx, 58, bw * clamp(fightT / CLEAR_TIME, 0, 1), 3);
      if(introT < INTRO){
        ctx.font = 'bold 22px sans-serif'; ctx.fillStyle = '#ffffff';
        ctx.fillText('READY', W / 2, H * 0.32);
      } else if(patT > 0 || b.fixedOrder){
        ctx.globalAlpha = b.fixedOrder ? 1 : clamp(patT / 0.5, 0, 1);
        ctx.font = 'bold 15px sans-serif'; ctx.fillStyle = '#ffffff';
        ctx.fillText(patName, W / 2, H * 0.24);
        ctx.globalAlpha = 1;
      }
    }
  }
  if(ST === 'dead') deadOverlay();
  else if(ST === 'title') titleScreen();
  else if(ST === 'select') selectScreen();
  else if(ST === 'settings') settingsScreen();
  else if(ST === 'clear') clearBanner();
  else if(ST === 'success') successScreen();
  if(ST === 'play'){
    drawPauseBtn();
    if(paused) pauseOverlay();
  }
  drawResetNotice();
}

function render(){
  ctx.save();
  if(shake > 0 && settings.shake) ctx.translate(Math.sin(nowSec * 61) * 7 * shake, Math.cos(nowSec * 47) * 7 * shake);
  ctx.fillStyle = '#070c20';
  ctx.fillRect(-12, -12, W + 24, H + 24);
  drawStars();
  var inFight = ST === 'play' || ST === 'dead' || ST === 'clear';
  if(inFight){
    if(bossIdx === 3) drawGravityField();
    drawLasers(); drawBullets(); drawBoss();
    if(bossIdx === 3) drawGravityMiniHoles();
  }   // 메뉴 화면에는 전투 요소를 그리지 않음
  if(ST === 'play') drawPlayer();
  drawParts();
  drawHUD();
  ctx.restore();
  if(flash > 0){
    ctx.fillStyle = 'rgba(255,255,255,' + (flash * 0.85).toFixed(3) + ')';
    ctx.fillRect(0, 0, W, H);
  }
}

/* ---------- 입력: 한 손 엄지, 상대 이동 ---------- */
var touching = false, activeId = -1;
var lastTX = 0, lastTY = 0;     // 이동 앵커(터치 앵커)
var lastPX = 0, lastPY = 0;     // 마지막 손가락 화면 좌표(재시작 시 앵커 복구용)

function pDown(x, y, id){
  lastPX = x; lastPY = y;
  if(ST === 'title'){
    if(inRect(titleSettingsRect(), x, y)){ settingsFrom = 'title'; ST = 'settings'; stateTime = 0; beep(520, 0.05); return; }
    ST = 'select'; stateTime = 0; beep(520, 0.05); return;
  }
  if(ST === 'select'){
    for(var i = 0; i < BOSSES.length; i++){
      if(inRect(selectCardRect(i), x, y)){
        if(isUnlocked(i)){ beep(520, 0.05); startBoss(i); }
        else beep(140, 0.12, 'square', 0.05);
        return;
      }
    }
    if(inRect(selectBackRect(), x, y)){ ST = 'title'; stateTime = 0; beep(520, 0.05); }
    return;
  }
  if(ST === 'settings'){
    if(resetConfirmOpen){
      var d = resetDialogRects();
      if(inRect(d.cancel, x, y)){
        closeResetDialog(); beep(520, 0.05);
      } else if(inRect(d.confirm, x, y)){
        resetHoldActive = true; resetPointerId = id; resetHold = 0;
        if(cvs.setPointerCapture){
          try{ cvs.setPointerCapture(id); }catch(e){}
        }
      } else if(!inRect(d.panel, x, y)){
        closeResetDialog();
      }
      return;
    }
    var rows = settingsRowRects();
    for(var r = 0; r < rows.length; r++){
      if(!inRect(rows[r], x, y)) continue;
      var rid = rows[r].id;
      if(rid === 'sound'){ settings.sound = !settings.sound; saveSettings(); beep(520, 0.05); }
      else if(rid === 'shake'){ settings.shake = !settings.shake; saveSettings(); beep(520, 0.05); }
      else if(rid === 'reset'){
        resetConfirmOpen = true; resetHold = 0; resetHoldActive = false; resetPointerId = -1; resetNotice = 0;
        beep(520, 0.05);
      }
      else {   // back
        if(settingsFrom === 'pause'){ ST = 'play'; paused = true; }
        else ST = 'title';
        stateTime = 0; beep(520, 0.05);
      }
      return;
    }
    return;
  }
  if(ST === 'success'){ ST = 'select'; stateTime = 0; beep(520, 0.05); return; }
  if(ST !== 'play') return;
  if(paused){
    if(inRect(pauseBtnRect(), x, y)){ paused = false; beep(520, 0.05); return; }
    var pm = pauseMenuRects();
    for(var m = 0; m < pm.length; m++){
      if(!inRect(pm[m], x, y)) continue;
      if(pm[m].id === 'resume') paused = false;
      else if(pm[m].id === 'settings'){ settingsFrom = 'pause'; ST = 'settings'; }
      else { ST = 'title'; paused = false; }
      stateTime = 0; beep(520, 0.05); return;
    }
    return;
  }
  if(inRect(pauseBtnRect(), x, y)){
    paused = true; touching = false; activeId = -1;
    beep(520, 0.05); return;
  }
  if(!touching){ touching = true; activeId = id; lastTX = x; lastTY = y; }
}
function pMove(x, y, id){
  lastPX = x; lastPY = y;
  if(ST === 'settings' && resetConfirmOpen){
    if(resetHoldActive && id === resetPointerId && !inRect(resetDialogRects().confirm, x, y)){
      resetHoldActive = false; resetHold = 0; resetPointerId = -1;
    }
    return;
  }
  if(paused || !touching || id !== activeId || ST !== 'play') return;
  var dx = x - lastTX, dy = y - lastTY;
  lastTX = x; lastTY = y;
  P.x = clamp(P.x + dx, 14, W - 14);
  P.y = clamp(P.y + dy, H * 0.32, H - 16);
}
function pUp(id){
  if(ST === 'settings' && resetConfirmOpen && id === resetPointerId){
    resetHoldActive = false; resetHold = 0; resetPointerId = -1;
    return;
  }
  if(id === activeId){ touching = false; activeId = -1; }
}

// 화면을 벗어나면 자동 일시정지
function autoPause(){
  if(resetConfirmOpen){ resetHoldActive = false; resetHold = 0; resetPointerId = -1; }
  if(ST === 'play' && !paused){
    paused = true; touching = false; activeId = -1;
  }
}
document.addEventListener('visibilitychange', function(){ if(document.hidden) autoPause(); });
window.addEventListener('blur', autoPause);
window.addEventListener('keydown', function(e){
  if((e.key === 'p' || e.key === 'P' || e.key === 'Escape') && ST === 'play'){
    paused = !paused; touching = false; activeId = -1;
  }
});

cvs.addEventListener('pointerdown', function(e){ e.preventDefault(); pDown(e.clientX, e.clientY, e.pointerId); }, { passive:false });
cvs.addEventListener('pointermove', function(e){ e.preventDefault(); pMove(e.clientX, e.clientY, e.pointerId); }, { passive:false });
cvs.addEventListener('pointerup', function(e){ pUp(e.pointerId); }, { passive:false });
cvs.addEventListener('pointercancel', function(e){ pUp(e.pointerId); }, { passive:false });

// 스크롤·확대·당겨서 새로고침·길게 눌러 메뉴 차단
document.addEventListener('touchstart', function(e){ e.preventDefault(); }, { passive:false });
document.addEventListener('touchmove', function(e){ e.preventDefault(); }, { passive:false });
document.addEventListener('touchend', function(e){ e.preventDefault(); }, { passive:false });
document.addEventListener('gesturestart', function(e){ e.preventDefault(); });
document.addEventListener('contextmenu', function(e){ e.preventDefault(); });
document.addEventListener('dblclick', function(e){ e.preventDefault(); });

/* ---------- 메인 루프: rAF + delta time + 고정 스텝 ---------- */
var last = 0, acc = 0;
function frame(ts){
  requestAnimationFrame(frame);
  if(!last){ last = ts; return; }
  var dt = (ts - last) / 1000;
  last = ts;
  if(dt > 0.1) dt = 0.1;   // 탭 전환 등으로 큰 점프가 나와도 패턴은 그대로
  if(dt < 0) dt = 0;
  acc += dt;
  var n = 0;
  while(acc >= STEP && n < 6){ update(STEP); acc -= STEP; n++; }
  if(n === 6) acc = 0;
  render();
}
requestAnimationFrame(frame);

/* ---------- 테스트/디버그 핸들 (게임플레이에 영향 없음) ---------- */
window.__G = {
  state: function(){ return ST; },
  boss: function(){ return bossIdx; },
  time: function(){ return fightT; },
  player: function(){ return P; },
  bullets: function(){ return bullets; },
  lasers: function(){ return lasers; },
  deadInfo: function(){ return { boss: deadBossN, time: deadTime, newBest: newBest }; },
  setNoclip: function(v){ noclip = v; },
  setSeed: function(v){ seedRng(v); },
  setPaused: function(v){ paused = v; },
  isPaused: function(){ return paused; },
  settings: function(){ return settings; },
  best: function(){ return best; },
  skipTo: function(v){
    fightT = Math.max(0, v); introT = INTRO;
    bullets.length = 0; lasers.length = 0;
    curSeg = -1; jumped = true; resetSegs(BOSSES[bossIdx]);
  }
};
