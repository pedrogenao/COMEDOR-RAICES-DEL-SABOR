/* =====================================================================
   MÓDULO: AUDITORIAS - Registro de todos los movimientos del sistema
   Conserva únicamente los movimientos de los últimos 7 días.
   Registra automáticamente TODAS las acciones de TODOS los usuarios:
   - Inicio/cierre de sesión
   - Ventas (crear, editar, anular, borrar)
   - Abonos a créditos
   - Pagos (gastos, nómina, suplidores, préstamos)
   - Gestión de productos, clientes, empleados, roles
   - Apertura/cierre de caja
   - Cambios en permisos
   ===================================================================== */

console.log(' Cargando AuditoriasModule...');

const AuditoriasModule = {
  // Los movimientos se conservan solo los últimos 7 días
  DIAS_RETENCION: 7,

  // ============================================================
  // PURGA: elimina registros con más de 7 días de antigüedad.
  // Devuelve la lista ya depurada. Solo guarda si hubo cambios.
  // ============================================================
  purgarAntiguos(guardar = true) {
    const lista = DB.get('auditorias') || [];
    const limite = Date.now() - this.DIAS_RETENCION * 24 * 60 * 60 * 1000;
    const vigentes = lista.filter(a => {
      const t = new Date(a.fecha).getTime();
      return !isNaN(t) && t >= limite;
    });
    if (vigentes.length !== lista.length && guardar) {
      DB.save('auditorias', vigentes);
    }
    return vigentes;
  },

  // ============================================================
  // REGISTRAR UNA ACCIÓN EN EL AUDITOR
  // ============================================================
  registrar(accion, detalle = {}, modulo = 'general') {
    try {
      const session = AuthService.session();
      // Antes de agregar, descartar lo que ya pasó de 7 días
      const auditorias = this.purgarAntiguos(false);
      auditorias.push({
        id: DB.nextSeq('auditorias'),
        fecha: new Date().toISOString(),
        usuario: session ? session.username : 'sistema',
        nombre:  session ? session.name     : 'Sistema',
        rol:     session ? session.role     : 'sistema',
        accion, modulo,
        detalle: Object.fromEntries(
          Object.entries(detalle).filter(([, v]) => v !== null && v !== undefined && v !== '')
        )
      });
      DB.save('auditorias', auditorias);
    } catch (e) {
      console.warn('Error registrando auditoría:', e.message);
    }
  },

  _getIP() { return null; },

  // ============================================================
  // RENDER - Vista de auditorías (solo admin)
  // ============================================================
  render() {
    if (!AuthService.can('auditorias')) {
      return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)"> No tienes permiso para acceder a este módulo.</div></div>`;
    }

    const auditorias = [...AuditoriasModule.purgarAntiguos()].sort((a, b) => new Date(b.fecha) - new Date(a.fecha));
    const hoy = auditorias.filter(a => Helpers.isToday(a.fecha));
    const total = auditorias.length;

    // Estadísticas por acción
    const stats = {};
    auditorias.forEach(a => {
      stats[a.accion] = (stats[a.accion] || 0) + 1;
    });

    // Estadísticas por usuario
    const usuarios = {};
    auditorias.forEach(a => {
      usuarios[a.usuario] = (usuarios[a.usuario] || 0) + 1;
    });

    // Top 5 acciones más frecuentes
    const topAcciones = Object.entries(stats)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    // Top 5 usuarios más activos
    const topUsuarios = Object.entries(usuarios)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 5);

    return `
    <div class="kpis">
      <div class="kpi teal">
        <div class="label"> Movimientos (7 días)</div>
        <div class="value">${total}</div>
        <div class="sub">${hoy.length} hoy</div>
      </div>
      <div class="kpi navy">
        <div class="label"> Usuarios activos</div>
        <div class="value">${Object.keys(usuarios).length}</div>
        <div class="sub">${Object.keys(AuthService.getUsers()).length} registrados</div>
      </div>
      <div class="kpi warn">
        <div class="label"> Acciones únicas</div>
        <div class="value">${Object.keys(stats).length}</div>
        <div class="sub">tipos de movimientos</div>
      </div>
      <div class="kpi ok">
        <div class="label"> Usuario más activo</div>
        <div class="value" style="font-size:18px">${topUsuarios.length ? Helpers.esc(topUsuarios[0][0]) : '—'}</div>
        <div class="sub">${topUsuarios.length ? topUsuarios[0][1] + ' acciones' : ''}</div>
      </div>
    </div>

    <div class="grid-2">
      <div class="panel">
        <div class="panel-head"><h3> Acciones más frecuentes</h3></div>
        <div class="panel-body">
          ${topAcciones.length ? topAcciones.map(([accion, count]) => `
            <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)">
              <span style="font-size:13px">${Helpers.esc(accion)}</span>
              <span class="badge teal">${count}</span>
            </div>
          `).join('') : '<span style="color:var(--muted)">No hay acciones registradas</span>'}
        </div>
      </div>
      <div class="panel">
        <div class="panel-head"><h3> Usuarios más activos</h3></div>
        <div class="panel-body">
          ${topUsuarios.length ? topUsuarios.map(([usuario, count]) => `
            <div style="display:flex;justify-content:space-between;padding:6px 0;border-bottom:1px solid var(--line)">
              <span style="font-size:13px">${Helpers.esc(usuario)}</span>
              <span class="badge ok">${count}</span>
            </div>
          `).join('') : '<span style="color:var(--muted)">No hay usuarios activos</span>'}
        </div>
      </div>
    </div>

    <div class="panel">
      <div class="panel-head">
        <div><h3> Registro completo de auditorías</h3><div class="desc">Movimientos de los últimos 7 días · los más antiguos se eliminan automáticamente</div></div>
        <div class="toolbar">
          <div class="search-box"><input id="auditSearch" placeholder="Buscar por usuario, acción o módulo…" oninput="AuditoriasModule._filter()"></div>
          <select id="auditFilterAccion" onchange="AuditoriasModule._filter()" class="select-sm">
            <option value="">Todos los tipos</option>
            ${Object.keys(stats).sort().map(a => `<option value="${Helpers.esc(a)}">${Helpers.esc(a)}</option>`).join('')}
          </select>
          ${AuthService.tiene('auditorias.limpiar') ? `<button class="btn btn-danger btn-sm" onclick="AuditoriasModule._limpiar()"> Limpiar historial</button>` : ''}
        </div>
      </div>
      <div class="panel-body flush table-wrap">
        <table id="auditTable">
          <thead>
            <tr>
              <th>Fecha/Hora</th>
              <th>Usuario</th>
              <th>Rol</th>
              <th>Acción</th>
              <th>Módulo</th>
              <th>Detalle</th>
            </tr>
          </thead>
          <tbody>
            ${auditorias.length ? auditorias.map(a => `
              <tr data-search="${Helpers.esc((a.usuario + ' ' + a.accion + ' ' + a.modulo + ' ' + JSON.stringify(a.detalle)).toLowerCase())}"
                  data-accion="${Helpers.esc(a.accion)}">
                <td style="font-size:12px">${Helpers.fmtDateTime(a.fecha)}</td>
                <td><b>${Helpers.esc(a.usuario)}</b> <small style="color:var(--muted)">${Helpers.esc(a.nombre || '')}</small></td>
                <td><span class="badge ${a.rol === 'admin' ? 'danger' : 'teal'}">${a.rol || 'sistema'}</span></td>
                <td><span class="badge navy">${Helpers.esc(a.accion)}</span></td>
                <td><span class="badge">${Helpers.esc(a.modulo)}</span></td>
                <td style="font-size:12px;max-width:300px;word-break:break-word">
                  ${a.detalle ? Object.entries(a.detalle).map(([k, v]) => {
                    if (typeof v === 'object') v = JSON.stringify(v);
                    return `<span style="color:var(--muted)">${k}:</span> <b>${Helpers.esc(String(v))}</b>`;
                  }).join(' · ') : '—'}
                </td>
              </tr>
            `).join('') : Helpers.emptyRow('No hay auditorías registradas', '')}
          </tbody>
        </table>
      </div>
    </div>`;
  },

  // ============================================================
  // FILTRAR AUDITORÍAS
  // ============================================================
  _filter() {
    const q = document.getElementById('auditSearch')?.value?.toLowerCase() || '';
    const accion = document.getElementById('auditFilterAccion')?.value || '';
    document.querySelectorAll('#auditTable tbody tr[data-search]').forEach(tr => {
      const matchSearch = !q || tr.dataset.search.includes(q);
      const matchAccion = !accion || tr.dataset.accion === accion;
      tr.style.display = matchSearch && matchAccion ? '' : 'none';
    });
  },

  // ============================================================
  // LIMPIAR HISTORIAL
  // ============================================================
  _limpiar() {
    if (!AuthService.tiene('auditorias.limpiar')) return;
    Modal.confirm(' Limpiar historial de auditorías', 
      'Esta acción eliminará TODOS los movimientos registrados (últimos 7 días). No se puede deshacer. ¿Estás seguro?', 
      () => {
        DB.save('auditorias', []);
        // DB.saveAll() eliminado — el debounce de 3s agrupa las escrituras
        Toast.show('Historial de auditorías limpiado.');
        App.refresh();
      }, true);
  },

  // ============================================================
  // WRAPPER PARA REGISTRAR ACCIONES DESDE OTROS MÓDULOS
  // ============================================================
  log(accion, detalle = {}, modulo = 'general') {
    this.registrar(accion, detalle, modulo);
  }
};

console.log(' AuditoriasModule cargado correctamente');
window.AuditoriasModule = AuditoriasModule;