import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {stripTypeScriptTypes} from 'node:module';

// Execute the production service with only its Cloudflare environment import replaced.
// No external network, provider keys, or production database.
const original=await readFile(new URL('../cloudflare/service.ts',import.meta.url),'utf8');
const source=original.replace("import { env } from 'cloudflare:workers';","const env=globalThis.__jomakuTestEnv;");
globalThis.__jomakuTestEnv={};
const service=await import('data:text/javascript;base64,'+Buffer.from(stripTypeScriptTypes(source)).toString('base64'));
const env=globalThis.__jomakuTestEnv;
const origin='https://masato-nasu.github.io';
const valid={v:1,iv:'A'.repeat(16),ciphertext:'A'.repeat(24)};
const req=(body=JSON.stringify(valid),headers={})=>new Request('https://masato-jomaku.pages.dev/api/shares',{method:'POST',headers:{Origin:origin,'Content-Type':'application/json',...headers},body,...(typeof body==='string'?{}:{duplex:'half'})});
function fixture({count=1,cleanupError=false,storageError=false}={}){
 const calls=[];
 env.DB={prepare(sql){
  return {bind(...args){calls.push({sql,args});return this},async first(){return count===null?null:{count}},async run(){if(storageError)throw Error('private fixture detail');return {success:true}}};
 },async batch(){if(cleanupError)throw Error('private fixture detail');return []}};
 return calls;
}
test('rejects disguised media type, untrusted origin, invalid UTF-8 and oversized input before storage',async()=>{
 const calls=fixture();
 for(const [request,status] of [
  [req(undefined,{'Content-Type':'text/plain; application/json'}),415],
  [req(undefined,{Origin:'https://untrusted.invalid'}),403],
  [req(new Uint8Array([0xff])),400],
  [req('x'.repeat(500001)),413],
  [req(undefined,{'Content-Length':'500001'}),413],
  [req(new ReadableStream({start(c){c.enqueue(new Uint8Array(300000));c.enqueue(new Uint8Array(200001));c.close()}})),413]
 ])assert.equal((await service.create(request)).status,status);
 assert.equal(calls.length,0);
});
test('encrypted link creation still works for browser and downloaded local HTML',async()=>{
 for(const o of [origin,'https://masato-jomaku.pages.dev','https://jomaku.masato-lab.com','null']){
  const calls=fixture();
  const response=await service.create(req(undefined,{Origin:o,'Content-Type':'application/json; charset=utf-8'}));
  assert.equal(response.status,201);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),o);
  assert.equal(response.headers.get('Cache-Control'),'no-store');
  assert.match((await response.json()).id,/^[A-Za-z0-9_-]{24}$/);
  assert.equal(calls.filter(c=>c.sql.startsWith('INSERT INTO shares')).length,1);
 }
});
test('rate limiter fails closed when database result is missing or invalid',async()=>{
 for(const count of [null,0,-1,1.5,NaN,31]){
  const calls=fixture({count});
  assert.equal((await service.create(req())).status,count===31?429:503);
  assert.equal(calls.filter(c=>c.sql.startsWith('INSERT INTO shares')).length,0);
 }
});
test('successful insertion returns the share even if expired-record cleanup fails',async()=>{
 const calls=fixture({cleanupError:true});
 const response=await service.create(req());
 assert.equal(response.status,201);
 assert.match((await response.json()).id,/^[A-Za-z0-9_-]{24}$/);
 assert.equal(calls.filter(c=>c.sql.startsWith('INSERT INTO shares')).length,1);
});
test('storage failures do not expose private error details',async()=>{
 fixture({storageError:true});
 const response=await service.create(req());
 assert.equal(response.status,503);
 assert.doesNotMatch(await response.text(),/private fixture detail/);
});

test('custom-domain preflight allows exact origin but not arbitrary subdomains',()=>{
 for(const o of ['https://jomaku.masato-lab.com','https://masato-jomaku.pages.dev','https://untrusted.masato-lab.com']) {
  const response=service.options(new Request('https://jomaku.masato-lab.com/api/shares',{method:'OPTIONS',headers:{Origin:o}}));
  assert.equal(response.status,204);
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),o==='https://untrusted.masato-lab.com'?'https://masato-jomaku.pages.dev':o);
 }
});
