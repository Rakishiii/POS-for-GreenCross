import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function run(){
  console.log('[migrate-generic-names] Starting migration helper...');
  const meds = await prisma.medicine.findMany();
  let updated = 0;
  for(const m of meds){
    const hasArray = m.generic_names && typeof m.generic_names !== 'string';
    if (!m.generic_names && m.generic_name){
      const arr = [m.generic_name];
      await prisma.medicine.update({ where: { id: m.id }, data: { generic_names: JSON.stringify(arr) } });
      updated++;
    } else if (m.generic_names && typeof m.generic_names === 'string'){
      // ensure valid JSON
      try{ JSON.parse(m.generic_names); }catch(e){
        // if it's a comma-separated string, convert
        const arr = m.generic_names.split(',').map(s=>s.trim()).filter(Boolean);
        await prisma.medicine.update({ where: { id: m.id }, data: { generic_names: JSON.stringify(arr) } });
        updated++;
      }
    }
  }
  console.log('[migrate-generic-names] Updated', updated, 'records.');
  await prisma.$disconnect();
}

run().catch(async (e)=>{ console.error(e); try{ await prisma.$disconnect(); }catch{}; process.exit(1);} ).then(()=>process.exit(0));
