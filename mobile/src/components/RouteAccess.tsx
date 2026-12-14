import type { ReactNode } from 'react';
import { hasBusinessPermission } from '@/lib/permissions';

const areas:Record<string,string> = {
  dashboard:'dashboard', analytics:'dashboard', sales:'sales', invoices:'invoices',
  refunds:'invoices', customers:'customers', suppliers:'movements', incoming:'movements',
  movements:'movements', products:'products', pricing:'products', stocktake:'stocktake',
  users:'users', logs:'logs', expenses:'expenses', profits:'profits', 'staff-sales':'staff_sales',
};

type Profile = {role:string; permissions?:readonly string[]};
export function mayOpen(path:string, user:Profile) {
  const area=path.replace(/^\/m(\/|$)/,'/').split('/')[1] || 'dashboard';
  if (area==='inventory') return ['products','stocktake','movements'].some(key=>hasBusinessPermission(user,key));
  if (area==='sales' && user.role==='READ_ONLY') return false;
  return !areas[area] || hasBusinessPermission(user,areas[area]);
}

export function RouteAccess({path,user,loading,ar,children}:{
  path:string; user:Profile|null; loading:boolean; ar:boolean; children:ReactNode;
}) {
  if (loading) return <p role="status">{ar?'تحميل الصلاحيات…':'Loading permissions…'}</p>;
  if (!user || !mayOpen(path,user)) {
    return <p className="p-4" role="alert" data-testid="access-denied">{ar?'لا تملك صلاحية فتح هذه الصفحة.':'You do not have access to this page.'}</p>;
  }
  return <div className="contents" data-testid="access-granted">{children}</div>;
}
