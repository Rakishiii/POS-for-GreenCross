import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { pipeline } from 'stream/promises';
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();
const BACKUP_DIR = process.env.BACKUP_DIR ? path.resolve(process.env.BACKUP_DIR) : path.join(process.cwd(), 'backups');
const RETENTION_DAYS = Number(process.env.BACKUP_RETENTION_DAYS || 21);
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

    // export today's sales (try common datetime fields then fallback)
    console.log(`[backup] ${new Date().toISOString()} — Exporting today's sales...`);
    let sales = [];
    try{
      // try the schema's `sale_date` (common in this project)
      sales = await prisma.sale.findMany({ where: { sale_date: { gte: start, lt: end } } });
    }catch(e1){
      try{
        // fallback to `createdAt` if available
        sales = await prisma.sale.findMany({ where: { createdAt: { gte: start, lt: end } } });
      }catch(e2){
        try{
          // model name might differ (e.g. Transaction) — try that model by sale_date then createdAt
          sales = await prisma.transaction.findMany({ where: { sale_date: { gte: start, lt: end } } });
        }catch(e3){
          try{
            sales = await prisma.transaction.findMany({ where: { createdAt: { gte: start, lt: end } } });
          }catch(e4){
            // last-resort: fetch all sales and filter in JS by any date-like field
            console.warn('[backup] field-based query failed, fetching all sales and filtering in JS');
            const all = await prisma.sale.findMany();
            sales = all.filter(s => {
              const d = s.sale_date ?? s.createdAt ?? s.saleDate ?? s.date ?? s.sale_time ?? s.timestamp;
              if (!d) return false;
              const t = new Date(d);
              return t >= start && t < end;
            });
          }
        }
      }
    }

    const salesPath = path.join(BACKUP_DIR, `sales-${backupDate}.json`);
    fs.writeFileSync(salesPath, JSON.stringify({ generatedAt: new Date(), count: sales.length, sales }, null, 2));
    console.log(`[backup] ${new Date().toISOString()} — Exported ${sales.length} sale(s) → ${path.relative(process.cwd(), salesPath)}`);

    // copy sqlite DB if exists
    const dbSrc = path.join(process.cwd(), 'prisma', 'dev.db');
    if (fs.existsSync(dbSrc)){
      console.log(`[backup] ${new Date().toISOString()} — Copying database...`);
      const dbDst = path.join(BACKUP_DIR, `dev-${backupDate}.sqlite`);
      fs.copyFileSync(dbSrc, dbDst);
      console.log(`[backup] ${new Date().toISOString()} — Copied database → ${path.relative(process.cwd(), dbDst)}`);

      // gzip the DB copy
      try{
        const gz = await gzipFile(dbDst);
        console.log(`[backup] ${new Date().toISOString()} — Compressed → ${path.relative(process.cwd(), gz)}`);
        // optionally remove the uncompressed copy to save space
        try { fs.unlinkSync(dbDst); } catch {} // ignore
      }catch(e){ console.warn('[backup] compression failed:', e.message); }
    } else {
      console.warn('[backup] prisma/dev.db not found — skipping DB copy');
    }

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

