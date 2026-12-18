/* =====================================================================
   MÓDULO: AUTH - Controlador de autenticación (pantalla de acceso)
   El límite de intentos y el bloqueo los aplica el servidor.
   ===================================================================== */

const AuthModule = {
  _ocupado: false,

  showRegister() {
    document.getElementById('loginForm').classList.add('hidden');
    document.getElementById('registerForm').classList.remove('hidden');
  },

  showLogin() {
    document.getElementById('registerForm').classList.add('hidden');
    document.getElementById('loginForm').classList.remove('hidden');
    document.getElementById('authScreen').style.display = 'flex';
    document.getElementById('appShell').classList.remove('show');
    this._ocupado = false;
    this.comprobarPrimerUso();
  },

  authMsg(id, msg, type) {
    const el = document.getElementById(id);
    if (!el) return;
    el.textContent = msg;
    el.className = 'auth-msg show ' + type;
  },

  // «Crear cuenta de administrador» solo aparece si el sistema aún no tiene ninguno.
  async comprobarPrimerUso() {
    const link = document.getElementById('setupLink');
    if (!link) return;
    const r = await Security.api('status', {}, { auth: false });
    link.classList.toggle('hidden', !(r && r.ok && r.needsSetup));
  },

  // Primer uso: crea el administrador en el servidor (solo funciona si no existe ninguno)
  async register() {
    if (this._ocupado) return;
    const name = document.getElementById('regName').value.trim();
    const user = document.getElementById('regUser').value.trim().toLowerCase();
    const p1 = document.getElementById('regPass').value;
    const p2 = document.getElementById('regPass2').value;
    if (!name || !user || !p1) return this.authMsg('regMsg', 'Completa todos los campos.', 'err');
    if (p1 !== p2) return this.authMsg('regMsg', 'Las contraseñas no coinciden.', 'err');
    if (p1.length < 8) return this.authMsg('regMsg', 'Usa una contraseña de al menos 8 caracteres.', 'err');

    this._ocupado = true;
    const r = await Security.api('setup', { username: user, password: p1, name }, { auth: false });
    if (!r.ok) { this._ocupado = false; return this.authMsg('regMsg', r.msg || 'No se pudo crear la cuenta.', 'err'); }
    this.authMsg('regMsg', 'Cuenta creada. Iniciando sesión…', 'ok');

    const l = await AuthService.login(user, p1);
    this._ocupado = false;
    if (!l.ok) return this.authMsg('regMsg', l.msg, 'err');
    AuditoriasModule.registrar('Registro de nuevo administrador', { usuario: user, nombre: name }, 'auth');
    await App.afterLogin();
  },

  async login() {
    if (this._ocupado) return;
    const user = document.getElementById('loginUser').value;
    const pass = document.getElementById('loginPass').value;
    this._ocupado = true;
    const btn = document.getElementById('loginBtn');
    if (btn) { btn.disabled = true; btn.textContent = 'Verificando…'; }

    const r = await AuthService.login(user, pass);

    this._ocupado = false;
    if (btn) { btn.disabled = false; btn.textContent = 'Iniciar sesión'; }
    document.getElementById('loginPass').value = '';          // la clave no se queda en pantalla
    if (!r.ok) {
      const bloqueo = r.code === 'locked' || r.code === 'ip_blocked';
      return this.authMsg('loginMsg', (bloqueo ? '🔒 ' : '') + r.msg, 'err');
    }

    AuditoriasModule.registrar('Inicio de sesión', { usuario: user }, 'auth');
    await App.afterLogin();
  },

  async logout() {
    const session = AuthService.session();
    if (session) AuditoriasModule.registrar('Cierre de sesión', { usuario: session.username }, 'auth');
    try { RecordatoriosModule.detener(); } catch (e) { /* ignorar */ }
    await AuthService.logout();
    this.showLogin();
    document.getElementById('loginUser').value = '';
    document.getElementById('loginPass').value = '';
    const m = document.getElementById('loginMsg');
    if (m) m.className = 'auth-msg';
  }
};
