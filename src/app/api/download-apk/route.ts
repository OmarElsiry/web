import { NextResponse } from 'next/server';
import { promises as fs } from 'node:fs';
import path from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const APK_FILENAME = 'zone-erp-debug.apk';

async function resolveApkPath(): Promise<string | null> {
  const candidates = [
    path.join(process.cwd(), 'public', APK_FILENAME),
    path.join(process.cwd(), 'website', 'public', APK_FILENAME),
    path.join(process.cwd(), '..', 'mobile', 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
    path.join(process.cwd(), 'mobile', 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  ];

  for (const candidate of candidates) {
    try {
      const stat = await fs.stat(candidate);
      if (stat.isFile() && stat.size > 0) {
        return candidate;
      }
    } catch {
      // Try next candidate path
    }
  }
  return null;
}

export async function HEAD() {
  const apkPath = await resolveApkPath();
  if (!apkPath) {
    return NextResponse.json({ error: 'APK file not found' }, { status: 404 });
  }

  const stat = await fs.stat(apkPath);
  return new NextResponse(null, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': `attachment; filename="${APK_FILENAME}"`,
      'Content-Length': String(stat.size),
      'Cache-Control': 'no-store',
    },
  });
}

export async function GET() {
  const apkPath = await resolveApkPath();
  if (!apkPath) {
    return NextResponse.json({ error: 'APK file not found' }, { status: 404 });
  }

  const buffer = await fs.readFile(apkPath);
  return new NextResponse(buffer, {
    status: 200,
    headers: {
      'Content-Type': 'application/vnd.android.package-archive',
      'Content-Disposition': `attachment; filename="${APK_FILENAME}"`,
      'Content-Length': String(buffer.byteLength),
      'Cache-Control': 'no-store',
    },
  });
}
