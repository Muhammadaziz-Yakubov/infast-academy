import { NextResponse } from 'next/server';
import { requireCeo } from '@/lib/ceo-auth';
import { connectToDatabase } from '@/lib/mongodb';
import { checkRateLimit } from '@/lib/rateLimit';
import { buildCeoReport, dateRangeFromFilters, type ReportFilters } from '@/lib/ceo-report';
import { parseReportFilters } from '@/lib/ceo-report-validation';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  const { session, response }=requireCeo(); if(response)return response;
  const apiUrl=process.env.REPORT_AI_API_URL; const apiKey=process.env.REPORT_AI_API_KEY; const model=process.env.REPORT_AI_MODEL;
  if(!apiUrl||!apiKey||!model) return NextResponse.json({error:'AI tahlili sozlanmagan. Hisobot va ko‘rsatkichlar ishlashda davom etadi.'},{status:503});
  try {
    await connectToDatabase();
    const rate=await checkRateLimit(`ceo-report-ai:${session!.id}`,3,15*60*1000); if(!rate.success)return rate.response!;
    const filters=parseReportFilters(new URL(request.url).searchParams); dateRangeFromFilters(filters);
    const report=await buildCeoReport(filters);
    const facts:Record<string,{label:string;value:unknown;comparison?:unknown}>={
      active_students:{label:'Joriy faol o‘quvchilar',value:report.current.activeStudents},
      new_students:{label:'Tanlangan davrda qabul qilinganlar',value:report.period.newStudents,comparison:report.comparisons.newStudents.previous},
      student_payment_income:{label:'CRM Payment tushumi (UZS)',value:report.financial.studentPaymentIncome,comparison:report.comparisons.studentPaymentIncome.previous},
      current_student_debt:{label:'Joriy CRM hisobidagi qarzdorlik (UZS)',value:report.current.currentDebt},
      student_attendance:{label:'Davomat foizi',value:report.period.attendanceRate,comparison:report.comparisons.attendanceRate.previous},
      leads:{label:'Leadlar',value:report.leads.available?report.leads.total:null},
      lead_conversion:{label:'Lead konversiyasi foizi',value:report.leads.available?report.leads.conversionRate:null,comparison:report.comparisons.leadConversion.previous},
      overdue_tasks:{label:'Muddati o‘tgan CEO vazifalari',value:report.operations.tasks.overdue},
      outstanding_task_fines:{label:'To‘lanmagan CEO jarimalari (UZS)',value:report.operations.fines.outstandingAmount},
      nonfunctional_inventory:{label:'Nosoz inventar soni',value:report.operations.inventory.nonFunctional},
      under_repair_inventory:{label:'Ta’mirdagi inventar soni',value:report.operations.inventory.underRepair},
      ceo_budget_income:{label:'CEO Byudjet kirimi (UZS)',value:report.operations.budget.income},
      ceo_budget_expense:{label:'CEO Byudjet chiqimi (UZS)',value:report.operations.budget.expenses},
      marketing_expense:{label:'MarketingExpense (UZS)',value:report.financial.marketingExpenses},
    };
    const responseFromAI=await fetch(apiUrl,{method:'POST',headers:{'Content-Type':'application/json',Authorization:`Bearer ${apiKey}`},signal:AbortSignal.timeout(30000),body:JSON.stringify({model,temperature:0.1,response_format:{type:'json_object'},messages:[
      {role:'system',content:'Siz InFast IT-Academy CEO uchun hisobot tahlilchisisiz. Faqat user xabardagi availableFacts qiymatlaridan foydalaning. Yo‘q yoki null ko‘rsatkichni taxmin qilmang, tashqi bilimdan raqam kiritmang. Sababiy izoh bo‘lsa, uni gipoteza deb belgilang. O‘zbek lotinida ixcham JSON qaytaring: {"summary":string,"findings":[{"area":string,"kind":"positive|problem|risk|opportunity","metricKey":string,"impactHypothesis":string,"recommendation":string,"priority":"Critical|High|Medium|Low","confidence":"high|medium|low"}]}. Har finding metricKey mavjud availableFacts kalitlaridan biri bo‘lsin; data yetarli bo‘lmasa bo‘sh findings qaytaring. CRM to‘lovlari, CEO Byudjet va marketing xarajatlarini qo‘shmang; ular alohida manbalar. Teacher, retention, net profit uchun ma’lumot yo‘q.'},
      {role:'user',content:JSON.stringify({period:report.range,filters:report.filters,availableFacts:facts,limitations:{netProfit:report.financial.netBusinessResultReason,teachers:report.teachers.reason,retention:report.students.retentionReason,leadGroupFilter:report.leads.reason||null}}),},
    ]})});
    if(!responseFromAI.ok)return NextResponse.json({error:'AI provayderi tahlilni qaytara olmadi.'},{status:502});
    const providerData=await responseFromAI.json();
    let content=providerData?.choices?.[0]?.message?.content;
    if(Array.isArray(content))content=content.map((v:any)=>v.text||'').join('');
    if(typeof content!=='string')throw new Error('AI response invalid');
    const parsed=JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g,''));
    const findings=Array.isArray(parsed.findings)?parsed.findings.slice(0,12).flatMap((finding:any)=>{
      const fact=facts[finding?.metricKey]; const priorities=['Critical','High','Medium','Low']; const confidences=['high','medium','low'];
      if(!fact||fact.value===null||fact.value===undefined||typeof finding.recommendation!=='string')return [];
      return [{area:String(finding.area||'Umumiy').slice(0,100),kind:['positive','problem','risk','opportunity'].includes(finding.kind)?finding.kind:'risk',metricKey:finding.metricKey,metricLabel:fact.label,actualValue:fact.value,comparisonValue:fact.comparison??null,impactHypothesis:String(finding.impactHypothesis||'').slice(0,500),recommendation:String(finding.recommendation).slice(0,500),priority:priorities.includes(finding.priority)?finding.priority:'Medium',confidence:confidences.includes(finding.confidence)?finding.confidence:'low'}];
    }):[];
    return NextResponse.json({summary:String(parsed.summary||'').slice(0,1200),findings,generatedAt:new Date().toISOString(),period:report.range,filters:report.filters,cached:false,provider:model});
  } catch(error:any) {
    if(error instanceof Error&&error.message.includes('Filtr'))return NextResponse.json({error:error.message},{status:400});
    console.error('CEO report AI error:',error);return NextResponse.json({error:'AI tahlilida xatolik yuz berdi.'},{status:500});
  }
}
