/* =====================================================================
   CONFIGURACIÓN DE SUPABASE

   La llave pública (anon) ya NO da acceso a los datos: las tablas están
   cerradas y solo responden a una sesión válida. Cada petición lleva el
   token de la sesión en la cabecera x-session-token (ver security.client.js).
   El token se guarda en sessionStorage, así que se borra al cerrar la pestaña.
   ===================================================================== */

const SUPABASE_URL = 'https://oukyavtsoedhybuyimxb.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_G2TH-IXxnic2ZE19T8r_hg_ygKoZaeU';

// Función segura del servidor (login, bloqueos, Telegram).
// El último tramo es el NOMBRE con que quedó desplegada en Supabase → Edge Functions.
const SECURE_FN_URL = SUPABASE_URL + '/functions/v1/super-service';

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: {
    fetch: (input, init = {}) => {
      const headers = new Headers(init.headers || {});
      let token = '';
      try { token = sessionStorage.getItem('mcs_token') || ''; } catch (e) { /* ignorar */ }
      if (token) headers.set('x-session-token', token);
      return fetch(input, { ...init, headers });
    }
  }
});
