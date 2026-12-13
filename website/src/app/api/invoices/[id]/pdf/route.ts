/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import PDFDocument from 'pdfkit';
import getPrisma from '@/lib/prisma';
import { jsonErrorResponse, NotFoundError, ValidationError } from '@/lib/errors';
import { checkApiRateLimit, requireApiAuth } from '@/lib/security';
import path from 'path';
import fs from 'fs';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
    const rateLimit = checkApiRateLimit(request, 'invoices:pdf');
    if (!rateLimit.allowed) {
        return rateLimit.response;
    }

    const auth = await requireApiAuth();
    if (!auth.ok) {
        return auth.response;
    }

    try {
        const { id } = await params;
        const cleanId = id?.trim();
        if (!cleanId || cleanId.length > 80 || !/^[a-zA-Z0-9_-]+$/.test(cleanId)) {
            throw new ValidationError('Invalid invoice ID.');
        }

        const prisma = getPrisma();
        const invoice = await prisma.invoice.findUnique({
            where: { id: cleanId },
            include: {
                items: { include: { product: true } },
                refunds: { select: { totalAmount: true, debtApplied: true } },
                user: { select: { name: true, username: true, phone: true, address: true } },
            },
        });

        if (!invoice) {
            throw new NotFoundError('Invoice not found.');
        }

        // Generate PDF
        const buffer = await new Promise<Buffer>((resolve, reject) => {
            const fontPath = path.join(process.cwd(), 'public', 'Amiri-Regular.ttf');
            const hasArabicFont = fs.existsSync(fontPath);

            const doc = new PDFDocument({
                margin: 50,
                size: 'A4',
                font: hasArabicFont ? fontPath : undefined,
            });
            const buffers: Buffer[] = [];

            doc.on('data', buffers.push.bind(buffers));
            doc.on('end', () => resolve(Buffer.concat(buffers)));
            doc.on('error', reject);

            // -- Content Generation --
            const logoPath = path.join(process.cwd(), 'public', 'zone-logo.png');
            let titleX = 50;
            if (fs.existsSync(logoPath)) {
                doc.image(logoPath, 50, 45, { width: 80 });
                titleX = 140;
            }

            const left = doc.page.margins.left;
            const right = doc.page.width - doc.page.margins.right;
            const bottom = () => doc.page.height - doc.page.margins.bottom;
            const font = hasArabicFont ? fontPath : 'Helvetica';
            const headingFont = hasArabicFont ? fontPath : 'Helvetica-Bold';
            const invoiceNumber = invoice.id.slice(0, 8).toUpperCase();
            const money = (value: Parameters<typeof Number>[0]) => Number(value).toFixed(2);
            const date = new Intl.DateTimeFormat('en-GB', {
                dateStyle: 'medium',
                timeStyle: 'short',
                timeZone: 'Africa/Cairo',
            }).format(new Date(invoice.date));

            doc.font(headingFont).fontSize(20).fillColor('#444444').text('ZONE', titleX, 57);
            doc.fillColor('#000000').text('INVOICE', left, 130);
            doc.font(font).fontSize(10)
                .text(`Invoice Number: ${invoiceNumber}`, left, 164)
                .text(`Date & Time: ${date} (Cairo)`, left, 182)
                .moveDown();

            function contact(title: string, name: string, phone?: string | null, address?: string | null, username?: string | null) {
                doc.font(headingFont).fontSize(12).text(title, left, doc.y);
                doc.font(font).fontSize(10).text([
                    `Name: ${name}`,
                    username && `Username: @${username}`,
                    phone && `Phone: ${phone}`,
                    address && `Address: ${address}`,
                ].filter(Boolean).join('    '), left, doc.y, { width: right - left });
                doc.moveDown();
            }

            contact('Salesperson (Recorded By)', invoice.user?.name || invoice.user?.username || 'N/A', invoice.user?.phone, invoice.user?.address, invoice.user?.username);
            contact('Buyer Information', invoice.customerName || 'Walk-in Customer', invoice.customerPhone, invoice.customerAddress);

            const itemWidth = right - left - 210;
            const columns = [
                { x: left, width: itemWidth, align: 'left' as const },
                { x: right - 210, width: 65, align: 'right' as const },
                { x: right - 145, width: 70, align: 'right' as const },
                { x: right - 75, width: 75, align: 'right' as const },
            ];
            const row = (cells: string[], y: number) => {
                cells.forEach((cell, index) => {
                    const { x, width, align } = columns[index];
                    doc.text(cell, x, y, { width, align });
                });
            };
            const separator = (y: number) => doc.moveTo(left, y).lineTo(right, y).strokeColor('#cbd5e1').stroke();
            const header = (y: number) => {
                doc.font(headingFont).fontSize(10);
                row([hasArabicFont ? 'Item / الصنف' : 'Item', 'Quantity', 'Unit Price', 'Total'], y);
                separator(y + 16);
                doc.font(font);
                return y + 24;
            };

            let y = header(doc.y + 14);
            for (const item of invoice.items) {
                const height = Math.max(18, doc.heightOfString(item.product.name, { width: itemWidth }) + 6);
                if (y + height > bottom()) {
                    doc.addPage();
                    doc.font(headingFont).fontSize(11).text(`Invoice ${invoiceNumber} (continued)`, left);
                    y = header(doc.y + 12);
                }
                row([item.product.name, String(item.quantity), money(item.unitPrice), money(item.subtotal)], y);
                y += height;
            }

            const totals: Array<[string, string]> = [
                ['Grand Total', money(invoice.totalAmount)],
                ['Amount Paid', money(invoice.amountPaid)],
                ['Previous Balance', money(invoice.previousBalance)],
                ['Invoice Due at Issue', money(Math.max(0, Number(invoice.totalAmount) - Number(invoice.amountPaid)))],
                ['Customer Balance at Issue', money(invoice.currentBalance)],
            ];
            if (invoice.refunds.length) {
                totals.push(['Returns', money(invoice.refunds.reduce((sum, r) => sum + Number(r.totalAmount), 0))]);
                if (invoice.refunds.every(r => r.debtApplied != null)) {
                    totals.push(['Debt Reduction', money(invoice.refunds.reduce((sum, r) => sum + Number(r.debtApplied), 0))]);
                }
            }
            if (y + 16 * totals.length + 16 > bottom()) {
                doc.addPage();
                doc.font(headingFont).fontSize(11).text(`Invoice ${invoiceNumber} (continued)`, left);
                y = doc.y + 12;
            }
            separator(y + 4);
            doc.font(headingFont).fontSize(10);
            for (const [label, amount] of totals) {
                y += 16;
                doc.text(label, right - 225, y, { width: 145, align: 'right' });
                doc.text(`EGP ${amount}`, right - 80, y, { width: 80, align: 'right' });
            }

            doc.end();
        });

        return new NextResponse(buffer as any, {
            headers: {
                ...rateLimit.headers,
                'Content-Type': 'application/pdf',
                'Content-Disposition': `inline; filename="invoice-${cleanId}.pdf"`,
                'Cache-Control': 'private, max-age=300',
            },
        });
    } catch (error) {
        return jsonErrorResponse(error);
    }
}
