import { createClient } from '@supabase/supabase-js';
import type { Action, Options, View } from '../../supabase/functions/_shared/game';
const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY;
export const supabase = url && key ? createClient(url, key) : null;
export type Reply = { state: View; revision: number; userId: string };
export async function online(body: { op: 'create' | 'join' | 'state' | 'act'; code?: string; name?: string | null; options?: Options; action?: Action; revision?: number; gameVersion?: number }): Promise<Reply> {
  if (!supabase) throw new Error('Çevrimiçi masa için Supabase bağlantısı henüz yapılandırılmadı. Şimdilik botlarla prova yapabilirsin.');
  let { data: { session } } = await supabase.auth.getSession();
  if (!session) {
    const result = await supabase.auth.signInAnonymously();
    if (result.error) throw new Error('Misafir oturumu açılamadı. Supabase anonim girişi kontrol edilmeli.');
    session = result.data.session;
  }
  const response = await fetch(`${url}/functions/v1/done-game`, {
    method: 'POST', headers: { 'Content-Type': 'application/json', apikey: key, Authorization: `Bearer ${session!.access_token}` }, body: JSON.stringify(body),
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Bağlantı kurulamadı. Tekrar dene.');
  return data;
}
