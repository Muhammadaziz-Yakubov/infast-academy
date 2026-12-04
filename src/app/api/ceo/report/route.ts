import { NextResponse } from 'next/server';
import { requireCeo } from '@/lib/ceo-auth';
import { connectToDatabase } from '@/lib/mongodb';
import { buildCeoReport, dateRangeFromFilters, toCsv, type ReportFilters } from '@/lib/ceo-report';
import { parseReportFilters } from '@/lib/ceo-report-validation';

export const dynamic = 'force-dynamic';
export async function GET(request: Request) {
  const { response } = requireCeo(); if (response) return response;
  let filters: ReportFilters;
  try { filters=parseReportFilters(new URL(request.url).searchParams); dateRangeFromFilters(filters); }
  catch(error:any) { return NextResponse.json({error:error.message||'Filtr qiymatlari noto‘g‘ri'},{status:400}); }
  try { await connectToDatabase(); return NextResponse.json(await buildCeoReport(filters)); }
  catch { return NextResponse.json({error:'Hisobotni tayyorlashda xatolik'},{status:500}); }
}

export async function POST(request: Request) {
  const { response }=requireCeo(); if(response)return response;
  try {
    await connectToDatabase(); const params=new URL(request.url).searchParams; const filters=parseReportFilters(params); const report=await buildCeoReport({...filters,page:1,exportAll:true});
    const rows=[['Talaba','Student ID','Kurs','Guruh','To‘lov holati','Qarzdorlik (UZS)','Davomat (%)','Qabul sanasi']];
    report.students.table.forEach((s:any)=>rows.push([s.name,s.code,s.course,s.group,s.status,s.debt,s.attendanceAvailable?s.attendanceRate:'Mavjud emas',s.joinedDate?new Date(s.joinedDate).toISOString().slice(0,10):'']));
    const csv=toCsv(rows); return new NextResponse(csv,{headers:{'Content-Type':'text/csv; charset=utf-8','Content-Disposition':'attachment; filename="ceo-hisobot-qarzdorlar.csv"','Cache-Control':'no-store'}});
  } catch(error:any) { return NextResponse.json({error:'CSV eksportida xatolik'},{status:400}); }
}
