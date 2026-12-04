import { NextResponse } from 'next/server';
import mongoose from 'mongoose';
import { connectToDatabase } from '@/lib/mongodb';
import { requireCeo } from '@/lib/ceo-auth';
import { CeoTask, CeoFine, InventoryItem, BudgetTransaction, CeoActivity } from '@/models';

export const dynamic = 'force-dynamic';
const FINE_AMOUNT = 20000;
const INCOME_CATEGORIES = ['Other income', 'Additional income'];
const EXPENSE_CATEGORIES = ['Rent', 'Utilities', 'Internet', 'Advertising', 'Repairs', 'Equipment purchases', 'Other expenses'];
const dateValue = (v: unknown) => v ? new Date(String(v)) : undefined;
const validDate = (d?: Date) => !d || Number.isFinite(d.getTime());
async function activity(actorId: string, action: string, entity: string, entityId?: string, details?: string) {
  await CeoActivity.create({ actorId, action, entity, entityId, details });
}

export async function GET(request: Request) {
  const { response } = requireCeo(); if (response) return response;
  try {
    await connectToDatabase();
    const { searchParams } = new URL(request.url); const view = searchParams.get('view') || 'dashboard';
    if (view === 'tasks') {
      const tasks = await CeoTask.find().sort({ createdAt: -1 }).lean();
      const fines = await CeoFine.find().lean();
      return NextResponse.json({ tasks, fines, outstanding: fines.filter(f => f.status === 'OUTSTANDING').reduce((s,f) => s + f.amount, 0) });
    }
    if (view === 'inventory') {
      const items = await InventoryItem.find().sort({ updatedAt: -1 }).lean();
      return NextResponse.json({ items, stats: { total: items.length, functional: items.filter(i => i.condition === 'FUNCTIONAL').length, nonFunctional: items.filter(i => i.condition === 'NON_FUNCTIONAL').length, underRepair: items.filter(i => i.condition === 'UNDER_REPAIR').length, writtenOff: items.filter(i => i.condition === 'WRITTEN_OFF').length } });
    }
    const txns = await BudgetTransaction.find().sort({ date: -1 }).limit(view === 'budget' ? 0 : 8).lean();
    const fines = await CeoFine.find().lean();
    const income = await BudgetTransaction.aggregate([{ $match: { type: 'INCOME' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]);
    const expenses = await BudgetTransaction.aggregate([{ $match: { type: 'EXPENSE' } }, { $group: { _id: null, total: { $sum: '$amount' } } }]);
    const tasks = await CeoTask.find().lean(); const items = await InventoryItem.find().lean();
    const outstanding = fines.filter(f => f.status === 'OUTSTANDING').reduce((s,f) => s + f.amount, 0);
    const paid = fines.filter(f => f.status === 'PAID').reduce((s,f) => s + f.amount, 0);
    const totals = { income: income[0]?.total || 0, expenses: expenses[0]?.total || 0 };
    const summary = { balance: totals.income - totals.expenses, ...totals, outstanding, paid, activeTasks: tasks.filter(t => t.status !== 'DONE').length, overdueTasks: tasks.filter(t => t.status !== 'DONE' && t.deadline && t.deadline < new Date()).length, completedTasks: tasks.filter(t => t.status === 'DONE').length, equipment: items.length, functional: items.filter(i => i.condition === 'FUNCTIONAL').length, nonFunctional: items.filter(i => i.condition === 'NON_FUNCTIONAL').length };
    if (view === 'budget') {
      const monthly = await BudgetTransaction.aggregate([{ $group: { _id: { year: { $year: { date: '$date', timezone: 'Asia/Tashkent' } }, month: { $month: { date: '$date', timezone: 'Asia/Tashkent' } }, type: '$type' }, total: { $sum: '$amount' } } }, { $sort: { '_id.year': -1, '_id.month': -1 } }]);
      const yearly = await BudgetTransaction.aggregate([{ $group: { _id: { year: { $year: { date: '$date', timezone: 'Asia/Tashkent' } }, type: '$type' }, total: { $sum: '$amount' } } }, { $sort: { '_id.year': -1 } }]);
      return NextResponse.json({ summary, transactions: txns, fines, reports: { monthly, yearly } });
    }
    const recentActivity = await CeoActivity.find().sort({ createdAt: -1 }).limit(10).lean();
    return NextResponse.json({ summary, recentTransactions: txns, recentActivity });
  } catch (error) { console.error('CEO GET:', error); return NextResponse.json({ error: 'Ma’lumotlarni yuklashda xatolik' }, { status: 500 }); }
}

export async function POST(request: Request) {
  const { session, response } = requireCeo(); if (response) return response;
  try {
    await connectToDatabase(); const body = await request.json(); const actor = session!.id;
    if (body.kind === 'task') {
      const startAt = dateValue(body.startAt); const deadline = dateValue(body.deadline);
      if (!body.title?.trim() || !body.startAt || !body.deadline || !validDate(startAt) || !validDate(deadline)) return NextResponse.json({ error: 'Vazifa nomi va sanalarni tekshiring' }, { status: 400 });
      const task = await CeoTask.create({ title: body.title.trim(), description: body.description || '', priority: body.priority || 'MEDIUM', status: body.status || 'TODO', startAt, deadline, subtasks: Array.isArray(body.subtasks) ? body.subtasks : [], createdBy: actor });
      await activity(actor, 'created', 'task', String(task._id), task.title); return NextResponse.json(task, { status: 201 });
    }
    if (body.kind === 'inventory') {
      if (!body.inventoryId?.trim() || !body.name?.trim() || !body.category) return NextResponse.json({ error: 'Inventar ID, nomi va kategoriyasi kerak' }, { status: 400 });
      const { repairNote, ...fields } = body;
      const item = await InventoryItem.create({ ...fields, repairs: repairNote?.trim() ? [{ date: new Date(), description: repairNote.trim() }] : [], inventoryId: body.inventoryId.trim(), name: body.name.trim() });
      await activity(actor, 'created', 'inventory', String(item._id), item.name); return NextResponse.json(item, { status: 201 });
    }
    if (body.kind === 'transaction') {
      if (!['INCOME','EXPENSE'].includes(body.type) || !(Number(body.amount) > 0) || !body.category || !body.date || !validDate(dateValue(body.date))) return NextResponse.json({ error: 'Tranzaksiya ma’lumotlari noto‘g‘ri' }, { status: 400 });
      if (!(body.type === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).includes(body.category)) return NextResponse.json({ error: 'Kategoriya turi noto‘g‘ri' }, { status: 400 });
      const txn = await BudgetTransaction.create({ type: body.type, amount: Number(body.amount), category: body.category, date: dateValue(body.date) || new Date(), description: body.description || '', attachmentUrl: body.attachmentUrl || '', createdBy: actor });
      await activity(actor, 'created', 'transaction', String(txn._id), `${txn.type}: ${txn.amount} UZS`); return NextResponse.json(txn, { status: 201 });
    }
    if (body.kind === 'payFine') {
      if (!mongoose.isValidObjectId(body.fineId)) return NextResponse.json({ error: 'Jarima ID noto‘g‘ri' }, { status: 400 });
      const fineId = new mongoose.Types.ObjectId(String(body.fineId));
      const dbSession = await mongoose.startSession(); let result: any = null;
      try {
        await dbSession.withTransaction(async () => {
          const fine = await CeoFine.findOne({ _id: fineId, status: 'OUTSTANDING' }).session(dbSession);
          if (!fine) throw new Error('FINE_ALREADY_PAID');
          const txn = await BudgetTransaction.create([{ type: 'INCOME', amount: fine.amount, category: 'Fine payments', date: new Date(), description: 'CEO vazifasi jarimasi', fineId: fine._id, createdBy: actor }], { session: dbSession });
          fine.status = 'PAID'; fine.paidAt = new Date(); fine.transactionId = txn[0]._id; await fine.save({ session: dbSession });
          result = { fine, transaction: txn[0] };
        });
      } finally { await dbSession.endSession(); }
      if (!result) return NextResponse.json({ error: 'Jarima topilmadi yoki to‘langan' }, { status: 409 });
      await activity(actor, 'paid', 'fine', String(result.fine._id), `${result.fine.amount} UZS`); return NextResponse.json(result);
    }
    return NextResponse.json({ error: 'Noma’lum amal' }, { status: 400 });
  } catch (error: any) {
    if (error?.code === 11000) return NextResponse.json({ error: 'Bu ID yoki jarima tranzaksiyasi avval ishlatilgan' }, { status: 409 });
    console.error('CEO POST:', error); return NextResponse.json({ error: 'Saqlashda xatolik' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  const { session, response } = requireCeo(); if (response) return response;
  try {
    await connectToDatabase(); const body = await request.json(); const actor = session!.id;
    if (body.kind === 'task') {
      const update: any = { ...body }; delete update.kind; delete update._id; delete update.createdBy;
      if (update.startAt !== undefined) update.startAt = dateValue(update.startAt); if (update.deadline !== undefined) update.deadline = dateValue(update.deadline);
      if (update.status === 'DONE') update.completedAt = new Date(); else if (update.status) update.completedAt = null;
      const task = await CeoTask.findByIdAndUpdate(body.id, update, { new: true, runValidators: true });
      if (!task) return NextResponse.json({ error: 'Vazifa topilmadi' }, { status: 404 });
      await activity(actor, 'updated', 'task', String(task._id), task.title); return NextResponse.json(task);
    }
    if (body.kind === 'inventory') {
      const update: any = { ...body }; delete update.kind; delete update.id;
      const repairNote = String(update.repairNote || '').trim(); delete update.repairNote;
      if (repairNote) update.$push = { repairs: { date: new Date(), description: repairNote } };
      const item = await InventoryItem.findByIdAndUpdate(body.id, update, { new: true, runValidators: true });
      if (!item) return NextResponse.json({ error: 'Inventar topilmadi' }, { status: 404 });
      await activity(actor, 'updated', 'inventory', String(item._id), item.name); return NextResponse.json(item);
    }
    if (body.kind === 'transaction') {
      if (!mongoose.isValidObjectId(body.id)) return NextResponse.json({ error: 'Tranzaksiya ID noto‘g‘ri' }, { status: 400 });
      const transaction = await BudgetTransaction.findById(body.id);
      if (!transaction) return NextResponse.json({ error: 'Tranzaksiya topilmadi' }, { status: 404 });
      if (transaction.fineId) return NextResponse.json({ error: 'Jarima to‘lovi tranzaksiyasini tahrirlab bo‘lmaydi' }, { status: 409 });
      const previous = { type: transaction.type, amount: transaction.amount, category: transaction.category, date: transaction.date, description: transaction.description, attachmentUrl: transaction.attachmentUrl };
      if (body.type && !['INCOME','EXPENSE'].includes(body.type)) return NextResponse.json({ error: 'Tranzaksiya turi noto‘g‘ri' }, { status: 400 });
      const nextType = body.type || transaction.type;
      if (body.category && !(nextType === 'INCOME' ? INCOME_CATEGORIES : EXPENSE_CATEGORIES).includes(body.category)) return NextResponse.json({ error: 'Kategoriya turi noto‘g‘ri' }, { status: 400 });
      if (body.amount !== undefined && !(Number(body.amount) > 0)) return NextResponse.json({ error: 'Summa musbat bo‘lishi kerak' }, { status: 400 });
      transaction.edits.push({ at: new Date(), by: actor, previous });
      for (const field of ['type','category','description','attachmentUrl'] as const) if (body[field] !== undefined) (transaction as any)[field] = body[field];
      if (body.amount !== undefined) transaction.amount = Number(body.amount);
      if (body.date !== undefined) { const date = dateValue(body.date); if (!validDate(date)) return NextResponse.json({ error: 'Sana noto‘g‘ri' }, { status: 400 }); transaction.date = date!; }
      await transaction.save(); await activity(actor, 'edited', 'transaction', String(transaction._id), `${transaction.type}: ${transaction.amount} UZS`); return NextResponse.json(transaction);
    }
    return NextResponse.json({ error: 'Noma’lum amal' }, { status: 400 });
  } catch (error) { console.error('CEO PATCH:', error); return NextResponse.json({ error: 'Yangilashda xatolik' }, { status: 500 }); }
}

export async function DELETE(request: Request) {
  const { session, response } = requireCeo(); if (response) return response;
  try {
    await connectToDatabase(); const { searchParams } = new URL(request.url); const id = searchParams.get('id');
    if (!id) return NextResponse.json({ error: 'ID kerak' }, { status: 400 });
    const hasFine = await CeoFine.exists({ taskId: id }); if (hasFine) return NextResponse.json({ error: 'Jarimasi mavjud vazifani o‘chirib bo‘lmaydi' }, { status: 409 });
    const task = await CeoTask.findByIdAndDelete(id); if (!task) return NextResponse.json({ error: 'Vazifa topilmadi' }, { status: 404 });
    await activity(session!.id, 'deleted', 'task', id, task.title); return NextResponse.json({ success: true });
  } catch (error) { console.error('CEO DELETE:', error); return NextResponse.json({ error: 'O‘chirishda xatolik' }, { status: 500 }); }
}
