import test from 'node:test';
import assert from 'node:assert/strict';
import {PGlite} from '@electric-sql/pglite';
import {hasPreparedSchema,markPreparedSchema,preparedSchemaVersion} from '../src/db/prepared-schema.ts';
const env:any={NODE_ENV:'production',DATABASE_PROVIDER:'supabase',DEPLOY_COMMIT:'a'.repeat(40),DATABASE_TARGET_FINGERPRINT:'owned-target'};
test('startup skips DDL only for matching schema and target; pending/development/old/missing markers never skip',async()=>{
 let calls=0;const good={query:async()=>{calls++;return {rows:[{schema_version:preparedSchemaVersion,target_fingerprint:'owned-target'}]};}};
 assert.equal(await hasPreparedSchema(good,env),true);
 for(const overrides of [{NODE_ENV:'development'},{DEPLOY_COMMIT:'pending'},{DATABASE_TARGET_FINGERPRINT:''}])assert.equal(await hasPreparedSchema(good,{...env,...overrides}),false);
 assert.equal(calls,1);
 assert.equal(await hasPreparedSchema({query:async()=>({rows:[{schema_version:'old',target_fingerprint:'owned-target'}]})},env),false);
 assert.equal(await hasPreparedSchema({query:async()=>({rows:[{schema_version:preparedSchemaVersion,target_fingerprint:'other'}]})},env),false);
 assert.equal(await hasPreparedSchema({query:async()=>{throw new Error('missing column');}},env),false);
});
test('schema preparation marker updates only the completed selected target and is repeatable',async()=>{
 const db=new PGlite();const client:any={query:(s:string,v:any[])=>db.query(s,v)};
 try{
  await db.exec("CREATE TABLE greetsync_deployment_migrations(id text, schema_version text,target_fingerprint text); INSERT INTO greetsync_deployment_migrations VALUES('railway_to_supabase',NULL,'owned-target')");
  await markPreparedSchema(client,env);assert.equal(await hasPreparedSchema(client,env),true);
  await markPreparedSchema(client,env);assert.equal((await db.query('SELECT * FROM greetsync_deployment_migrations')).rows.length,1);
  await assert.rejects(markPreparedSchema(client,{...env,DATABASE_TARGET_FINGERPRINT:'other'}),/Completed migration marker/);
 }finally{await db.close();}
});

test('a successful authenticated database read clears a stale offline flag for subsequent data routes',async()=>{
 const database=await import('../src/db/index.ts');
 const {requireAuth}=await import('../src/middleware/auth.ts');
 const {createAccessToken}=await import('../src/lib/password-auth.ts');
 const originalQuery=database.pool.query,originalSelect=database.db.select;
 try{
  (database.pool as any).query=async()=>{throw new Error('fixture idle socket failure');};
  assert.equal(await database.checkDatabaseConnection(),false);
  (database.db as any).select=()=>({from:()=>({where:()=>({limit:async()=>[{isActive:true,status:'ACTIVE'}]})})});
  const token=createAccessToken({id:7,uid:'fixture',phone:'+919876543210',email:'fixture@example.com',name:'Fixture',role:'business_user'});
  let proceeded=false;
  const response:any={status:()=>{throw new Error('Unexpected auth rejection');}};
  await requireAuth({headers:{authorization:'Bearer '+token},path:'/api/contacts',method:'GET'} as any,response,()=>{proceeded=true;});
  assert.equal(proceeded,true);assert.equal(database.isDatabaseConnected,true);
 }finally{database.pool.query=originalQuery;(database.db as any).select=originalSelect;}
});
