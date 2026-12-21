/* =====================================================================
   MÓDULO: DATABASE — Directo a Supabase + Secuencias Anti-Duplicado
   
   GARANTÍAS DE ID:
   1. nextSeq escribe la secuencia en localStorage al instante (síncrono)
      y en Supabase con debounce corto (400ms).
   2. Al iniciar, se compara: Supabase vs localStorage vs max(id real)
      → se usa siempre el mayor de los tres.
   3. La ID de la factura se asigna con el valor de retorno de nextSeq,
      nunca releyendo DB.get('secuencias') después.
   ===================================================================== */

const DB = {
  collections: {
    empresa: null, usuarios: null, roles: null, secuencias: null,
    productos: null, clientes: null, vendedores: null, empleados: null,
    facturas: null, creditos: null, abonos: null, contabilidad: null,
    auditorias: null, cierres: null, roi: null, descuentos_nomina: null,
    bonos_nomina: null, recordatorios: null,
    caja: null, enEspera: null, gastos: null, pagosNomina: null,
    proveedores: null, facturasSuplidores: null, pagosSuplidores: null,
    prestamos: null, pagosPrestamos: null, cuentas: null,
    categorias: null, saldos: null, movimientosRecientes: null,
    pantallaCliente: null, platosDelDia: null
  },

  _ready: false,
  _saveTimer: null,
  _pendingKeys: new Set(),
  _channel: null,
  _contabilidadLen: 0,
  _updatedAt: {},        // key -> última marca updated_at vista (evita aplicar eventos viejos)
  _rtEstado: 'init',
  _rtReconTimer: null,
  _rtReconIntentos: 0,
  _resyncando: false,
  _pollTimer: null,
  _pingKeys: new Set(),   // claves avisadas por app_ping (se agrupan antes de traerlas)
  _pingTimer: null,

  // Todas las claves van a Supabase
  _remoteKeys: new Set([
    'empresa','usuarios','roles','secuencias','productos','clientes',
    'empleados','facturas','creditos','abonos','cierres','caja',
    'gastos','proveedores','facturasSuplidores','pagosSuplidores',
    'prestamos','pagosPrestamos','cuentas','enEspera','descuentos_nomina',
    'bonos_nomina','recordatorios',
    'pagosNomina','roi','categorias','saldos','movimientosRecientes',
    'contabilidad','auditorias','pantallaCliente','platosDelDia'
  ]),

  // Qué campo de ID tiene cada colección (para validar secuencias al inicio)
  _seqMap: {
    factura:       'facturas',
    producto:      'productos',
    cliente:       'clientes',
    credito:       'creditos',
    abono:         'abonos',
    contab:        'contabilidad',
    cierre:        'cierres',
    auditorias:    'auditorias',
    espera:        'enEspera',
    gasto:         'gastos',
    proveedor:     'proveedores',
    compraSuplidor:'facturasSuplidores',
    pagoSuplidor:  'pagosSuplidores',
    prestamo:      'prestamos',
    pagoPrestamo:  'pagosPrestamos',
    cuenta:        'cuentas'
  },

  // Debounce de datos normales (400ms). Secuencias se guardan al instante.
  _DEBOUNCE_MS: 400,
  _SEQ_KEY: 'mcs_secuencias',  // clave localStorage para secuencias

  // ── INIT ────────────────────────────────────────────────────────────
  async init() {
    this._pendingKeys = new Set();

    try {
      const { data, error } = await supabaseClient
        .from('app_data')
        .select('key, value, updated_at');
      if (error) throw error;
      // Con RLS cerrado, una sesión no válida no da error: devuelve 0 filas.
      if (!data || !data.length) { const e = new Error('Sin acceso a los datos'); e.sinAcceso = true; throw e; }

      const porClave = {};
      (data || []).forEach(r => {
        porClave[r.key] = r.value;
        if (r.updated_at) this._updatedAt[r.key] = r.updated_at;
      });

      const faltantes = [];
      Object.keys(this.collections).forEach(key => {
        if (porClave[key] !== undefined) {
          this.collections[key] = porClave[key];
        } else {
          this.collections[key] = this.getDefaultCollection(key);
          if (this._remoteKeys.has(key)) faltantes.push(key);
        }
      });

      // Primer arranque: sembrar claves vacías
      if (faltantes.length) {
        const filas = faltantes.map(key => ({ key, value: this.collections[key] }));
        await supabaseClient.from('app_data').upsert(filas, { onConflict: 'key' });
      }

      // Completar roles nuevos (Cocinera, Delivery, Limpieza) en bases ya existentes
      this._completarRoles();
      // Permisos por función: los roles existentes conservan lo que ya podían hacer
      this._completarPermisos();

      // ── REPARAR SECUENCIAS ──────────────────────────────────────────
      // Compara Supabase vs localStorage vs max(id real) y usa el mayor
      this._repararSecuencias();

      // Sincronizar contador de contabilidad
      this._contabilidadLen = Array.isArray(this.collections['contabilidad'])
        ? this.collections['contabilidad'].length : 0;

      this._ready = true;
      this._suscribirRealtime();

    } catch (e) {
      // Sesión inválida o vencida: no se muestra nada de la copia local
      if (e.sinAcceso || e.code === '42501' || e.status === 401 || e.status === 403 || !Security.token()) {
        console.warn('[DB] Acceso denegado:', e.message);
        this._ready = false;
        Security.vencida('Tu sesión no es válida. Inicia sesión de nuevo.');
        return this;
      }
      // Sin conexión: cargar desde localStorage
      console.warn('[DB] Sin Supabase, usando localStorage:', e.message);
      const prefix = 'mcs_';
      Object.keys(this.collections).forEach(key => {
        const stored = localStorage.getItem(prefix + key);
        if (stored) {
          try { this.collections[key] = JSON.parse(stored); }
          catch { this.collections[key] = this.getDefaultCollection(key); }
        } else {
          this.collections[key] = this.getDefaultCollection(key);
        }
      });
      // En modo offline también reparar secuencias
      this._completarPermisos();
      this._repararSecuencias();
      this._contabilidadLen = Array.isArray(this.collections['contabilidad'])
        ? this.collections['contabilidad'].length : 0;
      this._ready = true;
    }

    return this;
  },

  // ── REPARAR SECUENCIAS ──────────────────────────────────────────────
  // Garantiza que cada secuencia sea ≥ al mayor ID real que existe.
  // También compara con el valor guardado en localStorage (por si se
  // cerró el app antes de que el debounce subiera el valor a Supabase).
  _repararSecuencias() {
    const seq = this.collections['secuencias'] || this.getDefaultCollection('secuencias');

    // 1. Leer secuencias de localStorage (pueden ser más nuevas que Supabase)
    try {
      const local = localStorage.getItem(this._SEQ_KEY);
      if (local) {
        const seqLocal = JSON.parse(local);
        Object.keys(seqLocal).forEach(k => {
          if ((seqLocal[k] || 0) > (seq[k] || 0)) {
            seq[k] = seqLocal[k];
          }
        });
      }
    } catch { /* ignorar */ }

    // 2. Validar contra el ID más alto real en cada colección
    Object.entries(this._seqMap).forEach(([seqKey, colKey]) => {
      const col = this.collections[colKey];
      if (!Array.isArray(col) || col.length === 0) return;
      const maxId = col.reduce((m, item) => Math.max(m, item.id || 0), 0);
      if (maxId >= (seq[seqKey] || 0)) {
        seq[seqKey] = maxId + 1;
        console.log(`[DB] Secuencia "${seqKey}" reparada: ${maxId + 1} (máx ID encontrado: ${maxId})`);
      }
    });

    this.collections['secuencias'] = seq;

    // Guardar la secuencia reparada en localStorage inmediatamente
    try {
      localStorage.setItem(this._SEQ_KEY, JSON.stringify(seq));
      localStorage.setItem('mcs_secuencias', JSON.stringify(seq));
    } catch { /* ignorar */ }

    // Y programar guardado en Supabase
    this._pendingKeys.add('secuencias');
  },

  // ── SEGURIDAD DE DATOS ───────────────────────────────────────────────
  // Colecciones críticas: no se permiten escrituras sin sesión válida.
  // Esto NO reemplaza RLS de Supabase, pero impide que alguien manipule
  // la app desde la consola del navegador sin haber iniciado sesión.
  _CRITICAL_WRITE: new Set(['usuarios', 'roles', 'empresa', 'auditorias', 'secuencias', 'cuentas']),
  _CRITICAL_EXPORT: new Set(['usuarios', 'roles', 'empresa']),
  _securityAlerted: false,

  _sesionValida() {
    try {
      if (typeof AuthService === 'undefined' || typeof Security === 'undefined') return false;
      if (!Security.token()) return false;                 // sin token del servidor no hay sesión
      const s = AuthService.session && AuthService.session();
      if (!s || !s.username) return false;
      const users = this.collections['usuarios'];
      if (users && typeof users === 'object') {
        const u = users[s.username];
        if (!u || u.activo === false) return false;
      }
      return true;
    } catch (e) {
      return false;
    }
  },

  _alertaSeguridad(msg) {
    console.warn('[SEGURIDAD]', msg);
    try {
      if (typeof AuthService !== 'undefined' && AuthService._notificarAmenaza) {
        // Evitar spam: máximo una alerta de este tipo por minuto
        const ahora = Date.now();
        if (!this._lastSecAlert || ahora - this._lastSecAlert > 60000) {
          this._lastSecAlert = ahora;
          AuthService._notificarAmenaza(
            `🛡️ <b>Alerta de seguridad de datos</b>\n${msg}\nFecha: ${new Date().toLocaleString()}`
          );
        }
      }
    } catch (e) { /* ignorar */ }
  },

  // ── GET / SAVE ──────────────────────────────────────────────────────
  get(collection) {
    if (this.collections[collection] === null || this.collections[collection] === undefined) {
      this.collections[collection] = this.getDefaultCollection(collection);
    }
    return this.collections[collection];
  },

  save(collection, data) {
    // Guardia: escrituras críticas requieren sesión autenticada
    if (this._CRITICAL_WRITE.has(collection) && this._ready) {
      if (!this._sesionValida()) {
        this._alertaSeguridad(
          `Intento de escritura no autorizado en <code>${collection}</code> sin sesión válida.`
        );
        console.error('[DB] Escritura bloqueada: se requiere iniciar sesión para modificar', collection);
        return this.collections[collection];
      }
    }

    if (collection === 'contabilidad' && Array.isArray(data)) {
      const prevLen = this._contabilidadLen;
      const nuevos  = data.slice(prevLen);
      if (nuevos.length > 0) {
        nuevos.forEach(m => this._aplicarMovimiento(m));
      }
      this._contabilidadLen = data.length;
    }
    this.collections[collection] = data;
    this._schedulePersist(collection);
    return data;
  },

  // ── NEXT SEQ — Anti-duplicado ────────────────────────────────────────
  // 1. Incrementa la secuencia en memoria.
  // 2. Escribe en localStorage de forma síncrona e inmediata.
  // 3. Programa escritura en Supabase (debounce 400ms).
  // 4. Devuelve el nuevo valor → asignarlo directamente al ID del objeto.
  nextSeq(collection) {
    const seq = this.get('secuencias');
    seq[collection] = (seq[collection] || 0) + 1;
    this.collections['secuencias'] = seq;

    // Guardar en localStorage al instante (síncrono)
    try {
      localStorage.setItem(this._SEQ_KEY,       JSON.stringify(seq));
      localStorage.setItem('mcs_secuencias',     JSON.stringify(seq));
    } catch { /* quota — ignorar */ }

    // Programar guardado en Supabase
    this._pendingKeys.add('secuencias');
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this._flush(), this._DEBOUNCE_MS);

    return seq[collection];  // ← usar ESTE valor como ID, no releer después
  },

  // ── PERSIST ──────────────────────────────────────────────────────────
  _schedulePersist(collection) {
    if (collection) this._pendingKeys.add(collection);
    if (this._saveTimer) clearTimeout(this._saveTimer);
    this._saveTimer = setTimeout(() => this._flush(), this._DEBOUNCE_MS);
  },

  async _flush() {
    if (this._saveTimer) { clearTimeout(this._saveTimer); this._saveTimer = null; }
    const claves = [...this._pendingKeys];
    if (!claves.length) return;

    const prefix = 'mcs_';
    claves.forEach(key => {
      try {
        localStorage.setItem(prefix + key, JSON.stringify(this.collections[key]));
      } catch { /* quota — ignorar */ }
    });

    const clavesRemote = claves.filter(k => this._remoteKeys.has(k));
    claves.filter(k => !this._remoteKeys.has(k)).forEach(k => this._pendingKeys.delete(k));
    if (!clavesRemote.length) return;

    try {
      const filas = clavesRemote.map(key => ({ key, value: this.collections[key] }));
      const { data, error } = await supabaseClient
        .from('app_data')
        .upsert(filas, { onConflict: 'key' })
        .select('key, updated_at');
      if (error) throw error;
      (data || []).forEach(r => { if (r.updated_at) this._updatedAt[r.key] = r.updated_at; });
      clavesRemote.forEach(k => this._pendingKeys.delete(k));
    } catch (e) {
      console.warn('[DB] Error al guardar en Supabase:', e.message);
      if (e && (e.code === '42501' || e.status === 401 || e.status === 403)) {
        Security.vencida('Tu sesión terminó. Inicia sesión de nuevo.');
        return;
      }
      // Reintentar en 5s
      setTimeout(() => this._flush(), 5000);
    }
  },

  _completarRoles() {
    const roles = this.collections['roles'];
    if (!roles || typeof roles !== 'object') return;
    const def = this.getDefaultCollection('roles');
    let cambio = false;
    Object.keys(def).forEach(r => {
      if (!Array.isArray(roles[r])) { roles[r] = def[r].slice(); cambio = true; }
    });
    // Solo el administrador puede escribir «roles» en el servidor (si otro usuario lo intenta,
    // se bloquea y salta una alerta crítica). El cambio queda en memoria y lo sube el admin
    // en su próximo inicio de sesión (App.afterLogin → subirRolesPendientes).
    if (cambio) this._rolesPendientes = true;
  },

  subirRolesPendientes() {
    if (!this._rolesPendientes) return;
    this._rolesPendientes = false;
    this._schedulePersist('roles');
  },

  // Primera vez con permisos por función: cada rol recibe las funciones que ya podía
  // usar por tener acceso al módulo (así nadie pierde nada). Se hace una sola vez.
  _completarPermisos() {
    const roles = this.collections['roles'];
    const empresa = this.collections['empresa'];
    if (!roles || typeof roles !== 'object' || !empresa || typeof empresa !== 'object') return;
    // Se revisa rol por rol (no una sola vez en la vida): así los roles nuevos
    // también heredan las funciones de los módulos que tengan marcados.
    const hechos = empresa.permisosRoles || {};
    let cambio = false;
    Object.keys(roles).forEach(r => {
      if (r === 'admin' || !Array.isArray(roles[r])) return;
      if (hechos[r]) return;
      PERMISOS.forEach(p => {
        const hereda = (p.heredaDe || []).some(m => roles[r].includes(m));
        if (hereda && !roles[r].includes(p.id)) { roles[r].push(p.id); cambio = true; }
      });
      hechos[r] = 1;
      cambio = true;
    });
    empresa.permisosRoles = hechos;
    empresa.permisosV2 = true;
    if (cambio) this._rolesPendientes = true;
    this._schedulePersist('empresa');
  },

  saveAll() {
    this._flush();
    return true;
  },

  // ── Respaldo ─────────────────────────────────────────────────────────
  exportar() {
    // Solo admin autenticado puede exportar (protege usuarios/contraseñas hasheadas)
    if (!this._sesionValida()) {
      this._alertaSeguridad('Intento de exportar datos sin sesión válida.');
      throw new Error('Debes iniciar sesión para exportar un respaldo.');
    }
    try {
      if (typeof AuthService !== 'undefined' && !AuthService.isAdmin()) {
        this._alertaSeguridad('Intento de exportar datos por un usuario no administrador.');
        throw new Error('Solo el administrador puede exportar un respaldo completo.');
      }
    } catch (e) {
      if (e.message && e.message.includes('administrador')) throw e;
      if (e.message && e.message.includes('sesión')) throw e;
    }
    const data = {};
    Object.keys(this.collections).forEach(k => { data[k] = this.get(k); });
    return { app: 'minimarket-cibao-sur', version: 1, fecha: new Date().toISOString(), data };
  },

  // Reemplaza los datos con los de un respaldo. No pasa por save() para no
  // volver a aplicar movimientos de contabilidad sobre los saldos.
  async restaurar(backup) {
    if (!this._sesionValida()) {
      this._alertaSeguridad('Intento de restaurar respaldo sin sesión válida.');
      throw new Error('Debes iniciar sesión para restaurar un respaldo.');
    }
    try {
      if (typeof AuthService !== 'undefined' && !AuthService.isAdmin()) {
        this._alertaSeguridad('Intento de restaurar respaldo por un usuario no administrador.');
        throw new Error('Solo el administrador puede restaurar un respaldo.');
      }
    } catch (e) {
      if (e.message && (e.message.includes('administrador') || e.message.includes('sesión'))) throw e;
    }
    if (!backup || backup.app !== 'minimarket-cibao-sur' || !backup.data || typeof backup.data !== 'object') {
      throw new Error('El archivo no es un respaldo válido de este sistema.');
    }
    const claves = Object.keys(this.collections).filter(k => backup.data[k] !== undefined);
    if (!claves.length) throw new Error('El respaldo no contiene datos.');
    claves.forEach(k => {
      this.collections[k] = backup.data[k];
      this._pendingKeys.add(k);
    });
    this._contabilidadLen = Array.isArray(this.collections['contabilidad']) ? this.collections['contabilidad'].length : 0;
    await this._flush();
    try {
      if (typeof AuditoriasModule !== 'undefined') {
        AuditoriasModule.registrar('Respaldo restaurado', { claves: claves.length }, 'configuracion');
      }
    } catch (e) { /* ignorar */ }
    return claves.length;
  },

  // ── Cierre de sesión: se suelta todo lo del negocio que haya en memoria y en el navegador ──
  limpiarSesion() {
    try { if (this._channel) supabaseClient.removeChannel(this._channel); } catch { /* ignorar */ }
    this._channel = null;
    this._rtEstado = 'init';
    [this._rtReconTimer, this._saveTimer, this._pingTimer].forEach(t => { if (t) clearTimeout(t); });
    this._rtReconTimer = this._saveTimer = this._pingTimer = null;
    this._pendingKeys = new Set();
    this._pingKeys = new Set();
    this._updatedAt = {};
    this._ready = false;
    const claves = Object.keys(this.collections);
    claves.forEach(k => { this.collections[k] = null; });
    // Copias locales de usuarios, ventas, etc. Solo se conserva la secuencia (evita IDs repetidos).
    try {
      claves.filter(k => k !== 'secuencias').forEach(k => localStorage.removeItem('mcs_' + k));
      localStorage.removeItem('mcs_login_fail');
    } catch { /* ignorar */ }
  },

  // ── Obtener factura directo de Supabase (para impresión segura) ──────
  async getFacturaRemota(facturaId) {
    try {
      const { data, error } = await supabaseClient
        .from('app_data')
        .select('value')
        .eq('key', 'facturas')
        .single();
      if (error) throw error;
      const facturas = data?.value || [];
      return facturas.find(f => f.id === facturaId) || null;
    } catch (e) {
      console.warn('[DB] No se pudo obtener factura remota:', e.message);
      return null;
    }
  },

  // ── Movimientos de contabilidad ──────────────────────────────────────
  _aplicarMovimiento(m) {
    if (!m || (m.tipo !== 'ingreso' && m.tipo !== 'egreso')) return;
    const saldos = this.get('saldos');
    if (m.tipo === 'ingreso') {
      saldos.totalIngresos = (saldos.totalIngresos || 0) + (m.monto || 0);
    } else {
      saldos.totalEgresos  = (saldos.totalEgresos  || 0) + (m.monto || 0);
    }
    const cat = m.concepto || 'Otros';
    if (!saldos.porCategoria) saldos.porCategoria = {};
    if (!saldos.porCategoria[cat]) saldos.porCategoria[cat] = { ingreso: 0, egreso: 0 };
    saldos.porCategoria[cat][m.tipo] = (saldos.porCategoria[cat][m.tipo] || 0) + (m.monto || 0);
    saldos.ultimaActualizacion = new Date().toISOString();
    this.collections['saldos'] = saldos;
    this._pendingKeys.add('saldos');

    const recientes = this.get('movimientosRecientes');
    recientes.unshift(m);
    if (recientes.length > 200) recientes.length = 200;
    this.collections['movimientosRecientes'] = recientes;
    this._pendingKeys.add('movimientosRecientes');
  },

  // ── REALTIME ─────────────────────────────────────────────────────────
  // Capas (de la más rápida a la más segura), así NUNCA hace falta refrescar:
  //  1. Canal Realtime (INSERT/UPDATE) → llega al instante.
  //  2. Si el canal cae (red, pestaña dormida) se reconecta solo, con espera creciente.
  //  3. Al volver a la pestaña / recuperar internet / cada 20 s se compara
  //     updated_at contra Supabase y se traen solo las colecciones que cambiaron.
  _ts(v) { const t = Date.parse(v); return isNaN(t) ? 0 : t; },

  // Aplica un valor remoto si es más nuevo que lo que ya tenemos. Devuelve true si cambió algo.
  _aplicarRemoto(key, value, updatedAt) {
    if (!key || value === undefined) return false;
    if (updatedAt && this._ts(updatedAt) <= this._ts(this._updatedAt[key])) return false; // evento viejo o eco propio
    // Hay cambios locales sin subir: esos ganan (se suben en el próximo guardado)
    if (this._pendingKeys.has(key)) return false;

    if (updatedAt) this._updatedAt[key] = updatedAt;
    if (JSON.stringify(this.collections[key]) === JSON.stringify(value)) return false;

    this.collections[key] = value;
    try { localStorage.setItem('mcs_' + key, JSON.stringify(value)); } catch { /* quota */ }

    if (key === 'secuencias' && value) {
      // Al recibir secuencias de otro dispositivo, tomar el mayor
      const local = this.collections['secuencias'] || {};
      const merged = { ...local };
      Object.keys(value).forEach(k => { if ((value[k] || 0) > (merged[k] || 0)) merged[k] = value[k]; });
      this.collections['secuencias'] = merged;
      try {
        localStorage.setItem(this._SEQ_KEY, JSON.stringify(merged));
        localStorage.setItem('mcs_secuencias', JSON.stringify(merged));
      } catch { /* ignorar */ }
      return false;   // no requiere repintar
    }
    if (key === 'contabilidad' && Array.isArray(value)) this._contabilidadLen = value.length;
    return true;
  },

  _avisarCambios(keys) {
    if (keys.length && window.App && typeof window.App.onDataSynced === 'function') window.App.onDataSynced(keys);
  },

  async _traerClaves(keys) {
    if (!keys.length) return;
    try {
      const { data, error } = await supabaseClient
        .from('app_data').select('key, value, updated_at').in('key', keys);
      if (error) throw error;
      const cambiadas = [];
      (data || []).forEach(r => { if (this._aplicarRemoto(r.key, r.value, r.updated_at)) cambiadas.push(r.key); });
      this._avisarCambios(cambiadas);
    } catch (e) {
      console.warn('[DB] No se pudo traer cambios remotos:', e.message);
    }
  },

  // Compara marcas de tiempo (consulta liviana, sin valores) y trae solo lo que cambió.
  async resync() {
    if (this._resyncando || !this._ready) return;
    this._resyncando = true;
    try {
      const { data, error } = await supabaseClient.from('app_data').select('key, updated_at');
      if (error) throw error;
      if (!data || !data.length) { Security.vencida('Tu sesión terminó. Inicia sesión de nuevo.'); return; }
      const viejas = (data || [])
        .filter(r => r.key in this.collections && !this._pendingKeys.has(r.key) &&
                     this._ts(r.updated_at) > this._ts(this._updatedAt[r.key]))
        .map(r => r.key);
      await this._traerClaves(viejas);
    } catch (e) {
      /* sin conexión: se reintenta en el próximo ciclo */
    } finally {
      this._resyncando = false;
    }
  },

  _suscribirRealtime() {
    if (this._channel) return;
    this._channel = supabaseClient
      .channel('mcs_sync_' + Math.random().toString(36).slice(2, 8))
      // app_data ya no entrega filas a la llave pública (RLS). Se escucha app_ping, que solo
      // avisa "la clave X cambió"; los datos se piden después con la sesión válida.
      .on('postgres_changes', { event: '*', schema: 'public', table: 'app_ping' }, (payload) => {
        const row = payload.new;
        if (!row || !row.key || !(row.key in this.collections)) return;
        if (row.updated_at && this._ts(row.updated_at) <= this._ts(this._updatedAt[row.key])) return;  // eco propio
        if (this._pendingKeys.has(row.key)) return;
        this._pingKeys.add(row.key);
        if (this._pingTimer) clearTimeout(this._pingTimer);
        this._pingTimer = setTimeout(() => {
          const ks = [...this._pingKeys]; this._pingKeys.clear();
          this._traerClaves(ks);
        }, 250);
      })
      .subscribe((estado) => {
        this._rtEstado = estado;
        if (estado === 'SUBSCRIBED') {
          this._rtReconIntentos = 0;
          this.resync();                 // recuperar lo que pasó mientras estuvo caído
        } else if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT' || estado === 'CLOSED') {
          this._reconectarRealtime();
        }
      });

    if (!this._vigilanciaActiva) {
      this._vigilanciaActiva = true;
      const despertar = () => { if (document.visibilityState === 'visible') { this.resync(); this._asegurarCanal(); } };
      document.addEventListener('visibilitychange', despertar);
      window.addEventListener('online', despertar);
      window.addEventListener('focus', despertar);
      // Red de seguridad: aunque el canal esté "vivo", revisa cada 20 s
      this._pollTimer = setInterval(() => { if (document.visibilityState === 'visible') this.resync(); }, 20000);
    }
  },

  _asegurarCanal() {
    if (this._rtEstado !== 'SUBSCRIBED') this._reconectarRealtime();
  },

  _reconectarRealtime() {
    if (this._rtReconTimer) return;
    const espera = Math.min(30000, 1500 * Math.pow(2, this._rtReconIntentos++));
    this._rtReconTimer = setTimeout(() => {
      this._rtReconTimer = null;
      try { if (this._channel) supabaseClient.removeChannel(this._channel); } catch { /* ignorar */ }
      this._channel = null;
      this._suscribirRealtime();
    }, espera);
  },

  getDefaultCollection(name) {
    const d = {
      empresa:     { nombre:'', rnc:'', direccion:'', telefono:'', whatsapp:'', instagram:'', facebook:'', tiktok:'' },
      usuarios:    {},
      roles: JSON.parse(JSON.stringify(ROLES_DEFAULT)),
      secuencias: {
        factura:1, producto:1, cliente:1, credito:1, abono:1, contab:1,
        cierre:1, roi:1, auditorias:1, espera:1, gasto:1, nomina:1,
        proveedor:1, compraSuplidor:1, pagoSuplidor:1, prestamo:1,
        pagoPrestamo:1, cuenta:1
      },
      caja: {},
      saldos: { totalIngresos: 0, totalEgresos: 0, porCategoria: {}, ultimaActualizacion: null },
      movimientosRecientes: [],
      pantallaCliente: { estado: 'menu', ts: 0 },
      platosDelDia: { fecha: '', ids: [], desde: 0 },
      contabilidad: [],
      auditorias: [],
      categorias: [
        { id: 1, nombre: 'Plato del día',  icono: '🍽️', color: '#4e8ef7' },
        { id: 2, nombre: 'Bebida',          icono: '🥤', color: '#06b6d4' },
        { id: 3, nombre: 'Ensalada',        icono: '🥗', color: '#22c55e' },
        { id: 4, nombre: 'Acompañantes',    icono: '🍟', color: '#f59e0b' },
        { id: 5, nombre: 'Postre',          icono: '🍰', color: '#ec4899' },
        { id: 6, nombre: 'Desayuno',        icono: '🍳', color: '#f97316' }
      ]
    };
    return d[name] !== undefined ? d[name] : [];
  },

  async reset() {
    Object.keys(this.collections).forEach(key => {
      this.collections[key] = this.getDefaultCollection(key);
      this._pendingKeys.add(key);
    });
    // Limpiar localStorage de secuencias también
    try { localStorage.removeItem(this._SEQ_KEY); } catch { /* ignorar */ }
    await this._flush();
    return this;
  }
};
