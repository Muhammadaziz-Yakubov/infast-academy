import mongoose, { PipelineStage } from 'mongoose';
import { Student, Payment, Attendance, Group, Course, Lead, MarketingExpense, BudgetTransaction, CeoTask, CeoFine, InventoryItem, CeoActivity } from '@/models';
import { calculatePaymentPeriods } from '@/lib/calculations';

const TZ = 'Asia/Tashkent';
export type ReportFilters = { from?: string; to?: string; courseId?: string; groupId?: string; paymentStatus?: string; search?: string; page?: number; attendanceThreshold?: number; exportAll?: boolean };
type DateRange = { start?: Date; endExclusive?: Date; startDate?: string; endDate?: string };
const ACTIVE_DEBT_STATUSES = ['ACTIVE']; // matches the existing /api/reports and /api/dashboard debt cohort

export function dateRangeFromFilters(filters: ReportFilters): DateRange {
  if (!filters.from && !filters.to) return {};
  if (!filters.from || !filters.to || !/^\d{4}-\d{2}-\d{2}$/.test(filters.from) || !/^\d{4}-\d{2}-\d{2}$/.test(filters.to) || filters.from > filters.to) throw new Error('Sana oralig‘i noto‘g‘ri');
  const start = new Date(`${filters.from}T00:00:00.000+05:00`);
  if (start.toISOString().slice(0,10) !== filters.from) throw new Error('Boshlanish sanasi noto‘g‘ri');
  const dayAfterTo = new Date(`${filters.to}T00:00:00.000+05:00`);
  if (dayAfterTo.toISOString().slice(0,10) !== filters.to) throw new Error('Tugash sanasi noto‘g‘ri');
  dayAfterTo.setUTCDate(dayAfterTo.getUTCDate() + 1);
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(dayAfterTo.getTime()) || dayAfterTo.getTime() - start.getTime() > 366 * 10 * 86400000) throw new Error('Hisobot oralig‘i 10 yildan oshmasligi kerak');
  return { start, endExclusive: dayAfterTo, startDate: filters.from, endDate: filters.to };
}

