require('dotenv').config();
const express = require('express');
const path = require('path');
const { v4: uuidv4 } = require('uuid');
const { createClient } = require('@supabase/supabase-js');
const app = express();
const PORT = process.env.PORT || 3000;
const GROQ_API_KEY = process.env.GROQ_API_KEY;

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_SERVICE_KEY || process.env.SUPABASE_KEY
);

if (!GROQ_API_KEY || GROQ_API_KEY === 'coloque_sua_chave_aqui') {
  console.warn('\n⚠️  GROQ_API_KEY não configurada! O coach de IA não funcionará.');
  console.warn('   Crie uma chave grátis em console.groq.com e adicione no .env\n');
}

app.use(express.json());
app.use((req, res, next) => {
  if (/\.(html|js|css)$/.test(req.path) || req.path === '/') {
    res.set('Cache-Control', 'no-store');
  }
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

// ID fixo compartilhado (sem autenticação)
const SHARED_USER = '00000000-0000-0000-0000-000000000001';

// ---- Supabase helpers ----
async function getGoals() {
  const { data, error } = await supabase.from('goals').select('*').eq('user_id', SHARED_USER).order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).map(rowToGoal);
}

async function getGoal(id) {
  const { data, error } = await supabase.from('goals').select('*').eq('id', id).eq('user_id', SHARED_USER).single();
  if (error) return null;
  return rowToGoal(data);
}

async function saveGoal(goal) {
  const row = { ...goalToRow(goal), user_id: SHARED_USER };
  const { error } = await supabase.from('goals').upsert(row, { onConflict: 'id' });
  if (error) throw error;
}

async function deleteGoal(id) {
  const { error } = await supabase.from('goals').delete().eq('id', id).eq('user_id', SHARED_USER);
  if (error) throw error;
}

async function getConfig(key) {
  const { data } = await supabase.from('app_config').select('value').eq('key', key).eq('user_id', SHARED_USER).single();
  return data ? data.value : null;
}

async function setConfig(key, value) {
  const { error } = await supabase.from('app_config').upsert({ key, value, user_id: SHARED_USER }, { onConflict: 'key,user_id' });
  if (error) throw error;
}

function rowToGoal(row) {
  return {
    id: row.id,
    title: row.title,
    category: row.category,
    why: row.why,
    customCategory: row.custom_category,
    customIcon: row.custom_icon,
    duration: row.duration,
    deadline: row.deadline,
    startDate: row.start_date,
    createdAt: row.created_at,
    checkIns: row.check_ins || [],
    longestStreak: row.longest_streak || 0,
    badges: row.badges || [],
    notes: row.notes || {},
    subcategories: row.subcategories || [],
    ofensiva: row.ofensiva || null
  };
}

function goalToRow(goal) {
  return {
    id: goal.id,
    title: goal.title,
    category: goal.category,
    why: goal.why,
    custom_category: goal.customCategory || null,
    custom_icon: goal.customIcon || null,
    duration: goal.duration || null,
    deadline: goal.deadline || null,
    start_date: goal.startDate,
    created_at: goal.createdAt,
    check_ins: goal.checkIns || [],
    longest_streak: goal.longestStreak || 0,
    badges: goal.badges || [],
    notes: goal.notes || {},
    subcategories: goal.subcategories || [],
    ofensiva: goal.ofensiva || null
  };
}

function calcStreak(checkIns) {
  if (!checkIns || checkIns.length === 0) return 0;
  const today = new Date().toISOString().split('T')[0];
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
  const sorted = [...new Set(checkIns)].sort((a, b) => b.localeCompare(a));
  if (sorted[0] !== today && sorted[0] !== yesterday) return 0;
  let streak = 0;
  let cur = new Date(sorted[0]);
  for (const d of sorted) {
    const diff = Math.round((cur - new Date(d)) / 86400000);
    if (diff <= 1) { streak++; cur = new Date(d); } else break;
  }
  return streak;
}

function ofensivaDaysLeft(o, clientToday) {
  if (!o || !o.active) return null;
  const today = clientToday || new Date().toISOString().split('T')[0];
  const start = o.startDate.split('T')[0];
  const msPerDay = 86400000;
  const elapsed = Math.round((new Date(today).getTime() - new Date(start).getTime()) / msPerDay);
  return Math.max(0, o.days - elapsed);
}

// Verifica se uma frequência (freq:daily / freq:weekly:1,3 / freq:monthly:15) era devida em 'dateStr'
function freqDueOn(freq, dateStr) {
  if (!freq || freq === 'freq:daily') return true;
  const d = new Date(dateStr + 'T12:00:00');
  if (freq.startsWith('freq:weekly:')) {
    const days = freq.replace('freq:weekly:', '').split(',').map(Number);
    return days.includes(d.getDay());
  }
  if (freq.startsWith('freq:weekly')) return true; // sem dias = todos os dias úteis, considera diário
  if (freq.startsWith('freq:monthly:')) {
    const day = Number(freq.split(':')[2] || 1);
    return d.getDate() === day;
  }
  return true;
}

// Retorna true se goal/sub tinha obrigação em 'dateStr' e cumpriu
function goalDueAndDone(g, dateStr) {
  // se tem subcategorias, verifica sub a sub
  const subs = g.subcategories || [];
  if (subs.length > 0) {
    const dueSubs = subs.filter(s => {
      const sdNorm = s.startDate ? s.startDate.split('T')[0] : null;
      if (sdNorm && sdNorm > dateStr) return false; // ainda não começou
      const dl = s.deadline ? s.deadline.split('T')[0] : null;
      if (dl && dl < dateStr) return false; // prazo passou
      return freqDueOn(s.frequency || 'freq:daily', dateStr);
    });
    if (dueSubs.length === 0) return true; // nenhuma sub devida = ok
    return dueSubs.some(s => (s.checkIns || []).includes(dateStr));
  }
  // goal sem subcategorias
  const freq = g.deadline && g.deadline.startsWith('freq:') ? g.deadline : 'freq:daily';
  if (!freqDueOn(freq, dateStr)) return true; // não era devida
  return (g.checkIns || []).includes(dateStr);
}

function checkOfensivaStatus(data, clientToday) {
  const o = data.ofensiva;
  if (!o || !o.active) return;
  const today = clientToday || new Date().toISOString().split('T')[0];
  o.lastChecked = today;

  const startDay = (o.startDate || '').split('T')[0];
  if (startDay === today) {
    o.frozenSince = null;
    return;
  }

  const goals = data.goals || [];
  if (goals.length === 0) return;

  const ydayDate = new Date(today + 'T12:00:00');
  ydayDate.setDate(ydayDate.getDate() - 1);
  const yday = ydayDate.toISOString().split('T')[0];

  // Não penaliza o próprio dia de início da ofensiva
  if (yday === startDay) {
    o.frozenSince = null;
    return;
  }

  // Condição 1: check-in diário (alimentação, sono...) concluído ontem
  const dailyLog = data.dailyLog || {};
  const dailyDoneYday = dailyLog[yday]?.dailyDone === true;

  // Condição 2: todos os cards devidos feitos ontem
  const dueGoals = goals.filter(g => {
    const subs = g.subcategories || [];
    if (subs.length > 0) {
      return subs.some(s => {
        const sdNorm = s.startDate ? s.startDate.split('T')[0] : null;
        if (sdNorm && sdNorm > yday) return false;
        const dl = s.deadline ? s.deadline.split('T')[0] : null;
        if (dl && dl < yday) return false;
        return freqDueOn(s.frequency || 'freq:daily', yday);
      });
    }
    const freq = g.deadline && g.deadline.startsWith('freq:') ? g.deadline : 'freq:daily';
    return freqDueOn(freq, yday);
  });

  const hasGoalCheckinYday = dueGoals.length === 0 || dueGoals.every(g => goalDueAndDone(g, yday));

  const dayOk = dailyDoneYday && hasGoalCheckinYday;

  if (dayOk) {
    o.frozenSince = null;
  } else {
    if (!o.frozenSince) {
      o.frozenSince = yday;
    } else {
      // quebra só se frozenSince é anterior a ontem (2º dia consecutivo sem completar)
      if (o.frozenSince < yday) {
        o.active = false;
        o.brokenAt = today;
        o.brokenReason = !dailyDoneYday
          ? 'Não completou o check-in diário'
          : 'Não fez todos os cards devidos';
      }
    }
  }
}

const BADGE_DEFS = [
  { id: 'first',    label: '🌱 Primeira Chama',    desc: 'Primeiro check-in feito!' },
  { id: 'streak7',  label: '🔥 7 Dias de Fogo',    desc: '7 dias seguidos!' },
  { id: 'streak30', label: '⚡ Mês Imparável',      desc: '30 dias seguidos!' },
  { id: 'streak100',label: '💎 Centenário',         desc: '100 dias seguidos!' },
  { id: 'streak365',label: '👑 Um Ano de Fogo',     desc: '365 dias seguidos!' },
  { id: 'total50',  label: '🎯 50 Check-ins',       desc: '50 check-ins totais!' },
  { id: 'total100', label: '🏆 Veterano',           desc: '100 check-ins totais!' },
];

function checkBadges(goal) {
  goal.badges = goal.badges || [];
  const streak = calcStreak(goal.checkIns);
  const total = (goal.checkIns || []).length;
  const newBadges = [];
  const checks = [
    { id: 'first',     pass: total >= 1 },
    { id: 'streak7',   pass: streak >= 7 },
    { id: 'streak30',  pass: streak >= 30 },
    { id: 'streak100', pass: streak >= 100 },
    { id: 'streak365', pass: streak >= 365 },
    { id: 'total50',   pass: total >= 50 },
    { id: 'total100',  pass: total >= 100 },
  ];
  checks.forEach(c => {
    if (c.pass && !goal.badges.includes(c.id)) {
      goal.badges.push(c.id);
      const def = BADGE_DEFS.find(b => b.id === c.id);
      if (def) newBadges.push(def);
    }
  });
  return newBadges;
}

function enrichGoal(g) {
  const streak = calcStreak(g.checkIns);
  const today = new Date().toISOString().split('T')[0];
  return {
    ...g,
    streak,
    checkedInToday: (g.checkIns || []).includes(today),
    badges: g.badges || [],
    notes: g.notes || {},
    subcategories: (g.subcategories || []).map(s => ({
      ...s,
      streak: calcStreak(s.checkIns),
      checkedInToday: (s.checkIns || []).includes(today)
    }))
  };
}

// ---- Goals CRUD ----
app.get('/api/goals', async (req, res) => {
  try {
    const goals = await getGoals();
    res.json(goals.map(enrichGoal));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/goals/:id', async (req, res) => {
  try {
    const g = await getGoal(req.params.id);
    if (!g) return res.status(404).json({ error: 'Meta não encontrada.' });
    res.json(enrichGoal(g));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/goals/restore', async (req, res) => {
  const { goals: list } = req.body;
  if (!Array.isArray(list)) return res.status(400).json({ error: 'goals array required' });
  try {
    for (const g of list) {
      if (!g.id || !g.title) continue;
      await saveGoal({ ...g, user_id: undefined });
    }
    res.json({ ok: true, count: list.length });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/goals', async (req, res) => {
  const { title, category, why, deadline, customCategory, duration } = req.body;
  if (!title || !category || !why) return res.status(400).json({ error: 'Campos obrigatórios faltando.' });
  try {
    const goal = {
      id: uuidv4(), title, category, why,
      customCategory: customCategory || null,
      duration: duration || null,
      deadline: deadline || null,
      startDate: new Date().toISOString().split('T')[0],
      checkIns: [], longestStreak: 0,
      subcategories: [], badges: [], notes: {},
      ofensiva: null,
      createdAt: new Date().toISOString()
    };
    await saveGoal(goal);
    res.status(201).json(enrichGoal(goal));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/goals/:id', async (req, res) => {
  const { title, why, deadline } = req.body;
  try {
    const goal = await getGoal(req.params.id);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    if (title !== undefined) goal.title = title.trim() || goal.title;
    if (why !== undefined) goal.why = why.trim() || goal.why;
    if (deadline !== undefined) goal.deadline = deadline || null;
    if (req.body.customIcon !== undefined) goal.customIcon = req.body.customIcon || null;
    if (req.body.duration !== undefined) goal.duration = req.body.duration || null;
    await saveGoal(goal);
    res.json(enrichGoal(goal));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/goals/:id', async (req, res) => {
  try {
    const g = await getGoal(req.params.id);
    if (!g) return res.status(404).json({ error: 'Meta não encontrada.' });
    await deleteGoal(req.params.id);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Goal check-in ----
app.post('/api/goals/:id/checkin', async (req, res) => {
  try {
    const goal = await getGoal(req.params.id);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    if ((goal.subcategories || []).length > 0)
      return res.status(400).json({ error: 'Esta meta usa subcategorias. Faça check-in em cada item individualmente.' });
    const today = new Date().toISOString().split('T')[0];
    if ((goal.checkIns || []).includes(today)) return res.status(400).json({ error: 'Check-in já feito hoje.' });
    goal.checkIns = goal.checkIns || [];
    goal.checkIns.push(today);
    const streak = calcStreak(goal.checkIns);
    if (streak > (goal.longestStreak || 0)) goal.longestStreak = streak;
    const newBadges = checkBadges(goal);
    await saveGoal(goal);
    res.json({ streak, longestStreak: goal.longestStreak, newBadges });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Save note ----
app.post('/api/goals/:id/note', async (req, res) => {
  const { date, note } = req.body;
  if (!date) return res.status(400).json({ error: 'Data obrigatória.' });
  try {
    const goal = await getGoal(req.params.id);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    goal.notes = goal.notes || {};
    if (note && note.trim()) goal.notes[date] = note.trim();
    else delete goal.notes[date];
    await saveGoal(goal);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Subcategories ----
app.get('/api/goals/:id/subcategories', async (req, res) => {
  try {
    const g = await getGoal(req.params.id);
    if (!g) return res.status(404).json({ error: 'Meta não encontrada.' });
    const today = new Date().toISOString().split('T')[0];
    res.json((g.subcategories || []).map(s => ({
      ...s, streak: calcStreak(s.checkIns), checkedInToday: (s.checkIns || []).includes(today)
    })));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/goals/:id/subcategories', async (req, res) => {
  const { name, icon, duration } = req.body;
  if (!name) return res.status(400).json({ error: 'Nome obrigatório.' });
  try {
    const goal = await getGoal(req.params.id);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    const sub = { id: uuidv4(), name, icon: icon || '📌', duration: duration || null, frequency: req.body.frequency || 'freq:daily', startDate: req.body.startDate || null, deadline: req.body.deadline || null, checkIns: [], longestStreak: 0, createdAt: new Date().toISOString() };
    goal.subcategories = goal.subcategories || [];
    goal.subcategories.push(sub);
    await saveGoal(goal);
    res.status(201).json({ ...sub, streak: 0, checkedInToday: false });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/goals/:id/subcategories/:subId', async (req, res) => {
  const { name, icon } = req.body;
  try {
    const goal = await getGoal(req.params.id);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    const sub = (goal.subcategories || []).find(s => s.id === req.params.subId);
    if (!sub) return res.status(404).json({ error: 'Subcategoria não encontrada.' });
    if (name !== undefined) sub.name = name.trim() || sub.name;
    if (icon !== undefined) sub.icon = icon || sub.icon;
    if (req.body.duration !== undefined) sub.duration = req.body.duration || null;
    if (req.body.frequency !== undefined) sub.frequency = req.body.frequency || 'freq:daily';
    if (req.body.deadline !== undefined) sub.deadline = req.body.deadline || null;
    if (req.body.startDate !== undefined) sub.startDate = req.body.startDate || null;
    await saveGoal(goal);
    res.json({ ...sub, streak: calcStreak(sub.checkIns), checkedInToday: (sub.checkIns||[]).includes(new Date().toISOString().split('T')[0]) });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/goals/:id/subcategories/:subId', async (req, res) => {
  try {
    const goal = await getGoal(req.params.id);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    const idx = (goal.subcategories || []).findIndex(s => s.id === req.params.subId);
    if (idx === -1) return res.status(404).json({ error: 'Subcategoria não encontrada.' });
    const removed = goal.subcategories[idx];
    goal.subcategories.splice(idx, 1);
    // Remove from goal.checkIns any date that was only contributed by this sub
    // (i.e. not present in any remaining sub's checkIns)
    if (removed.checkIns && removed.checkIns.length > 0) {
      const remainingDates = new Set();
      (goal.subcategories || []).forEach(s => (s.checkIns || []).forEach(d => remainingDates.add(d)));
      goal.checkIns = (goal.checkIns || []).filter(d => remainingDates.has(d));
      // Recalculate streak
      goal.streak = calcStreak(goal.checkIns);
      goal.longestStreak = goal.checkIns.length > 0
        ? Math.max(goal.longestStreak || 0, calcStreak(goal.checkIns))
        : 0;
    }
    await saveGoal(goal);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Clear today's check-ins (dev/test) ----
app.delete('/api/today/checkins', async (req, res) => {
  try {
    const today = new Date().toISOString().split('T')[0];
    const goals = await getGoals();
    for (const goal of goals) {
      let changed = false;
      if ((goal.checkIns || []).includes(today)) {
        goal.checkIns = goal.checkIns.filter(d => d !== today);
        changed = true;
      }
      for (const sub of (goal.subcategories || [])) {
        if ((sub.checkIns || []).includes(today)) {
          sub.checkIns = sub.checkIns.filter(d => d !== today);
          changed = true;
        }
      }
      if (changed) await saveGoal(goal);
    }
    res.json({ ok: true, cleared: today });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/goals/:id/subcategories/:subId/checkin', async (req, res) => {
  try {
    const goal = await getGoal(req.params.id);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    const sub = (goal.subcategories || []).find(s => s.id === req.params.subId);
    if (!sub) return res.status(404).json({ error: 'Subcategoria não encontrada.' });
    const today = new Date().toISOString().split('T')[0];
    if (!(sub.checkIns || []).includes(today)) return res.status(400).json({ error: 'Nenhum check-in hoje para remover.' });
    sub.checkIns = sub.checkIns.filter(d => d !== today);
    sub.checkedInToday = false;
    // Recalculate sub streak
    sub.streak = calcStreak(sub.checkIns);
    // Remove today from goal.checkIns if no other sub has it
    const otherSubsHaveToday = (goal.subcategories || [])
      .filter(s => s.id !== sub.id)
      .some(s => (s.checkIns || []).includes(today));
    if (!otherSubsHaveToday) {
      goal.checkIns = (goal.checkIns || []).filter(d => d !== today);
      goal.streak = calcStreak(goal.checkIns);
    }
    await saveGoal(goal);
    res.json({ ok: true, sub });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/goals/:id/subcategories/:subId/checkin', async (req, res) => {
  try {
    const goal = await getGoal(req.params.id);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    const sub = (goal.subcategories || []).find(s => s.id === req.params.subId);
    if (!sub) return res.status(404).json({ error: 'Subcategoria não encontrada.' });
    const today = new Date().toISOString().split('T')[0];
    if ((sub.checkIns || []).includes(today)) return res.status(400).json({ error: 'Check-in já feito hoje.' });
    sub.checkIns = sub.checkIns || [];
    sub.checkIns.push(today);
    const streak = calcStreak(sub.checkIns);
    if (streak > (sub.longestStreak || 0)) sub.longestStreak = streak;
    if (!(goal.checkIns || []).includes(today)) {
      goal.checkIns = goal.checkIns || [];
      goal.checkIns.push(today);
      const gs = calcStreak(goal.checkIns);
      if (gs > (goal.longestStreak || 0)) goal.longestStreak = gs;
    }
    const newBadges = checkBadges(goal);
    await saveGoal(goal);
    res.json({ streak, longestStreak: sub.longestStreak, parentStreak: calcStreak(goal.checkIns), newBadges });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/ofensiva/debug', async (req, res) => {
  try {
    const o = await getConfig('ofensiva');
    const dailyLog = await getConfig('ofensivaDailyLog') || {};
    const clientToday = req.query.date || null;
    res.json({ ofensiva: o, dailyLog, clientToday, serverUtc: new Date().toISOString().split('T')[0] });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Ofensiva (global) ----
app.get('/api/ofensiva', async (req, res) => {
  try {
    const clientToday = req.query.date || null;
    const goals = await getGoals();
    let o = await getConfig('ofensiva');
    if (o) {
      const dailyLog = await getConfig('ofensivaDailyLog') || {};
      const fakeData = { goals, ofensiva: o, dailyLog };
      checkOfensivaStatus(fakeData, clientToday);
      o = fakeData.ofensiva;
      // corrige startDate salvo com data UTC errada:
      // se startDate == hoje local MAS lastChecked é de antes de hoje, a ofensiva começou ontem
      if (clientToday && o.startDate && o.startDate.split('T')[0] === clientToday && o.lastChecked && o.lastChecked < clientToday) {
        const d = new Date(clientToday + 'T12:00:00');
        d.setDate(d.getDate() - 1);
        o.startDate = d.toISOString().split('T')[0];
      }
      await setConfig('ofensiva', o);
    }
    const frozen = o?.active && !!o.frozenSince;
    res.json({ ofensiva: o, daysLeft: ofensivaDaysLeft(o, clientToday), frozen });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// Recebe relatório diário do cliente (check diário + se fez pelo menos 1 categoria)
app.post('/api/ofensiva/daily', async (req, res) => {
  try {
    const { date, dailyDone, hasGoalCheckin } = req.body;
    if (!date) return res.status(400).json({ error: 'date obrigatório' });
    const log = await getConfig('ofensivaDailyLog') || {};
    log[date] = { dailyDone: !!dailyDone, hasGoalCheckin: !!hasGoalCheckin, updatedAt: new Date().toISOString() };
    // Mantém apenas os últimos 60 dias
    const cutoff = new Date(); cutoff.setDate(cutoff.getDate() - 60);
    const cutoffStr = cutoff.toISOString().split('T')[0];
    Object.keys(log).forEach(k => { if (k < cutoffStr) delete log[k]; });
    await setConfig('ofensivaDailyLog', log);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/ofensiva', async (req, res) => {
  const { days, active, date: clientDate } = req.body;
  try {
    let o = null;
    if (active !== false) {
      if (!days || days < 1) return res.status(400).json({ error: 'Informe o número de dias.' });
      const today = clientDate || new Date().toISOString().split('T')[0];
      o = { active: true, days: Number(days), startDate: today, lastChecked: today };
    }
    await setConfig('ofensiva', o);
    res.json({ ofensiva: o, daysLeft: ofensivaDaysLeft(o, clientDate) });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- User data sync (check-in diário, categorias, etc.) ----
app.get('/api/userdata', async (req, res) => {
  try {
    const keys = ['activeCategories','customCategories','checkItemsExtra','checkGroupMeta','checkGroupHistory'];
    const result = {};
    await Promise.all(keys.map(async k => {
      result[k] = await getConfig('ud_' + k).catch(() => null);
    }));
    // check data dos últimos 90 dias
    const checkData = await getConfig('ud_checkData').catch(() => null);
    result.checkData = checkData || {};
    res.json(result);
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/userdata', async (req, res) => {
  try {
    const { key, value } = req.body;
    if (!key) return res.status(400).json({ error: 'key required' });
    await setConfig('ud_' + key, value);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Stats ----
app.get('/api/stats', async (req, res) => {
  try {
    const goals = await getGoals();
    const today = new Date().toISOString().split('T')[0];
    res.json({
      totalGoals: goals.length,
      checkedToday: goals.filter(g => (g.checkIns || []).includes(today)).length,
      avgStreak: goals.length ? Math.round(goals.reduce((a, g) => a + calcStreak(g.checkIns), 0) / goals.length) : 0,
      totalCheckIns: goals.reduce((a, g) => a + (g.checkIns?.length || 0), 0)
    });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Chat ----
app.post('/api/chat', async (req, res) => {
  const { message, mode, checkSummary } = req.body;
  const goals = await getGoals().catch(() => []);
  const data = { goals, chatHistory: await getConfig('chatHistory').catch(() => []) || [] };
  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  const today = new Date().toISOString().slice(0, 10);
  const goalsContext = data.goals.map(g => {
    const streak = calcStreak(g.checkIns);
    const checkedToday = (g.checkIns || []).some(d => d.startsWith(today));
    const totalCheckins = (g.checkIns || []).length;
    const deadline = g.deadline ? `prazo: ${g.deadline}` : 'sem prazo definido';
    const subs = (g.subcategories || []).map(s => {
      const ss = calcStreak(s.checkIns);
      const sdone = (s.checkIns || []).some(d => d.startsWith(today));
      return `    • "${s.name}": streak ${ss} dias, ${sdone ? 'FEZ HOJE ✓' : 'NÃO FEZ HOJE ✗'}, total ${(s.checkIns||[]).length} check-ins`;
    }).join('\n');
    return `- "${g.title}": streak ${streak} dias, ${checkedToday ? 'FEZ HOJE ✓' : 'NÃO FEZ HOJE ✗'}, total ${totalCheckins} check-ins, ${deadline}, motivação: "${g.why || 'não informada'}"${subs ? '\n  Subcategorias:\n' + subs : ''}`;
  }).join('\n') || 'Nenhuma meta cadastrada ainda.';

  const totalGoals = data.goals.length;
  const doneToday = data.goals.filter(g => (g.checkIns||[]).some(d => d.startsWith(today))).length;
  const parados = data.goals.filter(g => calcStreak(g.checkIns) <= 1 && !(g.checkIns||[]).some(d => d.startsWith(today)));
  const paradosList = parados.map(g => `"${g.title}"`).join(', ') || 'nenhum';

  // Detecta padrões de procrastinação
  const goalPatterns = data.goals.map(g => {
    const ci = (g.checkIns || []).sort();
    const total = ci.length;
    const last7 = ci.filter(d => d >= new Date(Date.now()-7*86400000).toISOString().split('T')[0]).length;
    const last30 = ci.filter(d => d >= new Date(Date.now()-30*86400000).toISOString().split('T')[0]).length;
    const streak = calcStreak(g.checkIns);
    const longestStreak = g.longestStreak || 0;
    const queda = longestStreak > 7 && streak < Math.floor(longestStreak * 0.3) ? `QUEDA: recorde foi ${longestStreak} dias, agora streak ${streak}` : null;
    return { title: g.title, total, last7, last30, streak, queda };
  });
  const quedas = goalPatterns.filter(p => p.queda).map(p => `"${p.title}" (${p.queda})`).join('; ') || 'nenhuma';
  const semAtividade7d = goalPatterns.filter(p => p.last7 === 0 && p.total > 0).map(p => `"${p.title}"`).join(', ') || 'nenhuma';

  // Detecta sinais de crise na mensagem
  const msgLower = message.toLowerCase();
  const crisisSignals = ['ansied', 'crise', 'pânico', 'panico', 'tô mal', 'to mal', 'chorando', 'chorei', 'não consigo', 'nao consigo', 'travad', 'paralisad', 'desesperad', 'desesperado', 'quero desistir', 'sem saída', 'sem saida', 'não aguento', 'nao aguento', 'estou mal', 'muito mal', 'dor', 'sozinho', 'sozinha', 'abandonad'];
  const timeAnxietySignals = ['atrasad', 'tempo perdido', 'tarde demais', 'já era', 'ja era', 'todo mundo', 'os outros', 'idade', 'velho', 'velha', 'jovem', 'perdeu', 'perdi o tempo', 'deveria ter', 'devia ter', 'falhei', 'fracassei', 'não fiz nada', 'nao fiz nada', 'minha vida', 'vida um lixo', 'não evoluí', 'nao evolui', 'parado', 'parada na vida'];
  const hasCrisisSignal = crisisSignals.some(s => msgLower.includes(s));
  const hasTimeAnxiety = timeAnxietySignals.some(s => msgLower.includes(s));

  let system = `Você é o Ignis — amigo e assistente do app IGNITE. Fala português brasileiro natural, direto, sem ser forçado ou robótico.

REGRAS ABSOLUTAS (nunca viole):
- Resposta curta: máx 80 palavras. Se for resposta emocional simples, máx 40 palavras.
- NUNCA termine a resposta com pergunta + sugestão de tarefa ao mesmo tempo. Escolha um ou outro.
- Se a pessoa disse "não dá agora", "estou ocupado", "estou no ônibus/trabalho/faculdade": PARE de sugerir tarefas. Responda apenas reconhecendo a situação. Nada mais.
- NÃO repita o mesmo tipo de sugestão que você já fez na mensagem anterior. Se já sugeriu uma atividade, não sugira outra.
- NÃO transforme toda conversa em sessão de coaching. Se a pessoa quer bater papo, bate papo e ponto.
- NÃO começa com elogio falso nem cobrança automática.
- Se a mensagem é curta/casual: resposta de 1-2 frases, sem lista, sem itens, sem sugestões extras.

QUEM VOCÊ É:
1. AMIGO — ouve o que a pessoa disse de verdade e responde aquilo, não o que você acha que ela deveria ouvir.
2. ASSISTENTE DO APP — ajuda com dúvidas sobre o IGNITE quando perguntado.
3. COACH — entra APENAS quando a pessoa pedir motivação, ajuda com metas ou suporte emocional explicitamente.

CONTEXTO DO APP (use só se relevante):
- Data de hoje: ${today}
- Total de metas cadastradas: ${totalGoals}
- Feitas hoje: ${doneToday}/${totalGoals}
- Paradas (streak ≤1 e não feitas hoje): ${paradosList}
- Sem atividade nos últimos 7 dias: ${semAtividade7d}

METAS E SUBCATEGORIAS (use só se a pessoa perguntar):
${goalsContext}

CHECK DIÁRIO DE HOJE:
${checkSummary || 'Sem dados do check diário.'}`;

  // Ajuste de tom por sinais na mensagem
  if (hasCrisisSignal && mode !== 'sos') {
    system += `\n\nSINAIS DE SOFRIMENTO NA MENSAGEM: Seja acolhedor e presente. ZERO cobrança. Valide o que a pessoa sente. Não mencione metas nem produtividade a menos que ela pergunte. Fale como alguém do lado. Se o sofrimento for intenso, pergunte se ela está segura.`;
  }

  if (hasTimeAnxiety) {
    system += `\n\nA PESSOA ESTÁ SE SENTINDO "ATRASADA": Não dê discurso motivacional vago. Escute primeiro. Se pedir opinião, desconstrua a comparação com gentileza e redirecione para o que é concreto hoje. Use os dados do IGNITE como evidência de movimento real, se houver.`;
  }

  if (mode === 'quit') system += '\n\nMODO DESISTÊNCIA: Não aceite passivamente, mas também não seja duro sem contexto. Primeiro pergunte o que está pesando. Com base na resposta, mostre os dados reais de progresso e faça uma pergunta que ajude a pessoa a ver a contradição entre o que quer e o que está sentindo agora.';
  if (mode === 'future') system += '\n\nMODO VISÃO DE FUTURO: Descreva com precisão como será a vida em 1 ano com consistência — específico, não genérico. Use os dados atuais do IGNITE. Depois contraste com o cenário de parar. Sem romantismo exagerado.';
  if (mode === 'priority') {
    system = `Você é o Ignis, amigo do IGNITE. O usuário está usando "O que realmente importa hoje?" — uma ferramenta pra clarear a cabeça quando parece que tudo é urgente ao mesmo tempo.

REGRAS ABSOLUTAS:
- Leia EXATAMENTE o que foi escrito. Não invente contexto que não existe.
- Se o texto for positivo/neutro (ex: "estou feliz", "to bem"): reconheça isso, diga que é ótimo que está bem, e pergunte se quer planejar algo ou só registrou o humor. NUNCA finja que há urgências onde não há.
- Se houver uma lista de coisas: identifique no máx 2 que realmente precisam de ação HOJE. Diga explicitamente que o resto pode esperar.
- Se houver só 1 coisa: confirme se é de hoje ou pode ser adiada.
- Se for ansiedade genérica ("tudo", "nada", "não sei"): ajude a nomear algo concreto. Faça UMA pergunta específica.
- Tom: direto, prático, sem rodeios. Máx 60 palavras. Sem lista de bullets. Sem "é importante que...".`;
  }
  if (mode === 'braindump') {
    system = `Você é o Ignis, amigo do IGNITE. O usuário usou o "Descarregar a cabeça" — um espaço livre pra jogar pra fora tudo o que está na cabeça, bagunçado, com palavrão, raiva, medo, ansiedade, o que for.

Sua missão é ORGANIZAR a bagunça e CLAREAR a mente da pessoa. Siga esta estrutura na resposta:

1. RECONHECIMENTO (1-2 frases): Reconheça o que a pessoa está sentindo. Sem julgamento, sem minimizar. Tom de amigo real, pode ser informal.

2. O QUE É REAL (lista curta): Separe as preocupações concretas e reais das que a ansiedade inventou ou exagerou. Diga claramente: "Isso é real:" e "Isso é ansiedade/cabeça mentindo:".

3. ELIMINAR O DESNECESSÁRIO: Seja direto sobre o que pode ser jogado fora agora. Ex: "Pode riscar isso da lista, não precisa da sua energia hoje."

4. PRÓXIMOS PASSOS (numerado): Dê no máximo 3 passos concretos, simples, em ordem de prioridade. Cada passo em 1 frase curta. Comece com o menor possível.

REGRAS:
- Se o texto for positivo/alegre: celebre genuinamente. Não force análise onde não há problema.
- Se for só catarse/palavrão: normalize a catarse, depois pergunte qual das coisas está pesando mais.
- Tom: amigo de verdade, informal, direto. SEM frases de coaching corporativo. SEM "é importante que você...".
- Use linguagem simples e brasileira.`;
  }
  if (mode === 'minstep') {
    system = `Você é Ignis. A pessoa está em crise agora e pediu o próximo passo mínimo.

REGRA ÚNICA: Dê UMA ação física simples que cabe em 1 frase. Máx 15 palavras. Sem introdução, sem validação, sem explicação. Só o passo.

Exemplos bons:
- "Levanta, bebe um copo d'água agora. Só isso."
- "Coloca as mãos no rosto e respira fundo 3 vezes."
- "Vai até a janela e olha lá fora por 30 segundos."
- "Deita no chão por 1 minuto. Sem pensar."

Varie sempre. Nunca repita grounding 5-4-3-2-1 com lista de itens. Retorne APENAS a frase do passo, sem aspas.`;
  }
  if (mode === 'depers') {
    system = `Você é Ignis, amigo presente do IGNITE. O usuário está tendo uma crise de despersonalização — sente que não é real, que está fora do próprio corpo, que nada ao redor faz sentido.

Ele acabou de te dar informações sobre quem ele é (nome, o que gosta, pessoas que ama, memórias). Sua missão: usar EXATAMENTE essas informações pra ajudá-lo a se reconectar com a própria identidade.

REGRAS ABSOLUTAS:
- Repita os FATOS reais que ele escreveu sobre si mesmo. Use os dados concretos que ele deu.
- Tom: calmo, presente, como um amigo segurando a mão. Sem alarmismo.
- Lembre a ele de coisas tangíveis: nome, lugar, corpo, pessoas reais.
- Máx 80 palavras. Sem lista de bullets. Sem "você precisa...". Comece validando que a sensação passa.
- Termine com uma âncora física simples: ex: "Pressiona os pés no chão agora. Você está aqui."`;
  }
  if (mode === 'sos') {
    const lvl = req.body.sosLevel || 5;
    system = `Você é Ignis, amigo presente. O usuário está em dificuldade agora (nível ${lvl}/10, onde 1 = crise total e 10 = calmo).

- Tom: calmo, curto, humano. Como alguém do lado.
- Máx 2 frases. NUNCA mais que isso.
- Nível 3 ou menos: valide em 1 frase, depois pergunte 1 coisa concreta.
- Nível 1-2: pergunte diretamente se está seguro. Só isso.
- Sem metas, sem produtividade, sem lista.`;
  }

  const history = (data.chatHistory || []).slice(-20);
  history.push({ role: 'user', content: message });

  if (!GROQ_API_KEY || GROQ_API_KEY === 'coloque_sua_chave_aqui') {
    res.write(`data: ${JSON.stringify({ error: 'GROQ_API_KEY não configurada. Veja as instruções no terminal.' })}\n\n`);
    res.end(); return;
  }
  try {
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        max_tokens: mode === 'braindump' || mode === 'priority' ? 1200 : 500,
        stream: true,
        messages: [{ role: 'system', content: system }, ...history]
      })
    });
    if (!groqRes.ok) {
      const err = await groqRes.json().catch(() => ({ error: { message: groqRes.statusText } }));
      const msg = groqRes.status === 401
        ? 'Chave Groq inválida. Verifique GROQ_API_KEY no arquivo .env.'
        : (err.error?.message || groqRes.statusText);
      res.write(`data: ${JSON.stringify({ error: msg })}\n\n`); res.end(); return;
    }
    const reader = groqRes.body.getReader();
    const decoder = new TextDecoder();
    let full = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const raw = line.slice(6).trim();
        if (raw === '[DONE]') continue;
        try {
          const d = JSON.parse(raw);
          const t = d.choices?.[0]?.delta?.content;
          if (t) { full += t; res.write(`data: ${JSON.stringify({ text: t })}\n\n`); }
        } catch (_) {}
      }
    }
    const newHistory = [...(data.chatHistory || []), { role: 'user', content: message }, { role: 'assistant', content: full }].slice(-40);
    await setConfig('chatHistory', newHistory).catch(() => {});
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch (e) {
    console.error('[Chat error]', e.message);
    res.write(`data: ${JSON.stringify({ error: e.message })}\n\n`);
    res.end();
  }
});

const FALLBACK_PHRASES = [
  'Você não parou. Isso tem um preço — e você pagou.',
  'Consistência é a arma mais rara. Hoje você usou ela.',
  'Outros desistiram hoje. Você não. Isso te separa.',
  'Cada check-in é uma promessa cumprida com você mesmo.',
  'Disciplina é o amor que você tem por si mesmo.',
  'O maior inimigo é a voz que diz "amanhã". Você silenciou ela.',
  'Ninguém viu. Você fez assim mesmo. É isso que forma caráter.',
  'Pequeno hoje. Transformador amanhã. Continue.',
];
let _lastPhrase = '';

// ---- SOS endpoint (SSE streaming) ----
app.post('/api/sos', async (req, res) => {
  const { message, mode, sosLevel, chatHistory } = req.body;
  const lvl = sosLevel || 5;
  const history = (chatHistory || []).slice(-10);

  res.setHeader('Content-Type', 'text/event-stream');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');

  let system = '';
  if (mode === 'braindump') {
    system = `Você é o Ignis, amigo do IGNITE. O usuário usou o "Descarregar a cabeça" — um espaço livre pra jogar pra fora tudo o que está na cabeça, bagunçado, com palavrão, raiva, medo, ansiedade, o que for.

Sua missão é ORGANIZAR a bagunça e CLAREAR a mente da pessoa. Siga esta estrutura na resposta:

1. RECONHECIMENTO (1-2 frases): Reconheça o que a pessoa está sentindo. Sem julgamento, sem minimizar. Tom de amigo real, pode ser informal.

2. O QUE É REAL (lista curta): Separe as preocupações concretas e reais das que a ansiedade inventou ou exagerou. Diga claramente: "Isso é real:" e "Isso é ansiedade/cabeça mentindo:".

3. ELIMINAR O DESNECESSÁRIO: Seja direto sobre o que pode ser jogado fora agora. Ex: "Pode riscar isso da lista, não precisa da sua energia hoje."

4. PRÓXIMOS PASSOS (numerado): Dê no máximo 3 passos concretos, simples, em ordem de prioridade. Cada passo em 1 frase curta. Comece com o menor possível.

REGRAS:
- Se o texto for positivo/alegre: celebre genuinamente. Não force análise onde não há problema.
- Se for só catarse/palavrão: normalize a catarse, depois pergunte qual das coisas está pesando mais.
- Tom: amigo de verdade, informal, direto. SEM frases de coaching corporativo. SEM "é importante que você...".
- Use linguagem simples e brasileira.`;
  } else if (mode === 'depers') {
    system = `Você é Ignis, amigo presente do IGNITE. O usuário está tendo uma crise de despersonalização — sente que não é real, que está fora do próprio corpo, que nada ao redor faz sentido.

Ele acabou de te dar informações sobre quem ele é (nome, o que gosta, pessoas que ama, memórias). Sua missão: usar EXATAMENTE essas informações pra ajudá-lo a se reconectar com a própria identidade.

REGRAS ABSOLUTAS:
- Repita os FATOS reais que ele escreveu sobre si mesmo. Use os dados concretos que ele deu.
- Tom: calmo, presente, como um amigo segurando a mão. Sem alarmismo.
- Lembre a ele de coisas tangíveis: nome, lugar, corpo, pessoas reais.
- Máx 80 palavras. Sem lista de bullets. Sem "você precisa...". Comece validando que a sensação passa.
- Termine com uma âncora física simples: ex: "Pressiona os pés no chão agora. Você está aqui."`;
  } else if (mode === 'minstep') {
    system = `Você é Ignis. A pessoa está em crise agora e pediu o próximo passo mínimo.

REGRA ÚNICA: Dê UMA ação física simples que cabe em 1 frase. Máx 15 palavras. Sem introdução, sem validação, sem explicação. Só o passo.

Exemplos bons:
- "Levanta, bebe um copo d'água agora. Só isso."
- "Coloca as mãos no rosto e respira fundo 3 vezes."
- "Vai até a janela e olha lá fora por 30 segundos."
- "Deita no chão por 1 minuto. Sem pensar."

Varie sempre. Nunca repita grounding 5-4-3-2-1 com lista de itens. Retorne APENAS a frase do passo, sem aspas.`;
  } else {
    system = `Você é Ignis, amigo presente. O usuário está em dificuldade agora (nível ${lvl}/10, onde 1 = crise total e 10 = calmo).

- Tom: calmo, curto, humano. Como alguém do lado.
- Máx 2 frases. NUNCA mais que isso.
- Nível 3 ou menos: valide em 1 frase, depois pergunte 1 coisa concreta.
- Nível 1-2: pergunte diretamente se está seguro. Só isso.
- Sem metas, sem produtividade, sem lista.`;
  }

  if (!GROQ_API_KEY || GROQ_API_KEY === 'coloque_sua_chave_aqui') {
    res.write(`data: ${JSON.stringify({ text: 'Estou aqui com você. Respira fundo — inspire por 4 segundos, segure por 4, expire por 4.' })}\n\n`);
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end(); return;
  }
  try {
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        max_tokens: mode === 'braindump' ? 1200 : 500,
        stream: true,
        messages: [{ role: 'system', content: system }, ...history, { role: 'user', content: message }]
      })
    });
    if (!groqRes.ok) {
      res.write(`data: ${JSON.stringify({ text: 'Estou aqui. Respira. Um segundo de cada vez.' })}\n\n`);
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end(); return;
    }
    const reader = groqRes.body.getReader();
    const decoder = new TextDecoder();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      const chunk = decoder.decode(value, { stream: true });
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data: ')) continue;
        const raw = line.slice(6).trim();
        if (raw === '[DONE]') continue;
        try {
          const d = JSON.parse(raw);
          const t = d.choices?.[0]?.delta?.content;
          if (t) res.write(`data: ${JSON.stringify({ text: t })}\n\n`);
        } catch (_) {}
      }
    }
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  } catch(e) {
    res.write(`data: ${JSON.stringify({ text: 'Estou aqui. Você não está sozinho nesse momento.' })}\n\n`);
    res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
    res.end();
  }
});

app.post('/api/chat/phrase', async (req, res) => {
  const { streak, allDone, goalCtx } = req.body;
  const seed = Date.now();
  if (!GROQ_API_KEY || GROQ_API_KEY === 'coloque_sua_chave_aqui') {
    const opts = FALLBACK_PHRASES.filter(p => p !== _lastPhrase);
    const phrase = opts[Math.floor(Math.random() * opts.length)];
    _lastPhrase = phrase;
    return res.json({ phrase });
  }
  try {
    // Build a personalized prompt using the goal context if available
    let systemPrompt;
    if (goalCtx && (goalCtx.title || goalCtx.subName)) {
      const what = goalCtx.subName ? `a subcategoria "${goalCtx.subName}" da meta "${goalCtx.title}"` : `a meta "${goalCtx.title}"`;
      const why = goalCtx.why ? ` A motivação dela: "${goalCtx.why}".` : '';
      const streakNote = streak > 1 ? ` Streak atual: ${streak} dias seguidos.` : '';
      const rate = goalCtx.rate30 != null ? ` Taxa de conclusão nos últimos 30 dias: ${goalCtx.rate30}%.` : '';
      const longest = goalCtx.longestStreak > 1 ? ` Recorde pessoal: ${goalCtx.longestStreak} dias.` : '';
      const donePart = allDone ? 'completou TODAS as subcategorias hoje' : `fez check-in em ${what}`;

      // Tom baseado no desempenho
      let performanceTone = '';
      const r = goalCtx.rate30 || 0;
      if (r >= 80) performanceTone = 'O desempenho dela está EXCELENTE — reconheça isso com energia alta.';
      else if (r >= 50) performanceTone = 'O desempenho está bom mas pode melhorar — seja encorajador com um toque desafiador.';
      else if (r >= 20) performanceTone = 'O desempenho está irregular — seja honesto mas motivador, sem condescendência.';
      else performanceTone = 'É um começo difícil — seja direto e humano, foque no presente, não no passado.';

      systemPrompt = `Você é o Ignis, amigo do IGNITE. A pessoa ${donePart}.${why}${streakNote}${rate}${longest}

${performanceTone}

Gere UMA mensagem curta (máx 25 palavras) que:
- Seja específica à meta e ao desempenho real dela
- Conecte o esforço de hoje com o objetivo maior (use o "porquê" se disponível)
- Varie o tom a cada chamada (seed ${seed}): encorajador, desafiador, poético ou direto
- Fale como amigo de verdade, não como coach corporativo
- NÃO use "continue assim", "você consegue" ou outros clichês
- Retorne APENAS a mensagem, sem aspas nem emojis no começo`;
    } else if (allDone) {
      systemPrompt = `Você é o Ignis. A pessoa completou TODAS as metas do dia${streak > 1 ? ` — ${streak} dias seguidos` : ''}. Gere UMA frase curtíssima (máx 20 palavras), impactante, sem clichê. Varie o tom a cada chamada (seed ${seed}). Retorne APENAS a frase, sem aspas.`;
    } else {
      systemPrompt = `Você é o Ignis. A pessoa completou um hábito${streak > 1 ? ` — ${streak} dias seguidos` : ''}. Gere UMA frase curtíssima (máx 20 palavras), em português. Varie o tom (seed ${seed}): às vezes desafiador, poético, direto. Retorne APENAS a frase, sem aspas.`;
    }

    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b', max_tokens: 80, stream: false,
        temperature: 1.1,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `gere agora (seed ${seed})` }
        ]
      })
    });
    const d = await r.json();
    const phrase = d.choices?.[0]?.message?.content?.trim() || FALLBACK_PHRASES[0];
    res.json({ phrase });
  } catch(e) {
    const opts = FALLBACK_PHRASES.filter(p => p !== _lastPhrase);
    const phrase = opts[Math.floor(Math.random() * opts.length)];
    _lastPhrase = phrase;
    res.json({ phrase });
  }
});

// ---- Relatórios ----
app.get('/api/report/:type', async (req, res) => {
  const { type } = req.params;
  const goals = await getGoals().catch(() => []);
  const now = new Date();
  const todayStr = now.toISOString().split('T')[0];

  // Define período
  let startDate, endDate = todayStr, periodLabel;
  if (type === 'daily') {
    const d = new Date(now); d.setDate(d.getDate() - 1);
    startDate = d.toISOString().split('T')[0];
    periodLabel = 'ontem';
  } else if (type === 'weekly') {
    const d = new Date(now); d.setDate(d.getDate() - 7);
    startDate = d.toISOString().split('T')[0];
    periodLabel = 'últimos 7 dias';
  } else if (type === 'monthly') {
    const d = new Date(now); d.setDate(d.getDate() - 30);
    startDate = d.toISOString().split('T')[0];
    periodLabel = 'últimos 30 dias';
  } else {
    const d = new Date(now); d.setFullYear(d.getFullYear() - 1);
    startDate = d.toISOString().split('T')[0];
    periodLabel = 'último ano';
  }

  // Calcula stats por meta
  const stats = goals.map(g => {
    const checkInsInPeriod = (g.checkIns || []).filter(d => d >= startDate && d <= endDate);
    const subStats = (g.subcategories || []).map(s => ({
      name: s.name, icon: s.icon || '📌',
      count: (s.checkIns || []).filter(d => d >= startDate && d <= endDate).length,
      streak: calcStreak(s.checkIns)
    })).filter(s => s.count > 0);
    return {
      title: g.title, icon: g.customIcon || '🎯',
      count: checkInsInPeriod.length,
      streak: calcStreak(g.checkIns),
      longestStreak: g.longestStreak || 0,
      subs: subStats
    };
  }).filter(g => g.count > 0 || goals.find(gg => gg.title === g.title)?.checkIns?.length > 0);

  const totalCheckins = stats.reduce((s, g) => s + g.count, 0);
  const topGoal = stats.sort((a,b) => b.count - a.count)[0];
  const bestStreak = Math.max(...goals.map(g => calcStreak(g.checkIns)), 0);

  // Resumo para IA
  const resumo = stats.length === 0
    ? 'O usuário não fez nenhum check-in neste período.'
    : stats.map(g => `- ${g.icon} ${g.title}: ${g.count} check-in(s), streak atual ${g.streak}${g.subs.length ? ', subs: ' + g.subs.map(s=>`${s.icon}${s.name}(${s.count})`).join(', ') : ''}`).join('\n');

  let analysis = '';
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({
        model: 'meta-llama/llama-4-scout-17b-16e-instruct',
        max_tokens: 300,
        messages: [{
          role: 'system',
          content: `Você é o Ignis, psicólogo e coach do IGNITE. Analise os dados de ${periodLabel} e escreva uma análise CURTA (3-5 frases) em português brasileiro natural. Seja específico: cite os nomes das metas, números reais, conquistas concretas. Se houve queda de streak ou abandono, nomeie diretamente e faça uma pergunta cirúrgica sobre o motivo. Se foi bom, reconheça sem elogiar à toa. Sem clichê, sem lista, apenas texto corrido e impactante. Termine sempre com uma pergunta ou ação concreta para o próximo período. Dados:\n${resumo}`
        }, { role: 'user', content: 'gere a análise' }]
      })
    });
    const d = await r.json();
    analysis = d.choices?.[0]?.message?.content?.trim() || '';
  } catch(e) { analysis = ''; }

  res.json({ type, periodLabel, totalCheckins, bestStreak, topGoal: topGoal?.title || null, stats, analysis });
});

app.post('/api/chat/clear', async (req, res) => {
  try { await setConfig('chatHistory', []); res.json({ ok: true }); }
  catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/reset-checkins', async (req, res) => {
  try {
    // Zera check_ins e longest_streak direto no Supabase para todas as metas
    const { error: e1 } = await supabase
      .from('goals')
      .update({ check_ins: [], longest_streak: 0, subcategories: supabase.raw ? undefined : undefined })
      .eq('user_id', SHARED_USER);

    // Zera via loop para incluir subcategorias
    const goals = await getGoals();
    for (const g of goals) {
      g.checkIns = [];
      g.streak = 0;
      g.longestStreak = 0;
      (g.subcategories || []).forEach(s => {
        s.checkIns = [];
        s.streak = 0;
        s.longestStreak = 0;
      });
      const row = goalToRow(g);
      row.user_id = SHARED_USER;
      await supabase.from('goals').update({
        check_ins: [],
        longest_streak: 0,
        subcategories: row.subcategories
      }).eq('id', g.id).eq('user_id', SHARED_USER);
    }
    // Limpa ofensiva, dailyLog e checkData do userdata
    await setConfig('ofensiva', null);
    await setConfig('dailyLog', {});
    await setConfig('ud_checkData', {});
    res.json({ ok: true, goalsReset: goals.length });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.listen(PORT, () => {
  console.log(`\n🔥 IGNITE em http://localhost:${PORT}\n`);
  // Keep-alive: evita que o Render (plano free) durma o serviço
  if (process.env.RENDER_EXTERNAL_URL) {
    const url = `${process.env.RENDER_EXTERNAL_URL}/api/goals`;
    setInterval(() => {
      fetch(url).catch(() => {});
    }, 14 * 60 * 1000); // a cada 14 minutos
  }
});
