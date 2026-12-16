// ---- Sound FX (Web Audio API) ----
const SoundFX = (() => {
  let _ctx = null;
  let _enabled = localStorage.getItem('igniteSoundEnabled') !== 'false';

  function ctx() {
    if (!_ctx) _ctx = new (window.AudioContext || window.webkitAudioContext)();
    return _ctx;
  }

  function play(notes, masterVol = 0.18) {
    if (!_enabled) return;
    try {
      const ac = ctx();
      const master = ac.createGain();
      master.gain.setValueAtTime(masterVol, ac.currentTime);
      master.connect(ac.destination);
      notes.forEach(({ freq, type = 'sine', start = 0, dur = 0.15, vol = 1, ramp = 0 }) => {
        const osc = ac.createOscillator();
        const gain = ac.createGain();
        osc.type = type;
        osc.frequency.setValueAtTime(freq, ac.currentTime + start);
        gain.gain.setValueAtTime(vol, ac.currentTime + start);
        if (ramp) gain.gain.exponentialRampToValueAtTime(0.001, ac.currentTime + start + dur);
        else gain.gain.setValueAtTime(0, ac.currentTime + start + dur);
        osc.connect(gain);
        gain.connect(master);
        osc.start(ac.currentTime + start);
        osc.stop(ac.currentTime + start + dur + 0.01);
      });
    } catch(e) {}
  }

  return {
    get enabled() { return _enabled; },
    toggle() {
      _enabled = !_enabled;
      localStorage.setItem('igniteSoundEnabled', _enabled);
      return _enabled;
    },
    checkin() {
      play([
        { freq: 523, start: 0,    dur: 0.12, ramp: true },
        { freq: 659, start: 0.08, dur: 0.12, ramp: true },
        { freq: 784, start: 0.16, dur: 0.2,  ramp: true },
      ], 0.15);
    },
    celebration() {
      play([
        { freq: 523,  start: 0,    dur: 0.1,  ramp: true },
        { freq: 659,  start: 0.07, dur: 0.1,  ramp: true },
        { freq: 784,  start: 0.14, dur: 0.1,  ramp: true },
        { freq: 1047, start: 0.21, dur: 0.35, ramp: true },
        { freq: 880,  start: 0.21, dur: 0.35, ramp: true },
      ], 0.18);
    },
    success() {
      play([
        { freq: 880, start: 0,    dur: 0.1,  ramp: true },
        { freq: 1047,start: 0.08, dur: 0.18, ramp: true },
      ], 0.12);
    },
    error() {
      play([
        { freq: 220, type: 'sawtooth', start: 0,    dur: 0.08, ramp: true },
        { freq: 180, type: 'sawtooth', start: 0.07, dur: 0.12, ramp: true },
      ], 0.1);
    },
    tick() {
      play([{ freq: 1200, type: 'square', start: 0, dur: 0.03, ramp: true }], 0.06);
    },
    timerStart() {
      play([
        { freq: 440, start: 0,    dur: 0.08, ramp: true },
        { freq: 660, start: 0.07, dur: 0.12, ramp: true },
      ], 0.12);
    },
    timerStop() {
      play([
        { freq: 660, start: 0,    dur: 0.08, ramp: true },
        { freq: 440, start: 0.07, dur: 0.14, ramp: true },
      ], 0.12);
    },
    streak() {
      play([
        { freq: 440,  start: 0,    dur: 0.08, ramp: true },
        { freq: 554,  start: 0.06, dur: 0.08, ramp: true },
        { freq: 659,  start: 0.12, dur: 0.08, ramp: true },
        { freq: 880,  start: 0.18, dur: 0.22, ramp: true },
      ], 0.15);
    },
  };
})();

// ---- State ----
let goals = [];
let globalOfensiva = null;
let globalOfensivaDaysLeft = null;
let globalOfensivaFrozen = false;
let currentDetailGoal = null;
let deleteTargetId = null;
let cardCharts = {};
let detailChart = null;
let isChatOpen = false;
let isSending = false;
let _chatAbort = null;

// ---- Mascot controller ----
const Mascot = {
  el: () => document.getElementById('mascotImg'),
  status: () => document.getElementById('mascotStatus'),
  set(state, statusText) {
    const el = this.el();
    if (!el) return;
    el.className = `mascot-img mascot-${state}`;
    if (statusText && this.status()) this.status().textContent = statusText;
  },
  idle()     { this.set('idle',     'Pronto pra te motivar 🔥'); },
  thinking() { this.set('thinking', 'Pensando...'); },
  speaking() { this.set('speaking', 'Respondendo...'); },
  excited()  { this.set('excited',  'ISSO AÍ! 🔥'); setTimeout(() => this.idle(), 1600); },
  angry()    { this.set('angry',    'NÃO DESISTA! ⚔️'); },
  streak() {
    const el = this.el();
    if (!el || el.classList.contains('mascot-streak')) return;
    this.set('streak', 'OFENSIVA! 🔥');
    explodirBrasas();
    el.addEventListener('animationend', () => {
      this.idle();
    }, { once: true });
  }
};

// ---- Particle system ----
const _pCanvas = document.getElementById('particulasCanvas');
const _pCtx = _pCanvas ? _pCanvas.getContext('2d') : null;
const _particulas = [];

function _criarParticula(explosao = false) {
  return {
    x: 120 + (Math.random() - 0.5) * (explosao ? 120 : 80),
    y: explosao ? 180 + Math.random() * 40 : 210 + Math.random() * 20,
    vx: (Math.random() - 0.5) * (explosao ? 3 : 0.8),
    vy: -(Math.random() * (explosao ? 4 : 1.8) + 0.8),
    tamanho: Math.random() * (explosao ? 5 : 3.5) + 1.5,
    vida: 1,
    decay: Math.random() * 0.02 + 0.012,
    cor: Math.random() > 0.4 ? '#ff7b00' : '#ffd000'
  };
}

function explodirBrasas() {
  for (let i = 0; i < 30; i++) _particulas.push(_criarParticula(true));
}

// ---- Fullscreen fire burst ao completar check ----
function fireExplosion() {
  const canvas = document.createElement('canvas');
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  canvas.style.cssText = 'position:fixed;inset:0;z-index:99999;pointer-events:none;';
  document.body.appendChild(canvas);
  const ctx = canvas.getContext('2d');
  const particles = [];
  const COLORS = ['#ff6b00','#ff9500','#ffcc00','#ff4400','#ff3300','#ffdd00'];
  const cx = canvas.width / 2, cy = canvas.height / 2;

  for (let i = 0; i < 120; i++) {
    const angle = Math.random() * Math.PI * 2;
    const speed = 3 + Math.random() * 11;
    particles.push({
      x: cx, y: cy,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed - Math.random() * 4,
      r: 3 + Math.random() * 7,
      color: COLORS[Math.floor(Math.random() * COLORS.length)],
      life: 1,
      decay: 0.012 + Math.random() * 0.02,
      gravity: 0.18 + Math.random() * 0.12,
    });
  }

  function tick() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    let alive = false;
    for (const p of particles) {
      p.vy += p.gravity;
      p.x += p.vx; p.y += p.vy;
      p.life -= p.decay;
      if (p.life <= 0) continue;
      alive = true;
      ctx.globalAlpha = p.life;
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * p.life, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1; ctx.shadowBlur = 0;
    if (alive) requestAnimationFrame(tick);
    else canvas.remove();
  }
  tick();
  // also trigger mascot burst
  explodirBrasas();
}

(function _animarParticulas() {
  if (!_pCtx) return;
  _pCtx.clearRect(0, 0, _pCanvas.width, _pCanvas.height);
  if (_particulas.length < 25 && Math.random() < 0.35) _particulas.push(_criarParticula(false));
  for (let i = _particulas.length - 1; i >= 0; i--) {
    const p = _particulas[i];
    p.x += p.vx; p.y += p.vy; p.vida -= p.decay;
    if (p.vida <= 0) { _particulas.splice(i, 1); continue; }
    _pCtx.globalAlpha = p.vida;
    _pCtx.fillStyle = p.cor;
    _pCtx.beginPath();
    _pCtx.arc(p.x, p.y, p.tamanho, 0, Math.PI * 2);
    _pCtx.fill();
  }
  _pCtx.globalAlpha = 1;
  requestAnimationFrame(_animarParticulas);
})();

const catLabel = { saude:'Saúde', estudos:'Estudos', carreira:'Carreira', financas:'Finanças', habito:'Hábito', outro:'Outro' };

const catMeta = {
  saude:    { emoji:'🏋️', label:'Academia / Saúde', bg:'rgba(239,68,68,0.12)',    border:'rgba(239,68,68,0.35)',    color:'#f87171' },
  estudos:  { emoji:'📚', label:'Estudos',           bg:'rgba(59,130,246,0.12)',   border:'rgba(59,130,246,0.35)',   color:'#60a5fa' },
  carreira: { emoji:'🚀', label:'Carreira',          bg:'rgba(168,85,247,0.12)',   border:'rgba(168,85,247,0.35)',   color:'#c084fc' },
  financas: { emoji:'💰', label:'Finanças',          bg:'rgba(234,179,8,0.12)',    border:'rgba(234,179,8,0.35)',    color:'#fbbf24' },
  habito:   { emoji:'⚔️', label:'Hábito',            bg:'rgba(255,107,0,0.12)',    border:'rgba(255,107,0,0.35)',    color:'#fb923c' },
  outro:    { emoji:'🎯', label:'Outro',             bg:'rgba(20,184,166,0.12)',   border:'rgba(20,184,166,0.35)',   color:'#2dd4bf' },
};

function esc(s) { return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }

