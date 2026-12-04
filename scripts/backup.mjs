import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { pipeline } from 'stream/promises';
import { PrismaClient } from '@prisma/client';

// Read settings such as BACKUP_RETENTION_DAYS from .env (existing variables win).
try { process.loadEnvFile('.env'); } catch {}

const prisma = new PrismaClient();
const BACKUP_DIR = process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : path.join(process.cwd(), 'backups');
const RETENTION_DAYS = Number(process.env.BACKUP_RETENTION_DAYS || 90);
const RECORD_BACKUP_RUN = process.env.BACKUP_SKIP_RUN_RECORD !== '1';

function localDateKey(d) {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function gzipFile(srcPath) {
  const dstPath = srcPath + '.gz';
  const gzip = zlib.createGzip();
  await pipeline(fs.createReadStream(srcPath), gzip, fs.createWriteStream(dstPath));
  return dstPath;
}

async function main(){
  const now = new Date();
  const start = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const end = new Date(start); end.setDate(end.getDate()+1);
  const backupDate = localDateKey(start);

  console.log(`[backup] ${new Date().toISOString()} — Starting backup for ${backupDate}...`);

  try{
    // ensure backups dir
    fs.mkdirSync(BACKUP_DIR, { recursive: true });

    // export today's sales with their items
    console.log(`[backup] ${new Date().toISOString()} — Exporting today's sales...`);
    const sales = await prisma.sale.findMany({
      where: { sale_date: { gte: start, lt: end } },
      include: { items: true },
    });

    const salesPath = path.join(BACKUP_DIR, `sales-${backupDate}.json`);
    fs.writeFileSync(salesPath, JSON.stringify({ generatedAt: new Date(), count: sales.length, sales }, null, 2));
    console.log(`[backup] ${new Date().toISOString()} — Exported ${sales.length} sale(s) → ${path.relative(process.cwd(), salesPath)}`);

    // Snapshot the database with SQLite's own VACUUM INTO. Unlike copying dev.db, this
    // always includes the newest sales (in WAL mode they may still be in dev.db-wal)
    // and is safe while the POS is running.
    console.log(`[backup] ${new Date().toISOString()} — Saving database snapshot...`);
    const dbDst = path.join(BACKUP_DIR, `dev-${backupDate}.sqlite`);
    for (const old of [dbDst, dbDst + '.gz']) {
      try { fs.unlinkSync(old); } catch {} // replace today's earlier backup
    }
    await prisma.$executeRawUnsafe(`VACUUM INTO '${dbDst.replace(/'/g, "''")}'`);
    console.log(`[backup] ${new Date().toISOString()} — Saved database → ${path.relative(process.cwd(), dbDst)}`);

    try{
      const gz = await gzipFile(dbDst);
      console.log(`[backup] ${new Date().toISOString()} — Compressed → ${path.relative(process.cwd(), gz)}`);
      try { fs.unlinkSync(dbDst); } catch {}
    }catch(e){ console.warn('[backup] compression failed:', e.message); }

    // gzip the sales JSON
    try{
      const gzSales = await gzipFile(salesPath);
      console.log(`[backup] ${new Date().toISOString()} — Compressed → ${path.relative(process.cwd(), gzSales)}`);
      try { fs.unlinkSync(salesPath); } catch {}
    }catch(e){ console.warn('[backup] sales compression failed:', e.message); }

    // retention: delete files older than retention window
    try{
      const cutoff = Date.now() - RETENTION_DAYS * 24*60*60*1000;
      for (const f of fs.readdirSync(BACKUP_DIR)){
        const p = path.join(BACKUP_DIR, f);
        try{
          const stat = fs.statSync(p);
          if (stat.mtimeMs < cutoff){ fs.unlinkSync(p); console.log(`[backup] deleted old backup ${f}`); }
        }catch(err){ /* ignore individual errors */ }
      }
    }catch(err){ console.warn('[backup] retention cleanup failed:', err.message); }

    console.log(`[backup] ${new Date().toISOString()} — ✓ Backup complete.`);
    if (RECORD_BACKUP_RUN) {
      await prisma.backupRun.create({
        data: {
          status: 'COMPLETED',
          started_at: now,
          finished_at: new Date(),
          backup_dir: BACKUP_DIR,
          message: `Scheduled/script backup completed for ${backupDate}. Exported ${sales.length} sale(s).`,
        },
      });
    }

    await prisma.$disconnect();
    process.exit(0);
  }catch(err){
    console.error('[backup] Error:', err);
    if (RECORD_BACKUP_RUN) {
      try {
        await prisma.backupRun.create({
          data: {
            status: 'FAILED',
            started_at: now,
            finished_at: new Date(),
            backup_dir: BACKUP_DIR,
            message: String(err?.stack || err?.message || err).slice(-4000),
          },
        });
      } catch {}
    }

    try{ await prisma.$disconnect(); }catch{}
    process.exit(1);
  }
}

main();

