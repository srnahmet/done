const url = process.env.VITE_SUPABASE_URL?.trim();
const key = process.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
if (!url || !key) throw new Error('Production needs VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY.');
if (!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url)) throw new Error('Use the HTTPS project URL from Supabase.');
if (!key.startsWith('sb_publishable_')) throw new Error('Use a Supabase publishable key; never a secret or service-role key.');
console.log('Production backend configuration is present.');