// ---- Date helpers ----
function today() { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`; }
function dateMinusDays(n) { return new Date(Date.now() - n * 86400000).toISOString().split('T')[0]; }
function last7() { return Array.from({length:7}, (_,i) => dateMinusDays(6-i)); }
function last30() { return Array.from({length:30}, (_,i) => dateMinusDays(29-i)); }
function last56Days() { return Array.from({length:56}, (_,i) => dateMinusDays(55-i)); }

function completionRate(checkIns, days) {
  const set = new Set(checkIns || []);
  const dates = Array.from({length:days}, (_,i) => dateMinusDays(days-1-i));
  return Math.round(dates.filter(d => set.has(d)).length / days * 100);
}

// ---- Flame SVG ----
function flameSVG(streak, size = 48) {
  const h = Math.min(100, 40 + streak * 3);
  const colors = streak === 0 ? ['#333','#222'] : streak < 3 ? ['#ff6b00','#cc3300'] : streak < 10 ? ['#ff9500','#ff4400'] : ['#ffcc00','#ff6b00'];
  const id = `fg_${streak}_${Math.random().toString(36).slice(2,6)}`;
  return `<div class="flame-container ${flameClass(streak)}" style="width:${size}px;height:${size*1.25}px">
    <svg class="flame-svg" viewBox="0 0 60 90" xmlns="http://www.w3.org/2000/svg">
      <defs><radialGradient id="${id}" cx="50%" cy="80%" r="60%">
        <stop offset="0%" stop-color="${colors[0]}"/><stop offset="100%" stop-color="${colors[1]}"/>
      </radialGradient></defs>
      <path d="M30 ${90-h} Q20 ${90-h*.6} 15 ${90-h*.3} Q10 90 30 90 Q50 90 45 ${90-h*.3} Q40 ${90-h*.6} 30 ${90-h}Z" fill="url(#${id})"/>
      ${streak>0?`<path d="M30 ${90-h*.5} Q25 ${90-h*.3} 22 ${90-h*.1} Q26 90 30 90 Q34 90 38 ${90-h*.1} Q35 ${90-h*.3} 30 ${90-h*.5}Z" fill="rgba(255,255,200,0.6)"/>`:''}
    </svg>
  </div>`;
}

function currentStreak(checkIns) {
  if (!checkIns || !checkIns.length) return 0;
  const sorted = [...new Set(checkIns)].sort();
  let streak = 0;
  let d = new Date(); d.setHours(0,0,0,0);
  for (let i = sorted.length - 1; i >= 0; i--) {
    const ci = new Date(sorted[i] + 'T00:00:00');
    const diff = Math.round((d - ci) / 86400000);
    if (diff === 0) { streak++; d.setDate(d.getDate() - 1); }
    else if (diff === 1) { streak++; d = ci; d.setDate(d.getDate() - 1); }
    else break;
  }
  return streak;
}

function flameClass(s) {
  if (s === 0) return 'flame-dead';
  if (s < 3) return 'flame-low';
  if (s < 10) return 'flame-medium';
  return 'flame-hot streak-hot';
}

function deadlineHTML(dl) {
  if (!dl) return '';
  if (dl.startsWith('freq:')) {
    const lbl = freqLabel(dl);
    return `<div class="card-deadline">${lbl}</div>`;
  }
  const diff = Math.ceil((new Date(dl+'T00:00:00') - new Date().setHours(0,0,0,0)) / 86400000);
  if (diff < 0) return `<div class="card-deadline urgent">⚔️ Prazo vencido há ${-diff}d</div>`;
  if (diff === 0) return `<div class="card-deadline urgent">🔥 Prazo hoje!</div>`;
  if (diff <= 7) return `<div class="card-deadline urgent">⚔️ ${diff} dias restantes</div>`;
  return `<div class="card-deadline">📗 ${diff} dias</div>`;
}

// ---- 7-day mini bar (pure HTML, no Chart.js) ----
function mini7bars(checkIns) {
  const set = new Set(checkIns || []);
  const days = last7();
  const labels = ['D-6','D-5','D-4','D-3','D-2','D-1','Hj'];
  const maxH = 40;
  return `<div class="days7-row">` + days.map((d,i) => {
    const done = set.has(d);
    const h = done ? maxH : 8;
    const color = done ? (i===6 ? '#ff6b00' : 'rgba(255,107,0,0.5)') : 'rgba(255,255,255,0.06)';
    return `<div class="day7-col">
      <div class="day7-bar" style="height:${h}px;background:${color}"></div>
      <div class="day7-label">${labels[i]}</div>
    </div>`;
  }).join('') + `</div>`;
}

// ---- Mini heatmap 28 dias ----
function miniHeatmap28(checkIns) {
  const set = new Set(checkIns || []);
  const cells = Array.from({length:28}, (_,i) => {
    const d = dateMinusDays(27-i);
    const done = set.has(d);
    const isToday = i === 27;
    return `<div class="hm-cell${done?' hm-done':''}${isToday?' hm-today':''}" title="${d}"></div>`;
  }).join('');
  return `<div class="hm-wrap">${cells}</div>`;
}

// Renderiza um bloco de células de heatmap com layout em semanas
function _buildDeadlineBlock(cells, doneCount, totalDays, label, large = false, startDate = null, endDate = null) {
  const pct = totalDays > 0 ? Math.round((doneCount / totalDays) * 100) : 0;
  const flame = pct >= 100 ? '🔥' : pct >= 70 ? '⚡' : pct >= 40 ? '📈' : '🌱';

  let dateRange = '';
  if (startDate && endDate) {
    dateRange = `<span class="dh-date-range">${formatCalDate(startDate)} → ${formatCalDate(endDate)}</span>`;
  } else if (startDate) {
    dateRange = `<span class="dh-date-range">Desde ${formatCalDate(startDate)}</span>`;
  }

  return `
    <div class="dh-contrib-wrap">
      ${label ? `<div class="dh-sub-label">${label}</div>` : ''}
      ${dateRange}
      <div class="dh-contrib-inner">
        <div class="dh-contrib-grid">${cells}</div>
      </div>
      <div class="dh-footer">
        <span class="dh-progress-bar-wrap"><span class="dh-progress-bar-fill" style="width:${pct}%"></span></span>
        <span class="dh-counter">${flame} ${doneCount}/${totalDays} dias <span class="dh-pct">${pct}%</span></span>
      </div>
    </div>`;
}

function _buildCells(set, startD, totalDays, todayStr) {
  let done = 0;
  const startDow = startD.getDay();
  const spacers = Array.from({length: startDow}, () =>
    `<div class="dh-cell dh-spacer"></div>`).join('');

  let lastMonth = startD.getMonth();
  let colIdx = startDow;

  const cells = Array.from({length: totalDays}, (_, i) => {
    const d = new Date(startD); d.setDate(d.getDate() + i);
    const ds = d.toISOString().split('T')[0];
    const isDone = set.has(ds);
    const isFuture = ds > todayStr;
    const isToday = ds === todayStr;
    if (isDone) done++;
    const dow = d.getDay();
    // Month separator: insert invisible spacer column when month changes at start of week (Dom)
    let sep = '';
    if (i > 0 && dow === 0 && d.getMonth() !== lastMonth) {
      // Insert 7 spacer cells to create a gap column between months
      sep = Array.from({length: 7}, () => `<div class="dh-cell dh-spacer dh-month-gap"></div>`).join('');
    }
    lastMonth = d.getMonth();
    colIdx++;
    let cls = 'dh-cell';
    if (isFuture) cls += ' dh-future';
    else if (isDone) cls += ' dh-done';
    if (isToday) cls += ' dh-today';
    return sep + `<div class="${cls}" title="${ds}${isDone?' ✓':''}"></div>`;
  }).join('');
  return { cells: spacers + cells, done };
}

// Heatmap baseado no prazo de conclusão: N quadradinhos = N dias do início ao prazo
function deadlineHeatmap(checkIns, startDate, deadline, large = false) {
  if (!deadline || deadline.startsWith('freq:')) return miniHeatmap28(checkIns);
  const set = new Set(checkIns || []);
  const todayStr = today();
  // usa startDate do range picker se disponível, senão usa hoje
  const startStr = startDate ? (typeof startDate === 'string' && startDate.includes('T') ? startDate.split('T')[0] : startDate) : todayStr;
  const startD = new Date(startStr + 'T00:00:00');
  const endD = new Date(deadline + 'T00:00:00');
  const totalDays = Math.round((endD - startD) / 86400000) + 1;
  if (totalDays <= 0 || totalDays > 730) return miniHeatmap28(checkIns);

  const { cells, done } = _buildCells(set, startD, totalDays, todayStr);
  return _buildDeadlineBlock(cells, done, totalDays, '', large, startStr, deadline);
}

// Heatmap unificado da categoria: um calendário do início mais cedo até o fim mais tarde
function categoryDeadlineHeatmap(subs) {
  const todayStr = today();
  const subsWithRange = subs.filter(s => s.startDate || s.deadline);
  if (!subsWithRange.length) return miniHeatmap28([]);

  // Calcula o range global
  let globalStart = null, globalEnd = null;
  subsWithRange.forEach(sub => {
    const s = sub.startDate || sub.createdAt?.split('T')[0] || todayStr;
    const e = sub.deadline || (() => {
      const d = new Date((sub.startDate || todayStr) + 'T00:00:00');
      d.setDate(d.getDate() + 6);
      return d.toISOString().split('T')[0];
    })();
    if (!globalStart || s < globalStart) globalStart = s;
    if (!globalEnd   || e > globalEnd)   globalEnd   = e;
  });

  if (!globalStart || !globalEnd) return miniHeatmap28([]);
  const startD = new Date(globalStart + 'T00:00:00');
  const endD   = new Date(globalEnd   + 'T00:00:00');
  const totalDays = Math.round((endD - startD) / 86400000) + 1;
  if (totalDays <= 0 || totalDays > 730) return miniHeatmap28([]);

  // Pré-computa sets de check-ins e ranges de cada sub
  const subInfos = subsWithRange.map(sub => {
    const s = sub.startDate || sub.createdAt?.split('T')[0] || todayStr;
    const e = sub.deadline || (() => {
      const d = new Date(s + 'T00:00:00'); d.setDate(d.getDate() + 6);
      return d.toISOString().split('T')[0];
    })();
    return { sub, start: s, end: e, set: new Set(sub.checkIns || []) };
  });

  // Spacers para alinhar o primeiro dia com o dia da semana correto
  const startDow = startD.getDay();
  let allCells = Array.from({length: startDow}, () => `<div class="dh-cell dh-spacer"></div>`).join('');
  let doneCount = 0, workingDays = 0;
  let lastMonth = startD.getMonth();

  for (let i = 0; i < totalDays; i++) {
    const d = new Date(startD); d.setDate(d.getDate() + i);
    const ds = d.toISOString().split('T')[0];
    const isFuture = ds > todayStr;
    const isToday  = ds === todayStr;

    // Separador de mês (coluna gap ao virar o mês no Domingo)
    if (i > 0 && d.getDay() === 0 && d.getMonth() !== lastMonth) {
      allCells += Array.from({length: 7}, () => `<div class="dh-cell dh-spacer dh-month-gap"></div>`).join('');
    }
    lastMonth = d.getMonth();

    // Quais subs estão ativas nesse dia?
    const activeSubs = subInfos.filter(si => ds >= si.start && ds <= si.end);
    const doneSubs   = activeSubs.filter(si => si.set.has(ds));

    const isWorking = activeSubs.length > 0;
    const isDone    = doneSubs.length > 0;

    if (isWorking) workingDays++;
    if (isDone) doneCount++;

    let cls = 'dh-cell';
    if (!isWorking)      cls += ' dh-inactive-range';
    else if (isDone)     cls += ' dh-done';
    else if (isFuture)   cls += ' dh-future';
    if (isToday) cls += ' dh-today';

    const tip = activeSubs.map(si => `${si.sub.icon} ${si.sub.name}${si.set.has(ds)?' ✓':''}`).join(', ') || 'Sem atividade';
    allCells += `<div class="${cls}" title="${tip}"></div>`;
  }

  if (!workingDays) return miniHeatmap28([]);
  return _buildDeadlineBlock(allCells, doneCount, workingDays, '', true, globalStart, globalEnd);
}

// ---- Streak bar com meta ----
function streakBar(streak, longest) {
  const targets = [7, 14, 21, 30, 60, 90, 180, 365];
  const nextTarget = targets.find(t => t > streak) || 365;
  const prevTarget = targets.filter(t => t <= streak).pop() || 0;
  const pct = nextTarget === prevTarget ? 100 : Math.round(((streak - prevTarget) / (nextTarget - prevTarget)) * 100);
  const nextLabel = streak >= 365 ? '🏆 Lendário!' : `Próxima conquista: ${nextTarget} dias seguidos`;
  return `<div class="streak-bar-wrap">
    <div class="streak-bar-labels">
      <span class="streak-bar-current">🔥 Sequência atual: <strong>${streak} ${streak===1?'dia':'dias'} seguidos</strong></span>
    </div>
    <div class="streak-bar-track" title="${pct}% para ${nextTarget} dias">
      <div class="streak-bar-fill" style="width:${pct}%"></div>
    </div>
    <div class="streak-bar-next">${nextLabel} <span style="opacity:.5">(${pct}%)</span></div>
  </div>`;
}

// ---- Sparkline frequência 4 semanas ----
function sparkline4w(checkIns) {
  const set = new Set(checkIns || []);
  const weeks = Array.from({length:4}, (_,w) => {
    const start = 27 - w*7;
    let count = 0;
    for (let d=0; d<7; d++) { if (set.has(dateMinusDays(start-d))) count++; }
    return count;
  }).reverse();
  const max = Math.max(...weeks, 1);
  const H = 32, W = 48;
  const pts = weeks.map((v,i) => {
    const x = (i / 3) * (W-4) + 2;
    const y = H - 4 - ((v/max) * (H-8));
    return `${x},${y}`;
  }).join(' ');
  const trend = weeks[3] - weeks[0];
  const trendIcon = trend > 0 ? '↑' : trend < 0 ? '—' : '↑';
  const trendColor = trend > 0 ? '#4ade80' : trend < 0 ? '#f87171' : '#fbbf24';
  return `<div class="spark-wrap">
    <div class="spark-label">Frequência semanal</div>
    <div class="spark-row">
      <svg class="spark-svg" viewBox="0 0 ${W} ${H}" xmlns="http://www.w3.org/2000/svg">
        <polyline points="${pts}" fill="none" stroke="rgba(255,107,0,0.7)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
        ${weeks.map((v,i) => {
          const x = (i/3)*(W-4)+2;
          const y = H-4-((v/max)*(H-8));
          return `<circle cx="${x}" cy="${y}" r="2.5" fill="${i===3?'#ff6b00':'rgba(255,107,0,0.5)'}"/>`;
        }).join('')}
      </svg>
      <div class="spark-weeks">${weeks.map((v,i)=>`<span class="spark-wk${i===3?' spark-wk-now':''}">${v}x</span>`).join('')}</div>
      <div class="spark-trend" style="color:${trendColor}">${trendIcon}</div>
    </div>
  </div>`;
}

// ---- Sub chips preview ----
function subChips(subs) {
  if (!subs || subs.length === 0) return '';
  const todayStr = today();
  const visible = subs.slice(0, 4);
  const chips = visible.map(s => {
    const done = (s.checkIns || []).includes(todayStr);
    return `<span class="sub-chip ${done?'done':''}">${s.icon} ${esc(s.name)}</span>`;
  }).join('');
  const more = subs.length > 4 ? `<span class="sub-chip sub-chip-more">+${subs.length-4}</span>` : '';
  return `<div class="card-subs-preview">${chips}${more}</div>`;
}

// ---- Render card ----
function categoryIcon(cat, streak, size = 56, customIcon = null) {
  const m = catMeta[cat] || catMeta.outro;
  const icon = customIcon || m.emoji;
  const badgeBg = streak === 0 ? '#2a2a35' : streak < 3 ? 'rgba(255,107,0,0.85)' : streak < 10 ? '#ff6b00' : '#ffcc00';
  const badgeColor = streak >= 10 ? '#000' : '#fff';
  return `<div class="cat-icon-wrap" style="--ci-bg:${m.bg};--ci-border:${m.border};--ci-size:${size}px">
    <div class="cat-icon-emoji">${icon}</div>
    <div class="cat-icon-badge" style="background:${badgeBg};color:${badgeColor}">
      ${streak > 0 ? `🔥${streak}` : '0'}
    </div>
  </div>`;
}

function globalOfensivaHTML() {
  if (!globalOfensiva) return '';
  if (!globalOfensiva.active) {
    return `<div class="ofensiva-banner ofensiva-broken">
      💀 OFENSIVA QUEBRADA — Você não completou todos os cards por 2 dias seguidos.
      <button class="btn-end-ofensiva" id="btnEndOfensiva">Fechar</button>
    </div>`;
  }

  const totalDays = globalOfensiva.days;
  const left = globalOfensivaDaysLeft;
  const done = totalDays - left;
  const pct = Math.round((done / totalDays) * 100);

  if (left === 0) return `<div class="ofensiva-banner ofensiva-done">⚔️ OFENSIVA CONCLUÍDA! 🏆 ${totalDays} dias conquistados!</div>`;

  const frozenBanner = globalOfensivaFrozen
    ? `<div class="ofensiva-frozen-warn">🏊 CONGELADA — Você não completou todos os cards ontem. Complete tudo hoje ou a ofensiva quebra!</div>`
    : '';

  const mapHtml = buildOfensivaMap(totalDays, done);

  return `<div class="ofensiva-banner ofensiva-with-map${globalOfensivaFrozen ? ' ofensiva-is-frozen' : ''}">
    <div class="ofensiva-banner-top">
      <span class="ofensiva-title">${globalOfensivaFrozen ? '🏊 OFENSIVA CONGELADA' : '⚔️ OFENSIVA ATIVA'}</span>
      <span class="ofensiva-counter"><strong>${done}</strong>/${totalDays} dias · <strong>${left}</strong> restante${left!==1?'s':''}</span>
    </div>
    ${frozenBanner}
    <div class="ofensiva-progress-bar"><div class="ofensiva-progress-fill" style="width:${pct}%"></div></div>
    <div class="ofensiva-map-wrap" id="ofensivaMap">${mapHtml}</div>
  </div>`;
}

const _MS_INFO = {
  'ms-start':   { title:'Largada', desc:'Você deu o primeiro passo. O começo é onde a maioria desiste — você não desistiu.' },
  'ms-quarter': { title:'25% concluído', desc:'Um quarto da jornada conquistado. O ritmo está formado, o hábito ganha raízes.' },
  'ms-half':    { title:'Meio do caminho', desc:'Metade feita. Você já provou que é capaz de ir longe. Agora é só continuar.' },
  'ms-three':   { title:'75% — Reta final', desc:'Três quartos vencidos. O fim está à vista. Não deixe o esforço virar fumaça agora.' },
  'ms-end':     { title:'VITÓRIA 🏆', desc:'Missão completa. Você transformou intenção em resultado. Isso não tem preço.' },
};

function _showMsPopup(el, cls, icon, label, dayLabel, isDone) {
  document.querySelectorAll('.omap-ms-popup').forEach(p => p.remove());
  const info = _MS_INFO[cls] || {};
  const isEnd = cls === 'ms-end';
  const popup = document.createElement('div');
  popup.className = `omap-ms-popup${isEnd ? ' ms-end-popup' : ''}`;
  popup.innerHTML = `<div class="omap-ms-popup-inner">
    <span class="omap-ms-popup-icon">${icon}</span>
    <div class="omap-ms-popup-title">${info.title || label}</div>
    <div class="omap-ms-popup-day">${dayLabel}${isDone ? ' ✔ Concluído' : ''}</div>
    <div class="omap-ms-popup-desc">${info.desc || ''}</div>
  </div>`;
  document.body.appendChild(popup);

  const pw = 280;
  const rect = el.getBoundingClientRect();
  let left = rect.left + rect.width / 2 - pw / 2;
  left = Math.max(8, Math.min(left, window.innerWidth - pw - 8));
  let top = rect.top - 10;
  popup.style.cssText = `position:fixed;left:${left}px;top:${top}px;width:${pw}px;z-index:9999;opacity:0;transition:opacity .18s,transform .18s;transform:translateY(-100%) scale(.92);transform-origin:bottom center;`;

  requestAnimationFrame(() => {
    popup.style.opacity = '1';
    popup.style.transform = 'translateY(-100%) scale(1)';
    // se popup saiu do topo, mostra abaixo do ícone
    const pr = popup.getBoundingClientRect();
    if (pr.top < 8) {
      popup.style.top = (rect.bottom + 10) + 'px';
      popup.style.transform = 'translateY(0) scale(1)';
      popup.style.transformOrigin = 'top center';
    }
  });

  const close = e => { if (!popup.contains(e.target) && e.target !== el) { popup.remove(); document.removeEventListener('click', close); } };
  setTimeout(() => document.addEventListener('click', close), 10);

}

function buildOfensivaMap(total, done) {
  const MAX_NODES = Math.min(total, 24);
  const daysPerNode = total / MAX_NODES;
  const MILESTONES = {
    0: { icon:'⚔️', label:'Início', cls:'ms-start' },
    [Math.round(MAX_NODES * 0.25)]: { icon:'⛽', label:'1/4', cls:'ms-quarter' },
    [Math.round(MAX_NODES * 0.5)]:  { icon:'💪', label:'Meio', cls:'ms-half' },
    [Math.round(MAX_NODES * 0.75)]: { icon:'⚔️', label:'3/4', cls:'ms-three' },
    [MAX_NODES - 1]: { icon:'🏆', label:'Vitória', cls:'ms-end' },
  };

  let html = '<div class="omap-track">';
  for (let i = 0; i < MAX_NODES; i++) {
    const nodeDayEnd = Math.round((i + 1) * daysPerNode);
    const isDone = nodeDayEnd <= done;
    const isCurrent = !isDone && Math.round(i * daysPerNode) <= done;
    const ms = MILESTONES[i];
    const isMilestone = !!ms;

    if (i > 0) {
      const prevDone = Math.round(i * daysPerNode) <= done;
      html += `<div class="omap-seg${prevDone ? ' seg-done' : isCurrent ? ' seg-active' : ''}"></div>`;
    }

    if (isCurrent) {
      html += `<div class="omap-node omap-current">
        <div class="omap-current-flame">🔥</div>
        <div class="omap-current-label">Dia ${done + 1}</div>
      </div>`;
    } else if (isMilestone) {
      html += `<div class="omap-node omap-milestone ${ms.cls} ${isDone ? 'ms-done' : ''}" data-ms-cls="${ms.cls}" data-ms-icon="${ms.icon}" data-ms-label="${ms.label}" data-ms-day="Dia ${nodeDayEnd}" data-ms-done="${isDone}">
        <div class="omap-ms-icon">${ms.icon}</div>
        <div class="omap-ms-label">${ms.label}</div>
      </div>`;
    } else {
      html += `<div class="omap-node omap-day ${isDone ? 'day-done' : 'day-future'}">
        <div class="omap-dot">${isDone ? '✔' : ''}</div>
      </div>`;
    }
  }
  html += '</div>';

  // Attach popup listeners after DOM settles
  setTimeout(() => {
    document.querySelectorAll('.omap-node.omap-milestone[data-ms-cls]').forEach(el => {
      el.addEventListener('click', e => {
        e.stopPropagation();
        _showMsPopup(el, el.dataset.msCls, el.dataset.msIcon, el.dataset.msLabel, el.dataset.msDay, el.dataset.msDone === 'true');
      });
    });
  }, 0);

  return html;
}

function durationPill(d) {
  if (!d) return '';
  return `<span class="duration-pill">⏱️ ${d}/sessão</span>`;
}

function freqBadge(deadline) {
  if (!deadline || !deadline.startsWith('freq:')) return '';
  const DAY_NAMES = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
  if (deadline.startsWith('freq:weekly')) {
    const dayPart = deadline.replace('freq:weekly:', '').replace('freq:weekly', '');
    const days = dayPart ? dayPart.split(',').map(d => DAY_NAMES[+d]).join(', ') : '';
    return `<span class="freq-badge">📆 Semanal${days ? ': ' + days : ''}</span>`;
  }
  if (deadline.startsWith('freq:monthly')) {
    const day = deadline.split(':')[2] || '';
    return `<span class="freq-badge">📅 Mensal${day ? ': dia ' + day : ''}</span>`;
  }
  return '';
}

function renderCard(goal) {
  const s = goal.streak || 0;
  const doneToday = goal.checkedInToday;
  const hasSubs = (goal.subcategories || []).length;
  const rate = completionRate(goal.checkIns, 30);
  const m = catMeta[goal.category] || catMeta.outro;
  const isOfensiva = globalOfensiva?.active && (globalOfensivaDaysLeft ?? 1) > 0;
  return `
    <div class="goal-card ${doneToday?'checked-today':''} ${isOfensiva?'card-ofensiva':''}" data-id="${goal.id}" style="--card-accent:${m.border}">
      <div class="card-top">
        <div class="card-flame-col">${categoryIcon(goal.category, s, 56, goal.customIcon)}</div>
        <div class="card-info">
          ${goal.customCategory && goal.customCategory !== goal.title ? `<div class="card-category" style="color:${m.color}">${goal.customCategory}</div>` : ''}
          <div class="card-title">${esc(goal.title)}</div>
          <div class="card-why">"${esc(goal.why)}"</div>
          ${durationPill(goal.duration)}
          ${freqBadge(goal.deadline)}
        </div>
      </div>
      <div class="card-stats">
        <div class="card-stat">
          <div class="card-stat-num ${s===0?'dead':''}">${s}</div>
          <div class="card-stat-label">streak</div>
        </div>
        <div class="card-stat">
          <div class="card-stat-num ${(goal.longestStreak||0)===0?'dead':''}">${goal.longestStreak||0}</div>
          <div class="card-stat-label">recorde</div>
        </div>
        <div class="card-stat">
          <div class="card-stat-num">${rate}%</div>
          <div class="card-stat-label">30 dias</div>
        </div>
      </div>
      <div class="card-chart-wrap">
        ${miniHeatmap28(goal.checkIns)}
      </div>
      ${hasSubs > 1 ? subChips(goal.subcategories) : ''}
      ${deadlineHTML(goal.deadline)}
      <div class="card-footer-row">
        ${hasSubs > 1
          ? `<button class="btn-quick-checkin btn-checkin-subs" data-id="${goal.id}" disabled>
               📓 Marque as ${hasSubs} subcategorias
             </button>`
          : `<button class="btn-quick-checkin" data-id="${goal.id}" ${doneToday?'disabled':''}>
               ${doneToday ? '✓ Feito hoje!' : '🔥 Feito'}
             </button>`
        }
        ${!hasSubs ? (() => {
          const tkey = timerKey(goal.id, null);
          const timer = _timers[tkey];
          const tLabel = timer ? `${Math.floor(timer.remaining/60).toString().padStart(2,'0')}:${(timer.remaining%60).toString().padStart(2,'0')}` : '⏱️';
          return `<button class="btn-card-timer ${timer?'timer-running':''}" data-timerkey="${tkey}" data-goalid="${goal.id}" data-subid="" data-label="${esc(goal.title)}" title="Temporizador">${tLabel}</button>`;
        })() : ''}
        <button class="btn-view-detail" data-id="${goal.id}">Ver ↑</button>
      </div>
    </div>`;
}

// ---- Load & render ----
async function loadGlobalOfensiva() {
  try {
    const r = await fetch('/api/ofensiva?date=' + today());
    const d = await r.json();
    globalOfensiva = d.ofensiva;
    globalOfensivaDaysLeft = d.daysLeft;
    globalOfensivaFrozen = d.frozen || false;
    renderOfensivaBanner();
  } catch(e) {}
}

function renderOfensivaBanner() {
  let banner = document.getElementById('globalOfensivaBanner');
  if (!banner) {
    banner = document.createElement('div');
    banner.id = 'globalOfensivaBanner';
    const main = document.querySelector('main.main');
    if (main) main.insertAdjacentElement('beforebegin', banner);
  }
  banner.innerHTML = globalOfensivaHTML();
  document.getElementById('btnChangeOfensiva')?.addEventListener('click', e => { e.stopPropagation(); openOfensivaModal(); });
  // banner de quebrada — só fecha o banner
  document.getElementById('btnEndOfensiva')?.addEventListener('click', async e => {
    e.stopPropagation();
    await fetch('/api/ofensiva', { method: 'POST', headers: {'Content-Type':'application/json'}, body: JSON.stringify({ active: false }) });
    globalOfensiva = null; globalOfensivaDaysLeft = null; globalOfensivaFrozen = false;
    renderOfensivaBanner(); renderGoals();
  });
}

function _backupGoals(list) {
  if (!list || list.length === 0) return;
  try { localStorage.setItem('ignite_goals_backup', JSON.stringify({ ts: Date.now(), goals: list })); } catch {}
}
function _restoreGoalsBackup() {
  try {
    const b = JSON.parse(localStorage.getItem('ignite_goals_backup') || 'null');
    return b && b.goals && b.goals.length > 0 ? b : null;
  } catch { return null; }
}

async function loadGoals() {
  try {
    await loadGlobalOfensiva();
    const r = await fetch('/api/goals');
    goals = await r.json();
    if (goals.length > 0) {
      _backupGoals(goals);
    } else {
      const backup = _restoreGoalsBackup();
      if (backup) {
        const ago = Math.round((Date.now() - backup.ts) / 60000);
        const msg = ago < 60 ? `${ago} min atrás` : `${Math.round(ago/60)}h atrás`;
        showToast(`⚠️ Nenhuma meta no banco. Backup local de ${msg} disponível.`, 'error', 8000);
        const restoreBtn = document.createElement('button');
        restoreBtn.textContent = '↩ Restaurar backup';
        restoreBtn.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%);background:#ff6b35;color:#fff;border:none;border-radius:12px;padding:12px 24px;font-size:15px;font-weight:700;cursor:pointer;z-index:9999;box-shadow:0 4px 20px rgba(0,0,0,.4)';
        restoreBtn.onclick = async () => {
          restoreBtn.remove();
          await fetch('/api/goals/restore', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ goals: backup.goals }) });
          await loadGoals();
          showToast('✅ Metas restauradas do backup!', 'success');
        };
        document.body.appendChild(restoreBtn);
      }
    }
    renderGoals();
    loadStats();
  } catch(e) { showToast('Erro ao carregar metas', 'error'); }
}

let _groupTimersRestored = false;
function goalSortKey(g) {
  // Data própria do goal
  const ownDate = g.startDate || (g.deadline && !g.deadline.startsWith('freq:') ? g.deadline : null);
  // Menor startDate entre subcategorias
  const subDates = (g.subcategories || []).map(s => s.startDate || (s.deadline && !s.deadline.startsWith('freq:') ? s.deadline : null)).filter(Boolean);
  const subEarliest = subDates.length ? subDates.sort()[0] : null;
  return ownDate || subEarliest || g.createdAt || '9999';
}

function renderGoals() {
  const grid = document.getElementById('goalsGrid');
  const empty = document.getElementById('emptyState');
  if (goals.length === 0) { empty.style.display = 'block'; grid.innerHTML = ''; return; }
  empty.style.display = 'none';
  const sorted = [...goals].sort((a, b) => goalSortKey(a).localeCompare(goalSortKey(b)));
  grid.innerHTML = sorted.map(renderCard).join('');
  bindCardEvents();
  restoreTimers();
  if (!_groupTimersRestored) { _groupTimersRestored = true; restoreGroupTimers(); }
}

function bindCardEvents() {
  document.querySelectorAll('.btn-quick-checkin:not(:disabled)').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); quickCheckin(b.dataset.id); }));
  document.querySelectorAll('.btn-view-detail').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); openDetail(b.dataset.id); }));
  document.querySelectorAll('.btn-card-timer').forEach(b => b.addEventListener('click', e => {
    e.stopPropagation();
    openTimer(b.dataset.goalid, b.dataset.subid || null, b.dataset.label);
  }));
  document.querySelectorAll('.goal-card').forEach(card => card.addEventListener('click', () => openDetail(card.dataset.id)));
}

function openOfensivaModal() {
  document.getElementById('ofensivaModal')?.remove();
  const isActive = globalOfensiva?.active;
  const modal = document.createElement('div');
  modal.id = 'ofensivaModal';
  modal.className = 'sub-edit-modal-overlay';
  modal.innerHTML = `
    <div class="sub-edit-modal ofensiva-modal">
      <div class="sub-edit-header">
        <span>⚔️ ${isActive ? 'Alterar Ofensiva' : 'Iniciar Ofensiva'}</span>
        <button class="btn-icon" id="btnCloseOfensiva">✕</button>
      </div>
      <p class="ofensiva-desc">${isActive ? `Ofensiva atual: <strong>${globalOfensiva.days} dias</strong>. Escolha uma nova duração:` : 'Declare guerra a todas as suas metas. Escolha quantos dias de comprometimento total:'}</p>
      <div class="ofensiva-days-grid">
        <button class="ofensiva-day-btn" data-days="7">7 dias</button>
        <button class="ofensiva-day-btn" data-days="14">14 dias</button>
        <button class="ofensiva-day-btn" data-days="21">21 dias</button>
        <button class="ofensiva-day-btn" data-days="30">30 dias</button>
        <button class="ofensiva-day-btn" data-days="60">60 dias</button>
        <button class="ofensiva-day-btn" data-days="90">90 dias</button>
      </div>
      <div class="ofensiva-custom-row">
        <input type="number" id="ofensivaCustomDays" placeholder="Ou digite o número de dias..." min="1" max="365">
        <button class="btn-sm-save" id="btnStartOfensiva">⚔️ ATACAR</button>
      </div>
    </div>`;
  document.body.appendChild(modal);

  const close = () => modal.remove();
  document.getElementById('btnCloseOfensiva').addEventListener('click', close);
  modal.addEventListener('click', e => { if (e.target === modal) close(); });

  modal.querySelectorAll('.ofensiva-day-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      modal.querySelectorAll('.ofensiva-day-btn').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');
      document.getElementById('ofensivaCustomDays').value = '';
      document.getElementById('ofensivaCustomDays').dataset.selected = btn.dataset.days;
    });
  });

  document.getElementById('btnStartOfensiva').addEventListener('click', async () => {
    const inp = document.getElementById('ofensivaCustomDays');
    const days = parseInt(inp.value) || parseInt(inp.dataset.selected);
    if (!days || days < 1) { showToast('Escolha o número de dias', 'error'); return; }
    const r = await fetch('/api/ofensiva', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ days, date: today() })
    });
    if (r.ok) {
      const d = await r.json();
      globalOfensiva = d.ofensiva;
      globalOfensivaDaysLeft = d.daysLeft;
      renderOfensivaBanner();
      renderGoals();
      close();
      showToast(`⚔️ OFENSIVA DE ${days} DIAS INICIADA!`, 'fire');
    }
  });
}

function loadPerfilStats() {
  const totalGoals = goals.length;
  const bestStreak = goals.reduce((m, g) => Math.max(m, g.longestStreak || 0), 0);
  const totalDays  = goals.reduce((m, g) => m + (g.checkIns ? g.checkIns.length : 0), 0);
  const checkins   = goals.reduce((m, g) => m + (g.checkIns ? g.checkIns.length : 0), 0);
  document.getElementById('psGoals').textContent = totalGoals;
  document.getElementById('psBestStreak').textContent = bestStreak;
  document.getElementById('psTotalDays').textContent = totalDays;
  document.getElementById('psCheckins').textContent = checkins;
}

async function loadStats() {
  try {
    const s = await (await fetch('/api/stats')).json();
    document.getElementById('statGoals').textContent = s.totalGoals;
    document.getElementById('statToday').textContent = s.checkedToday;
    document.getElementById('statAvg').textContent = s.avgStreak;
  } catch(e) {}
}

// ---- Ofensiva: reporta estado do dia ao servidor ----
async function _reportOfensivaDaily() {
  try {
    const todayStr = today();

    // Check diário: verifica se todos os itens ativos foram concluídos
    const items = loadCheckItems();
    const data = loadCheckData();
    const dailyDone = items.length > 0 && items.every(item => {
      const val = data[item.id] || 0;
      return item.type === 'water' ? val >= (item.goal || 2500) : !!val;
    });

    // Pelo menos 1 categoria/subcategoria devida e feita hoje
    const hasGoalCheckin = goals.some(g => {
      const subs = g.subcategories || [];
      if (subs.length > 0) return subs.some(s => s.checkedInToday);
      return g.checkedInToday;
    });

    await fetch('/api/ofensiva/daily', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ date: todayStr, dailyDone, hasGoalCheckin })
    });
  } catch(e) {}
}

// ---- Quick check-in (from card) ----
async function quickCheckin(id) {
  try {
    const r = await fetch(`/api/goals/${id}/checkin`, { method:'POST' });
    const d = await r.json();
    if (r.ok) {
      const g = goals.find(g => g.id === id);
      if (g) { g.streak = d.streak; g.longestStreak = d.longestStreak; g.checkedInToday = true; g.checkIns = g.checkIns||[]; g.checkIns.push(today()); }
      renderGoals(); loadStats();
      _reportOfensivaDaily();
      const rate = g ? completionRate(g.checkIns, 30) : 0;
      const ctx = g ? { title: g.title, why: g.why, streak: d.streak, rate30: rate, longestStreak: d.longestStreak } : null;
      showCelebration(d.streak, false, id, today(), ctx);
      if (d.newBadges?.length) setTimeout(() => showBadge(d.newBadges[0]), 1000);
    } else { showToast(d.error, 'error'); }
  } catch(e) {
    showToast('Servidor acordando... tente novamente em alguns segundos.', 'error');
    await loadGoals(); renderGoals();
  }
}

// ===== DETAIL MODAL =====
async function openDetail(id) {
  const r = await fetch(`/api/goals/${id}`);
  const goal = await r.json();
  currentDetailGoal = goal;
  populateDetail(goal);
  document.getElementById('detailOverlay').classList.add('active');
}

function populateDetail(goal) {
  const s = goal.streak || 0;
  const m = catMeta[goal.category] || catMeta.outro;
  document.getElementById('detailFlame').innerHTML = categoryIcon(goal.category, s, 64, goal.customIcon);
  document.getElementById('detailCategory').textContent = goal.customCategory || m.label;
  document.getElementById('detailCategory').style.color = m.color;
  document.getElementById('detailTitle').textContent = goal.title;
  document.getElementById('detailWhy').textContent = `"${goal.why}"`;

  // Stats
  document.getElementById('dStreak').textContent = s;
  document.getElementById('dRecord').textContent = goal.longestStreak || 0;
  document.getElementById('dTotal').textContent = goal.checkIns?.length || 0;
  document.getElementById('dRate').textContent = completionRate(goal.checkIns, 30) + '%';

  // Section title
  const catMap = { saude:'Treinos', estudos:'Disciplinas', carreira:'Projetos', financas:'Categorias', habito:'Tarefas', outro:'Itens' };
  document.getElementById('subSectionTitle').textContent = catMap[goal.category] || 'Subcategorias';

  // Quando há subcategorias, agrega dados delas para gráficos e prazo
  const subs = goal.subcategories || [];
  const hasSubs2 = subs.length > 0;

  // Prazo da categoria: manual se sem subs, automático (bloqueado) se tem subs
  const dlHidden = document.getElementById('goalDeadlineDetail');
  const dlBtn = document.getElementById('goalDeadlineDetailBtn');
  const dlClr = document.getElementById('goalDeadlineDetailClear');
  const detailPrazoManual = document.getElementById('detailPrazoManual');
  const detailPrazoAuto = document.getElementById('detailPrazoAuto');

  let effectiveDeadline = goal.deadline || '';
  const goalFreq = goal.deadline || '';
  const isWeeklyFreq = goalFreq.startsWith('freq:weekly');
  const isMonthlyFreq = goalFreq.startsWith('freq:monthly');
  const isFreqBased = isWeeklyFreq || isMonthlyFreq || goalFreq === 'freq:daily' || goalFreq === 'freq:once';
  const prazoRow = document.getElementById('detailPrazoRow');

  if (hasSubs2) {
    // Bloqueia edição manual e mostra prazo calculado das subcategorias
    const _fb = document.getElementById('detailFreqBadge'); if (_fb) _fb.style.display = 'none';
    if (detailPrazoManual) detailPrazoManual.style.display = 'none';
    const subDeadlines = subs.map(s => s.deadline).filter(Boolean).sort();
    if (subDeadlines.length > 0) {
      effectiveDeadline = subDeadlines[subDeadlines.length - 1];
      if (detailPrazoAuto) {
        detailPrazoAuto.style.display = '';
        detailPrazoAuto.textContent = `${formatCalDate(effectiveDeadline)} (calculado pelas subcategorias)`;
      }
    } else {
      if (detailPrazoAuto) {
        detailPrazoAuto.style.display = '';
        detailPrazoAuto.textContent = 'Defina prazos nas subcategorias';
        detailPrazoAuto.style.opacity = '0.5';
      }
    }
  } else {
    // Modo manual (prazoRow fica oculto no detalhe)
    if (detailPrazoManual) detailPrazoManual.style.display = '';
    if (detailPrazoAuto) detailPrazoAuto.style.display = 'none';
    // Determine which freq tab is active
    const dl = goal.deadline || '';
    // Show freq badge
    const freqBadgeEl = document.getElementById('detailFreqBadge');
    if (freqBadgeEl) {
      const lbl = freqLabel(dl);
      if (lbl) {
        freqBadgeEl.textContent = lbl;
        freqBadgeEl.style.display = '';
      } else {
        freqBadgeEl.style.display = 'none';
      }
    }
    let activeFreq = 'diario';
    if (dl.startsWith('freq:weekly')) activeFreq = 'semanal';
    else if (dl.startsWith('freq:monthly')) activeFreq = 'mensal';
    else if (dl.startsWith('freq:yearly')) activeFreq = 'anual';
    // Activate the right tab button
    document.querySelectorAll('.detail-freq-btn').forEach(b => b.classList.toggle('active', b.dataset.freq === activeFreq));
    // Show/hide panels
    document.getElementById('detailFreqDiario').style.display  = activeFreq === 'diario'  ? '' : 'none';
    document.getElementById('detailFreqSemanal').style.display = activeFreq === 'semanal' ? '' : 'none';
    document.getElementById('detailFreqMensal').style.display  = activeFreq === 'mensal'  ? '' : 'none';
    document.getElementById('detailFreqAnual').style.display   = activeFreq === 'anual'   ? '' : 'none';
    // Populate Diário panel
    if (dlHidden) dlHidden.value = (!dl.startsWith('freq:')) ? dl : '';
    if (dlBtn) { dlBtn.textContent = (!dl.startsWith('freq:') && dl) ? formatCalDate(dl) : 'Selecionar data'; dlBtn.classList.toggle('datepicker-btn-active', !dl.startsWith('freq:') && !!dl); }
    if (dlClr) dlClr.style.display = (!dl.startsWith('freq:') && dl) ? 'inline-flex' : 'none';
    // Populate Semanal panel
    const activeDays = dl.startsWith('freq:weekly:') ? dl.replace('freq:weekly:','').split(',') : [];
    document.querySelectorAll('.detail-weekdays .weekday-btn').forEach(b => b.classList.toggle('active', activeDays.includes(b.dataset.day)));
    // Populate Mensal panel
    const mensalDay = dl.startsWith('freq:monthly:') ? dl.replace('freq:monthly:','') : '1';
    const mensalInput = document.getElementById('detailFreqMensalDay');
    if (mensalInput) mensalInput.value = mensalDay;
    // Populate Anual panel
    const anualHidden = document.getElementById('goalDeadlineAnual');
    const anualBtn = document.getElementById('goalDeadlineAnualBtn');
    const anualClr = document.getElementById('goalDeadlineAnualClear');
    const anualDate = dl.startsWith('freq:yearly:') ? dl.replace('freq:yearly:','') : '';
    if (anualHidden) anualHidden.value = anualDate;
    if (anualBtn) { anualBtn.textContent = anualDate ? formatCalDate(anualDate) : 'Selecionar data'; anualBtn.classList.toggle('datepicker-btn-active', !!anualDate); }
    if (anualClr) anualClr.style.display = anualDate ? 'inline-flex' : 'none';
  }

  // Check-ins efetivos: se tem subcategorias, combina os check-ins de todas elas
  let effectiveCheckIns = goal.checkIns || [];
  if (hasSubs2) {
    const allDates = new Set();
    subs.forEach(sub => (sub.checkIns || []).forEach(d => allDates.add(d)));
    effectiveCheckIns = [...allDates].sort();
  }
  const effectiveStreak = currentStreak(effectiveCheckIns);
  const effectiveLongest = hasSubs2
    ? Math.max(...subs.map(sub => sub.longestStreak || 0), 0)
    : (goal.longestStreak || 0);

  // Atualiza stats com dados efetivos
  if (hasSubs2) {
    document.getElementById('dStreak').textContent = effectiveStreak;
    document.getElementById('dRecord').textContent = effectiveLongest;
    document.getElementById('dTotal').textContent = effectiveCheckIns.length;
    document.getElementById('dRate').textContent = completionRate(effectiveCheckIns, 30) + '%';
  }

  // Gráficos no popup
  const sb = document.getElementById('dcStreakBar');
  if (sb) sb.innerHTML = streakBar(effectiveStreak, effectiveLongest);
  const hm28 = document.getElementById('dcHeatmap28');
  if (hm28) {
    if (hasSubs2) {
      hm28.innerHTML = categoryDeadlineHeatmap(subs);
    } else {
      hm28.innerHTML = deadlineHeatmap(goal.checkIns, goal.startDate || goal.createdAt, goal.deadline);
    }
    // Clique abre popup ampliado
    hm28.onclick = () => openHeatmapPopup(goal, hasSubs2, subs, effectiveCheckIns);
    hm28.style.cursor = 'pointer';
  }
  const sp = document.getElementById('dcSparkline');
  if (sp) sp.innerHTML = sparkline4w(effectiveCheckIns);

  // Heatmap com janela definida pelo prazo efetivo
  renderHeatmap365(effectiveCheckIns, goal.notes || {}, goal.createdAt, effectiveDeadline);
  // Badges removidos do modal de detalhes

  // Weekly chart
  // gráfico semanal removido

  // Subcategories
  renderSubs(goal);

  // Main check-in button
  const btn = document.getElementById('btnMainCheckin');
  const hasSubs = hasSubs2;
  if (hasSubs) {
    const doneCount = (goal.subcategories || []).filter(s => s.checkedInToday).length;
    const total = goal.subcategories.length;
    btn.textContent = doneCount === total
      ? `✓ Tudo feito hoje! (${doneCount}/${total})`
      : `📓 ${doneCount}/${total} subcategorias feitas`;
    btn.disabled = true;
    btn.title = 'Marque cada subcategoria individualmente';
  } else if (goal.checkedInToday) {
    btn.textContent = '✓ Feito hoje!';
    btn.disabled = true;
    btn.title = '';
  } else {
    btn.textContent = '🔥 Feito';
    btn.disabled = false;
    btn.title = '';
  }

  // Delete goal button (re-add it fresh)
  let del = document.getElementById('btnDeleteGoalInDetail');
  if (!del) {
    del = document.createElement('button');
    del.id = 'btnDeleteGoalInDetail';
    del.className = 'btn-delete-goal';
    del.textContent = 'Desistir';
    document.querySelector('.detail-checkin').appendChild(del);
  }
  del.onclick = () => {
    document.getElementById('detailOverlay').classList.remove('active');
    confirmDelete(goal.id, goal.title, goal.streak || 0);
  };
}

// ---- Heatmap dinâmico ----
function openHeatmapPopup(goal, hasSubs, subs, effectiveCheckIns) {
  const existing = document.getElementById('heatmapPopupOverlay');
  if (existing) existing.remove();

  const contentHtml = hasSubs
    ? categoryDeadlineHeatmap(subs)
    : deadlineHeatmap(effectiveCheckIns, goal.startDate || goal.createdAt, goal.deadline, true);

  const overlay = document.createElement('div');
  overlay.id = 'heatmapPopupOverlay';
  overlay.innerHTML = `
    <div class="hpop-modal">
      <div class="hpop-header">
        <span class="hpop-title">📅 Progresso por Prazo</span>
        <button class="hpop-close" id="hpopClose">✕</button>
      </div>
      <div class="hpop-body">${contentHtml}</div>
    </div>`;
  document.body.appendChild(overlay);

  const close = () => overlay.remove();
  document.getElementById('hpopClose').addEventListener('click', close);
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
}

function renderHeatmap365(checkIns, notes, createdAt, deadline) {
  const set = new Set(checkIns || []);
  const todayStr = today();
  const wrap = document.getElementById('heatmap365');
  if (!wrap) return;

  // Define janela: início = criação da meta (ou 365d atrás), fim = prazo ou hoje
  const hasPrazo = deadline && !deadline.startsWith('freq:') && deadline >= todayStr;
  const end = hasPrazo ? new Date(deadline) : new Date(todayStr);
  const start = createdAt ? new Date(createdAt) : (() => { const d = new Date(todayStr); d.setDate(d.getDate() - 364); return d; })();

  // Update label
  const lbl = document.getElementById('heatmapLabel');
  if (lbl) {
    if (hasPrazo) {
      const totalDays = Math.round((end - new Date(createdAt || todayStr)) / 86400000) + 1;
      lbl.textContent = `${totalDays} dias até o prazo`;
    } else {
      lbl.textContent = 'Último ano';
    }
  }

  // Align start to Sunday
  start.setDate(start.getDate() - start.getDay());

  const MONTHS = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const days = ['D','S','T','Q','Q','S','S'];

  // Build columns (weeks)
  const weeks = [];
  let cur = new Date(start);
  while (cur <= end) {
    const week = [];
    for (let d = 0; d < 7; d++) {
      week.push(new Date(cur));
      cur.setDate(cur.getDate() + 1);
    }
    weeks.push(week);
  }

  // Month labels
  let monthHtml = '<div class="hm365-months">';
  let lastMonth = -1;
  weeks.forEach((week, wi) => {
    const m = week[0].getMonth();
    if (m !== lastMonth) {
      monthHtml += `<span class="hm365-month" style="left:${wi * 14}px">${MONTHS[m]}</span>`;
      lastMonth = m;
    }
  });
  monthHtml += '</div>';

  // Grid
  let gridHtml = '<div class="hm365-grid">';
  weeks.forEach((week, wi) => {
    const delay = (wi * 0.008).toFixed(3);
    gridHtml += `<div class="hm365-col" style="animation-delay:${delay}s">`;
    week.forEach(day => {
      const ds = day.toISOString().split('T')[0];
      const isFuture = ds > todayStr;
      const done = set.has(ds);
      const note = notes?.[ds];
      let cls = isFuture ? 'hm-future' : done ? 'hm-done' : 'hm-empty';
      const title = `${ds}${done ? ' ✓' : ''}${note ? ' — '+note : ''}`;
      gridHtml += `<div class="hm365-cell ${cls}" title="${title}"></div>`;
    });
    gridHtml += '</div>';
  });
  gridHtml += '</div>';

  wrap.innerHTML = monthHtml + gridHtml;
}

// ---- Badges ----
const BADGE_META = {
  first:    { label: '🌿 Primeira Chama', desc: 'Primeiro check-in feito!' },
  streak7:  { label: '🔥 7 Dias de Fogo', desc: '7 dias seguidos!' },
  streak30: { label: '⚔️ Mês Imparável',   desc: '30 dias seguidos!' },
  streak100:{ label: '💎 Centenário',      desc: '100 dias seguidos!' },
  streak365:{ label: '🌟 Um Ano de Fogo',  desc: '365 dias seguidos!' },
  total50:  { label: '🎯 50 Check-ins',    desc: '50 check-ins totais!' },
  total100: { label: '🏆 Veterano',        desc: '100 check-ins totais!' },
};

function renderBadges(badges) {
  const row = document.getElementById('badgesRow');
  if (!row) return;
  if (!badges.length) { row.innerHTML = ''; return; }
  row.innerHTML = badges.map(id => {
    const b = BADGE_META[id];
    if (!b) return '';
    return `<div class="badge-chip" title="${b.desc}">${b.label}</div>`;
  }).join('');
}

function showBadge(badge) {
  const existing = document.getElementById('badgePopup');
  if (existing) existing.remove();
  const el = document.createElement('div');
  el.id = 'badgePopup';
  el.className = 'badge-popup';
  el.innerHTML = `
    <div class="badge-popup-inner">
      <div class="badge-popup-title">🏋 Conquista Desbloqueada!</div>
      <div class="badge-popup-label">${badge.label}</div>
      <div class="badge-popup-desc">${badge.desc}</div>
    </div>`;
  document.body.appendChild(el);
  setTimeout(() => { el.style.animation = 'badgeOut .4s ease forwards'; setTimeout(() => el.remove(), 400); }, 4000);
}

// ---- Note prompt ----
let _noteGoalId = null, _noteDate = null, _noteTimer = null;

function showNotePrompt(goalId, date) {
  _noteGoalId = goalId; _noteDate = date;
  const p = document.getElementById('notePrompt');
  const inp = document.getElementById('noteInput');
  if (!p) return;
  inp.value = '';
  p.style.display = 'flex';
  inp.focus();
  clearTimeout(_noteTimer);
  _noteTimer = setTimeout(hideNotePrompt, 12000);
}

function hideNotePrompt() {
  const p = document.getElementById('notePrompt');
  if (p) p.style.display = 'none';
  _noteGoalId = null; _noteDate = null;
}

document.getElementById('btnSkipNote').addEventListener('click', hideNotePrompt);
document.getElementById('btnSaveNote').addEventListener('click', async () => {
  const note = document.getElementById('noteInput').value.trim();
  if (!note || !_noteGoalId) { hideNotePrompt(); return; }
  await fetch(`/api/goals/${_noteGoalId}/note`, {
    method: 'POST', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ date: _noteDate, note })
  });
  hideNotePrompt();
  showToast('🔥 Nota salva!', 'success');
  // Refresh detail if open
  if (currentDetailGoal?.id === _noteGoalId) {
    const r = await fetch(`/api/goals/${_noteGoalId}`);
    if (r.ok) { currentDetailGoal = await r.json(); renderHeatmap365(currentDetailGoal.checkIns, currentDetailGoal.notes, currentDetailGoal.createdAt, currentDetailGoal.deadline); }
  }
});

// ---- Share goal card ----
function shareGoal(goal) {
  const canvas = document.createElement('canvas');
  canvas.width = 800; canvas.height = 420;
  const ctx = canvas.getContext('2d');
  const s = goal.streak || 0;
  const rate = completionRate(goal.checkIns, 30);

  // Background gradient
  const bg = ctx.createLinearGradient(0, 0, 0, canvas.height);
  bg.addColorStop(0, '#0a0a0f'); bg.addColorStop(1, '#1a0a00');
  ctx.fillStyle = bg; ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Fire border
  ctx.strokeStyle = '#ff6b00'; ctx.lineWidth = 3;
  ctx.strokeRect(4, 4, canvas.width - 8, canvas.height - 8);

  // IGNITE watermark
  ctx.font = 'bold 100px Inter, sans-serif';
  ctx.fillStyle = 'rgba(255,107,0,0.07)';
  ctx.textAlign = 'right'; ctx.fillText('IGNITE', canvas.width - 20, canvas.height - 20);

  // Goal title
  ctx.textAlign = 'left';
  ctx.font = 'bold 36px Inter, sans-serif';
  ctx.fillStyle = '#fff';
  ctx.fillText(goal.title.length > 32 ? goal.title.slice(0, 32) + '↻' : goal.title, 40, 70);

  // Category
  ctx.font = '18px Inter, sans-serif';
  ctx.fillStyle = '#ff9500';
  ctx.fillText((goal.customCategory || goal.category).toUpperCase(), 40, 105);

  // Stats
  const stats = [
    { label: 'Streak atual', val: `${s} dias` },
    { label: 'Recorde',      val: `${goal.longestStreak || 0} dias` },
    { label: 'Taxa 30d',     val: `${rate}%` },
    { label: 'Total',        val: `${goal.checkIns?.length || 0} dias` },
  ];
  stats.forEach((st, i) => {
    const x = 40 + i * 185;
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.roundRect(x, 130, 170, 90, 10); ctx.fill();
    ctx.font = 'bold 32px Inter, sans-serif'; ctx.fillStyle = '#ff6b00';
    ctx.textAlign = 'center'; ctx.fillText(st.val, x + 85, 178);
    ctx.font = '13px Inter, sans-serif'; ctx.fillStyle = 'rgba(255,255,255,0.5)';
    ctx.fillText(st.label, x + 85, 205);
  });
  ctx.textAlign = 'left';

  // Mini heatmap (last 60 days, 10 cols ■ 6 rows)
  const set = new Set(goal.checkIns || []);
  const todayStr = today();
  const last60 = Array.from({length:60}, (_,i) => dateMinusDays(59-i));
  for (let i = 0; i < 60; i++) {
    const d = last60[i];
    const col = i % 10, row = Math.floor(i / 10);
    const done = set.has(d) && d <= todayStr;
    ctx.fillStyle = done ? '#ff6b00' : 'rgba(255,255,255,0.08)';
    ctx.beginPath(); ctx.roundRect(40 + col * 26, 250 + row * 24, 20, 18, 3); ctx.fill();
  }

  // Motivation
  if (goal.why) {
    ctx.font = 'italic 15px Inter, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.4)';
    const why = `"${goal.why.length > 80 ? goal.why.slice(0,80)+'↻' : goal.why}"`;
    ctx.fillText(why, 40, 410);
  }

  // Brand
  ctx.font = 'bold 15px Inter, sans-serif'; ctx.fillStyle = '#ff6b00';
  ctx.textAlign = 'right'; ctx.fillText('🔥 IGNITE', canvas.width - 40, 410);

  // Download
  const a = document.createElement('a');
  a.href = canvas.toDataURL('image/png');
  a.download = `ignite-${goal.title.replace(/\s+/g,'-').toLowerCase()}.png`;
  a.click();
  showToast('🔥 Card salvo!', 'fire');
}

// ---- Weekly chart ----
function renderWeeklyChart(checkIns) {
  if (detailChart) { detailChart.destroy(); detailChart = null; }
  const set = new Set(checkIns || []);
  const days56 = last56Days();
  // 8 weeks
  const weeks = [];
  const labels = [];
  for (let w = 0; w < 8; w++) {
    const slice = days56.slice(w*7, w*7+7);
    weeks.push(slice.filter(d => set.has(d)).length);
    labels.push(`S${w+1}`);
  }
  const ctx = document.getElementById('chartWeekly');
  if (!ctx) return;
  ctx.style.display = '';
  detailChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels,
      datasets: [{
        data: weeks,
        backgroundColor: weeks.map((v,i) => i === 7 ? 'rgba(255,107,0,0.9)' : 'rgba(255,107,0,0.4)'),
        borderRadius: 6,
        borderSkipped: false
      }]
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `${ctx.raw} dias` } } },
      scales: {
        x: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#5a5a70', font: { size: 10 } } },
        y: { grid: { color: 'rgba(255,255,255,0.05)' }, ticks: { color: '#5a5a70', font: { size: 10 }, stepSize: 1 }, min: 0, max: 7 }
      }
    }
  });
}

// ---- Sub mini chart (7 bars) ----
function subMini7(checkIns) {
  const set = new Set(checkIns || []);
  const days = last7();
  return `<div class="sub-chart-row">` + days.map((d,i) => {
    const done = set.has(d);
    const h = done ? 24 : 4;
    const color = done ? (i===6 ? '#ff6b00' : 'rgba(255,107,0,0.5)') : 'rgba(255,255,255,0.06)';
    return `<div class="sub-bar" style="height:${h}px;background:${color}"></div>`;
  }).join('') + `</div>`;
}

// ---- Timer system ----
const _timers = {}; // key ↑ { remaining, interval, goalId, subId, label }
const _TIMER_LS = '__ignite_timer_';
function _saveTimerLS(key, data) { try { localStorage.setItem(_TIMER_LS + key, JSON.stringify(data)); } catch(e) {} }
function _clearTimerLS(key) { try { localStorage.removeItem(_TIMER_LS + key); } catch(e) {} }
function restoreTimers() {
  try {
    Object.keys(localStorage).filter(k => k.startsWith(_TIMER_LS)).forEach(lsKey => {
      const key = lsKey.slice(_TIMER_LS.length);
      const d = JSON.parse(localStorage.getItem(lsKey));
      const remaining = Math.round((d.endTime - Date.now()) / 1000);
      if (remaining > 0) {
        startTimer(key, d.goalId, d.subId, d.label, remaining, true);
      } else {
        _clearTimerLS(key);
        showTimerDone(d.label);
      }
    });
  } catch(e) {}
}

function timerKey(goalId, subId) { return subId ? `${goalId}:${subId}` : goalId; }

function fmtTimerHours(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${h}h${m > 0 ? m.toString().padStart(2,'0') : '00'}`;
  return `${m.toString().padStart(2,'0')}:${s.toString().padStart(2,'0')}`;
}
function fmtExerciseTimer(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (h > 0) return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
  return `${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

function openTimer(goalId, subId, label) {
  const key = timerKey(goalId, subId);
  document.querySelectorAll('.timer-modal-overlay').forEach(p => p.remove());

  const existing = _timers[key];
  const presets = [
    { label: '30min', min: 30 },
    { label: '1h',    min: 60 },
    { label: '1h30',  min: 90 },
    { label: '2h',    min: 120 },
    { label: '3h',    min: 180 },
    { label: '4h',    min: 240 },
  ];
  let selectedMin = existing ? Math.round(existing.remaining / 60) : null;

  const overlay = document.createElement('div');
  overlay.className = 'timer-modal-overlay';

  const closeAll = () => overlay.remove();

  if (existing) {
    const r = _timers[key]?.remaining ?? existing.remaining;
    const isPaused = existing.paused === true;
    overlay.innerHTML = `
      <div class="timer-modal-sheet">
        <div class="timer-modal-header">
          <span>⏱ ${label}${isPaused ? ' <span class="timer-paused-badge">pausado</span>' : ''}</span>
          <button class="timer-modal-close">✕</button>
        </div>
        <div class="timer-modal-display" id="tp-display-${key}">${fmtTimerHours(r)}</div>
        <div class="timer-modal-actions">
          ${isPaused
            ? `<button class="timer-modal-btn timer-modal-resume">▶ Continuar</button>`
            : `<button class="timer-modal-btn timer-modal-stop">⏸ Pausar</button>`
          }
          <button class="timer-modal-btn timer-modal-restart">↻ Reiniciar</button>
          <button class="timer-modal-btn timer-modal-cancel">✕ Cancelar</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector('.timer-modal-close').addEventListener('click', closeAll);
    overlay.querySelector('.timer-modal-restart')?.addEventListener('click', () => {
      const orig = _timers[key]?.original || existing?.original || 25*60;
      stopTimer(key); startTimer(key, goalId, subId, label, orig); closeAll();
    });
    overlay.querySelector('.timer-modal-cancel')?.addEventListener('click', () => { stopTimer(key); closeAll(); });
    overlay.querySelector('.timer-modal-stop')?.addEventListener('click', () => { pauseTimer(key); closeAll(); });
    overlay.querySelector('.timer-modal-resume')?.addEventListener('click', () => { resumeTimer(key); closeAll(); });
  } else {
    overlay.innerHTML = `
      <div class="timer-modal-sheet">
        <div class="timer-modal-header">
          <span>Temporizador · ${label}</span>
          <button class="timer-modal-close">✕</button>
        </div>
        <div class="timer-modal-presets">${presets.map(p=>`<button class="timer-modal-preset" data-min="${p.min}">${p.label}</button>`).join('')}</div>
        <div class="timer-modal-custom-row">
          <input class="timer-modal-custom-input" id="tp-custom-${key}" type="text" inputmode="numeric" maxlength="5" placeholder="HH:MM (ex: 1:30)">
          <button class="timer-modal-btn timer-modal-start">▶ Iniciar</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    overlay.querySelector('.timer-modal-close').addEventListener('click', closeAll);
    overlay.querySelectorAll('.timer-modal-preset').forEach(b => {
      b.addEventListener('click', () => {
        selectedMin = parseInt(b.dataset.min);
        startTimer(key, goalId, subId, label, selectedMin * 60);
        closeAll();
      });
    });
    overlay.querySelector('.timer-modal-start').addEventListener('click', () => {
      const inp = overlay.querySelector(`#tp-custom-${key}`);
      const { h, m } = parseTimeStr(inp?.value || '');
      const totalSec = h * 3600 + m * 60 || (selectedMin ? selectedMin * 60 : 3600);
      startTimer(key, goalId, subId, label, totalSec);
      closeAll();
    });
    attachTimeInput(overlay.querySelector(`#tp-custom-${key}`), () => {});
  }

  overlay.addEventListener('click', e => { if (e.target === overlay) closeAll(); });
}

function startTimer(key, goalId, subId, label, seconds, restored = false) {
  if (_timers[key]) { clearInterval(_timers[key].interval); delete _timers[key]; }
  if (!restored) SoundFX.timerStart();
  const original = _timers[key]?.original || seconds;
  _timers[key] = { remaining: seconds, original: seconds, goalId, subId, label };
  _saveTimerLS(key, { endTime: Date.now() + seconds * 1000, original: seconds, goalId, subId, label });

  updateTimerBtn(key, seconds);

  _timers[key].interval = setInterval(() => {
    _timers[key].remaining--;
    updateTimerBtn(key, _timers[key].remaining);
    if (_timers[key].remaining <= 0) {
      _clearTimerLS(key);
      clearInterval(_timers[key].interval);
      delete _timers[key];
      updateTimerBtn(key, null);
      SoundFX.celebration();
      showTimerDone(label);
    }
  }, 1000);
}

function stopTimer(key) {
  if (!_timers[key]) return;
  SoundFX.timerStop();
  _clearTimerLS(key);
  clearInterval(_timers[key].interval);
  delete _timers[key];
  updateTimerBtn(key, null);
}

function pauseTimer(key) {
  if (!_timers[key]) return;
  SoundFX.timerStop();
  clearInterval(_timers[key].interval);
  _timers[key].paused = true;
  _timers[key].interval = null;
  _saveTimerLS(key, { endTime: Date.now() + _timers[key].remaining * 1000, original: _timers[key].original, goalId: _timers[key].goalId, subId: _timers[key].subId, label: _timers[key].label, paused: true, remaining: _timers[key].remaining });
  updateTimerBtn(key, _timers[key].remaining);
}

function resumeTimer(key) {
  const t = _timers[key];
  if (!t || !t.paused) return;
  t.paused = false;
  _saveTimerLS(key, { endTime: Date.now() + t.remaining * 1000, original: t.original, goalId: t.goalId, subId: t.subId, label: t.label });
  t.interval = setInterval(() => {
    _timers[key].remaining--;
    updateTimerBtn(key, _timers[key].remaining);
    if (_timers[key].remaining <= 0) {
      _clearTimerLS(key);
      clearInterval(_timers[key].interval);
      showTimerDone(_timers[key].label);
      delete _timers[key];
      updateTimerBtn(key, null);
    }
  }, 1000);
  updateTimerBtn(key, t.remaining);
}

