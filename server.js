require('dotenv').config();
const express = require('express');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data', 'goals.json');
const GROQ_API_KEY = process.env.GROQ_API_KEY;
if (!GROQ_API_KEY || GROQ_API_KEY === 'coloque_sua_chave_aqui') {
  console.warn('\n⚠️  GROQ_API_KEY não configurada! O coach de IA não funcionará.');
  console.warn('   Crie uma chave grátis em console.groq.com e adicione no .env\n');
}

if (!fs.existsSync(path.join(__dirname, 'data'))) fs.mkdirSync(path.join(__dirname, 'data'));
if (!fs.existsSync(DATA_FILE)) fs.writeFileSync(DATA_FILE, JSON.stringify({ goals: [], chatHistory: [], ofensiva: null }));

app.use(express.json());
app.use((req, res, next) => {
  if (/\.(html|js|css)$/.test(req.path) || req.path === '/') {
    res.set('Cache-Control', 'no-store');
  }
  next();
});
app.use(express.static(path.join(__dirname, 'public')));

function readData() { return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')); }
function writeData(data) { fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2)); }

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
app.get('/api/goals', (req, res) => {
  res.json(readData().goals.map(enrichGoal));
});

app.get('/api/goals/:id', (req, res) => {
  const g = readData().goals.find(g => g.id === req.params.id);
  if (!g) return res.status(404).json({ error: 'Meta não encontrada.' });
  res.json(enrichGoal(g));
});

app.post('/api/goals', (req, res) => {
  const { title, category, why, deadline } = req.body;
  if (!title || !category || !why) return res.status(400).json({ error: 'Campos obrigatórios faltando.' });
  const data = readData();
  const { customCategory, duration } = req.body;
  const goal = {
    id: uuidv4(), title, category, why,
    customCategory: customCategory || null,
    duration: duration || null,
    deadline: deadline || null,
    startDate: new Date().toISOString().split('T')[0],
    checkIns: [], longestStreak: 0,
    subcategories: [],
    ofensiva: null,
    createdAt: new Date().toISOString()
  };
  data.goals.push(goal);
  writeData(data);
  res.status(201).json(enrichGoal(goal));
});

app.put('/api/goals/:id', (req, res) => {
  const { title, why, deadline } = req.body;
  const data = readData();
  const goal = data.goals.find(g => g.id === req.params.id);
  if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
  if (title !== undefined) goal.title = title.trim() || goal.title;
  if (why !== undefined) goal.why = why.trim() || goal.why;
  if (deadline !== undefined) goal.deadline = deadline || null;
  if (req.body.customIcon !== undefined) goal.customIcon = req.body.customIcon || null;
  if (req.body.duration !== undefined) goal.duration = req.body.duration || null;
  writeData(data);
  res.json(enrichGoal(goal));
});

