/* =====================================================================
   MÓDULO: AUTH - Controlador de autenticación
   ===================================================================== */

const AuthModule = {
  showRegister() {
    document.getElementById('loginForm').classList.add('hidden');
    document.getElementById('registerForm').classList.remove('hidden');
  },

  showLogin() {
    document.getElementById('registerForm').classList.add('hidden');
    document.getElementById('loginForm').classList.remove('hidden');
    document.getElementById('authScreen').style.display = 'flex';
    document.getElementById('appShell').classList.remove('show');
  },

  authMsg(id, msg, type) {
    const el = document.getElementById(id);
    el.textContent = msg;
    el.className = 'auth-msg show ' + type;
  },

  async register() {
    const name = document.getElementById('regName').value.trim();
    const user = document.getElementById('regUser').value.trim();
    const p1 = document.getElementById('regPass').value;
    const p2 = document.getElementById('regPass2').value;
    if (p1 !== p2) return this.authMsg('regMsg', 'Las contraseñas no coinciden.', 'err');
    const r = await AuthService.register(user, p1, name, ROLES.ADMIN);
    if (!r.ok) return this.authMsg('regMsg', r.msg, 'err');
    this.authMsg('regMsg', 'Cuenta creada. Iniciando sesión…', 'ok');
    
    // ⭐ Registrar registro de nuevo usuario
    AuditoriasModule.registrar('Registro de nuevo administrador', { 
      usuario: user,
      nombre: name 
    }, 'auth');
    
    setTimeout(async () => {
      await AuthService.login(user, p1);
      App.boot();
    }, 600);
  },

  async login() {
    const user = document.getElementById('loginUser').value;
    const pass = document.getElementById('loginPass').value;
    const r = await AuthService.login(user, pass);
    if (!r.ok) return this.authMsg('loginMsg', r.msg, 'err');
    
    // ⭐ Registrar inicio de sesión DESPUÉS de que el login sea exitoso
    AuditoriasModule.registrar('Inicio de sesión', { 
      usuario: user 
    }, 'auth');
    
    App.boot();
  },

  logout() {
    const session = AuthService.session();
    
    // ⭐ Registrar cierre de sesión ANTES de cerrar la sesión
    if (session) {
      AuditoriasModule.registrar('Cierre de sesión', { 
        usuario: session.username 
      }, 'auth');
    }
    
    AuthService.logout();
    this.showLogin();
    document.getElementById('loginUser').value = '';
    document.getElementById('loginPass').value = '';
  }
};