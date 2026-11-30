import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { redirect } from "next/navigation";
import { requireUser } from "../supabase/server";

/**
 * Admin access is decided by the database (public.admins + is_admin()), never by
 * anything the browser sends. Every admin_* RPC re-checks it, so these helpers
 * are a convenience layer for routing and friendly errors, not the security boundary.
 */

export type RpcResult<T> = { data: T; error: null } | { data: null; error: string; code?: string };

/** Returns whether the signed-in user is an admin. Fails closed (false) on any error. */
export async function isAdmin(supabase: SupabaseClient): Promise<boolean> {
  try {
    const { data, error } = await supabase.rpc("is_admin");
    if (error) {
      console.error("is_admin rpc failed", error.message);
      return false;
    }
    return data === true;
  } catch (e) {
    console.error("is_admin rpc threw", e);
    return false;
  }
}

export async function requireAdmin() {
  const { supabase, user } = await requireUser();
  if (!user) return { supabase, user: null, admin: false } as const;
  return { supabase, user, admin: await isAdmin(supabase) } as const;
}

const FRIENDLY: Record<string, string> = {
  "42501": "You need admin access for this.",
  "42883": "The admin database functions are not installed yet. Apply migration 0003_admin.sql.",
  PGRST202: "The admin database functions are not installed yet. Apply migration 0003_admin.sql.",
};

/** Calls an admin RPC and never throws: returns { data } or a user-readable { error }. */
export async function adminRpc<T>(supabase: SupabaseClient, fn: string, args: Record<string, unknown> = {}): Promise<RpcResult<T>> {
  try {
    const { data, error } = await supabase.rpc(fn, args);
    if (error) {
      const code = error.code ?? undefined;
      // Our own validation errors (raised in SQL) carry messages written for people.
      const userFacing = code && ["22023", "P0002", "23514"].includes(code);
      if (!userFacing) console.error(`${fn} rpc failed`, code, error.message);
      return { data: null, error: (code && FRIENDLY[code]) || (userFacing ? error.message : "The database couldn't load this right now. Please retry."), code };
    }
    return { data: data as T, error: null };
  } catch (e) {
    console.error(`${fn} rpc threw`, e);
    return { data: null, error: "The database couldn't be reached. Please retry in a moment." };
  }
}

export type Page<T> = { total: number; limit: number; offset: number; rows: T[] };

/** Normalises a paged RPC response so pages never crash on unexpected shapes. */
export function asPage<T>(p: Partial<Page<T>> | null | undefined, limit: number): Page<T> {
  return {
    total: Number(p?.total ?? 0) || 0,
    limit: Number(p?.limit ?? limit) || limit,
    offset: Number(p?.offset ?? 0) || 0,
    rows: Array.isArray(p?.rows) ? p!.rows : [],
  };
}

/** Parses ?page= into a safe 1-based page number. */
export function pageParam(v: string | string[] | undefined): number {
  const n = Number(Array.isArray(v) ? v[0] : v);
  return Number.isFinite(n) && n >= 1 ? Math.min(Math.floor(n), 100_000) : 1;
}

export function strParam(v: string | string[] | undefined, max = 200): string {
  const s = (Array.isArray(v) ? v[0] : v) ?? "";
  return s.trim().slice(0, max);
}

export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** If ?page= is past the last page (e.g. an old link after data changed), send the admin to the last real page. */
export function redirectIfPastEnd(basePath: string, params: Record<string, string>, page: number, total: number, limit: number) {
  const last = Math.max(1, Math.ceil(total / limit));
  if (page <= last) return;
  const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v));
  if (last > 1) q.set("page", String(last));
  const s = q.toString();
  redirect(s ? `${basePath}?${s}` : basePath);
}
