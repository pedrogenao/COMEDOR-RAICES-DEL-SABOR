/* =====================================================================
   MÓDULO: CONFIGURACIÓN
   Solo accesible por el administrador.
   Permite:
   - Editar datos de la empresa (nombre, RNC, dirección, teléfono, redes)
   - Promover un empleado a administrador
   - Cambiar contraseñas de usuarios
   - Gestionar categorías de productos (nombre + color)
   ===================================================================== */

const ConfiguracionModule = {
  render() {
    if (!AuthService.can('configuracion')) {
      return `<div class="panel"><div class="panel-body" style="text-align:center;padding:40px;color:var(--muted)"> No tienes permiso para acceder a esta sección.</div></div>`;
    }
    // Cada panel lleva data-perm: se quitan los que este usuario no tiene permitidos.
    const wrap = document.createElement('div');
    wrap.innerHTML = ConfiguracionModule._html();
    wrap.querySelectorAll('[data-perm]').forEach(el => { if (!AuthService.tiene(el.dataset.perm)) el.remove(); });
    wrap.querySelectorAll('[data-perm-any]').forEach(el => {
      if (!el.dataset.permAny.split(',').some(p => AuthService.tiene(p))) el.remove();
    });
    return wrap.innerHTML;
  },

  _html() {
    const empresa = DB.get('empresa');
    const users   = AuthService.getUsers();
    const empleados = Object.entries(users).filter(([u, d]) => d.role !== ROLES.ADMIN);

    return `
    <div class="kpis">
      <div class="kpi navy"><div class="ic"></div><div class="label">Configuración del sistema</div><div class="value" style="font-size:14px">Según tus permisos</div></div>
    </div>

    <!-- ===== DATOS DE LA EMPRESA ===== -->
    <div data-perm="configuracion.empresa" class="panel" style="margin-bottom:14px">
      <div class="panel-head"><div><h3> Datos de la empresa</h3><div class="desc">Esta información aparece en los tickets de venta, el menú y reportes impresos</div></div></div>
      <div class="panel-body">
        <div style="display:flex;flex-wrap:wrap;gap:18px;align-items:flex-start;margin-bottom:16px;padding-bottom:16px;border-bottom:1px solid var(--line)">
          <div style="text-align:center">
            <div id="cfgLogoPreview" style="width:88px;height:88px;border-radius:14px;background:#f1f5f9;border:1px dashed var(--line);display:flex;align-items:center;justify-content:center;overflow:hidden;margin:0 auto 8px">
              ${empresa.logo
                ? `<img src="${empresa.logo}" alt="Logo" style="width:100%;height:100%;object-fit:contain">`
                : `<span style="font-size:28px;font-weight:800;color:var(--navy)">${Helpers.esc((empresa.nombre || 'MC').trim().charAt(0).toUpperCase())}</span>`}
            </div>
            <input type="file" id="cfgLogoFile" accept="image/png,image/jpeg,image/webp,image/svg+xml" style="display:none" onchange="ConfiguracionModule._onLogoSeleccionado(this)">
            <div style="display:flex;gap:6px;justify-content:center;flex-wrap:wrap">
              <button type="button" class="btn btn-outline btn-sm" onclick="document.getElementById('cfgLogoFile').click()">Subir logo</button>
              ${empresa.logo ? `<button type="button" class="btn btn-danger btn-sm" onclick="ConfiguracionModule.quitarLogo()">Quitar</button>` : ''}
            </div>
            <div style="font-size:11px;color:var(--muted);margin-top:6px;max-width:160px">PNG o JPG, se comprime automático (máx. ~200 KB)</div>
          </div>
          <div style="flex:1;min-width:220px">
            <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:14px">
              <div class="field" style="margin:0"><label>Nombre del negocio</label><input id="cfgNombre" value="${Helpers.esc(empresa.nombre || '')}"></div>
              <div class="field" style="margin:0"><label>RNC</label><input id="cfgRnc" value="${Helpers.esc(empresa.rnc || '')}"></div>
              <div class="field" style="margin:0"><label>Teléfono</label><input id="cfgTelefono" value="${Helpers.esc(empresa.telefono || '')}"></div>
              <div class="field" style="margin:0"><label>Dirección</label><input id="cfgDireccion" value="${Helpers.esc(empresa.direccion || '')}"></div>
            </div>
          </div>
        </div>
        <div style="margin-top:4px">
          <div style="font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.4px;margin-bottom:12px"> Redes sociales</div>
          <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px">
            <div class="field" style="margin:0">
              <label> WhatsApp</label>
              <input id="cfgWhatsapp" placeholder="Ej: 8095550190" value="${Helpers.esc(empresa.whatsapp || '')}">
            </div>
            <div class="field" style="margin:0">
              <label> Instagram</label>
              <input id="cfgInstagram" placeholder="@usuario" value="${Helpers.esc(empresa.instagram || '')}">
            </div>
            <div class="field" style="margin:0">
              <label> Facebook</label>
              <input id="cfgFacebook" placeholder="Nombre de la página" value="${Helpers.esc(empresa.facebook || '')}">
            </div>
            <div class="field" style="margin:0">
              <label> TikTok</label>
              <input id="cfgTiktok" placeholder="@usuario" value="${Helpers.esc(empresa.tiktok || '')}">
            </div>
          </div>
        </div>
        <div style="margin-top:16px;border-top:1px solid var(--line);padding-top:16px">
          <div class="field" style="margin:0">
            <label>Política de devoluciones y reglas (se ve al escanear el QR)</label>
            <textarea id="cfgPoliticaDevoluciones" rows="5" maxlength="500" placeholder="Déjalo vacío para usar el texto profesional por defecto.">${Helpers.esc(empresa.politicaDevoluciones || '')}</textarea>
            <div style="font-size:11px;color:var(--muted);margin-top:4px">NO se imprime en la factura: el cliente la ve solo al escanear el código QR del ticket. Máximo 500 caracteres (más texto vuelve el QR difícil de leer). Si lo dejas vacío se usa la política por defecto.</div>
          </div>
        </div>
        <div style="margin-top:16px;text-align:right">
          <button class="btn btn-teal" onclick="ConfiguracionModule.guardarEmpresa()"> Guardar cambios</button>
        </div>
      </div>
    </div>

    <!-- ===== SEGURIDAD DE ACCESO ===== -->
    <div data-perm="configuracion.seguridad" class="panel" style="margin-bottom:14px">
      <div class="panel-head">
        <div><h3>🛡️ Seguridad de acceso</h3><div class="desc">Cada usuario tiene 4 intentos fallidos por día; al superarlos su cuenta queda bloqueada hasta que la desbloquees aquí (o con el botón del aviso en Telegram). La cuenta de administrador nunca se bloquea para siempre: tras 4 fallos entra en una pausa de 15 minutos que se levanta sola.</div></div>
        <button class="btn btn-outline" type="button" onclick="ConfiguracionModule.cargarSeguridad()">↻ Actualizar</button>
      </div>
      <div class="panel-body" id="secPanel"><p style="color:var(--muted);font-size:13px">Cargando…</p></div>
    </div>

    <!-- ===== TELEGRAM ===== -->
    <div data-perm="configuracion.seguridad" class="panel" style="margin-bottom:14px">
      <div class="panel-head"><div><h3> Notificaciones por Telegram</h3><div class="desc">Avisos de cierre de caja y pagos, y alertas de seguridad (usuario no registrado, cuenta bloqueada, amenazas a los datos). El token se guarda solo en el servidor: nadie lo puede leer desde el navegador.</div></div></div>
      <div class="panel-body">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));gap:14px">
          <div class="field" style="margin:0"><label>Token del bot</label><input type="password" id="cfgTgToken" autocomplete="off" placeholder="123456:ABC..."></div>
          <div class="field" style="margin:0"><label>Chat ID</label><input id="cfgTgChat" autocomplete="off" placeholder="Ej: 123456789"></div>
        </div>
        <div id="cfgTgEstado" style="font-size:12px;color:var(--muted);margin-top:10px"></div>
        <div style="margin-top:12px;text-align:right;display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap">
          <button class="btn btn-outline" type="button" onclick="ConfiguracionModule.probarTelegram()">Enviar prueba</button>
          <button class="btn btn-teal" type="button" onclick="ConfiguracionModule.guardarTelegram()"> Guardar Telegram</button>
        </div>
      </div>
    </div>

    <!-- ===== PROMOVER EMPLEADO A ADMIN ===== -->
    <div data-perm="configuracion.promoverAdmin" class="panel" style="margin-bottom:14px">
      <div class="panel-head"><div><h3> Promover empleado a administrador</h3><div class="desc">El empleado seleccionado pasará a tener acceso completo al sistema</div></div></div>
      <div class="panel-body">
        ${empleados.length === 0 ? `<p style="color:var(--muted);font-size:13px">No hay empleados registrados para promover.</p>` : `
        <div style="background:#fff3cd;padding:12px 14px;border-radius:8px;margin-bottom:14px;border-left:4px solid #ffc107;font-size:13px">
          <b> Atención:</b> Solo puede existir un administrador. Promover a otro empleado transferirá los privilegios.
        </div>
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end">
          <div class="field" style="flex:1;min-width:200px;margin:0">
            <label>Selecciona el empleado</label>
            <select id="cfgPromoverUsuario">
              <option value="">— Selecciona —</option>
              ${empleados.map(([u, d]) => `<option value="${Helpers.esc(u)}">${Helpers.esc(d.name)} (${ROLE_LABELS[d.role] || d.role})</option>`).join('')}
            </select>
          </div>
          <button class="btn btn-danger" onclick="ConfiguracionModule.promoverAdmin()"> Promover a Administrador</button>
        </div>`}
      </div>
    </div>

    <!-- ===== CAMBIAR CONTRASEÑA ===== -->
    <div data-perm="configuracion.password" class="panel" style="margin-bottom:14px">
      <div class="panel-head"><div><h3> Cambiar contraseña de un usuario</h3><div class="desc">El administrador puede restablecer la contraseña de cualquier usuario</div></div></div>
      <div class="panel-body">
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end">
          <div class="field" style="flex:1;min-width:180px;margin:0">
            <label>Usuario</label>
            <select id="cfgCambiarPwdUsuario">
              <option value="">— Selecciona —</option>
              ${Object.entries(users).filter(([u, d]) => AuthService.isAdmin() || d.role !== ROLES.ADMIN).map(([u, d]) => `<option value="${Helpers.esc(u)}">${Helpers.esc(d.name)} (${Helpers.esc(u)})</option>`).join('')}
            </select>
          </div>
          <div class="field" style="flex:1;min-width:180px;margin:0">
            <label>Nueva contraseña</label>
            <input type="password" id="cfgNuevaPwd" placeholder="Mínimo 6 caracteres">
          </div>
          <button class="btn btn-teal" onclick="ConfiguracionModule.cambiarPassword()"> Cambiar contraseña</button>
        </div>
      </div>
    </div>

    <!-- ===== DESCUENTO DE COTIZACIONES ===== -->
    <div data-perm="configuracion.cotizacion" class="panel" style="margin-bottom:14px">
      <div class="panel-head"><div><h3> Descuento en cotizaciones</h3><div class="desc">Se aplica automáticamente en el módulo Cotización cuando el subtotal alcanza el importe indicado</div></div></div>
      <div class="panel-body">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;align-items:end">
          <div class="field" style="margin:0"><label>Descuento activo</label>
            <select id="cfgCotActivo" style="width:100%;padding:8px 12px;border:1px solid var(--line);border-radius:6px;background:white">
              <option value="1" ${empresa.cotDescActivo !== false ? 'selected' : ''}>Sí, aplicar descuento</option>
              <option value="0" ${empresa.cotDescActivo === false ? 'selected' : ''}>No aplicar descuento</option>
            </select>
          </div>
          <div class="field" style="margin:0"><label>Porcentaje a deducir (%)</label><input type="number" id="cfgCotPct" min="0" max="100" step="0.01" value="${empresa.cotDescPct !== undefined ? empresa.cotDescPct : 3}"></div>
          <div class="field" style="margin:0"><label>A partir del importe (RD$)</label><input type="number" id="cfgCotDesde" min="0" step="0.01" value="${empresa.cotDescDesde !== undefined ? empresa.cotDescDesde : 5000}"></div>
        </div>
        <p style="font-size:12px;color:var(--muted);margin-top:12px">Ejemplo: con 3% a partir de RD$ 5,000.00, una cotización de RD$ 8,000.00 recibe RD$ 240.00 de descuento. Las cotizaciones ya generadas conservan el descuento con el que se hicieron.</p>
        <div style="margin-top:12px;text-align:right">
          <button class="btn btn-teal" onclick="ConfiguracionModule.guardarCotizacion()"> Guardar descuento</button>
        </div>
      </div>
    </div>

    <!-- ===== DELIVERY ===== -->
    <div data-perm="configuracion.delivery" class="panel" style="margin-bottom:14px">
      <div class="panel-head"><div><h3> Precio del delivery</h3><div class="desc">Monto que se cobra por cada pedido con delivery. En Ventas, el cajero marca «Pedido con delivery» y este monto se suma a la factura (contado o crédito).</div></div></div>
      <div class="panel-body">
        <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(220px,1fr));gap:14px;align-items:end">
          <div class="field" style="margin:0"><label>Precio por pedido con delivery (RD$)</label><input type="number" id="cfgDeliveryPrecio" min="0" step="0.01" value="${Number(empresa.deliveryPrecio) || 0}"></div>
        </div>
        <p style="font-size:12px;color:var(--muted);margin-top:12px">La factura detalla «Monto platos» y «Monto delivery». Las facturas ya hechas conservan el monto con el que se cobraron. Con 0 la opción de delivery no se puede usar.</p>
        <div style="margin-top:12px;text-align:right">
          <button class="btn btn-teal" onclick="ConfiguracionModule.guardarDelivery()"> Guardar precio</button>
        </div>
      </div>
    </div>

    <!-- ===== RESPALDO DE DATOS ===== -->
    <div data-perm-any="configuracion.respaldo,configuracion.restaurar" class="panel" style="margin-bottom:14px">
      <div class="panel-head"><div><h3> Respaldo de datos</h3><div class="desc">Descarga una copia completa del sistema o restaura una anterior</div></div></div>
      <div class="panel-body">
        <div style="display:flex;gap:12px;flex-wrap:wrap;align-items:flex-end">
          <button data-perm="configuracion.respaldo" class="btn btn-teal" onclick="ConfiguracionModule.exportarRespaldo()"> Descargar respaldo</button>
          <button data-perm="configuracion.restaurar" class="btn btn-outline" onclick="document.getElementById('cfgArchivoRespaldo').click()"> Restaurar desde archivo</button>
          <input data-perm="configuracion.restaurar" type="file" id="cfgArchivoRespaldo" accept=".json,application/json" style="display:none" onchange="ConfiguracionModule.importarRespaldo(this)">
        </div>
        <p style="font-size:12px;color:var(--muted);margin-top:12px">El respaldo incluye ventas, productos, clientes, usuarios y toda la configuración. Guárdalo en un lugar seguro. Al restaurar, los datos actuales se reemplazan por los del archivo.</p>
      </div>
    </div>

    <!-- ===== GESTIÓN DE CATEGORÍAS ===== -->
    <div data-perm="configuracion.categorias" class="panel">
      <div class="panel-head">
        <div><h3> Categorías de productos</h3><div class="desc">Estas categorías se usan en ventas, cotizaciones e inventario</div></div>
        <button class="btn btn-teal btn-sm" onclick="ConfiguracionModule.nuevaCategoria()"> Nueva categoría</button>
      </div>
      <div class="panel-body">
        <div id="cfgCategoriasList">${ConfiguracionModule._renderCategoriasList()}</div>
      </div>
    </div>`;
  },

  guardarEmpresa() {
    if (!AuthService.tiene('configuracion.empresa')) return;
    const empresa = DB.get('empresa');
    empresa.nombre    = document.getElementById('cfgNombre').value.trim();
    empresa.rnc       = document.getElementById('cfgRnc').value.trim();
    empresa.telefono  = document.getElementById('cfgTelefono').value.trim();
    empresa.direccion = document.getElementById('cfgDireccion').value.trim();
    empresa.whatsapp  = document.getElementById('cfgWhatsapp').value.trim();
    empresa.instagram = document.getElementById('cfgInstagram').value.trim();
    empresa.facebook  = document.getElementById('cfgFacebook').value.trim();
    empresa.tiktok    = document.getElementById('cfgTiktok').value.trim();
    const pol = document.getElementById('cfgPoliticaDevoluciones');
    if (pol) empresa.politicaDevoluciones = pol.value.trim();
    // Logo: se guarda al subir (cfgLogoPending) o se conserva el actual
    if (this._logoPendiente !== undefined) {
      if (this._logoPendiente) empresa.logo = this._logoPendiente;
      else delete empresa.logo;
      this._logoPendiente = undefined;
    }

    if (!empresa.nombre) return Toast.show('El nombre del negocio es obligatorio.', 'err');
    DB.save('empresa', empresa);
    Toast.show('Datos de la empresa actualizados correctamente.');
    AuditoriasModule.registrar('Empresa actualizada', { nombre: empresa.nombre, conLogo: !!empresa.logo }, 'configuracion');
    try { if (typeof App !== 'undefined' && App.aplicarBranding) App.aplicarBranding(); } catch (e) {}
    if (typeof App !== 'undefined' && App.refresh) App.refresh();
  },

  _logoPendiente: undefined,

  _onLogoSeleccionado(input) {
    const file = input?.files && input.files[0];
    if (!file) return;
    if (!/^image\//.test(file.type)) return Toast.show('Selecciona una imagen (PNG, JPG o WebP).', 'err');
    if (file.size > 4 * 1024 * 1024) return Toast.show('La imagen es muy pesada (máx. 4 MB).', 'err');

    const reader = new FileReader();
    reader.onload = () => {
      ConfiguracionModule._comprimirLogo(reader.result, (dataUrl) => {
        if (!dataUrl) return Toast.show('No se pudo procesar el logo.', 'err');
        this._logoPendiente = dataUrl;
        const prev = document.getElementById('cfgLogoPreview');
        if (prev) prev.innerHTML = `<img src="${dataUrl}" alt="Logo" style="width:100%;height:100%;object-fit:contain">`;
        Toast.show('Logo listo. Pulsa «Guardar cambios» para aplicarlo.', 'ok');
      });
    };
    reader.onerror = () => Toast.show('Error al leer el archivo.', 'err');
    reader.readAsDataURL(file);
  },

  _comprimirLogo(dataUrl, cb) {
    try {
      const img = new Image();
      img.onload = () => {
        const max = 256;
        let w = img.width, h = img.height;
        if (w > max || h > max) {
          const r = Math.min(max / w, max / h);
          w = Math.round(w * r);
          h = Math.round(h * r);
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(0, 0, w, h);
        ctx.drawImage(img, 0, 0, w, h);
        // Preferir JPEG para peso bajo; si hay transparencia fuerte usar PNG
        let out = canvas.toDataURL('image/jpeg', 0.82);
        if (out.length > 220000) out = canvas.toDataURL('image/jpeg', 0.7);
        if (out.length > 280000) out = canvas.toDataURL('image/jpeg', 0.55);
        cb(out);
      };
      img.onerror = () => cb(null);
      img.src = dataUrl;
    } catch (e) {
      cb(null);
    }
  },

  quitarLogo() {
    if (!AuthService.tiene('configuracion.empresa')) return;
    this._logoPendiente = null;
    const prev = document.getElementById('cfgLogoPreview');
    const empresa = DB.get('empresa') || {};
    if (prev) {
      prev.innerHTML = `<span style="font-size:28px;font-weight:800;color:var(--navy)">${Helpers.esc((empresa.nombre || 'MC').trim().charAt(0).toUpperCase())}</span>`;
    }
    Toast.show('Logo marcado para quitar. Pulsa «Guardar cambios».', 'warn');
  },

  // ── SEGURIDAD DE ACCESO ──────────────────────────────────────────────
  _TIPOS_EVENTO: {
    login_ok: ['Inicio de sesión', 'ok'], bad_password: ['Contraseña incorrecta', 'warn'],
    unknown_user: ['Usuario no registrado', 'warn'], account_locked: ['Cuenta bloqueada', 'danger'], admin_paused: ['Admin en pausa', 'danger'], paused_attempt: ['Intento en cuenta en pausa', 'warn'],
    locked_attempt: ['Intento en cuenta bloqueada', 'warn'], ip_blocked: ['Red bloqueada', 'danger'],
    ip_blocked_attempt: ['Intento desde red bloqueada', 'warn'], disabled_login: ['Cuenta deshabilitada', 'warn'],
    unlocked: ['Desbloqueo', 'ok'], admin_setup: ['Administrador inicial', 'warn'],
    setup_denied: ['Alta de admin rechazada', 'danger'], admin_action_denied: ['Función de admin denegada', 'danger'],
    roles_tamper: ['Intento de cambiar roles', 'danger'], admin_escalation: ['Intento de ser administrador', 'danger'],
    admin_tamper: ['Intento de tocar a un admin', 'danger'], self_escalation: ['Intento de darse permisos', 'danger'],
    mass_delete: ['Caída masiva de datos', 'danger'], admin_created: ['Nuevo administrador', 'warn'],
    password_changed: ['Contraseña cambiada', 'ok']
  },

  async cargarSeguridad() {
    const box = document.getElementById('secPanel');
    if (!box || !AuthService.isAdmin()) return;
    const r = await Security.api('locks');
    if (!r.ok) {
      box.innerHTML = `<p style="color:var(--danger);font-size:13px">${Helpers.esc(r.msg || 'No se pudo cargar la información de seguridad.')}</p>`;
      return;
    }
    const f = v => v ? new Date(v).toLocaleString('es-DO', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '—';
    const btn = (kind, id) => `<button class="btn btn-teal" type="button" data-kind="${kind}" data-id="${Helpers.esc(id)}" onclick="ConfiguracionModule.desbloquear(this)">🔓 Desbloquear</button>`;

    const bloqueadas = r.bloqueados.length ? `
      <div class="table-wrap"><table>
        <thead><tr><th>Usuario</th><th>Bloqueada</th><th>Última IP</th><th></th></tr></thead>
        <tbody>${r.bloqueados.map(x => `<tr><td><b>${Helpers.esc(x.username)}</b></td><td>${f(x.locked_at)}</td><td>${Helpers.esc(x.last_ip || '—')}</td><td style="text-align:right">${btn('user', x.username)}</td></tr>`).join('')}</tbody>
      </table></div>` : '<p style="color:var(--ok);font-size:13px;margin:0 0 6px">✓ No hay cuentas bloqueadas.</p>';

    const ips = r.ipsBloqueadas.length ? `
      <div style="font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;margin:16px 0 8px">Redes bloqueadas</div>
      <div class="table-wrap"><table><tbody>${r.ipsBloqueadas.map(x => `<tr><td>${Helpers.esc(x.ip)}</td><td>hasta ${f(x.blocked_until)}</td><td style="text-align:right">${btn('ip', x.ip)}</td></tr>`).join('')}</tbody></table></div>` : '';

    const fallos = r.conFallos.length ? `
      <div style="font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;margin:16px 0 8px">Con intentos fallidos hoy</div>
      <div style="display:flex;flex-wrap:wrap;gap:8px">${r.conFallos.map(x => `<span class="badge warn">${Helpers.esc(x.username)} · ${x.attempts}/4</span>`).join('')}</div>` : '';

    const eventos = r.eventos.length ? `
      <details style="margin-top:16px"><summary style="cursor:pointer;font-size:13px;font-weight:600;color:var(--navy)">Últimos eventos de seguridad (${r.eventos.length})</summary>
        <div class="table-wrap" style="margin-top:8px"><table>
          <thead><tr><th>Fecha</th><th>Evento</th><th>Usuario</th><th>IP</th></tr></thead>
          <tbody>${r.eventos.map(e => {
            const t = this._TIPOS_EVENTO[e.type] || [e.type, 'warn'];
            return `<tr><td>${f(e.created_at)}</td><td><span class="badge ${t[1]}">${Helpers.esc(t[0])}</span></td><td>${Helpers.esc(e.username || '—')}</td><td>${Helpers.esc(e.ip || '—')}</td></tr>`;
          }).join('')}</tbody>
        </table></div></details>` : '';

    box.innerHTML = `<div style="font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;margin-bottom:8px">Cuentas bloqueadas</div>${bloqueadas}${ips}${fallos}${eventos}`;

    // Estado de Telegram
    const tg = await Security.api('tg_get');
    const chat = document.getElementById('cfgTgChat');
    const tok = document.getElementById('cfgTgToken');
    const est = document.getElementById('cfgTgEstado');
    if (tg.ok && chat) {
      if (!chat.value) chat.value = tg.chatId || '';
      if (tok) tok.placeholder = tg.hasToken ? '•••••••• (guardado, escribe para reemplazar)' : '123456:ABC...';
      if (est) est.innerHTML = (tg.hasToken && tg.chatId)
        ? '<span style="color:var(--ok)">● Telegram configurado.</span> Las alertas de seguridad llegan a este chat.'
        : '<span style="color:var(--danger)">● Telegram sin configurar:</span> no recibirás alertas de seguridad hasta completarlo.';
    }
  },

  desbloquear(btn) {
    if (!AuthService.isAdmin()) return;
    const kind = btn.dataset.kind, id = btn.dataset.id;
    Modal.confirm('¿Desbloquear?',
      kind === 'user' ? `La cuenta «${id}» podrá volver a iniciar sesión y tendrá 4 intentos nuevos.` : `La red ${id} podrá volver a intentar iniciar sesión.`,
      async () => {
        const r = await Security.api('unlock', { kind, id });
        if (!r.ok) return Toast.show(r.msg || 'No se pudo desbloquear.', 'err');
        Toast.show('Desbloqueado.');
        AuditoriasModule.registrar('Acceso desbloqueado', { tipo: kind, objetivo: id }, 'configuracion');
        this.cargarSeguridad();
      });
  },

  async guardarTelegram() {
    if (!AuthService.isAdmin()) return;
    const token = document.getElementById('cfgTgToken').value.trim();   // vacío = conservar el actual
    const chatId = document.getElementById('cfgTgChat').value.trim();
    const r = await Security.api('tg_set', { token, chatId });
    if (!r.ok) return Toast.show(r.msg || 'No se pudo guardar Telegram.', 'err');
    document.getElementById('cfgTgToken').value = '';
    Toast.show(r.webhook ? 'Telegram guardado. El botón de desbloqueo quedó activo.' : 'Telegram guardado, pero el botón Desbloquear NO quedó activo (usa «Enviar prueba» para ver el motivo).', r.webhook ? 'ok' : 'warn');
    AuditoriasModule.registrar('Telegram configurado', { chatId }, 'configuracion');
    this.cargarSeguridad();
  },

  async probarTelegram() {
    if (!AuthService.isAdmin()) return;
    const r = await Security.api('tg_test');
    if (r.ok && r.webhook === false) return Toast.show('Prueba enviada, pero el botón Desbloquear NO está activo: ' + (r.webhookError || 'revisa la función en Supabase.'), 'warn');
    Toast.show(r.ok ? 'Mensaje de prueba enviado. Botón Desbloquear activo.' : (r.msg || 'No se pudo enviar.'), r.ok ? 'ok' : 'err');
  },

  guardarCotizacion() {
    if (!AuthService.tiene('configuracion.cotizacion')) return;
    const activo = document.getElementById('cfgCotActivo').value === '1';
    const pct = parseFloat(document.getElementById('cfgCotPct').value);
    const desde = parseFloat(document.getElementById('cfgCotDesde').value);
    if (isNaN(pct) || pct < 0 || pct > 100) return Toast.show('El porcentaje debe estar entre 0 y 100.', 'err');
    if (isNaN(desde) || desde < 0) return Toast.show('Ingresa un importe válido.', 'err');
    const empresa = DB.get('empresa');
    empresa.cotDescActivo = activo;
    empresa.cotDescPct = pct;
    empresa.cotDescDesde = desde;
    DB.save('empresa', empresa);
    Toast.show('Descuento de cotizaciones actualizado.');
    AuditoriasModule.registrar('Descuento de cotizaciones actualizado', { activo, porcentaje: pct, desde }, 'configuracion');
  },

  guardarDelivery() {
    if (!AuthService.tiene('configuracion.delivery')) return;
    const precio = parseFloat(document.getElementById('cfgDeliveryPrecio').value);
    if (isNaN(precio) || precio < 0) return Toast.show('Ingresa un precio válido (0 o más).', 'err');
    const empresa = DB.get('empresa');
    const anterior = Number(empresa.deliveryPrecio) || 0;
    empresa.deliveryPrecio = Math.round(precio * 100) / 100;
    DB.save('empresa', empresa);
    Toast.show('Precio del delivery actualizado: ' + Helpers.fmt(empresa.deliveryPrecio));
    AuditoriasModule.registrar('Precio de delivery actualizado', { anterior, nuevo: empresa.deliveryPrecio }, 'configuracion');
  },

  promoverAdmin() {
    if (!AuthService.isAdmin()) return;
    const username = document.getElementById('cfgPromoverUsuario').value;
    if (!username) return Toast.show('Selecciona un empleado para promover.', 'err');

    Modal.confirm(
      ' ¿Promover a administrador?',
      `El empleado pasará a ser administrador del sistema con acceso completo. ¿Estás seguro?`,
      () => {
        const users = AuthService.getUsers();
        if (!users[username]) return Toast.show('Usuario no encontrado.', 'err');

        const session = AuthService.session();
        if (session && users[session.username]) {
          users[session.username].role = ROLES.CAJERO;
        }

        users[username].role = ROLES.ADMIN;
        AuthService.saveUsers(users);
        Toast.show(` ${users[username].name} es ahora administrador.`);
        AuditoriasModule.registrar('Empleado promovido a admin', { usuario: username }, 'configuracion');
        App.refresh();
      }
    );
  },

  async cambiarPassword() {
    if (!AuthService.tiene('configuracion.password')) return;
    const username = document.getElementById('cfgCambiarPwdUsuario').value;
    const nueva    = document.getElementById('cfgNuevaPwd').value;
    if (!username) return Toast.show('Selecciona un usuario.', 'err');
    if (!nueva || nueva.length < 6) return Toast.show('La contraseña debe tener al menos 6 caracteres.', 'err');

    const users = AuthService.getUsers();
    if (!users[username]) return Toast.show('Usuario no encontrado.', 'err');
    if (users[username].role === ROLES.ADMIN && !AuthService.isAdmin()) return Toast.show('Solo un administrador puede cambiar la contraseña de un administrador.', 'err');
    users[username].password = await AuthService.hashPassword(nueva);
    AuthService.saveUsers(users);
    document.getElementById('cfgNuevaPwd').value = '';
    Toast.show(` Contraseña de ${users[username].name} actualizada.`);
    AuditoriasModule.registrar('Contraseña cambiada', { usuario: username }, 'configuracion');
  },

  exportarRespaldo() {
    if (!AuthService.tiene('configuracion.respaldo')) return;
    const backup = DB.exportar();
    const blob = new Blob([JSON.stringify(backup)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `respaldo_cibao_sur_${Helpers.todayISO()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
    Toast.show('Respaldo descargado.');
    AuditoriasModule.registrar('Respaldo descargado', { colecciones: Object.keys(backup.data).length }, 'configuracion');
  },

  importarRespaldo(input) {
    if (!AuthService.tiene('configuracion.restaurar')) return;
    const file = input.files && input.files[0];
    input.value = '';
    if (!file) return;
    const reader = new FileReader();
    reader.onerror = () => Toast.show('No se pudo leer el archivo.', 'err');
    reader.onload = () => {
      let backup;
      try { backup = JSON.parse(reader.result); } catch (e) { return Toast.show('El archivo no es un JSON válido.', 'err'); }
      if (!backup || backup.app !== 'minimarket-cibao-sur' || !backup.data) {
        return Toast.show('El archivo no es un respaldo válido de este sistema.', 'err');
      }
      const fecha = backup.fecha ? new Date(backup.fecha).toLocaleString('es-DO') : 'fecha desconocida';
      Modal.confirm(
        ' Restaurar respaldo',
        `Se reemplazarán TODOS los datos actuales por los del respaldo del ${fecha}. Esta acción no se puede deshacer. Te recomendamos descargar un respaldo actual antes de continuar.`,
        async () => {
          try {
            const n = await DB.restaurar(backup);
            Toast.show(`Respaldo restaurado (${n} colecciones). Recargando…`);
            setTimeout(() => location.reload(), 1200);
          } catch (e) {
            Toast.show(e.message || 'Error al restaurar el respaldo.', 'err');
          }
        }
      );
    };
    reader.readAsText(file);
  },

  // =====================================================================
  // GESTIÓN DE CATEGORÍAS - SIN ICONOS (solo nombre y color)
  // =====================================================================

  _COLORES: [
    '#4e8ef7','#06b6d4','#22c55e','#f59e0b','#ec4899','#f97316',
    '#8b5cf6','#ef4444','#14b8a6','#84cc16','#f43f5e','#0ea5e9',
    '#a78bfa','#fb923c','#34d399','#fbbf24','#60a5fa','#c084fc'
  ],

  _nextCatId() {
    const cats = DB.get('categorias');
    if (!cats || cats.length === 0) return 1;
    return Math.max(...cats.map(c => c.id || 0)) + 1;
  },

  _renderCategoriasList() {
    const categorias = DB.get('categorias');
    if (!categorias || categorias.length === 0) {
      return `<p style="color:var(--muted);font-size:13px;padding:12px 0">No hay categorías. Agrega la primera con el botón "+".</p>`;
    }
    const productos = DB.get('productos');
    return `
      <table style="width:100%;border-collapse:collapse">
        <thead>
          <tr style="border-bottom:2px solid var(--line)">
            <th style="text-align:left;padding:8px 12px;font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px">Categoría</th>
            <th style="text-align:left;padding:8px 12px;font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px">Color</th>
            <th style="text-align:left;padding:8px 12px;font-size:11px;color:var(--muted);text-transform:uppercase;letter-spacing:.5px">Productos</th>
            <th style="padding:8px 12px"></th>
          </tr>
        </thead>
        <tbody>
          ${categorias.map((cat, idx) => {
            const total = productos.filter(p => p.categoria === cat.nombre).length;
            return `
            <tr style="border-bottom:1px solid var(--line)">
              <td style="padding:10px 12px">
                <span style="display:inline-flex;align-items:center;gap:8px;font-weight:600">
                  <span style="width:20px;height:20px;border-radius:4px;background:${cat.color || '#4e8ef7'};display:inline-block"></span>
                  ${Helpers.esc(cat.nombre)}
                </span>
              </td>
              <td style="padding:10px 12px">
                <span style="display:inline-flex;align-items:center;gap:6px;font-size:12px;font-family:monospace">
                  <span style="width:18px;height:18px;border-radius:4px;background:${cat.color || '#4e8ef7'};display:inline-block"></span>
                  ${cat.color || '#4e8ef7'}
                </span>
              </td>
              <td style="padding:10px 12px;font-size:13px;color:var(--muted)">${total} producto(s)</td>
              <td style="padding:10px 12px;text-align:right;white-space:nowrap">
                <button class="icon-btn" onclick="ConfiguracionModule.editarCategoria(${idx})" title="Editar">✏️</button>
                <button class="icon-btn" onclick="ConfiguracionModule.eliminarCategoria(${idx})" title="Eliminar" style="color:var(--danger)">🗑️</button>
              </td>
            </tr>`;
          }).join('')}
        </tbody>
      </table>`;
  },

  _refreshCategoriasList() {
    const el = document.getElementById('cfgCategoriasList');
    if (el) el.innerHTML = this._renderCategoriasList();
  },

  _formCategoriaHTML(cat) {
    const coloresHTML = this._COLORES.map(col => `
      <button type="button" class="color-picker-btn ${cat && cat.color === col ? 'selected' : ''}"
              data-color="${col}"
              onclick="ConfiguracionModule._selectColor(this)"
              style="width:36px;height:36px;border-radius:8px;background:${col};border:3px solid ${cat && cat.color === col ? '#1e293b' : 'transparent'};cursor:pointer;transition:all 0.2s"></button>`).join('');

    return `
      <div class="field full" style="margin-bottom:14px">
        <label>Nombre de la categoría</label>
        <input id="cfgCatNombre" value="${cat ? Helpers.esc(cat.nombre) : ''}" placeholder="Ej: Bebidas, Lácteos, Snacks…" style="width:100%">
      </div>
      <div>
        <label style="display:block;font-size:12px;font-weight:700;color:var(--muted);text-transform:uppercase;letter-spacing:.4px;margin-bottom:8px">🎨 Color</label>
        <div id="cfgCatColorPicker" style="display:flex;flex-wrap:wrap;gap:6px;padding:8px;border:1px solid var(--line);border-radius:8px;background:#fafafa">
          ${coloresHTML}
        </div>
        <input type="hidden" id="cfgCatColor" value="${cat ? cat.color : '#4e8ef7'}">
        <div style="margin-top:8px;font-size:12px;color:var(--muted)">Selecciona un color para identificar esta categoría</div>
      </div>`;
  },

  _selectColor(btn) {
    document.querySelectorAll('.color-picker-btn').forEach(b => {
      b.style.borderColor = 'transparent';
      b.classList.remove('selected');
    });
    btn.style.borderColor = '#1e293b';
    btn.classList.add('selected');
    document.getElementById('cfgCatColor').value = btn.dataset.color;
  },

  nuevaCategoria() {
    if (!AuthService.tiene('configuracion.categorias')) return;
    Modal.open(`
      <div class="modal-head"><h3> Nueva categoría</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        ${this._formCategoriaHTML(null)}
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="ConfiguracionModule.guardarCategoria(null)">Agregar</button>
      </div>`);
    setTimeout(() => { const el = document.getElementById('cfgCatNombre'); if (el) el.focus(); }, 100);
  },

  editarCategoria(idx) {
    if (!AuthService.tiene('configuracion.categorias')) return;
    const categorias = DB.get('categorias');
    const cat = categorias[idx];
    if (!cat) return Toast.show('Categoría no encontrada.', 'err');
    Modal.open(`
      <div class="modal-head"><h3> Editar categoría</h3><button class="modal-close" onclick="Modal.close()">✕</button></div>
      <div class="modal-body">
        ${this._formCategoriaHTML(cat)}
      </div>
      <div class="modal-foot">
        <button class="btn btn-outline" onclick="Modal.close()">Cancelar</button>
        <button class="btn btn-teal" onclick="ConfiguracionModule.guardarCategoria(${idx})">Guardar cambios</button>
      </div>`);
    setTimeout(() => { const el = document.getElementById('cfgCatNombre'); if (el) { el.focus(); el.select(); } }, 100);
  },

  guardarCategoria(idx) {
    if (!AuthService.tiene('configuracion.categorias')) return;
    const nombre = (document.getElementById('cfgCatNombre').value || '').trim();
    const color  = document.getElementById('cfgCatColor').value || '#4e8ef7';
    if (!nombre) return Toast.show('El nombre no puede estar vacío.', 'err');

    const categorias = DB.get('categorias');

    if (idx === null) {
      // Nueva categoría
      if (categorias.some(c => c.nombre.toLowerCase() === nombre.toLowerCase())) {
        return Toast.show('Ya existe una categoría con ese nombre.', 'err');
      }
      categorias.push({ id: this._nextCatId(), nombre, color });
      Toast.show(` Categoría "${nombre}" agregada.`);
      AuditoriasModule.registrar('Categoría agregada', { nombre, color }, 'configuracion');
    } else {
      // Editar existente
      const cat = categorias[idx];
      const nombreAntiguo = cat.nombre;
      if (categorias.some((c, i) => i !== idx && c.nombre.toLowerCase() === nombre.toLowerCase())) {
        return Toast.show('Ya existe una categoría con ese nombre.', 'err');
      }
      // Actualizar productos que tenían el nombre anterior
      let actualizados = 0;
      if (nombreAntiguo !== nombre) {
        const productos = DB.get('productos');
        productos.forEach(p => { if (p.categoria === nombreAntiguo) { p.categoria = nombre; actualizados++; } });
        if (actualizados > 0) DB.save('productos', productos);
      }
      categorias[idx] = { ...cat, nombre, color };
      Toast.show(` Categoría actualizada${actualizados ? ` (${actualizados} producto(s) actualizados)` : ''}.`);
      AuditoriasModule.registrar('Categoría editada', { antes: nombreAntiguo, ahora: nombre, color, productosActualizados: actualizados }, 'configuracion');
    }

    DB.save('categorias', categorias);
    Modal.close();
    this._refreshCategoriasList();
    App.refresh();
  },

  eliminarCategoria(idx) {
    if (!AuthService.tiene('configuracion.categorias')) return;
    const categorias = DB.get('categorias');
    const cat = categorias[idx];
    if (!cat) return Toast.show('Categoría no encontrada.', 'err');

    const productosConCat = DB.get('productos').filter(p => p.categoria === cat.nombre).length;
    const aviso = productosConCat > 0
      ? `\n\n ${productosConCat} producto(s) tienen esta categoría y quedarán sin clasificar.`
      : '';

    Modal.confirm(
      ' Eliminar categoría',
      `¿Seguro que deseas eliminar "${cat.nombre}"?${aviso}`,
      () => {
        const cats = DB.get('categorias');
        cats.splice(idx, 1);
        DB.save('categorias', cats);
        Toast.show(` Categoría "${cat.nombre}" eliminada.`);
        AuditoriasModule.registrar('Categoría eliminada', { nombre: cat.nombre, productosAfectados: productosConCat }, 'configuracion');
        this._refreshCategoriasList();
        App.refresh();
      }
    );
  }
};

window.ConfiguracionModule = ConfiguracionModule;
console.log(' ConfiguracionModule cargado correctamente');
