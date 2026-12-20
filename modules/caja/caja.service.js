/* =====================================================================
   MÓDULO: CAJA - Servicio de caja
   VERSIÓN MEJORADA - Cada usuario tiene su PROPIA caja independiente.
   Ya no existe una sola caja global: se guarda un mapa { username: caja }
   para que abrir/cerrar caja de un usuario nunca afecte a otro.
   ===================================================================== */

const CajaService = {
  // Resuelve el username a usar: si se pasa explícito (string o sesión),
  // se usa ese; si no, se toma el usuario actualmente logueado.
  _resolverUsername(usuario) {
    if (usuario) {
      if (typeof usuario === 'string') return usuario;
      if (usuario.username) return usuario.username;
      if (usuario.name) return usuario.name;
    }
    const s = AuthService.session();
    return s ? s.username : 'sistema';
  },

  _cajaVacia() {
    return { abierta: false, fechaApertura: null, usuarioApertura: null, fondoInicial: 0, totalVentas: 0 };
  },

  // Devuelve el mapa { username: caja }. Migra automáticamente el
  // formato antiguo (una sola caja global) si todavía existe en la BD.
  _getMapaCajas() {
    let cajas = DB.get('caja');

    // Formato antiguo: { abierta, fechaApertura, usuarioApertura, ... }
    if (cajas && typeof cajas === 'object' && !Array.isArray(cajas) && 'abierta' in cajas) {
      const migrado = {};
      if (cajas.abierta && cajas.usuarioApertura) {
        // La caja vieja estaba abierta: se la asignamos a quien la abrió.
        migrado[cajas.usuarioApertura] = cajas;
      }
      cajas = migrado;
      DB.save('caja', cajas);
    }

    if (!cajas || typeof cajas !== 'object' || Array.isArray(cajas)) {
      cajas = {};
      DB.save('caja', cajas);
    }

    return cajas;
  },

  // Caja del usuario indicado (o del usuario logueado si no se indica).
  getEstado(usuario) {
    const username = this._resolverUsername(usuario);
    const cajas = this._getMapaCajas();
    if (!cajas[username]) {
      cajas[username] = this._cajaVacia();
      DB.save('caja', cajas);
    }
    return cajas[username];
  },

  saveEstado(caja, usuario) {
    const username = this._resolverUsername(usuario);
    const cajas = this._getMapaCajas();
    cajas[username] = caja;
    DB.save('caja', cajas);
    return caja;
  },

  abrirCaja(fondoInicial, usuario) {
    const username = this._resolverUsername(usuario);
    const nombreMostrar = (usuario && typeof usuario === 'object' && (usuario.name || usuario.username))
      ? (usuario.name || usuario.username)
      : (typeof usuario === 'string' ? usuario : username);

    const caja = {
      abierta: true,
      fechaApertura: new Date().toISOString(),
      usuarioApertura: nombreMostrar,
      fondoInicial: parseFloat(fondoInicial) || 0,
      totalVentas: parseFloat(fondoInicial) || 0  //  El fondo inicial es dinero en caja
    };
    return this.saveEstado(caja, username);
  },

  //  Estado del cierre según la diferencia (contado - sistema)
  //  Se usa un umbral de 1 centavo para evitar falsos positivos por redondeo.
  estadoCierre(diferencia) {
    if (diferencia > 0.009) return 'sobrante';
    if (diferencia < -0.009) return 'faltante';
    return 'exacto';
  },

  cerrarCaja(contado, detalle, observaciones, usuario, motivoFaltante, modo) {
    const username = this._resolverUsername(usuario);
    const caja = this.getEstado(username);
    const totalSistema = caja.totalVentas || 0;
    const diferencia = Math.round((contado - totalSistema) * 100) / 100;
    const estado = this.estadoCierre(diferencia);

    const cierres = DB.get('cierres');
    cierres.push({
      id: DB.nextSeq('cierre'),
      fecha: new Date().toISOString(),
      fechaApertura: caja.fechaApertura,
      usuarioApertura: caja.usuarioApertura,
      fondoInicial: caja.fondoInicial,
      ventasSistema: totalSistema,
      contado,
      diferencia,
      estado,
      detalle,
      modo: modo || 'directo',
      observaciones,
      motivoFaltante: estado === 'faltante' ? (motivoFaltante || '') : '',
      usuario: usuario.name,
      usuarioUsername: usuario.username
    });
    DB.save('cierres', cierres);

    //  FALTANTE → se resta del sueldo del cajero/vendedor (solo si NO es admin)
    if (estado === 'faltante' && !AuthService.isAdmin()) {
      const descuentos = DB.get('descuentos_nomina');
      descuentos.push({
        id: DB.nextSeq('contab'),
        fecha: new Date().toISOString(),
        usuario: usuario.username,
        monto: Math.abs(diferencia),
        motivo: motivoFaltante && motivoFaltante.trim()
          ? motivoFaltante.trim()
          : `Faltante en cierre de caja (${Helpers.fmtDateTime(new Date().toISOString())})`,
        aplicado: false
      });
      DB.save('descuentos_nomina', descuentos);
      Toast.show(`Faltante registrado: ${Helpers.fmt(Math.abs(diferencia))}. Será descontado de tu nómina.`, 'warn');
    }

    //  SOBRANTE → se suma al sueldo del cajero/vendedor (solo si NO es admin)
    if (estado === 'sobrante' && !AuthService.isAdmin()) {
      const bonos = DB.get('bonos_nomina');
      bonos.push({
        id: DB.nextSeq('contab'),
        fecha: new Date().toISOString(),
        usuario: usuario.username,
        monto: diferencia,
        motivo: observaciones && observaciones.trim()
          ? observaciones.trim()
          : `Sobrante en cierre de caja (${Helpers.fmtDateTime(new Date().toISOString())})`,
        aplicado: false
      });
      DB.save('bonos_nomina', bonos);
      Toast.show(`Sobrante registrado: ${Helpers.fmt(diferencia)}. Será sumado a tu nómina.`, 'ok');
    }

    caja.abierta = false;
    caja.fechaApertura = null;
    caja.usuarioApertura = null;
    this.saveEstado(caja, username);

    return { cierre: cierres[cierres.length - 1], diferencia, estado };
  },

  //  VENTA EN EFECTIVO / TARJETA / TRANSFERENCIA
  // Se suma a la caja del usuario indicado (por defecto, el logueado).
  agregarVenta(monto, usuario) {
    const username = this._resolverUsername(usuario);
    const caja = this.getEstado(username);
    caja.totalVentas = (caja.totalVentas || 0) + parseFloat(monto);
    this.saveEstado(caja, username);
    return caja;
  },

  //  ABONO A CRÉDITO - TAMBIÉN ES DINERO QUE ENTRA A CAJA
  agregarAbono(monto, usuario) {
    const username = this._resolverUsername(usuario);
    const caja = this.getEstado(username);
    caja.totalVentas = (caja.totalVentas || 0) + parseFloat(monto);
    this.saveEstado(caja, username);
    return caja;
  },

  //  SALIDA DE EFECTIVO DE LA CAJA (ej. pago de servicio/gasto pagado en efectivo)
  // Resta del disponible para que el cierre de caja cuadre con lo realmente
  // contado. No deja que el total quede negativo.
  descontarEfectivo(monto, usuario) {
    const username = this._resolverUsername(usuario);
    const caja = this.getEstado(username);
    caja.totalVentas = Math.max(0, (caja.totalVentas || 0) - parseFloat(monto));
    this.saveEstado(caja, username);
    return caja;
  },

  getCierres() {
    return DB.get('cierres');
  },

  getDescuentosNomina() {
    return DB.get('descuentos_nomina');
  },

  aplicarDescuento(id) {
    const descuentos = DB.get('descuentos_nomina');
    const idx = descuentos.findIndex(d => d.id === id);
    if (idx !== -1) {
      descuentos[idx].aplicado = true;
      DB.save('descuentos_nomina', descuentos);
      return true;
    }
    return false;
  },

  //  BONOS por sobrante de caja (dinero de más)
  getBonosNomina() {
    return DB.get('bonos_nomina');
  },

  aplicarBono(id) {
    const bonos = DB.get('bonos_nomina');
    const idx = bonos.findIndex(b => b.id === id);
    if (idx !== -1) {
      bonos[idx].aplicado = true;
      DB.save('bonos_nomina', bonos);
      return true;
    }
    return false;
  }
};
