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
  document.querySelectorAll('.main').forEach(el => el.style.display = show ? '' : 'none');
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
    if (error) {
      if (error.message === 'Invalid login credentials') {
        err.textContent = 'E-mail ou senha incorretos.';
        document.getElementById('loginResend').style.display = '';
      } else if (error.message.includes('Email not confirmed')) {
        err.textContent = 'Confirme seu e-mail antes de fazer login.';
        document.getElementById('loginResend').style.display = '';
      } else {
        err.textContent = error.message;
      }
    } else {
      document.getElementById('loginResend').style.display = 'none';
    }
  });

  document.getElementById('btnRegister').addEventListener('click', async () => {
    const name      = document.getElementById('regName').value.trim();
    const email     = document.getElementById('regEmail').value.trim();
    const birthDate = document.getElementById('regBirthDate').value;
    const pass      = document.getElementById('regPass').value;
    const pass2     = document.getElementById('regPass2').value;
    const err       = document.getElementById('regError');
    err.textContent = '';
    if (!name)        { err.textContent = 'Informe seu nome.'; return; }
    if (!email || !pass) { err.textContent = 'Preencha todos os campos.'; return; }
    if (pass.length < 6)  { err.textContent = 'Senha mínima de 6 caracteres.'; return; }
    if (pass !== pass2)   { err.textContent = 'As senhas não coincidem.'; return; }
    document.getElementById('btnRegister').textContent = 'Criando...';
    const { error } = await _sb.auth.signUp({
      email, password: pass,
      options: { data: { name, birth_date: birthDate || null } }
    });
    document.getElementById('btnRegister').textContent = 'Criar conta';
    if (error) { err.textContent = error.message; return; }
    // Redireciona para login com mensagem de sucesso
    showAuth('login');
    document.getElementById('loginError').style.color = '#4ade80';
    document.getElementById('loginError').textContent = 'Conta criada! Verifique seu e-mail e faça login.';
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

  document.getElementById('btnResendConfirm').addEventListener('click', async () => {
    const email = document.getElementById('loginEmail').value.trim();
    const err   = document.getElementById('loginError');
    if (!email) { err.style.color = '#f87171'; err.textContent = 'Digite seu e-mail primeiro.'; return; }
    const { error } = await _sb.auth.resend({ type: 'signup', email });
    if (error) { err.style.color = '#f87171'; err.textContent = error.message; }
    else { err.style.color = '#4ade80'; err.textContent = 'E-mail reenviado! Verifique sua caixa de entrada.'; document.getElementById('loginResend').style.display = 'none'; }
  });

  document.getElementById('toRegister').addEventListener('click', () => showAuth('register'));
  document.getElementById('toReset').addEventListener('click',    () => showAuth('reset'));
  document.getElementById('toLogin').addEventListener('click',    () => showAuth('login'));
  document.getElementById('toLogin2').addEventListener('click',   () => showAuth('login'));

  document.getElementById('btnLogout').addEventListener('click', async () => {
    await _sb.auth.signOut();
  });
}

function calcAge(birthDateStr) {
  if (!birthDateStr) return null;
  const birth = new Date(birthDateStr);
  const today = new Date();
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) age--;
  return age;
}

function getInitials(name) {
  if (!name) return '?';
  return name.trim().split(/\s+/).map(w => w[0].toUpperCase()).slice(0, 2).join('');
}

function fmtDate(ds) {
  if (!ds) return '';
  const [y, m, d] = ds.split('-');
  return `${d}/${m}/${y}`;
}

async function loadPerfil() {
  const { data: { user } } = await _sb.auth.getUser();
  if (!user) return;
  const meta = user.user_metadata || {};
  const name = meta.name || '';
  const birthDate = meta.birth_date || '';
  const email = user.email || '';

  document.getElementById('perfilAvatar').textContent = getInitials(name);
  document.getElementById('perfilName').textContent = name || 'Sem nome';
  document.getElementById('perfilEmail').textContent = email;
  document.getElementById('perfilNameInput').value = name;

  const birthEl = document.getElementById('perfilBirthInput');
  if (birthEl) birthEl.value = birthDate;

  const age = calcAge(birthDate);
  const ageEl = document.getElementById('perfilAge');
  if (age !== null && age >= 0) { ageEl.textContent = `${age} anos`; ageEl.style.display = ''; }
  else ageEl.style.display = 'none';
}

window.loadPerfil = loadPerfil;

document.addEventListener('DOMContentLoaded', () => {
  initAuth();

  // Atualiza idade ao mudar nascimento no perfil
  const birthEl = document.getElementById('perfilBirthInput');
  if (birthEl) {
    birthEl.addEventListener('change', () => {
      const age = calcAge(birthEl.value);
      const ageEl = document.getElementById('perfilAge');
      if (age !== null && age >= 0) { ageEl.textContent = `${age} anos`; ageEl.style.display = ''; }
      else ageEl.style.display = 'none';
    });
  }

  // Olho para ver/esconder senha
  document.querySelectorAll('.auth-eye').forEach(btn => {
    btn.addEventListener('click', () => {
      const input = document.getElementById(btn.dataset.target);
      if (!input) return;
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.textContent = show ? '🙈' : '👁';
      btn.classList.toggle('visible', show);
    });
  });

  let _perfilSnapshot = {};

  function setPerfilEditing(on) {
    document.getElementById('perfilNameInput').disabled  = !on;
    document.getElementById('perfilBirthInput').disabled = !on;
    document.getElementById('perfilEditActions').style.display = on ? 'flex' : 'none';
    document.getElementById('btnEditPerfil').style.display     = on ? 'none' : '';
    document.getElementById('perfilMsg').textContent = '';
  }

  document.getElementById('btnEditPerfil').addEventListener('click', () => {
    _perfilSnapshot = {
      name:      document.getElementById('perfilNameInput').value,
      birthDate: document.getElementById('perfilBirthInput').value
    };
    setPerfilEditing(true);
  });

  document.getElementById('btnCancelPerfil').addEventListener('click', () => {
    document.getElementById('perfilNameInput').value  = _perfilSnapshot.name;
    document.getElementById('perfilBirthInput').value = _perfilSnapshot.birthDate;
    const age = calcAge(_perfilSnapshot.birthDate);
    const ageEl = document.getElementById('perfilAge');
    if (age !== null && age >= 0) { ageEl.textContent = `${age} anos`; ageEl.style.display = ''; }
    else ageEl.style.display = 'none';
    setPerfilEditing(false);
  });

  document.getElementById('btnSavePerfil').addEventListener('click', async () => {
    const name      = document.getElementById('perfilNameInput').value.trim();
    const birthDate = document.getElementById('perfilBirthInput').value;
    const msg       = document.getElementById('perfilMsg');
    msg.textContent = '';
    if (!name) { msg.style.color = '#f87171'; msg.textContent = 'Informe seu nome.'; return; }
    document.getElementById('btnSavePerfil').textContent = 'Salvando...';
    const { error } = await _sb.auth.updateUser({ data: { name, birth_date: birthDate || null } });
    document.getElementById('btnSavePerfil').textContent = 'Salvar';
    if (error) { msg.style.color = '#f87171'; msg.textContent = error.message; return; }
    setPerfilEditing(false);
    loadPerfil();
  });

  document.getElementById('btnPerfilLogout').addEventListener('click', async () => {
    await _sb.auth.signOut();
  });
});
