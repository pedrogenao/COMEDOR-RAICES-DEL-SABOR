/* =====================================================================
   MÓDULO: EMPLEADOS - Controlador de empleados (según permisos)
   MEJORA: Se agregó panel "Descuentos por fecha" con filtro de fecha única
   ===================================================================== */

const EmpleadosModule = {
  // ── Fecha local (YYYY-MM-DD) ────────────────────────────────────────
  _localISO(d) {
    d = d || new Date();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${d.getFullYear()}-${m}-${day}`;
  },

  // ── Antigüedad y vacaciones (sin cambios) ──────────────────────────
  _ingreso(u) {
    const f = u.fechaIngreso || DateFilter.dayOf(u.created);
    if (!f) return null;
    const [y, m, d] = f.split('-').map(Number);
    return new Date(y, m - 1, d);
  },

  _addYears(date, n) {
    const r = new Date(date.getFullYear() + n, date.getMonth(), date.getDate());
    if (r.getMonth() !== date.getMonth()) r.setDate(0);
    return r;
  },

  _antiguedad(u) {
    const ing = this._ingreso(u);
    if (!ing) return null;
    const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
    if (ing > hoy) return { texto: 'Aún no inicia', ingreso: ing, futuro: true };

    let años = hoy.getFullYear() - ing.getFullYear();
    if (this._addYears(ing, años) > hoy) años--;
    const baseA = this._addYears(ing, años);
    let meses = (hoy.getFullYear() - baseA.getFullYear()) * 12 + (hoy.getMonth() - baseA.getMonth());
    let baseM = new Date(baseA.getFullYear(), baseA.getMonth() + meses, baseA.getDate());
    if (baseM > hoy) { meses--; baseM = new Date(baseA.getFullYear(), baseA.getMonth() + meses, baseA.getDate()); }
    const dias = Math.round((hoy - baseM) / 86400000);

    const partes = [];
    if (años) partes.push(`${años} ${años === 1 ? 'año' : 'años'}`);
    if (meses) partes.push(`${meses} ${meses === 1 ? 'mes' : 'meses'}`);
    if (dias || !partes.length) partes.push(`${dias} ${dias === 1 ? 'día' : 'días'}`);

    const proxima = this._addYears(ing, años + 1);
    const diasFalta = Math.round((proxima - hoy) / 86400000);
    const ultimo = años >= 1 ? this._addYears(ing, años) : null;
    const diasDesde = ultimo ? Math.round((hoy - ultimo) / 86400000) : null;
    const leToca = ultimo !== null && diasDesde <= 30;

    return { texto: partes.join(', '), años, ingreso: ing, proxima, diasFalta, ultimo, diasDesde, leToca, numero: años + 1 };
  },

  _fmtFecha(d) {
    return d.toLocaleDateString('es-DO', { day: '2-digit', month: 'short', year: 'numeric' });
  },

  _vacacionesHTML(a) {
    if (!a) return '—';
    if (a.futuro) return '—';
    if (a.leToca) {
      return `<span class="badge ok">Le toca · desde ${this._fmtFecha(a.ultimo)}</span><div style="font-size:11px;color:var(--muted);margin-top:3px">${a.diasDesde === 0 ? 'Cumple hoy' : `Hace ${a.diasDesde} día(s)`} · vacaciones del año ${a.años}</div>`;
    }
    const cerca = a.diasFalta <= 30;
    return `<span class="badge ${cerca ? 'warn' : 'teal'}">${this._fmtFecha(a.proxima)}</span><div style="font-size:11px;color:var(--muted);margin-top:3px">${a.años === 0 ? 'Primeras vacaciones' : `Vacaciones del año ${a.numero}`} · en ${a.diasFalta} día(s)</div>`;
  },

  _estadoHTML(u) {
    if (u.activo === false) {
      const f = u.fechaBaja ? this._fmtFecha(new Date(u.fechaBaja + 'T00:00:00')) : '—';
      return `<span class="badge danger">Deshabilitado</span><div style="font-size:11px;color:var(--muted);margin-top:3px">Desde ${f}</div><div style="font-size:11px;color:var(--muted)">${Helpers.esc(u.motivoBaja || '')}</div>`;
    }
    if (u.bloqueadoPorIntentos) {
      return `<span class="badge danger">Bloqueado (intentos)</span><div style="font-size:11px;color:var(--muted);margin-top:3px">Desbloquear en Configuración</div>`;
    }
    return '<span class="badge ok">Habilitado</span>';
  },

  // ── Render principal ───────────────────────────────────────────────
  render() {
    if (!AuthService.can('empleados')) return `<p>Acceso denegado.</p>`;
    const users = AuthService.getUsers();
    const list = Object.entries(users);
    const descuentos = CajaService.getDescuentosNomina() || [];
    const descuentosPendientes = descuentos.filter(d => !d.aplicado);
    const totalDescuentos = descuentosPendientes.reduce((a, d) => a + d.monto, 0);

    const conVac = list.filter(([, u]) => u.role !== ROLES.ADMIN && u.activo !== false).map(([, u]) => EmpleadosModule._antiguedad(u)).filter(a => a && a.leToca).length;
    const proxVac = list.filter(([, u]) => u.role !== ROLES.ADMIN && u.activo !== false).map(([, u]) => EmpleadosModule._antiguedad(u)).filter(a => a && !a.leToca && !a.futuro && a.diasFalta <= 30).length;

    return `
    <div class="kpis kpis-empleados">
      <div class="kpi ok"><div class="label">Con vacaciones disponibles</div><div class="value">${conVac}</div><div class="sub">${proxVac} cumplen año en los próximos 30 días</div></div>
      <div class="kpi warn"><div class="label">Descuentos pendientes por aplicar</div><div class="value">${Helpers.fmt(totalDescuentos)}</div><div class="sub">${descuentosPendientes.length} registro(s)</div></div>
    </div>

    <!-- ⭐ NUEVO: Panel de descuentos con filtro por fecha única -->
    <div class="panel" style="margin-bottom:14px">
      <div class="panel-head">
        <div>
          <h3>Descuentos de nómina por fecha</h3>
          <div class="desc" id="empDescDesc">Consulta los descuentos generados por faltantes de caja</div>
        </div>
        <div class="toolbar">
          <label style="font-size:12px;color:var(--muted);font-weight:600">Fecha</label>
          <input type="date" id="empFecha" class="select-sm" value="${this._localISO()}" max="${this._localISO()}" onchange="EmpleadosModule.filterDescuentos()">
          <button class="btn btn-outline btn-sm" onclick="EmpleadosModule.setRango('hoy')">Hoy</button>
          <button class="btn btn-outline btn-sm" onclick="EmpleadosModule.setRango('todas')">Todas</button>
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table id="empTable">
          <thead>
            <tr>
              <th>Empleado</th>
              <th>Fecha</th>
              <th>Motivo</th>
              <th>Monto</th>
              <th>Estado</th>
            </tr>
          </thead>
          <tbody>
            ${descuentos.length ? descuentos.map(d => this._rowDescuento(d, users)).join('') : ''}
            <tr id="empVacio" style="display:none">
              <td colspan="5" style="text-align:center;padding:28px;color:var(--muted)">
                No hay descuentos en la fecha seleccionada.
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div>
          <h3>Empleados y accesos</h3>
          <div class="desc">${list.filter(([, u]) => u.activo !== false).length} habilitado(s) · ${list.filter(([, u]) => u.activo === false).length} deshabilitado(s)</div>
        </div>
        ${AuthService.tiene('empleados.crear') ? `<button class="btn btn-teal btn-sm" onclick="EmpleadosModule.formEmpleado()">+ Nuevo empleado</button>` : ''}
      </div>
      <div class="panel-body flush table-wrap">
        <table class="empleados-table">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Usuario</th>
              <th>Rol</th>
              <th>Estado</th>
              <th>Ingreso</th>
              <th>Antigüedad</th>
              <th>Vacaciones</th>
              <th>Salario</th>
              <th>Descuentos</th>
              <th class="col-actions">Acciones</th>
            </tr>
          </thead>
          <tbody>${list.length ? list.map(([uname, u]) => {
            const descuentosUser = descuentos.filter(d => d.usuario === uname && !d.aplicado);
            const totalDesc = descuentosUser.reduce((a, d) => a + d.monto, 0);
            const ant = EmpleadosModule._antiguedad(u);
            const inactivo = u.activo === false;
            return `<tr class="${inactivo ? 'row-inactivo' : ''}">
              <td class="cell-main"><b>${Helpers.esc(u.name)}</b></td>
              <td>${Helpers.esc(uname)}</td>
              <td><span class="badge teal">${ROLE_LABELS[u.role] || u.role}</span></td>
              <td class="cell-multi">${EmpleadosModule._estadoHTML(u)}</td>
              <td>${ant ? EmpleadosModule._fmtFecha(ant.ingreso) : '—'}</td>
              <td>${ant ? ant.texto : '—'}</td>
              <td class="cell-multi">${u.role === ROLES.ADMIN || inactivo ? '—' : EmpleadosModule._vacacionesHTML(ant)}</td>
              <td>${Helpers.fmt(u.salarioMensual || 0)}</td>
              <td>${totalDesc > 0 ? `<span class="badge danger">${Helpers.fmt(totalDesc)}</span>` : '—'}</td>
              <td class="col-actions">${AuthService.session().username !== uname
                ? EmpleadosModule._acciones(uname, u, inactivo)
                : '<span class="muted-you">Tú</span>'}</td>
            </tr>`;
          }).join('') : Helpers.emptyRow('No hay empleados', '')}</tbody>
        </table>
      </div>
    </div>
`;
  },

  // ⭐ Fila de descuento con data-f para filtro por fecha
  _rowDescuento(d, users) {
    const f = this._localISO(new Date(d.fecha));
    const user = users[d.usuario];
    const nombre = user ? user.name : (d.usuario || '—');
    return `<tr data-f="${f}">
      <td><b>${Helpers.esc(nombre)}</b></td>
      <td>${Helpers.fmtDateTime(d.fecha)}</td>
      <td>${Helpers.esc(d.motivo || '—')}</td>
      <td>${Helpers.fmt(d.monto)}</td>
      <td>${d.aplicado ? '<span class="badge ok">Aplicado</span>' : '<span class="badge warn">Pendiente</span>'}</td>
    </tr>`;
  },

  setRango(tipo) {
    const input = document.getElementById('empFecha');
    if (!input) return;
    if (tipo === 'hoy') {
      input.value = this._localISO();
    } else {
      input.value = '';
    }
    this.filterDescuentos();
  },

  filterDescuentos() {
    const fecha = document.getElementById('empFecha')?.value || '';

    let visibles = 0;
    document.querySelectorAll('#empTable tbody tr[data-f]').forEach(tr => {
      const f = tr.dataset.f || '';
      const ok = !fecha || f === fecha;
      tr.style.display = ok ? '' : 'none';
      if (ok) visibles++;
    });

    const vacio = document.getElementById('empVacio');
    if (vacio) vacio.style.display = visibles ? 'none' : '';

    const desc = document.getElementById('empDescDesc');
    if (desc) desc.textContent = visibles ? `${visibles} descuento(s) en la fecha` : 'Sin descuentos en la fecha';
  },

  // ═══════════════════════════════════════════════════════════════════
  // MÉTODOS SIN CAMBIOS
  // ═══════════════════════════════════════════════════════════════════

  formDeshabilitar(uname) {
    if (!AuthService.tiene('empleados.deshabilitar')) return Toast.show('No tienes permiso para deshabilitar empleados.', 'err');
    { const _t = AuthService.getUsers()[uname]; if (_t && _t.role === ROLES.ADMIN && !AuthService.isAdmin()) return Toast.show('Solo un administrador puede modificar una cuenta de administrador.', 'err'); }
    const u = AuthService.getUsers()[uname];
    if (!u) return Toast.show('Usuario no encontrado.', 'err');
    Modal.open(`<div class="modal-head"><h3>Deshabilitar empleado</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
    <div class="modal-body">
      <p style="font-size:13px;margin-bottom:12px"><b>${Helpers.esc(u.name)}</b> ya no podrá iniciar sesión. Sus datos e historial se conservan y puedes habilitarlo de nuevo cuando quieras.</p>
      <div class="field"><label>Fecha de salida</label><input type="date" id="dFecha" value="${DateFilter.localISO()}"></div>
      <div class="field"><label>Razón</label><input id="dMotivo" placeholder="Ej: Renuncia, despido, abandono…" maxlength="150"></div>
    </div>
    <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
    <button class="btn btn-teal" onclick="EmpleadosModule.deshabilitarEmpleado('${uname}')">Deshabilitar</button></div>`);
  },

  deshabilitarEmpleado(uname) {
    if (!AuthService.tiene('empleados.deshabilitar')) return Toast.show('No tienes permiso para deshabilitar empleados.', 'err');
    { const _t = AuthService.getUsers()[uname]; if (_t && _t.role === ROLES.ADMIN && !AuthService.isAdmin()) return Toast.show('Solo un administrador puede modificar una cuenta de administrador.', 'err'); }
    const users = AuthService.getUsers();
    const u = users[uname];
    if (!u) return Toast.show('Usuario no encontrado.', 'err');
    if (u.role === ROLES.ADMIN || AuthService.session().username === uname) return Toast.show('No se puede deshabilitar esta cuenta.', 'err');
    const fecha = document.getElementById('dFecha').value;
    const motivo = document.getElementById('dMotivo').value.trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return Toast.show('Indica la fecha de salida.', 'err');
    if (!motivo) return Toast.show('Escribe la razón.', 'err');

    u.activo = false;
    u.fechaBaja = fecha;
    u.motivoBaja = motivo;
    AuthService.saveUsers(users);
    Modal.close();
    Toast.show('Empleado deshabilitado.');
    AuditoriasModule.registrar('Empleado deshabilitado', { usuario: uname, nombre: u.name, fechaBaja: fecha, motivo }, 'empleados');
    App.refresh();
  },

  habilitarEmpleado(uname) {
    if (!AuthService.tiene('empleados.deshabilitar')) return Toast.show('No tienes permiso para habilitar empleados.', 'err');
    { const _t = AuthService.getUsers()[uname]; if (_t && _t.role === ROLES.ADMIN && !AuthService.isAdmin()) return Toast.show('Solo un administrador puede modificar una cuenta de administrador.', 'err'); }
    const u = AuthService.getUsers()[uname];
    if (!u) return Toast.show('Usuario no encontrado.', 'err');
    Modal.confirm('Habilitar empleado', `¿Habilitar de nuevo a ${u.name}? Podrá volver a iniciar sesión.`, () => {
      const users = AuthService.getUsers();
      const x = users[uname];
      if (!x) return;
      const previo = { fechaBaja: x.fechaBaja, motivo: x.motivoBaja };
      x.activo = true;
      delete x.fechaBaja;
      delete x.motivoBaja;
      AuthService.saveUsers(users);
      Toast.show('Empleado habilitado.');
      AuditoriasModule.registrar('Empleado habilitado', { usuario: uname, nombre: x.name, bajaAnterior: previo }, 'empleados');
      App.refresh();
    });
  },

  _acciones(uname, u, inactivo) {
    const esAdminCta = u.role === ROLES.ADMIN;
    const soyAdmin = AuthService.isAdmin();
    if (esAdminCta && !soyAdmin) return '<span style="color:var(--muted);font-size:12px">—</span>';
    const b = [];
    if (AuthService.tiene('empleados.editar')) b.push(`<button class="icon-btn" title="Editar empleado" onclick="EmpleadosModule.editarEmpleado('${uname}')">✏️</button>`);
    if (soyAdmin && !esAdminCta) b.push(`<button class="icon-btn" title="Permisos de este usuario" onclick="RolesModule.abrirUsuario('${uname}')">🔑</button>`);
    if (!esAdminCta && AuthService.tiene('empleados.deshabilitar')) {
      b.push(inactivo
        ? `<button class="icon-btn" title="Habilitar empleado" onclick="EmpleadosModule.habilitarEmpleado('${uname}')">✅</button>`
        : `<button class="icon-btn" title="Deshabilitar empleado" onclick="EmpleadosModule.formDeshabilitar('${uname}')">🚫</button>`);
    }
    if (AuthService.tiene('empleados.eliminar')) b.push(`<button class="icon-btn" title="Eliminar" onclick="EmpleadosModule.eliminarEmpleado('${uname}')">🗑️</button>`);
    return b.length ? b.join('\n') : '<span style="color:var(--muted);font-size:12px">—</span>';
  },

  formEmpleado() {
    if (!AuthService.tiene('empleados.crear')) return Toast.show('No tienes permiso para crear empleados.', 'err');

    const roles = Object.keys(ROLE_LABELS).filter(r => r !== ROLES.ADMIN);
    Modal.open(`<div class="modal-head"><h3>Nuevo empleado</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
    <div class="modal-body">
      <div class="field"><label>Nombre completo</label><input id="eNombre" placeholder="Nombre del empleado"></div>
      <div class="field"><label>Usuario</label><input id="eUser" placeholder="usuario" autocomplete="off"></div>
      <div class="field"><label>Contraseña</label><input type="password" id="ePass" placeholder="Mínimo 6 caracteres" autocomplete="new-password"></div>
      <div class="field"><label>Rol</label><select id="eRol">${roles.map(r => `<option value="${r}">${ROLE_LABELS[r]}</option>`).join('')}</select></div>
      <div class="field"><label>Salario mensual</label><input type="number" id="eSalario" min="0" step="0.01" value="0"></div>
      <div class="field"><label>Fecha de ingreso</label><input type="date" id="eIngreso" value="${DateFilter.localISO()}" max="${DateFilter.localISO()}"></div>
      <p style="font-size:12px;color:var(--muted);margin-top:8px">Los permisos se configuran por rol en <b>Roles y Usuarios</b>; ahí también puedes ajustarlos para este usuario en particular (botón 🔑).</p>
    </div>
    <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
    <button class="btn btn-teal" onclick="EmpleadosModule.saveEmpleado()">Crear cuenta</button></div>`);
  },

  async saveEmpleado() {
    if (!AuthService.tiene('empleados.crear')) return Toast.show('No tienes permiso para crear empleados.', 'err');
    const name = document.getElementById('eNombre').value.trim();
    const user = document.getElementById('eUser').value.trim();
    const pass = document.getElementById('ePass').value;
    const role = document.getElementById('eRol').value;
    const salario = parseFloat(document.getElementById('eSalario').value) || 0;
    const ingreso = document.getElementById('eIngreso').value;
    const r = await AuthService.register(user, pass, name, role, salario, ingreso);
    if (!r.ok) return Toast.show(r.msg, 'err');
    Modal.close();
    Toast.show('Empleado creado correctamente.');

    AuditoriasModule.registrar('Empleado registrado', {
      usuario: user,
      nombre: name,
      rol: role,
      salario: salario
    }, 'empleados');

    App.refresh();
  },

  editarEmpleado(uname) {
    if (!AuthService.tiene('empleados.editar')) return Toast.show('No tienes permiso para editar empleados.', 'err');
    { const _t = AuthService.getUsers()[uname]; if (_t && _t.role === ROLES.ADMIN && !AuthService.isAdmin()) return Toast.show('Solo un administrador puede modificar una cuenta de administrador.', 'err'); }
    const users = AuthService.getUsers();
    const u = users[uname];
    if (!u) return Toast.show('Usuario no encontrado.', 'err');
    const roles = Object.keys(ROLE_LABELS).filter(r => r !== ROLES.ADMIN);
    const descuentos = CajaService.getDescuentosNomina() || [];
    const descuentosUser = descuentos.filter(d => d.usuario === uname && !d.aplicado);

    Modal.open(`<div class="modal-head"><h3>Editar empleado: ${Helpers.esc(u.name)}</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
    <div class="modal-body">
      <div class="field"><label>Nombre completo</label><input id="eNombre" value="${Helpers.esc(u.name)}" placeholder="Nombre del empleado"></div>
      <div class="field"><label>Usuario</label><input id="eUser" value="${Helpers.esc(uname)}" disabled style="opacity:0.7;cursor:not-allowed" title="El usuario no se puede cambiar"></div>
      <div class="field"><label>Nueva contraseña <span style="font-weight:400;color:var(--muted)">(dejar vacío para no cambiar)</span></label><input type="password" id="ePass" placeholder="Mínimo 6 caracteres" autocomplete="new-password"></div>
      <div class="field"><label>Rol</label><select id="eRol">${roles.map(r => `<option value="${r}" ${u.role === r ? 'selected' : ''}>${ROLE_LABELS[r]}</option>`).join('')}</select></div>
      <div class="field"><label>Salario mensual</label><input type="number" id="eSalario" min="0" step="0.01" value="${u.salarioMensual || 0}"></div>
      <div class="field"><label>Fecha de ingreso</label><input type="date" id="eIngreso" value="${u.fechaIngreso || DateFilter.dayOf(u.created)}" max="${DateFilter.localISO()}"></div>
      <div style="margin-top:14px;padding:12px;background:#f8fafc;border-radius:8px">
        <h4 style="font-size:13px;color:var(--navy);margin-bottom:8px">Descuentos pendientes</h4>
        ${descuentosUser.length ? descuentosUser.map(d => `
          <div style="display:flex;justify-content:space-between;font-size:12px;padding:4px 0;border-bottom:1px solid var(--line)">
            <span>${Helpers.esc(d.motivo)}</span>
            <span class="badge danger">${Helpers.fmt(d.monto)}</span>
          </div>
        `).join('') : '<span style="color:var(--muted);font-size:12px">No hay descuentos pendientes</span>'}
      </div>
      <p style="font-size:12px;color:var(--muted);margin-top:12px">Los permisos de este empleado dependen de su <b>rol</b> y de los ajustes individuales. Configúralos en <b>Roles y Usuarios</b>.</p>
    </div>
    <div class="modal-foot"><button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
    <button class="btn btn-teal" onclick="EmpleadosModule.saveEmpleadoEdit('${uname}')">Guardar cambios</button></div>`);
  },

  editarSalario(uname) {
    this.editarEmpleado(uname);
  },

  async saveEmpleadoEdit(uname) {
    if (!AuthService.tiene('empleados.editar')) return Toast.show('No tienes permiso para editar empleados.', 'err');
    { const _t = AuthService.getUsers()[uname]; if (_t && _t.role === ROLES.ADMIN && !AuthService.isAdmin()) return Toast.show('Solo un administrador puede modificar una cuenta de administrador.', 'err'); }
    const users = AuthService.getUsers();
    const u = users[uname];
    if (!u) return Toast.show('Usuario no encontrado.', 'err');

    const name = document.getElementById('eNombre').value.trim();
    const pass = document.getElementById('ePass').value;
    const role = document.getElementById('eRol').value;
    const salarioNuevo = parseFloat(document.getElementById('eSalario').value) || 0;
    const ingresoNuevo = document.getElementById('eIngreso').value;

    if (!name) return Toast.show('El nombre es obligatorio.', 'err');
    if (pass && pass.length < 6) return Toast.show('La contraseña debe tener al menos 6 caracteres.', 'err');

    const antes = {
      nombre: u.name,
      rol: u.role,
      salario: u.salarioMensual || 0
    };

    const cambioRol = u.role !== role;
    u.name = name;
    u.role = role;
    u.salarioMensual = salarioNuevo;
    let ajustesLimpiados = 0;
    if (cambioRol && u.permisos) {
      ajustesLimpiados = Object.keys(u.permisos).length;
      delete u.permisos;
    }
    if (/^\d{4}-\d{2}-\d{2}$/.test(ingresoNuevo)) u.fechaIngreso = ingresoNuevo;
    if (pass) u.password = await AuthService.hashPassword(pass);

    AuthService.saveUsers(users);
    if (cambioRol) AuthService.bumpVersion();

    const session = AuthService.session();
    if (session && session.username === uname) {
      session.name = name;
      session.role = role;
      session.salarioMensual = salarioNuevo;
      sessionStorage.setItem('mcs_session', JSON.stringify(session));
    }

    Modal.close();
    Toast.show(cambioRol
      ? 'Empleado actualizado. El nuevo rol se aplica ahora mismo.'
      : 'Empleado actualizado correctamente.');

    AuditoriasModule.registrar('Empleado actualizado', {
      usuario: uname,
      antes: antes,
      despues: {
        nombre: name,
        rol: role,
        salario: salarioNuevo,
        passwordCambiada: !!pass,
        ajustesLimpiados: ajustesLimpiados
      }
    }, 'empleados');

    App.refresh();
  },

  saveSalario(uname) {
    this.editarEmpleado(uname);
  },

  eliminarEmpleado(uname) {
    if (!AuthService.tiene('empleados.eliminar')) return Toast.show('No tienes permiso para eliminar empleados.', 'err');
    { const _t = AuthService.getUsers()[uname]; if (_t && _t.role === ROLES.ADMIN && !AuthService.isAdmin()) return Toast.show('Solo un administrador puede modificar una cuenta de administrador.', 'err'); }

    const users = AuthService.getUsers();
    const u = users[uname];
    if (!u) return Toast.show('Usuario no encontrado.', 'err');

    const nombreEmpleado = u.name;
    const rolEmpleado = u.role;
    const salarioEmpleado = u.salarioMensual || 0;

    Modal.confirm('Eliminar empleado', '¿Deseas revocar el acceso de este empleado al sistema?', () => {
      const users = AuthService.getUsers();
      delete users[uname];
      AuthService.saveUsers(users);
      Toast.show('Empleado eliminado.');

      AuditoriasModule.registrar('Empleado eliminado', {
        usuario: uname,
        nombre: nombreEmpleado,
        rol: rolEmpleado,
        salario: salarioEmpleado
      }, 'empleados');

      App.refresh();
    });
  }
};

window.EmpleadosModule = EmpleadosModule;