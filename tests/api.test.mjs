import assert from 'node:assert/strict';
import test from 'node:test';
import { resolveProjectImports } from './typescript-resolution.mjs';
resolveProjectImports();
globalThis.window = {};
globalThis.location = new URL('http://localhost:4200');
Object.defineProperty(globalThis.navigator,'onLine',{value:true, configurable:true});

const { accountClient, publicClient, graphqlRequest, refreshAccessToken, observeSession, setSession } = await import('../src/app/core/graphql-client.ts');
const old = { accessToken:'old-token',user:{id:'account-a'} };
const fresh = { accessToken:'fresh-token',user:{id:'account-a'} };
const denied = {errors:[{message:'Authentication required',extensions:{code:'UNAUTHENTICATED',statusCode:401}}]};
const operation = config => JSON.parse(config.data).operationName;
const response = (config, data, headers={}) => ({config,data,headers,status:200,statusText:'OK'});

test('concurrent authentication errors share one refresh and replay reads', async () => {
  let refreshes=0;
  accountClient.defaults.adapter=async config=>{
    if(operation(config)==='RefreshToken'){
      refreshes++;
      await new Promise(resolve=>setTimeout(resolve,5));
      assert.equal(config.withCredentials,true);
      assert.equal(config.headers.get('Authorization'),undefined);
      return response(config,{data:{refreshToken:fresh}});
    }
    return response(config,config.headers.get('Authorization')==='Bearer fresh-token' ? {data:{workspaceRole:'USER'}} : denied);
  };
  setSession(old);
  assert.deepEqual(await Promise.all([
    graphqlRequest('query WorkspaceRole { workspaceRole }'),
    graphqlRequest('query WorkspaceRole { workspaceRole }'),
  ]),[{workspaceRole:'USER'},{workspaceRole:'USER'}]);
  assert.equal(refreshes,1);
});

test('mutation without idempotency stays rejected after refresh', async () => {
  let requests=0;
  accountClient.defaults.adapter=async config=>operation(config)==='RefreshToken'
    ? response(config,{data:{refreshToken:fresh}})
    : (requests++,response(config,denied));
  setSession(old);
  await assert.rejects(graphqlRequest('mutation Logout { logout }'),/Authentication required/);
  assert.equal(requests,1);
});

test('restricted requests omit account bearer and cookies and normalize GraphQL HTTP 200 errors', async () => {
  setSession(fresh);
  publicClient.defaults.adapter=async config=>{
    assert.equal(config.withCredentials,false);
    assert.equal(config.fetchOptions.credentials,'omit');
    assert.equal(config.headers.get('Authorization'),undefined);
    return response(config,{errors:[{message:'Link expired',extensions:{code:'FORBIDDEN',statusCode:403}}]},{'x-request-id':'test-request'});
  };
  await assert.rejects(graphqlRequest('query Scoped { signingContext }',{accessToken:null,retryAuthentication:false}),error=>{
    assert.equal(error.status,403);
    assert.equal(error.requestId,'test-request');
    return true;
  });
});

test('logout during in-flight refresh prevents the old account from reappearing', async () => {
  let release,started;
  const adapterStarted=new Promise(resolve=>{started=resolve;});
  accountClient.defaults.adapter=config=>new Promise(resolve=>{
    started();release=()=>resolve(response(config,{data:{refreshToken:fresh}}));
  });
  const states=[];
  const unsubscribe=observeSession(value=>states.push(value));
  setSession(old);
  const refreshing=refreshAccessToken();
  await adapterStarted;
  setSession(null);
  release();
  await assert.rejects(refreshing,/session changed/);
  assert.deepEqual(states,[old,null]);
  unsubscribe();
});
