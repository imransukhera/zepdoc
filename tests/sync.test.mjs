import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveProjectImports } from './typescript-resolution.mjs';
resolveProjectImports();

const { FieldSync } = await import('../src/app/features/fields/sync.ts');
const { ApiError } = await import('../src/app/core/api-error.ts');
const field = { type:'TEXT', recipientId:'recipient', x:.1, y:.2, width:.2, height:.1, pageNumber:1 };
const create = { operation:'CREATE', clientId:'queued-field', field };
const canonical = { ...field, id:'queued-field' };

test('uncertain writes repeat the original operations, version and key, then flush newer edits', async () => {
  const sent=[];
  let fail;
  const uncertain=new Promise((_,reject)=>{fail=reject;});
  const sync=new FieldSync(async(version,operations,key)=>{
    sent.push({version,operations,key});
    if(sent.length===1)return uncertain;
    if(sent.length===2)return {fields:[canonical],structuralVersion:12};
    return {fields:[operations[0].field],structuralVersion:13};
  },()=>`key-${sent.length+1}`);
  sync.reset([],11);
  sync.enqueue(create);
  const flush=sync.flush();
  const result=assert.rejects(flush,/timed out/);
  sync.enqueue({operation:'UPDATE',field:{...canonical,x:.35}});
  fail(new ApiError('The request timed out.'));
  await result;
  assert.equal(sync.fields()[0].x,.35);
  await sync.flush();
  assert.deepEqual(sent[0],sent[1]);
  assert.equal(sent[2].version,12);
  assert.equal(sent[2].operations[0].field.id,create.clientId);
  assert.equal(sync.pending(),false);
  assert.equal(sync.fields()[0].x,.35);
  sync.destroy();
});

test('a structural conflict retains local geometry and prevents unsafe retry', async () => {
  let calls=0;
  const sync=new FieldSync(async()=>{calls++;throw new ApiError('Stale',409,'CONFLICT');});
  sync.reset([],2);
  sync.enqueue(create);
  await assert.rejects(sync.flush(),/Stale/);
  await assert.rejects(sync.flush(),/changed elsewhere/);
  assert.equal(calls,1);
  assert.equal(sync.conflict(),true);
  assert.equal(sync.pending(),true);
  assert.equal(sync.fields()[0].id,create.clientId);
  sync.destroy();
});

test('a definitive validation rejection allows correction of the queued create', async () => {
  let calls=0;
  const sync=new FieldSync(async(_version,operations)=>{
    if(++calls===1)throw new ApiError('Invalid label',422,'BAD_USER_INPUT');
    assert.deepEqual(operations,[{...create,field:{...field,label:'corrected'}}]);
    return {fields:[{...canonical,label:'corrected'}],structuralVersion:3};
  });
  sync.reset([],2);
  sync.enqueue(create);
  await assert.rejects(sync.flush(),/Invalid label/);
  sync.enqueue({operation:'UPDATE',field:{...canonical,label:'corrected'}});
  await sync.flush();
  assert.equal(sync.pending(),false);
  sync.destroy();
});

test('server field metadata is removed before later field updates are queued', async () => {
  let calls=0;
  const sync=new FieldSync(async(_version,operations)=>{
    calls++;
    if(calls===1){
      return {
        fields:[{
          ...canonical,
          envelopeId:'envelope',
          documentId:'document',
          createdAt:'2026-01-01',
          updatedAt:'2026-01-02',
        }],
        structuralVersion:3,
      };
    }
    assert.equal(Object.hasOwn(operations[0].field,'envelopeId'),false);
    assert.equal(Object.hasOwn(operations[0].field,'documentId'),false);
    assert.equal(Object.hasOwn(operations[0].field,'createdAt'),false);
    assert.equal(Object.hasOwn(operations[0].field,'updatedAt'),false);
    return {fields:[operations[0].field],structuralVersion:4};
  });
  sync.reset([],2);
  sync.enqueue(create);
  await sync.flush();
  sync.enqueue({operation:'UPDATE',field:{...sync.fields()[0],x:.35}});
  await sync.flush();
  assert.equal(calls,2);
  sync.destroy();
});
