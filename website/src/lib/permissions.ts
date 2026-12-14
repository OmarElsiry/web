// Default permissions by role - shared between client and server
export const DEFAULT_PERMISSIONS: Record<string, string[]> = {
    ROOT: ['dashboard', 'sales', 'stocktake', 'movements', 'products', 'invoices', 'profits', 'expenses', 'staff_sales', 'logs', 'users', 'customers'],
    ADMIN: ['dashboard', 'sales', 'stocktake', 'movements', 'products', 'invoices', 'profits', 'expenses', 'staff_sales', 'logs', 'users', 'customers'],
    ACCOUNTANT: ['dashboard', 'invoices', 'profits', 'expenses', 'staff_sales', 'logs', 'customers'],
    SALESPERSON: ['dashboard', 'sales', 'invoices', 'customers'],
    READ_ONLY: ['dashboard', 'invoices'],
};


export function getDefaultPermissions(role: string): string[] {
    return DEFAULT_PERMISSIONS[role] || [];
}

type PermissionUser = { role: string; permissions?: readonly string[] } | null | undefined;

export function hasBusinessPermission(user: PermissionUser, permission: string) {
    if (!user) return false;
    if (user.role === 'ROOT') return true;
    return (user.permissions?.length ? user.permissions : getDefaultPermissions(user.role)).includes(permission);
}

export function canManageInvoices(user: PermissionUser) {
    return Boolean(user && user.role !== 'READ_ONLY' && hasBusinessPermission(user, 'invoices'));
}

export function canViewInventoryReport(user: PermissionUser) {
    return ['products', 'stocktake', 'movements'].some((permission) => hasBusinessPermission(user, permission));
}

// All available permissions for UI
export const ALL_PERMISSIONS = [
    { key: 'adjust_balances', label: 'Adjust balances / تسوية الأرصدة' },
    { key: 'dashboard', label: 'Dashboard' },
    { key: 'sales', label: 'POS Sales' },
    { key: 'stocktake', label: 'Stock Count' },
    { key: 'movements', label: 'Stock Movements' },
    { key: 'products', label: 'Products & Pricing' },
    { key: 'invoices', label: 'Invoices' },
    { key: 'profits', label: 'Profits' },
    { key: 'staff_sales', label: 'Staff Sales' },
    { key: 'logs', label: 'Audit Logs' },
    { key: 'users', label: 'Team Management' },
    { key: 'expenses', label: 'Expenses' },
    { key: 'customers', label: 'Customers' },
];
