/* global window */
import assert from 'node:assert/strict';
import { join } from 'node:path';
import * as fs from 'node:fs/promises';

// Disposable profiles only: this fills native extension storage to its quota.
export async function verifyNativeHistoryQuota(
  { ev, native, snapshot },
  output,
) {
  const before = await snapshot();
  const modelCalls = await ev(() => window.__modelBodies?.length || 0);
  const result = await native(`
    const key='fff-start:ai-history:v1';
    const filler='fff-e2e-native-quota-fill';
    const request=command=>api.runtime.sendMessage({type:'fff-ai-history',command});
    const read=await request({action:'read'});
    if(!read.data)throw Error('Cannot read fixture history');
    const baseline=read.data;
    const storedBaseline=(await api.storage.local.get(key))[key];
    const original=JSON.stringify(storedBaseline);
    const quota=api.storage.local.QUOTA_BYTES;
    if(!Number.isInteger(quota)||quota<1000000||quota>16777216)
      throw Error('Unexpected native quota');
    const used=await api.storage.local.getBytesInUse(null);
    const length=quota-used-filler.length-2-128;
    if(length<=0)throw Error('Insufficient fixture quota capacity');
    const now=Date.now();
    const session={id:crypto.randomUUID(),owner:crypto.randomUUID(),revision:0,
      title:'Q'.repeat(1000),createdAt:now,updatedAt:now,archived:false,entries:[]};
    const command={action:'put',epoch:baseline.epoch,session,create:true};
    try {
      await api.storage.local.set({[filler]:'x'.repeat(length)});
      const remaining=quota-await api.storage.local.getBytesInUse(null);
      if(remaining<0||remaining>256)throw Error('Fixture did not reach native quota boundary');
      const failed=await request(command);
      const preserved=JSON.stringify((await api.storage.local.get(key))[key])===original;
      await api.storage.local.remove(filler);
      const retried=await request(command);
      return {quota,remaining,rejected:typeof failed.error==='string'&&!failed.data,
        message:failed.error,preserved,retried:!!retried.data,
        savedCount:retried.data?.sessions.filter(s=>s.id===session.id).length};
    } finally {
      await api.storage.local.remove(filler);
      await api.storage.local.set({[key]:storedBaseline});
      if(JSON.stringify((await api.storage.local.get(key))[key])!==original)
        throw Error('Fixture history was not restored');
    }
  `);
  assert.equal(result.rejected, true);
  assert.match(result.message, /无法保存或读取本地历史/);
  assert.equal(result.preserved, true);
  assert.equal(result.retried, true);
  assert.equal(result.savedCount, 1);
  assert.equal(await snapshot(), before);
  assert.equal(await ev(() => window.__modelBodies?.length || 0), modelCalls);
  await fs.writeFile(
    join(output, 'history-native-quota.json'),
    JSON.stringify(result, null, 2),
  );
}