const _timerSVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><polyline points="12 9 12 13 15 15"/><line x1="9" y1="2" x2="15" y2="2"/></svg>`;

function updateTimerBtn(key, remaining) {
  document.querySelectorAll(`[data-timerkey="${key}"]`).forEach(btn => {
    const dur = btn.closest('[data-subid]')
      ? (btn.closest('[data-subid]')?.querySelector?.('.sub-card-name') ? '' : '')
      : '';
    if (remaining === null) {
      btn.innerHTML = `${_timerSVG}<span>Iniciar timer</span>`;
      btn.classList.remove('timer-running');
    } else {
      btn.innerHTML = `${_timerSVG}<span>${fmtTimerHours(remaining)}</span>`;
      btn.classList.add('timer-running');
    }
    // Update popup display if open
    const disp = document.getElementById(`tp-display-${key}`);
    if (disp && remaining !== null) disp.textContent = fmtTimerHours(remaining);
  });
}

function showTimerDone(label) {
  if (Notification?.permission === 'granted') {
    new Notification('⏰ IGNITE', { body: `Tempo concluído: ${label}`, icon: '/ignite-mascot.png' });
  }
  const toast = document.createElement('div');
  toast.className = 'timer-done-toast';
  toast.innerHTML = `<span>⏰</span> <span>Tempo concluído! <b>${label}</b></span>`;
  document.body.appendChild(toast);
  setTimeout(() => toast.remove(), 5000);
  // Pede permissão de notificação se ainda não pediu
  if (Notification?.permission === 'default') Notification.requestPermission();
}

// ---- Render subs ----
function renderSubs(goal) {
  const grid = document.getElementById('subGrid');
  const empty = document.getElementById('subEmpty');
  const subs = [...(goal.subcategories || [])].sort((a, b) => {
    const ka = a.startDate || (a.deadline && !a.deadline.startsWith('freq:') ? a.deadline : null) || a.createdAt || '9999';
    const kb = b.startDate || (b.deadline && !b.deadline.startsWith('freq:') ? b.deadline : null) || b.createdAt || '9999';
    return ka.localeCompare(kb);
  });
  if (subs.length === 0) { grid.innerHTML = ''; empty.style.display = 'block'; return; }
  empty.style.display = 'none';
  grid.innerHTML = subs.map(s => {
    const streak = s.streak || 0;
    const done = s.checkedInToday;
    const tkey = timerKey(goal.id, s.id);
    const timer = _timers[tkey];
    const timerLabel = timer
      ? `${Math.floor(timer.remaining/60).toString().padStart(2,'0')}:${(timer.remaining%60).toString().padStart(2,'0')}`
      : '⏱️';
    const timerSVG = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"><circle cx="12" cy="13" r="8"/><polyline points="12 9 12 13 15 15"/><line x1="9" y1="2" x2="15" y2="2"/></svg>`;
    const timerRunDisplay = timer ? fmtTimerHours(timer.remaining) : null;
    const todayStr2 = today();
    const sdNorm = s.startDate ? s.startDate.split('T')[0] : null;
    const inactive = sdNorm && sdNorm > todayStr2;
    const daysUntil = inactive ? Math.ceil((new Date(sdNorm) - new Date(todayStr2)) / 86400000) : 0;
    return `<div class="sub-card ${done?'sub-done':''} ${inactive?'sub-inactive':''}" data-subid="${s.id}">
      <div class="sub-card-top">
        <span class="sub-card-icon">${s.icon}</span>
        <span class="sub-card-name">${esc(s.name)}</span>
        <div class="sub-card-actions">
          <button class="sub-card-edit" data-subid="${s.id}" title="Editar">✏️</button>
          <button class="sub-card-del" data-subid="${s.id}" title="Remover">✕</button>
        </div>
      </div>
      ${inactive ? `<div class="sub-inactive-label">Começa em ${daysUntil}d · ${formatCalDate(sdNorm)}</div>` : ''}
      <button class="sub-timer-btn ${timer?'timer-running':''} ${inactive?'sub-timer-inactive':''}" data-timerkey="${tkey}" data-goalid="${goal.id}" data-subid="${s.id}" data-label="${esc(s.name)}" title="Temporizador" ${inactive?'disabled':''}>
        ${timerSVG}
        <span>${timerRunDisplay || (s.duration ? s.duration : 'Iniciar timer')}</span>
      </button>
      <div class="sub-card-stats">
        <div class="sub-mini-stat">
          <div class="sub-mini-num ${streak===0?'dead':''}">${streak}</div>
          <div class="sub-mini-label">streak</div>
        </div>
        <div class="sub-mini-stat">
          <div class="sub-mini-num ${(s.longestStreak||0)===0?'dead':''}">${s.longestStreak||0}</div>
          <div class="sub-mini-label">recorde</div>
        </div>
        <div class="sub-mini-stat">
          <div class="sub-mini-num">${s.checkIns?.length||0}</div>
          <div class="sub-mini-label">total</div>
        </div>
      </div>
      ${subMini7(s.checkIns)}
      <button class="btn-sub-checkin" data-subid="${s.id}" ${done||inactive?'disabled':''}>
        ${inactive ? '⏳ Aguardando início' : done ? '✓ Feito hoje!' : '🔥 Feito'}
      </button>
      ${done ? `<button class="btn-sub-undo" data-subid="${s.id}">↩ Desfazer</button>` : ''}
    </div>`;
  }).join('');

  // Sub check-in events
  grid.querySelectorAll('.btn-sub-checkin:not(:disabled)').forEach(b => b.addEventListener('click', () => subCheckin(goal.id, b.dataset.subid)));
  grid.querySelectorAll('.btn-sub-undo').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); undoSubCheckin(goal.id, b.dataset.subid); }));
  grid.querySelectorAll('.sub-card-edit').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); editSub(goal.id, b.dataset.subid); }));
  grid.querySelectorAll('.sub-card-del').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); deleteSub(goal.id, b.dataset.subid); }));
  grid.querySelectorAll('.sub-timer-btn').forEach(b => b.addEventListener('click', e => {
    e.stopPropagation();
    openTimer(b.dataset.goalid, b.dataset.subid, b.dataset.label);
  }));
  grid.querySelectorAll('.sub-card').forEach(card => card.addEventListener('click', e => {
    if (e.target.closest('button')) return;
    const sub = (goal.subcategories || []).find(s => s.id === card.dataset.subid);
    if (sub) openSubDetail(goal, sub);
  }));
}

// ---- Book list helpers ----
function loadBookWishlist(g) { try { return JSON.parse(localStorage.getItem('bookWish_'+g)||'[]'); } catch { return []; } }
function saveBookWishlist(g, l) { try { localStorage.setItem('bookWish_'+g, JSON.stringify(l)); } catch {} }
function loadBookRead(g) { try { return JSON.parse(localStorage.getItem('bookRead_'+g)||'[]'); } catch { return []; } }
function saveBookRead(g, l) { try { localStorage.setItem('bookRead_'+g, JSON.stringify(l)); } catch {} }
function loadBookGoals(g) { try { return JSON.parse(localStorage.getItem('bookGoals_'+g)||'{}'); } catch { return {}; } }
function saveBookGoals(g, o) { try { localStorage.setItem('bookGoals_'+g, JSON.stringify(o)); } catch {} }

// ---- Water log helpers ----
function loadWaterLog(dateStr) {
  try { return JSON.parse(localStorage.getItem('waterLog_' + dateStr) || '[]'); } catch { return []; }
}
function saveWaterLog(dateStr, log) {
  try { localStorage.setItem('waterLog_' + dateStr, JSON.stringify(log)); } catch {}
}
function pushWaterLog(dateStr, ml) {
  const log = loadWaterLog(dateStr);
  const now = new Date();
  log.push({ time: `${String(now.getHours()).padStart(2,'0')}:${String(now.getMinutes()).padStart(2,'0')}`, ml });
  saveWaterLog(dateStr, log);
}

// ---- Sub detail modal ----
let _sdGoal = null, _sdSub = null;
let _sdChart = null;
function openSubDetail(goal, sub) {
  _sdGoal = goal; _sdSub = sub;
  document.getElementById('subDetailTitle').textContent = `${sub.icon} ${sub.name}`;
  const streak = sub.streak || 0;
  document.getElementById('sdStreak').textContent = streak;
  document.getElementById('sdRecord').textContent = sub.longestStreak || 0;
  document.getElementById('sdTotal').textContent = sub.checkIns?.length || 0;
  const sdRate = document.getElementById('sdRate');
  if (sdRate) sdRate.textContent = completionRate(sub.checkIns, 30) + '%';
  const sdHidden = document.getElementById('sdDeadline');
  const sdBtn = document.getElementById('sdDeadlineBtn');
  const sdClr = document.getElementById('sdDeadlineClear');
  if (sdHidden) sdHidden.value = sub.deadline || '';
  if (sdBtn) { sdBtn.textContent = sub.deadline ? formatCalDate(sub.deadline) : 'Selecionar data'; sdBtn.classList.toggle('datepicker-btn-active', !!sub.deadline); }
  if (sdClr) sdClr.style.display = sub.deadline ? 'inline-flex' : 'none';
  // Freq badge
  const sdFreqBadge = document.getElementById('sdFreqBadge');
  if (sdFreqBadge) {
    const lbl = freqLabel(sub.frequency || '');
    sdFreqBadge.textContent = lbl;
    sdFreqBadge.style.display = lbl ? '' : 'none';
  }

  // Streak bar
  const sdSB = document.getElementById('sdStreakBar');
  if (sdSB) sdSB.innerHTML = streakBar(streak, sub.longestStreak || 0);

  // 28-day heatmap
  const sdHm28 = document.getElementById('sdHeatmap28');
  if (sdHm28) sdHm28.innerHTML = deadlineHeatmap(sub.checkIns, sub.startDate || sub.createdAt, sub.deadline, true);

  // Weekly chart
  // gráfico semanal removido

  renderSubHeatmap(sub);
  document.getElementById('subDetailOverlay').classList.add('active');
}
function renderSubHeatmap(sub) {
  const wrap = document.getElementById('sdHeatmap');
  const lbl = document.getElementById('sdHeatmapLabel');
  const todayStr = today();
  const set = new Set(sub.checkIns || []);
  const hasPrazo = sub.deadline && sub.deadline >= todayStr;
  const end = hasPrazo ? new Date(sub.deadline) : new Date(todayStr);
  const start = sub.createdAt ? new Date(sub.createdAt) : (() => { const d = new Date(todayStr); d.setDate(d.getDate() - 89); return d; })();
  if (lbl) {
    if (hasPrazo) {
      const totalDays = Math.round((end - start) / 86400000) + 1;
      lbl.textContent = `${totalDays} dias até o prazo`;
    } else {
      lbl.textContent = 'Últimos 90 dias';
    }
  }
  start.setDate(start.getDate() - start.getDay());
  const MONTHS = ['Jan','Fev','Mar','Abr','Mai','Jun','Jul','Ago','Set','Out','Nov','Dez'];
  const weeks = [];
  let cur = new Date(start);
  while (cur <= end) {
    const week = [];
    for (let d = 0; d < 7; d++) { week.push(new Date(cur)); cur.setDate(cur.getDate() + 1); }
    weeks.push(week);
  }
  let monthHtml = '<div class="hm365-months">';
  let lastMonth = -1;
  weeks.forEach((week, wi) => {
    const m = week[0].getMonth();
    if (m !== lastMonth) { monthHtml += `<span class="hm365-month" style="left:${wi*14}px">${MONTHS[m]}</span>`; lastMonth = m; }
  });
  monthHtml += '</div>';
  let gridHtml = '<div class="hm365-grid">';
  weeks.forEach((week, wi) => {
    const delay = (wi * 0.008).toFixed(3);
    gridHtml += `<div class="hm365-col" style="animation-delay:${delay}s">`;
    week.forEach(day => {
      const ds = day.toISOString().split('T')[0];
      const isFuture = ds > todayStr;
      const done = set.has(ds);
      let cls = isFuture ? 'hm-future' : done ? 'hm-done' : 'hm-empty';
      gridHtml += `<div class="hm365-cell ${cls}" title="${ds}${done?' ✓':''}"></div>`;
    });
    gridHtml += '</div>';
  });
  gridHtml += '</div>';
  wrap.innerHTML = monthHtml + gridHtml;
}
document.getElementById('btnCloseSubDetail').addEventListener('click', () => document.getElementById('subDetailOverlay').classList.remove('active'));
document.getElementById('subDetailOverlay').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.classList.remove('active'); });
// btnSaveSdDeadline/btnClearSdDeadline hidden — auto-save via calendar onChange

// ---- Sub check-in ----
async function subCheckin(goalId, subId) {
  try {
    const r = await fetch(`/api/goals/${goalId}/subcategories/${subId}/checkin`, { method:'POST' });
    const d = await r.json();
    if (r.ok) {
      const gr = await fetch(`/api/goals/${goalId}`);
      const goal = await gr.json();
      currentDetailGoal = goal;
      const idx = goals.findIndex(g => g.id === goalId);
      if (idx >= 0) { goals[idx] = goal; renderGoals(); }
      populateDetail(goal);
      loadStats();

      const allDone = goal.subcategories.length > 0 &&
        goal.subcategories.every(s => s.checkedInToday);

      const sub = goal.subcategories?.find(s => s.id === subId);
      const goalCtx = { title: goal.title, why: goal.why, subName: sub?.name };
      if (allDone) {
        setTimeout(() => showCelebration(d.parentStreak || goal.streak || d.streak, true, goalId, today(), goalCtx), 400);
      } else {
        showCelebration(d.streak, false, goalId, today(), goalCtx);
      }
      if (d.newBadges?.length) setTimeout(() => showBadge(d.newBadges[0]), 1200);
      _reportOfensivaDaily();
    } else { showToast(d.error, 'error'); }
  } catch(e) {
    showToast('Servidor acordando... tente novamente em alguns segundos.', 'error');
    if (currentDetailGoal) {
      const gr = await fetch(`/api/goals/${goalId}`).catch(() => null);
      if (gr?.ok) { const goal = await gr.json(); currentDetailGoal = goal; populateDetail(goal); }
    }
  }
}

async function undoSubCheckin(goalId, subId) {
  const r = await fetch(`/api/goals/${goalId}/subcategories/${subId}/checkin`, { method: 'DELETE' });
  const d = await r.json();
  if (r.ok) {
    const gr = await fetch(`/api/goals/${goalId}`);
    const goal = await gr.json();
    currentDetailGoal = goal;
    const idx = goals.findIndex(g => g.id === goalId);
    if (idx >= 0) { goals[idx] = goal; renderGoals(); }
    populateDetail(goal);
    loadStats();
    showToast('Check-in desfeito.', 'success');
  } else { showToast(d.error, 'error'); }
}

// ---- Delete sub ----
async function deleteSub(goalId, subId) {
  if (!await showConfirm('Remover esta subcategoria?', { confirmLabel: 'Remover' })) return;
  const r = await fetch(`/api/goals/${goalId}/subcategories/${subId}`, { method:'DELETE' });
  if (r.ok) {
    const gr = await fetch(`/api/goals/${goalId}`);
    const goal = await gr.json();
    currentDetailGoal = goal;
    const idx = goals.findIndex(g => g.id === goalId);
    if (idx >= 0) { goals[idx] = goal; renderGoals(); }
    renderSubs(goal);
    showToast('Subcategoria removida.', 'error');
  }
}

// ---- Edit panel (header) ----
const ICON_OPTIONS = {
  saude: [
    '🏋️','🏃','🚴','🤸','🧘','🏊','🥊','⚔️','🎯','🏆',
    '💪','🦵','🫀','🫁','🧠','💉','🩺','🩹','🏥','💊',
    '🌿','🥗','🥦','🥑','🍎','🥝','🍇','💧','☕','🧃',
    '🛌','😴','🌙','⭐','🌟','🔥','✨','🏅','🥇','🎖️',
    '🌅','🌄','🌞','☀️','🏖️','🧘','🌊','🏔️','🌈','🍃',
  ],
  estudos: [
    '📚','📖','📝','✏️','🖊️','📐','📏','🔬','🔭','🎓',
    '🏫','🧮','💻','🖥️','📱','📊','📈','📉','📋','📌',
    '📎','🗂️','🗒️','📰','📄','📃','🗺️','🌍','🔎','🧪',
    '⚗️','🧫','🧲','⚙️','🔧','🔩','🛠️','🏛️','🎵','🎶',
    '🎼','🎹','🎸','🎺','🎻','🎲','🎮','🕹️','🧩','🏆',
  ],
  carreira: [
    '🚀','💼','👔','🏢','⭐','🌟','🏆','🥇','🎯','💡',
    '🔑','🗝️','🤝','👥','📊','📈','💰','💳','🏦','📧',
    '📱','💻','🌐','🔗','🔒','🔐','⚡','⚙️','🔧','🛠️',
    '🏅','🎖️','🏵️','🎗️','👑','🎪','🎬','🎤','📸','🎥',
    '🌍','🏗️','📋','📌','✍️','🖊️','📄','📂','🗂️','🔎',
  ],
  financas: [
    '💰','💵','💶','💷','💴','💳','🏦','🏧','💹','📊',
    '📈','📉','💱','💲','🤑','🛒','🛍️','🏪','🏬','⚖️',
    '📋','📄','🗒️','🔖','🏠','🏡','🏘️','🚗','✈️','🛳️',
    '💎','💍','👑','🎁','🎀','🎊','🎉','🏆','🥇','🌟',
    '⭐','🔑','🗝️','🔐','🔒','💡','🌱','🌿','🌲','🏅',
  ],
  habito: [
    '⚔️','⏰','⏱️','⌚','📅','📆','🗓️','✅','☑️','🎯',
    '💪','🧘','🌅','🌄','🌞','🌙','☀️','🌿','🌱','🌸',
    '🌺','🌻','🌼','💐','🍀','🌴','🌵','🎋','🎍','🍃',
    '🍂','🍁','🍄','🌾','🌊','🏞️','🏔️','⛰️','🌋','🗻',
    '🏕️','⛺','🌃','🌆','🌇','🌉','🌁','🌈','❄️','⭐',
  ],
  outro: [
    '🎯','⭐','🌟','✨','🔥','💡','🎪','🎨','🎭','🎬',
    '🎤','🎵','🎶','🎼','🎹','🎸','🎺','🎻','🎲','🎮',
    '🕹️','🧩','🎃','🎄','🎆','🎇','🧨','🎊','🎉','🎈',
    '🎀','🎁','🎗️','🛡️','⚔️','🗡️','🏹','🧲','🔮','🪄',
    '🧿','🧸','🪅','🪆','🪁','🎎','🎏','🎐','🎑','🏆',
  ],
};

const ALL_ICONS = [...new Set(Object.values(ICON_OPTIONS).flat())];

// ---- Universal Emoji Picker ----
const EP_CATS = {
  '⭐': [...new Set(Object.values(ICON_OPTIONS).flat())],
  '😀': ['😀','😃','😄','😁','😆','😅','🤣','😂','🙂','🙃','🫠','😉','😊','😇','🥰','😍','🤩','😘','😗','☺️','😚','😙','🥲','😋','😛','😜','🤪','😝','🤑','🤗','🤭','🫢','🫣','🤫','🤔','🫡','🤐','🤨','😐','😑','😶','🫥','😏','😒','🙄','😬','🤥','🫨','😌','😔','😪','🤤','😴','😷','🤒','🤕','🤢','🤮','🤧','🥵','🥶','🥴','😵','💫','🤯','🤠','🥳','🥸','😎','🤓','🧐','😕','🫤','😟','🙁','☹️','😮','😯','😲','😳','🥺','🥹','😦','😧','😨','😰','😥','😢','😭','😱','😖','😣','😞','😓','😩','😫','🥱','😤','😡','😠','🤬','😈','👿','💀','☠️','💩','🤡','👹','👺','👻','👽','👾','🤖','😺','😸','😹','😻','😼','😽','🙀','😿','😾'],
  '👋': ['👋','🤚','🖐️','✋','🖖','🫱','🫲','🫳','🫴','👌','🤌','🤏','✌️','🤞','🫰','🤟','🤘','🤙','👈','👉','👆','🖕','👇','☝️','🫵','👍','👎','✊','👊','🤛','🤜','👏','🙌','🫶','👐','🤲','🤝','🙏','✍️','💅','🤳','💪','🦾','🦵','🦿','🦶','👂','🦻','👃','🫀','🫁','🧠','🦷','🦴','👀','👁️','👅','👄','🫦','💋','🩸'],
  '👶': ['👶','🧒','👦','👧','🧑','👱','👨','🧔','👩','🧓','👴','👵','🙍','🙎','🙅','🙆','💁','🙋','🧏','🙇','🤦','🤷','👮','🕵️','💂','🥷','👷','🫅','🤴','👸','👳','👲','🧕','🤵','👰','🤰','🫃','🫄','🤱','👼','🎅','🤶','🧙','🧝','🧛','🧟','🧞','🧜','🧚','🧌','👫','👬','👭','💑','💏','👨‍👩‍👦','👨‍👩‍👧','🗣️','👤','👥'],
  '🐶': ['🐶','🐱','🐭','🐹','🐰','🦊','🐻','🐼','🐨','🐯','🦁','🐮','🐷','🐸','🐵','🙈','🙉','🙊','🐒','🦆','🐧','🐦','🐤','🦅','🦉','🦇','🐺','🐗','🐴','🦄','🐝','🪱','🐛','🦋','🐌','🐞','🐜','🪲','🦟','🦗','🦂','🐢','🐍','🦎','🦖','🦕','🐙','🦑','🦐','🦞','🦀','🐡','🐠','🐟','🐬','🐳','🐋','🦈','🐊','🐅','🐆','🦓','🦍','🦧','🦣','🐘','🦛','🦏','🐪','🐫','🦒','🦘','🦬','🐃','🐂','🐄','🐎','🐖','🐏','🐑','🦙','🐐','🦌','🐕','🐩','🦮','🐈','🐈‍⬛','🐓','🦃','🦤','🦚','🦜','🦢','🕊️','🐇','🦝','🦨','🦡','🦫','🦦','🦥','🐁','🐀','🐿️','🦔','🐾','🐉','🐲','🌵','🎄','🌲','🌳','🌴','🪵','🌱','🌿','☘️','🍀','🎍','🪴','🎋','🍃','🍂','🍁','🪺','🪹','🍄','🌾','💐','🌷','🌹','🥀','🪷','🌺','🌸','🌼','🌻','🌞','🌝','🌛','🌜','🌚','🌕','🌖','🌗','🌘','🌑','🌒','🌓','🌔','🌙','🪐','💫','⭐','🌟','✨','⚡','🌈','☀️','🌤️','⛅','🌥️','☁️','🌦️','🌧️','⛈️','🌩️','🌨️','❄️','☃️','⛄','🌬️','💨','🌊','💧','💦','🫧','☔','☂️','🌍','🌎','🌏','🌐','🗺️'],
  '🍎': ['🍎','🍐','🍊','🍋','🍌','🍉','🍇','🍓','🫐','🍈','🍒','🍑','🥭','🍍','🥥','🥝','🍅','🫒','🥑','🍆','🥔','🥕','🌽','🌶️','🫑','🥒','🥬','🥦','🧄','🧅','🥜','🫘','🌰','🍞','🥐','🥖','🫓','🥨','🥯','🧀','🥚','🍳','🧈','🥞','🧇','🥓','🥩','🍗','🍖','🌭','🍔','🍟','🍕','🫔','🌮','🌯','🧆','🥙','🧈','🥗','🥘','🫕','🍲','🫙','🍜','🍝','🍛','🍣','🍱','🥟','🦪','🍤','🍙','🍚','🍘','🍥','🥮','🍢','🧁','🍰','🎂','🍮','🍭','🍬','🍫','🍿','🍩','🍪','🌰','🥜','🍯','🧃','🥤','🧋','🫖','☕','🍵','🧉','🍺','🍻','🥂','🍷','🫗','🥃','🍸','🍹','🧊','🍾','🧂'],
  '🏃': ['🏋️','🤸','⛹️','🏊','🚴','🧘','🏇','🤺','🥋','🥊','🤼','🤾','🏌️','🏄','🧗','🤿','🛹','🛼','🛷','🏂','⛷️','🎿','🎯','🎱','🏓','🏸','🏒','🏑','🏏','🥅','⛳','🎣','🤿','🎽','🎿','🛷','🥌','⚽','🏀','🏈','⚾','🥎','🎾','🏐','🏉','🥏','🎳','🏏','🏑','🏒','🥍','🏓','🏸','🥊','🥋','🎽','🛹','🛼','🛷','🥌','🎯','🎱','🎮','🕹️','🧩','🎲','🎰','🃏','🀄','🎴','🎭','🎨','🖼️','🎪','🎤','🎧','🎼','🎹','🥁','🪘','🎷','🎺','🎸','🪕','🎻','🎬','🎥','📸','📷','🎞️'],
  '✈️': ['🚗','🚕','🚙','🚌','🚎','🏎️','🚓','🚑','🚒','🚐','🛻','🚚','🚛','🚜','🏍️','🛵','🛺','🚲','🛴','🛹','🛼','🚏','🛣️','🛤️','⛽','🛞','🚨','🚥','🚦','🛑','🚧','⚓','🛟','⛵','🛶','🚤','🛥️','🛳️','⛴️','🚢','✈️','🛩️','🛫','🛬','🪂','💺','🚁','🚟','🚠','🚡','🛰️','🚀','🛸','🎡','🎢','🎠','🏗️','🌁','🗼','🗽','⛪','🕌','🛕','⛩️','🕍','⛲','🏕️','🏖️','🏜️','🏝️','🏞️','🏟️','🏛️','🏗️','🏘️','🏚️','🏠','🏡','🏢','🏣','🏤','🏥','🏦','🏨','🏩','🏪','🏫','🏬','🏭','🏯','🏰','💒','🗺️','🌍','🗾'],
  '📚': ['📖','📚','📝','✏️','🖊️','🖋️','📓','📔','📒','📃','📄','📋','📊','📈','📉','📐','📏','🔭','🔬','🧪','🧫','🧬','💡','🔦','🕯️','🏫','🎓','🎒','🖥️','💻','⌨️','🖱️','🖨️','📡','🔋','🪫','💾','💿','📀','🗂️','📁','📂','🗃️','🗄️','🗑️','✂️','🔑','🗝️','🔐','🔒','🔓','🧮','📟','📠','📺','📷','📸','📹','🎥','📽️','🎞️','📞','☎️','📟','📠','📺','📻','🧭','⏱️','⏲️','⏰','🕰️','⌛','⏳'],
  '💼': ['💼','👔','🏢','🤝','👥','📧','💳','💰','💵','💴','💶','💷','💸','💱','💲','🪙','💹','📊','📈','📉','⚙️','🔧','🪛','🔨','⚒️','🛠️','⛏️','🪚','🔩','🪤','🧲','🔫','💣','🧨','🪓','🗡️','⚔️','🛡️','🪬','🔮','📿','💎','💍','👑','🎩','🎓','👒','🪖','⛑️','🧢','👟','👠','👡','👢','🥾','🩴','🧦','🧤','🧣','🎀','🌂','☂️','🧵','🪡','🧶','🪢','👓','🕶️','🥽','🌡️','⚗️','🔭','🔬'],
  '💛': ['❤️','🧡','💛','💚','💙','💜','🖤','🤍','🤎','❤️‍🔥','❤️‍🩹','💔','💗','💓','💞','💕','💟','❣️','💌','💘','💝','💖','💫','⭐','🌟','✨','💥','🔥','🌈','☀️','🌙','⚡','❄️','🌊','🫧','💧','🌸','🌺','🍀','🌿','🎵','🎶','🎉','🎊','🎈','🎁','🎀','🎗️','🏆','🥇','🏅','🎖️','🌍','☮️','✝️','☪️','🕉️','☸️','✡️','🔯','🕎','☯️','☦️','🛐','⛎','♈','♉','♊','♋','♌','♍','♎','♏','♐','♑','♒','♓','🆔','⚜️','🔰','♻️','✅','❎','🆗','🆙','🆒','🆕','🆓','🔝','🔛','🔜','🔚','🔙','⏩','⏪','⏫','⏬','⬆️','⬇️','⬅️','➡️','↗️','↘️','↙️','↖️','↕️','↔️','🔄','🔃','🎦','🔅','🔆','📶','📳','📴','📵','🚫','🔞','⛔','🚳','🚭','🚯','🚱','🚷','📵','🔕','🔇','💯','🔞'],
};

let _epCallback = null;
let _epCurrent = null;
let _epActiveCat = '⭐';

function _epRender(filter = '') {
  const grid = document.getElementById('epGrid');
  if (!grid) return;
  const list = filter
    ? Object.values(EP_CATS).flat().filter((e,i,a) => a.indexOf(e)===i && e.includes(filter))
    : (EP_CATS[_epActiveCat] || EP_CATS['⭐']);
  grid.innerHTML = list.map(e =>
    `<button class="ep-emoji${e === _epCurrent ? ' ep-selected' : ''}" data-e="${e}">${e}</button>`
  ).join('');
  grid.querySelectorAll('.ep-emoji').forEach(b => {
    b.addEventListener('click', () => {
      _epCurrent = b.dataset.e;
      _epCallback && _epCallback(_epCurrent);
      closeEmojiPicker();
    });
  });
}

function openEmojiPicker(anchorEl, currentIcon, onSelect) {
  const pop = document.getElementById('emojiPickerPopup');
  if (!pop) return;
  _epCallback = onSelect;
  _epCurrent = currentIcon;
  _epActiveCat = '⭐';

  // Tabs
  const tabs = document.getElementById('epTabs');
  tabs.innerHTML = Object.keys(EP_CATS).map(cat =>
    `<button class="ep-tab${cat === _epActiveCat ? ' active' : ''}" data-cat="${cat}">${cat}</button>`
  ).join('');
  tabs.querySelectorAll('.ep-tab').forEach(b => {
    b.addEventListener('click', () => {
      _epActiveCat = b.dataset.cat;
      tabs.querySelectorAll('.ep-tab').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      document.getElementById('epSearch').value = '';
      _epRender();
    });
  });

  // Search
  const search = document.getElementById('epSearch');
  search.value = '';
  search.oninput = () => _epRender(search.value.trim());

  _epRender();

  // Position
  pop.style.display = 'flex';
  const rect = anchorEl.getBoundingClientRect();
  const pw = 320, ph = 360;
  let top = rect.bottom + 6;
  let left = rect.left;
  if (left + pw > window.innerWidth - 12) left = window.innerWidth - pw - 12;
  if (left < 12) left = 12;
  if (top + ph > window.innerHeight - 12) top = rect.top - ph - 6;
  pop.style.top = top + 'px';
  pop.style.left = left + 'px';

  setTimeout(() => {
    document.addEventListener('click', _epOutside, { once: true, capture: true });
  }, 0);
}

function _epOutside(e) {
  const pop = document.getElementById('emojiPickerPopup');
  if (pop && !pop.contains(e.target)) closeEmojiPicker();
  else document.addEventListener('click', _epOutside, { once: true, capture: true });
}

function closeEmojiPicker() {
  const pop = document.getElementById('emojiPickerPopup');
  if (pop) pop.style.display = 'none';
  document.removeEventListener('click', _epOutside, true);
}

let editingIcon = null;

function buildIconPicker(containerEl, currentIcon, allIcons, onSelect) {
  if (!containerEl) return;
  containerEl.innerHTML = allIcons.map(ic =>
    `<button class="icon-opt ${ic === currentIcon ? 'selected' : ''}" data-icon="${ic}">${ic}</button>`
  ).join('');
  containerEl.querySelectorAll('.icon-opt').forEach(b => {
    b.addEventListener('click', () => {
      containerEl.querySelectorAll('.icon-opt').forEach(x => x.classList.remove('selected'));
      b.classList.add('selected');
      onSelect(b.dataset.icon);
    });
  });
}

function openEditPanel() {
  if (!currentDetailGoal) return;
  const panel = document.getElementById('editPanel');
  document.getElementById('editTitleInput').value = currentDetailGoal.title;
  document.getElementById('editWhyInput').value = currentDetailGoal.why;
  document.getElementById('editDuration').value = currentDetailGoal.duration || '';
  editingIcon = currentDetailGoal.customIcon || (catMeta[currentDetailGoal.category] || catMeta.outro).emoji;

  const editBtn = document.getElementById('editIconBtn');
  if (editBtn) editBtn.textContent = editingIcon || '🎯';

  // Populate freq selector
  const dl = currentDetailGoal.deadline || '';
  let activeFreq = 'diario';
  if (dl.startsWith('freq:weekly')) activeFreq = 'semanal';
  else if (dl.startsWith('freq:monthly')) activeFreq = 'mensal';
  else if (dl.startsWith('freq:yearly')) activeFreq = 'anual';
  document.querySelectorAll('#editFreqRow .detail-freq-btn').forEach(b => b.classList.toggle('active', b.dataset.freq === activeFreq));
  document.getElementById('editFreqSemanal').style.display = activeFreq === 'semanal' ? '' : 'none';
  document.getElementById('editFreqMensal').style.display  = activeFreq === 'mensal'  ? '' : 'none';
  document.getElementById('editFreqAnual').style.display   = activeFreq === 'anual'   ? '' : 'none';
  // Semanal days
  const activeDays = dl.startsWith('freq:weekly:') ? dl.replace('freq:weekly:','').split(',') : [];
  document.querySelectorAll('.edit-weekdays .weekday-btn').forEach(b => b.classList.toggle('active', activeDays.includes(b.dataset.day)));
  // Mensal day
  const mensalDay = dl.startsWith('freq:monthly:') ? dl.replace('freq:monthly:','') : '1';
  document.getElementById('editFreqMensalDay').value = mensalDay;
  // Anual date
  const anualDate = dl.startsWith('freq:yearly:') ? dl.replace('freq:yearly:','') : '';
  document.getElementById('editFreqAnualDate').value = anualDate;
  const anualBtn = document.getElementById('editFreqAnualBtn');
  anualBtn.textContent = anualDate ? formatCalDate(anualDate) : 'Selecionar data';
  anualBtn.classList.toggle('datepicker-btn-active', !!anualDate);
  document.getElementById('editFreqAnualClear').style.display = anualDate ? 'inline-flex' : 'none';

  panel.style.display = 'flex';
  document.getElementById('editTitleInput').focus();
  panel.onclick = e => { if (e.target === panel) closeEditPanel(); };
}

// Edit panel icon picker
document.getElementById('editIconBtn').addEventListener('click', function(e) {
  e.stopPropagation();
  openEmojiPicker(this, editingIcon || '🎯', ic => {
    editingIcon = ic;
    this.textContent = ic;
  });
});

// Auto-emoji no campo de edição de categoria
document.getElementById('editTitleInput').addEventListener('input', function() {
  const emoji = detectEmoji(this.value);
  if (emoji) {
    editingIcon = emoji;
    const suggest = document.getElementById('editEmojiSuggest');
    if (suggest) suggest.style.display = 'none';
    // Anima o ícone de preview na edição
    const flame = document.getElementById('detailFlame');
    if (flame) { flame.classList.remove('emoji-flash'); void flame.offsetWidth; flame.classList.add('emoji-flash'); }
  }
});

function closeEditPanel() {
  document.getElementById('editPanel').style.display = 'none';
}

document.getElementById('btnEditHeader').addEventListener('click', openEditPanel);
document.getElementById('btnCancelEdit').addEventListener('click', closeEditPanel);
document.getElementById('btnCancelEdit2').addEventListener('click', closeEditPanel);

// Edit panel freq buttons
document.querySelectorAll('#editFreqRow .detail-freq-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#editFreqRow .detail-freq-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const f = btn.dataset.freq;
    document.getElementById('editFreqSemanal').style.display = f === 'semanal' ? '' : 'none';
    document.getElementById('editFreqMensal').style.display  = f === 'mensal'  ? '' : 'none';
    document.getElementById('editFreqAnual').style.display   = f === 'anual'   ? '' : 'none';
  });
});
document.querySelectorAll('.edit-weekdays .weekday-btn').forEach(btn => btn.addEventListener('click', () => btn.classList.toggle('active')));
document.getElementById('editFreqAnualBtn').addEventListener('click', e => {
  e.stopPropagation();
  openCalendar('editFreqAnualDate','editFreqAnualBtn','editFreqAnualClear', () => {});
});
document.getElementById('editFreqAnualClear').addEventListener('click', e => {
  e.stopPropagation();
  clearCalDate('editFreqAnualDate','editFreqAnualBtn','editFreqAnualClear', null);
});

function getEditFreqDeadline() {
  const activeBtn = document.querySelector('#editFreqRow .detail-freq-btn.active');
  const freq = activeBtn ? activeBtn.dataset.freq : 'diario';
  if (freq === 'diario') return null;
  if (freq === 'semanal') {
    const days = [...document.querySelectorAll('.edit-weekdays .weekday-btn.active')].map(b => b.dataset.day).join(',');
    return days ? `freq:weekly:${days}` : 'freq:weekly:1,2,3,4,5';
  }
  if (freq === 'mensal') {
    return `freq:monthly:${document.getElementById('editFreqMensalDay').value || '1'}`;
  }
  if (freq === 'anual') {
    const d = document.getElementById('editFreqAnualDate').value;
    return d ? `freq:yearly:${d}` : null;
  }
  return null;
}

document.getElementById('btnSaveEdit').addEventListener('click', async () => {
  if (!currentDetailGoal) return;
  const title = document.getElementById('editTitleInput').value.trim();
  const why = document.getElementById('editWhyInput').value.trim();
  if (!title) { showToast('Nome não pode ser vazio', 'error'); return; }

  // Save custom icon to catMeta override per goal (store in goal object via custom field)
  const body = { title, why, duration: document.getElementById('editDuration').value || null, deadline: getEditFreqDeadline() };
  if (editingIcon) body.customIcon = editingIcon;

  const r = await fetch(`/api/goals/${currentDetailGoal.id}`, {
    method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body)
  });
  if (r.ok) {
    const updated = await r.json();
    currentDetailGoal = updated;
    const idx = goals.findIndex(g => g.id === updated.id);
    if (idx >= 0) { goals[idx] = updated; renderGoals(); }
    populateDetail(updated);
    closeEditPanel();
    showToast('✓ Atualizado!', 'success');
  } else { showToast('Erro ao salvar', 'error'); }
});

