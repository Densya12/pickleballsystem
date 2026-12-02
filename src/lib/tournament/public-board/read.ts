import 'server-only';
import { createClient } from '@supabase/supabase-js';
import { getSupabaseEnv } from '@/lib/supabase/env';
import type { Database } from '@/lib/supabase/database.types';
import { validBoardCode, type BoardResponse } from './types';

/** Always anonymous, even when the browser has organizer cookies. Never use a service key. */
export async function readPublicBoard(code: string, known = -1): Promise<BoardResponse | null> {
  if (!validBoardCode(code)) return null;
  const env = getSupabaseEnv();
  const db = createClient<Database>(env.url, env.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  const { data, error } = await db.rpc('get_tournament_public_board', { p_code: code, p_known_version: known });
  if (error) throw new Error('Public board temporarily unavailable');
  return data as BoardResponse | null;
}
