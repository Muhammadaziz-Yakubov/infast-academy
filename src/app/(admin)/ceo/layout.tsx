import { redirect } from 'next/navigation';
import { getSession } from '@/lib/auth';
export default function CeoLayout({ children }: { children: React.ReactNode }) {
  const session = getSession();
  if (!session || session.role !== 'ADMIN') redirect('/dashboard');
  return children;
}
