/* =====================================================================
   MÓDULO: USUARIOS Y PERMISOS — Centro de control de acceso (solo admin)

   · Cada usuario hereda su rol. Sobre esa base, el administrador puede
     dar o quitar cualquier módulo o función solo para esa persona.
   · Los cambios suben la versión de permisos: la sesión del usuario se
     reconstruye sola en segundos y solo ve lo que tiene permitido.
   · El rol Administrador siempre tiene acceso completo.
   ===================================================================== */

const RolesModule = {
  _busqueda: '',
  _filtroRol: 'todos',
  _userSel: null,
  _rolSel: null,

  // ── Datos base ─────────────────────────────────────────────────────
  _modulosMatriz() {
    return MODULES.filter(m => !ADMIN_ONLY_MODULES.includes(m.id) && !INTERNAL_MODULES.includes(m.id));
  },

  _rolesEditables() {
    return Object.keys(ROLE_LABELS).filter(r => r !== ROLES.ADMIN);
  },

  _usuarios() {
    return Object.entries(AuthService.getUsers())
      .filter(([, u]) => u)
      .sort((a, b) => {
        const adminA = a[1].role === ROLES.ADMIN ? 0 : 1;
        const adminB = b[1].role === ROLES.ADMIN ? 0 : 1;
        if (adminA !== adminB) return adminA - adminB;
        return String(a[1].name || '').localeCompare(String(b[1].name || ''), 'es');
      });
  },

  _porRol(role, id) {
    const perms = AuthService.permisosRol(role);
    return perms.includes('*') || perms.includes(id);
  },

  _efectivo(u, id) {
    const ov = u && u.permisos ? u.permisos[id] : undefined;
    if (ov === true) return true;
    if (ov === false) return false;
    return this._porRol(u.role, id);
  },

  _conteoRol(role) {
    const mods = this._modulosMatriz();
    const nMods = role === ROLES.ADMIN ? mods.length : mods.filter(m => this._porRol(role, m.id)).length;
    const nFunc = role === ROLES.ADMIN ? PERMISOS.length : PERMISOS.filter(p => this._porRol(role, p.id)).length;
    return { modulos: nMods, funciones: nFunc, totalModulos: mods.length, totalFunciones: PERMISOS.length };
  },

  _inicial(nombre) {
    return Helpers.esc(String(nombre || '?').trim().charAt(0).toUpperCase() || '?');
  },

  // Interruptor reutilizable. data-rol = 1 si el rol ya lo concede.
  _sw(id, checked, onchange, porRol) {
    return `<label class="sw">
        <input type="checkbox" data-perm="${Helpers.esc(id)}" data-rol="${porRol ? 1 : 0}" ${checked ? 'checked' : ''} onchange="${onchange}">
        <span class="sw-track"></span>
      </label>`;
  },

  // ── PANTALLA PRINCIPAL ─────────────────────────────────────────────
  render() {
    if (!AuthService.isAdmin()) {
      return `<div class="no-access"><div class="no-access-ic">🔒</div>
        <h3>Solo el administrador</h3>
        <p>Los roles y permisos los gestiona únicamente una cuenta de administrador.</p></div>`;
    }

    const usuarios = this._usuarios();
    const activos = usuarios.filter(([, u]) => u.activo !== false).length;
    const conAjustes = usuarios.filter(([, u]) => u.permisos && Object.keys(u.permisos).length).length;
    const roles = this._rolesEditables();

    const chips = [{ id: 'todos', label: 'Todos', n: usuarios.length }]
      .concat(roles.map(r => ({
        id: r,
        label: ROLE_LABELS[r],
        n: usuarios.filter(([, u]) => u.role === r).length
      })))
      .map(c => `<button type="button" class="chip ${this._filtroRol === c.id ? 'active' : ''}" data-rol-chip="${c.id}"
          onclick="RolesModule.filtrarRol('${c.id}', this)">${Helpers.esc(c.label)}<span class="chip-n">${c.n}</span></button>`)
      .join('');

    return `
    <div class="page-head">
      <div>
        <p class="page-eyebrow">Control de acceso</p>
        <h2 class="page-title">Usuarios y permisos</h2>
        <p class="page-sub">Elige un usuario y decide exactamente qué módulos y funciones puede usar. Cada cambio se aplica en segundos, sin que la persona tenga que volver a entrar.</p>
      </div>
      <div class="page-head-actions">
        <button class="btn btn-outline" onclick="App.showMiAcceso()">Ver mi acceso</button>
      </div>
    </div>

    <div class="kpis">
      <div class="kpi teal"><div class="label">Usuarios activos</div><div class="value">${activos}</div><div class="sub">${usuarios.length} registrados</div></div>
      <div class="kpi navy"><div class="label">Roles del sistema</div><div class="value">${roles.length + 1}</div><div class="sub">Administrador incluido</div></div>
      <div class="kpi warn"><div class="label">Ajustes individuales</div><div class="value">${conAjustes}</div><div class="sub">Usuarios con permisos propios</div></div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Usuarios</h3>
          <div class="desc">Cada persona ve solo los módulos y funciones marcados aquí. El administrador siempre tiene todo.</div>
        </div>
        <div class="acc-toolbar">
          <div class="search-box">
            <input id="rolesBuscar" class="select-sm" placeholder="Buscar por nombre o usuario"
              value="${Helpers.esc(this._busqueda)}" oninput="RolesModule.filtrar(this.value)">
          </div>
        </div>
      </div>
      <div class="panel-body flush">
        <div class="filter-bar">
          <div class="chips">${chips}</div>
          <span class="acc-foot-note" id="rolesContador">${usuarios.length} usuario(s)</span>
        </div>
        <div class="acc-users" id="rolesUserList">
          ${usuarios.map(([u, d]) => this._filaUsuario(u, d)).join('') || '<div class="empty-state">Aún no hay usuarios registrados.</div>'}
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Permisos por rol</h3>
          <div class="desc">Lo que trae cada rol por defecto. Lo que definas aquí lo heredan todos los usuarios de ese rol.</div>
        </div>
      </div>
      <div class="panel-body">
        <div class="role-cards">${roles.map(r => this._cardRol(r)).join('')}</div>
      </div>
    </div>`;
  },

  _filaUsuario(uname, u) {
    const esAdmin = u.role === ROLES.ADMIN;
    const inactivo = u.activo === false;
    const r = AuthService.resumenAcceso(uname);
    const ajustes = u.permisos ? Object.keys(u.permisos).length : 0;

    const etiquetas = esAdmin
      ? '<span class="pill ok">Acceso completo</span>'
      : `<span class="pill soft">${r.modulos.length} módulo(s)</span>
         <span class="pill soft">${r.permitidas} función(es)</span>
         ${ajustes ? `<span class="pill warn">${ajustes} ajuste(s)</span>` : ''}
         ${inactivo ? '<span class="pill no">Deshabilitado</span>' : ''}`;

    return `
      <div class="acc-user ${esAdmin ? 'is-admin' : ''}" data-buscar="${Helpers.esc((u.name + ' ' + uname).toLowerCase())}" data-rol="${u.role}">
        <div class="acc-user-av">${this._inicial(u.name)}</div>
        <div class="acc-user-id">
          <b>${Helpers.esc(u.name)}</b>
          <span>@${Helpers.esc(uname)}</span>
        </div>
        <div class="acc-user-rol">
          <span class="badge ${esAdmin ? 'navy' : 'teal'}">${Helpers.esc(ROLE_LABELS[u.role] || u.role)}</span>
        </div>
        <div class="acc-user-tags">${etiquetas}</div>
        <div class="acc-user-go">
          ${esAdmin
            ? '<span class="acc-foot-note">Acceso total</span>'
            : `<button class="btn btn-outline btn-sm" onclick="RolesModule.abrirUsuario('${Helpers.esc(uname)}')">Gestionar acceso</button>`}
        </div>
      </div>`;
  },

  filtrar(texto) {
    this._busqueda = texto || '';
    this._aplicarFiltros();
  },

  filtrarRol(role, btn) {
    this._filtroRol = role || 'todos';
    document.querySelectorAll('[data-rol-chip]').forEach(b => b.classList.toggle('active', b === btn));
    this._aplicarFiltros();
  },

  _aplicarFiltros() {
    const q = this._busqueda.trim().toLowerCase();
    let visibles = 0;
    document.querySelectorAll('#rolesUserList .acc-user').forEach(fila => {
      const okTexto = !q || (fila.dataset.buscar || '').includes(q);
      const okRol = this._filtroRol === 'todos' || fila.dataset.rol === this._filtroRol;
      const ver = okTexto && okRol;
      fila.style.display = ver ? '' : 'none';
      if (ver) visibles++;
    });
    const contador = document.getElementById('rolesContador');
    if (contador) contador.textContent = visibles + ' usuario(s)';
  },

  // ═══════════════════ EDITOR DE UN USUARIO ═══════════════════
  abrirUsuario(uname) {
    if (!AuthService.isAdmin()) return Toast.show('Solo el administrador puede cambiar permisos.', 'err');
    const users = AuthService.getUsers();
    const u = users[uname];
    if (!u) return Toast.show('Usuario no encontrado.', 'err');
    this._userSel = uname;

    if (u.role === ROLES.ADMIN) {
      Modal.open(`
        <div class="modal-head">
          <div><h3>${Helpers.esc(u.name)}</h3><div class="desc">Cuenta de administrador</div></div>
          <button class="modal-close" onclick="Modal.close()">✕</button>
        </div>
        <div class="modal-body">
          <p class="acc-vacio">El administrador siempre tiene acceso completo: ve todos los módulos y todas las funciones. No se le pueden quitar permisos.</p>
        </div>
        <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cerrar</button></div>`);
      return;
    }

    const opcionesRol = Object.keys(ROLE_LABELS).map(r =>
      `<option value="${r}" ${r === u.role ? 'selected' : ''}>${Helpers.esc(ROLE_LABELS[r])}</option>`).join('');

    const modulos = this._modulosMatriz().map(m => {
      const funciones = PERMISOS.filter(p => p.modulo === m.id);
      const activo = this._efectivo(u, m.id);
      return `
        <div class="acc-mod ${activo ? '' : 'is-off'}" data-mod="${m.id}">
          <div class="acc-mod-head">
            <span class="acc-mod-ic">${NavIcons.get(m.id)}</span>
            <span class="acc-mod-name">
              <b>${Helpers.esc(m.label)}</b>
              <span>${funciones.length ? funciones.length + ' función(es) ajustable(s)' : 'Entrada a la pantalla'}</span>
            </span>
            ${this._sw(m.id, activo, 'RolesModule._toggleModulo(this)', this._porRol(u.role, m.id))}
          </div>
          <div class="acc-fns ${activo ? '' : 'is-off'}">
            ${funciones.map(p => this._filaFuncion(u, p)).join('')}
          </div>
        </div>`;
    }).join('');

    Modal.open(`
      <div class="modal-head">
        <div>
          <h3>Acceso de ${Helpers.esc(u.name)}</h3>
          <div class="desc">Hereda el rol y, además, puedes darle o quitarle funciones solo a esta persona.</div>
        </div>
        <button class="modal-close" onclick="Modal.close()">✕</button>
      </div>
      <div class="modal-body">
        <div class="acc-hero">
          <span class="av">${this._inicial(u.name)}</span>
          <span class="acc-hero-id">
            <b>${Helpers.esc(u.name)}</b>
            <span>@${Helpers.esc(uname)} · ${Helpers.esc(ROLE_LABELS[u.role] || u.role)}</span>
          </span>
          <select class="acc-role-select" onchange="RolesModule.cambiarRol(this)" title="Cambiar el rol de este usuario">
            ${opcionesRol}
          </select>
        </div>

        <div class="acc-presets">
          <span class="hint" id="accResumen">—</span>
          <button type="button" class="btn btn-outline btn-sm" onclick="RolesModule.preset('rol')">Según su rol</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="RolesModule.preset('todo')">Permitir todo</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="RolesModule.preset('nada')">Quitar todo</button>
        </div>

        <div class="acc-list" id="accBody">${modulos}</div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="RolesModule.saveUserPerms()">Guardar acceso</button>
      </div>`, true);

    this._actualizarResumen();
  },

  _filaFuncion(u, p) {
    const porRol = this._porRol(u.role, p.id);
    const activo = this._efectivo(u, p.id);
    const forzado = !!(u.permisos && Object.prototype.hasOwnProperty.call(u.permisos, p.id));
    const etiqueta = forzado ? (u.permisos[p.id] ? 'Permitido' : 'Bloqueado') : 'Según rol';
    return `
      <div class="acc-fn">
        <span class="acc-fn-label">${Helpers.esc(p.label)}${p.sensible ? '<span class="warn" title="Función sensible">⚠</span>' : ''}</span>
        <span class="tag ${forzado ? 'forced' : ''}">${etiqueta}</span>
        ${this._sw(p.id, activo, 'RolesModule._toggleFuncion(this)', porRol)}
      </div>`;
  },

  _toggleModulo(input) {
    const caja = input.closest('.acc-mod');
    if (!caja) return;
    caja.classList.toggle('is-off', !input.checked);
    const fns = caja.querySelector('.acc-fns');
    if (fns) fns.classList.toggle('is-off', !input.checked);
    this._actualizarResumen();
  },

  _toggleFuncion(input) {
    // Una función activa necesita el módulo activo
    if (input.checked) {
      const caja = input.closest('.acc-mod');
      const mod = caja && caja.querySelector('.acc-mod-head input[data-perm]');
      if (mod && !mod.checked) { mod.checked = true; this._toggleModulo(mod); }
    }
    // Etiqueta: permitido / bloqueado / según su rol
    const fila = input.closest('.acc-fn');
    const tag = fila && fila.querySelector('.tag');
    if (tag) {
      const porRol = input.dataset.rol === '1';
      const forzado = input.checked !== porRol;
      tag.textContent = forzado ? (input.checked ? 'Permitido' : 'Bloqueado') : 'Según rol';
      tag.classList.toggle('forced', forzado);
    }
    this._actualizarResumen();
  },

  preset(tipo) {
    document.querySelectorAll('#accBody .acc-mod').forEach(caja => {
      const mod = caja.querySelector('.acc-mod-head input[data-perm]');
      if (!mod) return;
      if (tipo === 'todo') mod.checked = true;
      else if (tipo === 'nada') mod.checked = false;
      else mod.checked = mod.dataset.rol === '1';
      this._toggleModulo(mod);
      caja.querySelectorAll('.acc-fn input[data-perm]').forEach(cb => {
        if (tipo === 'todo') cb.checked = true;
        else if (tipo === 'nada') cb.checked = false;
        else cb.checked = cb.dataset.rol === '1';
        const tag = cb.closest('.acc-fn').querySelector('.tag');
        const forzado = cb.checked !== (cb.dataset.rol === '1');
        if (tag) {
          tag.textContent = forzado ? (cb.checked ? 'Permitido' : 'Bloqueado') : 'Según rol';
          tag.classList.toggle('forced', forzado);
        }
      });
    });
    this._actualizarResumen();
  },

  _actualizarResumen() {
    const el = document.getElementById('accResumen');
    if (!el) return;
    let si = 0, total = 0;
    document.querySelectorAll('#accBody input[data-perm]').forEach(cb => { total++; if (cb.checked) si++; });
    el.innerHTML = 'Podrá usar <b>' + si + '</b> de <b>' + total + '</b> accesos';
  },

  cambiarRol(sel) {
    const uname = this._userSel;
    const u = AuthService.getUsers()[uname];
    const role = sel.value;
    if (!u) return;
    if (role === u.role) return;

    Modal.open(`
      <div class="modal-head">
        <div><h3>Cambiar el rol de ${Helpers.esc(u.name)}</h3>
        <div class="desc">El rol define la base de sus permisos.</div></div>
        <button class="modal-close" onclick="RolesModule.abrirUsuario('${Helpers.esc(uname)}')">✕</button>
      </div>
      <div class="modal-body">
        <p class="acc-vacio">Pasará a <b>${Helpers.esc(ROLE_LABELS[role] || role)}</b> y se borrarán sus ajustes individuales.
        Después podrás afinar sus permisos uno por uno.</p>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="RolesModule.abrirUsuario('${Helpers.esc(uname)}')">Cancelar</button>
        <button class="btn btn-teal" onclick="RolesModule._aplicarRol('${Helpers.esc(role)}')">Cambiar rol</button>
      </div>`);
  },

  _aplicarRol(role) {
    const uname = this._userSel;
    const u = AuthService.getUsers()[uname];
    if (!u) return;
    const r = AuthService.asignarRol(uname, role);
    if (!r.ok) return Toast.show(r.msg || 'No se pudo cambiar el rol.', 'err');
    Toast.show(u.name + ' ahora es ' + (ROLE_LABELS[role] || role) + '.');
    AuditoriasModule.registrar('Rol de usuario actualizado', {
      usuario: uname, nombre: u.name, antes: ROLE_LABELS[r.anterior] || r.anterior, despues: ROLE_LABELS[role] || role
    }, 'roles');
    App.refresh();
    this.abrirUsuario(uname);
  },

  saveUserPerms() {
    if (!AuthService.isAdmin()) return;
    const uname = this._userSel;
    const users = AuthService.getUsers();
    const u = uname ? users[uname] : null;
    if (!u || u.role === ROLES.ADMIN) return Toast.show('Selecciona un usuario.', 'warn');

    const antes = u.permisos || {};
    const nuevo = {};
    document.querySelectorAll('#accBody input[data-perm]').forEach(cb => {
      const porRol = cb.dataset.rol === '1';
      if (cb.checked !== porRol) nuevo[cb.dataset.perm] = cb.checked;
    });

    const cambios = [];
    new Set([...Object.keys(antes), ...Object.keys(nuevo)]).forEach(id => {
      if (antes[id] !== nuevo[id]) {
        const txt = v => v === true ? 'permitir' : (v === false ? 'bloquear' : 'según su rol');
        cambios.push({ permiso: id, antes: txt(antes[id]), despues: txt(nuevo[id]) });
      }
    });
    if (!cambios.length) { Modal.close(); return Toast.show('No se detectaron cambios.', 'warn'); }

    if (Object.keys(nuevo).length) u.permisos = nuevo; else delete u.permisos;
    AuthService.saveUsers(users);
    AuthService.bumpVersion();
    Modal.close();
    Toast.show('Acceso de ' + u.name + ' actualizado.');
    AuditoriasModule.registrar('Permisos de usuario actualizados', { usuario: uname, nombre: u.name, cambios }, 'roles');
    App.refresh();
  },

  restablecerUsuario() {
    this.preset('rol');
    Toast.show('Todo vuelve a lo que da su rol. Pulsa «Guardar acceso» para aplicar.');
  },

  // ═══════════════════ EDITOR DE UN ROL ═══════════════════
  _cardRol(role) {
    const meta = ROLE_META[role] || { icon: '•', desc: '' };
    const c = this._conteoRol(role);
    const nUsuarios = this._usuarios().filter(([, u]) => u.role === role).length;
    return `
      <div class="role-card ${this._rolSel === role ? 'is-active' : ''}">
        <div class="role-card-top">
          <span class="role-ic">${meta.icon}</span>
          <div class="role-id">
            <b>${Helpers.esc(ROLE_LABELS[role])}</b>
            <span>${nUsuarios} usuario(s)</span>
          </div>
        </div>
        <p class="role-desc">${Helpers.esc(meta.desc)}</p>
        <div class="role-stats">
          <span><b>${c.modulos}</b> de ${c.totalModulos} módulos</span>
          <span><b>${c.funciones}</b> de ${c.totalFunciones} funciones</span>
        </div>
        <button class="btn btn-teal btn-sm btn-block" onclick="RolesModule.abrirRol('${role}')">Editar permisos</button>
      </div>`;
  },

  abrirRol(role) {
    if (!AuthService.isAdmin()) return Toast.show('Solo el administrador puede cambiar permisos.', 'err');
    if (role === ROLES.ADMIN) return Toast.show('El rol Administrador siempre tiene acceso completo.', 'warn');
    this._rolSel = role;
    const meta = ROLE_META[role] || { icon: '•', desc: '' };

    const modulos = this._modulosMatriz().map(m => {
      const funciones = PERMISOS.filter(p => p.modulo === m.id);
      const activo = this._porRol(role, m.id);
      return `
        <div class="acc-mod ${activo ? '' : 'is-off'}" data-mod="${m.id}">
          <div class="acc-mod-head">
            <span class="acc-mod-ic">${NavIcons.get(m.id)}</span>
            <span class="acc-mod-name">
              <b>${Helpers.esc(m.label)}</b>
              <span>${funciones.length ? funciones.length + ' función(es)' : 'Entrada a la pantalla'}</span>
            </span>
            ${this._sw(m.id, activo, 'RolesModule._toggleModulo(this)', activo)}
          </div>
          <div class="acc-fns ${activo ? '' : 'is-off'}">
            ${funciones.map(p => `
              <div class="acc-fn">
                <span class="acc-fn-label">${Helpers.esc(p.label)}${p.sensible ? '<span class="warn" title="Función sensible">⚠</span>' : ''}</span>
                ${this._sw(p.id, this._porRol(role, p.id), 'RolesModule._actualizarResumen()', this._porRol(role, p.id))}
              </div>`).join('')}
          </div>
        </div>`;
    }).join('');

    Modal.open(`
      <div class="modal-head">
        <div>
          <h3>${meta.icon} Rol ${Helpers.esc(ROLE_LABELS[role])}</h3>
          <div class="desc">${Helpers.esc(meta.desc)} Todo usuario con este rol hereda lo que marques aquí.</div>
        </div>
        <button class="modal-close" onclick="Modal.close()">✕</button>
      </div>
      <div class="modal-body">
        <div class="acc-presets">
          <span class="hint" id="accResumen">—</span>
          <button type="button" class="btn btn-outline btn-sm" onclick="RolesModule._marcarTodo(true)">Marcar todo</button>
          <button type="button" class="btn btn-outline btn-sm" onclick="RolesModule._marcarTodo(false)">Quitar todo</button>
        </div>
        <div class="acc-list" id="accBody">${modulos}</div>
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="RolesModule.guardarRol()">Guardar permisos del rol</button>
      </div>`, true);

    this._actualizarResumen();
  },

  _marcarTodo(valor) {
    document.querySelectorAll('#accBody .acc-mod').forEach(caja => {
      const mod = caja.querySelector('.acc-mod-head input[data-perm]');
      if (mod) { mod.checked = !!valor; this._toggleModulo(mod); }
      caja.querySelectorAll('.acc-fn input[data-perm]').forEach(cb => { cb.checked = !!valor; });
    });
    this._actualizarResumen();
  },

  guardarRol() {
    if (!AuthService.isAdmin()) return;
    const role = this._rolSel;
    if (!role || role === ROLES.ADMIN) return Toast.show('Selecciona un rol.', 'warn');

    const roles = DB.get('roles');
    const antes = (roles[role] || []).slice();
    const nuevo = [];
    document.querySelectorAll('#accBody input[data-perm]').forEach(cb => {
      if (cb.checked) nuevo.push(cb.dataset.perm);
    });
    // Una función marcada siempre lleva su módulo (si no, quedaría sin efecto)
    PERMISOS.forEach(p => {
      if (nuevo.includes(p.id) && !nuevo.includes(p.modulo)) nuevo.push(p.modulo);
    });

    const ordenado = [...new Set(nuevo)];
    const agregados = ordenado.filter(x => !antes.includes(x));
    const eliminados = antes.filter(x => !ordenado.includes(x));
    if (!agregados.length && !eliminados.length) { Modal.close(); return Toast.show('No se detectaron cambios.', 'warn'); }

    roles[role] = ordenado;
    DB.save('roles', roles);
    AuthService.bumpVersion();
    Modal.close();
    Toast.show('Permisos del rol ' + ROLE_LABELS[role] + ' actualizados.');
    AuditoriasModule.registrar('Permisos de rol actualizados', { rol: role, rolLabel: ROLE_LABELS[role], agregados, eliminados }, 'roles');
    App.refresh();
  },

  // Compatibilidad con llamadas antiguas
  savePerms() { this.guardarRol(); },
  selUsuario(uname) { if (uname) this.abrirUsuario(uname); }
};

window.RolesModule = RolesModule;
