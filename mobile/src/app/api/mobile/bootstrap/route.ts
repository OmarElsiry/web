import { NextRequest, NextResponse } from 'next/server';
import { getInvoices } from '@/app/actions/invoices';
import { getCurrentUser } from '@/app/actions/permissions';
import { getCategories, getProducts } from '@/app/actions/sales';
import { AuthorizationError, ValidationError, jsonErrorResponse } from '@/lib/errors';
import { hasBusinessPermission } from '@/lib/permissions';
import getPrisma from '@/lib/prisma';
import { checkApiRateLimit, requireApiAuth } from '@/lib/security';

const resources = {
    products: { permission: 'sales', load: getProducts },
    categories: { permission: 'sales', load: getCategories },
    invoices: { permission: 'invoices', load: getInvoices },
};

export async function GET(request: NextRequest) {
    const rateLimit = checkApiRateLimit(request, 'mobile:bootstrap');
    if (!rateLimit.allowed) return rateLimit.response;

    const auth = await requireApiAuth();
    if (!auth.ok) return auth.response;

    const headers = { ...rateLimit.headers, 'Cache-Control': 'private, no-store' };
    try {
        const name = request.nextUrl.searchParams.get('resource');
        if (name === null) {
            const user = await getCurrentUser();
            return NextResponse.json(user && {
                id: user.id,
                username: user.username,
                name: user.name,
                role: user.role,
                permissions: Array.isArray(user.permissions) ? user.permissions : [],
            }, { headers });
        }

        if (!Object.hasOwn(resources, name)) throw new ValidationError('Invalid mobile resource.');
        const resource = resources[name as keyof typeof resources];
        const actor = await getPrisma().user.findUnique({
            where: { id: auth.userId },
            select: { role: true, permissions: true },
        });
        if (!hasBusinessPermission(actor, resource.permission)) throw new AuthorizationError();
        return NextResponse.json(await resource.load(), { headers });
    } catch (error) {
        return jsonErrorResponse(error);
    }
}
