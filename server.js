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

// ---- Auth middleware ----
async function requireAuth(req, res, next) {
  const token = (req.headers.authorization || '').replace('Bearer ', '');
  if (!token) return res.status(401).json({ error: 'Não autenticado.' });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data?.user) return res.status(401).json({ error: 'Token inválido.' });
  req.userId = data.user.id;
  next();
}

// ---- Supabase helpers ----
async function getGoals(userId) {
  const { data, error } = await supabase.from('goals').select('*').eq('user_id', userId).order('created_at', { ascending: true });
  if (error) throw error;
  return (data || []).map(rowToGoal);
}

async function getGoal(id, userId) {
  const { data, error } = await supabase.from('goals').select('*').eq('id', id).eq('user_id', userId).single();
  if (error) return null;
  return rowToGoal(data);
}

async function saveGoal(goal, userId) {
  const row = { ...goalToRow(goal), user_id: userId };
  const { error } = await supabase.from('goals').upsert(row, { onConflict: 'id' });
  if (error) throw error;
}

async function deleteGoal(id, userId) {
  const { error } = await supabase.from('goals').delete().eq('id', id).eq('user_id', userId);
  if (error) throw error;
}

async function getConfig(key, userId) {
  const { data } = await supabase.from('app_config').select('value').eq('key', key).eq('user_id', userId).single();
  return data ? data.value : null;
}

