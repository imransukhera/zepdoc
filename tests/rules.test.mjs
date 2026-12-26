import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiError, errorMessage, retrySeconds } from '../src/app/core/api-error.ts';
import { normalizeRect, pagePoint } from '../src/app/features/fields/coordinates.ts';
import { coalesceFieldOperations } from '../src/app/features/fields/field-operation-queue.ts';
import { finalizationDelay } from '../src/app/features/finalization/poll-policy.ts';
import { canFill, fieldError, fieldProgress, initialDraft } from '../src/app/features/signing/signing-values.ts';

test('normalized coordinates survive viewport resizing and clamp to the page', () => {
  assert.deepEqual(pagePoint({left:15,top:20,width:400,height:600},215,320),{x:.5,y:.5});
  assert.deepEqual(pagePoint({left:115,top:120,width:800,height:1200},515,720),{x:.5,y:.5});
  assert.deepEqual(normalizeRect({ x:-.1,y:1,width:.25,height:.125 }),{x:0,y:.875,width:.25,height:.125});
});
test('pre-save edits coalesce into a single create and removing it cancels the create', () => {
  const field={x:.1,y:.1};
  const create={operation:'CREATE',clientId:'local',field};
  const update={operation:'UPDATE',field:{id:'local',...field,x:.3}};
  const pending=coalesceFieldOperations([create],update);
  assert.deepEqual(pending,[{...create,field:{x:.3,y:.1}}]);
  assert.deepEqual(coalesceFieldOperations(pending,{operation:'DELETE',id:'local'}),[]);
});
test('a pending delete cannot become an update', () => {
  const remove={operation:'DELETE',id:'existing'};
  assert.deepEqual(coalesceFieldOperations([remove],{operation:'UPDATE',field:{id:'existing'}}),[remove]);
});
test('polling pauses while hidden or offline and stops at terminal states', () => {
  assert.equal(finalizationDelay('PROCESSING',0,false,false),2500);
  assert.equal(finalizationDelay('PROCESSING',20,false,false),12000);
  assert.equal(finalizationDelay('PENDING',1,true,false),30000);
  assert.equal(finalizationDelay('PENDING',1,false,true),30000);
  for(const status of ['COMPLETED','FAILED','NOT_REQUIRED'])assert.equal(finalizationDelay(status,0,false,false),undefined);
});
test('normalizes Retry-After and identifies authentication and conflicts', () => {
  assert.equal(retrySeconds('7'),7);
  assert.equal(retrySeconds('Mon, 14 Dec 2026 00:00:05 GMT',Date.parse('2026-12-14T00:00:00Z')),5);
  assert.equal(retrySeconds(undefined),undefined);
  assert.equal(new ApiError('Expired',200,'UNAUTHENTICATED').authenticationFailure,true);
  assert.equal(new ApiError('Changed',409).conflict,true);
  const rateLimited = new ApiError('Rate limited',429,undefined,'req-1',3);
  assert.equal(rateLimited.requestId,'req-1');
  assert.equal(errorMessage(rateLimited),'Rate limited. Try again in 3 seconds.');
  assert.equal(errorMessage(new ApiError('Rate limited.',429,undefined,undefined,1)),'Rate limited. Try again in 1 second.');
  assert.equal(errorMessage(new ApiError('Rate limited.',429,undefined,undefined,60)),'Rate limited. Try again in 1 minute.');
  assert.equal(errorMessage(new ApiError('Rate limited.',429,undefined,undefined,784)),'Rate limited. Try again in 14 minutes.');
  assert.equal(errorMessage(new ApiError('Rate limited.',429,undefined,undefined,3600)),'Rate limited. Try again in 1 hour.');
  assert.equal(errorMessage(new ApiError('Rate limited.',429,undefined,undefined,7325)),'Rate limited. Try again in 2 hours 3 minutes.');
});
const signer={ fieldId:'email', assignedToViewer:true, readOnly:false, valueSource:'MANUAL', status:'DRAFT',type:'EMAIL',required:true,value:null };
test('only fields explicitly assigned to the signing viewer are editable', () => {
  assert.equal(canFill(signer),true);
  for(const delta of [{assignedToViewer:false},{assignedToViewer:undefined},{status:'SUBMITTED'},{valueSource:'PREFILLED'},{readOnly:true},{type:'DATE_SIGNED'}]){
    assert.equal(canFill({...signer,...delta}),false);
  }
});
test('signing checks field values and reports progress for one required radio option', () => {
  assert.match(fieldError(signer,{input:'invalid'}),/valid email/);
  assert.equal(fieldError(signer,{input:'recipient@example.test'}),null);
  const first={...signer,fieldId:'first',type:'RADIO',radioGroupId:'group',configuration:{optionValue:'A'}};
  const second={...first,fieldId:'second',configuration:{optionValue:'B'}};
  assert.equal(fieldProgress([first,second],{first:{input:'A'},second:initialDraft(second)}).completed,1);
  assert.equal(fieldProgress([first,second],{first:{input:'A'},second:{input:'B'}}).invalid.length,1);
});