app.delete('/api/goals/:id', (req, res) => {
  const data = readData();
  const idx = data.goals.findIndex(g => g.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Meta não encontrada.' });
  data.goals.splice(idx, 1);
  writeData(data);
  res.json({ ok: true });
});

// ---- Goal check-in ----
app.post('/api/goals/:id/checkin', (req, res) => {
  const data = readData();
  const goal = data.goals.find(g => g.id === req.params.id);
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
  writeData(data);
  res.json({ streak, longestStreak: goal.longestStreak, newBadges });
});

// ---- Save note ----
app.post('/api/goals/:id/note', (req, res) => {
  const { date, note } = req.body;
  if (!date) return res.status(400).json({ error: 'Data obrigatória.' });
  const data = readData();
  const goal = data.goals.find(g => g.id === req.params.id);
  if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
  goal.notes = goal.notes || {};
  if (note && note.trim()) goal.notes[date] = note.trim();
  else delete goal.notes[date];
  writeData(data);
  res.json({ ok: true });
});

// ---- Subcategories ----
app.get('/api/goals/:id/subcategories', (req, res) => {
  const g = readData().goals.find(g => g.id === req.params.id);
  if (!g) return res.status(404).json({ error: 'Meta não encontrada.' });
  const today = new Date().toISOString().split('T')[0];
  res.json((g.subcategories || []).map(s => ({
    ...s, streak: calcStreak(s.checkIns), checkedInToday: (s.checkIns || []).includes(today)
  })));
});

app.post('/api/goals/:id/subcategories', (req, res) => {
  const { name, icon } = req.body;
  if (!name) return res.status(400).json({ error: 'Nome obrigatório.' });
  const data = readData();
  const goal = data.goals.find(g => g.id === req.params.id);
  if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
  goal.subcategories = goal.subcategories || [];
  const { duration } = req.body;
  const sub = { id: uuidv4(), name, icon: icon || '📌', duration: duration || null, checkIns: [], longestStreak: 0, createdAt: new Date().toISOString() };
  goal.subcategories.push(sub);
  writeData(data);
  res.status(201).json({ ...sub, streak: 0, checkedInToday: false });
});

app.put('/api/goals/:id/subcategories/:subId', (req, res) => {
  const { name, icon } = req.body;
  const data = readData();
  const goal = data.goals.find(g => g.id === req.params.id);
  if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
  const sub = (goal.subcategories || []).find(s => s.id === req.params.subId);
  if (!sub) return res.status(404).json({ error: 'Subcategoria não encontrada.' });
  if (name !== undefined) sub.name = name.trim() || sub.name;
  if (icon !== undefined) sub.icon = icon || sub.icon;
  if (req.body.duration !== undefined) sub.duration = req.body.duration || null;
  if (req.body.deadline !== undefined) sub.deadline = req.body.deadline || null;
  writeData(data);
  res.json({ ...sub, streak: calcStreak(sub.checkIns), checkedInToday: (sub.checkIns||[]).includes(new Date().toISOString().split('T')[0]) });
});

app.delete('/api/goals/:id/subcategories/:subId', (req, res) => {
  const data = readData();
  const goal = data.goals.find(g => g.id === req.params.id);
  if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
  const idx = (goal.subcategories || []).findIndex(s => s.id === req.params.subId);
  if (idx === -1) return res.status(404).json({ error: 'Subcategoria não encontrada.' });
  goal.subcategories.splice(idx, 1);
  writeData(data);
  res.json({ ok: true });
});

app.post('/api/goals/:id/subcategories/:subId/checkin', (req, res) => {
  const data = readData();
  const goal = data.goals.find(g => g.id === req.params.id);
  if (!goal) return res.status(404).json({ error: 'Meta não encontrada.' });
  const sub = (goal.subcategories || []).find(s => s.id === req.params.subId);
  if (!sub) return res.status(404).json({ error: 'Subcategoria não encontrada.' });
  const today = new Date().toISOString().split('T')[0];
  if ((sub.checkIns || []).includes(today)) return res.status(400).json({ error: 'Check-in já feito hoje.' });
  sub.checkIns = sub.checkIns || [];
  sub.checkIns.push(today);
  const streak = calcStreak(sub.checkIns);
  if (streak > (sub.longestStreak || 0)) sub.longestStreak = streak;
  // Auto check-in the parent goal too
  if (!(goal.checkIns || []).includes(today)) {
    goal.checkIns = goal.checkIns || [];
    goal.checkIns.push(today);
    const gs = calcStreak(goal.checkIns);
    if (gs > (goal.longestStreak || 0)) goal.longestStreak = gs;
  }
  const newBadges = checkBadges(goal);
  writeData(data);
  res.json({ streak, longestStreak: sub.longestStreak, parentStreak: calcStreak(goal.checkIns), newBadges });
});

// ---- Ofensiva (global) ----
app.get('/api/ofensiva', (req, res) => {
  const data = readData();
  checkOfensivaStatus(data);
  writeData(data);
  const o = data.ofensiva || null;
  const frozen = o?.active && !!o.frozenSince;
  res.json({ ofensiva: o, daysLeft: ofensivaDaysLeft(o), frozen });
});

app.post('/api/ofensiva', (req, res) => {
  const data = readData();
  const { days, active } = req.body;
  if (active === false) {
    data.ofensiva = null;
  } else {
    if (!days || days < 1) return res.status(400).json({ error: 'Informe o número de dias.' });
    data.ofensiva = { active: true, days: Number(days), startDate: new Date().toISOString().split('T')[0] };
  }
  writeData(data);
  res.json({ ofensiva: data.ofensiva, daysLeft: ofensivaDaysLeft(data.ofensiva) });
});

// ---- Stats ----
app.get('/api/stats', (req, res) => {
  const data = readData();
  const goals = data.goals;
  const today = new Date().toISOString().split('T')[0];
  res.json({
    totalGoals: goals.length,
    checkedToday: goals.filter(g => (g.checkIns || []).includes(today)).length,
    avgStreak: goals.length ? Math.round(goals.reduce((a, g) => a + calcStreak(g.checkIns), 0) / goals.length) : 0,
    totalCheckIns: goals.reduce((a, g) => a + (g.checkIns?.length || 0), 0)
  });
});

// ---- Chat ----
app.post('/api/chat', async (req, res) => {
  const { message, mode, checkSummary } = req.body;
  const data = readData();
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

  let system = `Você é o Ignis — coach psicólogo particular, direto e sem filtro. Brutalmente honesto. Não aceita desculpa. Quando o usuário se justifica, vai na raiz do problema. Fala português brasileiro natural. Nunca elogia à toa. Diz o que a pessoa precisa ouvir. Usa perguntas cirúrgicas. Máx 130 palavras. Sempre termina com pergunta ou ação concreta.

CONTEXTO DO USUÁRIO HOJE (${today}):
- Total de metas: ${totalGoals}
- Feitas hoje: ${doneToday}/${totalGoals}
- Paradas (streak ≤1 e não feitas hoje): ${paradosList}

TODAS AS METAS E SUBCATEGORIAS:
${goalsContext}

CHECK DIÁRIO DE HOJE:
${checkSummary || 'Sem dados do check diário.'}

INSTRUÇÃO IMPORTANTE: Você conhece TODOS os cards e o check diário acima. Responda com dados reais. Se alguma meta ou item do check estiver pendente, aponte diretamente. Nunca diga que não tem acesso às metas.`;

  if (mode === 'quit') system += '\n\nEle quer desistir. Não aceite. Questione o motivo real — normalmente é medo, preguiça ou falta de clareza, não impossibilidade. Mostre os dados reais de progresso. Seja duro mas preciso, como um bom psicólogo faria.';
  if (mode === 'future') system += '\n\nDescreva com precisão como vai ser a vida dele daqui 1 ano se mantiver consistência — consequências reais, oportunidades reais. Sem romantismo exagerado. Específico, direto, impactante.';
  if (mode === 'sos' || mode === 'minstep') {
    const lvl = req.body.sosLevel || 5;
    system = `Você é Ignis, coach de saúde mental e produtividade do IGNITE. O usuário está em crise de ansiedade agora (nível ${lvl}/10).

MODO SOS — REGRAS ABSOLUTAS:
- Tom: acolhedor, calmo, presente. ZERO pressão, ZERO cobrança.
- Nunca diga "você consegue" de forma vazia ou "vai ficar tudo bem" sem base.
- Fale como alguém que está do lado, não como um motivador.
- Respostas curtas: máximo 3 parágrafos. Foque no presente imediato.
- Se o nível for 7+: comece sempre validando o que a pessoa sente antes de qualquer sugestão.
- Nunca mencione metas ou produtividade a não ser que a pessoa pergunte.
- Se o modo for 'minstep': gere UM passo específico de no máximo 2 minutos, sem introdução longa.
- Lembre: a pessoa pode estar paralisada. Simplicidade é tudo.`;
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
        max_tokens: 400,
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
    data.chatHistory = [...(data.chatHistory || []), { role: 'user', content: message }, { role: 'assistant', content: full }].slice(-40);
    writeData(data);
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
  const system = `Você é Ignis, assistente de apoio emocional do IGNITE. O usuário está em crise de ansiedade agora (nível ${lvl}/10).

MODO SOS — REGRAS ABSOLUTAS:
- Tom: acolhedor, calmo, presente. ZERO pressão, ZERO cobrança.
- Nunca diga "você consegue" de forma vazia ou "vai ficar tudo bem" sem base real.
- Fale como alguém que está do lado, não como um motivador ou terapeuta distante.
- Respostas curtas: máximo 3 parágrafos. Foque no presente imediato.
- Se o nível for 7 ou mais: comece SEMPRE validando o que a pessoa sente antes de qualquer sugestão.
- Nunca mencione metas ou produtividade a não ser que a pessoa pergunte diretamente.
- Se mode for 'minstep': gere UM único passo concreto de no máximo 2 minutos, sem introdução longa. Seja específico.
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
app.get('/api/report/:type', async (req, res) => {
  const { type } = req.params; // daily | weekly | monthly | annual
  const data = readData();
  const goals = data.goals || [];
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
          content: `Você é o Ignis, coach motivacional direto e humano. Analise os dados de ${periodLabel} do usuário e escreva uma análise CURTA (3-5 frases) em português brasileiro. Seja específico sobre o que ele fez, elogie conquistas reais, aponte o que pode melhorar. Sem clichê, sem lista, apenas texto corrido e impactante. Dados:\n${resumo}`
        }, { role: 'user', content: 'gere a análise' }]
      })
    });
    const d = await r.json();
    analysis = d.choices?.[0]?.message?.content?.trim() || '';
  } catch(e) { analysis = ''; }

  res.json({ type, periodLabel, totalCheckins, bestStreak, topGoal: topGoal?.title || null, stats, analysis });
});

app.post('/api/chat/clear', (req, res) => {
  const data = readData(); data.chatHistory = []; writeData(data); res.json({ ok: true });
});

app.listen(PORT, () => console.log(`\n🔥 IGNITE em http://localhost:${PORT}\n`));
