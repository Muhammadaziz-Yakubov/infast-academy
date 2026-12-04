import { getSession } from '@/lib/auth';
import { NextResponse } from 'next/server';

export function requireCeo() {
  const session = getSession();
  if (!session) return { session: null, response: NextResponse.json({ error: 'Tizimga kiring' }, { status: 401 }) };
  if (session.role !== 'ADMIN') return { session: null, response: NextResponse.json({ error: 'CEO Panel faqat Owner/CEO uchun' }, { status: 403 }) };
  return { session, response: null };
}
