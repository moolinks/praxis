import { NextResponse } from 'next/server';
import { loadSidebar } from '@/lib/sidebar';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Sidebar data for client navigations, where the cached layout would go stale. */
export async function GET() {
  return NextResponse.json(loadSidebar());
}
