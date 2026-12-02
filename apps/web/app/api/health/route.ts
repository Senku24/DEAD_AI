import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

const API_URL = process.env.API_URL ?? 'http://localhost:3001';
const TIMEOUT_MS = 2000;

/** Liveness for the web app, plus a proxied check of the API's own health endpoint. */
export async function GET() {
  try {
    const res = await fetch(`${API_URL}/v1/health`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const api: unknown = await res.json();
    const ok = res.ok && typeof api === 'object' && api !== null && 'status' in api && api.status === 'ok';
    return NextResponse.json(
      { status: ok ? 'ok' : 'degraded', web: true, api },
      { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } },
    );
  } catch {
    return NextResponse.json(
      { status: 'degraded', web: true, api: null },
      { status: 503, headers: { 'cache-control': 'no-store' } },
    );
  }
}