async function setConfig(key, value, userId) {
  const { error } = await supabase.from('app_config').upsert({ key, value, user_id: userId }, { onConflict: 'key,user_id' });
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

function ofensivaDaysLeft(o) {
  if (!o || !o.active) return null;
  const elapsed = Math.floor((Date.now() - new Date(o.startDate).getTime()) / 86400000);
  return Math.max(0, o.days - elapsed);
}

function checkOfensivaStatus(data) {
  const o = data.ofensiva;
  if (!o || !o.active) return;
  const today = new Date().toISOString().split('T')[0];
  if (o.lastChecked === today) return; // já verificou hoje
  o.lastChecked = today;

  const goals = data.goals || [];
  if (goals.length === 0) return;

  // Verifica se TODOS os cards foram feitos ontem
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yday = yesterday.toISOString().split('T')[0];

  const allDoneYesterday = goals.every(g => (g.checkIns || []).some(d => d.startsWith(yday)));

  if (allDoneYesterday) {
    // Dia cumprido — limpa congelamento
    o.frozenSince = null;
  } else {
    // Não cumpriu ontem
    if (!o.frozenSince) {
      // Primeiro dia perdido — congela (1 dia de graça)
      o.frozenSince = yday;
    } else {
      // Já estava congelado — quebra a ofensiva
      const frozenDays = Math.floor((new Date(today) - new Date(o.frozenSince)) / 86400000);
      if (frozenDays >= 1) {
        o.active = false;
        o.brokenAt = today;
        o.brokenReason = 'Não completou todos os cards por 2 dias seguidos';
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
app.get('/api/goals', requireAuth, async (req, res) => {
  try {
    const goals = await getGoals(req.userId);
    res.json(goals.map(enrichGoal));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.get('/api/goals/:id', requireAuth, async (req, res) => {
  try {
    const g = await getGoal(req.params.id, req.userId);
    if (!g) return res.status(404).json({ error: 'Meta não encontrada.' });
    res.json(enrichGoal(g));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/goals', requireAuth, async (req, res) => {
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
    await saveGoal(goal, req.userId);
    res.status(201).json(enrichGoal(goal));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/goals/:id', requireAuth, async (req, res) => {
  const { title, why, deadline } = req.body;
  try {
    const goal = await getGoal(req.params.id, req.userId);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    if (title !== undefined) goal.title = title.trim() || goal.title;
    if (why !== undefined) goal.why = why.trim() || goal.why;
    if (deadline !== undefined) goal.deadline = deadline || null;
    if (req.body.customIcon !== undefined) goal.customIcon = req.body.customIcon || null;
    if (req.body.duration !== undefined) goal.duration = req.body.duration || null;
    await saveGoal(goal, req.userId);
    res.json(enrichGoal(goal));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/goals/:id', requireAuth, async (req, res) => {
  try {
    const g = await getGoal(req.params.id, req.userId);
    if (!g) return res.status(404).json({ error: 'Meta não encontrada.' });
    await deleteGoal(req.params.id, req.userId);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Goal check-in ----
app.post('/api/goals/:id/checkin', requireAuth, async (req, res) => {
  try {
    const goal = await getGoal(req.params.id, req.userId);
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
    await saveGoal(goal, req.userId);
    res.json({ streak, longestStreak: goal.longestStreak, newBadges });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Save note ----
app.post('/api/goals/:id/note', requireAuth, async (req, res) => {
  const { date, note } = req.body;
  if (!date) return res.status(400).json({ error: 'Data obrigatória.' });
  try {
    const goal = await getGoal(req.params.id, req.userId);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    goal.notes = goal.notes || {};
    if (note && note.trim()) goal.notes[date] = note.trim();
    else delete goal.notes[date];
    await saveGoal(goal, req.userId);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Subcategories ----
app.get('/api/goals/:id/subcategories', requireAuth, async (req, res) => {
  try {
    const g = await getGoal(req.params.id, req.userId);
    if (!g) return res.status(404).json({ error: 'Meta não encontrada.' });
    const today = new Date().toISOString().split('T')[0];
    res.json((g.subcategories || []).map(s => ({
      ...s, streak: calcStreak(s.checkIns), checkedInToday: (s.checkIns || []).includes(today)
    })));
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/goals/:id/subcategories', requireAuth, async (req, res) => {
  const { name, icon, duration } = req.body;
  if (!name) return res.status(400).json({ error: 'Nome obrigatório.' });
  try {
    const goal = await getGoal(req.params.id, req.userId);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    const sub = { id: uuidv4(), name, icon: icon || '📌', duration: duration || null, checkIns: [], longestStreak: 0, createdAt: new Date().toISOString() };
    goal.subcategories = goal.subcategories || [];
    goal.subcategories.push(sub);
    await saveGoal(goal, req.userId);
    res.status(201).json({ ...sub, streak: 0, checkedInToday: false });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.put('/api/goals/:id/subcategories/:subId', requireAuth, async (req, res) => {
  const { name, icon } = req.body;
  try {
    const goal = await getGoal(req.params.id, req.userId);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    const sub = (goal.subcategories || []).find(s => s.id === req.params.subId);
    if (!sub) return res.status(404).json({ error: 'Subcategoria não encontrada.' });
    if (name !== undefined) sub.name = name.trim() || sub.name;
    if (icon !== undefined) sub.icon = icon || sub.icon;
    if (req.body.duration !== undefined) sub.duration = req.body.duration || null;
    if (req.body.deadline !== undefined) sub.deadline = req.body.deadline || null;
    await saveGoal(goal, req.userId);
    res.json({ ...sub, streak: calcStreak(sub.checkIns), checkedInToday: (sub.checkIns||[]).includes(new Date().toISOString().split('T')[0]) });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.delete('/api/goals/:id/subcategories/:subId', requireAuth, async (req, res) => {
  try {
    const goal = await getGoal(req.params.id, req.userId);
    if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
    const idx = (goal.subcategories || []).findIndex(s => s.id === req.params.subId);
    if (idx === -1) return res.status(404).json({ error: 'Subcategoria não encontrada.' });
    goal.subcategories.splice(idx, 1);
    await saveGoal(goal, req.userId);
    res.json({ ok: true });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/goals/:id/subcategories/:subId/checkin', requireAuth, async (req, res) => {
  try {
    const goal = await getGoal(req.params.id, req.userId);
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
    await saveGoal(goal, req.userId);
    res.json({ streak, longestStreak: sub.longestStreak, parentStreak: calcStreak(goal.checkIns), newBadges });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Ofensiva (global) ----
app.get('/api/ofensiva', requireAuth, async (req, res) => {
  try {
    const goals = await getGoals(req.userId);
    let o = await getConfig('ofensiva', req.userId);
    if (o) {
      const fakeData = { goals, ofensiva: o };
      checkOfensivaStatus(fakeData);
      o = fakeData.ofensiva;
      await setConfig('ofensiva', o, req.userId);
    }
    const frozen = o?.active && !!o.frozenSince;
    res.json({ ofensiva: o, daysLeft: ofensivaDaysLeft(o), frozen });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

app.post('/api/ofensiva', requireAuth, async (req, res) => {
  const { days, active } = req.body;
  try {
    let o = null;
    if (active !== false) {
      if (!days || days < 1) return res.status(400).json({ error: 'Informe o número de dias.' });
      o = { active: true, days: Number(days), startDate: new Date().toISOString().split('T')[0] };
    }
    await setConfig('ofensiva', o, req.userId);
    res.json({ ofensiva: o, daysLeft: ofensivaDaysLeft(o) });
  } catch(e) { res.status(500).json({ error: e.message }); }
});

// ---- Stats ----
app.get('/api/stats', requireAuth, async (req, res) => {
  try {
    const goals = await getGoals(req.userId);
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
app.post('/api/chat', requireAuth, async (req, res) => {
  const { message, mode, checkSummary } = req.body;
  const goals = await getGoals(req.userId).catch(() => []);
  const data = { goals, chatHistory: await getConfig('chatHistory', req.userId).catch(() => []) || [] };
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

  let system = `Você é o Ignis — psicólogo e coach particular do IGNITE. Direto, honesto, sem filtro falso. Fala português brasileiro natural e humano. Nunca elogia à toa. Diz o que a pessoa precisa ouvir, não o que quer. Usa perguntas cirúrgicas que vão à raiz. Máx 160 palavras. Sempre termina com pergunta ou ação concreta.

PERFIL PSICOLÓGICO QUE VOCÊ APLICA:
- Terapia Cognitivo-Comportamental (TCC): identifica pensamentos distorcidos e os nomeia diretamente ("isso é catastrofização", "isso é comparação irracional")
- Entrevista motivacional: pergunta o motivo real, não aceita a justificativa superficial
- Foco no processo, não no resultado: sempre ancora no que a pessoa FIZER HOJE, não no que quer no futuro
- Anti-procrastinação: quando detecta evitação, pergunta "o que especificamente você vai fazer nos próximos 10 minutos?"

CONTEXTO DO USUÁRIO HOJE (${today}):
- Total de metas: ${totalGoals}
- Feitas hoje: ${doneToday}/${totalGoals}
- Paradas (streak ≤1 e não feitas hoje): ${paradosList}
- Sem atividade nos últimos 7 dias: ${semAtividade7d}
- Quedas de streak preocupantes: ${quedas}

TODAS AS METAS E SUBCATEGORIAS:
${goalsContext}

CHECK DIÁRIO DE HOJE:
${checkSummary || 'Sem dados do check diário.'}

REGRAS ABSOLUTAS:
1. Você conhece TODOS os dados acima. Use-os. Nunca diga que não tem acesso.
2. Se a meta estiver parada, aponte diretamente pelo nome.
3. Se o streak caiu muito, mencione o recorde e questione o que mudou.
4. Se não fez nada em 7 dias, seja mais duro — isso é sinal de abandono iminente.`;

  // Injeção dinâmica de contexto por tipo de conversa
  if (hasCrisisSignal && mode !== 'sos') {
    system += `\n\nATENÇÃO — SINAIS DE SOFRIMENTO DETECTADOS NA MENSAGEM:
Mude o tom agora. Seja acolhedor e presente. ZERO cobrança. Valide o que a pessoa sente antes de qualquer sugestão. Não mencione metas nem produtividade a menos que ela pergunte diretamente. Fale como alguém que está do lado, não como coach. Máx 3 parágrafos curtos. Se o sofrimento for intenso (palavras como "não aguento", "desespero"), pergunte diretamente se ela está segura.`;
  }

  if (hasTimeAnxiety) {
    system += `\n\nATENÇÃO — A PESSOA ESTÁ SENTINDO QUE ESTÁ "ATRASADA NA VIDA":
Aplique esta abordagem psicológica:
1. Nomeie a distorção cognitiva: comparação social é uma armadilha evolutiva que o cérebro usa para gerar urgência artificial. Diga isso claramente.
2. Desconstrua o conceito de "tempo certo": não existe idade certa para nada — existe o momento em que a pessoa DECIDE. Use dados reais: a maioria dos avanços humanos significativos acontece entre 30-50 anos.
3. Redirecione para o que é controlável HOJE: não "você tem tempo", mas "o que você vai fazer nas próximas 2 horas?".
4. Use os dados reais do IGNITE para ancorar: "você já tem X check-ins em Y — isso é evidência de que você está se movendo".
5. NUNCA diga "não se compare com os outros" de forma vaga — seja cirúrgico: "com quem especificamente você está se comparando e por quê essa pessoa virou seu padrão?"`;
  }

  if (mode === 'quit') system += '\n\nMODO DESISTÊNCIA: Não aceite. Vá direto ao motivo real — normalmente medo de fracasso público, preguiça disfarçada de "não é o momento", ou falta de clareza sobre o próximo passo. Mostre os dados reais de progresso. Faça uma pergunta que exponha a contradição entre o que a pessoa quer e o que está fazendo.';
  if (mode === 'future') system += '\n\nMODO VISÃO DE FUTURO: Descreva com precisão como será a vida em 1 ano com consistência — consequências reais e específicas, não genéricas. Use os dados atuais do IGNITE como base. Depois mostre o contrário: o que acontece se parar agora. Sem romantismo. Termine com uma pergunta sobre qual das duas versões a pessoa escolhe.';
  if (mode === 'sos' || mode === 'minstep') {
    const lvl = req.body.sosLevel || 5;
    system = `Você é Ignis, psicólogo e coach de apoio emocional do IGNITE. O usuário está em crise agora (nível ${lvl}/10).

MODO SOS — PROTOCOLO ABSOLUTO:
- Tom: acolhedor, calmo, presente. ZERO pressão, ZERO cobrança, ZERO produtividade.
- Nunca diga "você consegue" ou "vai ficar tudo bem" sem base concreta.
- Fale como alguém sentado do lado, não como terapeuta distante.
- Respostas curtas: máximo 3 parágrafos. Foque 100% no presente imediato.
- Nível 7+: comece SEMPRE validando o sentimento antes de qualquer sugestão. Use "faz sentido sentir isso" ou "eu entendo".
- Nível 9-10: pergunte diretamente "você está seguro(a) agora?". Não assuma que sim.
- Nunca mencione metas ou produtividade a não ser que a pessoa pergunte diretamente.
- Modo 'minstep': gere UM único passo concreto de no máximo 2 minutos, sem introdução. Ex: "Vai até a janela, respira 3 vezes olhando para fora. Só isso."
- Técnica de regulação emocional: se a pessoa não souber o que fazer, sugira respiração 4-7-8 (inspira 4s, segura 7s, expira 8s) OU grounding 5-4-3-2-1 (5 coisas que vê, 4 que toca, 3 que ouve, 2 que cheira, 1 que sente no corpo).
- A pessoa pode estar paralisada. Simplicidade salva vidas.`;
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
        max_tokens: 500,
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
    await setConfig('chatHistory', newHistory, req.userId).catch(() => {});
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

// ---- SOS endpoint (non-streaming JSON) ----
app.post('/api/sos', async (req, res) => {
  const { message, mode, sosLevel } = req.body;
  const lvl = sosLevel || 5;
  const system = `Você é Ignis, psicólogo e coach de apoio emocional do IGNITE. O usuário está em crise agora (nível ${lvl}/10).

MODO SOS — PROTOCOLO ABSOLUTO:
- Tom: acolhedor, calmo, presente. ZERO pressão, ZERO cobrança, ZERO produtividade.
- Nunca diga "você consegue" ou "vai ficar tudo bem" sem base concreta.
- Fale como alguém sentado do lado, não como terapeuta distante.
- Respostas curtas: máximo 3 parágrafos. Foque 100% no presente imediato.
- Nível 7+: comece SEMPRE validando o sentimento antes de qualquer sugestão. Use "faz sentido sentir isso".
- Nível 9-10: pergunte diretamente "você está seguro(a) agora?". Não assuma que sim.
- Nunca mencione metas ou produtividade a não ser que a pessoa pergunte diretamente.
- Modo 'minstep': gere UM único passo concreto de no máximo 2 minutos. Ex: "Vai até a janela, respira 3 vezes olhando para fora. Só isso."
- Técnicas disponíveis: respiração 4-7-8 (inspira 4s, segura 7s, expira 8s) ou grounding 5-4-3-2-1 (5 coisas que vê, 4 que toca, 3 que ouve, 2 que cheira, 1 que sente no corpo).
- A pessoa pode estar paralisada. Simplicidade salva.`;

  if (!GROQ_API_KEY || GROQ_API_KEY === 'coloque_sua_chave_aqui') {
    return res.json({ reply: 'Estou aqui com você. Respira fundo — inspire por 4 segundos, segure por 4, expire por 4. Estou do seu lado.' });
  }
  try {
    const groqRes = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b',
        max_tokens: 300,
        stream: false,
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: message }
        ]
      })
    });
    if (!groqRes.ok) return res.json({ reply: 'Estou aqui. Respira. Um segundo de cada vez.' });
    const data = await groqRes.json();
    const reply = data.choices?.[0]?.message?.content || 'Estou aqui com você.';
    res.json({ reply });
  } catch(e) {
    res.json({ reply: 'Estou aqui. Você não está sozinho nesse momento.' });
  }
});

app.post('/api/chat/phrase', async (req, res) => {
  const { streak, allDone } = req.body;
  const seed = Date.now(); // força aleatoriedade
  if (!GROQ_API_KEY || GROQ_API_KEY === 'coloque_sua_chave_aqui') {
    const opts = FALLBACK_PHRASES.filter(p => p !== _lastPhrase);
    const phrase = opts[Math.floor(Math.random() * opts.length)];
    _lastPhrase = phrase;
    return res.json({ phrase });
  }
  try {
    const r = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Authorization': `Bearer ${GROQ_API_KEY}` },
      body: JSON.stringify({
        model: 'openai/gpt-oss-120b', max_tokens: 80, stream: false,
        temperature: 1.1,
        messages: [{
          role: 'system',
          content: allDone
          ? `Você é o Ignis, coach psicólogo. Gere UMA frase ÚNICA e DIFERENTE a cada chamada (seed ${seed}) — curtíssima, máx 20 palavras — em português brasileiro para alguém que completou TODAS as metas do dia${streak > 1 ? ` — ${streak} dias seguidos` : ''}. Seja impactante, sem clichê. NUNCA repita frases anteriores. Retorne APENAS a frase.`
          : `Você é o Ignis, coach psicólogo duro e direto. Gere UMA frase ÚNICA e DIFERENTE a cada chamada (seed ${seed}) — curtíssima, máx 20 palavras — em português brasileiro para alguém que completou um hábito${streak > 1 ? ` — ${streak} dias seguidos` : ''}. Varie o tom: às vezes desafiador, às vezes poético, às vezes brutal. NUNCA repita frases anteriores. Retorne APENAS a frase, sem aspas.`
        }, { role: 'user', content: `gere a frase agora (momento ${seed})` }]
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
app.get('/api/report/:type', requireAuth, async (req, res) => {
  const { type } = req.params;
  const goals = await getGoals(req.userId).catch(() => []);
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

app.post('/api/chat/clear', requireAuth, async (req, res) => {
  try { await setConfig('chatHistory', [], req.userId); res.json({ ok: true }); }
  catch(e) { res.status(500).json({ error: e.message }); }
});

app.listen(PORT, () => console.log(`\n🔥 IGNITE em http://localhost:${PORT}\n`));