// ---- Edit subcategory ----
function openSubEditModal(goalId, subId) {
  const sub = currentDetailGoal?.subcategories?.find(s => s.id === subId);
  if (!sub) return;

  // Remove existing modal if any
  document.getElementById('subEditModal')?.remove();

  let selectedIcon = sub.icon;
  const catIcons = ICON_OPTIONS[currentDetailGoal.category] || ICON_OPTIONS.outro;
  const allIcons = [...new Set([...catIcons, ...ALL_ICONS])];

  const modal = document.createElement('div');
  modal.id = 'subEditModal';
  modal.className = 'sub-edit-modal-overlay';
  modal.innerHTML = `
    <div class="sub-edit-modal">
      <div class="sub-edit-header">
        <span>Editar subcategoria</span>
        <button class="btn-icon" id="btnCloseSubEdit">✕</button>
      </div>
      <div class="sub-edit-name-row">
        <button type="button" class="icon-pick-btn" id="subEditPreview" title="Escolher ícone">${sub.icon}</button>
        <input class="sub-edit-name-input" id="subEditName" type="text" value="${esc(sub.name)}" maxlength="40">
      </div>
      <div class="sub-edit-picker-label">Tempo por sessão</div>
      <select id="subEditDuration" class="duration-select" style="margin:0 0 16px">
        <option value="">Livre</option>
        <option value="15min" ${sub.duration==='15min'?'selected':''}>⏱️ 15 minutos</option>
        <option value="30min" ${sub.duration==='30min'?'selected':''}>⏱️ 30 minutos</option>
        <option value="45min" ${sub.duration==='45min'?'selected':''}>⏱️ 45 minutos</option>
        <option value="1h" ${sub.duration==='1h'?'selected':''}>⏱️ 1 hora</option>
        <option value="1h30" ${sub.duration==='1h30'?'selected':''}>⏱️ 1h30</option>
        <option value="2h" ${sub.duration==='2h'?'selected':''}>⏱️ 2 horas</option>
        <option value="3h+" ${sub.duration==='3h+'?'selected':''}>⏱️ 3 horas ou mais</option>
      </select>
      <div class="sub-edit-picker-label">🔁 Frequência</div>
      <div class="sub-edit-freq-row">
        ${['daily','weekly','monthly','once'].map(f => {
          const labels = {daily:'Diário',weekly:'Semanal',monthly:'Mensal',once:'Único'};
          const cur = sub.frequency || 'freq:daily';
          const isActive = cur === `freq:${f}` || (f==='daily' && !cur.startsWith('freq:weekly') && !cur.startsWith('freq:monthly') && cur !== 'freq:once' && cur !== 'freq:weekly' && cur !== 'freq:monthly');
          return `<button type="button" class="psd-freq-btn sub-edit-freq-btn ${isActive?'active':''}" data-freq="${f}">${labels[f]}</button>`;
        }).join('')}
      </div>
      <div id="subEditFreqWeekly" style="display:${(sub.frequency||'').startsWith('freq:weekly')?'':'none'}">
        <p class="sub-date-hint">Quais dias da semana?</p>
        <div class="weekday-btns sub-edit-weekdays">
          ${['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'].map((d,i) => {
            const activeDays = (sub.frequency||'').startsWith('freq:weekly:') ? sub.frequency.split(':')[2].split(',') : [];
            return `<button type="button" class="weekday-btn ${activeDays.includes(String(i))?'active':''}" data-day="${i}">${d}</button>`;
          }).join('')}
        </div>
      </div>
      <div id="subEditFreqMonthly" style="display:${(sub.frequency||'').startsWith('freq:monthly')?'':'none'}">
        <p class="sub-date-hint">Dia do mês:</p>
        <input type="number" id="subEditFreqMonthDay" class="freq-day-input" min="1" max="31" value="${(sub.frequency||'').startsWith('freq:monthly:')?(sub.frequency.split(':')[2]||'1'):'1'}">
      </div>
      <div class="sub-edit-picker-label">📅 Período de ativação</div>
      <button type="button" class="psd-range-btn ${sub.startDate||sub.deadline?'datepicker-btn-active':''}" id="subEditRangeBtn">
        ${sub.startDate && sub.deadline
          ? `📅 ${sub.startDate.split('-').reverse().join('/')} → ${sub.deadline.split('-').reverse().join('/')}`
          : sub.startDate ? `📅 Início: ${sub.startDate.split('-').reverse().join('/')}`
          : sub.deadline  ? `📅 Até: ${sub.deadline.split('-').reverse().join('/')}`
          : '📅 Selecionar período'}
      </button>
      <input type="hidden" id="subEditStart" value="${sub.startDate || ''}">
      <input type="hidden" id="subEditEnd" value="${sub.deadline || ''}">
      <p class="sub-date-hint">Deixe em branco para sempre ativo</p>
      <div class="sub-edit-actions">
        <button class="btn-sm-cancel" id="btnCancelSubEdit">Cancelar</button>
        <button class="btn-sm-save" id="btnSaveSubEdit">💪 Salvar</button>
      </div>
    </div>`;
  document.body.appendChild(modal);

  // Wire range calendar button in edit modal
  document.getElementById('subEditRangeBtn').addEventListener('click', function(e) {
    e.stopPropagation();
    const s = document.getElementById('subEditStart').value || null;
    const en = document.getElementById('subEditEnd').value   || null;
    openRangeCalendar(s, en, this, (s2, e2) => {
      document.getElementById('subEditStart').value = s2 || '';
      document.getElementById('subEditEnd').value   = e2 || '';
      if (s2 && e2) {
        this.textContent = `📅 ${formatCalDate(s2)} → ${formatCalDate(e2)}`;
        this.classList.add('datepicker-btn-active');
      } else if (s2) {
        this.textContent = `📅 Início: ${formatCalDate(s2)}`;
        this.classList.add('datepicker-btn-active');
      } else {
        this.textContent = '📅 Selecionar período';
        this.classList.remove('datepicker-btn-active');
      }
    });
  });

  // Wire frequência buttons in edit modal
  modal.querySelectorAll('.sub-edit-freq-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      modal.querySelectorAll('.sub-edit-freq-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const f = btn.dataset.freq;
      document.getElementById('subEditFreqWeekly').style.display  = f === 'weekly'  ? '' : 'none';
      document.getElementById('subEditFreqMonthly').style.display = f === 'monthly' ? '' : 'none';
    });
  });
  modal.querySelectorAll('.sub-edit-weekdays .weekday-btn').forEach(btn => {
    btn.addEventListener('click', () => btn.classList.toggle('active'));
  });

  function getSubEditFrequency() {
    const activeFreqBtn = modal.querySelector('.sub-edit-freq-btn.active');
    const freq = activeFreqBtn ? activeFreqBtn.dataset.freq : 'daily';
    if (freq === 'daily') return 'freq:daily';
    if (freq === 'weekly') {
      const days = [...modal.querySelectorAll('.sub-edit-weekdays .weekday-btn.active')].map(b => b.dataset.day).join(',');
      return days ? `freq:weekly:${days}` : 'freq:weekly:1,2,3,4,5';
    }
    if (freq === 'monthly') {
      const day = document.getElementById('subEditFreqMonthDay').value || '1';
      return `freq:monthly:${day}`;
    }
    return 'freq:daily';
  }

  // Wire icon picker on the preview button
  document.getElementById('subEditPreview').addEventListener('click', function(e) {
    e.stopPropagation();
    openEmojiPicker(this, selectedIcon, ic => {
      selectedIcon = ic;
      this.textContent = ic;
    });
  });

  const close = () => modal.remove();
  document.getElementById('btnCloseSubEdit').addEventListener('click', close);
  document.getElementById('btnCancelSubEdit').addEventListener('click', close);
  modal.addEventListener('click', e => { if (e.target === modal) close(); });

  // Auto-emoji ao digitar o nome
  document.getElementById('subEditName').addEventListener('input', function() {
    const emoji = detectEmoji(this.value);
    if (emoji) {
      selectedIcon = emoji;
      const preview = document.getElementById('subEditPreview');
      if (preview) { preview.textContent = emoji; preview.classList.remove('emoji-flash'); void preview.offsetWidth; preview.classList.add('emoji-flash'); }
    }
  });

  document.getElementById('btnSaveSubEdit').addEventListener('click', async () => {
    const name = document.getElementById('subEditName').value.trim();
    if (!name) { showToast('Nome não pode ser vazio', 'error'); return; }
    const r = await fetch(`/api/goals/${goalId}/subcategories/${subId}`, {
      method: 'PUT', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name, icon: selectedIcon,
        duration: document.getElementById('subEditDuration').value || null,
        frequency: getSubEditFrequency(),
        startDate: document.getElementById('subEditStart').value || null,
        deadline: document.getElementById('subEditEnd').value || null
      })
    });
    if (r.ok) {
      sub.name = name; sub.icon = selectedIcon;
      const gr = await fetch(`/api/goals/${goalId}`);
      const goal = await gr.json();
      currentDetailGoal = goal;
      const idx = goals.findIndex(g => g.id === goalId);
      if (idx >= 0) { goals[idx] = goal; renderGoals(); }
      renderSubs(goal);
      close();
      showToast('✓ Subcategoria atualizada!', 'success');
    } else { showToast('Erro ao salvar', 'error'); }
  });
}

async function editSub(goalId, subId) {
  openSubEditModal(goalId, subId);
}

// ---- Add sub modal ----
function resetAddSubForm() {
  document.getElementById('addSubModal').style.display = 'none';
  document.getElementById('subName').value = '';
  document.getElementById('subDuration').value = '';
  document.getElementById('addSubFreqWeekly').style.display = 'none';
  document.getElementById('addSubFreqMonthly').style.display = 'none';
  document.querySelectorAll('#addSubFreqRow .sub-edit-freq-btn').forEach((b,i) => b.classList.toggle('active', i===0));
  document.querySelectorAll('.add-sub-weekdays .weekday-btn').forEach(b => b.classList.remove('active'));
  const dl = document.getElementById('addSubDeadline'); if (dl) dl.value = '';
  const dlS = document.getElementById('addSubStart'); if (dlS) dlS.value = '';
  const rb = document.getElementById('addSubRangeBtn'); if (rb) { rb.textContent = '📅 Selecionar período'; rb.classList.remove('datepicker-btn-active'); }
  _toggleFreqForDeadline(false);
  _subIconVal = '📒';
  const btn = document.getElementById('subIconBtn');
  if (btn) btn.textContent = '📒';
}

function getAddSubFrequency() {
  const activeBtn = document.querySelector('#addSubFreqRow .sub-edit-freq-btn.active');
  const freq = activeBtn ? activeBtn.dataset.freq : 'daily';
  if (freq === 'weekly') {
    const days = [...document.querySelectorAll('.add-sub-weekdays .weekday-btn.active')].map(b => b.dataset.day).join(',');
    return days ? `freq:weekly:${days}` : 'freq:weekly';
  }
  if (freq === 'monthly') {
    const day = document.getElementById('addSubFreqMonthDay').value || '1';
    return `freq:monthly:${day}`;
  }
  return `freq:${freq}`;
}

document.getElementById('btnAddSub').addEventListener('click', () => {
  const m = document.getElementById('addSubModal');
  document.body.appendChild(m);
  m.style.display = 'flex';
  document.getElementById('subName').focus();
  _attachWeekdayBtns(m);
  _attachAddSubFreqBtns(m);
  // Range picker — conecta botão
  const rangeBtn = document.getElementById('addSubRangeBtn');
  if (rangeBtn) {
    const rb = rangeBtn.cloneNode(true); rangeBtn.parentNode.replaceChild(rb, rangeBtn);
    rb.addEventListener('click', function(e) {
      e.stopPropagation();
      const s = document.getElementById('addSubStart').value || null;
      const en = document.getElementById('addSubDeadline').value || null;
      openRangeCalendar(s, en, this, (s2, e2) => {
        document.getElementById('addSubStart').value = s2 || '';
        document.getElementById('addSubDeadline').value = e2 || '';
        if (s2 && e2) {
          rb.textContent = `📅 ${formatCalDate(s2)} → ${formatCalDate(e2)}`;
          rb.classList.add('datepicker-btn-active');
        } else {
          rb.textContent = '📅 Selecionar período';
          rb.classList.remove('datepicker-btn-active');
        }
        _toggleFreqForDeadline(!!(s2 || e2));
      });
    });
  }
});

function _toggleFreqForDeadline(hasDeadline) {
  document.querySelectorAll('#addSubFreqRow .sub-edit-freq-btn').forEach(btn => {
    const f = btn.dataset.freq;
    if (f === 'weekly' || f === 'monthly') {
      btn.style.display = hasDeadline ? 'none' : '';
      if (hasDeadline && btn.classList.contains('active')) {
        btn.classList.remove('active');
        const daily = document.querySelector('#addSubFreqRow .sub-edit-freq-btn[data-freq="daily"]');
        if (daily) daily.classList.add('active');
        document.getElementById('addSubFreqWeekly').style.display = 'none';
        document.getElementById('addSubFreqMonthly').style.display = 'none';
      }
    }
  });
}

function _attachWeekdayBtns(root) {
  root.querySelectorAll('.weekday-btn').forEach(btn => {
    // remove listener antigo para não duplicar
    const clone = btn.cloneNode(true);
    btn.parentNode.replaceChild(clone, btn);
  });
  root.querySelectorAll('.weekday-btn').forEach(btn => {
    let _touched = false;
    btn.addEventListener('touchstart', e => {
      e.preventDefault();
      e.stopPropagation();
      _touched = true;
      btn.classList.toggle('active');
    }, { passive: false });
    btn.addEventListener('click', () => {
      if (_touched) { _touched = false; return; }
      btn.classList.toggle('active');
    });
  });
}

document.getElementById('addSubModal').addEventListener('click', e => {
  if (e.target === document.getElementById('addSubModal')) resetAddSubForm();
});

// Frequency buttons in add form — delegated via touchstart so funciona no iOS após mover para body
function _attachAddSubFreqBtns(root) {
  root.querySelectorAll('#addSubFreqRow .sub-edit-freq-btn').forEach(btn => {
    const clone = btn.cloneNode(true);
    btn.parentNode.replaceChild(clone, btn);
  });
  root.querySelectorAll('#addSubFreqRow .sub-edit-freq-btn').forEach(btn => {
    let _touched = false;
    const handler = () => {
      root.querySelectorAll('#addSubFreqRow .sub-edit-freq-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      root.querySelector('#addSubFreqWeekly').style.display = btn.dataset.freq === 'weekly' ? 'block' : 'none';
      root.querySelector('#addSubFreqMonthly').style.display = btn.dataset.freq === 'monthly' ? 'block' : 'none';
    };
    btn.addEventListener('touchstart', e => { e.preventDefault(); _touched = true; handler(); }, { passive: false });
    btn.addEventListener('click', () => { if (_touched) { _touched = false; return; } handler(); });
  });
}


document.getElementById('btnCancelSub').addEventListener('click', resetAddSubForm);
document.getElementById('btnCancelSub2').addEventListener('click', resetAddSubForm);

document.getElementById('btnSaveSub').addEventListener('click', async () => {
  const name = document.getElementById('subName').value.trim();
  const icon = document.getElementById('subIcon').value;
  if (!name || !currentDetailGoal) return;
  const duration = document.getElementById('subDuration').value;
  const frequency = getAddSubFrequency();
  const r = await fetch(`/api/goals/${currentDetailGoal.id}/subcategories`, {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ name, icon, duration: duration || null, frequency, startDate: document.getElementById('addSubStart')?.value || null, deadline: document.getElementById('addSubDeadline')?.value || null })
  });
  const sub = await r.json();
  if (r.ok) {
    const gr = await fetch(`/api/goals/${currentDetailGoal.id}`);
    const goal = await gr.json();
    currentDetailGoal = goal;
    const idx = goals.findIndex(g => g.id === currentDetailGoal.id);
    if (idx >= 0) { goals[idx] = goal; renderGoals(); }
    renderSubs(goal);
    resetAddSubForm();
    showToast(`${icon} "${name}" adicionado!`, 'fire');
  } else { showToast(sub.error, 'error'); }
});
document.getElementById('subName').addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('btnSaveSub').click(); });

// ---- Main check-in in detail ----
document.getElementById('btnMainCheckin').addEventListener('click', async () => {
  if (!currentDetailGoal) return;
  const r = await fetch(`/api/goals/${currentDetailGoal.id}/checkin`, { method:'POST' });
  const d = await r.json();
  if (r.ok) {
    const gr = await fetch(`/api/goals/${currentDetailGoal.id}`);
    const goal = await gr.json();
    currentDetailGoal = goal;
    const idx = goals.findIndex(g => g.id === goal.id);
    if (idx >= 0) { goals[idx] = goal; renderGoals(); }
    populateDetail(goal);
    loadStats();
    const rate2 = completionRate(goal.checkIns, 30);
    showCelebration(d.streak, false, currentDetailGoal.id, today(), { title: goal.title, why: goal.why, streak: d.streak, rate30: rate2, longestStreak: d.longestStreak });
    if (d.newBadges?.length) setTimeout(() => showBadge(d.newBadges[0]), 1000);
  } else { showToast(d.error, 'error'); }
});

// ---- Close detail ----
document.getElementById('btnCloseDetail').addEventListener('click', () => { document.getElementById('detailOverlay').classList.remove('active'); });
document.getElementById('detailOverlay').addEventListener('click', e => { if (e.target === e.currentTarget) document.getElementById('detailOverlay').classList.remove('active'); });
document.getElementById('btnShareGoal').addEventListener('click', () => { if (currentDetailGoal) shareGoal(currentDetailGoal); });

// ---- Create modal state ----
let createSelectedIcon = null;
let pendingSubs = []; // [{name, icon, duration}]

function initCreateModal() {
  createSelectedIcon = null;
  pendingSubs = [];
  _pendingSubIcon = '📒';
  _goalEmojiCurrent = null;
  document.getElementById('pendingSubsList').innerHTML = '';
  document.getElementById('pendingSubName').value = '';
  document.getElementById('pendingSubStart').value = '';
  document.getElementById('pendingSubEnd').value = '';
  const rangeBtn = document.getElementById('pendingSubRangeBtn');
  if (rangeBtn) { rangeBtn.textContent = '📅 Selecionar período'; rangeBtn.classList.remove('datepicker-btn-active'); }
  const psBtn = document.getElementById('pendingSubIconBtn');
  if (psBtn) psBtn.textContent = '📒';
  const suggest = document.getElementById('goalEmojiSuggest');
  if (suggest) suggest.style.display = 'none';
  refreshCreateIconGrid(null);
}

function refreshCreateIconGrid(cat) {
  const catIcons = cat ? (ICON_OPTIONS[cat] || ICON_OPTIONS.outro) : ALL_ICONS.slice(0, 50);
  const allForCat = cat ? [...new Set([...catIcons, ...ALL_ICONS])] : ALL_ICONS;
  const preview = document.getElementById('createIconPreview');
  if (!createSelectedIcon) {
    createSelectedIcon = catIcons[0] || '🎯';
    if (preview) preview.textContent = createSelectedIcon;
  }
  buildIconPicker(
    document.getElementById('createIconGrid'),
    createSelectedIcon,
    allForCat.slice(0, 80),
    ic => { createSelectedIcon = ic; if (preview) preview.textContent = ic; }
  );
}

function renderPendingSubs() {
  const list = document.getElementById('pendingSubsList');
  if (!list) return;
  list.innerHTML = pendingSubs.map((s, i) => `
    <div class="pending-sub-chip">
      <span>${s.icon}</span>
      <span>${esc(s.name)}</span>
      ${s.duration ? `<span class="pending-sub-dur">⏱️${s.duration}</span>` : ''}
      <button type="button" class="pending-sub-remove" data-idx="${i}">✕</button>
    </div>`).join('');
  list.querySelectorAll('.pending-sub-remove').forEach(b =>
    b.addEventListener('click', () => { pendingSubs.splice(+b.dataset.idx, 1); renderPendingSubs(); })
  );
}

// Category change ↑ update icon grid (radios removidos, mantido para compat)
document.querySelectorAll('input[name="category"]').forEach(radio => {
  radio.addEventListener('change', () => {
    if (radio.checked) {
      createSelectedIcon = null;
      refreshCreateIconGrid('outro');
    }
  });
});

// ---- Smart emoji detection ----
const EMOJI_RULES = [
  { e:'🏋️', k:['academia','gym','musculação','musculacao','supino','agachamento','deadlift','peso','halter','anilha','hipertrofia','peito','costas','ombro','bíceps','biceps','tríceps','triceps','perna','glúteo','gluteo','abdômen','abdomen','abs','treino a','treino b','treino c'] },
  { e:'🏃', k:['corrida','correr','run','cardio','aeróbico','aerobico','sprint','maratona','trotando'] },
  { e:'🚗', k:['ciclismo','bike','bicicleta','pedal','cycling'] },
  { e:'🧘', k:['yoga','meditação','meditacao','meditar','pilates','alongamento','flexibilidade','respiração'] },
  { e:'🏊', k:['natação','natacao','nadar','piscina','nado'] },
  { e:'⚔️', k:['futebol','soccer','campo','chute','gol'] },
  { e:'🏆', k:['basquete','basketball','cesta'] },
  { e:'🏊', k:['boxe','luta','mma','jiu','muay','marcial'] },
  { e:'💫', k:['dieta','alimentação','alimentacao','nutrição','nutricao','comer','comida','proteína','proteina','caloria','jejum'] },
  { e:'💪', k:['água','agua','hidratação','hidratacao','beber'] },
  { e:'😴', k:['sono','dormir','descanso','sleep'] },
  { e:'💪', k:['suplemento','creatina','vitamina','whey','remédio','remedios'] },
  { e:'🔥', k:['matemática','matematica','cálculo','calculo','álgebra','algebra','geometria','estatística','estatistica','trigonometria'] },
  { e:'🍽', k:['física','fisica','química','quimica','biologia','ciências','ciencias','laboratório','laboratorio'] },
  { e:'🌿', k:['inglês','ingles','espanhol','francês','frances','idioma','língua','lingua','alemão','alemao','japonês','japones','coreano'] },
  { e:'💪', k:['programação','programacao','código','codigo','dev','javascript','python','react','typescript','backend','frontend','software','computação','computacao'] },
  { e:'📖', k:['leitura','livro','ler','lendo','páginas','paginas','capítulo','capitulo'] },
  { e:'🎞', k:['faculdade','universidade','estudar','estudos','vestibular','enem','concurso','prova','tcc','mestrado','doutorado'] },
  { e:'🔥', k:['redação','redacao','dissertação','dissertacao','resumo','anotação','anotacao','nota','escrever','escrita'] },
  { e:'🎯', k:['música','musica','violão','violao','guitarra','piano','canto','cantar','instrumento','baixo','bateria','teclado'] },
  { e:'🎯', k:['desenho','desenhar','arte','pintura','pintar','criatividade','design','ilustração','ilustracao'] },
  { e:'🚀', k:['carreira','trabalho','emprego','profissional','startup','projeto','produto','lançamento','lancamento'] },
  { e:'💪', k:['dinheiro','finanças','financas','investimento','poupança','poupanca','economizar','renda','salário','salario','ações','acoes'] },
  { e:'💪', k:['negócio','negocio','empresa','empreendedorismo','cliente','vendas','reunião','reuniao'] },
  { e:'📗', k:['organização','organizacao','agenda','planejamento','rotina','hábito','habito','disciplina'] },
  { e:'🍽', k:['psicologia','terapia','mental','autoconhecimento','mindset','foco','concentração','concentracao'] },
  { e:'🎯', k:['meta','objetivo','goal','missão','missao','propósito','proposito'] },
  { e:'🛤', k:['carro','cnh','habilitação','habilitacao','autoescola','dirigir','direção','direcao','veículo','veiculo','moto','motocicleta','pilotagem'] },
  { e:'🍽', k:['cozinhar','culinária','culinaria','receita','gastronomia','café da manha','cafe da manha','café','lanche','jantar','almoço','almoco'] },
  { e:'🍽', k:['casa','apartamento','organizar casa','limpeza','faxina','decoração','decoracao','reforma'] },
  { e:'🍽', k:['limpar','limpeza','organização da casa','arrumação','arrumacao','faxina'] },
  { e:'🏋', k:['pet','cachorro','gato','animal','veterinário','veterinario','passear cachorro'] },
  { e:'🌿', k:['natureza','planta','horta','jardim','sustentabilidade','ecologia'] },
  { e:'🍽', k:['skincare','pele','estética','estetica','beleza','cabelo','cuidado pessoal'] },
  { e:'✍️', k:['viagem','viajar','passaporte','mochilão','mochilao','turismo'] },
  { e:'🏃', k:['esporte','atividade fisica','atividade física','movimento','saúde','saude'] },
  { e:'📯', k:['religião','religiao','espiritualidade','oração','oracao','biblia','fé','fe','crença','crenca'] },
  { e:'💪', k:['social','amigos','família','familia','relacionamento','networking','comunicação','comunicacao'] },
];

function detectEmoji(text) {
  if (!text) return null;
  const norm = text.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g,'');
  for (const rule of EMOJI_RULES) {
    if (rule.k.some(k => norm.includes(k.normalize('NFD').replace(/[̀-ͯ]/g,'')))) return rule.e;
  }
  return null;
}

// ---- Auto-emoji: campo "Outro" da categoria ----
let _goalEmojiCurrent = null;
function applyEmojiSuggest(text) {
  const emoji = detectEmoji(text);
  const suggest = document.getElementById('goalEmojiSuggest');
  if (!suggest) return;
  if (emoji) {
    _goalEmojiCurrent = emoji;
    createSelectedIcon = emoji;
    suggest.textContent = emoji;
    suggest.style.display = 'flex';
  } else {
    suggest.style.display = 'none';
    _goalEmojiCurrent = null;
    createSelectedIcon = null;
  }
}
// Auto-emoji pelo título da meta
document.getElementById('goalTitle').addEventListener('input', function() {
  document.getElementById('categoryInput').value = this.value;
  document.getElementById('outroCustomInput').value = this.value;
  const emoji = detectEmoji(this.value);
  if (emoji) {
    createSelectedIcon = emoji;
    const suggest = document.getElementById('goalEmojiSuggest');
    if (suggest) suggest.style.display = 'none';
    const btn = document.getElementById('goalIconPreviewBtn');
    if (btn) { btn.textContent = emoji; btn.classList.remove('emoji-flash'); void btn.offsetWidth; btn.classList.add('emoji-flash'); }
  }
});

// ---- Auto-emoji: sub name (detail modal) ----
let _subIconVal = '📒';
document.getElementById('subName').addEventListener('input', function() {
  const emoji = detectEmoji(this.value);
  if (emoji) {
    _subIconVal = emoji;
    document.getElementById('subIcon').value = emoji;
    const btn = document.getElementById('subIconBtn');
    if (btn) { btn.textContent = emoji; btn.classList.remove('emoji-flash'); void btn.offsetWidth; btn.classList.add('emoji-flash'); }
  }
});

// ---- Icon picker wiring ----
// Goal icon (create modal)
document.getElementById('goalIconPreviewBtn').addEventListener('click', function(e) {
  e.stopPropagation();
  openEmojiPicker(this, createSelectedIcon || '🎯', ic => {
    createSelectedIcon = ic;
    this.textContent = ic;
  });
});

// Sub icon (detail panel - add sub form)
document.getElementById('subIconBtn').addEventListener('click', function(e) {
  e.stopPropagation();
  openEmojiPicker(this, _subIconVal || '📌', ic => {
    _subIconVal = ic;
    document.getElementById('subIcon').value = ic;
    this.textContent = ic;
  });
});

// ---- Range picker para período de subcategoria (criação) ----
document.getElementById('pendingSubRangeBtn')?.addEventListener('click', function(e) {
  e.stopPropagation();
  const startVal = document.getElementById('pendingSubStart').value || null;
  const endVal   = document.getElementById('pendingSubEnd').value   || null;
  openRangeCalendar(startVal, endVal, this, (s, e_) => {
    document.getElementById('pendingSubStart').value = s || '';
    document.getElementById('pendingSubEnd').value   = e_ || '';
    if (s && e_) {
      this.textContent = `📅 ${formatCalDate(s)} → ${formatCalDate(e_)}`;
      this.classList.add('datepicker-btn-active');
    } else {
      this.textContent = '📅 Selecionar período';
      this.classList.remove('datepicker-btn-active');
    }
  });
});

// ---- Frequência de subcategoria (bloco pending-sub-dates) ----
let _pendingSubFreq = 'daily';
(function initPsdFreq() {
  const container = document.querySelector('.pending-sub-dates');
  if (!container) return;
  container.querySelectorAll('.psd-freq-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      container.querySelectorAll('.psd-freq-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      _pendingSubFreq = btn.dataset.freq;
          document.getElementById('psdFreqWeekly')?.style && (document.getElementById('psdFreqWeekly').style.display  = _pendingSubFreq === 'weekly'  ? '' : 'none');
      document.getElementById('psdFreqMonthly')?.style && (document.getElementById('psdFreqMonthly').style.display = _pendingSubFreq === 'monthly' ? '' : 'none');
    });
  });
  container.querySelectorAll('.psd-weekdays .weekday-btn').forEach(btn => {
    btn.addEventListener('click', () => btn.classList.toggle('active'));
  });
})();

function getPsdFrequency() {
  const freq = _pendingSubFreq;
  if (freq === 'daily') return 'freq:daily';
  if (freq === 'weekly') {
    const days = [...document.querySelectorAll('.psd-weekdays .weekday-btn.active')].map(b => b.dataset.day).join(',');
    return days ? `freq:weekly:${days}` : 'freq:weekly:1,2,3,4,5';
  }
  if (freq === 'monthly') {
    const day = document.getElementById('psdFreqMonthDay').value || '1';
    return `freq:monthly:${day}`;
  }
  return 'freq:daily';
}

function resetPsdFreq() {
  _pendingSubFreq = 'daily';
  const container = document.querySelector('.pending-sub-dates');
  if (container) container.querySelectorAll('.psd-freq-btn').forEach(b => b.classList.remove('active'));
  const dailyBtn = container ? container.querySelector('.psd-freq-btn[data-freq="daily"]') : null;
  if (dailyBtn) dailyBtn.classList.add('active');
  const _fw = document.getElementById('psdFreqWeekly'); if (_fw) _fw.style.display = 'none';
  const _fm = document.getElementById('psdFreqMonthly'); if (_fm) _fm.style.display = 'none';
  document.querySelectorAll('.psd-weekdays .weekday-btn').forEach(b => b.classList.remove('active'));
}

// Pending sub icon (create modal)
document.getElementById('pendingSubIconBtn').addEventListener('click', function(e) {
  e.stopPropagation();
  openEmojiPicker(this, _pendingSubIcon || '📒', ic => {
    _pendingSubIcon = ic;
    this.textContent = ic;
  });
});

// ---- Auto-emoji: pending sub name (create modal) ----
let _pendingSubIcon = '📒';
document.getElementById('pendingSubName').addEventListener('input', function() {
  const emoji = detectEmoji(this.value);
  if (emoji) {
    _pendingSubIcon = emoji;
    const btn = document.getElementById('pendingSubIconBtn');
    if (btn) { btn.textContent = emoji; btn.classList.remove('emoji-flash'); void btn.offsetWidth; btn.classList.add('emoji-flash'); }
  }
});

// Add pending sub
document.getElementById('btnAddPendingSub').addEventListener('click', () => {
  const name = document.getElementById('pendingSubName').value.trim();
  if (!name) return;
  const startDate = document.getElementById('pendingSubStart').value || null;
  const deadline  = document.getElementById('pendingSubEnd').value   || null;
  const frequency = getPsdFrequency();
  pendingSubs.push({ name, icon: _pendingSubIcon || '📒', duration: null, startDate, deadline, frequency });
  document.getElementById('pendingSubName').value = '';
  document.getElementById('pendingSubStart').value = '';
  document.getElementById('pendingSubEnd').value = '';
  resetPsdFreq();
  _pendingSubIcon = '📒';
  const btn = document.getElementById('pendingSubIconBtn');
  if (btn) btn.textContent = '📒';
  renderPendingSubs();
});
document.getElementById('pendingSubName').addEventListener('keydown', e => {
  if (e.key === 'Enter') { e.preventDefault(); document.getElementById('btnAddPendingSub').click(); }
});

// ---- Add goal ----
// ---- Frequência ----
(function initFreq() {
  document.querySelectorAll('.freq-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.freq-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const freq = btn.dataset.freq;
      document.getElementById('goalFrequency').value = freq;
      document.getElementById('freqWeekly').style.display  = freq === 'weekly'  ? '' : 'none';
      document.getElementById('freqMonthly').style.display = freq === 'monthly' ? '' : 'none';
      document.getElementById('freqOnce').style.display    = freq === 'once'    ? '' : 'none';
    });
  });
  document.querySelectorAll('.weekday-btn').forEach(btn => {
    btn.addEventListener('click', () => btn.classList.toggle('active'));
  });
})();

function getFrequencyDeadline() {
  const freq = document.getElementById('goalFrequency').value;
  if (freq === 'daily')   return 'freq:daily';
  if (freq === 'weekly') {
    const days = [...document.querySelectorAll('.weekday-btn.active')].map(b => b.dataset.day).join(',');
    return `freq:weekly:${days || '1,2,3,4,5'}`;
  }
  if (freq === 'monthly') {
    const day = document.getElementById('freqMonthDay').value || '1';
    return `freq:monthly:${day}`;
  }
  if (freq === 'once') return document.getElementById('goalDeadline').value || null;
  return 'freq:daily';
}

function freqLabel(deadline) {
  if (!deadline) return '';
  if (deadline === 'freq:daily') return '🔁 Diário';
  if (deadline === 'freq:once') return '1️⃣ Único';
  if (deadline.startsWith('freq:weekly')) {
    const dayNames = ['Dom','Seg','Ter','Qua','Qui','Sex','Sáb'];
    const dayPart = deadline.replace('freq:weekly:','').replace('freq:weekly','');
    const days = dayPart ? dayPart.split(',').map(d => dayNames[+d]).join(', ') : 'Seg, Ter, Qua, Qui, Sex';
    return `🔁 Semanal: ${days}`;
  }
  if (deadline.startsWith('freq:monthly:')) return `🔁 Mensal: dia ${deadline.replace('freq:monthly:','')}`;
  if (deadline.startsWith('freq:yearly:')) return `🔁 Anual: ${formatCalDate(deadline.replace('freq:yearly:',''))}`;
  return `📅 ${deadline}`;
}

document.getElementById('goalForm').addEventListener('submit', async e => {
  e.preventDefault();
  const title = document.getElementById('goalTitle').value.trim();
  const why = document.getElementById('goalWhy').value.trim();
  const deadline = getFrequencyDeadline();
  const category = 'outro';
  const customCategory = title;

  const duration = document.getElementById('goalDuration').value;
  const r = await fetch('/api/goals', {
    method:'POST', headers:{'Content-Type':'application/json'},
    body: JSON.stringify({ title, category, customCategory, why, deadline, duration: duration || null, customIcon: createSelectedIcon || null })
  });
  const goal = await r.json();
  if (!r.ok) { showToast(goal.error, 'error'); return; }

  // Create pending subcategories
  for (const s of pendingSubs) {
    await fetch(`/api/goals/${goal.id}/subcategories`, {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ name: s.name, icon: s.icon, duration: s.duration || null, startDate: s.startDate || null, deadline: s.deadline || null, frequency: s.frequency || 'freq:daily' })
    });
  }

  // Reload fresh goal data
  const fresh = await (await fetch(`/api/goals/${goal.id}`)).json();
  goals.push(fresh);
  renderGoals(); loadStats(); closeModal();
  showToast('🔥 Meta criada!', 'fire');
});

// ---- Delete goal ----
function confirmDelete(id, title, streak) {
  deleteTargetId = id;
  document.getElementById('deleteGoalName').textContent = title;
  document.getElementById('deleteStreakInfo').innerHTML = streak > 0 ? `Você perderá um streak de <strong style="color:var(--flame2)">${streak} dias</strong>.` : 'Essa ação não pode ser desfeita.';
  document.getElementById('deleteOverlay').classList.add('active');
}
document.getElementById('btnConfirmDelete').addEventListener('click', async () => {
  if (!deleteTargetId) return;
  await fetch(`/api/goals/${deleteTargetId}`, { method:'DELETE' });
  goals = goals.filter(g => g.id !== deleteTargetId);
  renderGoals(); loadStats();
  document.getElementById('deleteOverlay').classList.remove('active');
  showToast('Meta removida.', 'error');
  deleteTargetId = null;
});
document.getElementById('btnCancelDelete').addEventListener('click', () => { document.getElementById('deleteOverlay').classList.remove('active'); deleteTargetId = null; });

// ---- Modal ----
function openModal() {
  document.getElementById('modalOverlay').classList.add('active');
  initCreateModal();
}
function closeModal() {
  document.getElementById('modalOverlay').classList.remove('active');
  document.getElementById('goalForm').reset();
  document.getElementById('categoryInput').value = '';
  document.getElementById('outroCustomInput').value = '';
  clearCalDate('goalDeadline','goalDeadlineBtn','goalDeadlineClear',null);
  // Reset frequência para Diário
  document.querySelectorAll('.freq-btn').forEach(b => b.classList.remove('active'));
  const dailyBtn = document.querySelector('.freq-btn[data-freq="daily"]');
  if (dailyBtn) dailyBtn.classList.add('active');
  document.getElementById('goalFrequency').value = 'daily';
  document.getElementById('freqWeekly').style.display = 'none';
  document.getElementById('freqMonthly').style.display = 'none';
  document.getElementById('freqOnce').style.display = 'none';
  document.querySelectorAll('.weekday-btn').forEach(b => b.classList.remove('active'));
  initCreateModal();
}
document.getElementById('btnAdd').addEventListener('click', openModal);
document.getElementById('btnAddEmpty').addEventListener('click', openModal);
document.getElementById('btnOfensivaGlobal').addEventListener('click', () => openOfensivaModal());
SoundFX.enabled = true;
document.getElementById('btnCloseModal').addEventListener('click', closeModal);
document.getElementById('btnCancelModal').addEventListener('click', closeModal);
document.getElementById('modalOverlay').addEventListener('click', e => { if (e.target === e.currentTarget) closeModal(); });

// ---- Chat ----
function openChat() {
  isChatOpen = true;
  const panel = document.getElementById('chatPanel');
  const nav = document.querySelector('.bottom-nav');
  panel.classList.add('open');
  document.getElementById('chatOverlay').classList.add('active');
  if (window.innerWidth < 768) {
    nav.style.display = 'none';
    panel.style.bottom = '0';
    panel.style.zIndex = '400';
  }
  Mascot.excited();
}
function closeChat() {
  isChatOpen = false;
  const panel = document.getElementById('chatPanel');
  const nav = document.querySelector('.bottom-nav');
  panel.classList.remove('open');
  document.getElementById('chatOverlay').classList.remove('active');
  nav.style.display = '';
  panel.style.bottom = '';
  panel.style.zIndex = '';
}
document.getElementById('fabChat').addEventListener('click', openChat);
document.getElementById('btnCloseChat').addEventListener('click', closeChat);
document.getElementById('chatOverlay').addEventListener('click', closeChat);

