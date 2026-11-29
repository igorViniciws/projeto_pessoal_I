-- Cole isso no Supabase SQL Editor e clique em "Run"

CREATE TABLE IF NOT EXISTS goals (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  category TEXT,
  why TEXT,
  custom_category TEXT,
  custom_icon TEXT,
  duration TEXT,
  deadline TEXT,
  start_date TEXT,
  created_at TEXT,
  check_ins JSONB DEFAULT '[]',
  longest_streak INT DEFAULT 0,
  badges JSONB DEFAULT '[]',
  notes JSONB DEFAULT '{}',
  subcategories JSONB DEFAULT '[]',
  ofensiva JSONB
);

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value JSONB NOT NULL DEFAULT '{}'
);

-- Insere configs iniciais
INSERT INTO app_config (key, value) VALUES ('chatHistory', '[]') ON CONFLICT (key) DO NOTHING;
INSERT INTO app_config (key, value) VALUES ('ofensiva', 'null') ON CONFLICT (key) DO NOTHING;

-- Desabilita RLS (app pessoal, sem autenticação de usuários)
ALTER TABLE goals DISABLE ROW LEVEL SECURITY;
ALTER TABLE app_config DISABLE ROW LEVEL SECURITY;
