import type { MultiplayerBackendMode } from '../types/multiplayer';

export const SUPABASE_URL =
  import.meta.env.VITE_SUPABASE_URL?.trim() || '';
export const SUPABASE_ANON_KEY =
  import.meta.env.VITE_SUPABASE_ANON_KEY?.trim() || '';
export const MULTIPLAYER_SERVER_URL =
  import.meta.env.VITE_MULTIPLAYER_SERVER_URL?.trim() || '';
export const PUBLIC_URL =
  import.meta.env.VITE_PUBLIC_URL?.trim().replace(/\/$/, '') || '';

export function isSupabaseConfigured(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

export function getBackendMode(): MultiplayerBackendMode {
  return isSupabaseConfigured() ? 'supabase' : 'ws';
}

export function getPublicOrigin(): string {
  if (PUBLIC_URL) return PUBLIC_URL;
  if (typeof window !== 'undefined') return window.location.origin;
  return '';
}

export function isLocalOnlyOrigin(origin: string): boolean {
  try {
    const parsed = new URL(origin);
    return (
      parsed.hostname === 'localhost' ||
      parsed.hostname === '127.0.0.1' ||
      parsed.hostname === '[::1]'
    );
  } catch {
    return false;
  }
}
