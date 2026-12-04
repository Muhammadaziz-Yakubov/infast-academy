import { NextResponse } from 'next/server';
import crypto from 'crypto';
import { connectToDatabase } from '@/lib/mongodb';
import { CeoTask, CeoFine, CeoActivity } from '@/models';

export const dynamic = 'force-dynamic';
function authorized(request: Request) {
  const expected = process.env.CRON_SECRET; if (!expected) return false;
  const supplied = request.headers.get('x-cron-secret') || (request.headers.get('authorization')?.startsWith('Bearer ') ? request.headers.get('authorization')!.slice(7).trim() : '');
  if (!supplied) return false;
  return crypto.timingSafeEqual(crypto.createHash('sha256').update(supplied).digest(), crypto.createHash('sha256').update(expected).digest());
}
export async function GET(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: 'Ruxsat berilmadi' }, { status: 401 });
  try {
    await connectToDatabase(); const now = new Date();
    const overdue = await CeoTask.find({ deadline: { $lte: now }, $or: [{ status: { $ne: 'DONE' } }, { $expr: { $gt: ['$completedAt', '$deadline'] } }] }).lean();
    let created = 0;
    for (const task of overdue) {
      try {
        await CeoFine.create({ taskId: task._id, amount: 20000, status: 'OUTSTANDING', generatedAt: now });
        created++;
        await CeoTask.updateOne({ _id: task._id }, { $set: { fineGenerated: true } });
        await CeoActivity.create({ actorId: task.createdBy, action: 'fine created', entity: 'fine', entityId: String(task._id), details: `${task.title}: 20 000 UZS` });
      } catch (error: any) { if (error?.code !== 11000) throw error; }
    }
    return NextResponse.json({ processed: overdue.length, created, at: now.toISOString() });
  } catch (error) { console.error('CEO fine scheduler:', error); return NextResponse.json({ error: 'Jarima tekshiruvida xatolik' }, { status: 500 }); }
}
export const POST = GET;
