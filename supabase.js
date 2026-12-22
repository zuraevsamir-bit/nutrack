import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;

// Читаем до создания клиента: он очищает адрес после входа по ссылке.
export const openedFromRecoveryLink = window.location.hash.includes('type=recovery');

export const supabaseConfigured = Boolean(url && key);
export const supabase = supabaseConfigured ? createClient(url, key) : null;