async function sendMessage(message, mode = 'normal') {
  if (!message.trim()) return;

  // Cancela qualquer request anterior em andamento
  if (_chatAbort) { _chatAbort.abort(); _chatAbort = null; }
  isSending = true;
  document.getElementById('btnSend').disabled = true;
  if (!isChatOpen) openChat();

  if (mode === 'quit') Mascot.angry();
  else Mascot.thinking();

  const msgs = document.getElementById('chatMessages');
  const userDiv = document.createElement('div');
  userDiv.className = 'msg user';
  userDiv.innerHTML = `<div class="msg-bubble">${esc(message)}</div>`;
  msgs.appendChild(userDiv);
  const typingDiv = document.createElement('div');
  typingDiv.className = 'msg assistant';
  typingDiv.innerHTML = `<div class="msg-bubble"><div class="typing-indicator"><div class="typing-dot"></div><div class="typing-dot"></div><div class="typing-dot"></div></div></div>`;
  msgs.appendChild(typingDiv);
  msgs.scrollTop = msgs.scrollHeight;

  const controller = new AbortController();
  _chatAbort = controller;

  try {
    const res = await fetch('/api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, mode, checkSummary: getCheckSummary() }),
      signal: controller.signal
    });
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let full = '';
    let started = false;
    typingDiv.innerHTML = `<div class="msg-bubble"></div>`;
    const bubble = typingDiv.querySelector('.msg-bubble');
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        try {
          const d = JSON.parse(line.slice(6));
          if (d.text) {
            if (!started) { started = true; Mascot.speaking(); }
            full += d.text;
            bubble.innerHTML = formatMsg(full);
            msgs.scrollTop = msgs.scrollHeight;
          }
          if (d.error) { bubble.innerHTML = `<em style="color:var(--danger)">Erro: ${esc(d.error)}</em>`; }
        } catch (e) {}
      }
    }
  } catch (e) {
    if (e.name !== 'AbortError') {
      typingDiv.querySelector('.msg-bubble').innerHTML = `<em style="color:var(--danger)">Erro de conexão.</em>`;
    } else {
      typingDiv.remove(); // remove o bubble se foi cancelado
    }
  } finally {
    if (_chatAbort === controller) _chatAbort = null;
    Mascot.idle();
    isSending = false;
    document.getElementById('btnSend').disabled = false;
  }
}

function formatMsg(text) { return esc(text).replace(/\*\*(.*?)\*\*/g,'<strong>$1</strong>').replace(/\n/g,'<br>'); }

document.getElementById('btnSend').addEventListener('click', () => {
  const inp = document.getElementById('chatInput');
  const msg = inp.value.trim();
  if (msg) { sendMessage(msg); inp.value = ''; inp.style.height='auto'; }
});
document.getElementById('chatInput').addEventListener('keydown', e => {
  if (e.key==='Enter' && !e.shiftKey) { e.preventDefault(); document.getElementById('btnSend').click(); }
});
document.getElementById('chatInput').addEventListener('input', function() { this.style.height='auto'; this.style.height=Math.min(this.scrollHeight,120)+'px'; });
document.getElementById('btnQuit').addEventListener('click', () => { openChat(); setTimeout(() => sendMessage('Estou pensando em desistir das minhas metas.', 'quit'), 300); });
document.getElementById('btnFutureSelf').addEventListener('click', () => sendMessage('Como será minha vida daqui a 1 ano se mantiver consistência com todas as metas?', 'future'));
document.getElementById('btnClearChat').addEventListener('click', async () => {
  await fetch('/api/chat/clear', {method:'POST'});
  document.getElementById('chatMessages').innerHTML = `<div class="chat-welcome"><p>Conversa reiniciada. 🔥</p></div>`;
  showToast('Conversa limpa', 'success');
});

// ---- Celebration ----
const FALLBACK_PHRASES = [
  'Você não parou. Isso tem um preço — e você pagou.',
  'Consistência é a arma mais rara. Hoje você usou ela.',
  'Outros desistiram hoje. Você não. Isso te separa.',
  'Cada check-in é uma promessa cumprida com você mesmo.',
];

async function fetchPhrase(streak, allDone = false, goalCtx = null) {
  try {
    const r = await fetch('/api/chat/phrase', {
      method: 'POST', headers: {'Content-Type':'application/json'},
      body: JSON.stringify({ streak, allDone, goalCtx })
    });
    const d = await r.json();
    return d.phrase || FALLBACK_PHRASES[0];
  } catch(e) {
    return FALLBACK_PHRASES[Math.floor(Math.random() * FALLBACK_PHRASES.length)];
  }
}

function spawnFires(container, count = 28) {
  const emojis = ['🔥','🔥','🔥','🔥','🔥','✨','💫','⚔️'];
  for (let i = 0; i < count; i++) {
    const f = document.createElement('div');
    f.className = 'cel-fire-particle';
    f.textContent = emojis[Math.floor(Math.random() * emojis.length)];
    const left = 5 + Math.random() * 90;
    const delay = Math.random() * 2.5;
    const dur = 2.2 + Math.random() * 2;
    const size = 14 + Math.floor(Math.random() * 22);
    const drift = (Math.random() - 0.5) * 60;
    f.style.cssText = `left:${left}%;font-size:${size}px;animation-delay:${delay}s;animation-duration:${dur}s;--drift:${drift}px`;
    container.appendChild(f);
  }
}

function showCelebration(streak, allDone = false, goalId = null, date = null, goalCtx = null) {
  document.getElementById('igniteCelebration')?.remove();
  Mascot.streak();
  if (allDone) SoundFX.celebration(); else SoundFX.checkin();

  const el = document.createElement('div');
  el.id = 'igniteCelebration';
  el.className = 'cel-overlay';
  el.innerHTML = `
    <div class="cel-fires" id="celFires"></div>
    <div class="cel-content">
      ${allDone ? '<div class="cel-all-done">🏆 TUDO FEITO HOJE!</div>' : ''}
      <div class="cel-ignite-text">IGNITE</div>
      ${streak > 1 ? `<div class="cel-streak">🔥 ${streak} dias seguidos!</div>` : ''}
      <img src="ignite-mascot.png" class="cel-mascot" alt="Ignis">
      <div class="cel-phrase" id="celPhrase">...</div>
      ${goalId ? `
      <div class="cel-note-wrap">
        <p class="cel-note-label">O que você fez hoje?</p>
        <textarea class="cel-note-input" id="celNoteInput" placeholder="Descreva o que realizou..." rows="3"></textarea>
        <div class="cel-note-actions">
          <button class="cel-note-skip" id="celNoteSkip">Pular</button>
          <button class="cel-note-save" id="celNoteSave">Salvar nota</button>
        </div>
      </div>` : ''}
      <button class="cel-close-btn" id="celCloseBtn">Voltar</button>
    </div>`;
  document.body.appendChild(el);
  spawnFires(document.getElementById('celFires'));

  fetchPhrase(streak, allDone, goalCtx).then(p => {
    const ph = document.getElementById('celPhrase');
    if (ph) ph.textContent = `"${p}"`;
  });

  const close = () => {
    el.style.animation = 'celOut .35s ease forwards';
    setTimeout(() => el.remove(), 350);
  };

  if (goalId) {
    document.getElementById('celNoteSkip').addEventListener('click', e => { e.stopPropagation(); close(); });
    document.getElementById('celNoteSave').addEventListener('click', async e => {
      e.stopPropagation();
      const note = document.getElementById('celNoteInput').value.trim();
      if (note) {
        await fetch(`/api/goals/${goalId}/note`, {
          method: 'POST', headers: {'Content-Type':'application/json'},
          body: JSON.stringify({ date: date || today(), note })
        });
        showToast('🔥 Nota salva!', 'success');
      }
      close();
    });
  }

  document.getElementById('celCloseBtn').addEventListener('click', e => { e.stopPropagation(); close(); });
  el.addEventListener('click', e => { if (e.target === el) close(); });
  setTimeout(close, 20000);
}

// Celebração para metas de grupos (água, exercício, sono, comida)
function celebrateGroupGoal(type, label, extra = '') {
  const ctxMap = {
    water:    { title: `💧 ${label}`, why: `Você atingiu sua meta de hidratação! ${extra}` },
    exercise: { title: `💪 ${label}`, why: `Você completou seu treino! ${extra}` },
    sleep:    { title: `😴 ${label}`, why: `Você dormiu bem hoje! ${extra}` },
    food:     { title: `🥗 ${label}`, why: `Você atingiu sua meta calórica! ${extra}` },
    default:  { title: label,         why: `Meta atingida! ${extra}` },
  };
  const ctx = ctxMap[type] || ctxMap.default;
  fireExplosion();
  showCelebration(0, true, null, today(), ctx);
}

// ---- Custom DatePicker ----
const MONTHS_PT = ['Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'];
let _calTarget = null; // { hiddenId, btnId, clearId, onChange }
let _calDate = new Date();
let _calLastTouch = 0;
// Range mode state
let _calRangeMode = false;
let _calRangeStart = null; // 'YYYY-MM-DD'
let _calRangeEnd = null;   // 'YYYY-MM-DD'
let _calRangeOnSave = null; // fn(start, end)

function openCalendar(hiddenId, btnId, clearId, onChange) {
  _calRangeMode = false; _calRangeStart = null; _calRangeEnd = null; _calRangeOnSave = null;
  _calTarget = { hiddenId, btnId, clearId, onChange };
  const val = document.getElementById(hiddenId)?.value;
  _calDate = val ? new Date(val + 'T12:00:00') : new Date();
  renderCalendar();
  document.getElementById('calSaveBtn').style.display = 'none';
  const pop = document.getElementById('calPopup');
  pop.style.display = 'flex';
  _attachCalOutside();
}
function _attachCalOutside() {
  document.removeEventListener('click', calOutsideClick, true);
  document.removeEventListener('touchend', calOutsideClick, true);
  // Delay maior para mobile não fechar imediatamente após o touchend que abriu
  setTimeout(() => {
    document.addEventListener('click', calOutsideClick, true);
    document.addEventListener('touchend', calOutsideClick, true);
  }, 400);
}
function calOutsideClick(e) {
  const pop = document.getElementById('calPopup');
  if (!pop || pop.style.display === 'none') {
    document.removeEventListener('click', calOutsideClick, true);
    document.removeEventListener('touchend', calOutsideClick, true);
    return;
  }
  const inner = pop.querySelector('.cal-inner');
  if (!inner) return;
  // Usa getBoundingClientRect para verificar se o toque foi dentro do inner
  const touch = e.changedTouches ? e.changedTouches[0] : null;
  const x = touch ? touch.clientX : (e.clientX || 0);
  const y = touch ? touch.clientY : (e.clientY || 0);
  const rect = inner.getBoundingClientRect();
  const insideInner = x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
  if (!insideInner) { e.stopPropagation(); closeCalendar(); }
}
function renderCalendar() {
  const year = _calDate.getFullYear();
  const month = _calDate.getMonth();
  document.getElementById('calMonthLabel').textContent = `${MONTHS_PT[month]} ${year}`;
  const selectedVal = _calRangeMode ? null : document.getElementById(_calTarget?.hiddenId)?.value;
  const todayStr = today();
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  let html = '';
  for (let i = 0; i < firstDay; i++) html += '<span class="cal-day cal-day-empty"></span>';
  for (let d = 1; d <= daysInMonth; d++) {
    const ds = `${year}-${String(month+1).padStart(2,'0')}-${String(d).padStart(2,'0')}`;
    const isToday = ds === todayStr;
    const isPast = ds < todayStr;
    let cls = 'cal-day';
    if (isToday) cls += ' cal-today';
    if (isPast) cls += ' cal-past';
    if (_calRangeMode) {
      const s = _calRangeStart, e = _calRangeEnd;
      if (ds === s) cls += ' cal-range-start' + (e ? ' cal-range-edge' : ' cal-selected');
      else if (ds === e) cls += ' cal-range-end cal-range-edge';
      else if (s && e && ds > s && ds < e) cls += ' cal-in-range';
      else if (s && !e && ds === s) cls += ' cal-selected';
    } else {
      if (ds === selectedVal) cls += ' cal-selected';
      if (selectedVal && ds > todayStr && ds < selectedVal) cls += ' cal-in-range';
    }
    html += `<button type="button" class="${cls}" data-date="${ds}">${d}</button>`;
  }
  const calGrid = document.getElementById('calGrid');
  calGrid.innerHTML = html;
  calGrid.querySelectorAll('.cal-day[data-date]').forEach(b => {
    b.addEventListener('touchend', e => {
      e.preventDefault();
      _calLastTouch = Date.now();
      selectCalDate(b.dataset.date);
    }, { passive: false });
    b.addEventListener('click', () => {
      if (Date.now() - _calLastTouch < 500) return;
      selectCalDate(b.dataset.date);
    });
  });

  // Resumo
  const summary = document.getElementById('calSummary');
  if (summary) {
    if (_calRangeMode) {
      if (_calRangeStart && _calRangeEnd) {
        const diff = Math.round((new Date(_calRangeEnd) - new Date(_calRangeStart)) / 86400000);
        summary.textContent = `📅 ${formatCalDate(_calRangeStart)} → ${formatCalDate(_calRangeEnd)} · ${diff} dia${diff!==1?'s':''}`;
        summary.style.display = 'block';
      } else if (_calRangeStart) {
        summary.textContent = `📅 Início: ${formatCalDate(_calRangeStart)} · Clique no dia final`;
        summary.style.display = 'block';
      } else {
        summary.textContent = 'Clique no dia de início';
        summary.style.display = 'block';
      }
    } else if (selectedVal && selectedVal > todayStr) {
      const diff = Math.round((new Date(selectedVal) - new Date(todayStr)) / 86400000);
      summary.textContent = `🔥 ${diff} dia${diff !== 1 ? 's' : ''} · ${formatCalDate(todayStr)} ↑ ${formatCalDate(selectedVal)}`;
      summary.style.display = 'block';
    } else {
      summary.style.display = 'none';
    }
  }

  // Botão salvar
  const saveBtn = document.getElementById('calSaveBtn');
  if (saveBtn) {
    if (_calRangeMode) {
      saveBtn.style.display = _calRangeStart ? 'inline-flex' : 'none';
      saveBtn.textContent = 'Confirmar';
    }
  }
}

function selectCalDate(ds) {
  if (_calRangeMode) {
    if (!_calRangeStart || (_calRangeStart && _calRangeEnd)) {
      // Reset: start new range
      _calRangeStart = ds;
      _calRangeEnd = null;
    } else if (ds === _calRangeStart) {
      // Click same day twice = start only (single day)
      _calRangeEnd = ds;
    } else if (ds < _calRangeStart) {
      // Clicked before start = new start
      _calRangeStart = ds;
      _calRangeEnd = null;
    } else {
      // Set end
      _calRangeEnd = ds;
    }
    renderCalendar();
    return;
  }
  if (!_calTarget) return;
  const hidden = document.getElementById(_calTarget.hiddenId);
  const btn = document.getElementById(_calTarget.btnId);
  const clr = document.getElementById(_calTarget.clearId);
  if (hidden) hidden.value = ds;
  if (btn) { btn.textContent = formatCalDate(ds); btn.classList.add('datepicker-btn-active'); }
  if (clr) clr.style.display = 'inline-flex';
  const saveBtn = document.getElementById('calSaveBtn');
  if (saveBtn) saveBtn.style.display = 'inline-flex';
  renderCalendar();
  if (_calTarget?.onChange) _calTarget.onChange(ds);
}

function openRangeCalendar(startVal, endVal, _anchorEl, onSave) {
  _calRangeMode = true;
  _calRangeStart = startVal || null;
  _calRangeEnd = endVal || null;
  _calRangeOnSave = onSave;
  _calDate = startVal ? new Date(startVal + 'T12:00:00') : new Date();
  _calTarget = null;
  const pop = document.getElementById('calPopup');
  pop.style.display = 'flex';
  const saveBtn = document.getElementById('calSaveBtn');
  saveBtn.style.display = _calRangeStart ? 'inline-flex' : 'none';
  saveBtn.textContent = 'Confirmar';
  renderCalendar();
  _attachCalOutside();
}
function clearCalDate(hiddenId, btnId, clearId, onChange) {
  const hidden = document.getElementById(hiddenId);
  const btn = document.getElementById(btnId);
  const clr = document.getElementById(clearId);
  if (hidden) hidden.value = '';
  if (btn) { btn.textContent = 'Selecionar data'; btn.classList.remove('datepicker-btn-active'); }
  if (clr) clr.style.display = 'none';
  if (onChange) onChange('');
}
function formatCalDate(ds) {
  if (!ds) return 'Selecionar data';
  const [y, m, d] = ds.split('-');
  return `${d}/${m}/${y}`;
}

document.getElementById('calPrev').addEventListener('click', e => { e.stopPropagation(); _calDate.setMonth(_calDate.getMonth()-1); renderCalendar(); });
document.getElementById('calNext').addEventListener('click', e => { e.stopPropagation(); _calDate.setMonth(_calDate.getMonth()+1); renderCalendar(); });
function closeCalendar() {
  document.getElementById('calPopup').style.display = 'none';
  document.removeEventListener('click', calOutsideClick, true);
  document.removeEventListener('touchend', calOutsideClick, true);
  if (_calRangeMode) { _calRangeMode = false; _calRangeStart = null; _calRangeEnd = null; _calRangeOnSave = null; }
}
document.getElementById('calTodayBtn').addEventListener('click', e => { e.stopPropagation(); selectCalDate(today()); });
document.getElementById('calClearBtn').addEventListener('click', e => {
  e.stopPropagation();
  if (_calRangeMode) {
    if (_calRangeOnSave) _calRangeOnSave(null, null);
    closeCalendar();
  } else {
    if (_calTarget) clearCalDate(_calTarget.hiddenId, _calTarget.btnId, _calTarget.clearId, _calTarget.onChange);
    document.getElementById('calSaveBtn').style.display = 'none';
    closeCalendar();
  }
});
document.getElementById('calSaveBtn').addEventListener('click', e => {
  e.stopPropagation();
  if (_calRangeMode && _calRangeStart) {
    if (_calRangeStart && _calRangeEnd) {
      // garante ordem cronológica
      const s = _calRangeStart <= _calRangeEnd ? _calRangeStart : _calRangeEnd;
      const en = _calRangeStart <= _calRangeEnd ? _calRangeEnd : _calRangeStart;
      if (_calRangeOnSave) _calRangeOnSave(s, en);
    } else {
      if (_calRangeOnSave) _calRangeOnSave(_calRangeStart, null);
    }
  }
  closeCalendar();
  document.getElementById('calSaveBtn').style.display = 'none';
});

// Wire up buttons
document.getElementById('goalDeadlineBtn').addEventListener('click', e => { e.stopPropagation(); openCalendar('goalDeadline','goalDeadlineBtn','goalDeadlineClear',null); });

document.getElementById('goalDeadlineClear').addEventListener('click', e => { e.stopPropagation(); clearCalDate('goalDeadline','goalDeadlineBtn','goalDeadlineClear',null); });
async function saveSdDeadline(dl) {
  if (!_sdGoal || !_sdSub) return;
  const r = await fetch(`/api/goals/${_sdGoal.id}/subcategories/${_sdSub.id}`, { method:'PUT', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ deadline: dl || null }) });
  if (r.ok) {
    _sdSub = { ..._sdSub, deadline: dl || null };
    const goal = await (await fetch(`/api/goals/${_sdGoal.id}`)).json();
    currentDetailGoal = goal; renderSubs(goal);
    const sdHm28 = document.getElementById('sdHeatmap28');
    if (sdHm28) sdHm28.innerHTML = deadlineHeatmap(_sdSub.checkIns, _sdSub.startDate || _sdSub.createdAt, _sdSub.deadline, true);
    showToast(dl ? `Prazo: ${formatCalDate(dl)}` : 'Prazo removido.', 'success');
  }
}
document.getElementById('sdDeadlineBtn').addEventListener('click', e => { e.stopPropagation(); openCalendar('sdDeadline','sdDeadlineBtn','sdDeadlineClear', dl => saveSdDeadline(dl)); });
document.getElementById('sdDeadlineClear').addEventListener('click', e => { e.stopPropagation(); clearCalDate('sdDeadline','sdDeadlineBtn','sdDeadlineClear', null); saveSdDeadline(null); });
document.getElementById('goalDeadlineDetailBtn').addEventListener('click', e => {
  e.stopPropagation();
  openCalendar('goalDeadlineDetail','goalDeadlineDetailBtn','goalDeadlineDetailClear', dl => {
    if (dl) saveGoalDeadline(dl);
  });
});
document.getElementById('goalDeadlineDetailClear').addEventListener('click', e => {
  e.stopPropagation();
  clearCalDate('goalDeadlineDetail','goalDeadlineDetailBtn','goalDeadlineDetailClear', null);
  saveGoalDeadline(null);
});
document.getElementById('goalDeadlineAnualBtn').addEventListener('click', e => {
  e.stopPropagation();
  openCalendar('goalDeadlineAnual','goalDeadlineAnualBtn','goalDeadlineAnualClear', dl => {
    if (dl) saveGoalDeadlineFromPanel();
  });
});
document.getElementById('goalDeadlineAnualClear').addEventListener('click', e => {
  e.stopPropagation();
  clearCalDate('goalDeadlineAnual','goalDeadlineAnualBtn','goalDeadlineAnualClear', null);
  saveGoalDeadline(null);
});
// Detail freq tab buttons
document.querySelectorAll('.detail-freq-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.detail-freq-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const f = btn.dataset.freq;
    document.getElementById('detailFreqDiario').style.display  = f === 'diario'  ? '' : 'none';
    document.getElementById('detailFreqSemanal').style.display = f === 'semanal' ? '' : 'none';
    document.getElementById('detailFreqMensal').style.display  = f === 'mensal'  ? '' : 'none';
    document.getElementById('detailFreqAnual').style.display   = f === 'anual'   ? '' : 'none';
    if (f !== 'diario' && f !== 'anual') saveGoalDeadlineFromPanel();
  });
});
document.querySelectorAll('.detail-weekdays .weekday-btn').forEach(btn => {
  btn.addEventListener('click', () => { btn.classList.toggle('active'); saveGoalDeadlineFromPanel(); });
});
document.getElementById('detailFreqMensalDay').addEventListener('change', () => saveGoalDeadlineFromPanel());

function getDetailFreqDeadline() {
  const activeBtn = document.querySelector('.detail-freq-btn.active');
  const freq = activeBtn ? activeBtn.dataset.freq : 'diario';
  if (freq === 'diario') {
    return document.getElementById('goalDeadlineDetail').value || null;
  }
  if (freq === 'semanal') {
    const days = [...document.querySelectorAll('.detail-weekdays .weekday-btn.active')].map(b => b.dataset.day).join(',');
    return days ? `freq:weekly:${days}` : 'freq:weekly:1,2,3,4,5';
  }
  if (freq === 'mensal') {
    const day = document.getElementById('detailFreqMensalDay').value || '1';
    return `freq:monthly:${day}`;
  }
  if (freq === 'anual') {
    const date = document.getElementById('goalDeadlineAnual').value;
    return date ? `freq:yearly:${date}` : null;
  }
  return null;
}

function saveGoalDeadlineFromPanel() {
  saveGoalDeadline(getDetailFreqDeadline());
}

async function saveGoalDeadline(dl) {
  if (!currentDetailGoal) return;
  const r = await fetch(`/api/goals/${currentDetailGoal.id}`, {
    method: 'PUT', headers: {'Content-Type':'application/json'},
    body: JSON.stringify({ deadline: dl || null })
  });
  if (r.ok) {
    const goal = await r.json();
    currentDetailGoal = goal;
    const idx = goals.findIndex(g => g.id === goal.id);
    if (idx >= 0) goals[idx] = goal;
    renderHeatmap365(goal.checkIns, goal.notes || {}, goal.createdAt, goal.deadline);
    const label = dl ? (dl.startsWith('freq:') ? freqLabel(dl) : `Prazo: ${formatCalDate(dl)}`) : 'Prazo removido.';
    // Update freq badge
    const freqBadgeEl = document.getElementById('detailFreqBadge');
    if (freqBadgeEl) { const lbl = freqLabel(dl||''); freqBadgeEl.textContent = lbl; freqBadgeEl.style.display = lbl ? '' : 'none'; }
    showToast(label, 'success');
  }
}

// ---- Relatórios ----
const REPORT_LABELS = { daily:'Relatório Diário', weekly:'Relatório Semanal', monthly:'Relatório Mensal', annual:'Relatório Anual' };
const REPORT_TITLES = { daily:'Como foi ontem?', weekly:'Sua semana em foco', monthly:'Um mês de evolução', annual:'Um ano de chama' };
let _reportType = 'daily';

function checkAndShowReport() {
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];
  const hour = now.getHours();
  const stored = JSON.parse(localStorage.getItem('igniteReportSeen') || '{}');

  // Relatório anual: 1 de janeiro
  if (now.getMonth() === 0 && now.getDate() === 1 && stored.annual !== todayStr) {
    stored.annual = todayStr; localStorage.setItem('igniteReportSeen', JSON.stringify(stored));
    setTimeout(() => openReport('annual'), 2000); return;
  }
  // Relatório mensal: primeiro dia do mês
  if (now.getDate() === 1 && stored.monthly !== todayStr) {
    stored.monthly = todayStr; localStorage.setItem('igniteReportSeen', JSON.stringify(stored));
    setTimeout(() => openReport('monthly'), 2000); return;
  }
  // Relatório semanal: segunda-feira
  if (now.getDay() === 1 && stored.weekly !== todayStr) {
    stored.weekly = todayStr; localStorage.setItem('igniteReportSeen', JSON.stringify(stored));
    setTimeout(() => openReport('weekly'), 2000); return;
  }
  // Relatório diário: após as 6h, uma vez por dia
  if (hour >= 6 && stored.daily !== todayStr) {
    stored.daily = todayStr; localStorage.setItem('igniteReportSeen', JSON.stringify(stored));
    setTimeout(() => openReport('daily'), 2000);
  }
}

async function openReport(type) {
  _reportType = type;
  document.getElementById('reportOverlay').style.display = 'flex';
  document.getElementById('reportBadge').textContent = REPORT_LABELS[type];
  document.getElementById('reportTitle').textContent = REPORT_TITLES[type];
  document.getElementById('reportStatsRow').innerHTML = '';
  document.getElementById('reportGoalsList').innerHTML = '';
  document.getElementById('reportAnalysis').innerHTML = '<div class="report-typing"><span class="report-dot"></span><span class="report-dot"></span><span class="report-dot"></span></div>';
  document.querySelectorAll('.report-tab').forEach(t => t.classList.toggle('active', t.dataset.type === type));

  try {
    const r = await fetch(`/api/report/${type}`);
    const d = await r.json();

    // Stats
    document.getElementById('reportStatsRow').innerHTML = `
      <div class="report-stat"><div class="rs-num">${d.totalCheckins}</div><div class="rs-label">Check-ins</div></div>
      <div class="report-stat"><div class="rs-num">${d.bestStreak}</div><div class="rs-label">Melhor streak</div></div>
      <div class="report-stat"><div class="rs-num">${d.stats?.length || 0}</div><div class="rs-label">Metas ativas</div></div>
    `;

    // Analysis
    document.getElementById('reportAnalysis').innerHTML = d.analysis
      ? `<p class="report-analysis-text">"${d.analysis}"</p>`
      : `<p class="report-analysis-text">Nenhum dado para este período ainda. Comece seus check-ins!</p>`;

    // Goals list
    if (d.stats?.length) {
      document.getElementById('reportGoalsList').innerHTML = d.stats.map(g => `
        <div class="report-goal-row">
          <span class="rg-icon">${g.icon}</span>
          <div class="rg-info">
            <div class="rg-name">${esc(g.title)}</div>
            ${g.subs?.length ? `<div class="rg-subs">${g.subs.map(s=>`${s.icon}${esc(s.name)} ×${s.count}`).join(' · ')}</div>` : ''}
          </div>
          <div class="rg-count">${g.count}×</div>
          ${g.streak > 0 ? `<div class="rg-streak">🔥${g.streak}</div>` : ''}
        </div>`).join('');
    }
  } catch(e) {
    document.getElementById('reportAnalysis').innerHTML = '<p class="report-analysis-text">Erro ao carregar relatório.</p>';
  }
}

document.getElementById('reportClose').addEventListener('click', () => document.getElementById('reportOverlay').style.display = 'none');
document.getElementById('reportOverlay').addEventListener('click', e => { if (e.target === e.currentTarget) e.currentTarget.style.display = 'none'; });
document.querySelectorAll('.report-tab').forEach(t => t.addEventListener('click', () => openReport(t.dataset.type)));
document.getElementById('btnOpenReport').addEventListener('click', () => openReport(_reportType));

// ---- Custom confirm dialog ----
function showConfirm(message, { confirmLabel = 'Confirmar', cancelLabel = 'Cancelar', danger = true } = {}) {
  return new Promise(resolve => {
    document.getElementById('igniteConfirmOverlay')?.remove();
    const overlay = document.createElement('div');
    overlay.id = 'igniteConfirmOverlay';
    overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.75);display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(6px);animation:fadeIn .15s ease';
    overlay.innerHTML = `
      <div style="background:var(--bg2);border:1px solid var(--border);border-radius:20px;padding:24px 24px 20px;width:100%;max-width:360px;box-shadow:0 12px 48px rgba(0,0,0,.7);animation:popIn .2s cubic-bezier(.34,1.56,.64,1)">
        <p style="color:var(--text1);font-size:15px;font-weight:600;margin:0 0 20px;line-height:1.5">${esc(message)}</p>
        <div style="display:flex;gap:10px;justify-content:flex-end">
          <button id="igConfirmCancel" style="background:rgba(255,255,255,.06);border:1px solid var(--border);border-radius:10px;color:var(--text2);font-size:14px;font-weight:600;padding:9px 18px;cursor:pointer;transition:all .15s">${esc(cancelLabel)}</button>
          <button id="igConfirmOk" style="background:${danger?'linear-gradient(135deg,#ef4444,#dc2626)':'linear-gradient(135deg,var(--flame1),var(--ember))'};border:none;border-radius:10px;color:#fff;font-size:14px;font-weight:700;padding:9px 18px;cursor:pointer;box-shadow:0 2px 10px rgba(${danger?'239,68,68':'255,107,0'},.4);transition:all .15s">${esc(confirmLabel)}</button>
        </div>
      </div>`;
    document.body.appendChild(overlay);
    const close = val => { overlay.remove(); resolve(val); };
    overlay.querySelector('#igConfirmOk').addEventListener('click', () => close(true));
    overlay.querySelector('#igConfirmCancel').addEventListener('click', () => close(false));
    overlay.addEventListener('click', e => { if (e.target === overlay) close(false); });
  });
}

// ---- Toast ----
function showMlPicker(onConfirm) {
  const existing = document.getElementById('mlPickerOverlay');
  if (existing) existing.remove();
  const overlay = document.createElement('div');
  overlay.id = 'mlPickerOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9999;background:rgba(0,0,0,.7);backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:16px';
  overlay.innerHTML = `
    <div style="background:#12121a;border:1px solid rgba(96,165,250,.3);border-radius:20px;padding:24px;width:100%;max-width:320px;animation:popIn .2s cubic-bezier(.34,1.56,.64,1)">
      <div style="font-size:16px;font-weight:800;color:#fff;margin-bottom:16px;text-align:center">💧 Adicionar ml</div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px;justify-content:center">
        ${[100,150,200,300,400,500].map(v=>`<button onclick="document.getElementById('mlInput').value=${v}" style="padding:8px 14px;border-radius:50px;border:1px solid rgba(96,165,250,.3);background:rgba(96,165,250,.1);color:#60a5fa;font-size:13px;font-weight:700;cursor:pointer">${v} ml</button>`).join('')}
      </div>
      <input id="mlInput" type="number" min="1" max="5000" placeholder="Quantidade em ml" style="width:100%;box-sizing:border-box;background:rgba(255,255,255,.07);border:1px solid rgba(96,165,250,.4);border-radius:12px;color:#fff;font-size:16px;padding:12px 16px;text-align:center;outline:none;font-family:inherit;margin-bottom:14px">
      <div style="display:flex;gap:8px">
        <button id="mlCancel" style="flex:1;padding:12px;border-radius:50px;border:1px solid rgba(255,255,255,.12);background:none;color:rgba(255,255,255,.5);font-size:14px;font-weight:600;cursor:pointer">Cancelar</button>
        <button id="mlConfirm" style="flex:1;padding:12px;border-radius:50px;border:none;background:linear-gradient(135deg,#60a5fa,#3b82f6);color:#fff;font-size:14px;font-weight:700;cursor:pointer">Adicionar</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  const input = document.getElementById('mlInput');
  input.focus();
  const close = () => overlay.remove();
  document.getElementById('mlCancel').onclick = close;
  overlay.addEventListener('click', e => { if (e.target === overlay) close(); });
  document.getElementById('mlConfirm').onclick = () => {
    const val = parseInt(input.value) || 0;
    close();
    onConfirm(val);
  };
  input.addEventListener('keydown', e => { if (e.key === 'Enter') document.getElementById('mlConfirm').click(); });
}

// ---- Auto-formatação de campo de hora (HH:MM) ----
// Uso: attachTimeInput(inputEl, onCommit)
// Se digitar "130" → "01:30"; "1430" → "14:30"; "930" → "09:30"
function parseTimeStr(val) {
  const digits = (val||'').replace(/\D/g,'');
  if (!digits) return { h: 0, m: 0 };
  let h, m;
  if (digits.length <= 2) {
    h = parseInt(digits); m = 0;
  } else if (digits.length === 3) {
    h = parseInt(digits[0]); m = parseInt(digits.slice(1));
  } else {
    h = parseInt(digits.slice(0, digits.length - 2));
    m = parseInt(digits.slice(-2));
  }
  h = isNaN(h) ? 0 : Math.min(23, h);
  m = isNaN(m) ? 0 : Math.min(59, m);
  return { h, m };
}
function formatTimeStr(h, m) {
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}`;
}
function attachTimeInput(el, onCommit) {
  if (!el) return;
  // Ao digitar: insere : automaticamente após HH e remove caracteres inválidos
  el.addEventListener('input', function() {
    let v = this.value.replace(/[^\d:]/g,'');
    // se tiver dois dígitos sem : e o próximo char não é :, insere :
    const digits = v.replace(/:/g,'');
    if (digits.length >= 3 && !v.includes(':')) {
      const hPart = digits.length === 3 ? digits[0] : digits.slice(0, digits.length - 2);
      const mPart = digits.slice(-2);
      v = hPart + ':' + mPart;
    }
    if (v !== this.value) { this.value = v; }
    if (onCommit) onCommit(this.value, false);
  });
  // Ao sair: formata corretamente
  el.addEventListener('blur', function() {
    const { h, m } = parseTimeStr(this.value);
    this.value = formatTimeStr(h, m);
    if (onCommit) onCommit(this.value, true);
  });
  // Enter também confirma
  el.addEventListener('keydown', function(e) {
    if (e.key === 'Enter') { this.blur(); }
  });
}

function showToast(msg, type='success', duration=3000) {
  const e = document.querySelector('.toast');
  if (e) e.remove();
  const t = document.createElement('div');
  t.className = `toast ${type}`;
  t.textContent = msg;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), duration);
  if (type === 'error') SoundFX.error();
  else if (type === 'fire' || type === 'success') SoundFX.success();
}

// ---- Bottom Nav ----
document.querySelectorAll('.bnav-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.bnav-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    const tab = btn.dataset.tab;
    ['tabMetas','tabCheck','tabDash','tabSos','tabPerfil'].forEach(id => {
      const el = document.getElementById(id);
      if (!el) return;
      const show = (id === `tab${tab.charAt(0).toUpperCase()+tab.slice(1)}`);
      el.style.display = show ? '' : 'none';
      if (show) { el.style.animation = 'none'; el.offsetHeight; el.style.animation = 'tabSlide .22s ease both'; }
    });
    if (tab === 'check') { _udLoad().then(() => { renderCheckDaily(); }); }
    if (tab === 'sos') initSos();
    if (tab === 'dash') renderDashboard();
    // FAB muda conforme a aba
    const fab = document.getElementById('btnAdd');
    if (fab) {
      if (tab === 'check') {
        fab.textContent = '+ Check-in';
        fab._origHandler = fab._origHandler || openModal;
        fab.onclick = openCategoryPicker;
      } else {
        fab.textContent = '+ Nova Meta';
        fab.onclick = openModal;
      }
    }
  });
});

// ---- Check Diário — sistema de categorias pré-definidas ----
const PRESET_CATEGORIES = [
  { name:'Alimentação',      icon:'🍽️', color:'#f97316', type:'food',     goal:2000,
    items:[ {id:'cafe',icon:'☕',label:'Café da manhã'}, {id:'almoco',icon:'🍽️',label:'Almoço'}, {id:'lanche',icon:'🍽',label:'Café da tarde'}, {id:'janta',icon:'🌙',label:'Jantar'} ] },
  { name:'Sono',             icon:'😴', color:'#8b5cf6', type:'sleep',    goal:8,
    items:[ {id:'sleep',icon:'😴',label:'Hora de dormir registrada'} ] },
  { name:'Exercício Físico', icon:'🏃', color:'#22c55e', type:'exercise', goal:30,
    items:[ {id:'exercise',icon:'🏃',label:'Exercício físico'}, {id:'stretch',icon:'🧘',label:'Alongamento / pausa'} ] },
  { name:'Água',             icon:'💧', color:'#3b82f6', type:'water',    goal:2500,
    items:[ {id:'water',icon:'💧',label:'2.500 ml de água',type:'water',goal:2500} ] },
  { name:'Relaxamento',      icon:'🌿', color:'#10b981', type:'exercise', goal:20,
    items:[ {id:'sun',icon:'☀️',label:'Tomar sol'}, {id:'noscreen',icon:'🔥',label:'Sem tela 1h antes de dormir'} ] },
  { name:'Meditação',        icon:'🧘', color:'#ec4899', type:'exercise', goal:15,
    items:[ {id:'meditate',icon:'🧘',label:'Meditar'} ] },
  { name:'Leitura',          icon:'📖', color:'#f59e0b', type:'exercise', goal:20,
    items:[ {id:'reading',icon:'📖',label:'Leitura'} ] },
];

// ---- Cloud sync para dados do check-in diário ----
const _udCache = {};
let _udLoaded = false;

