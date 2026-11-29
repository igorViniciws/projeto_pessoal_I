const SUPABASE_URL = 'https://azevtfhxpdckflxhavka.supabase.co';
const SUPABASE_KEY = 'sb_publishable_Y3uYq6ZR-aTAchMLyWvGFw_c7ckqjGQ';

const _sb = supabase.createClient(SUPABASE_URL, SUPABASE_KEY);

let _authToken = null;

function getToken() { return _authToken; }

// Injeta o token em todos os fetch da API
const _origFetch = window.fetch;
window.fetch = function(url, opts = {}) {
  if (typeof url === 'string' && url.startsWith('/api/') && _authToken) {
    opts.headers = { ...(opts.headers || {}), 'Authorization': `Bearer ${_authToken}` };
  }
  return _origFetch(url, opts);
};

function showAuth(view) {
  document.getElementById('authLogin').style.display    = view === 'login'    ? '' : 'none';
  document.getElementById('authRegister').style.display = view === 'register' ? '' : 'none';
  document.getElementById('authReset').style.display    = view === 'reset'    ? '' : 'none';
}

function showApp(show) {
  document.getElementById('authScreen').style.display = show ? 'none' : '';
  document.querySelector('.header').style.display      = show ? ''     : 'none';
  document.querySelector('.bottom-nav').style.display  = show ? ''     : 'none';
  document.querySelector('.main').style.display        = show ? ''     : 'none';
  const fab = document.querySelector('.fab');
  if (fab) fab.style.display = show ? '' : 'none';
}

async function initAuth() {
  showApp(false);
  showAuth('login');

  const { data: { session } } = await _sb.auth.getSession();
  if (session) {
    _authToken = session.access_token;
    showApp(true);
    if (typeof loadGoals === 'function') loadGoals();
    if (typeof loadStats === 'function') loadStats();
  } else {
    document.getElementById('authScreen').style.display = '';
  }

  _sb.auth.onAuthStateChange((event, session) => {
    if (session) {
      _authToken = session.access_token;
      showApp(true);
      if (event === 'SIGNED_IN') {
        if (typeof loadGoals === 'function') loadGoals();
        if (typeof loadStats === 'function') loadStats();
      }
    } else {
      _authToken = null;
      showApp(false);
      document.getElementById('authScreen').style.display = '';
      showAuth('login');
    }
  });

  // Listeners
  document.getElementById('btnLogin').addEventListener('click', async () => {
    const email = document.getElementById('loginEmail').value.trim();
    const pass  = document.getElementById('loginPass').value;
    const err   = document.getElementById('loginError');
    err.textContent = '';
    if (!email || !pass) { err.textContent = 'Preencha e-mail e senha.'; return; }
    document.getElementById('btnLogin').textContent = 'Entrando...';
    const { error } = await _sb.auth.signInWithPassword({ email, password: pass });
    document.getElementById('btnLogin').textContent = 'Entrar';
    if (error) err.textContent = error.message === 'Invalid login credentials' ? 'E-mail ou senha incorretos.' : error.message;
  });

  document.getElementById('btnRegister').addEventListener('click', async () => {
    const email = document.getElementById('regEmail').value.trim();
    const pass  = document.getElementById('regPass').value;
    const pass2 = document.getElementById('regPass2').value;
    const err   = document.getElementById('regError');
    err.textContent = '';
    if (!email || !pass) { err.textContent = 'Preencha todos os campos.'; return; }
    if (pass.length < 6)  { err.textContent = 'Senha mínima de 6 caracteres.'; return; }
    if (pass !== pass2)   { err.textContent = 'As senhas não coincidem.'; return; }
    document.getElementById('btnRegister').textContent = 'Criando...';
    const { error } = await _sb.auth.signUp({ email, password: pass });
    document.getElementById('btnRegister').textContent = 'Criar conta';
    if (error) { err.textContent = error.message; return; }
    err.style.color = '#4ade80';
    err.textContent = 'Conta criada! Verifique seu e-mail para confirmar.';
  });

  document.getElementById('btnReset').addEventListener('click', async () => {
    const email   = document.getElementById('resetEmail').value.trim();
    const err     = document.getElementById('resetError');
    const success = document.getElementById('resetSuccess');
    err.textContent = ''; success.style.display = 'none';
    if (!email) { err.textContent = 'Informe seu e-mail.'; return; }
    document.getElementById('btnReset').textContent = 'Enviando...';
    const redirectTo = window.location.origin;
    const { error } = await _sb.auth.resetPasswordForEmail(email, { redirectTo });
    document.getElementById('btnReset').textContent = 'Enviar link';
    if (error) { err.textContent = error.message; return; }
    success.style.display = '';
  });

  document.getElementById('toRegister').addEventListener('click', () => showAuth('register'));
  document.getElementById('toReset').addEventListener('click',    () => showAuth('reset'));
  document.getElementById('toLogin').addEventListener('click',    () => showAuth('login'));
  document.getElementById('toLogin2').addEventListener('click',   () => showAuth('login'));

  document.getElementById('btnLogout').addEventListener('click', async () => {
    await _sb.auth.signOut();
  });
}

document.addEventListener('DOMContentLoaded', initAuth);
