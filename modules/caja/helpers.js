/* =====================================================================
   MÓDULO: CAJA - Helpers adicionales
   ===================================================================== */

function calcularTotalContadoCaja() {
  let total = 0;
  DENOMINACIONES.forEach(d => {
    const el = document.getElementById(d.id);
    if (el) total += (parseInt(el.value) || 0) * d.val;
  });
  return total;
}

function getCajaStatusText() {
  const caja = CajaService.getEstado();
  return caja.abierta ? 'Abierta' : 'Cerrada';
}

function getCajaStatusColor() {
  const caja = CajaService.getEstado();
  return caja.abierta ? 'var(--ok)' : 'var(--danger)';
}

/**
 * ⭐ Resetea todos los campos de conteo de billetes/monedas a vacío
 * Útil para limpiar el formulario de cierre de caja
 */
function resetearConteoBilletes() {
  DENOMINACIONES.forEach(d => {
    const el = document.getElementById(`cierre_${d.id}`);
    if (el) el.value = '';
  });
  
  const saldoInput = document.getElementById('saldoContadoDirecto');
  if (saldoInput) saldoInput.value = '';
  
  const totalEl = document.getElementById('totalContadoPreview');
  if (totalEl) totalEl.textContent = 'RD$ 0.00';
  
  const diffEl = document.getElementById('diferenciaPreview');
  if (diffEl) diffEl.textContent = 'RD$ 0.00';
}

/**
 * ⭐ Actualiza el total contado desde los campos de billetes/monedas
 * y sincroniza con el campo de saldo directo
 */
function actualizarTotalContadoDesdeBilletes() {
  let total = 0;
  DENOMINACIONES.forEach(d => {
    const el = document.getElementById(`cierre_${d.id}`);
    if (el) total += (parseInt(el.value) || 0) * d.val;
  });
  
  // Actualizar preview del total contado
  const totalEl = document.getElementById('totalContadoPreview');
  if (totalEl) totalEl.textContent = Helpers.fmt(total);
  
  // Sincronizar campo de saldo directo (vacío si es 0)
  const saldoInput = document.getElementById('saldoContadoDirecto');
  if (saldoInput) {
    saldoInput.value = total > 0 ? total.toFixed(2) : '';
  }
  
  // Actualizar diferencia
  const caja = CajaService.getEstado();
  const totalSistema = caja.totalVentas || 0;
  const diffEl = document.getElementById('diferenciaPreview');
  if (diffEl) diffEl.textContent = Helpers.fmt(total - totalSistema);
  
  return total;
}

/**
 * ⭐ Limpia un campo de input manteniendo el valor vacío si es 0
 * @param {HTMLElement} input - El elemento input a limpiar
 */
function limpiarInputSiCero(input) {
  if (!input) return;
  const valor = parseFloat(input.value);
  if (valor === 0 || isNaN(valor) || input.value === '') {
    input.value = '';
  }
}

/**
 * ⭐ Asigna un valor a un input, mostrando vacío si es 0
 * @param {HTMLElement} input - El elemento input
 * @param {number} valor - El valor a asignar
 */
function asignarValorInput(input, valor) {
  if (!input) return;
  input.value = (valor > 0) ? valor : '';
}

/**
 * ⭐ Obtiene el valor numérico de un input, manejando campos vacíos
 * @param {HTMLElement} input - El elemento input
 * @param {number} defaultValue - Valor por defecto si está vacío (default: 0)
 * @returns {number} El valor numérico
 */
function obtenerValorInput(input, defaultValue = 0) {
  if (!input) return defaultValue;
  const valor = parseFloat(input.value);
  return (isNaN(valor) || input.value === '') ? defaultValue : valor;
}

// ⭐ Exportar funciones para uso global
window.resetearConteoBilletes = resetearConteoBilletes;
window.actualizarTotalContadoDesdeBilletes = actualizarTotalContadoDesdeBilletes;
window.limpiarInputSiCero = limpiarInputSiCero;
window.asignarValorInput = asignarValorInput;
window.obtenerValorInput = obtenerValorInput;

console.log(' Helpers de caja cargados correctamente con funciones mejoradas');