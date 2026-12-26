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
const refreshRequest = config => new URL(config.url, config.baseURL).pathname.endsWith('/api/auth/refresh');
const response = (config, data, headers={}) => ({config,data,headers,status:200,statusText:'OK'});

test('the public Fetch adapter omits credentials and Axios User-Agent while preserving idempotency and aborts', async () => {
  assert.equal(publicClient.defaults.adapter, 'fetch');
  assert.equal(publicClient.defaults.timeout, 30000);
  assert.equal(accountClient.defaults.timeout, 30000);
  const key = 'signing-fixture-key';
  const signal = new AbortController();
  let requests = 0;
  let explicitUserAgent;
  class InspectRequest extends Request {
    constructor(url, options) {
      super(url, options);
      if (options?.method !== 'POST') return;
      explicitUserAgent = new Headers(options.headers).has('user-agent');
    }
  }
  const originalEnv = publicClient.defaults.env;
  publicClient.defaults.env = {
    ...originalEnv,
    Request: InspectRequest,
    fetch: async request => {
      requests++;
      assert.equal(request.credentials, 'omit');
      assert.equal(request.cache, 'no-store');
      assert.equal(request.headers.has('authorization'), false);
      assert.equal(request.headers.get('idempotency-key'), key);
      assert.equal((await request.json()).operationName, 'SaveSigningFields');
      return new Response(JSON.stringify({ data: { saveSigningFields: [] } }), {
        headers: { 'Content-Type': 'application/json' },
      });
    },
  };
  try {
    setSession(fresh);
    const query = 'mutation SaveSigningFields { saveSigningFields }';
    const options = { accessToken: null, retryAuthentication: false, idempotencyKey: key, signal: signal.signal };
    assert.deepEqual(await graphqlRequest(query, options), { saveSigningFields: [] });
    assert.equal(explicitUserAgent, false, 'Axios must omit User-Agent before constructing the Request');
    signal.abort();
    await assert.rejects(graphqlRequest(query, options), { code: 'ERR_CANCELED' });
    assert.equal(requests, 1);

    const receivedSignals = [];
    const waitForAbort = request => new Promise((_, reject) => {
      const requestSignal = request.signal;
      receivedSignals.push(requestSignal);
      if (requestSignal.aborted) {
        reject(requestSignal.reason);
        return;
      }
      requestSignal.addEventListener('abort', () => reject(requestSignal.reason), { once: true });
    });
    const inFlight = new AbortController();
    let started;
    const fetchStarted = new Promise(resolve => { started = resolve; });
    const pending = publicClient.post('/graphql', {}, {
      signal: inFlight.signal,
      env: { fetch: request => {
        started();
        return waitForAbort(request);
      } },
    });
    await Promise.race([fetchStarted, pending.then(() => {
      throw new Error('Expected the signing request to wait for cancellation');
    })]);
    inFlight.abort();
    await assert.rejects(pending, { code: 'ERR_CANCELED' });

    await assert.rejects(publicClient.post('/graphql', {}, {
      timeout: 10,
      env: { fetch: waitForAbort },
    }), /The request timed out\./);
    assert.deepEqual(receivedSignals.map(value => value.aborted), [true, true]);
  } finally {
    publicClient.defaults.env = originalEnv;
    setSession(null);
  }
});

test('concurrent authentication errors share one refresh and replay reads', async () => {
  let refreshes=0;
  accountClient.defaults.adapter=async config=>{
    if(refreshRequest(config)){
      refreshes++;
      assert.equal(config.withCredentials,true);
      assert.equal(config.headers.get('Authorization'),undefined);
      return response(config,fresh);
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
  accountClient.defaults.adapter=async config=>refreshRequest(config)
    ? response(config,fresh)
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
