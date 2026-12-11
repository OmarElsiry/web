import { NextRequest, NextResponse } from 'next/server';
import { getBuyerReport, getProductReport } from '@/app/actions/analytics';
import { AuthorizationError, ValidationError, jsonErrorResponse } from '@/lib/errors';
import { hasBusinessPermission } from '@/lib/permissions';
import getPrisma from '@/lib/prisma';
import { checkApiRateLimit, requireApiAuth } from '@/lib/security';

function isDate(value: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
    const date = new Date(value);
    return Number.isFinite(date.valueOf()) && date.toISOString().slice(0, 10) === value;
}

export async function GET(request: NextRequest) {
    const rateLimit = checkApiRateLimit(request, 'reports:analytics');
    if (!rateLimit.allowed) return rateLimit.response;

    const auth = await requireApiAuth();
    if (!auth.ok) return auth.response;

    try {
        const actor = await getPrisma().user.findUnique({
            where: { id: auth.userId },
            select: { role: true, permissions: true },
        });
        if (!hasBusinessPermission(actor, 'dashboard')) throw new AuthorizationError();

        const startDate = request.nextUrl.searchParams.get('startDate') ?? undefined;
        const endDate = request.nextUrl.searchParams.get('endDate') ?? undefined;
        if ((startDate !== undefined || endDate !== undefined) &&
            (!startDate || !endDate || !isDate(startDate) || !isDate(endDate) || startDate > endDate)) {
            throw new ValidationError('Enter a valid date range.');
        }

        const range = { startDate, endDate };
        const [products, buyers] = await Promise.all([getProductReport(range), getBuyerReport(range)]);
        return NextResponse.json({ products, buyers }, {
            headers: { ...rateLimit.headers, 'Cache-Control': 'private, no-store' },
        });
    } catch (error) {
        return jsonErrorResponse(error);
    }
}
