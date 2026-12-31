import { ClipboardList, ChefHat, ShieldCheck, PackageCheck } from 'lucide-react';
import { Role } from '../demo/model';

export function RoleIcon({ role, size = 18 }: { role: Role; size?: number }) {
  if (role === 'takmir') return <ClipboardList size={size} aria-hidden="true" />;
  if (role === 'dapur') return <ChefHat size={size} aria-hidden="true" />;
  if (role === 'pengawas') return <ShieldCheck size={size} aria-hidden="true" />;
  return <PackageCheck size={size} aria-hidden="true" />;
}
