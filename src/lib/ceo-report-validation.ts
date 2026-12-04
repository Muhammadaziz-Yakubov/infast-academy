import mongoose from 'mongoose';
import { z } from 'zod';
import type { ReportFilters } from '@/lib/ceo-report';

const querySchema = z.object({
  from: z.string().optional(), to: z.string().optional(), courseId: z.string().optional(), groupId: z.string().optional(),
  paymentStatus: z.enum(['PAID','OVERDUE','PARTIAL']).optional(), search: z.string().max(80).optional(),
  page: z.coerce.number().int().min(1).max(10000).optional(), attendanceThreshold: z.coerce.number().min(0).max(100).optional(),
});
export function parseReportFilters(params: URLSearchParams): ReportFilters {
  const parsed = querySchema.safeParse(Object.fromEntries(params.entries()));
  if (!parsed.success) throw new Error('Filtr qiymatlari noto‘g‘ri');
  const filters = parsed.data;
  if (filters.courseId && !mongoose.isValidObjectId(filters.courseId)) throw new Error('Kurs filtri noto‘g‘ri');
  if (filters.groupId && !mongoose.isValidObjectId(filters.groupId)) throw new Error('Guruh filtri noto‘g‘ri');
  if (!!filters.from !== !!filters.to) throw new Error('Boshlanish va tugash sanasini ikkalasini ham kiriting');
  return filters;
}
