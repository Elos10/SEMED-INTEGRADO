import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
test('each verified production migration has its canonical repository file',()=>{
 const snapshot=JSON.parse(readFileSync(new URL('../supabase/remote-history-20261203.json',import.meta.url),'utf8'));
 const names=new Set(readdirSync(new URL('../supabase/migrations/',import.meta.url)));
 for(const row of snapshot.migrations)assert.ok(names.has(`${row.version}_${row.name}.sql`),`Missing production migration ${row.version}`);
});
