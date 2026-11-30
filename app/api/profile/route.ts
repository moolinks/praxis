import { NextResponse, type NextRequest } from 'next/server';
import { getProfile, listMemories, saveProfile } from '@/lib/profile';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json({ profile: getProfile(), memories: listMemories() });
}

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const profile = saveProfile({
    background: typeof body?.background === 'string' ? body.background.slice(0, 2000) : undefined,
    goals: typeof body?.goals === 'string' ? body.goals.slice(0, 2000) : undefined,
    style: typeof body?.style === 'string' ? body.style.slice(0, 200) : undefined,
    depth: typeof body?.depth === 'string' ? body.depth.slice(0, 100) : undefined,
    language: typeof body?.language === 'string' ? body.language.slice(0, 50) : undefined,
    memoryEnabled:
      typeof body?.memoryEnabled === 'boolean' ? body.memoryEnabled : undefined,
  });
  return NextResponse.json({ profile });
}