async function _udLoad() {
  if (_udLoaded) return;
  try {
    const ctrl = new AbortController();
    const timeout = setTimeout(() => ctrl.abort(), 5000);
    const r = await fetch('/api/userdata', { signal: ctrl.signal }).catch(() => null);
    clearTimeout(timeout);
    if (r && r.ok) {
      const d = await r.json();
      Object.assign(_udCache, d);
      // migra localStorage antigo para servidor se servidor estiver vazio
      const migrate = async (lsKey, cacheKey, def) => {
        if (_udCache[cacheKey] == null) {
          try {
            const ls = JSON.parse(localStorage.getItem(lsKey) || 'null');
            if (ls != null) { _udCache[cacheKey] = ls; await _udSave(cacheKey, ls); }
            else _udCache[cacheKey] = def;
          } catch { _udCache[cacheKey] = def; }
        }
      };
      await migrate('igniteActiveCategories', 'activeCategories', ['Alimentação','Sono','Exercício Físico','Água','Relaxamento']);
      await migrate('igniteCustomCategories', 'customCategories', []);
      await migrate('igniteCheckItemsExtra', 'checkItemsExtra', []);
      await migrate('checkGroupMeta', 'checkGroupMeta', {});
      await migrate('checkGroupHistory', 'checkGroupHistory', {});
      // migra checkData dos últimos 7 dias
      if (!_udCache.checkData || Object.keys(_udCache.checkData).length === 0) {
        const merged = {};
        for (let i = 0; i < 7; i++) {
          const d = new Date(); d.setDate(d.getDate() - i);
          const k = d.toISOString().split('T')[0];
          try { const v = JSON.parse(localStorage.getItem('igniteCheck_' + k) || 'null'); if (v) merged[k] = v; } catch {}
        }
        if (Object.keys(merged).length > 0) { _udCache.checkData = merged; await _udSave('checkData', merged); }
        else _udCache.checkData = {};
      }
    }
  } catch {}
  _udLoaded = true;
}

async function _udSave(key, value) {
  _udCache[key] = value;
  try { await fetch('/api/userdata', { method:'POST', headers:{'Content-Type':'application/json'}, body: JSON.stringify({ key, value }) }); } catch {}
}

function loadActiveCategories() {
  return _udCache.activeCategories || ['Alimentação','Sono','Exercício Físico','Água','Relaxamento'];
}
function saveActiveCategories(cats) { _udSave('activeCategories', cats); }

function loadCustomCategories() { return _udCache.customCategories || []; }
function saveCustomCategories(cats) { _udSave('customCategories', cats); }
function allCategories() { return [...PRESET_CATEGORIES, ...loadCustomCategories()]; }

function loadCheckItems() {
  const active = loadActiveCategories();
  const extra = _udCache.checkItemsExtra || [];
  const items = [];
  active.forEach(name => {
    const cat = allCategories().find(c => c.name === name);
    if (cat) cat.items.forEach(it => items.push({ ...it, group: name, type: it.type || 'check' }));
  });
  return [...items, ...extra];
}
function saveCheckItems(items) {
  const presetIds = new Set(PRESET_CATEGORIES.flatMap(c => c.items.map(i => i.id)));
  _udSave('checkItemsExtra', items.filter(i => !presetIds.has(i.id)));
}

function checkKey() { return today(); }
function loadCheckData() {
  const all = _udCache.checkData || {};
  return all[today()] || {};
}
function saveCheckData(data) {
  const all = _udCache.checkData || {};
  all[today()] = data;
  _udSave('checkData', all);
  _reportOfensivaDaily();
}

// ---- Group meta (type + goal per group) ----
const GROUP_TYPE_DEFAULTS = {
  'Alimentação': { type: 'food',     goal: 2000 },
  'Movimento':   { type: 'exercise', goal: 30   },
  'Descanso':    { type: 'sleep',    goal: 8    },
  'Sono':        { type: 'sleep',    goal: 8    },
  'Exercício':   { type: 'exercise', goal: 30   },
  'Exercício Físico': { type: 'exercise', goal: 30   },
  'Exercicios':  { type: 'exercise', goal: 30   },
  'Agua':        { type: 'water',    goal: 2500 },
  'Água':        { type: 'water',    goal: 2500 },
  'Hidratação':  { type: 'water',    goal: 2500 },
  'Relaxamento': { type: 'exercise', goal: 20   },
  'Bem-estar':   { type: 'generic',  goal: 0    },
};
function loadGroupMeta() { return _udCache.checkGroupMeta || {}; }
function saveGroupMeta(m) { _udSave('checkGroupMeta', m); }
function getGroupMeta(group) {
  const meta = loadGroupMeta();
  if (meta[group]) return meta[group];
  // usar preset como default
  const preset = allCategories().find(c => c.name === group);
  if (preset) return { type: preset.type, goal: preset.goal };
  return GROUP_TYPE_DEFAULTS[group] || { type: 'generic', goal: 0 };
}
function setGroupMeta(group, patch) {
  const m = loadGroupMeta();
  m[group] = { ...getGroupMeta(group), ...patch };
  saveGroupMeta(m);
}

// ---- Group history (daily value per group) ----
function loadGroupHistory() { return _udCache.checkGroupHistory || {}; }
function saveGroupHistory(h) { _udSave('checkGroupHistory', h); }
function getGroupValue(group) {
  const h = loadGroupHistory(); return (h[group] || {})[today()] || 0;
}
function setGroupValue(group, val) {
  const h = loadGroupHistory();
  if (!h[group]) h[group] = {};
  h[group][today()] = val;
  saveGroupHistory(h);
}

// ---- 7-day bar chart for group ----
function groupSparkline(group, goal) {
  const h = loadGroupHistory();
  const gh = h[group] || {};
  const vals = Array.from({length:7}, (_, i) => gh[dateMinusDays(6-i)] || 0);
  const maxV = Math.max(...vals, goal || 1);
  const goalPct = goal > 0 ? Math.min((goal / maxV) * 100, 100) : null;
  const days = Array.from({length:7}, (_,i) => {
    const d = new Date(); d.setDate(d.getDate()-(6-i));
    return ['D','S','T','Q','Q','S','S'][d.getDay()];
  });
  const todayIdx = 6;
  const bars = vals.map((v, i) => {
    const pct = maxV > 0 ? Math.max((v / maxV) * 100, v > 0 ? 6 : 0) : 0;
    const reached = goal > 0 && v >= goal;
    const isToday = i === todayIdx;
    const color = reached ? '#4ade80' : isToday ? '#f97316' : 'rgba(249,115,22,.5)';
    const bg = v === 0 ? 'rgba(255,255,255,.06)' : color;
    return `<div class="grp-bar-col">
      <div class="grp-bar-track">
        ${goalPct !== null ? `<div class="grp-bar-goal-line" style="bottom:${goalPct}%"></div>` : ''}
        <div class="grp-bar-fill" style="height:${pct}%;background:${bg}"></div>
      </div>
      <span class="grp-bar-day${isToday?' grp-bar-today':''}">${days[i]}</span>
    </div>`;
  }).join('');
  return `<div class="grp-chart-wrap"><div class="grp-bar-chart">${bars}</div></div>`;
}

// ---- Active timers ----
const _groupTimerIntervals = {};
const _GTIMER_LS = '__ignite_gtimer_';
function _saveGTimerLS(name, endTime, goalSecs) {
  try { localStorage.setItem(_GTIMER_LS + name, JSON.stringify({ endTime, goalSecs })); } catch(e) {}
}
function _clearGTimerLS(name) {
  try { localStorage.removeItem(_GTIMER_LS + name); } catch(e) {}
}

function _startGroupTimer(name, goalSecs, remaining) {
  if (_groupTimerIntervals[name]) { clearInterval(_groupTimerIntervals[name]); delete _groupTimerIntervals[name]; }
  const doneFlagKey = `__timerDone_${name}_${today()}`;
  if (localStorage.getItem(doneFlagKey)) return;
  _saveGTimerLS(name, Date.now() + remaining * 1000, goalSecs);
  setGroupValue(name, remaining);
  _groupTimerIntervals[name] = setInterval(() => {
    remaining--;
    setGroupValue(name, remaining);
    const disp = document.getElementById('cdTimerDisplay');
    const bar = document.getElementById('cdTimerBar');
    if (remaining <= 0) {
      _clearGTimerLS(name);
      clearInterval(_groupTimerIntervals[name]); delete _groupTimerIntervals[name];
      const h2 = loadGroupHistory(); const todayStr = dateMinusDays(0);
      if (!h2[name]) h2[name] = {}; h2[name][todayStr] = goalSecs;
      saveGroupHistory(h2);
      localStorage.setItem(doneFlagKey, '1');
      setGroupValue(name, 0);
      if (disp) { disp.childNodes[0].nodeValue = '✔ Concluído '; disp.style.color = '#4ade80'; }
      if (bar) { bar.style.width = '100%'; bar.style.background = '#4ade80'; }
      renderCheckDaily();
      setTimeout(() => celebrateGroupGoal('exercise', name, `${Math.round(goalSecs/60)} min concluídos!`), 300);
      return;
    }
    if (disp) disp.childNodes[0].nodeValue = fmtExerciseTimer(remaining) + ' ';
    if (bar) bar.style.width = Math.min(100, Math.round(((goalSecs-remaining)/goalSecs)*100)) + '%';
  }, 1000);
}

function restoreGroupTimers() {
  try {
    Object.keys(localStorage).filter(k => k.startsWith(_GTIMER_LS)).forEach(lsKey => {
      const name = lsKey.slice(_GTIMER_LS.length);
      const d = JSON.parse(localStorage.getItem(lsKey));
      const remaining = Math.round((d.endTime - Date.now()) / 1000);
      const doneFlagKey = `__timerDone_${name}_${today()}`;
      if (localStorage.getItem(doneFlagKey)) { _clearGTimerLS(name); return; }
      if (remaining > 0) {
        _startGroupTimer(name, d.goalSecs, remaining);
      } else {
        // timer acabou enquanto o app estava fechado
        _clearGTimerLS(name);
        const h2 = loadGroupHistory(); const todayStr = dateMinusDays(0);
        if (!h2[name]) h2[name] = {}; h2[name][todayStr] = d.goalSecs;
        saveGroupHistory(h2);
        localStorage.setItem(doneFlagKey, '1');
        setGroupValue(name, 0);
      }
    });
  } catch(e) {}
}

function getCheckSummary() {
  const items = loadCheckItems();
  const data = loadCheckData();
  let done = 0;
  const list = items.map(item => {
    const val = data[item.id] || 0;
    const ok = item.type === 'water' ? val >= (item.goal||2500) : !!val;
    if (ok) done++;
    return `${item.icon} ${item.label}: ${ok ? '✔' : item.type==='water' ? val+'ml/'+item.goal+'ml' : '✖'}`;
  }).join('\n');
  return `Check Diário (${done}/${items.length}):\n${list}`;
}

function openCheckEditModal() { openCategoryPicker(); }
function _openCheckEditModal_UNUSED() {
  document.getElementById('checkEditModal')?.remove();
  const items = loadCheckItems();
  const modal = document.createElement('div');
  modal.id = 'checkEditModal';
  modal.className = 'sub-edit-modal-overlay';

  const groups = [...new Set([...CHECK_ITEMS_DEFAULT.map(i=>i.group), ...items.map(i=>i.group)])];
  const groupOpts = groups.map(g => `<option value="${g}">${g}</option>`).join('');

  modal.innerHTML = `
    <div class="sub-edit-modal" style="max-width:420px">
      <div class="sub-edit-header">
        <span>✨️ Editar Check Diário</span>
        <button class="btn-icon" id="btnCloseCheckEdit">✕</button>
      </div>
      <div id="checkEditList" style="display:flex;flex-direction:column;gap:6px;max-height:50vh;overflow-y:auto;margin-bottom:14px"></div>
      <div class="check-add-section">
        <div class="check-add-title">+ Adicionar item</div>
        <div class="check-add-row">
          <input id="newCheckIcon" class="check-add-input check-add-emoji" placeholder="😀">
          <input id="newCheckLabel" class="check-add-input" placeholder="Nome do item" style="flex:1">
        </div>
        <select id="newCheckGroup" class="check-add-select">${groupOpts}<option value="__novo">Nova categoria...</option></select>
        <input id="newCheckGroupName" class="check-add-input" placeholder="Nome da nova categoria" style="display:none;margin-top:8px">
        <div id="newGroupTypeWrap" style="display:none;margin-top:8px;display:none">
          <select id="newGroupType" class="check-add-select">
            <option value="generic">📓 Genérico (só checks)</option>
            <option value="food">🍽️ Alimentação (kcal + gráfico)</option>
            <option value="exercise">🏃 Exercício (timer + gráfico)</option>
            <option value="sleep">😴 Sono (horas + gráfico)</option>
          </select>
          <input id="newGroupGoal" class="check-add-input" type="number" placeholder="Meta (kcal / min / horas)" style="margin-top:6px;display:none">
        </div>
        <div class="check-add-actions">
          <button class="check-add-btn" id="btnAddCheckItem">+ Adicionar</button>
          <button class="check-save-btn" id="btnSaveCheckItems">Salvar</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(modal);

  function renderList() {
    const cur = loadCheckItems();
    const groups = [...new Set(cur.map(i => i.group))];
    document.getElementById('checkEditList').innerHTML = groups.map(group => {
      const groupItems = cur.map((item, i) => ({...item, _idx: i})).filter(item => item.group === group);
      const rows = groupItems.map(item => `
        <div class="check-edit-row" data-idx="${item._idx}">
          <span style="font-size:16px">${item.icon}</span>
          <span style="flex:1;font-size:13px">${item.label}</span>
          <button class="check-edit-del" data-idx="${item._idx}" title="Apagar item">✕</button>
        </div>`).join('');
      return `
        <div class="check-edit-group">
          <div class="check-edit-group-header">
            <span class="check-edit-group-name">${group}</span>
            <button class="check-edit-del-group btn-del-group" data-group="${group}" title="Excluir grupo inteiro">🗑 Excluir grupo</button>
          </div>
          ${rows}
        </div>`;
    }).join('');

    document.querySelectorAll('.check-edit-del').forEach(b => {
      b.addEventListener('click', () => {
        const cur2 = loadCheckItems();
        cur2.splice(parseInt(b.dataset.idx), 1);
        saveCheckItems(cur2);
        renderList();
      });
    });
    document.querySelectorAll('.btn-del-group').forEach(b => {
      b.addEventListener('click', async () => {
        const grp = b.dataset.group;
        if (!await showConfirm(`Excluir todos os itens do grupo "${grp}"?`, { confirmLabel: 'Excluir' })) return;
        const cur2 = loadCheckItems().filter(i => i.group !== grp);
        saveCheckItems(cur2);
        renderList();
        showToast(`Grupo "${grp}" removido`, 'success');
      });
    });
  }
  renderList();

  document.getElementById('newCheckGroup').addEventListener('change', function() {
    const isNew = this.value === '__novo';
    document.getElementById('newCheckGroupName').style.display = isNew ? 'block' : 'none';
    document.getElementById('newGroupTypeWrap').style.display = isNew ? 'block' : 'none';
  });
  document.getElementById('newGroupType').addEventListener('change', function() {
    const needsGoal = this.value !== 'generic';
    const goalEl = document.getElementById('newGroupGoal');
    goalEl.style.display = needsGoal ? 'block' : 'none';
    const placeholders = { food:'Meta kcal/dia (ex: 2000)', exercise:'Meta minutos/dia (ex: 30)', sleep:'Meta horas/noite (ex: 8)' };
    goalEl.placeholder = placeholders[this.value] || 'Meta';
  });

  // Auto-emoji por nome
  const EMOJI_MAP = [
    [/sono|dormir|cama|descanso/i,'😴'],[/água|agua|hidrat/i,'💪'],[/café|cafe|manha/i,'☕'],
    [/almoç/i,'🍽️'],[/lanche|tarde/i,'🍽'],[/jantar|janta/i,'🌙'],
    [/corrida|correr/i,'🏃'],[/exerc|treino|academia|ginástica|ginastica/i,'💪'],
    [/along|yoga|pausa/i,'🧘'],[/caminhada|caminhar/i,'🚗'],[/sol/i,'☀️'],[/tela|celular|screen/i,'🔥'],
    [/meditaç|meditar/i,'🍽'],[/leitura|livro|ler/i,'📚'],[/estudo|estudar/i,'📖'],
    [/trabalh/i,'💪'],[/tarefa|task/i,'✏'],[/remédio|remedio|medicament/i,'💪'],
    [/vitamina/i,'🌿'],[/banho|ducha/i,'🚗'],[/escov|dente/i,'🍽'],[/pele|creme/i,'🍽'],
    [/música|musica|tocar/i,'🎯'],[/dança|danc/i,'💪'],[/arte|pintar/i,'🎯'],
    [/culinár|cozinhar|cozinha/i,'💪'],[/organiz|arrum/i,'🧹'],[/limpar|limpeza/i,'🍽'],
    [/faxina/i,'🍽'],[/compras/i,'⛷'],[/pet|animal|cachorro|gato/i,'🍽'],
    [/família|familia|amigos/i,'👨‍👩‍👦'],[/ligar|telefonar/i,'📞'],[/respirar|respiração/i,'🍽'],
    [/gratid/i,'🙏'],[/diário|diario|journal/i,'🔥'],[/meta|objetivo/i,'🎯'],
    [/kcal|caloria/i,'🔥'],[/proteína|proteina/i,'🍽'],[/fruta/i,'💎'],[/vegetar|legum/i,'🍽'],
  ];
  document.getElementById('newCheckLabel').addEventListener('input', function() {
    const iconInput = document.getElementById('newCheckIcon');
    if (iconInput.dataset.userEdited) return; // não sobrescreve se usuário editou manualmente
    const match = EMOJI_MAP.find(([re]) => re.test(this.value));
    iconInput.value = match ? match[1] : '';
    iconInput.placeholder = match ? match[1] : '😀';
  });
  document.getElementById('newCheckIcon').addEventListener('input', function() {
    this.dataset.userEdited = this.value ? '1' : '';
  });

  document.getElementById('btnAddCheckItem').addEventListener('click', () => {
    const icon = document.getElementById('newCheckIcon').value.trim() || '📒';
    const label = document.getElementById('newCheckLabel').value.trim();
    if (!label) { showToast('Digite um nome', 'error'); return; }
    let group = document.getElementById('newCheckGroup').value;
    if (group === '__novo') {
      group = document.getElementById('newCheckGroupName').value.trim() || 'Outros';
      const type = document.getElementById('newGroupType').value;
      const goalRaw = parseInt(document.getElementById('newGroupGoal').value) || 0;
      const goalDefaults = { food: 2000, exercise: 30, sleep: 8 };
      const goal = goalRaw || goalDefaults[type] || 0;
      if (type !== 'generic') setGroupMeta(group, { type, goal });
    }
    const cur = loadCheckItems();
    cur.push({ id: 'custom_' + Date.now(), group, icon, label, type: 'check' });
    saveCheckItems(cur);
    renderList();
    const iconEl = document.getElementById('newCheckIcon');
    iconEl.value = ''; iconEl.dataset.userEdited = '';
    document.getElementById('newCheckLabel').value = '';
    showToast('Item adicionado!', 'success');
  });

  document.getElementById('btnSaveCheckItems').addEventListener('click', () => {
    modal.remove();
    renderCheckDaily();
    showToast('Check diário atualizado!', 'success');
  });

  document.getElementById('btnCloseCheckEdit').addEventListener('click', () => modal.remove());
  modal.addEventListener('click', e => { if (e.target === modal) modal.remove(); });
}

const CUSTOM_CAT_COLORS = ['#f97316','#8b5cf6','#ec4899','#06b6d4','#10b981','#eab308','#ef4444','#3b82f6'];
const CUSTOM_CAT_ICONS  = ALL_ICONS;

function openCategoryPicker() {
  const active = new Set(loadActiveCategories());
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9000;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;';
  const sheet = document.createElement('div');
  sheet.style.cssText = 'background:#0f0f18;border-radius:20px;width:100%;max-width:520px;padding:20px 20px 32px;border:1px solid rgba(255,255,255,.1);max-height:90vh;overflow-y:auto;';

  let newIcon = '⭐';
  let newColor = CUSTOM_CAT_COLORS[0];
  let newItems = []; // itens da nova categoria

  sheet.innerHTML = `
    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:18px">
      <span style="font-size:17px;font-weight:800;color:#fff">Adicionar categoria</span>
      <button id="cpClose" style="background:rgba(255,255,255,.08);border:none;color:rgba(255,255,255,.5);width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:16px">✕</button>
    </div>
    <div style="margin-bottom:20px;border-bottom:1px solid rgba(255,255,255,.08);padding-bottom:18px">
      <div style="font-size:13px;font-weight:700;color:rgba(255,255,255,.5);letter-spacing:.5px;text-transform:uppercase;margin-bottom:14px">Criar nova categoria</div>
      <div style="display:flex;gap:10px;margin-bottom:12px">
        <button id="cpIconBtn" style="width:48px;height:48px;border-radius:14px;background:rgba(255,255,255,.07);border:1.5px solid rgba(255,255,255,.12);font-size:24px;cursor:pointer;flex-shrink:0">${newIcon}</button>
        <input id="cpNewName" placeholder="Nome da categoria" maxlength="30" style="flex:1;background:rgba(255,255,255,.06);border:1.5px solid rgba(255,255,255,.12);border-radius:12px;padding:0 14px;color:#fff;font-size:15px;font-family:inherit;outline:none">
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px" id="cpColorRow">
        ${CUSTOM_CAT_COLORS.map(c=>`<button class="cp-color-swatch" data-color="${c}" style="width:28px;height:28px;border-radius:50%;background:${c};border:2.5px solid ${c===newColor?'#fff':'transparent'};cursor:pointer;transition:border .15s;flex-shrink:0"></button>`).join('')}
      </div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:16px" id="cpIconRow">
        ${CUSTOM_CAT_ICONS.map(i=>`<button class="cp-icon-pick" data-icon="${i}" style="width:36px;height:36px;border-radius:10px;background:rgba(255,255,255,.06);border:1.5px solid rgba(255,255,255,.1);font-size:18px;cursor:pointer;transition:all .15s;display:none">${i}</button>`).join('')}
      </div>
      <div style="margin-bottom:14px">
        <div style="font-size:11px;font-weight:700;color:rgba(255,255,255,.4);letter-spacing:.5px;text-transform:uppercase;margin-bottom:8px">Itens / subcategorias</div>
        <div id="cpItemsList" style="display:flex;flex-direction:column;gap:6px;margin-bottom:8px"></div>
        <div style="display:flex;gap:8px;align-items:center">
          <input id="cpItemEmoji" maxlength="4" placeholder="✅" style="width:40px;text-align:center;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);color:#fff;border-radius:10px;padding:7px;font-size:17px;">
          <input id="cpItemLabel" placeholder="Nome do item (ex: Manhã)" style="flex:1;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);color:#fff;border-radius:10px;padding:8px 12px;font-size:13px;font-family:inherit;">
          <button id="cpItemAdd" style="background:rgba(255,255,255,.1);border:1px solid rgba(255,255,255,.15);color:#fff;border-radius:10px;padding:8px 14px;font-weight:700;cursor:pointer;font-size:14px;flex-shrink:0">+</button>
        </div>
      </div>
      <button id="cpCreateBtn" style="width:100%;background:linear-gradient(135deg,#ff6b00,#ff9500);border:none;border-radius:12px;color:#fff;font-size:14px;font-weight:700;padding:12px;cursor:pointer;letter-spacing:.3px;box-shadow:0 2px 12px rgba(255,107,0,.4)">+ Criar categoria</button>
    </div>

    <div style="display:flex;flex-direction:column;gap:8px" id="cpList"></div>`;

  overlay.appendChild(sheet);
  document.body.appendChild(overlay);

  function renderList() {
    const customs = loadCustomCategories();
    const typeLabel = c => ({food:'Kcal · refeições',sleep:'Horas dormidas',exercise:'Cronômetro',water:'Ingestão de água',generic:'Check diário'}[c.type] || 'Check diário');

    function catRow(cat, isCustom) {
      const on = active.has(cat.name);
      return `<div class="cp-row" data-name="${cat.name}" style="display:flex;align-items:center;gap:14px;padding:14px 16px;border-radius:16px;background:${on?cat.color+'18':'rgba(255,255,255,.04)'};border:1.5px solid ${on?cat.color+'55':'rgba(255,255,255,.07)'};cursor:pointer;transition:all .2s">
        <span style="font-size:26px;min-width:32px;text-align:center">${cat.icon}</span>
        <div style="flex:1">
          <div style="font-weight:700;color:#fff;font-size:15px">${cat.name}</div>
          <div style="font-size:11px;color:rgba(255,255,255,.35);margin-top:2px">${typeLabel(cat)}</div>
        </div>
        ${isCustom?`<button class="cp-del-custom" data-name="${cat.name}" style="background:rgba(239,68,68,.12);border:1px solid rgba(239,68,68,.3);border-radius:8px;color:#f87171;font-size:12px;font-weight:700;padding:4px 8px;cursor:pointer;margin-right:8px;flex-shrink:0">🗑</button>`:''}
        <div style="width:22px;height:22px;border-radius:50%;border:2px solid ${on?cat.color:'rgba(255,255,255,.2)'};background:${on?cat.color:'transparent'};display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;transition:all .2s">${on?'✔':''}</div>
      </div>`;
    }

    let html = '';
    if (customs.length > 0) {
      html += `<div style="font-size:11px;font-weight:800;letter-spacing:.8px;text-transform:uppercase;color:rgba(255,255,255,.35);margin-bottom:8px">Suas categorias</div>`;
      html += customs.map(cat => catRow(cat, true)).join('');
      html += `<div style="font-size:11px;font-weight:800;letter-spacing:.8px;text-transform:uppercase;color:rgba(255,255,255,.35);margin:16px 0 8px">Categorias padrão</div>`;
    }
    html += PRESET_CATEGORIES.map(cat => catRow(cat, false)).join('');
    sheet.querySelector('#cpList').innerHTML = html;
    sheet.querySelectorAll('.cp-row').forEach(row => {
      row.addEventListener('click', e => {
        if (e.target.closest('.cp-del-custom')) return;
        const name = row.dataset.name;
        if (active.has(name)) active.delete(name); else active.add(name);
        saveActiveCategories([...active]);
        renderList();
        renderCheckDaily();
      });
    });
    sheet.querySelectorAll('.cp-del-custom').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const name = btn.dataset.name;
        active.delete(name);
        saveActiveCategories([...active]);
        const customs2 = loadCustomCategories().filter(c => c.name !== name);
        saveCustomCategories(customs2);
        renderList();
        renderCheckDaily();
      });
    });
  }

  // Icon picker toggle
  let iconPickerOpen = false;
  sheet.querySelector('#cpIconBtn').addEventListener('click', () => {
    iconPickerOpen = !iconPickerOpen;
    sheet.querySelectorAll('.cp-icon-pick').forEach(b => b.style.display = iconPickerOpen ? 'flex' : 'none');
  });
  sheet.querySelectorAll('.cp-icon-pick').forEach(btn => {
    btn.addEventListener('click', () => {
      newIcon = btn.dataset.icon;
      sheet.querySelector('#cpIconBtn').textContent = newIcon;
      iconPickerOpen = false;
      sheet.querySelectorAll('.cp-icon-pick').forEach(b => b.style.display = 'none');
    });
  });

  // Color picker
  sheet.querySelectorAll('.cp-color-swatch').forEach(btn => {
    btn.addEventListener('click', () => {
      newColor = btn.dataset.color;
      sheet.querySelectorAll('.cp-color-swatch').forEach(b => b.style.border = `2.5px solid ${b.dataset.color === newColor ? '#fff' : 'transparent'}`);
    });
  });

  // Items da nova categoria
  function renderNewItems() {
    const list = sheet.querySelector('#cpItemsList');
    if (!list) return;
    list.innerHTML = newItems.map((it, i) => `
      <div style="display:flex;align-items:center;gap:8px;background:rgba(255,255,255,.05);border-radius:10px;padding:7px 10px;">
        <span style="font-size:16px">${it.icon}</span>
        <span style="flex:1;font-size:13px;color:rgba(255,255,255,.8)">${it.label}</span>
        <button class="cp-del-item" data-idx="${i}" style="background:none;border:none;color:rgba(255,255,255,.25);font-size:16px;cursor:pointer;padding:0 4px;line-height:1">×</button>
      </div>`).join('');
    list.querySelectorAll('.cp-del-item').forEach(btn => {
      btn.addEventListener('click', () => { newItems.splice(parseInt(btn.dataset.idx), 1); renderNewItems(); });
    });
  }

  function addNewItem() {
    const icon = sheet.querySelector('#cpItemEmoji')?.value.trim() || '✅';
    const label = sheet.querySelector('#cpItemLabel')?.value.trim();
    if (!label) return;
    newItems.push({ id: Date.now().toString(36) + Math.random().toString(36).slice(2,5), icon, label });
    sheet.querySelector('#cpItemEmoji').value = '';
    sheet.querySelector('#cpItemLabel').value = '';
    sheet.querySelector('#cpItemLabel').focus();
    renderNewItems();
  }

  sheet.querySelector('#cpItemAdd').addEventListener('click', addNewItem);
  sheet.querySelector('#cpItemLabel').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); addNewItem(); } });

  // Create button
  sheet.querySelector('#cpCreateBtn').addEventListener('click', () => {
    const nameVal = sheet.querySelector('#cpNewName').value.trim();
    if (!nameVal) { sheet.querySelector('#cpNewName').style.borderColor='#ef4444'; return; }
    if (allCategories().find(c => c.name === nameVal)) { sheet.querySelector('#cpNewName').style.borderColor='#ef4444'; return; }
    const slug = nameVal.toLowerCase().replace(/\s+/g,'-').replace(/[^a-z0-9\-]/g,'') + '_' + Date.now();
    // Se não adicionou itens, cria 1 item com o nome da categoria
    const items = newItems.length > 0 ? newItems : [{ id: slug, icon: newIcon, label: nameVal }];
    const newCat = { name: nameVal, icon: newIcon, color: newColor, type: 'generic', items };
    const customs = loadCustomCategories();
    customs.push(newCat);
    saveCustomCategories(customs);
    active.add(nameVal);
    saveActiveCategories([...active]);
    sheet.querySelector('#cpNewName').value = '';
    sheet.querySelector('#cpNewName').style.borderColor = 'rgba(255,255,255,.12)';
    newIcon = '⭐'; newColor = CUSTOM_CAT_COLORS[0]; newItems = [];
    sheet.querySelector('#cpIconBtn').textContent = newIcon;
    sheet.querySelectorAll('.cp-color-swatch').forEach(b => b.style.border = `2.5px solid ${b.dataset.color === newColor ? '#fff' : 'transparent'}`);
    renderNewItems();
    renderList();
    renderCheckDaily();
  });

  renderList();
  overlay.addEventListener('click', e => { if(e.target===overlay) overlay.remove(); });
  sheet.querySelector('#cpClose').addEventListener('click', () => overlay.remove());
}

// Verifica se um item de categoria está concluído hoje
function isItemDone(cat, it, data) {
  if (data['__cat_' + cat.name]) return true;
  if (it.type === 'water') return (data[it.id]||0) >= (it.goal||2500);
  if (cat.type === 'food')  return (data['kcal_'+it.id]||0) > 0;
  if (cat.type === 'sleep') return getGroupValue(cat.name) > 0;
  return !!data[it.id];
}

// ---- Projetos (card fixo no check-in) ----
const _PROJ_KEY = '__ignite_projects__';
function loadProjects() { try { return JSON.parse(localStorage.getItem(_PROJ_KEY)) || { intend: [], doing: [] }; } catch(e) { return { intend: [], doing: [] }; } }
function saveProjects(d) { try { localStorage.setItem(_PROJ_KEY, JSON.stringify(d)); } catch(e) {} }

function _appendProjectsCard(grid) {
  const proj = loadProjects();
  const totalDoing = proj.doing.length;
  const card = document.createElement('div');
  card.style.cssText = `position:relative;background:rgba(139,92,246,.08);border:1.5px solid rgba(139,92,246,.3);border-radius:18px;padding:16px 14px 14px;cursor:pointer;transition:all .2s;`;
  card.innerHTML = `
    <div style="font-size:28px;margin-bottom:8px">🗂️</div>
    <div style="font-weight:800;font-size:13px;color:#fff;margin-bottom:6px">Projetos</div>
    <div style="height:3px;background:rgba(255,255,255,.08);border-radius:99px;overflow:hidden;">
      <div style="height:100%;width:${Math.min(totalDoing * 20, 100)}%;background:#8b5cf6;border-radius:99px;transition:width .3s;"></div>
    </div>
    <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;">
      <span style="font-size:11px;color:rgba(255,255,255,.35);">${proj.intend.length} pretendo · ${totalDoing} fazendo</span>
    </div>`;
  card.addEventListener('click', () => openProjectsPopup());
  card.classList.add('cat-card-anim');
  grid.appendChild(card);
}

function openProjectsPopup() {
  const existing = document.getElementById('projectsPopupOverlay');
  if (existing) existing.remove();

  const overlay = document.createElement('div');
  overlay.id = 'projectsPopupOverlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9200;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;';

  function render() {
    const proj = loadProjects();
    overlay.innerHTML = `
      <div style="background:#0f0f18;border-radius:20px;border:1px solid rgba(139,92,246,.25);padding:22px 20px 24px;width:100%;max-width:480px;max-height:90vh;overflow-y:auto;position:relative;">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:20px;">
          <div style="font-size:17px;font-weight:800;color:#fff">🗂️ Projetos</div>
          <button id="projClose" style="background:rgba(255,255,255,.08);border:none;color:rgba(255,255,255,.5);width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:16px;">✕</button>
        </div>

        <div style="font-size:12px;font-weight:700;color:rgba(139,92,246,.9);letter-spacing:.5px;text-transform:uppercase;margin-bottom:10px;">💭 Pretendo fazer</div>
        <div style="display:flex;gap:8px;margin-bottom:10px;">
          <input id="projIntendInput" placeholder="Nome do projeto..." style="flex:1;background:rgba(255,255,255,.06);border:1.5px solid rgba(255,255,255,.12);border-radius:10px;padding:9px 12px;color:#fff;font-size:14px;font-family:inherit;outline:none;" maxlength="80">
          <button id="projIntendAdd" style="background:rgba(139,92,246,.2);border:1.5px solid rgba(139,92,246,.4);color:#a78bfa;border-radius:10px;padding:0 14px;font-size:18px;cursor:pointer;font-weight:700;">+</button>
        </div>
        <div id="projIntendList" style="display:flex;flex-direction:column;gap:6px;margin-bottom:20px;">
          ${proj.intend.length ? proj.intend.map((p,i) => `
            <div style="display:flex;align-items:center;gap:10px;background:rgba(139,92,246,.07);border:1px solid rgba(139,92,246,.2);border-radius:10px;padding:10px 12px;">
              <button class="proj-move-doing" data-idx="${i}" style="background:rgba(74,222,128,.12);border:1px solid rgba(74,222,128,.3);color:#4ade80;border-radius:6px;font-size:11px;font-weight:700;padding:3px 8px;cursor:pointer;white-space:nowrap;">▶ Comecei</button>
              <span style="flex:1;color:rgba(255,255,255,.85);font-size:14px;">${p.name}</span>
              <button class="proj-rm-intend" data-idx="${i}" style="background:none;border:none;color:rgba(255,255,255,.25);cursor:pointer;font-size:16px;padding:0 4px;">✕</button>
            </div>`).join('') : '<div style="font-size:13px;color:rgba(255,255,255,.25);padding:8px 0;">Nenhum projeto ainda</div>'}
        </div>

        <div style="font-size:12px;font-weight:700;color:rgba(74,222,128,.9);letter-spacing:.5px;text-transform:uppercase;margin-bottom:10px;">⚡ Comecei a fazer</div>
        <div id="projDoingList" style="display:flex;flex-direction:column;gap:6px;">
          ${proj.doing.length ? proj.doing.map((p,i) => `
            <div style="display:flex;align-items:center;gap:10px;background:rgba(74,222,128,.07);border:1px solid rgba(74,222,128,.2);border-radius:10px;padding:10px 12px;">
              <span style="flex:1;color:rgba(255,255,255,.85);font-size:14px;">${p.name}</span>
              <button class="proj-done-doing" data-idx="${i}" style="background:rgba(74,222,128,.15);border:1px solid rgba(74,222,128,.35);color:#4ade80;border-radius:6px;font-size:11px;font-weight:700;padding:3px 8px;cursor:pointer;">✓ Concluí</button>
              <button class="proj-rm-doing" data-idx="${i}" style="background:none;border:none;color:rgba(255,255,255,.25);cursor:pointer;font-size:16px;padding:0 4px;">✕</button>
            </div>`).join('') : '<div style="font-size:13px;color:rgba(255,255,255,.25);padding:8px 0;">Nada em andamento ainda</div>'}
        </div>
      </div>`;

    overlay.querySelector('#projClose').addEventListener('click', () => overlay.remove());

    const addIntend = () => {
      const inp = overlay.querySelector('#projIntendInput');
      const name = inp.value.trim();
      if (!name) return;
      const p = loadProjects(); p.intend.push({ name, id: Date.now() }); saveProjects(p);
      inp.value = ''; render(); renderCheckDaily();
    };
    overlay.querySelector('#projIntendAdd').addEventListener('click', addIntend);
    overlay.querySelector('#projIntendInput').addEventListener('keydown', e => { if (e.key === 'Enter') addIntend(); });

    overlay.querySelectorAll('.proj-move-doing').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = loadProjects(); const idx = +btn.dataset.idx;
        const item = p.intend.splice(idx, 1)[0]; p.doing.push(item); saveProjects(p); render(); renderCheckDaily();
      });
    });
    overlay.querySelectorAll('.proj-rm-intend').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = loadProjects(); p.intend.splice(+btn.dataset.idx, 1); saveProjects(p); render(); renderCheckDaily();
      });
    });
    overlay.querySelectorAll('.proj-done-doing').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = loadProjects(); p.doing.splice(+btn.dataset.idx, 1); saveProjects(p); render(); renderCheckDaily();
        showToast('Projeto concluído! 🎉', 'success');
      });
    });
    overlay.querySelectorAll('.proj-rm-doing').forEach(btn => {
      btn.addEventListener('click', () => {
        const p = loadProjects(); p.doing.splice(+btn.dataset.idx, 1); saveProjects(p); render(); renderCheckDaily();
      });
    });
  }

  render();
  document.body.appendChild(overlay);
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
}

function renderCheckDaily() {
  const todayFmt = new Date().toLocaleDateString('pt-BR', { weekday:'long', day:'numeric', month:'long' });
  document.getElementById('checkDate').textContent = todayFmt.charAt(0).toUpperCase() + todayFmt.slice(1);

  // Weekly overview progress (sum all categories done/total)
  const active = loadActiveCategories();
  const data = loadCheckData();
  let totalItems = 0, doneItems = 0;
  active.forEach(name => {
    const cat = allCategories().find(c => c.name === name);
    if (!cat) return;
    cat.items.forEach(it => {
      totalItems++;
      if (isItemDone(cat, it, data)) doneItems++;
    });
  });
  document.getElementById('checkScore').textContent = `${doneItems}/${totalItems}`;
  const pct = totalItems > 0 ? (doneItems / totalItems) * 100 : 0;
  document.getElementById('checkProgressFill').style.width = pct + '%';

  // Categorias button removido — agora o FAB muda de texto
  if (false && !document.getElementById('checkEditBtn')) {
    const hdr = document.getElementById('checkHeader');
    if (hdr) {
      const addBtn = document.createElement('button');
      addBtn.id = 'checkEditBtn';
      addBtn.className = 'check-edit-fab';
      addBtn.textContent = '+ Categorias';
      addBtn.addEventListener('click', openCategoryPicker);
      hdr.appendChild(addBtn);
    }
  }

  // Category card grid
  const container = document.getElementById('checkGroups');
  container.innerHTML = '';

  if (active.length === 0) {
    container.innerHTML = `<div style="text-align:center;color:rgba(255,255,255,.25);padding:40px 20px;font-size:14px">Nenhuma categoria adicionada.<br>Toque em + Check-in para começar.</div>`;
    return;
  }

  const grid = document.createElement('div');
  grid.style.cssText = 'display:grid;grid-template-columns:repeat(2,1fr);gap:12px;';
  container.appendChild(grid);

  // Card fixo de Projetos
  _appendProjectsCard(grid);

  active.forEach(name => {
    const cat = allCategories().find(c => c.name === name);
    if (!cat) return;

    // compute progress
    let catDone = 0, catTotal = cat.items.length;
    cat.items.forEach(it => { if (isItemDone(cat, it, data)) catDone++; });
    const catPct = catTotal > 0 ? Math.round((catDone/catTotal)*100) : 0;
    const meta = getGroupMeta(name);

    const allDone = catTotal > 0 && catDone === catTotal;
    // auto-marca como completo quando todos os itens estão feitos
    if (allDone && !data[`__cat_${name}`]) {
      data[`__cat_${name}`] = 1;
      saveCheckData(data);
    }
    const catChecked = !!data[`__cat_${name}`];
    const isComplete = allDone || catChecked;

    const card = document.createElement('div');
    card.style.cssText = `position:relative;background:${isComplete ? cat.color+'18' : 'rgba(255,255,255,.04)'};border:1.5px solid ${isComplete ? cat.color+'66' : cat.color+'33'};border-radius:18px;padding:16px 14px 14px;cursor:pointer;transition:all .2s;`;
    card.innerHTML = `
      <button class="cat-delete-btn" data-name="${name}" style="position:absolute;top:8px;right:8px;width:20px;height:20px;border-radius:50%;background:rgba(255,255,255,.07);border:none;color:rgba(255,255,255,.3);font-size:13px;cursor:pointer;display:flex;align-items:center;justify-content:center;line-height:1;padding:0;">−</button>
      <div style="font-size:28px;margin-bottom:8px">${cat.icon}</div>
      <div style="font-weight:800;font-size:13px;color:#fff;margin-bottom:6px">${cat.name}</div>
      <div style="height:3px;background:rgba(255,255,255,.08);border-radius:99px;overflow:hidden;">
        <div style="height:100%;width:${catPct}%;background:${cat.color};border-radius:99px;transition:width .3s;"></div>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;margin-top:8px;">
        <span style="font-size:11px;color:rgba(255,255,255,.35);">${catDone}/${catTotal} itens</span>
        <button class="cat-check-btn" data-name="${name}" style="width:24px;height:24px;border-radius:50%;border:2px solid ${isComplete ? cat.color : 'rgba(255,255,255,.18)'};background:${isComplete ? cat.color : 'transparent'};display:flex;align-items:center;justify-content:center;font-size:13px;cursor:pointer;flex-shrink:0;transition:all .2s;padding:0;">${isComplete ? '✔' : ''}</button>
      </div>`;

    card.querySelector('.cat-delete-btn').addEventListener('click', e => {
      e.stopPropagation();
      openDeleteCategoryPopup(name);
    });
    card.querySelector('.cat-check-btn').addEventListener('click', e => {
      e.stopPropagation();
      const d2 = loadCheckData();
      const wasChecked = !!d2[`__cat_${name}`];
      d2[`__cat_${name}`] = wasChecked ? 0 : 1;
      saveCheckData(d2);
      if (!wasChecked) fireExplosion();
      renderCheckDaily();
    });
    card.addEventListener('click', () => openCategoryDetail(name));
    // entrada animada com delay por index
    const idx = active.indexOf(name);
    card.style.animationDelay = `${idx * 60}ms`;
    card.classList.add('cat-card-anim');
    grid.appendChild(card);
  });

  renderCheckHistory();
}

function renderCheckHistory() {
  const el = document.getElementById('checkHistory');
  if (!el) return;
  const all = _udCache.checkData || {};
  const todayStr = today();
  const days = Object.keys(all).filter(d => d !== todayStr).sort().reverse().slice(0, 30);
  if (!days.length) { el.innerHTML = ''; return; }

  const rows = days.map(d => {
    const data = all[d];
    const active = loadActiveCategories();
    let done = 0, total = 0;
    active.forEach(name => {
      const cat = allCategories().find(c => c.name === name);
      if (!cat) return;
      cat.items.forEach(it => { total++; if (isItemDone(cat, it, data)) done++; });
    });
    const pct = total > 0 ? Math.round(done / total * 100) : 0;
    const [y, m, dy] = d.split('-');
    const label = `${dy}/${m}/${y}`;
    const color = pct === 100 ? '#4ade80' : pct >= 50 ? '#ff9500' : 'rgba(255,255,255,.3)';
    return `
      <div class="ch-row">
        <span class="ch-date">${label}</span>
        <div class="ch-bar-wrap">
          <div class="ch-bar-fill" style="width:${pct}%;background:${color}"></div>
        </div>
        <span class="ch-pct" style="color:${color}">${done}/${total}</span>
      </div>`;
  }).join('');

  el.innerHTML = `
    <div class="ch-section">
      <div class="ch-title">📅 Histórico</div>
      ${rows}
    </div>`;
}

function openDeleteCategoryPopup(name) {
  const cat = allCategories().find(c => c.name === name);
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9500;background:rgba(0,0,0,.8);display:flex;align-items:center;justify-content:center;';
  overlay.innerHTML = `
    <div style="background:#0f0f18;border-radius:20px;border:1px solid rgba(255,255,255,.12);padding:28px 24px;width:min(88vw,340px);text-align:center;">
      <div style="font-size:36px;margin-bottom:12px">${cat?.icon||'🧹'}</div>
      <div style="font-size:17px;font-weight:800;color:#fff;margin-bottom:8px">Remover ${name}?</div>
      <div style="font-size:13px;color:rgba(255,255,255,.4);margin-bottom:24px">Os dados de hoje serão mantidos, mas a categoria sumirá do seu check-in.</div>
      <div style="display:flex;gap:10px;">
        <button id="delCancel" style="flex:1;padding:12px;border:1.5px solid rgba(255,255,255,.12);background:transparent;color:rgba(255,255,255,.6);border-radius:12px;cursor:pointer;font-size:14px;">Cancelar</button>
        <button id="delConfirm" style="flex:1;padding:12px;border:none;background:#ef4444;color:#fff;border-radius:12px;cursor:pointer;font-weight:800;font-size:14px;">Remover</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.querySelector('#delCancel').addEventListener('click', () => overlay.remove());
  overlay.querySelector('#delConfirm').addEventListener('click', () => {
    const active = loadActiveCategories().filter(n => n !== name);
    saveActiveCategories(active);
    overlay.remove();
    renderCheckDaily();
  });
  overlay.addEventListener('click', e => { if (e.target === overlay) overlay.remove(); });
}

