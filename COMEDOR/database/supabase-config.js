/* =====================================================================
   CONFIGURACIÓN DE SUPABASE
   ===================================================================== */

const SUPABASE_URL = 'https://oukyavtsoedhybuyimxb.supabase.co';
const SUPABASE_ANON_KEY = 'sb_publishable_G2TH-IXxnic2ZE19T8r_hg_ygKoZaeU';

const supabaseClient = supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);
