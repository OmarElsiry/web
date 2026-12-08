import { NextResponse } from 'next/server';
import { promises as fs } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';
import { CURRENT_ANDROID_RELEASE } from '@/lib/app-version';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const APK_FILENAME = 'zone-erp-debug.apk';

interface CachedApkStats {
  filePath: string;
  size: number;
  mtimeMs: number;
  sha256: string;
}

let cachedStats: CachedApkStats | null = null;

async function resolveApkMetadata(): Promise<{ size: number; sha256: string | null }> {
  const candidates = [
    path.join(process.cwd(), 'public', APK_FILENAME),
    path.join(process.cwd(), 'website', 'public', APK_FILENAME),
    path.join(process.cwd(), '..', 'mobile', 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
    path.join(process.cwd(), 'mobile', 'android', 'app', 'build', 'outputs', 'apk', 'debug', 'app-debug.apk'),
  ];

  for (const candidate of candidates) {
    try {
      const stat = await fs.stat(candidate);
      if (!stat.isFile() || stat.size <= 0) continue;

      if (
        cachedStats &&
        cachedStats.filePath === candidate &&
        cachedStats.size === stat.size &&
        cachedStats.mtimeMs === stat.mtimeMs
      ) {
        return { size: cachedStats.size, sha256: cachedStats.sha256 };
      }

      const buffer = await fs.readFile(candidate);
      const sha256 = createHash('sha256').update(buffer).digest('hex');
      cachedStats = {
        filePath: candidate,
        size: stat.size,
        mtimeMs: stat.mtimeMs,
        sha256,
      };
      return { size: stat.size, sha256 };
    } catch {
      // Try next candidate
    }
  }

  return { size: 0, sha256: null };
}

export async function GET() {
  const { size, sha256 } = await resolveApkMetadata();

  return NextResponse.json(
    {
      ...CURRENT_ANDROID_RELEASE,
      fileSize: size,
      sha256,
    },
    {
      status: 200,
      headers: {
        'Cache-Control': 'no-store, max-age=0',
      },
    },
  );
}