function _cleanupDetailTimer(name) {
  if (_groupTimerIntervals[name]) { clearInterval(_groupTimerIntervals[name]); delete _groupTimerIntervals[name]; }
}

function _buildBookListHtml(group) {
  const wish  = loadBookWishlist(group);
  const read  = loadBookRead(group);
  const goals = loadBookGoals(group);

  // Contagem de lidos por período
  const now = new Date();
  const todayStr = today();
  const weekStart = (() => { const d = new Date(now); d.setDate(d.getDate() - d.getDay()); return d.toISOString().split('T')[0]; })();
  const monthStart = `${now.getFullYear()}-${String(now.getMonth()+1).padStart(2,'0')}-01`;
  const yearStart  = `${now.getFullYear()}-01-01`;
  const readThisWeek  = read.filter(b => b.date >= weekStart).length;
  const readThisMonth = read.filter(b => b.date >= monthStart).length;
  const readThisYear  = read.filter(b => b.date >= yearStart).length;

  const goalBar = (done, goal, label) => {
    const pct = goal ? Math.min(100, Math.round((done/goal)*100)) : 0;
    const met = goal && done >= goal;
    return `<div class="bl-goal-item">
      <div class="bl-goal-top">
        <span class="bl-goal-label">${label}</span>
        <span class="bl-goal-val${met?' bl-goal-met':''}">${done}${goal?'/'+goal:''}</span>
      </div>
      ${goal ? `<div class="bl-goal-bar"><div class="bl-goal-fill" style="width:${pct}%"></div></div>` : ''}
    </div>`;
  };

  const wishRows = wish.length
    ? wish.map(b => `
        <div class="bl-item">
          <button class="bl-check" data-bid="${b.id}" title="Marcar como lido">✓</button>
          <span class="bl-title">${b.title}</span>
          <button class="bl-remove bl-wish-rm" data-bid="${b.id}" title="Remover">✕</button>
        </div>`).join('')
    : `<div class="bl-empty">Sua lista de desejos está vazia</div>`;

  const readRows = read.length
    ? read.slice().reverse().map(b => `
        <div class="bl-done-row">
          <span class="bl-done-title">${b.title}${b.fromWish?' <span class="bl-from-wish">★</span>':''}</span>
          <div style="display:flex;align-items:center;gap:6px">
            <span class="bl-done-date">${b.date}</span>
            <button class="bl-read-rm" data-rid="${b.id}" title="Remover">✕</button>
          </div>
        </div>`).join('')
    : `<div class="bl-empty">Nenhum livro registrado ainda</div>`;

  return `
    <div class="bl-wrap">
      <div class="bl-section-hd">📚 Leitura</div>

      <div class="bl-goals-grid">
        <div class="bl-goal-col">
          ${goalBar(readThisWeek, goals.week||0, 'Semana')}
          <input class="bl-goal-inp" id="blGoalWeek" type="number" min="0" max="52" placeholder="meta" value="${goals.week||''}">
        </div>
        <div class="bl-goal-col">
          ${goalBar(readThisMonth, goals.month||0, 'Mês')}
          <input class="bl-goal-inp" id="blGoalMonth" type="number" min="0" max="100" placeholder="meta" value="${goals.month||''}">
        </div>
        <div class="bl-goal-col">
          ${goalBar(readThisYear, goals.year||0, 'Ano')}
          <input class="bl-goal-inp" id="blGoalYear" type="number" min="0" max="500" placeholder="meta" value="${goals.year||''}">
        </div>
      </div>

      <div class="bl-sub-hd">🌟 Lista de Desejos <span class="bl-counts">${wish.length}</span></div>
      <div class="bl-add-row">
        <input class="bl-input" id="blWishInput" placeholder="Adicionar livro..." type="text">
        <button class="bl-add-btn" id="blWishAdd">+</button>
      </div>
      <div class="bl-list">${wishRows}</div>

      <div class="bl-sub-hd" style="margin-top:14px">📖 Já Li <span class="bl-counts">${read.length}</span></div>
      <div class="bl-add-row">
        <input class="bl-input" id="blReadInput" placeholder="Adicionar livro que já leu..." type="text">
        <button class="bl-add-btn bl-add-read" id="blReadAdd">+</button>
      </div>
      <div class="bl-read-list">${readRows}</div>
    </div>`;
}

function openCategoryDetail(name) {
  const cat = allCategories().find(c => c.name === name);
  if (!cat) return;
  const meta = getGroupMeta(name);
  const data = loadCheckData();
  const overlay = document.createElement('div');
  overlay.style.cssText = 'position:fixed;inset:0;z-index:9200;background:rgba(0,0,0,.85);display:flex;align-items:center;justify-content:center;padding:16px;';

  function buildContent() {
    const curMeta = getGroupMeta(name);
    const curData = loadCheckData();

    let widgetHtml = '';
    if (cat.type === 'food') {
      const goal = curMeta.goal || 2000;
      const protGoal = curMeta.protGoal || 110;
      const cur = cat.items.reduce((sum, it) => sum + (curData[`kcal_${it.id}`]||0), 0);
      const totalProt = cat.items.reduce((sum, it) => sum + (curData[`prot_${it.id}`]||0), 0);
      const pctK = Math.min(100, Math.round((cur/goal)*100));
      const pctP = Math.min(100, Math.round((totalProt/protGoal)*100));
      const over = cur > goal;
      const protColor = totalProt >= protGoal ? '#4ade80' : totalProt >= protGoal * 0.7 ? '#ff9500' : '#a78bfa';
      widgetHtml = `
        <div class="cat-detail-widget">
          <div style="display:flex;gap:16px;align-items:flex-end;margin-bottom:4px;">
            <div>
              <div style="font-size:26px;font-weight:900;color:${cat.color};font-variant-numeric:tabular-nums">🔥 ${cur} <span style="font-size:13px;font-weight:400;color:rgba(255,255,255,.4)">/ ${goal} kcal</span></div>
            </div>
            <div style="margin-left:auto;text-align:right;">
              <div style="font-size:20px;font-weight:800;color:${protColor};font-variant-numeric:tabular-nums">💪 ${totalProt}g <span style="font-size:12px;font-weight:400;color:rgba(255,255,255,.35)">/ ${protGoal}g prot</span></div>
            </div>
          </div>
          <div style="height:5px;background:rgba(255,255,255,.08);border-radius:99px;overflow:hidden;margin:6px 0 2px;">
            <div style="height:100%;width:${pctK}%;background:${over?'#ef4444':cat.color};border-radius:99px;transition:width .3s;"></div>
          </div>
          <div style="height:4px;background:rgba(255,255,255,.06);border-radius:99px;overflow:hidden;margin:4px 0 10px;">
            <div style="height:100%;width:${pctP}%;background:${protColor};border-radius:99px;transition:width .3s;"></div>
          </div>
          <div style="display:flex;gap:12px;align-items:center;flex-wrap:wrap;">
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="font-size:12px;color:rgba(255,255,255,.35);">Meta kcal:</span>
              <input id="cdGoalInput" type="number" min="500" max="10000" value="${goal}" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:8px;padding:4px 7px;width:72px;font-size:13px;">
            </div>
            <div style="display:flex;align-items:center;gap:6px;">
              <span style="font-size:12px;color:rgba(255,255,255,.35);">Meta prot (g):</span>
              <input id="cdProtGoalInput" type="number" min="20" max="400" value="${protGoal}" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:8px;padding:4px 7px;width:60px;font-size:13px;">
            </div>
          </div>
          ${groupSparkline(name, goal)}
        </div>`;
    } else if (cat.type === 'exercise') {
      const goal = curMeta.goal || 30;
      const goalSecs = goal * 60;
      const stored = getGroupValue(name);
      const doneFlagKey = `__timerDone_${name}_${today()}`;
      const done = !!localStorage.getItem(doneFlagKey);
      const remaining = done ? 0 : (stored > 0 ? stored : goalSecs);
      const mins = Math.floor(remaining/60), secs = remaining%60;
      const pctE = done ? 100 : Math.min(100, Math.round(((goalSecs - remaining) / goalSecs) * 100));
      const running = !!_groupTimerIntervals[name];
      widgetHtml = `
        <div class="cat-detail-widget">
          <div style="font-size:28px;font-weight:900;color:${done?'#4ade80':cat.color};font-variant-numeric:tabular-nums" id="cdTimerDisplay">${done?'✔ Concluído':fmtExerciseTimer(remaining)} <span style="font-size:14px;font-weight:400;color:rgba(255,255,255,.4)">${done?'':'restante'}</span></div>
          <div style="height:6px;background:rgba(255,255,255,.08);border-radius:99px;overflow:hidden;margin:10px 0 4px;">
            <div style="height:100%;width:${pctE}%;background:${done?'#4ade80':cat.color};border-radius:99px;transition:width .3s;" id="cdTimerBar"></div>
          </div>
          <div style="display:flex;gap:8px;margin-top:10px;flex-wrap:wrap;">
            <button class="cat-w-btn cat-w-add" id="cdTimerToggle"${done?' disabled':''} style="${done?'opacity:.4;cursor:default':''}"> ${running?'⏸ Pausar':'▶ Iniciar'}</button>
            <button class="cat-w-btn" id="cdTimerReset">↻ Reiniciar</button>
          </div>
          <div style="margin-top:12px;display:flex;align-items:center;gap:8px;">
            <span style="font-size:12px;color:rgba(255,255,255,.35);">⏱ Meta:</span>
            <input id="cdGoalInput" type="text" inputmode="numeric" maxlength="5" value="${formatTimeStr(Math.floor(goal/60), goal%60)}" placeholder="MM:SS" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:8px;padding:5px 8px;width:70px;font-size:13px;text-align:center;">
          </div>
          ${groupSparkline(name, goal*60)}
          ${/leitura/i.test(name) || ['📚','📖','📕','📗','📘'].includes(cat.icon) ? _buildBookListHtml(name) : ''}
        </div>`;
    } else if (cat.type === 'sleep') {
      const rawGoal = curMeta.goal || 8;
      const goal = rawGoal > 24 ? Math.round(rawGoal / 60) : rawGoal; // corrige se salvo em minutos
      const stored = getGroupValue(name);
      const hrs = stored ? (stored/60).toFixed(1) : null;
      const pct = stored ? Math.min(100, Math.round((stored/(goal*60))*100)) : 0;
      const sleepEmoji = !stored ? '😴' : pct >= 100 ? '🌟' : pct >= 75 ? '😊' : pct >= 50 ? '😐' : '😪';
      const savedFrom = localStorage.getItem(`__sleepFrom_${today()}`) || '22:00';
      const savedWake = localStorage.getItem(`__sleepWake_${today()}`) || '';

      widgetHtml = `
        <div class="cat-detail-widget sleep-widget">
          <div class="sleep-hero">
            <span class="sleep-hero-emoji">${sleepEmoji}</span>
            <div>
              <div class="sleep-hero-val" style="color:${cat.color}">${hrs ? hrs+'h' : '—'}</div>
              <div class="sleep-hero-meta">/ ${goal}h meta</div>
            </div>
          </div>
          <div class="sleep-bar-wrap">
            <div class="sleep-bar-fill" style="width:${pct}%;background:${cat.color}"></div>
          </div>
          <div class="sleep-inputs-row">
            <div class="sleep-input-block">
              <label class="sleep-input-lbl">🌙 Dormiu</label>
              <input id="cdSleepFrom" class="sleep-time-input" type="text" inputmode="numeric" maxlength="5" placeholder="22:00" value="${savedFrom}">
            </div>
            <div class="sleep-input-sep">→</div>
            <div class="sleep-input-block">
              <label class="sleep-input-lbl">☀️ Acordou</label>
              <input id="cdSleepWake" class="sleep-time-input" type="text" inputmode="numeric" maxlength="5" placeholder="07:00" value="${savedWake}">
            </div>
          </div>
          <div class="sleep-goal-row">
            <label class="sleep-goal-lbl">🎯 Meta</label>
            <div style="display:flex;align-items:center;gap:6px">
              <input id="cdGoalInput" class="sleep-time-input" type="number" min="1" max="24" value="${goal}" style="width:56px">
              <span style="font-size:13px;color:rgba(255,255,255,.4)">horas</span>
            </div>
          </div>
          ${groupSparkline(name, goal*60)}
        </div>`;
    } else if (cat.type === 'water') {
      const goal = curMeta.goal || 2500;
      const waterItem = cat.items.find(i => i.type === 'water' || i.id === 'water');
      const cur = waterItem ? (curData[waterItem.id]||0) : 0;
      const pctW = Math.min(100, Math.round((cur/goal)*100));
      const todayStr2 = today();
      const wlog = loadWaterLog(todayStr2);
      const QTY_OPTIONS = [150, 200, 250, 300, 500, 750, 1000];
      const _wq = parseInt(localStorage.getItem('waterQty') || '250');
      const qtyChips = QTY_OPTIONS.map(q =>
        `<button class="cw-qty-chip${q===_wq?' cw-qty-active':''}" data-qty="${q}">${q}</button>`
      ).join('');
      const historyRows = wlog.length
        ? wlog.slice().reverse().map(e =>
            `<div class="cw-hist-row"><span class="cw-hist-time">${e.time}</span><span class="cw-hist-ml">+${e.ml} ml</span></div>`
          ).join('')
        : `<div style="text-align:center;color:rgba(255,255,255,.25);font-size:12px;padding:8px 0">Nenhum registro hoje</div>`;
      widgetHtml = `
        <div class="cat-detail-widget">
          <div class="cw-amount-row">
            <span class="cw-amount">${cur}</span>
            <span class="cw-amount-sep">/ ${goal} ml</span>
            <button class="cw-meta-btn" id="cdWaterMetaBtn">🎯 Meta</button>
          </div>
          <div id="cdMetaPanel" class="cw-meta-panel" style="display:none">
            <input id="cdGoalInput" type="number" min="500" max="10000" value="${goal}" placeholder="Meta em ml">
            <button class="cw-meta-save" id="cdMetaSave">Salvar</button>
          </div>
          <div style="height:6px;background:rgba(255,255,255,.08);border-radius:99px;overflow:hidden;margin:12px 0 16px;">
            <div style="height:100%;width:${pctW}%;background:${cat.color};border-radius:99px;transition:width .3s;"></div>
          </div>
          <div class="cw-qty-label">Quantidade</div>
          <div class="cw-qty-chips">${qtyChips}
            <button class="cw-qty-chip" id="cdWaterCustomChip">+ outro</button>
          </div>
          <button class="cw-register-btn" id="cdWaterRegister">+ Registrar <span id="cdWaterRegisterQty">${_wq} ml</span></button>
          <button class="cw-hist-toggle" id="cdWaterHistToggle">📋 Histórico de hoje</button>
          <div class="cw-history" id="cdWaterHistory" style="display:none">${historyRows}</div>
          ${groupSparkline(name, goal)}
        </div>`;
    }

    // Check items
    const checkRowsHtml = cat.items.filter(it => it.type !== 'water').map(it => {
      if (cat.type === 'food') {
        const kcal = curData[`kcal_${it.id}`] || 0;
        const checked = kcal > 0;
        const prot = curData[`prot_${it.id}`] || 0;
        return `<div style="display:flex;align-items:center;gap:8px;padding:11px 0;border-top:1px solid rgba(255,255,255,.06);flex-wrap:wrap;">
          <span style="font-size:20px;min-width:24px;text-align:center">${it.icon}</span>
          <span style="flex:1;font-size:14px;color:${checked?'rgba(255,255,255,.85)':'rgba(255,255,255,.5)';min-width:80px}">${it.label}</span>
          <div style="display:flex;align-items:center;gap:5px;">
            <input class="cd-meal-kcal" data-meal="${it.id}" type="number" min="0" max="5000" placeholder="0" value="${kcal||''}" style="background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.1);color:#fff;border-radius:8px;padding:4px 6px;width:58px;font-size:13px;text-align:right;">
            <span style="font-size:11px;color:rgba(255,255,255,.3)">kcal</span>
          </div>
          <div style="display:flex;align-items:center;gap:5px;">
            <input class="cd-meal-prot" data-meal="${it.id}" type="number" min="0" max="300" placeholder="0" value="${prot||''}" style="background:rgba(167,139,250,.1);border:1px solid rgba(167,139,250,.25);color:#c4b5fd;border-radius:8px;padding:4px 6px;width:50px;font-size:13px;text-align:right;">
            <span style="font-size:11px;color:rgba(167,139,250,.5)">g prot</span>
          </div>
        </div>`;
      }
      const checked = !!curData[it.id];
      return `<div class="cd-check-row${checked?' cd-checked':''}" data-id="${it.id}" style="display:flex;align-items:center;gap:12px;padding:12px 0;border-top:1px solid rgba(255,255,255,.06);cursor:pointer;">
        <span style="font-size:20px">${it.icon}</span>
        <span style="flex:1;font-size:14px;color:${checked?'rgba(255,255,255,.9)':'rgba(255,255,255,.6)'}">${it.label}</span>
        ${!PRESET_CATEGORIES.find(p => p.name === name) ? `<button class="cd-del-item" data-itemid="${it.id}" style="background:none;border:none;color:rgba(255,255,255,.18);font-size:16px;cursor:pointer;padding:2px 6px;line-height:1;flex-shrink:0;" title="Remover item">−</button>` : ''}
        <div style="width:22px;height:22px;border-radius:50%;border:2px solid ${checked?'#4ade80':'rgba(255,255,255,.2)'};background:${checked?'#4ade8022':'transparent'};display:flex;align-items:center;justify-content:center;font-size:13px;flex-shrink:0;">${checked?'✔':''}</div>
      </div>`;
    }).join('');

    return `
      <div style="background:#0f0f18;border-radius:24px;border:1px solid ${cat.color}33;width:min(92vw,420px);max-height:88vh;overflow-y:auto;padding:0 0 24px;animation:popIn .25s cubic-bezier(.34,1.4,.64,1) both;">
        <div style="display:flex;align-items:center;justify-content:space-between;padding:20px 20px 0;">
          <div style="display:flex;align-items:center;gap:10px;">
            <span style="font-size:28px">${cat.icon}</span>
            <span style="font-size:18px;font-weight:800;color:#fff">${cat.name}</span>
          </div>
          <button id="cdClose" style="background:rgba(255,255,255,.08);border:none;color:rgba(255,255,255,.5);width:32px;height:32px;border-radius:50%;cursor:pointer;font-size:16px;display:flex;align-items:center;justify-content:center;">✕</button>
        </div>
        <div style="padding:0 20px;">
          ${widgetHtml}
          ${checkRowsHtml ? `<div style="margin-top:4px">${checkRowsHtml}</div>` : ''}
          <div id="cdAddItemRow" style="margin-top:12px;display:none;gap:8px;align-items:center;">
            <input id="cdNewItemEmoji" maxlength="4" placeholder="✅" style="width:42px;text-align:center;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:10px;padding:8px;font-size:18px;">
            <input id="cdNewItemLabel" placeholder="Nome do item (ex: Manhã)" style="flex:1;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.12);color:#fff;border-radius:10px;padding:8px 12px;font-size:14px;">
            <button id="cdNewItemSave" style="background:${cat.color};border:none;color:#fff;border-radius:10px;padding:8px 14px;font-weight:700;cursor:pointer;font-size:13px;">+</button>
          </div>
          ${!PRESET_CATEGORIES.find(p => p.name === name) ? `<button id="cdAddItemBtn" style="margin-top:14px;width:100%;background:rgba(255,255,255,.05);border:1px dashed rgba(255,255,255,.15);color:rgba(255,255,255,.4);border-radius:12px;padding:10px;font-size:13px;cursor:pointer;">+ Adicionar item</button>` : ''}
        </div>
      </div>`;
  }

  function addItemToCat(icon, label) {
    const newItem = { id: Date.now().toString(36), icon: icon || '✅', label, type: 'check' };
    const customs = loadCustomCategories();
    const idx = customs.findIndex(c => c.name === name);
    if (idx >= 0) {
      customs[idx].items = [...(customs[idx].items || []), newItem];
      saveCustomCategories(customs);
    } else {
      // categoria preset — clona como custom com o novo item
      const clone = { ...cat, items: [...cat.items, newItem] };
      customs.push(clone);
      saveCustomCategories(customs);
    }
    rerender();
    renderCheckDaily();
  }

  // overlay backdrop — uma vez só, fora de attachEvents para não duplicar
  overlay.addEventListener('click', e => { if (e.target === overlay) { overlay.remove(); } });

  function attachEvents() {
    document.getElementById('cdClose')?.addEventListener('click', () => { overlay.remove(); });

    // Adicionar item à categoria
    document.getElementById('cdAddItemBtn')?.addEventListener('click', () => {
      const row = document.getElementById('cdAddItemRow');
      if (row) { row.style.display = 'flex'; document.getElementById('cdNewItemLabel')?.focus(); }
      document.getElementById('cdAddItemBtn').style.display = 'none';
    });
    document.getElementById('cdNewItemSave')?.addEventListener('click', () => {
      const icon = document.getElementById('cdNewItemEmoji')?.value.trim() || '✅';
      const label = document.getElementById('cdNewItemLabel')?.value.trim();
      if (!label) return;
      addItemToCat(icon, label);
    });
    document.getElementById('cdNewItemLabel')?.addEventListener('keydown', e => {
      if (e.key === 'Enter') {
        const icon = document.getElementById('cdNewItemEmoji')?.value.trim() || '✅';
        const label = document.getElementById('cdNewItemLabel')?.value.trim();
        if (label) addItemToCat(icon, label);
      }
    });

    // salva meta ao sair do campo (food/exercise/water — sleep tem handler próprio)
    if (cat.type === 'exercise') {
      const goalInp = document.getElementById('cdGoalInput');
      attachTimeInput(goalInp, (val, isBlur) => {
        if (!isBlur) return;
        const { h, m } = parseTimeStr(val);
        const totalMin = h * 60 + m;
        if (totalMin > 0) { setGroupMeta(name, { goal: totalMin }); rerender(); renderCheckDaily(); }
      });
    } else if (cat.type === 'food') {
      document.getElementById('cdGoalInput')?.addEventListener('blur', () => {
        const v = parseInt(document.getElementById('cdGoalInput')?.value);
        if (v > 0) { setGroupMeta(name, { ...getGroupMeta(name), goal: v }); rerender(); renderCheckDaily(); }
      });
      document.getElementById('cdProtGoalInput')?.addEventListener('blur', () => {
        const v = parseInt(document.getElementById('cdProtGoalInput')?.value);
        if (v > 0) { setGroupMeta(name, { ...getGroupMeta(name), protGoal: v }); rerender(); renderCheckDaily(); }
      });
    } else if (cat.type !== 'sleep') {
      document.getElementById('cdGoalInput')?.addEventListener('blur', () => {
        const v = parseInt(document.getElementById('cdGoalInput')?.value);
        if (v > 0) { setGroupMeta(name, { goal: v }); rerender(); renderCheckDaily(); }
      });
    }

    // exercise — countdown timer
    document.getElementById('cdTimerToggle')?.addEventListener('click', () => {
      if (_groupTimerIntervals[name]) {
        // Pausar: salva restante mas limpa o endTime absoluto para não retomar sozinho
        clearInterval(_groupTimerIntervals[name]); delete _groupTimerIntervals[name];
        _clearGTimerLS(name);
        rerender(); return;
      }
      const goalSecs = (getGroupMeta(name).goal || 30) * 60;
      let remaining = getGroupValue(name);
      if (localStorage.getItem(`__timerDone_${name}_${today()}`)) return;
      if (remaining <= 0) remaining = goalSecs;
      _startGroupTimer(name, goalSecs, remaining);
      rerender();
    });
    document.getElementById('cdTimerReset')?.addEventListener('click', () => {
      clearInterval(_groupTimerIntervals[name]); delete _groupTimerIntervals[name];
      _clearGTimerLS(name);
      localStorage.removeItem(`__timerDone_${name}_${today()}`);
      setGroupValue(name, 0); rerender(); renderCheckDaily();
    });

    // book list (apenas categorias de leitura)
    const isReading = cat.type === 'exercise' && (/leitura/i.test(name) || ['📚','📖','📕','📗','📘'].includes(cat.icon));
    if (isReading) {
      function newBookId() { return Date.now().toString(36) + Math.random().toString(36).slice(2,5); }

      // salvar metas ao sair dos campos
      ['blGoalWeek','blGoalMonth','blGoalYear'].forEach(id => {
        document.getElementById(id)?.addEventListener('blur', () => {
          const goals = loadBookGoals(name);
          const w = parseInt(document.getElementById('blGoalWeek')?.value)||0;
          const m = parseInt(document.getElementById('blGoalMonth')?.value)||0;
          const y = parseInt(document.getElementById('blGoalYear')?.value)||0;
          saveBookGoals(name, { week: w||undefined, month: m||undefined, year: y||undefined });
          rerender();
        });
      });

      // adicionar à lista de desejos
      function addToWishlist() {
        const inp = document.getElementById('blWishInput');
        const title = inp?.value.trim();
        if (!title) return;
        const list = loadBookWishlist(name);
        list.push({ id: newBookId(), title });
        saveBookWishlist(name, list);
        rerender();
      }
      document.getElementById('blWishAdd')?.addEventListener('click', addToWishlist);
      document.getElementById('blWishInput')?.addEventListener('keydown', e => { if (e.key==='Enter') addToWishlist(); });

      // check da lista de desejos → move para já li
      overlay.querySelectorAll('.bl-check[data-bid]').forEach(btn => {
        btn.addEventListener('click', () => {
          const bid = btn.dataset.bid;
          let wish = loadBookWishlist(name);
          const book = wish.find(b => b.id === bid);
          if (!book) return;
          saveBookWishlist(name, wish.filter(b => b.id !== bid));
          const read = loadBookRead(name);
          read.push({ id: newBookId(), title: book.title, date: today(), fromWish: true });
          saveBookRead(name, read);
          rerender();
        });
      });

      // remover da lista de desejos
      overlay.querySelectorAll('.bl-wish-rm').forEach(btn => {
        btn.addEventListener('click', () => {
          saveBookWishlist(name, loadBookWishlist(name).filter(b => b.id !== btn.dataset.bid));
          rerender();
        });
      });

      // adicionar manualmente ao já li
      function addToRead() {
        const inp = document.getElementById('blReadInput');
        const title = inp?.value.trim();
        if (!title) return;
        const read = loadBookRead(name);
        read.push({ id: newBookId(), title, date: today(), fromWish: false });
        saveBookRead(name, read);
        rerender();
      }
      document.getElementById('blReadAdd')?.addEventListener('click', addToRead);
      document.getElementById('blReadInput')?.addEventListener('keydown', e => { if (e.key==='Enter') addToRead(); });

      // remover do já li
      overlay.querySelectorAll('.bl-read-rm').forEach(btn => {
        btn.addEventListener('click', () => {
          saveBookRead(name, loadBookRead(name).filter(b => b.id !== btn.dataset.rid));
          rerender();
        });
      });
    }

    // sleep — inputs de texto HH:MM
    function calcSleepFromWake() {
      // Calcula duração pela diferença entre Dormiu e Acordou
      const fromEl = document.getElementById('cdSleepFrom');
      const wakeEl = document.getElementById('cdSleepWake');
      const goalEl = document.getElementById('cdGoalInput');
      if (!fromEl || !wakeEl) return;
      const { h: fH, m: fM } = parseTimeStr(fromEl.value);
      const { h: wH, m: wM } = parseTimeStr(wakeEl.value);
      if (!wakeEl.value || wakeEl.value === '__:__') return;
      let sleepMins = fH * 60 + fM;
      let wakeMins  = wH * 60 + wM;
      let diff = wakeMins - sleepMins;
      if (diff <= 0) diff += 24 * 60; // passou da meia-noite
      const diffH = +(diff / 60).toFixed(1);
      const diffHRounded = Math.round(diffH);
      if (goalEl) goalEl.value = diffHRounded;
      setGroupMeta(name, { goal: diffHRounded }); // salva meta em horas
      localStorage.setItem(`__sleepFrom_${today()}`, formatTimeStr(fH, fM));
      localStorage.setItem(`__sleepWake_${today()}`, formatTimeStr(wH, wM));
      setGroupValue(name, diff);
      renderCheckDaily();
    }
    function calcSleepFromGoal() {
      // Calcula Acordou pela hora de dormir + meta
      const fromEl = document.getElementById('cdSleepFrom');
      const wakeEl = document.getElementById('cdSleepWake');
      const goalEl = document.getElementById('cdGoalInput');
      if (!fromEl) return;
      const { h, m } = parseTimeStr(fromEl.value);
      const goalH = parseFloat(goalEl?.value) || (getGroupMeta(name).goal || 8);
      const sleepMins = h * 60 + m;
      const wakeMins  = (sleepMins + Math.round(goalH * 60)) % (24 * 60);
      const wH = Math.floor(wakeMins / 60), wM = wakeMins % 60;
      if (wakeEl && !wakeEl.value) wakeEl.value = formatTimeStr(wH, wM);
      localStorage.setItem(`__sleepFrom_${today()}`, formatTimeStr(h, m));
      setGroupValue(name, Math.round(goalH * 60));
      renderCheckDaily();
    }
    attachTimeInput(document.getElementById('cdSleepFrom'), (val, isBlur) => {
      const prevVal = getGroupValue(name);
      calcSleepFromGoal();
      if (isBlur && prevVal === 0 && getGroupValue(name) > 0) {
        const goalH = getGroupMeta(name).goal || 8;
        setTimeout(() => celebrateGroupGoal('sleep', cat.name, `${goalH}h de descanso registradas!`), 400);
      }
    });
    attachTimeInput(document.getElementById('cdSleepWake'), (val, isBlur) => {
      const prevVal = getGroupValue(name);
      calcSleepFromWake();
      if (isBlur && prevVal === 0 && getGroupValue(name) > 0) {
        const goalH = getGroupMeta(name).goal || 8;
        setTimeout(() => celebrateGroupGoal('sleep', cat.name, `${goalH}h de descanso registradas!`), 400);
      }
    });
    document.getElementById('cdGoalInput')?.addEventListener('change', () => {
      const v = parseFloat(document.getElementById('cdGoalInput')?.value);
      if (v > 0) { setGroupMeta(name, { goal: v }); calcSleepFromGoal(); rerender(); }
    });
    calcSleepFromGoal();

    // water — novo design
    function getWaterItem() { return cat.items.find(i => i.type === 'water' || i.id === 'water'); }
    function addWater(ml) {
      const wi = getWaterItem();
      if (!wi) { rerender(); return; }
      const goal = (getGroupMeta(name).goal || 2500);
      const d2 = loadCheckData();
      const prev = d2[wi.id] || 0;
      const next = prev + ml;
      d2[wi.id] = next;
      saveCheckData(d2);
      pushWaterLog(today(), ml);
      rerender(); renderCheckDaily();
      if (prev < goal && next >= goal) {
        setTimeout(() => celebrateGroupGoal('water', cat.name, `${next} ml ingeridos!`), 300);
      }
    }
    // quantity chips
    overlay.querySelectorAll('.cw-qty-chip[data-qty]').forEach(chip => {
      chip.addEventListener('click', () => {
        const q = parseInt(chip.dataset.qty);
        localStorage.setItem('waterQty', q);
        rerender();
      });
    });
    document.getElementById('cdWaterCustomChip')?.addEventListener('click', () => {
      showMlPicker(ml => { if (ml > 0) { localStorage.setItem('waterQty', ml); rerender(); } });
    });
    document.getElementById('cdWaterRegister')?.addEventListener('click', () => {
      const q = parseInt(localStorage.getItem('waterQty') || '250');
      addWater(q);
    });
    // meta panel toggle
    document.getElementById('cdWaterMetaBtn')?.addEventListener('click', () => {
      const p = document.getElementById('cdMetaPanel');
      if (p) p.style.display = p.style.display === 'none' ? 'flex' : 'none';
    });
    document.getElementById('cdMetaSave')?.addEventListener('click', () => {
      const v = parseInt(document.getElementById('cdGoalInput')?.value);
      if (v > 0) { setGroupMeta(name, { goal: v }); rerender(); }
    });
    // history toggle
    document.getElementById('cdWaterHistToggle')?.addEventListener('click', () => {
      const h = document.getElementById('cdWaterHistory');
      if (h) h.style.display = h.style.display === 'none' ? 'block' : 'none';
    });

    // meal kcal inputs (food type)
    overlay.querySelectorAll('.cd-meal-kcal').forEach(inp => {
      inp.addEventListener('change', () => {
        const mealId = inp.dataset.meal;
        const v = parseInt(inp.value) || 0;
        const d2 = loadCheckData();
        d2[`kcal_${mealId}`] = v;
        const prevTotal = getGroupValue(name);
        const total = cat.items.reduce((sum, it) => sum + (it.id === mealId ? v : (d2[`kcal_${it.id}`]||0)), 0);
        const foodGoal = getGroupMeta(name).goal || 2000;
        setGroupValue(name, total);
        saveCheckData(d2);
        rerender();
        renderCheckDaily();
        if (prevTotal < foodGoal && total >= foodGoal) {
          setTimeout(() => celebrateGroupGoal('food', cat.name, `${total} kcal registradas!`), 300);
        }
      });
    });

    // proteína por refeição
    overlay.querySelectorAll('.cd-meal-prot').forEach(inp => {
      inp.addEventListener('change', () => {
        const mealId = inp.dataset.meal;
        const v = Math.max(0, parseInt(inp.value) || 0);
        const d2 = loadCheckData();
        d2[`prot_${mealId}`] = v;
        saveCheckData(d2);
        rerender();
        renderCheckDaily();
      });
    });

    // check rows
    overlay.querySelectorAll('.cd-check-row').forEach(row => {
      row.addEventListener('click', e => {
        if (e.target.closest('.cd-del-item')) return;
        const id = row.dataset.id;
        const d2 = loadCheckData();
        d2[id] = d2[id] ? 0 : 1;
        saveCheckData(d2);
        rerender();
        renderCheckDaily();
      });
    });

    overlay.querySelectorAll('.cd-del-item').forEach(btn => {
      btn.addEventListener('click', e => {
        e.stopPropagation();
        const itemId = btn.dataset.itemid;
        const customs = loadCustomCategories();
        const idx = customs.findIndex(c => c.name === name);
        if (idx >= 0) {
          customs[idx].items = customs[idx].items.filter(it => it.id !== itemId);
          saveCustomCategories(customs);
        } else {
          // preset: clona sem o item removido
          const clone = { ...cat, items: cat.items.filter(it => it.id !== itemId) };
          customs.push(clone);
          saveCustomCategories(customs);
        }
        rerender();
        renderCheckDaily();
      });
    });
  }

  function createContent() {
    const div = document.createElement('div');
    div.innerHTML = buildContent();
    return div.firstElementChild;
  }

  function rerender() {
    // limpa conteúdo e recria — o listener do overlay (backdrop) já está instalado e não é removido
    overlay.innerHTML = '';
    overlay.appendChild(createContent());
    attachEvents();
  }

  overlay.appendChild(createContent());
  document.body.appendChild(overlay);
  attachEvents();
  // limpeza ao fechar via rerender (o overlay.addEventListener está acima de attachEvents)
}

