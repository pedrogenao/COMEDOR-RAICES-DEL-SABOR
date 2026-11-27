/* =====================================================================
   MÓDULO: ROLES Y USUARIOS - Permisos por rol y por usuario (solo admin)

   · Matriz por ROL: acceso a cada módulo + cada función (anular facturas,
     eliminar productos, abrir caja, etc.).
   · Permisos por USUARIO: sobre lo que hereda de su rol, el administrador
     puede PERMITIR o DENEGAR funciones solo para esa persona.
   El rol Administrador siempre tiene acceso completo.
   ===================================================================== */

const RolesModule = {
  _userSel: null,

  // Módulos que aparecen en la matriz (con sus funciones debajo)
  _modulosMatriz() {
    return MODULES.filter(m => !ADMIN_ONLY_MODULES.includes(m.id) && !INTERNAL_MODULES.includes(m.id));
  },

  _nombreGrupo(m) { return `${m.icon ? m.icon + ' ' : ''}${m.label}`; },

  // ── Matriz de permisos por rol ─────────────────────────────────────
  matrizHTML(descripcion, textoBoton) {
    const roles = DB.get('roles');
    const roleKeys = Object.keys(ROLE_LABELS).filter(r => r !== ROLES.ADMIN);
    const filas = [];
    RolesModule._modulosMatriz().forEach(m => {
      filas.push(`<tr class="perm-mod"><td>${RolesModule._nombreGrupo(m)} <span class="perm-tag">Acceso al módulo</span></td>${roleKeys.map(r => `
        <td><input type="checkbox" data-role="${r}" data-mod="${m.id}" ${(roles[r] || []).includes(m.id) ? 'checked' : ''}></td>`).join('')}</tr>`);
      PERMISOS.filter(p => p.modulo === m.id).forEach(p => {
        filas.push(`<tr class="perm-fn"><td>↳ ${Helpers.esc(p.label)}${p.sensible ? ' <span title="Función sensible" style="color:var(--warn)">⚠</span>' : ''}</td>${roleKeys.map(r => `
          <td><input type="checkbox" data-role="${r}" data-mod="${p.id}" ${(roles[r] || []).includes(p.id) ? 'checked' : ''}></td>`).join('')}</tr>`);
      });
    });
    return `
    <div class="panel">
      <div class="panel-head"><div><h3> Permisos por rol</h3>
      <div class="desc">${descripcion}</div></div>
      <button class="btn btn-teal btn-sm" onclick="RolesModule.savePerms()">${textoBoton}</button></div>
      <div class="panel-body table-wrap">
        <table class="role-matrix"><thead><tr><th>Módulo / Función</th>${roleKeys.map(r => `<th>${ROLE_LABELS[r]}</th>`).join('')}</tr></thead>
        <tbody>${filas.join('')}</tbody></table>
      </div>
    </div>`;
  },

  render() {
    if (!AuthService.isAdmin()) return `<p>Acceso denegado.</p>`;

    return `
    ${RolesModule.matrizHTML(
      'El rol Administrador siempre tiene acceso completo. Marca <b>Acceso al módulo</b> para que el rol vea la pantalla y las funciones (↳) que puede usar dentro de ella. Para dar o quitar algo a <b>una sola persona</b>, usa <b>Permisos por usuario</b> más abajo.',
      ' Guardar cambios')}
    ${RolesModule.panelUsuarioHTML()}
    <div class="panel">
      <div class="panel-head"><div><h3>Usuarios del sistema</h3>
      <div class="desc">Para editar nombre, rol, salario o contraseña de un empleado, usa el módulo <b>Empleados</b>.</div></div></div>
      <div class="panel-body flush table-wrap">${RolesModule._empleadosTable()}</div>
    </div>`;
  },

  _contarAjustes(d) {
    return d && d.permisos ? Object.keys(d.permisos).length : 0;
  },

  _empleadosTable() {
    const users = Object.entries(AuthService.getUsers());
    return `<table><thead><tr><th>Nombre</th><th>Usuario</th><th>Rol</th><th>Permisos propios</th></tr></thead>
    <tbody>${users.map(([u, d]) => {
      const n = RolesModule._contarAjustes(d);
      const accion = d.role === ROLES.ADMIN
        ? '<span style="color:var(--muted);font-size:12px">Acceso completo</span>'
        : `<button class="btn btn-outline btn-sm" onclick="RolesModule.selUsuario('${Helpers.esc(u)}', true)">${n ? `${n} ajuste(s) · ` : ''}Ver / editar</button>`;
      return `<tr><td>${Helpers.esc(d.name)}</td><td>${Helpers.esc(u)}</td><td><span class="badge teal">${ROLE_LABELS[d.role] || d.role}</span></td><td>${accion}</td></tr>`;
    }).join('')}</tbody></table>`;
  },

  // ── Permisos por usuario ───────────────────────────────────────────
  panelUsuarioHTML() {
    const users = Object.entries(AuthService.getUsers()).filter(([, d]) => d.role !== ROLES.ADMIN);
    if (RolesModule._userSel && !users.some(([u]) => u === RolesModule._userSel)) RolesModule._userSel = null;
    return `
    <div class="panel" id="panelPermUsuario">
      <div class="panel-head"><div><h3> Permisos por usuario</h3>
        <div class="desc">Cada usuario hereda los permisos de su rol. Aquí puedes <b>Permitir</b> o <b>Denegar</b> funciones solo para esa persona; lo que dejes en <b>Según su rol</b> sigue lo que marcaste en la matriz.</div></div>
        <select id="permUserSel" onchange="RolesModule.selUsuario(this.value)" style="min-width:220px">
          <option value="">— Selecciona un usuario —</option>
          ${users.map(([u, d]) => `<option value="${Helpers.esc(u)}" ${RolesModule._userSel === u ? 'selected' : ''}>${Helpers.esc(d.name)} (${ROLE_LABELS[d.role] || d.role})</option>`).join('')}
        </select>
      </div>
      <div class="panel-body table-wrap" id="permUsuarioBody">${RolesModule._tablaUsuarioHTML(RolesModule._userSel)}</div>
    </div>`;
  },

  _tablaUsuarioHTML(uname) {
    const users = AuthService.getUsers();
    const u = uname ? users[uname] : null;
    if (!u || u.role === ROLES.ADMIN) {
      return `<div class="empty-state" style="padding:24px;text-align:center;color:var(--muted)">Selecciona un usuario para ver y ajustar sus permisos.</div>`;
    }
    const baseRol = DB.get('roles')[u.role] || [];
    const aj = u.permisos || {};
    const celda = (id, label, esMod, sensible) => {
      const porRol = baseRol.includes(id);
      const v = aj[id] === true ? 'permitir' : (aj[id] === false ? 'denegar' : 'heredar');
      const final = v === 'permitir' ? true : (v === 'denegar' ? false : porRol);
      return `<tr class="${esMod ? 'perm-mod' : 'perm-fn'}">
        <td>${esMod ? '' : '↳ '}${esMod ? RolesModule._nombreGrupo(label) + ' <span class="perm-tag">Acceso al módulo</span>' : Helpers.esc(label)}${sensible ? ' <span title="Función sensible" style="color:var(--warn)">⚠</span>' : ''}</td>
        <td style="text-align:center">${porRol ? '<span class="badge ok">Sí</span>' : '<span class="badge danger">No</span>'}</td>
        <td><select class="perm-user-sel" data-perm="${id}" data-rol="${porRol ? 1 : 0}" onchange="RolesModule._actualizaResultado(this)">
          <option value="heredar" ${v === 'heredar' ? 'selected' : ''}>Según su rol</option>
          <option value="permitir" ${v === 'permitir' ? 'selected' : ''}>Permitir</option>
          <option value="denegar" ${v === 'denegar' ? 'selected' : ''}>Denegar</option>
        </select></td>
        <td style="text-align:center" data-res="${id}">${final ? '<span class="badge ok">Puede</span>' : '<span class="badge danger">No puede</span>'}</td>
      </tr>`;
    };
    const filas = [];
    RolesModule._modulosMatriz().forEach(m => {
      filas.push(celda(m.id, m, true, false));
      PERMISOS.filter(p => p.modulo === m.id).forEach(p => filas.push(celda(p.id, p.label, false, p.sensible)));
    });
    return `
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
        <div style="font-size:13px"><b>${Helpers.esc(u.name)}</b> · rol <span class="badge teal">${ROLE_LABELS[u.role] || u.role}</span></div>
        <div style="display:flex;gap:8px">
          <button class="btn btn-outline btn-sm" onclick="RolesModule.restablecerUsuario()">Volver todo a «Según su rol»</button>
          <button class="btn btn-teal btn-sm" onclick="RolesModule.saveUserPerms()"> Guardar permisos de este usuario</button>
        </div>
      </div>
      <table class="role-matrix"><thead><tr><th>Módulo / Función</th><th>Por su rol</th><th>Ajuste individual</th><th>Resultado</th></tr></thead>
      <tbody>${filas.join('')}</tbody></table>`;
  },

  _actualizaResultado(sel) {
    const porRol = sel.dataset.rol === '1';
    const v = sel.value;
    const final = v === 'permitir' ? true : (v === 'denegar' ? false : porRol);
    const td = document.querySelector(`#permUsuarioBody [data-res="${sel.dataset.perm}"]`);
    if (td) td.innerHTML = final ? '<span class="badge ok">Puede</span>' : '<span class="badge danger">No puede</span>';
  },

  selUsuario(uname, irAlPanel) {
    RolesModule._userSel = uname || null;
    const body = document.getElementById('permUsuarioBody');
    if (body) body.innerHTML = RolesModule._tablaUsuarioHTML(RolesModule._userSel);
    const sel = document.getElementById('permUserSel');
    if (sel) sel.value = RolesModule._userSel || '';
    if (irAlPanel) {
      const p = document.getElementById('panelPermUsuario');
      if (p) p.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  },

  // Llamado desde el módulo Empleados (botón 🔑)
  abrirUsuario(uname) {
    RolesModule._userSel = uname;
    if (Router.currentRoute === 'roles') return RolesModule.selUsuario(uname, true);
    Router.go('roles');
    setTimeout(() => RolesModule.selUsuario(uname, true), 50);
  },

  restablecerUsuario() {
    document.querySelectorAll('#permUsuarioBody .perm-user-sel').forEach(s => {
      s.value = 'heredar';
      RolesModule._actualizaResultado(s);
    });
  },

  saveUserPerms() {
    if (!AuthService.isAdmin()) return;
    const uname = RolesModule._userSel;
    const users = AuthService.getUsers();
    const u = uname ? users[uname] : null;
    if (!u || u.role === ROLES.ADMIN) return Toast.show('Selecciona un usuario.', 'warn');

    const antes = u.permisos || {};
    const nuevo = {};
    document.querySelectorAll('#permUsuarioBody .perm-user-sel').forEach(s => {
      if (s.value === 'permitir') nuevo[s.dataset.perm] = true;
      else if (s.value === 'denegar') nuevo[s.dataset.perm] = false;
    });

    const cambios = [];
    new Set([...Object.keys(antes), ...Object.keys(nuevo)]).forEach(id => {
      if (antes[id] !== nuevo[id]) {
        const f = v => v === true ? 'permitir' : (v === false ? 'denegar' : 'según su rol');
        cambios.push({ permiso: id, antes: f(antes[id]), despues: f(nuevo[id]) });
      }
    });
    if (!cambios.length) return Toast.show('No se detectaron cambios.', 'warn');

    if (Object.keys(nuevo).length) u.permisos = nuevo; else delete u.permisos;
    AuthService.saveUsers(users);
    Toast.show('Permisos del usuario actualizados.');
    AuditoriasModule.registrar('Permisos de usuario actualizados', { usuario: uname, nombre: u.name, cambios }, 'roles');
    App.refresh();
  },

  // ── Guardar matriz por rol ─────────────────────────────────────────
  savePerms() {
    if (!AuthService.isAdmin()) return;
    const roles = DB.get('roles');

    // Guardar estado ANTES de hacer cambios
    const rolesAntes = JSON.parse(JSON.stringify(roles));

    document.querySelectorAll('.role-matrix input[type=checkbox][data-role]').forEach(cb => {
      const r = cb.dataset.role,
        m = cb.dataset.mod;
      roles[r] = roles[r] || [];
      const has = roles[r].includes(m);
      if (cb.checked && !has) roles[r].push(m);
      if (!cb.checked && has) roles[r] = roles[r].filter(x => x !== m);
    });
    roles[ROLES.ADMIN] = ['*'];

    // AUDITORÍA: detallar los cambios por rol
    const cambios = [];
    const roleKeys = Object.keys(ROLE_LABELS).filter(r => r !== ROLES.ADMIN);
    roleKeys.forEach(r => {
      const antes = rolesAntes[r] || [];
      const despues = roles[r] || [];
      const agregados = despues.filter(m => !antes.includes(m));
      const eliminados = antes.filter(m => !despues.includes(m));
      if (agregados.length || eliminados.length) {
        cambios.push({ rol: r, rolLabel: ROLE_LABELS[r], agregados, eliminados });
      }
    });

    if (!cambios.length) {
      Toast.show('No se detectaron cambios en los permisos.', 'warn');
      return;
    }

    DB.save('roles', roles);
    Toast.show('Permisos actualizados.');
    AuditoriasModule.registrar('Permisos actualizados', { cambios }, 'roles');
    App.refresh();
  }
};

// EXPORTAR PARA QUE SEA GLOBAL
console.log('✅ RolesModule cargado correctamente');
window.RolesModule = RolesModule;
