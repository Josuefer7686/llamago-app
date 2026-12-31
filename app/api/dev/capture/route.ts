import { NextResponse } from 'next/server';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';

const execFileAsync = promisify(execFile);
const CAPTURES_DIR = path.join(process.cwd(), '.dev-captures');
const PNG_MAGIC = Buffer.from([0x89, 0x50, 0x4e, 0x47]);

async function tryAdbScreencap(): Promise<Buffer | null> {
  try {
    const { stdout } = await execFileAsync('adb', ['exec-out', 'screencap', '-p'], {
      encoding: 'buffer',
      maxBuffer: 25 * 1024 * 1024,
      timeout: 4500,
    });
    if (Buffer.isBuffer(stdout) && stdout.length > 100 && stdout.subarray(0, 4).equals(PNG_MAGIC)) {
      return stdout;
    }
    return null;
  } catch {
    return null;
  }
}

async function pruneOldCaptures(maxFiles = 30) {
  try {
    const files = await fs.readdir(CAPTURES_DIR);
    const pngs = files
      .filter((f) => f.startsWith('capture-') && f.endsWith('.png'))
      .sort();
    if (pngs.length <= maxFiles) return;
    const toDelete = pngs.slice(0, pngs.length - maxFiles);
    await Promise.all(
      toDelete.flatMap((png) => [
        fs.unlink(path.join(CAPTURES_DIR, png)).catch(() => {}),
        fs.unlink(path.join(CAPTURES_DIR, png.replace(/\.png$/, '.json'))).catch(() => {}),
      ])
    );
  } catch {
    // ignore cleanup errors
  }
}

export async function GET() {
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }
  try {
    const raw = await fs.readFile(path.join(CAPTURES_DIR, 'latest.json'), 'utf8');
    return NextResponse.json({ ok: true, latest: JSON.parse(raw) });
  } catch {
    return NextResponse.json({ ok: true, latest: null });
  }
}

export async function POST(request: Request) {
  if (process.env.NODE_ENV !== 'development') {
    return NextResponse.json({ error: 'Not found' }, { status: 404 });
  }

  try {
    const body = (await request.json()) as {
      imageDataUrl?: string;
      preferAdb?: boolean;
      note?: string;
      meta?: Record<string, unknown>;
      logs?: unknown[];
    };

    let pngBuffer: Buffer | null = null;
    let source: 'adb' | 'dom' = 'dom';

    if (body.preferAdb && !body.imageDataUrl) {
      pngBuffer = await tryAdbScreencap();
      if (pngBuffer) {
        source = 'adb';
      } else {
        return NextResponse.json({ ok: false, needsDomFallback: true }, { status: 200 });
      }
    }

    if (!pngBuffer && body.imageDataUrl) {
      const match = /^data:image\/(?:png|jpeg|webp);base64,(.+)$/.exec(body.imageDataUrl);
      if (!match) {
        return NextResponse.json({ ok: false, error: 'Imagen inválida' }, { status: 400 });
      }
      pngBuffer = Buffer.from(match[1], 'base64');
      source = 'dom';
    }

    if (!pngBuffer) {
      return NextResponse.json({ ok: false, error: 'No se recibió imagen' }, { status: 400 });
    }

    await fs.mkdir(CAPTURES_DIR, { recursive: true });

    const now = new Date();
    const stamp = now
      .toISOString()
      .replace(/[-:]/g, '')
      .replace('T', '-')
      .slice(0, 15);
    const id = `capture-${stamp}`;
    const pngPath = path.join(CAPTURES_DIR, `${id}.png`);
    const jsonPath = path.join(CAPTURES_DIR, `${id}.json`);
    const latestPng = path.join(CAPTURES_DIR, 'latest.png');
    const latestJson = path.join(CAPTURES_DIR, 'latest.json');

    const payload = {
      id,
      savedAt: now.toISOString(),
      source,
      note: (body.note || '').trim() || null,
      meta: body.meta || {},
      logs: Array.isArray(body.logs) ? body.logs : [],
      imagePath: pngPath,
      latestPath: latestPng,
    };

    await Promise.all([
      fs.writeFile(pngPath, pngBuffer),
      fs.writeFile(latestPng, pngBuffer),
      fs.writeFile(jsonPath, JSON.stringify(payload, null, 2), 'utf8'),
      fs.writeFile(latestJson, JSON.stringify(payload, null, 2), 'utf8'),
    ]);

    void pruneOldCaptures(30);

    return NextResponse.json({
      ok: true,
      id,
      source,
      savedAt: payload.savedAt,
      path: '.dev-captures/latest.png',
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: err instanceof Error ? err.message : 'Error guardando captura' },
      { status: 500 }
    );
  }
}