// ===================== SOS =====================
let _sosLevel = 0;
let _breathInterval = null;
let _breathRunning = false;
let _groundActive = false;
let _groundStepIdx = 0;
let _sosInited = false;

const BREATH_TECHNIQUES = {
  '478': {
    name: '4-7-8', label: 'Relaxamento profundo',
    phases: [
      { name: 'Inspire', dur: 4, instr: 'Inspire devagar pelo nariz' },
      { name: 'Segure', dur: 7, instr: 'Segure o ar com calma' },
      { name: 'Expire', dur: 8, instr: 'Expire lentamente pela boca' },
    ]
  },
  'box': {
    name: 'Box Breathing', label: 'Foco e controle',
    phases: [
      { name: 'Inspire', dur: 4, instr: 'Inspire pelo nariz' },
      { name: 'Segure', dur: 4, instr: 'Segure o ar' },
      { name: 'Expire', dur: 4, instr: 'Expire pela boca' },
      { name: 'Segure', dur: 4, instr: 'Segure vazio' },
    ]
  },
  'calm': {
    name: '2-4', label: 'Alívio rápido',
    phases: [
      { name: 'Inspire', dur: 2, instr: 'Inspire rápido pelo nariz' },
      { name: 'Expire', dur: 4, instr: 'Expire devagar pela boca' },
    ]
  }
};

const GROUND_STEPS = [
  { num: 5, sense: '👁 Visão',   prompt: 'Nomeie <strong>5 coisas</strong> que você consegue <strong>ver</strong> agora', examples: 'Ex: a parede, sua mão, uma janela, a tela, uma cadeira' },
  { num: 4, sense: '✋ Tato',    prompt: 'Sinta <strong>4 coisas</strong> que você consegue <strong>tocar</strong> ou sentir', examples: 'Ex: a textura da roupa, o chão, o calor da mão, a cadeira' },
  { num: 3, sense: '👂 Audição', prompt: 'Ouça <strong>3 sons</strong> que existem <strong>agora</strong> ao redor', examples: 'Ex: o ventilador, passos, a rua, sua própria respiração' },
  { num: 2, sense: '👃 Olfato',  prompt: 'Perceba <strong>2 cheiros</strong> que você consegue <strong>sentir</strong>', examples: 'Ex: o ar, seu desodorante, comida, café — pode ser leve' },
  { num: 1, sense: '👅 Paladar', prompt: 'Perceba <strong>1 sabor</strong> na sua boca <strong>agora</strong>', examples: 'Ex: o gosto de água, de café, o sabor neutro da boca' },
];

// Escala: 10 = ótimo, 1 = crise
const SOS_LEVEL_DATA = [
  null, // índice 0 não usado
  { emoji:'😰', label:'Crise',         color:'#f87171', tier:'crisis', msg:'Você está em crise. Vamos focar só na respiração agora — um segundo de cada vez.' },
  { emoji:'😨', label:'Muito mal',     color:'#f87171', tier:'crisis', msg:'Está muito difícil. A respiração guiada vai ajudar a sair desse estado agora.' },
  { emoji:'😟', label:'Mal',           color:'#fb923c', tier:'bad',    msg:'Está pesado. Vamos descarregar o que está na cabeça e encontrar um ponto de apoio.' },
  { emoji:'😔', label:'Baixo',         color:'#fb923c', tier:'bad',    msg:'Energia baixa. Uma pequena ação já muda o estado — sem pressão.' },
  { emoji:'😐', label:'Regular',       color:'#fbbf24', tier:'mid',    msg:'Neutro. Pode ser um bom momento para clarear o que realmente importa hoje.' },
  { emoji:'🙂', label:'Ok',            color:'#fbbf24', tier:'mid',    msg:'Razoável. Que tal definir o próximo passo mínimo e ganhar um pouco de tração?' },
  { emoji:'😊', label:'Bem',           color:'#4ade80', tier:'good',   msg:'Você está bem! Aproveite para avançar com intenção no que importa.' },
  { emoji:'😄', label:'Muito bem',     color:'#4ade80', tier:'good',   msg:'Ótimo estado! É hora de agir no que realmente importa hoje.' },
  { emoji:'🤩', label:'Excelente',     color:'#34d399', tier:'great',  msg:'Energia alta — bora! Use esse estado para atacar o que mais importa.' },
  { emoji:'🔥', label:'No limite top', color:'#ff6b00', tier:'great',  msg:'Você está em chamas! Momento perfeito para ir fundo no objetivo mais importante.' },
];

function initSos() {
  if (_sosInited) return;
  _sosInited = true;

  // ---- Sem energia ----
  document.getElementById('btnSosNoEnergy').addEventListener('click', () => {
    document.getElementById('sosNoEnergyOverlay').style.display = 'flex';
  });
  document.getElementById('btnNoEnergyClose').addEventListener('click', () => {
    document.getElementById('sosNoEnergyOverlay').style.display = 'none';
  });
  document.getElementById('sosNoEnergyOverlay').addEventListener('click', e => {
    if (e.target === e.currentTarget) e.currentTarget.style.display = 'none';
  });
  document.querySelectorAll('.sos-neoption').forEach(b => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.sos-neoption').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      const action = b.dataset.action;
      document.getElementById('noEnergyTask60').style.display = action === 'task60' ? '' : 'none';
      if (action !== 'task60') {
        const msgs = { water: '✓ Ótimo. Um copo d\'água já é cuidado.', window: '✓ Ar fresco. Isso importa.', rest: '✓ Descanso sem culpa é produtivo.' };
        showToast(msgs[action] || '', 'success');
        setTimeout(() => { document.getElementById('sosNoEnergyOverlay').style.display = 'none'; }, 1800);
      }
    });
  });
  let _task60Interval = null;
  document.getElementById('btnTask60Start').addEventListener('click', () => {
    const timer = document.getElementById('task60Timer');
    const count = document.getElementById('task60Count');
    document.getElementById('btnTask60Start').style.display = 'none';
    timer.style.display = '';
    let sec = 60;
    count.textContent = sec;
    _task60Interval = setInterval(() => {
      sec--;
      count.textContent = sec;
      if (sec <= 0) {
        clearInterval(_task60Interval);
        count.textContent = '✓';
        setTimeout(() => {
          document.getElementById('sosNoEnergyOverlay').style.display = 'none';
          showToast('60 segundos completos. Você fez!', 'success');
        }, 1200);
      }
    }, 1000);
  });

  // ---- Level buttons ----
  document.querySelectorAll('.sos-lvl').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.sos-lvl').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      _sosLevel = parseInt(btn.dataset.lvl);
      const data = SOS_LEVEL_DATA[_sosLevel];
      if (!data) return;

      // Popup animado de feedback
      showSosLevelPopup(btn, data);

      // Atualiza desc e sugestão abaixo
      const desc = document.getElementById('sosLevelDesc');
      const sug  = document.getElementById('sosSuggestion');
      desc.textContent = `${data.emoji} ${data.label} — ${data.msg}`;
      desc.style.color = data.color;
      sug.style.display = '';

      if (data.tier === 'great' || data.tier === 'good') {
        sug.innerHTML = `<span class="sug-icon">🎯</span> Aproveite — veja <strong>O que realmente importa hoje</strong> ou dê o <strong>Próximo passo mínimo</strong>.`;
        sug.className = 'sos-suggestion sug-low';
      } else if (data.tier === 'mid') {
        sug.innerHTML = `<span class="sug-icon">💪</span> Que tal verificar <strong>O que realmente importa hoje</strong>?`;
        sug.className = 'sos-suggestion sug-low';
        openSosCard('priority');
      } else if (data.tier === 'bad') {
        sug.innerHTML = `<span class="sug-icon">🧠</span> Sugerimos <strong>Descarregar a cabeça</strong> ou <strong>Casa no mínimo viável</strong>.`;
        sug.className = 'sos-suggestion sug-mid';
        openSosCard('braindump');
      } else {
        sug.innerHTML = `<span class="sug-icon">🫁</span> Respira primeiro — a <strong>Respiração guiada</strong> ou <strong>Ancoragem</strong> vão ajudar agora.`;
        sug.className = 'sos-suggestion sug-high';
        openSosCard('breath');
      }
    });
  });

function showSosLevelPopup(anchorBtn, data) {
  let pop = document.getElementById('sosLevelPopup');
  if (!pop) {
    pop = document.createElement('div');
    pop.id = 'sosLevelPopup';
    pop.className = 'sos-lvl-popup';
    document.body.appendChild(pop);
  }
  pop.innerHTML = `<span class="slp-emoji">${data.emoji}</span><span class="slp-label">${data.label}</span>`;
  pop.style.background = data.color + '22';
  pop.style.borderColor = data.color;
  pop.style.color = data.color;

  const rect = anchorBtn.getBoundingClientRect();
  pop.style.left = (rect.left + rect.width / 2) + 'px';
  pop.style.top  = (rect.top + window.scrollY - 60) + 'px';
  pop.classList.remove('slp-anim');
  void pop.offsetWidth;
  pop.classList.add('slp-anim');
}

  // ---- SOS Card Popup ----
  // Garante que o popup existe
  if (!document.getElementById('sosCardPopup')) {
    const pop = document.createElement('div');
    pop.id = 'sosCardPopup';
    pop.className = 'sos-card-popup';
    pop.innerHTML = `
      <div class="scp-backdrop" id="scpBackdrop"></div>
      <div class="scp-sheet" id="scpSheet">
        <div class="scp-handle"></div>
        <div class="scp-header">
          <div class="scp-title" id="scpTitle"></div>
          <button class="scp-close" id="scpClose">✕</button>
        </div>
        <div class="scp-body" id="scpBody"></div>
      </div>`;
    document.body.appendChild(pop);
    document.getElementById('scpBackdrop').addEventListener('click', () => window.closeSosPopup && window.closeSosPopup());
    document.getElementById('scpClose').addEventListener('click', () => window.closeSosPopup && window.closeSosPopup());
  }

  const CARD_TITLES = {
    breath: '🫁 Respiração guiada', ground: '⚓ Ancoragem 5-4-3-2-1',
    braindump: '🧠 Descarregar a cabeça',
    priority: '🎯 O que realmente importa hoje?',
    depers: '🪞 Despersonalização'
  };
  const BODY_MAP = { breath:'sosBreathBody', ground:'sosGroundBody', braindump:'sosBrainDumpBody', priority:'sosPriorityBody', depers:'sosDepersBody' };

  // guarda { parent, nextSibling } para devolver o body ao fechar
  const _bodyOrigin = {};

  function openSosCard(card) {
    window.closeSosPopup && window.closeSosPopup();
    const body = document.getElementById(BODY_MAP[card]);
    if (!body) return;
    document.getElementById('scpTitle').textContent = CARD_TITLES[card] || card;
    // salva posição original
    _bodyOrigin[card] = { parent: body.parentNode, next: body.nextSibling };
    const scpBody = document.getElementById('scpBody');
    scpBody.innerHTML = '';
    scpBody.appendChild(body);
    body.style.removeProperty('display');
    document.getElementById('sosCardPopup').classList.add('open');
    document.body.style.overflow = 'hidden';
  }

  window.closeSosPopup = function() {
    const pop = document.getElementById('sosCardPopup');
    if (!pop || !pop.classList.contains('open')) return;
    // devolve cada body ao seu lugar
    Object.entries(BODY_MAP).forEach(([card, id]) => {
      const body = document.getElementById(id);
      const origin = _bodyOrigin[card];
      if (body && origin) {
        origin.parent.insertBefore(body, origin.next || null);
        body.style.display = 'none';
        delete _bodyOrigin[card];
      }
    });
    pop.classList.remove('open');
    document.getElementById('scpBody').innerHTML = '';
    document.body.style.overflow = '';
  };

  // Card toggles ↑ abrem popup
  document.querySelectorAll('.sos-card-toggle').forEach(btn => {
    btn.addEventListener('click', e => { e.stopPropagation(); openSosCard(btn.dataset.card); });
  });
  document.querySelectorAll('.sos-card-header').forEach(h => {
    h.style.cursor = 'pointer';
    h.addEventListener('click', e => {
      if (e.target.closest('.sos-card-toggle')) return;
      const card = h.closest('.sos-card')?.querySelector('.sos-card-toggle')?.dataset.card;
      if (card) openSosCard(card);
    });
  });

  // ---- Breathing ----
  let _breathTech = '478';
  document.querySelectorAll('.breath-tech').forEach(b => {
    b.addEventListener('click', () => {
      document.querySelectorAll('.breath-tech').forEach(x => x.classList.remove('active'));
      b.classList.add('active');
      _breathTech = b.dataset.tech;
      stopBreath();
    });
  });

  document.getElementById('btnStartBreath').addEventListener('click', () => startBreath(_breathTech));
  document.getElementById('btnStopBreath').addEventListener('click', stopBreath);

  function startBreath(tech) {
    stopBreath();
    _breathRunning = true;
    document.getElementById('btnStartBreath').style.display = 'none';
    document.getElementById('btnStopBreath').style.display = '';
    const technique = BREATH_TECHNIQUES[tech];
    let phaseIdx = 0, count = 0, cycles = 0;
    const circle = document.getElementById('breathCircle');
    const phaseEl = document.getElementById('breathPhase');
    const countEl = document.getElementById('breathCount');
    const instrEl = document.getElementById('breathInstruction');
    const cyclesEl = document.getElementById('breathCycles');

    function nextPhase() {
      if (!_breathRunning) return;
      const phase = technique.phases[phaseIdx];
      phaseEl.textContent = phase.name;
      instrEl.textContent = phase.instr;
      count = phase.dur;
      countEl.textContent = count;

      // Circle animation
      circle.className = 'breath-circle';
      void circle.offsetWidth;
      if (phase.name === 'Inspire') circle.classList.add('breath-expand');
      else if (phase.name === 'Expire') circle.classList.add('breath-contract');
      else circle.classList.add('breath-hold');

      _breathInterval = setInterval(() => {
        if (!_breathRunning) { clearInterval(_breathInterval); return; }
        count--;
        countEl.textContent = count;
        if (count <= 0) {
          clearInterval(_breathInterval);
          phaseIdx = (phaseIdx + 1) % technique.phases.length;
          if (phaseIdx === 0) {
            cycles++;
            cyclesEl.innerHTML = '■'.repeat(cycles) + '<span style="color:rgba(255,255,255,.2)">■'.repeat(Math.max(0, 4-cycles)) + '</span>';
            if (cycles >= 4) { stopBreath(); instrEl.textContent = '✓ Exercício completo. Como você está?'; return; }
          }
          setTimeout(nextPhase, 300);
        }
      }, 1000);
    }
    nextPhase();
  }

  function stopBreath() {
    _breathRunning = false;
    clearInterval(_breathInterval);
    document.getElementById('btnStartBreath').style.display = '';
    document.getElementById('btnStopBreath').style.display = 'none';
    document.getElementById('breathPhase').textContent = 'Preparar';
    document.getElementById('breathCount').textContent = '—';
    document.getElementById('breathCircle').className = 'breath-circle';
  }

  // ---- Grounding ----
  document.getElementById('btnGroundStart').addEventListener('click', () => {
    _groundActive = true;
    _groundStepIdx = 0;
    document.getElementById('btnGroundStart').style.display = 'none';
    document.getElementById('btnGroundNext').style.display = '';
    renderGroundStep();
  });

  document.getElementById('btnGroundNext').addEventListener('click', () => {
    _groundStepIdx++;
    if (_groundStepIdx >= GROUND_STEPS.length) {
      document.getElementById('groundStep').innerHTML = `
        <div class="ground-complete">
          <div style="font-size:48px">✓</div>
          <div style="font-size:18px;font-weight:700;color:#4ade80;margin:8px 0">Você voltou para o presente</div>
          <div style="font-size:14px;color:rgba(255,255,255,.7)">A ancoragem funcionou. Respira. Você está bem.</div>
        </div>`;
      document.getElementById('btnGroundNext').style.display = 'none';
      document.getElementById('btnGroundStart').textContent = '↻ Repetir';
      document.getElementById('btnGroundStart').style.display = '';
      _groundActive = false;
      _groundStepIdx = 0;
    } else {
      renderGroundStep();
    }
  });

  function renderGroundStep() {
    const step = GROUND_STEPS[_groundStepIdx];
    document.getElementById('groundNum').textContent = step.num;
    document.getElementById('groundSense').textContent = step.sense;
    document.getElementById('groundPrompt').innerHTML = step.prompt;
    document.getElementById('groundExamples').textContent = step.examples;
    // Progress dots
    document.getElementById('groundProgress').innerHTML =
      GROUND_STEPS.map((_, i) => `<span class="ground-dot${i < _groundStepIdx ? ' done' : i === _groundStepIdx ? ' active' : ''}"></span>`).join('');
  }

  async function fetchSosStream(mode, text, resultEl, btnEl, btnLabel) {
    btnEl.disabled = true; btnEl.textContent = 'Ignis está pensando...';
    resultEl.style.display = 'none';
    resultEl.innerHTML = '';
    try {
      const r = await fetch('/api/sos', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ message: text, mode, sosLevel: _sosLevel||5 })
      });
      if (!r.ok || !r.body) throw new Error('no stream');
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '', full = '';
      resultEl.innerHTML = '<div class="minstep-card sos-stream-out"></div>';
      resultEl.style.display = '';
      const out = resultEl.querySelector('.sos-stream-out');
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const ch = JSON.parse(raw);
            if (ch.text) { full += ch.text; out.innerHTML = formatMsg(full); }
            if (ch.error) { out.innerHTML = formatMsg(ch.error); }
          } catch {}
        }
      }
    } catch(e) {
      resultEl.innerHTML = `<div class="minstep-card">Foque em uma coisa só. O resto pode esperar.</div>`;
      resultEl.style.display = '';
    }
    btnEl.disabled = false; btnEl.textContent = btnLabel;
  }

  // ---- Brain Dump ----
  let _brainDumpHistory = [];

  async function brainDumpSend(userText) {
    _brainDumpHistory.push({ role: 'user', content: userText });
    const resultEl = document.getElementById('brainDumpResult');
    const inputEl = document.getElementById('brainDumpInput');
    const btnEl = document.getElementById('btnBrainDumpAsk');
    btnEl.disabled = true;
    inputEl.disabled = true;
    inputEl.value = '';
    inputEl.style.height = '';

    // user bubble
    const userBubble = document.createElement('div');
    userBubble.className = 'sos-bubble-user';
    userBubble.textContent = userText;
    resultEl.appendChild(userBubble);
    resultEl.style.display = '';

    try {
      const r = await fetch('/api/sos', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ message: userText, mode: 'braindump', sosLevel: _sosLevel||5, chatHistory: _brainDumpHistory.slice(-10) })
      });
      if (!r.ok || !r.body) throw new Error('no stream');
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '', full = '';
      const msgEl = document.createElement('div');
      msgEl.className = 'minstep-card sos-stream-out sos-bubble-ignis';
      resultEl.appendChild(msgEl);
      resultEl.style.display = '';
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const ch = JSON.parse(raw);
            if (ch.text) { full += ch.text; msgEl.innerHTML = formatMsg(full); }
            if (ch.error) msgEl.innerHTML = formatMsg(ch.error);
          } catch {}
        }
      }
      _brainDumpHistory.push({ role: 'assistant', content: full });
    } catch(e) {
      const errEl = document.createElement('div');
      errEl.className = 'minstep-card';
      errEl.textContent = 'Foque em uma coisa só. O resto pode esperar.';
      resultEl.appendChild(errEl);
      resultEl.style.display = '';
    }
    btnEl.disabled = false;
    inputEl.disabled = false;
    inputEl.focus();
  }

  document.getElementById('btnBrainDumpAsk').addEventListener('click', async () => {
    const text = document.getElementById('brainDumpInput').value.trim();
    if (!text) return;
    if (_brainDumpHistory.length === 0) resultEl_bd_reset();
    await brainDumpSend(text);
  });

  function resultEl_bd_reset() {
    const r = document.getElementById('brainDumpResult');
    r.innerHTML = '';
    r.style.display = 'none';
  }

  document.getElementById('brainDumpInput').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const text = document.getElementById('brainDumpInput').value.trim();
      if (!text) return;
      if (_brainDumpHistory.length === 0) resultEl_bd_reset();
      await brainDumpSend(text);
    }
  });

  document.getElementById('brainDumpInput').addEventListener('input', function() {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 160) + 'px';
  });


  // ---- Despersonalização ----
  const _DEPERS_KEY = '__ignite_depers_profile__';
  let _depersHistory = [];

  function _depersProfileRefresh() {
    let saved = '';
    try { saved = localStorage.getItem(_DEPERS_KEY) || ''; } catch(e) {}
    document.getElementById('depersProfileEmpty').style.display = saved ? 'none' : '';
    const textEl = document.getElementById('depersProfileText');
    textEl.style.display = saved ? '' : 'none';
    textEl.textContent = saved;
    document.getElementById('depersProfileEditArea').style.display = 'none';
    document.getElementById('depersProfileView').style.display = '';
    document.getElementById('btnDepersProfileEdit').textContent = '✏️ Editar';
  }

  _depersProfileRefresh();

  document.getElementById('btnDepersProfileEdit').addEventListener('click', () => {
    const editArea = document.getElementById('depersProfileEditArea');
    const isEditing = editArea.style.display !== 'none';
    if (isEditing) {
      _depersProfileRefresh();
    } else {
      let saved = '';
      try { saved = localStorage.getItem(_DEPERS_KEY) || ''; } catch(e) {}
      document.getElementById('depersProfileInput').value = saved;
      editArea.style.display = '';
      document.getElementById('depersProfileView').style.display = 'none';
      document.getElementById('btnDepersProfileEdit').textContent = '✕ Cancelar';
    }
  });

  document.getElementById('btnDepersProfileSave').addEventListener('click', () => {
    const text = document.getElementById('depersProfileInput').value.trim();
    try { localStorage.setItem(_DEPERS_KEY, text); } catch(e) {}
    _depersProfileRefresh();
    showToast('Perfil salvo!', 'success');
  });

  async function depersSend(userText) {
    let profile = '';
    try { profile = localStorage.getItem(_DEPERS_KEY) || ''; } catch(e) {}
    const fullMessage = profile
      ? `PERFIL DO USUÁRIO (use esses fatos para reconectá-lo à sua identidade):\n${profile}\n\nO que o usuário está sentindo agora:\n${userText}`
      : userText;

    _depersHistory.push({ role: 'user', content: userText });
    const resultEl = document.getElementById('depersResult');
    const inputEl  = document.getElementById('depersInput');
    const btnEl    = document.getElementById('btnDepersHelp');
    btnEl.disabled = true;
    inputEl.disabled = true;
    inputEl.value = '';
    inputEl.style.height = '';

    const userBubble = document.createElement('div');
    userBubble.className = 'sos-bubble-user';
    userBubble.textContent = userText;
    resultEl.appendChild(userBubble);
    resultEl.style.display = '';

    try {
      const r = await fetch('/api/sos', {
        method: 'POST', headers: {'Content-Type':'application/json'},
        body: JSON.stringify({ message: fullMessage, mode: 'depers', sosLevel: _sosLevel||5, chatHistory: _depersHistory.slice(-10) })
      });
      if (!r.ok || !r.body) throw new Error('no stream');
      const reader = r.body.getReader();
      const dec = new TextDecoder();
      let buf = '', full = '';
      const msgEl = document.createElement('div');
      msgEl.className = 'minstep-card sos-stream-out sos-bubble-ignis';
      resultEl.appendChild(msgEl);
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const lines = buf.split('\n');
        buf = lines.pop();
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const raw = line.slice(5).trim();
          if (!raw || raw === '[DONE]') continue;
          try {
            const ch = JSON.parse(raw);
            if (ch.text) { full += ch.text; msgEl.innerHTML = formatMsg(full); }
          } catch {}
        }
      }
      _depersHistory.push({ role: 'assistant', content: full });
    } catch(e) {
      const errEl = document.createElement('div');
      errEl.className = 'minstep-card sos-bubble-ignis';
      errEl.textContent = 'Você é real. Você está aqui. Respira comigo.';
      resultEl.appendChild(errEl);
    }
    btnEl.disabled = false;
    inputEl.disabled = false;
    inputEl.focus();
  }

  document.getElementById('btnDepersHelp').addEventListener('click', async () => {
    const text = document.getElementById('depersInput').value.trim();
    if (!text) return;
    await depersSend(text);
  });

  document.getElementById('depersInput').addEventListener('keydown', async (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      const text = document.getElementById('depersInput').value.trim();
      if (text) await depersSend(text);
    }
  });

  document.getElementById('depersInput').addEventListener('input', function() {
    this.style.height = 'auto';
    this.style.height = Math.min(this.scrollHeight, 160) + 'px';
  });
}



// ---- Dashboard ----
async function renderDashboard() {
  const el = document.getElementById('dashContent');
  el.innerHTML = '<div style="text-align:center;padding:40px;opacity:.5">Carregando...</div>';

  const r = await fetch('/api/goals');
  const goals = await r.json();
  if (!goals.length) {
    el.innerHTML = '<div style="text-align:center;padding:60px 20px;opacity:.5;font-size:15px">Nenhuma meta ainda.<br>Crie metas para ver seus stats!</div>';
    return;
  }

  // helpers
  const today = new Date().toISOString().split('T')[0];
  const daysAgo = n => { const d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().split('T')[0]; };
  const last30 = Array.from({length:30}, (_,i) => daysAgo(29 - i));
  const last7  = last30.slice(-7);

  // streaks globais
  const totalCheckins = goals.reduce((a,g) => a + (g.checkIns||[]).length, 0);
  const doneToday = goals.filter(g => (g.checkIns||[]).includes(today)).length;
  const bestStreak = goals.reduce((m,g) => Math.max(m, g.longestStreak||0), 0);
  const avgStreak = goals.length ? Math.round(goals.reduce((a,g) => a + (g.streak||0), 0) / goals.length) : 0;

  // atividade dos últimos 30 dias (heatmap)
  const actMap = {};
  goals.forEach(g => {
    (g.checkIns||[]).forEach(d => { actMap[d] = (actMap[d]||0) + 1; });
    (g.subcategories||[]).forEach(s => (s.checkIns||[]).forEach(d => { actMap[d] = (actMap[d]||0) + 1; }));
  });
  const maxAct = Math.max(1, ...Object.values(actMap));

  function heatCell(d) {
    const v = actMap[d] || 0;
    const pct = v / maxAct;
    const alpha = pct === 0 ? 0.07 : 0.15 + pct * 0.85;
    const color = pct === 0 ? 'rgba(255,255,255,.07)' : `rgba(255,107,0,${alpha.toFixed(2)})`;
    const dd = d.slice(8);
    return `<div class="dash-heat-cell" style="background:${color}" title="${d}: ${v} check-ins"><span>${dd}</span></div>`;
  }

  // barras por meta (últimos 30 dias)
  function barChart(goal) {
    const allCIs = new Set([...(goal.checkIns||[])]);
    (goal.subcategories||[]).forEach(s => (s.checkIns||[]).forEach(d => allCIs.add(d)));
    const bars = last30.map(d => allCIs.has(d) ? 1 : 0);
    const pct30 = Math.round(bars.reduce((a,b)=>a+b,0) / 30 * 100);
    return { bars, pct30 };
  }

  // sparkline de check-ins diários (soma de todas as metas)
  function globalSparkline() {
    return last30.map(d => actMap[d] || 0);
  }

  const spark = globalSparkline();
  const sparkMax = Math.max(1, ...spark);

  // render
  let html = `
  <div class="dash-header">
    <h2 class="dash-title">📊 Sua Evolução</h2>
    <p class="dash-sub">Últimos 30 dias de fogo</p>
  </div>

  <!-- KPIs -->
  <div class="dash-kpis">
    <div class="dash-kpi">
      <div class="dash-kpi-val">${doneToday}/${goals.length}</div>
      <div class="dash-kpi-label">Metas hoje</div>
    </div>
    <div class="dash-kpi" id="dashCheckKpi">
      <div class="dash-kpi-val" id="dashCheckVal">—</div>
      <div class="dash-kpi-label">Check diário</div>
    </div>
    <div class="dash-kpi">
      <div class="dash-kpi-val">${bestStreak}d</div>
      <div class="dash-kpi-label">Maior streak</div>
    </div>
    <div class="dash-kpi">
      <div class="dash-kpi-val">${totalCheckins}</div>
      <div class="dash-kpi-label">Total check-ins</div>
    </div>
  </div>

  <!-- Sparkline global -->
  <div class="dash-card">
    <div class="dash-card-title">⚡ Atividade diária (30 dias)</div>
    <div class="dash-spark-wrap">
      ${spark.map((v,i) => {
        const h = Math.round(4 + (v/sparkMax)*52);
        const alpha = v === 0 ? 0.1 : 0.3 + (v/sparkMax)*0.7;
        const isToday = i === 29;
        return `<div class="dash-spark-bar${isToday?' dash-spark-today':''}" style="height:${h}px;background:rgba(255,107,0,${alpha})" title="${last30[i]}: ${v}"></div>`;
      }).join('')}
    </div>
    <div class="dash-spark-labels"><span>${last30[0].slice(5)}</span><span>Hoje</span></div>
  </div>

  <!-- Heatmap -->
  <div class="dash-card">
    <div class="dash-card-title">🗓 Heatmap de consistência</div>
    <div class="dash-heat-grid">
      ${last30.map(d => heatCell(d)).join('')}
    </div>
  </div>

  <!-- Reset -->
  <div style="text-align:right;margin-bottom:8px">
    <button id="btnResetCheckins" style="background:rgba(239,68,68,.1);border:1px solid rgba(239,68,68,.25);color:rgba(239,68,68,.7);border-radius:10px;padding:7px 14px;font-size:12px;font-weight:700;cursor:pointer;">🗑 Zerar histórico</button>
  </div>

  <!-- Por meta -->
  <div class="dash-card-title" style="margin:8px 0 12px;font-size:16px;font-weight:700;color:rgba(255,255,255,.9)">🎯 Por categoria</div>
  ${goals.map(g => {
    const { bars, pct30 } = barChart(g);
    const subs = g.subcategories || [];
    const icon = g.icon || '🎯';
    const streak = g.streak || 0;
    const color = streak === 0 ? '#888' : streak < 3 ? '#ff6b00' : streak >= 10 ? '#ffcc00' : '#ff9500';
    return `
    <div class="dash-card dash-goal-card">
      <div class="dash-goal-header">
        <span class="dash-goal-icon">${icon}</span>
        <div class="dash-goal-info">
          <div class="dash-goal-name">${g.title}</div>
          <div class="dash-goal-streak" style="color:${color}">🔥 ${streak} dias seguidos</div>
        </div>
        <div class="dash-pct-ring">
          <svg viewBox="0 0 36 36" width="48" height="48">
            <circle cx="18" cy="18" r="15.9" fill="none" stroke="rgba(255,255,255,.08)" stroke-width="3.2"/>
            <circle cx="18" cy="18" r="15.9" fill="none" stroke="${color}" stroke-width="3.2"
              stroke-dasharray="${pct30} ${100-pct30}" stroke-dashoffset="25" stroke-linecap="round"/>
          </svg>
          <span class="dash-pct-label">${pct30}%</span>
        </div>
      </div>
      <!-- mini bar chart 30 dias -->
      <div class="dash-mini-bars">
        ${bars.map((v,i) => `<div class="dash-mini-bar${v?' done':''}" style="animation-delay:${(i*0.01).toFixed(2)}s" title="${last30[i]}"></div>`).join('')}
      </div>
      ${subs.length ? `
      <div class="dash-subs">
        ${subs.map(s => {
          const sCIs = new Set(s.checkIns||[]);
          const sBars = last30.map(d => sCIs.has(d)?1:0);
          const sPct = Math.round(sBars.reduce((a,b)=>a+b,0)/30*100);
          const ss = s.streak||0;
          return `
          <div class="dash-sub-row">
            <div class="dash-sub-name">${s.name}</div>
            <div class="dash-sub-bars">
              ${sBars.map((v,i)=>`<div class="dash-sub-bar${v?' done':''}" title="${last30[i]}"></div>`).join('')}
            </div>
            <div class="dash-sub-pct">${sPct}%</div>
          </div>`;
        }).join('')}
      </div>` : ''}
    </div>`;
  }).join('')}
  `;

  el.innerHTML = html;

  // Popula progresso do check-in diário
  const _active = loadActiveCategories();
  const _data = loadCheckData();
  let _done = 0, _total = 0;
  _active.forEach(name => {
    const cat = allCategories().find(c => c.name === name);
    if (!cat) return;
    cat.items.forEach(it => { _total++; if (isItemDone(cat, it, _data)) _done++; });
  });
  const kpiEl = document.getElementById('dashCheckVal');
  if (kpiEl) kpiEl.textContent = _total > 0 ? `${_done}/${_total}` : '—';

  document.getElementById('btnResetCheckins')?.addEventListener('click', async () => {
    if (!confirm('Zerar todo o histórico de check-ins e ofensiva? As metas e categorias serão mantidas.')) return;
    const r = await fetch('/api/reset-checkins', { method: 'POST' });
    if (r.ok) {
      // Limpa cache local
      _udCache.checkData = {};
      globalOfensiva = null;
      globalOfensivaDaysLeft = null;
      await _udLoad(); // Recarrega tudo do servidor
      await loadGoals();
      renderDashboard();
      renderCheckDaily();
      renderOfensivaBanner?.();
      showToast('Histórico zerado. Hora de recomeçar! 🔥', 'success');
    } else {
      showToast('Erro ao zerar histórico', 'error');
    }
  });
}

// ---- Init ----
(async () => {
  await _udLoad();
  loadGoals();
  checkAndShowReport();
  // reporta estado do dia ao servidor para ativar freeze da ofensiva se necessario
  setTimeout(() => _reportOfensivaDaily(), 3000);
})();

