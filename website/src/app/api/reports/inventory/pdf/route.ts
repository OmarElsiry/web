/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextRequest, NextResponse } from 'next/server';
import PDFDocument from 'pdfkit';
import getPrisma from '@/lib/prisma';
import { canViewInventoryReport } from '@/lib/permissions';
import { AuthorizationError, jsonErrorResponse } from '@/lib/errors';
import { checkApiRateLimit, requireApiAuth } from '@/lib/security';
import path from 'path';
import fs from 'fs';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
    const rateLimit = checkApiRateLimit(request, 'reports:inventory:pdf');
    if (!rateLimit.allowed) {
        return rateLimit.response;
    }

    const auth = await requireApiAuth();
    if (!auth.ok) {
        return auth.response;
    }

    try {
        const prisma = getPrisma();
        const actor = await prisma.user.findUnique({
            where: { id: auth.userId },
            select: { role: true, permissions: true },
        });
        if (!canViewInventoryReport(actor)) throw new AuthorizationError();


        // Fetch all products with categories and inventory locations
        const products = await prisma.product.findMany({
            where: { archivedAt: null },
            include: {
                category: true,
                inventoryItems: {
                    include: {
                        location: true
                    }
                }
            },
            orderBy: {
                name: 'asc'
            }
        });

const PDF_COLS = {
    product: 40,
    sku: 155,
    cost: 255,
    sell: 315,
    stock: 375,
    totalCost: 425,
    totalSell: 495,
    tableTop: 130,
};

function ensurePdfPageSpace(doc: PDFKit.PDFDocument, y: number, limit: number, hasArabicFont: boolean): number {
    if (y <= limit) return y;
    doc.addPage();
    if (hasArabicFont) doc.font('ArabicFont');
    return 50;
}

function drawPdfHeader(doc: PDFKit.PDFDocument) {
    doc.fillColor('#1A365D')
       .fontSize(22)
       .text('Inventory & Valuation Report', { align: 'center' })
       .fontSize(9)
       .fillColor('#718096')
       .text(`Generated: ${new Date().toLocaleString()}`, { align: 'center' })
       .moveDown(1.5);

    const { product, sku, cost, sell, stock, totalCost, totalSell, tableTop } = PDF_COLS;
    doc.rect(40, tableTop - 5, 515, 22).fill('#F7FAFC');
    doc.fontSize(9).fillColor('#4A5568');
    doc.text('Product Name / الصنف', product, tableTop, { width: 110, height: 15, lineBreak: false });
    doc.text('SKU', sku, tableTop, { width: 95, height: 15, lineBreak: false });
    doc.text('Cost', cost, tableTop, { align: 'right', width: 55 });
    doc.text('Sell Price', sell, tableTop, { align: 'right', width: 55 });
    doc.text('Stock', stock, tableTop, { align: 'right', width: 45 });
    doc.text('Val (Cost)', totalCost, tableTop, { align: 'right', width: 65 });
    doc.text('Val (Sell)', totalSell, tableTop, { align: 'right', width: 60 });
    doc.moveTo(40, tableTop + 18).lineTo(555, tableTop + 18).strokeColor('#E2E8F0').lineWidth(1).stroke();
}

function drawPdfProductBlock(
    doc: PDFKit.PDFDocument,
    p: any,
    startY: number,
    hasArabicFont: boolean
): { nextY: number; stock: number; costVal: number; sellVal: number } {
    let y = ensurePdfPageSpace(doc, startY, 750, hasArabicFont);
    const totalStock = p.inventoryItems.reduce((acc: number, curr: any) => acc + curr.quantity, 0);
    const cost = Number(p.costPrice);
    const sell = Number(p.baseSellingPrice);
    const itemTotalCostVal = totalStock * cost;
    const itemTotalSellVal = totalStock * sell;

    doc.text(p.name, PDF_COLS.product, y, { width: 110, height: 14, lineBreak: false });
    doc.text(p.sku, PDF_COLS.sku, y, { width: 95, height: 14, lineBreak: false });
    doc.text(cost.toFixed(2), PDF_COLS.cost, y, { align: 'right', width: 55 });
    doc.text(sell.toFixed(2), PDF_COLS.sell, y, { align: 'right', width: 55 });
    doc.text(totalStock.toString(), PDF_COLS.stock, y, { align: 'right', width: 45 });
    doc.text(itemTotalCostVal.toFixed(2), PDF_COLS.totalCost, y, { align: 'right', width: 65 });
    doc.text(itemTotalSellVal.toFixed(2), PDF_COLS.totalSell, y, { align: 'right', width: 60 });
    y += 18;

    if (p.inventoryItems.length > 1) {
        for (const item of p.inventoryItems) {
            y = ensurePdfPageSpace(doc, y, 750, hasArabicFont);
            doc.fillColor('#A0AEC0').fontSize(7.5);
            doc.text(`  • ${item.location.name}: ${item.quantity}`, PDF_COLS.product + 8, y);
            y += 13;
        }
        doc.fillColor('#2D3748').fontSize(8.5);
        y += 3;
    }

    return { nextY: y, stock: totalStock, costVal: itemTotalCostVal, sellVal: itemTotalSellVal };
}

function buildInventoryPdfBuffer(products: any[]): Promise<Buffer> {
    return new Promise<Buffer>((resolve, reject) => {
        const doc = new PDFDocument({ margin: 40, size: 'A4' });
        const buffers: Buffer[] = [];

        doc.on('data', buffers.push.bind(buffers));
        doc.on('end', () => resolve(Buffer.concat(buffers)));
        doc.on('error', reject);

        const fontPath = path.join(process.cwd(), 'public', 'Amiri-Regular.ttf');
        const hasArabicFont = fs.existsSync(fontPath);
        if (hasArabicFont) {
            doc.registerFont('ArabicFont', fontPath);
            doc.font('ArabicFont');
        }

        drawPdfHeader(doc);

        let y = PDF_COLS.tableTop + 25;
        let grandTotalStock = 0;
        let grandTotalCostVal = 0;
        let grandTotalSellVal = 0;

        doc.fontSize(8.5).fillColor('#2D3748');
        for (const product of products) {
            const res = drawPdfProductBlock(doc, product, y, hasArabicFont);
            y = res.nextY;
            grandTotalStock += res.stock;
            grandTotalCostVal += res.costVal;
            grandTotalSellVal += res.sellVal;
        }

        doc.moveTo(40, y + 5).lineTo(555, y + 5).strokeColor('#CBD5E0').lineWidth(1.5).stroke();
        y = ensurePdfPageSpace(doc, y + 15, 720, hasArabicFont);

        doc.rect(40, y, 515, 65).fill('#EDF2F7');
        doc.fillColor('#1A365D').fontSize(10);
        const summaryY = y + 10;
        doc.text('REPORT SUMMARY / ملخص التقرير', 55, summaryY);
        doc.fontSize(9).fillColor('#2D3748');
        doc.text(`Total Unique Items: ${products.length}`, 55, summaryY + 20);
        doc.text(`Total Stock Quantity: ${grandTotalStock.toLocaleString()}`, 55, summaryY + 35);
        doc.text(`Total Cost Valuation: EGP ${grandTotalCostVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, 300, summaryY + 20, { align: 'right', width: 240 });
        doc.text(`Total Retail Valuation: EGP ${grandTotalSellVal.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, 300, summaryY + 35, { align: 'right', width: 240 });
        doc.fontSize(8).fillColor('#A0AEC0').text('Zone Inventory Management System', 40, 800, { align: 'center' });
        doc.end();
    });
}

        // Generate PDF
        const buffer = await buildInventoryPdfBuffer(products);

        return new NextResponse(buffer as any, {
            headers: {
                ...rateLimit.headers,
                'Content-Type': 'application/pdf',
                'Content-Disposition': `attachment; filename="inventory-valuation-${new Date().toISOString().split('T')[0]}.pdf"`,
                'Cache-Control': 'private, no-store, max-age=0'
            },
        });

    } catch (error) {
        return jsonErrorResponse(error);
    }
}