function dateMatch(field: string, range: DateRange): Record<string, unknown> {
  if (!range.start || !range.endExclusive) return {};
  return { [field]: { $gte: range.start, $lt: range.endExclusive } };
}
function stringDateMatch(field: string, range: DateRange): Record<string, unknown> {
  if (!range.startDate || !range.endDate) return {};
  return { [field]: { $gte: range.startDate, $lte: range.endDate } };
}
function validId(value?: string) { return value && mongoose.isValidObjectId(value) ? new mongoose.Types.ObjectId(value) : undefined; }
function studentFilter(filters: ReportFilters) {
  const match: Record<string, unknown> = {};
  const courseId = validId(filters.courseId); const groupId = validId(filters.groupId);
  if (courseId) match.courseId = courseId;
  if (groupId) match.groupId = groupId;
  return match;
}
function dateExpr(unit: 'day'|'week'|'month'|'year', dateField: string): Record<string, unknown> {
  return { $dateTrunc: { date: dateField, unit, timezone: TZ, ...(unit === 'week' ? { startOfWeek: 'monday' } : {}) } };
}
function labelDate(value: Date) {
  return new Intl.DateTimeFormat('uz-UZ', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(value);
}
function percentChange(current: number, previous: number | null) {
  if (previous === null) return { previous: null, difference: null, percent: null, available: false };
  return { previous, difference: current - previous, percent: previous === 0 ? null : Math.round(((current - previous) / Math.abs(previous)) * 1000) / 10, available: true };
}
function periodMatch(range: DateRange, field: string) { return dateMatch(field, range); }

async function summarizePayments(range: DateRange, filters: ReportFilters) {
  const pipeline: PipelineStage[] = [
    { $match: periodMatch(range, 'paymentDate') },
    { $lookup: { from: 'students', localField: 'studentId', foreignField: '_id', as: 'student' } },
    { $unwind: '$student' },
    { $match: Object.keys(studentFilter(filters)).length ? { $and: Object.entries(studentFilter(filters)).map(([k,v]) => ({ [`student.${k}`]: v })) } : {} },
    { $facet: {
      totals: [{ $group: { _id: null, total: { $sum: '$amount' }, count: { $sum: 1 }, students: { $addToSet: '$studentId' } } }],
      daily: [{ $group: { _id: dateExpr('day', '$paymentDate'), total: { $sum: '$amount' }, count: { $sum: 1 } } }, { $sort: { _id: 1 } }],
      weekly: [{ $group: { _id: dateExpr('week', '$paymentDate'), total: { $sum: '$amount' } } }, { $sort: { _id: 1 } }],
      monthly: [{ $group: { _id: dateExpr('month', '$paymentDate'), total: { $sum: '$amount' } } }, { $sort: { _id: 1 } }],
      yearly: [{ $group: { _id: dateExpr('year', '$paymentDate'), total: { $sum: '$amount' } } }, { $sort: { _id: 1 } }],
      byCourse: [{ $group: { _id: '$student.courseId', total: { $sum: '$amount' }, students: { $addToSet: '$studentId' } } }, { $lookup: { from: 'courses', localField: '_id', foreignField: '_id', as: 'course' } }, { $unwind: { path: '$course', preserveNullAndEmptyArrays: true } }, { $project: { name: { $ifNull: ['$course.name', 'Kurs ko‘rsatilmagan'] }, total: 1, studentCount: { $size: '$students' } } }, { $sort: { total: -1 } }],
      byGroup: [{ $group: { _id: '$student.groupId', total: { $sum: '$amount' }, students: { $addToSet: '$studentId' } } }, { $lookup: { from: 'groups', localField: '_id', foreignField: '_id', as: 'group' } }, { $unwind: { path: '$group', preserveNullAndEmptyArrays: true } }, { $project: { name: { $ifNull: ['$group.name', 'Guruh ko‘rsatilmagan'] }, total: 1, studentCount: { $size: '$students' } } }, { $sort: { total: -1 } }],
    } },
  ];
  const [result] = await Payment.aggregate(pipeline);
  const totals = result?.totals?.[0] || { total: 0, count: 0, students: [] };
  return { total: totals.total || 0, count: totals.count || 0, uniqueStudents: totals.students?.length || 0, daily: result?.daily || [], weekly: result?.weekly || [], monthly: result?.monthly || [], yearly: result?.yearly || [], byCourse: result?.byCourse || [], byGroup: result?.byGroup || [] };
}

async function currentDebt(filters: ReportFilters) {
  const match = { status: { $in: ACTIVE_DEBT_STATUSES }, ...studentFilter(filters) };
  const rows = await Student.aggregate([
    { $match: match },
    { $lookup: { from: 'payments', localField: '_id', foreignField: 'studentId', as: 'paymentRows' } },
    { $addFields: { totalPaid: { $sum: '$paymentRows.amount' } } },
    { $lookup: { from: 'courses', localField: 'courseId', foreignField: '_id', as: 'course' } },
    { $unwind: { path: '$course', preserveNullAndEmptyArrays: true } },
    { $lookup: { from: 'groups', localField: 'groupId', foreignField: '_id', as: 'group' } },
    { $unwind: { path: '$group', preserveNullAndEmptyArrays: true } },
    { $project: { firstName: 1, lastName: 1, studentCode: 1, joinedDate: 1, monthlyFee: 1, paymentDueDay: 1, status: 1, totalPaid: 1, effectiveFee: { $ifNull: [{ $cond: [{ $gt: ['$monthlyFee', 0] }, '$monthlyFee', '$course.price'] }, 0] }, courseName: '$course.name', groupName: '$group.name', courseId: 1, groupId: 1 } },
  ]);
  const paymentStatusCounts: Record<string, number> = { PAID: 0, OVERDUE: 0, PARTIAL: 0 };
  const debtors = rows.map((s: any) => {
    const calculated = calculatePaymentPeriods(s.joinedDate, s.effectiveFee || 0, s.paymentDueDay || 5, s.totalPaid || 0);
    paymentStatusCounts[calculated.paymentStatus] = (paymentStatusCounts[calculated.paymentStatus] || 0) + 1;
    return { id: String(s._id), code: s.studentCode || '', name: `${s.firstName || ''} ${s.lastName || ''}`.trim(), courseId: String(s.courseId || ''), groupId: String(s.groupId || ''), course: s.courseName || '—', group: s.groupName || '—', status: calculated.paymentStatus, debt: calculated.totalDebt, joinedDate: s.joinedDate, nextDueDate: calculated.nextPaymentDueDate };
  });
  const overdue = debtors.filter(s => s.debt > 0).sort((a,b) => b.debt - a.debt);
  let filtered = overdue;
  if (filters.paymentStatus === 'PAID') filtered = debtors.filter(s => s.status === 'PAID');
  else if (filters.paymentStatus === 'OVERDUE') filtered = debtors.filter(s => s.status === 'OVERDUE');
  else if (filters.paymentStatus === 'PARTIAL') filtered = debtors.filter(s => s.status === 'PARTIAL');
  if (filters.search) { const q = filters.search.toLocaleLowerCase(); filtered = filtered.filter(s => `${s.name} ${s.code} ${s.course} ${s.group}`.toLocaleLowerCase().includes(q)); }
  const page = Math.max(1, filters.page || 1); const pageSize = filters.exportAll ? 5000 : 25;
  return { active: rows.length, totalDebt: overdue.reduce((sum,s)=>sum+s.debt,0), debtorsCount: overdue.length, paymentStatusCounts, table: filtered.slice((page-1)*pageSize,page*pageSize), tableTotal: filtered.length, page, pageSize, lowAttendance: [] as any[] };
}

async function periodFlows(range: DateRange, filters: ReportFilters) {
  const courseId=validId(filters.courseId);
  const [studentsNew, attendance, leadRows] = await Promise.all([
    Student.countDocuments({ ...studentFilter(filters), ...dateMatch('joinedDate', range) }),
    Attendance.aggregate([{ $match: { ...stringDateMatch('date', range) } }, { $lookup: { from: 'students', localField: 'studentId', foreignField: '_id', as: 'student' } }, { $unwind: '$student' }, ...(Object.keys(studentFilter(filters)).length ? [{ $match: Object.fromEntries(Object.entries(studentFilter(filters)).map(([k,v])=>[`student.${k}`,v])) } as PipelineStage] : []), { $group: { _id: '$status', count: { $sum: 1 } } }]),
    filters.groupId ? Promise.resolve([] as any[]) : Lead.aggregate([{ $match: { ...dateMatch('createdAt', range), ...(courseId?{courseId}:{}) } }, { $group: { _id: '$status', count: { $sum: 1 }, convertedStudents: { $addToSet: { $cond: [{ $eq: ['$status','TALABA_BO‘LDI'] }, { $ifNull: ['$convertedStudentId', null] }, null] } } } }]),
  ]);
  const present = attendance.find((a:any)=>a._id==='PRESENT')?.count || 0; const absent = attendance.find((a:any)=>a._id==='ABSENT')?.count || 0; const attendanceTotal=present+absent;
  const totalLeads=leadRows.reduce((sum:number,l:any)=>sum+l.count,0); const convertedRow=leadRows.find((l:any)=>l._id==='TALABA_BO‘LDI'); const converted=convertedRow?.convertedStudents?.filter(Boolean).length || 0;
  return { newStudents: studentsNew, present, absent, attendanceTotal, attendanceRate: attendanceTotal ? Math.round(present/attendanceTotal*1000)/10 : null, leads: totalLeads, convertedLeads: converted, conversionRate: totalLeads ? Math.round(converted/totalLeads*1000)/10 : null, lostLeads: leadRows.find((l:any)=>l._id==='RAD_ETILDI')?.count || 0, leadStatuses: leadRows.map((l:any)=>({status:l._id,count:l.count})) };
}

export async function buildCeoReport(filters: ReportFilters) {
  const range = dateRangeFromFilters(filters);
  const page = Math.max(1, filters.page || 1); const debtFilters={...filters, page};
  const selectedCourse=validId(filters.courseId); const selectedGroup=validId(filters.groupId);
  const leadFilterAvailable=!selectedGroup;
  const operationalGroupMatch: any = { status: 'ACTIVE', ...(selectedCourse?{courseId:selectedCourse}:{}), ...(selectedGroup?{_id:selectedGroup}:{}) };
  const activeStudentMatch = { status: 'ACTIVE', ...studentFilter(filters) };
  const now = new Date();
  const dateConstraints = { ...(range.start?{...dateMatch('date',range)}:{}) };
  const txnConstraints = { ...(range.start?{...dateMatch('date',range)}:{}) };
  const [activeStudents, groups, courses, payments, expenseRows, budgetRows, attendanceByDate, attendanceByGroup, leadRows, leadSources, leadCourses, growthRows, debt, tasks, fines, inventory, activity, lowAttendanceRows, attendancePerStudent, courseOptions, groupOptions] = await Promise.all([
    Student.countDocuments(activeStudentMatch),
    Group.countDocuments(operationalGroupMatch),
    Course.countDocuments(selectedCourse?{_id:selectedCourse,status:'ACTIVE'}:{status:'ACTIVE'}),
    summarizePayments(range, filters),
    MarketingExpense.aggregate([{ $match: dateConstraints }, { $group: { _id: dateExpr('day','$date'), total: { $sum: '$amount' } } }, { $sort: { _id: 1 } }]),
    BudgetTransaction.aggregate([{ $match: txnConstraints }, { $group: { _id: { day: dateExpr('day','$date'), type:'$type' }, total: { $sum: '$amount' } } }, { $sort: { '_id.day': 1 } }]),
    Attendance.aggregate([{ $match: stringDateMatch('date',range) }, { $lookup: { from:'students', localField:'studentId', foreignField:'_id', as:'student' } }, { $unwind:'$student' }, ...(Object.keys(studentFilter(filters)).length?[{ $match: Object.fromEntries(Object.entries(studentFilter(filters)).map(([k,v])=>[`student.${k}`,v])) } as PipelineStage]:[]), { $group: { _id: { date:'$date', status:'$status' }, count:{ $sum:1 } } }, { $sort:{ '_id.date':1 } }]),
    Attendance.aggregate([{ $match: stringDateMatch('date',range) }, { $lookup:{from:'students',localField:'studentId',foreignField:'_id',as:'student'} }, { $unwind:'$student' }, ...(Object.keys(studentFilter(filters)).length?[{ $match: Object.fromEntries(Object.entries(studentFilter(filters)).map(([k,v])=>[`student.${k}`,v])) } as PipelineStage]:[]), { $group:{_id:{groupId:'$groupId',status:'$status'},count:{$sum:1}} }, { $group:{_id:'$_id.groupId', rows:{$push:{status:'$_id.status',count:'$count'}}} }, { $lookup:{from:'groups',localField:'_id',foreignField:'_id',as:'group'} }, { $unwind:{path:'$group',preserveNullAndEmptyArrays:true} }, { $project:{name:{$ifNull:['$group.name','Guruh o‘chirilgan']},counts:'$rows'} }, { $sort:{name:1} }]),
    filters.groupId?Promise.resolve([] as any[]):Lead.aggregate([{ $match:{...dateMatch('createdAt',range),...(selectedCourse?{courseId:selectedCourse}:{})} }, { $group:{_id:'$status',count:{$sum:1},convertedStudents:{$addToSet:{$cond:[{$eq:['$status','TALABA_BO‘LDI']},{$ifNull:['$convertedStudentId',null]},null]}}} }]),
    filters.groupId?Promise.resolve([] as any[]):Lead.aggregate([{ $match:{...dateMatch('createdAt',range),...(selectedCourse?{courseId:selectedCourse}:{})} }, { $group:{_id:{$ifNull:['$utmSource','Manba ko‘rsatilmagan']},count:{$sum:1},convertedStudents:{$addToSet:{$cond:[{$eq:['$status','TALABA_BO‘LDI']},{$ifNull:['$convertedStudentId',null]},null]}}} },{ $project:{count:1,converted:{$size:{$setDifference:['$convertedStudents',[null]]}}}},{ $sort:{count:-1}},{ $limit:30}]),
    filters.groupId?Promise.resolve([] as any[]):Lead.aggregate([{ $match:{...dateMatch('createdAt',range),...(selectedCourse?{courseId:selectedCourse}:{courseId:{$exists:true}})} },{ $group:{_id:'$courseId',count:{$sum:1},convertedStudents:{$addToSet:{$cond:[{$eq:['$status','TALABA_BO‘LDI']},{$ifNull:['$convertedStudentId',null]},null]}}}},{ $lookup:{from:'courses',localField:'_id',foreignField:'_id',as:'course'}},{ $unwind:{path:'$course',preserveNullAndEmptyArrays:true}},{ $project:{name:{$ifNull:['$course.name','Kurs o‘chirilgan']},count:1,converted:{$size:{$setDifference:['$convertedStudents',[null]]}}}},{ $sort:{count:-1}},{ $limit:30}]),
    Student.aggregate([{ $match:{...dateMatch('joinedDate',range),...studentFilter(filters)} }, { $group:{_id:{$dateToString:{format:'%Y-%m-%d',date:'$joinedDate',timezone:TZ}},count:{$sum:1}} }, { $sort:{_id:1} }]),
    currentDebt(debtFilters),
    Promise.all([CeoTask.countDocuments(), CeoTask.countDocuments({status:'TODO'}), CeoTask.countDocuments({status:'IN_PROGRESS'}), CeoTask.countDocuments({status:'DONE'}), CeoTask.countDocuments({status:{$ne:'DONE'},deadline:{$lt:now}})]),
    Promise.all([CeoFine.aggregate([{ $group:{_id:'$status',total:{$sum:'$amount'},count:{$sum:1}} }]), CeoFine.countDocuments({status:'OUTSTANDING'}), CeoFine.countDocuments({status:'PAID'})]),
    Promise.all([InventoryItem.countDocuments(),InventoryItem.countDocuments({condition:'FUNCTIONAL'}),InventoryItem.countDocuments({condition:'NON_FUNCTIONAL'}),InventoryItem.countDocuments({condition:'UNDER_REPAIR'}),InventoryItem.countDocuments({condition:'WRITTEN_OFF'}),InventoryItem.find(dateMatch('updatedAt',range)).sort({updatedAt:-1}).limit(8).select('inventoryId name condition updatedAt').lean()]),
    CeoActivity.find(dateMatch('createdAt',range)).sort({createdAt:-1}).limit(8).select('action entity entityId details createdAt').lean(),
    Attendance.aggregate([{ $match:stringDateMatch('date',range) },{ $match:{status:'ABSENT'} },{ $group:{_id:'$studentId',absences:{$sum:1},groupId:{$last:'$groupId'},lastDate:{$max:'$date'}} },{ $match:{absences:{$gte:3}} },{ $sort:{absences:-1} },{ $limit:10 },{ $lookup:{from:'students',localField:'_id',foreignField:'_id',as:'student'} },{ $unwind:'$student' },{ $project:{name:{$concat:['$student.firstName',' ','$student.lastName']},absences:1,groupId:1,lastDate:1} }]),
    Attendance.aggregate([{ $match:stringDateMatch('date',range) },{ $group:{_id:'$studentId',present:{$sum:{$cond:[{$eq:['$status','PRESENT']},1,0]}},absent:{$sum:{$cond:[{$eq:['$status','ABSENT']},1,0]}}} }]),
    Course.find({status:'ACTIVE'}).select('name').sort({name:1}).lean(),
    Group.find({status:'ACTIVE',...(selectedCourse?{courseId:selectedCourse}:{})}).select('name courseId').sort({name:1}).lean(),
  ]);
  const activeTeacherCount: null = null;
  const [previousRange, periodRange] = range.start && range.endExclusive ? (()=>{const duration=range.endExclusive!.getTime()-range.start!.getTime();const end=new Date(range.start!.getTime());const start=new Date(end.getTime()-duration);return [{start,endExclusive:end},{start:range.start,endExclusive:range.endExclusive}];})() : [null,range];
  const previousFlows = previousRange ? await periodFlows(previousRange,filters) : null;
  const flows = await periodFlows(range,filters);
  const activeCohortNew = flows.newStudents;
  const daily = new Map<string,any>();
  for (const p of payments.daily) { const key=new Date(p._id).toISOString();daily.set(key,{date:labelDate(new Date(p._id)),paymentIncome:p.total,budgetIncome:0,budgetExpense:0,marketingExpense:0}); }
  for (const e of expenseRows) { const k=new Date(e._id).toISOString();daily.set(k,{date:labelDate(new Date(e._id)),paymentIncome:daily.get(k)?.paymentIncome||0,budgetIncome:daily.get(k)?.budgetIncome||0,budgetExpense:daily.get(k)?.budgetExpense||0,marketingExpense:e.total}); }
  for (const b of budgetRows) { const k=new Date(b._id.day).toISOString();daily.set(k,{date:labelDate(new Date(b._id.day)),paymentIncome:daily.get(k)?.paymentIncome||0,budgetIncome:(daily.get(k)?.budgetIncome||0)+(b._id.type==='INCOME'?b.total:0),budgetExpense:(daily.get(k)?.budgetExpense||0)+(b._id.type==='EXPENSE'?b.total:0),marketingExpense:daily.get(k)?.marketingExpense||0}); }
  const paymentByDay=payments.daily.map((p:any)=>({date:labelDate(new Date(p._id)),income:p.total,count:p.count}));
  const attendanceDays=new Map<string,{present:number;absent:number}>();
  attendanceByDate.forEach((a:any)=>{const key=a._id.date;const item=attendanceDays.get(key)||{present:0,absent:0}; if(a._id.status==='PRESENT')item.present=a.count;if(a._id.status==='ABSENT')item.absent=a.count;attendanceDays.set(key,item);});
  const attendanceTrend=Array.from(attendanceDays.entries()).map(([date,v])=>({date,present:v.present,absent:v.absent,rate:(v.present+v.absent)?Math.round(v.present/(v.present+v.absent)*1000)/10:null}));
  const rawLeadTotal=leadRows.reduce((sum:number,row:any)=>sum+row.count,0); const rawConvertedRow=leadRows.find((r:any)=>r._id==='TALABA_BO‘LDI'); const rawConvertedLeads=rawConvertedRow?.convertedStudents?.filter(Boolean).length||0;
  const leadTotal=leadFilterAvailable?rawLeadTotal:null; const convertedLeads=leadFilterAvailable?rawConvertedLeads:null;
  const budgetIncome=budgetRows.filter((b:any)=>b._id.type==='INCOME').reduce((s:number,b:any)=>s+b.total,0);const budgetExpense=budgetRows.filter((b:any)=>b._id.type==='EXPENSE').reduce((s:number,b:any)=>s+b.total,0);
  const marketingExpenseTotal=expenseRows.reduce((s:number,e:any)=>s+e.total,0);
  const outstandingFineTotal=(fines[0] as any[]).find((f:any)=>f._id==='OUTSTANDING')?.total||0;
  const paidFineTotal=(fines[0] as any[]).find((f:any)=>f._id==='PAID')?.total||0;
  const startDate=range.startDate||null; const endDate=range.endDate||null;
  const currentMetrics={activeStudents, newStudents:activeCohortNew, leftStudents:null, activeGroups:groups, activeCourses:courses, activeTeachers:activeTeacherCount, studentPaymentIncome:payments.total, studentPayments:payments.count, studentsPaid:payments.uniqueStudents, outstandingDebt:debt.totalDebt, debtors:debt.debtorsCount, paymentDelays:debt.paymentStatusCounts.OVERDUE, attendanceRate:flows.attendanceRate, attendanceRecords:flows.attendanceTotal, leads:leadFilterAvailable?flows.leads:null, convertedLeads:leadFilterAvailable?flows.convertedLeads:null, conversionRate:leadFilterAvailable?flows.conversionRate:null, lostLeads:leadFilterAvailable?flows.lostLeads:null};
  const comparisons={newStudents:percentChange(flows.newStudents,previousFlows?.newStudents??null),studentPaymentIncome:percentChange(payments.total,previousRange ? (await summarizePayments(previousRange,filters)).total : null),attendanceRate:percentChange(flows.attendanceRate??0,previousFlows?.attendanceRate??null),leadConversion:leadFilterAvailable?percentChange(flows.conversionRate??0,previousFlows?.conversionRate??null):percentChange(0,null)};
  const [groupEnrollmentDistribution, studentCourseDistribution, studentGroupDistribution] = await Promise.all([
    Group.aggregate([{ $match:operationalGroupMatch },{ $lookup:{from:'students',let:{gid:'$_id'},pipeline:[{$match:{status:'ACTIVE',$expr:{$eq:['$groupId','$$gid']}}},{$count:'n'}],as:'enrollment'} },{ $project:{name:1,courseId:1,students:{$ifNull:[{$arrayElemAt:['$enrollment.n',0]},0]}} },{ $sort:{students:1} },{ $limit:10}]),
    Student.aggregate([{ $match:activeStudentMatch },{ $group:{_id:'$courseId',count:{$sum:1}}},{ $lookup:{from:'courses',localField:'_id',foreignField:'_id',as:'course'}},{ $unwind:{path:'$course',preserveNullAndEmptyArrays:true}},{ $project:{name:{$ifNull:['$course.name','Kurs ko‘rsatilmagan']},count:1}},{ $sort:{count:-1}}]),
    Student.aggregate([{ $match:activeStudentMatch },{ $group:{_id:'$groupId',count:{$sum:1}}},{ $lookup:{from:'groups',localField:'_id',foreignField:'_id',as:'group'}},{ $unwind:{path:'$group',preserveNullAndEmptyArrays:true}},{ $project:{name:{$ifNull:['$group.name','Guruh ko‘rsatilmagan']},count:1}},{ $sort:{count:-1}}]),
  ]);
  const attendanceStudentMap=new Map(attendancePerStudent.map((a:any)=>[String(a._id),a]));
  const studentsTable=debt.table.map(s=>{const a:any=attendanceStudentMap.get(s.id);const total=(a?.present||0)+(a?.absent||0);return {...s,attendanceRate:total?Math.round((a.present/total)*1000)/10:null,attendanceAvailable:total>0};});
  const alerts:any[]=[];
  const threshold=Math.min(100,Math.max(0,filters.attendanceThreshold??70));
  if(flows.attendanceRate!==null&&flows.attendanceTotal>0&&flows.attendanceRate<threshold) alerts.push({id:'attendance-low',title:'Davomat belgilangan chegaradan past',severity:flows.attendanceRate<50?'HIGH':'MEDIUM',evidence:`Davomat ${flows.attendanceRate}% (chegara ${threshold}%), ${flows.attendanceTotal} ta qayd.`,recommendation:'Davomat pasaygan guruhlarni ko‘rib chiqing.',detectedAt:new Date().toISOString()});
  if(previousFlows&&flows.attendanceRate!==null&&previousFlows.attendanceRate!==null&&flows.attendanceRate<previousFlows.attendanceRate) alerts.push({id:'attendance-decline',title:'Davomat oldingi davrdan pasaygan',severity:'MEDIUM',evidence:`${previousFlows.attendanceRate}% → ${flows.attendanceRate}%.`,recommendation:'Davomati eng past guruhlar va takroriy qatnashmaganlarni tekshiring.',detectedAt:new Date().toISOString()});
  if(leadFilterAvailable&&previousFlows&&flows.conversionRate!==null&&previousFlows.conversionRate!==null&&flows.conversionRate<previousFlows.conversionRate) alerts.push({id:'lead-conversion-decline',title:'Lead konversiyasi pasaygan',severity:'MEDIUM',evidence:`${previousFlows.conversionRate}% → ${flows.conversionRate}%.`,recommendation:'Tanlangan davr leadlarini status va manba bo‘yicha ko‘rib chiqing.',detectedAt:new Date().toISOString()});
  if(tasks[4]>0) alerts.push({id:'tasks-overdue',title:'Muddati o‘tgan vazifalar bor',severity:'HIGH',evidence:`${tasks[4]} ta CEO vazifasi muddati o‘tgan.`,recommendation:'Vazifalarni CEO To-Do bo‘limida ko‘rib chiqing.',detectedAt:now.toISOString()});
  if(inventory[2]>0) alerts.push({id:'inventory-nonfunctional',title:'Nosoz jihozlar mavjud',severity:'MEDIUM',evidence:`${inventory[2]} ta jihoz nosoz holatda.`,recommendation:'Inventar bo‘limida ta’mir yoki hisobdan chiqarish holatini yangilang.',detectedAt:now.toISOString()});
  if(debt.totalDebt>0&&previousFlows) { /* no historical debt snapshots are stored; debt trend intentionally unavailable */ }
  const report={
    filterOptions:{courses:courseOptions.map((c:any)=>({_id:String(c._id),name:c.name})),groups:groupOptions.map((g:any)=>({_id:String(g._id),name:g.name,courseId:String(g.courseId)})),teachers:[]},
    generatedAt:now.toISOString(),timezone:TZ,range:{startDate,endDate,endInclusive:true},filters:{courseId:filters.courseId||null,groupId:filters.groupId||null,paymentStatus:filters.paymentStatus||null,threshold},
    definitions:{activeStudent:'Student.status = ACTIVE; current operational stock.',newStudents:'Student.joinedDate selected range; exact local-date day boundaries; current status may differ.',leftStudents:'Mavjud emas: status tarixi yoki leftAt maydoni yo‘q.',studentPayments:'Payment.amount yig‘indisi Payment.paymentDate bo‘yicha. Payment sxemasida status/reversal belgisi yo‘q; barcha mavjud yozuvlar amalda olingan to‘lov deb olinadi.',crmDebt:'Mavjud CRM formulasi calculatePaymentPeriods; faqat status=ACTIVE cohort, barcha Student payment yozuvlari va monthlyFee yoki Course.price.',attendance:'PRESENT / (PRESENT + ABSENT); Attendance faqat shu ikki statusni saqlaydi.',leadConversion:'Tanlangan davrda yaratilgan Lead yozuvlarining status=TALABA_BO‘LDI ulushi. Konversiya sanasi alohida saqlanmaydi.',studentPaymentAndBudget:'Payment va CEO BudgetTransaction alohida manbalar; transactionId bog‘lanishi yo‘q, shuning uchun jami yoki sof foyda qo‘shib hisoblanmaydi.',expenses:'MarketingExpense va CEO Byudjet EXPENSE alohida daftarlar; takrorini aniqlovchi umumiy kalit yo‘q.',dateBoundaries:'Asia/Tashkent; start inclusive, end date inclusive (API endi ertangi kun 00:00 exclusive ga aylantiradi).',capacity:'Group modelida sig‘im maydoni yo‘q; bandlik foizi hisoblanmaydi.',teacher:'Group modelida teacherId yoki teacher bog‘lanishi yo‘q; o‘qituvchi ko‘rsatkichlari mavjud emas.'},
    current:{activeStudents,activeGroups:groups,activeCourses:courses,activeTeachers:null,currentDebt:debt.totalDebt,currentDebtors:debt.debtorsCount,studentPaymentStatus:debt.paymentStatusCounts,paidStudentsInPeriod:payments.uniqueStudents,overdueStudentCount:debt.paymentStatusCounts.OVERDUE,attendanceRate:flows.attendanceRate},
    period:{...currentMetrics,marketingExpense:marketingExpenseTotal,budgetIncome,budgetExpense,budgetNetResult:budgetIncome-budgetExpense,budgetOutstandingFine:outstandingFineTotal,budgetPaidFines:paidFineTotal,paymentCount:payments.count,attendancePresent:flows.present,attendanceAbsent:flows.absent,leadStatusCounts:leadRows.map((r:any)=>({status:r._id,count:r.count})),convertedLeadCount:convertedLeads},
    comparisons,financial:{studentPaymentIncome:payments.total,ceoBudgetIncome:budgetIncome,ceoBudgetExpense:budgetExpense,marketingExpenses:marketingExpenseTotal,netBusinessResult:null,netBusinessResultReason:'CRM to‘lovlari, MarketingExpense va CEO Byudjet tranzaksiyalari o‘zaro bog‘lanmagan. Ularni qo‘shish takroriy yoki taqqoslab bo‘lmaydigan hisobga olib kelishi mumkin.',incomeTrend:paymentByDay,weeklyIncome:payments.weekly.map((r:any)=>({period:labelDate(new Date(r._id)),amount:r.total})),monthlyIncome:payments.monthly.map((r:any)=>({period:labelDate(new Date(r._id)),amount:r.total})),yearlyIncome:payments.yearly.map((r:any)=>({period:labelDate(new Date(r._id)),amount:r.total})),incomeByCourse:payments.byCourse,incomeByGroup:payments.byGroup,marketingExpenseByDay:expenseRows.map((r:any)=>({date:labelDate(new Date(r._id)),amount:r.total})),studentPaymentStatus:debt.paymentStatusCounts,paymentDelayCount:debt.paymentStatusCounts.OVERDUE,transactionsByDay:Array.from(daily.values())},
    students:{growth:growthRows.map((r:any)=>({date:r._id,count:r.count})),byCourse:studentCourseDistribution,byGroup:studentGroupDistribution,table:studentsTable,tableTotal:debt.tableTotal,page:debt.page,pageSize:debt.pageSize,lowAttendance:lowAttendanceRows.map((r:any)=>({...r,studentId:String(r._id)})),retention:null,retentionReason:'LEFT/COMPLETED status o‘zgarishi uchun alohida sana yoki audit tarixi mavjud emas.'},
    attendance:{rate:flows.attendanceRate,present:flows.present,absent:flows.absent,byGroup:attendanceByGroup,trend:attendanceTrend,repeatAbsences:lowAttendanceRows,teacherAttribution:null,teacherReason:'Guruhda o‘qituvchi bilan aloqador maydon yo‘q.'},
    groups:{enrollmentDistribution:groupEnrollmentDistribution,capacityAvailable:false,occupancy:null,lowEnrollment:null,lowEnrollmentReason:'Sig‘im yoki minimal qabul mezoni saqlanmaydi.',teacherAttribution:null,activityTrend:null},
    leads:{available:leadFilterAvailable,reason:leadFilterAvailable?null:'Lead modelida groupId mavjud emas; guruh tanlanganda pipeline metrikalari mavjud emas.',total:leadTotal,converted:convertedLeads,lost:leadFilterAvailable?(leadRows.find((l:any)=>l._id==='RAD_ETILDI')?.count||0):null,conversionRate:leadFilterAvailable&&leadTotal?Math.round(rawConvertedLeads/rawLeadTotal*1000)/10:null,statuses:leadFilterAvailable?leadRows.map((l:any)=>({status:l._id,count:l.count})):[],bySource:leadFilterAvailable?leadSources.map((l:any)=>({source:l._id,count:l.count,converted:l.converted,rate:l.count?Math.round(l.converted/l.count*1000)/10:null})):[],byCourse:leadFilterAvailable?leadCourses:[],responseTime:null,responseTimeReason:'Lead holatlari o‘zgarishi uchun event tarixi saqlanmaydi.',lostReasons:null,lostReasonsReason:'Lead modelida lost reason alohida maydon sifatida mavjud emas.'},
    teachers:{available:false,reason:'CRM’da Teacher modeli hamda Group.teacherId munosabati topilmadi.',rows:[]},
    operations:{tasks:{total:tasks[0],todo:tasks[1],inProgress:tasks[2],completed:tasks[3],overdue:tasks[4]},fines:{outstandingAmount:outstandingFineTotal,paidAmount:paidFineTotal,outstandingCount:fines[1],paidCount:fines[2]},inventory:{total:inventory[0],functional:inventory[1],nonFunctional:inventory[2],underRepair:inventory[3],writtenOff:inventory[4],recent:inventory[5]},budget:{income:budgetIncome,expenses:budgetExpense},recentActivity:activity},
    alerts,
  };
  return report;
}

export function toCsv(rows: string[][]) {
  const safe=(v:unknown)=>{let text=String(v??'');if(/^[=+\-@\t\r]/.test(text))text=`'${text}`;return `"${text.replace(/"/g,'""')}"`;};
  return '\uFEFF'+rows.map(row=>row.map(safe).join(',')).join('\r\n');
}
