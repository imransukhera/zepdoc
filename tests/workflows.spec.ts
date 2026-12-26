import type { BrowserContext } from '@playwright/test';
import { expect, test } from './isolated-browser';

const backend = 'http://localhost:7000';
const frontend = new URL(process.env['ZEP_TEST_BASE_URL'] ?? 'http://localhost:4200').origin;
const storage = frontend + '/test-storage';
const createdAt = '2026-12-14T08:00:00Z';
const envelopeId = '40000000-0000-4000-8000-000000000001';
const recipientId = '40000000-0000-4000-8000-000000000002';
const revisionId = '40000000-0000-4000-8000-000000000003';
const assetId = '40000000-0000-4000-8000-000000000004';
const fieldId = '40000000-0000-4000-8000-000000000005';
const recipient = { id:recipientId, name:'Alex Recipient', email:'alex@example.test', role:'SIGNER',status:'PENDING',signingOrder:1,colorIndex:0 };
const profile = {id:'test-account',firstName:'Sam',lastName:'User',email:'sam@example.test',role:'USER',status:'ACTIVE',avatarUrl:null};
const denied = { errors:[{message:'Authentication required',extensions:{code:'UNAUTHENTICATED',statusCode:401}}] };

function pdfFixture() {
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 500 650] /Resources << >> /Contents 4 0 R >>',
    '<< /Length 19 >>\nstream\n0 0 100 100 re S\nendstream',
  ];
  let content = '%PDF-1.4\n';
  const offsets = [0];
  for (const [index,object] of objects.entries()){ offsets.push(content.length);content += `${index+1} 0 obj\n${object}\nendobj\n`; }
  const xref = content.length;
  content += `xref\n0 ${offsets.length}\n0000000000 65535 f \n`;
  for (const offset of offsets.slice(1))content += `${String(offset).padStart(10,'0')} 00000 n \n`;
  return Buffer.from(content + `trailer\n<< /Size ${offsets.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
}
const pdf = pdfFixture();
type Call = { operationName: string; variables?: Record<string,unknown> };
type Answer = Record<string,unknown> | undefined;
async function mock(context: BrowserContext, answer: (call:Call, headers: Record<string,string>) => Answer | Promise<Answer>) {
  const calls: Call[]=[];
  await context.route('**/assets/runtime-config.js', route => route.fulfill({
    contentType: 'application/javascript',
    body: `window.ZEP_CONFIG = { apiOrigin: ${JSON.stringify(backend)} };`,
  }));
  await context.route(backend+'/**',async route=>{
    const request=route.request();
    const headers={'access-control-allow-origin':frontend,'access-control-allow-credentials':'true',
      'access-control-allow-headers':'authorization,content-type,idempotency-key','access-control-allow-methods':'GET,POST,OPTIONS'};
    if(request.method()==='OPTIONS'){await route.fulfill({status:204,headers});return;}
    const path = new URL(request.url()).pathname;
    if (path === '/api/auth/social/providers') return route.fulfill({ headers, json: { providers: [] } });
    if (path === '/api/auth/refresh' || path === '/api/auth/login' || path === '/api/auth/logout') {
      expect(request.method()).toBe('POST');
      expect(request.headers()['content-type']).toContain('application/json');
      const operationName = path === '/api/auth/refresh' ? 'RefreshToken' : path === '/api/auth/login' ? 'SignIn' : 'Logout';
      const call = { operationName, variables: { input: request.postDataJSON() } };
      calls.push(call);
      const data = await answer(call, await request.allHeaders());
      if (operationName === 'Logout' && data?.['logout']) return route.fulfill({ status: 204, headers });
      if (data) return route.fulfill({ headers, json: data });
      return route.fulfill({ status: 401, headers, json: { message: 'Sign in to continue.', error: { code: 'UNAUTHENTICATED' } } });
    }
    if(request.url()!==backend+'/graphql'){await route.abort();return;}
    const call=request.postDataJSON() as Call;
    calls.push(call);
    const data=await answer(call,await request.allHeaders());
    await route.fulfill({status:200,headers,json:data ? ('errors' in data ? data : {data}) : denied});
  });
  await context.route(storage+'/**',async route=>{
    const upload=route.request().method()==='PUT';
    expect((await route.request().allHeaders())['authorization']).toBeUndefined();
    if(upload){
      const fileType=route.request().url().endsWith('.png') ? 'image/png' : 'application/pdf';
      expect((await route.request().allHeaders())['content-type']).toBe(fileType);
      await route.fulfill({status:200});
    }
    else await route.fulfill({status:200,contentType:'application/pdf',body:pdf,headers:route.request().url().endsWith('/signed.pdf') ? {'content-disposition':'attachment; filename="signed.pdf"'} : {}});
  });
  return calls;
}

test('creator logs in, attaches a verified PDF, assigns a signer, places a field and sends', async ({page,context})=>{
  let withDocument=false, withRecipient=false, issued=false, structuralVersion=1;
  let working: Record<string, unknown>[]=[];
  const alexContact = {id:recipientId,firstName:'Alex',lastName:'Recipient',email:recipient.email,company:'CodeTeck'};
  const otherContact = {id:'other-contact',firstName:'Ada',lastName:'Contact',email:'ada@example.test',company:'Example'};
  let contactRequestFailed = false;
  const asset={id:assetId,originalFilename:'fixture.pdf',mimeType:'application/pdf',sizeBytes:String(pdf.length),checksum:'verified',pageCount:1,status:'READY'};
  const document=()=>({id:'document',sourceAssetId:assetId,name:'fixture.pdf',pageCount:1,sourceAsset:asset,fields:working});
  const envelope=()=>({id:envelopeId,title:'Sample agreement',subject:'Please sign',message:null,expiresAt:null,signingMode:'PARALLEL',
    configurationVersion:structuralVersion,structuralVersion,status:issued?'SENT':'DRAFT',currentRevisionId:issued?revisionId:null,
    document:withDocument?document():null,recipients:withRecipient?[recipient]:[]});
  const calls=await mock(context,(call,headers)=>{
    switch(call.operationName){
      case 'RefreshToken':return undefined;
      case 'SignIn':return {accessToken:'creator-token',user:profile};
      case 'WorkspaceRole':expect(headers.authorization).toBe('Bearer creator-token');return {workspaceRole:'USER'};
      case 'MyContacts': {
        const {search,first,after} = call.variables ?? {};
        expect(headers.authorization).toBe('Bearer creator-token');
        expect(first).toBeGreaterThan(0);
        expect(first).toBeLessThanOrEqual(50);
        if (!contactRequestFailed) {
          contactRequestFailed = true;
          return {errors:[{message:'Contacts are temporarily unavailable.',extensions:{code:'INTERNAL_SERVER_ERROR',statusCode:500}}]};
        }
        if (search === 'CodeTeck' || after === 'next-contact') return {myContacts:{items:[alexContact],pageInfo:{hasNextPage:false,endCursor:null}}};
        if (search) return {myContacts:{items:[],pageInfo:{hasNextPage:false,endCursor:null}}};
        return {myContacts:{items:[otherContact],pageInfo:{hasNextPage:true,endCursor:'next-contact'}}};
      }
      case 'MyTemplates':return {myTemplates:{items:[],pageInfo:{hasNextPage:false,endCursor:null}}};
      case 'MyEnvelopeDashboard':return {myEnvelopeDashboard:{total:0,issued:0,completed:0,templateCount:0,statuses:[],days:[]}};
      case 'MyEnvelopes':return {myEnvelopes:{items:[],pageInfo:{hasNextPage:false,endCursor:null}}};
      case 'CreateEnvelope':
        expect(call.variables?.['input']).toMatchObject({signingMode:'PARALLEL'});
        return {createEnvelope:envelope()};
      case 'EnvelopeDetail':return {envelope:envelope()};
      case 'RequestFileUpload':return {requestFileUpload:{asset,uploadUrl:storage+'/source.pdf',method:'PUT',requiredHeaders:[{name:'content-type',value:'application/pdf'}]}};
      case 'ConfirmFileUpload':return {confirmFileUpload:asset};
      case 'AddDocument':withDocument=true;return {addDocument:{document:document(),configurationVersion:structuralVersion}};
      case 'AddRecipient':
        expect(call.variables?.['input']).toMatchObject({name:recipient.name,email:recipient.email,role:'SIGNER'});
        withRecipient=true;return {addRecipient:{recipient,configurationVersion:structuralVersion}};
      case 'RequestFileDownload':return {requestFileDownload:{downloadUrl:storage+'/source.pdf'}};
      case 'SaveFields':{
        const input=call.variables?.['input'] as {expectedStructuralVersion:number;operations:{clientId:string;field:Record<string,unknown>}[]};
        expect(input.expectedStructuralVersion).toBe(structuralVersion);
        expect(headers['idempotency-key']).toBe(call.variables?.['idempotencyKey']);
        for (const operation of input.operations) {
          const id = operation.field['id'] ?? operation.clientId;
          working = [...working.filter(field => field['id'] !== id), { ...operation.field, id }];
        }
        return {saveFields:{fields:working,structuralVersion:++structuralVersion}};
      }
      case 'ValidateEnvelope':return {validateEnvelope:{valid:working.length===1,configurationVersion:structuralVersion,structuralVersion,errors:[],warnings:[]}};
      case 'SendEnvelope':issued=true;return {sendEnvelope:{status:'SENT',success:true,revisionId}};
      case 'EnvelopeRevision':return {envelopeRevision:{id:revisionId,recipients:[]}};
      case 'EnvelopeActivity': {
        const base = { actorName:'Zep Docx system', createdAt, revisionId, revisionNumber:1, recipientName:null, metadata:{} };
        expect(call.variables?.['envelopeId']).toBe(envelopeId);
        const items = call.variables?.['after'] ? [{...base,id:'event-3',eventType:'AUDIT_CERTIFICATE_PUBLISHED'}] : [
          {...base,id:'event-1',eventType:'COMPLETION_EMAIL_ACCEPTED',recipientName:recipient.name,metadata:{provider:'Workspace email',recipientRole:'SIGNER'}},
          {...base,id:'event-2',eventType:'SIGNED_DOCUMENT_PUBLISHED'},
        ];
        return {envelopeActivity:{items,pageInfo:{hasNextPage:!call.variables?.['after'],endCursor:call.variables?.['after']?null:'activity-cursor'}}};
      }
      case 'FinalizationStatus':return {finalizationStatus:{finalizationStatus:'NOT_REQUIRED',completedRecipientCount:0,requiredRecipientCount:1}};
    }
    throw new Error('Unexpected creator operation '+call.operationName);
  });
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(profile.email);
  await page.getByLabel('Password',{exact:true}).fill('test-password');
  await page.getByRole('button',{name:'Log in',exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  const desktop = page.viewportSize()!;
  await page.setViewportSize({width:390,height:640});
  await page.getByRole('button',{name:'New document',exact:true}).click();
  const wizard = page.getByRole('dialog',{name:'New document',exact:true});
  await expect(wizard).toBeVisible();
  expect((await wizard.boundingBox())!.width).toBeLessThan(390);
  await wizard.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(wizard).toBeHidden();
  await page.setViewportSize(desktop);
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('button',{name:'New document',exact:true}).click();
  await wizard.getByRole('button',{name:'Upload a PDF'}).click();
  await wizard.getByLabel('PDF file').setInputFiles({name:'fixture.pdf',mimeType:'application/pdf',buffer:pdf});
  await expect(wizard.getByText(/Verified PDF/)).toBeVisible();
  await wizard.getByLabel('Document title').fill('Sample agreement');
  await wizard.getByLabel('Email subject').fill('Please sign');
  await wizard.getByRole('button',{name:'Continue to recipients'}).click();
  await expect(wizard.getByText('No recipients yet.')).toBeVisible();
  await wizard.getByRole('button',{name:'Add recipient',exact:true}).click();
  const recipientDialog = page.getByRole('dialog',{name:'Add recipient',exact:true});
  await page.setViewportSize({width:390,height:640});
  await expect(recipientDialog).toBeVisible();
  expect((await recipientDialog.boundingBox())!.width).toBeLessThan(390);
  await expect(recipientDialog.getByRole('alert')).toHaveText(/load contacts/);
  await recipientDialog.getByRole('button',{name:'Try again'}).click();
  await expect(recipientDialog.getByRole('button',{name:/Ada Contact/})).toBeVisible();
  await recipientDialog.getByRole('button',{name:'Load more contacts'}).click();
  await expect(recipientDialog.getByRole('button',{name:/Alex Recipient/})).toBeVisible();
  await recipientDialog.getByRole('searchbox',{name:'Search contacts'}).fill('No such contact');
  await expect(recipientDialog.getByText('No contacts match your search.')).toBeVisible();
  await recipientDialog.getByRole('searchbox',{name:'Search contacts'}).fill('CodeTeck');
  await recipientDialog.getByRole('button',{name:/Alex Recipient/}).click();
  await expect(recipientDialog.getByLabel('Full name')).toHaveValue(recipient.name);
  await expect(recipientDialog.getByRole('textbox',{name:'Email',exact:true})).toHaveValue(recipient.email);
  await page.setViewportSize(desktop);
  await recipientDialog.getByRole('button',{name:'Add recipient',exact:true}).click();
  await expect(recipientDialog).toBeHidden();
  await expect(wizard.getByText(recipient.email,{exact:false})).toBeVisible();
  await wizard.getByRole('combobox',{name:'Signing order'}).selectOption('PARALLEL');
  await wizard.getByRole('button',{name:'Add recipient',exact:true}).click();
  await recipientDialog.getByRole('textbox',{name:'Full name',exact:true}).fill('Taylor Reviewer');
  await recipientDialog.getByRole('textbox',{name:'Email',exact:true}).fill('taylor@example.test');
  await recipientDialog.getByRole('button',{name:'Add recipient',exact:true}).click();
  await expect(recipientDialog).toBeHidden();

  const rows = wizard.getByRole('list',{name:'Recipients',exact:true}).getByRole('listitem');
  await expect(wizard.getByText(/Recipients can sign in any order/)).toBeVisible();
  await expect(rows.first()).toContainText(recipient.name);
  await expect(wizard.getByRole('button',{name:'Move '+recipient.name+' up'})).toBeDisabled();
  await wizard.getByRole('button',{name:'Move Taylor Reviewer up'}).click();
  await expect(rows.first()).toContainText('Taylor Reviewer');
  await wizard.getByRole('button',{name:'Move Taylor Reviewer down'}).click();
  await expect(rows.first()).toContainText(recipient.name);

  const handle = rows.nth(1).locator('.recipient-grip');
  await handle.scrollIntoViewIfNeeded();
  const source = (await handle.boundingBox())!;
  const target = (await rows.first().boundingBox())!;
  await page.mouse.move(source.x + source.width / 2, source.y + source.height / 2);
  await page.mouse.down();
  await page.mouse.move(source.x + source.width / 2, target.y + 8, {steps:12});
  await page.mouse.up();
  await expect(rows.first()).toContainText('Taylor Reviewer');
  await wizard.getByRole('button',{name:'Actions for Taylor Reviewer'}).click();
  await page.getByRole('menuitem',{name:'Remove recipient',exact:true}).click();

  await wizard.getByRole('button',{name:'Actions for '+recipient.name}).click();
  await page.getByRole('menuitem',{name:'Edit recipient',exact:true}).click();
  const editRecipient = page.getByRole('dialog',{name:'Edit recipient',exact:true});
  await expect(editRecipient.getByLabel('Full name')).toHaveValue(recipient.name);
  await editRecipient.getByRole('button',{name:'Cancel'}).click();
  await expect(editRecipient).toBeHidden();
  await expect(wizard).toBeVisible();
  await wizard.getByRole('button',{name:'Review details'}).click();
  await wizard.getByRole('button',{name:'Prepare document'}).click();
  await expect(page.getByText('Page 1 of 1')).toBeVisible();
  const pdfSurface = page.locator('zep-pdf-viewer .overlay');
  await expect(pdfSurface).toBeVisible();
  const workspaceNav = page.getByRole('complementary',{name:'Workspace navigation'});
  const workspaceHeader = page.locator('.workspace-bar');
  const prepareHeader = page.locator('.prepare-topbar');
  const palette = page.getByRole('complementary',{name:'Field palette'});
  const pdfControls = page.getByRole('group',{name:'PDF controls'});
  const initialHeaderTop = (await prepareHeader.boundingBox())!.y;
  const scrollDistance = await page.evaluate(() => {
    window.scrollBy(0, 60);
    return window.scrollY;
  });
  expect(scrollDistance).toBeGreaterThan(20);
  expect((await workspaceNav.boundingBox())!.y).toBeCloseTo(0, 0);
  expect((await workspaceHeader.boundingBox())!.y).toBeCloseTo(0, 0);
  expect((await prepareHeader.boundingBox())!.y).toBeCloseTo(initialHeaderTop, 0);
  const headerBottom = (await prepareHeader.boundingBox())!.y + (await prepareHeader.boundingBox())!.height;
  expect((await palette.boundingBox())!.y).toBeCloseTo(headerBottom + 12, 0);
  expect((await pdfControls.boundingBox())!.y).toBeCloseTo(headerBottom + 12, 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.getByRole('button',{name:'Choose signature'}).click();
  const signatureCursor = await pdfSurface.evaluate(element => getComputedStyle(element).cursor);
  expect(signatureCursor).toMatch(/url\("data:image\/svg\+xml,.*"\) 2 2, crosshair/);
  await page.getByRole('button',{name:'Choose text',exact:true}).click();
  const textCursor = await pdfSurface.evaluate(element => getComputedStyle(element).cursor);
  expect(textCursor).not.toBe(signatureCursor);
  const image = await pdfSurface.evaluate(async element => {
    const url = getComputedStyle(element).cursor.match(/url\("([^"]+)"\)/)?.[1];
    const icon = new Image();
    icon.src = url ?? '';
    await icon.decode();
    return { width:icon.naturalWidth, height:icon.naturalHeight };
  });
  expect(image).toEqual({ width:32, height:32 });
  const placementAssignee = page.getByRole('combobox',{name:'Assigned recipient'});
  await placementAssignee.selectOption('');
  await expect(pdfSurface).toHaveCSS('cursor','auto');
  await placementAssignee.selectOption(recipientId);
  await page.getByRole('button',{name:'Choose signature'}).click();
  await expect(pdfSurface).toHaveCSS('cursor',signatureCursor);
  await pdfSurface.click({position:{x:80,y:80}});
  const field = page.getByRole('button',{name:'Select signature'});
  const fieldBox = page.locator('.field-box.selected');
  const properties = page.getByRole('form',{name:'Field properties'});
  const viewport = page.locator('zep-pdf-viewer .viewport');
  await expect(field).toBeVisible();
  await expect(properties).toBeVisible();
  await expect(field).toHaveCSS('cursor','grab');
  await expect(properties).toHaveCSS('cursor','auto');
  const gapBelowField = async () => (await properties.boundingBox())!.y -
    ((await fieldBox.boundingBox())!.y + (await fieldBox.boundingBox())!.height);
  expect(await gapBelowField()).toBeCloseTo(12, 0);

  await properties.getByText('Advanced settings').click();
  const label = properties.getByLabel('Label', { exact:true });
  await label.fill('Employee signature');
  await field.click();
  await expect(label).toHaveValue('Employee signature');
  const initialWidth = (await fieldBox.boundingBox())!.width;
  await page.getByRole('button', { name:'Zoom in' }).click();
  await expect.poll(async () => (await fieldBox.boundingBox())?.width).toBeGreaterThan(initialWidth);
  await expect(label).toHaveValue('Employee signature');

  const beforeScroll = (await properties.boundingBox())!.y;
  const scrollDelta = await viewport.evaluate(element => {
    const previous = element.scrollTop;
    element.scrollTop += 55;
    return element.scrollTop - previous;
  });
  expect(scrollDelta).toBeGreaterThan(0);
  expect((await properties.boundingBox())!.y).toBeCloseTo(beforeScroll - scrollDelta, 0);
  expect(await gapBelowField()).toBeCloseTo(12, 0);

  await field.scrollIntoViewIfNeeded();
  const original = (await fieldBox.boundingBox())!;
  await page.mouse.move(original.x + original.width / 2, original.y + original.height / 2);
  await page.mouse.down();
  await page.mouse.move(original.x + original.width / 2 + 24, original.y + original.height / 2 + 20, { steps:5 });
  await page.mouse.up();
  expect((await fieldBox.boundingBox())!.y).toBeCloseTo(original.y + 20, 0);
  expect(await gapBelowField()).toBeCloseTo(12, 0);
  await expect(label).toHaveValue('Employee signature');

  await properties.getByRole('button',{name:'Apply'}).click();
  await expect(page.getByRole('button',{name:'Select Employee signature'})).toBeVisible();
  await page.getByRole('button',{name:'Review & send'}).click();
  await page.getByRole('button',{name:'Send invitations',exact:true}).click();
  await page.getByRole('dialog').getByRole('button',{name:'Send invitations',exact:true}).click();
  await expect(page.getByText('SENT',{exact:true})).toBeVisible();
  expect(calls.some(call=>call.operationName==='SendEnvelope')).toBe(true);
  const activity = page.getByRole('region',{name:'Document activity'});
  await expect(activity.getByText('Completion Email Accepted By Provider',{exact:false})).toBeVisible();
  await expect(activity.getByText('Final PDF Published',{exact:true})).toBeVisible();
  await activity.locator('summary').getByText('Event details',{exact:true}).click();
  await expect(activity.getByText('Workspace email',{exact:true})).toBeVisible();
  await expect(activity.getByRole('link',{name:'Revision 1'}).first()).toHaveAttribute('href','/envelopes/'+envelopeId+'/revisions?revision='+revisionId);
  await activity.getByRole('button',{name:'Load more activity'}).click();
  await expect(activity.getByText('Audit Certificate Published',{exact:true})).toBeVisible();
  expect(calls.some(call=>call.operationName==='EnvelopeActivity' && call.variables?.['after']==='activity-cursor')).toBe(true);
});

test('envelope overview opens live signing while active and finalized documents after completion', async ({page,context}) => {
  let status = 'DRAFT';
  const calls = await mock(context, call => {
    switch (call.operationName) {
      case 'RefreshToken': return { accessToken: 'creator-token', user: profile };
      case 'WorkspaceRole': return {workspaceRole:'USER'};
      case 'EnvelopeDetail': return {envelope:{
        id:envelopeId,title:'Sample agreement',subject:'Please sign',status,signingMode:'PARALLEL',
        configurationVersion:1,structuralVersion:1,currentRevisionId:status === 'DRAFT' ? null : revisionId,
        document:{id:'document',sourceAssetId:assetId,name:'fixture.pdf',pageCount:1,fields:[],
          sourceAsset:{originalFilename:'fixture.pdf',sizeBytes:String(pdf.length),mimeType:'application/pdf'}},
        recipients:[recipient],
      }};
      case 'EnvelopeRevision': return {envelopeRevision:{id:revisionId,workflowStatus:status,recipients:[]}};
      case 'EnvelopeActivity': return {envelopeActivity:{items:[],pageInfo:{hasNextPage:false,endCursor:null}}};
      case 'FinalizationStatus': return {finalizationStatus:{
        finalizationStatus:status === 'COMPLETED' ? 'COMPLETED' : 'NOT_REQUIRED',
        signedDocumentAvailable:status === 'COMPLETED',completedRecipientCount:status === 'COMPLETED' ? 1 : 0,requiredRecipientCount:1,
      }};
      case 'CreatorSigningPreview': return {creatorSigningPreview:{revisionId,sourceAssetId:assetId,recipients:[],fields:[]}};
      case 'RequestFileDownload': return {requestFileDownload:{downloadUrl:storage+'/source.pdf'}};
    }
    throw new Error('Unexpected creator operation '+call.operationName);
  });
  await page.goto('/envelopes/'+envelopeId);
  const liveSigning = page.getByRole('link',{name:'View live signing',exact:true});
  const finalized = page.getByRole('link',{name:'View finalized document',exact:true});
  const prepareFields = page.getByRole('link',{name:'Prepare fields',exact:true});
  const editDetails = page.getByRole('button',{name:'Edit details',exact:true});
  const manageRecipients = page.getByRole('link',{name:'Manage recipients',exact:true});
  const disabledManageRecipients = page.getByRole('button',{name:'Manage recipients',exact:true});
  const revisions = page.getByRole('button',{name:'Revisions',exact:true});
  await expect(page.getByRole('heading',{name:'Sample agreement'})).toBeVisible();
  await expect(liveSigning).toHaveCount(0);
  await expect(revisions).toHaveCount(0);
  await expect(prepareFields).toBeVisible();
  await expect(editDetails).toBeVisible();
  await expect(manageRecipients).toHaveAttribute('href','/envelopes/'+envelopeId+'/setup#recipients');

  for (const issuedStatus of ['SENT','IN_PROGRESS','FINALIZING']) {
    status = issuedStatus;
    await page.getByRole('button',{name:'Refresh workflow'}).click();
    await expect(page.getByText(issuedStatus.replaceAll('_',' '),{exact:true})).toBeVisible();
    await expect(revisions).toBeDisabled();
    await expect(liveSigning).toBeVisible();
    await expect(prepareFields).toHaveCount(0);
    await expect(editDetails).toHaveCount(0);
    await expect(manageRecipients).toHaveCount(0);
    await expect(disabledManageRecipients).toBeDisabled();
    await expect(finalized).toHaveCount(0);
  }

  await liveSigning.click();
  await expect(page.getByRole('region',{name:'Live signing preview'})).toBeVisible();
  await expect(page.getByRole('button',{name:'Prepare',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Review & send',exact:true})).toHaveCount(0);
  expect(calls).toContainEqual(expect.objectContaining({operationName:'CreatorSigningPreview',variables:{envelopeId,revisionId}}));

  await page.goto('/envelopes/'+envelopeId+'/setup#recipients');
  await expect(page.getByText('Only draft envelopes can be edited.')).toBeVisible();
  await expect(page.getByRole('button',{name:'Add recipient'})).toHaveCount(0);
  status = 'COMPLETED';
  await page.getByRole('link',{name:'Envelope overview'}).click();
  await expect(finalized).toBeVisible();
  await expect(liveSigning).toHaveCount(0);
  await expect(prepareFields).toHaveCount(0);
  await expect(editDetails).toHaveCount(0);
  await expect(manageRecipients).toHaveCount(0);
  await expect(disabledManageRecipients).toBeDisabled();
  await expect(revisions).toBeDisabled();

  const sourceDownloads = calls.filter(call => call.operationName === 'RequestFileDownload').length;
  await finalized.click();
  await expect(page).toHaveURL(/\/prepare\?view=finalized$/);
  const tabs = page.getByRole('navigation',{name:'Document views'});
  await expect(tabs.getByRole('button',{name:'Finalized document',exact:true})).toHaveAttribute('aria-current','page');
  await expect(tabs.getByRole('button',{name:'Prepare',exact:true})).toBeDisabled();
  await expect(tabs.getByRole('button',{name:'Live signing preview',exact:true})).toBeDisabled();
  await expect(page.getByRole('button',{name:'Download signed PDF'})).toBeVisible();
  expect(calls.filter(call => call.operationName === 'RequestFileDownload')).toHaveLength(sourceDownloads);
});

test('creates a reusable template from the wizard, places a field, and saves the reviewed version', async ({page,context}) => {
  const templateId = '40000000-0000-4000-8000-000000000006';
  const placeholderId = '40000000-0000-4000-8000-000000000007';
  const contacts = [
    {id:'alex-contact',firstName:'Alex',lastName:'Morgan',email:'alex@example.test',company:'CodeTeck'},
    {id:'casey-contact',firstName:'Casey',lastName:'Patel',email:'casey@example.test',company:'Example'},
  ];
  let template = {id:templateId,name:'Internship agreement',subject:'Please review and sign',description:null,message:null,signingMode:'PARALLEL',status:'DRAFT',
    configurationVersion:1,structuralVersion:1,createdAt,updatedAt:createdAt};
  const asset = {id:assetId,originalFilename:'fixture.pdf',mimeType:'application/pdf',sizeBytes:String(pdf.length),checksum:'verified',pageCount:1,status:'READY'};
  const document = {id:'template-document',sourceAssetId:assetId,name:'fixture.pdf',pageCount:1};
  let attached = false;
  let placeholders: Record<string,unknown>[] = [];
  let fields: Record<string,unknown>[] = [];
  const bump = () => { template.configurationVersion++; template.structuralVersion++; };
  const calls = await mock(context,(call,headers) => {
    switch(call.operationName) {
      case 'RefreshToken': return undefined;
      case 'SignIn': return {accessToken:'creator-token',user:profile};
      case 'WorkspaceRole': return {workspaceRole:'USER'};
      case 'MyTemplates': return {myTemplates:{items:template.status==='ACTIVE'?[template]:[],pageInfo:{hasNextPage:false,endCursor:null}}};
      case 'MyContacts': return {myContacts:{items:contacts,pageInfo:{hasNextPage:false,endCursor:null}}};
      case 'MyEnvelopeDashboard': return {myEnvelopeDashboard:{total:0,issued:0,completed:0,templateCount:0,statuses:[],days:[]}};
      case 'MyEnvelopes': return {myEnvelopes:{items:[],pageInfo:{hasNextPage:false,endCursor:null}}};
      case 'CreateTemplate':
        expect(call.variables?.['input']).toMatchObject({name:template.name,subject:template.subject,signingMode:'PARALLEL'});
        expect(headers['idempotency-key']).toBe(call.variables?.['idempotencyKey']);
        return {createTemplate:template};
      case 'TemplatePreparation': return {templatePreparation:{template,document:attached?document:null,recipients:placeholders,fields}};
      case 'RequestFileUpload': return {requestFileUpload:{asset,uploadUrl:storage+'/source.pdf',method:'PUT',requiredHeaders:[{name:'content-type',value:'application/pdf'}]}};
      case 'ConfirmFileUpload': return {confirmFileUpload:asset};
      case 'AttachTemplateDocument':
        expect(call.variables?.['sourceAssetId']).toBe(assetId);
        attached = true; bump(); return {attachTemplateDocument:document};
      case 'AddTemplateRecipient': {
        const person = {id:placeholders.length ? 'approver-placeholder' : placeholderId,signingOrder:placeholders.length+1,colorIndex:placeholders.length,...call.variables?.['input'] as object};
        placeholders = [...placeholders,person]; bump(); return {addTemplateRecipient:person};
      }
      case 'UpdateTemplateRecipient': {
        const person = {...placeholders[0], ...call.variables?.['input'] as object};
        placeholders = [person,...placeholders.slice(1)]; bump(); return {updateTemplateRecipient:person};
      }
      case 'RequestFileDownload': return {requestFileDownload:{downloadUrl:storage+'/source.pdf'}};
      case 'SaveTemplateFields': {
        const input = call.variables?.['input'] as {expectedStructuralVersion:number;operations:{clientId:string;field:Record<string,unknown>}[]};
        expect(input.expectedStructuralVersion).toBe(template.structuralVersion);
        expect(input.operations[0].field.recipientId).toBe(placeholderId);
        fields = input.operations.map(operation=>({...operation.field,id:operation.clientId}));
        bump(); return {saveTemplateFields:{fields,structuralVersion:template.structuralVersion,configurationVersion:template.configurationVersion}};
      }
      case 'ValidateTemplate':
        return {validateTemplate:{valid:fields.length===1,configurationVersion:template.configurationVersion,structuralVersion:template.structuralVersion,
          errors:fields.length?[]:[{message:'Add a signature field.'}],warnings:[]}};
      case 'UpdateTemplate':
        expect(call.variables?.['input']).toEqual({status:'ACTIVE',expectedConfigurationVersion:template.configurationVersion});
        template = {...template,status:'ACTIVE',configurationVersion:template.configurationVersion+1};
        return {updateTemplate:template};
    }
    throw new Error('Unexpected template operation '+call.operationName);
  });

  await page.setViewportSize({width:390,height:660});
  await page.goto('/login');
  await page.getByLabel('Email', { exact: true }).fill(profile.email);
  await page.getByLabel('Password',{exact:true}).fill('test-password');
  await page.getByRole('button',{name:'Log in',exact:true}).click();
  await expect(page).toHaveURL(/\/dashboard$/);
  await page.getByRole('button',{name:'Create template',exact:true}).click();
  const create = page.getByRole('dialog',{name:'Create template',exact:true});
  await expect(create).toBeVisible();
  expect((await create.boundingBox())!.width).toBeLessThan(390);
  await create.getByRole('button',{name:'Cancel',exact:true}).click();
  await expect(create).toBeHidden();
  expect(calls.some(call=>call.operationName==='CreateTemplate')).toBe(false);

  await page.setViewportSize({width:1280,height:840});
  await page.getByRole('link',{name:'Templates',exact:true}).click();
  await expect(page.getByRole('heading',{name:'Templates',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Create template',exact:true}).click();
  await create.getByLabel('Template name').fill(template.name);
  await create.getByLabel('Default email subject').fill(template.subject);
  await create.getByRole('button',{name:'Continue to PDF upload'}).click();

  const wizard = page.getByRole('dialog',{name:'Set up template',exact:true});
  await expect(wizard.getByRole('heading',{name:'Upload your source PDF'})).toBeVisible();
  await expect(wizard.getByRole('button',{name:'Continue to placeholders'})).toBeDisabled();
  await wizard.getByLabel('PDF file').setInputFiles({name:'fixture.pdf',mimeType:'application/pdf',buffer:pdf});
  await expect(wizard.getByText(/Verified PDF/)).toBeVisible();
  await wizard.getByRole('button',{name:'Continue to placeholders'}).click();
  await expect(wizard.getByRole('button',{name:'Prepare document'})).toBeDisabled();
  await wizard.getByRole('button',{name:'Add placeholder'}).click();
  const add = page.getByRole('dialog',{name:'Add placeholder',exact:true});
  await add.getByLabel('Placeholder name').fill('Employee');
  await add.getByRole('button',{name:'Select contact'}).click();
  const employeeContact = page.getByRole('dialog',{name:'Assign Employee'});
  await employeeContact.getByRole('button',{name:/Alex Morgan/}).click();
  await employeeContact.getByRole('button',{name:'Use recipient'}).click();
  await expect(add.getByText('alex@example.test')).toBeVisible();
  await add.getByRole('button',{name:'Save placeholder'}).click();
  await expect(add).toBeHidden();
  await wizard.getByRole('button',{name:'Edit Employee'}).click();
  const edit = page.getByRole('dialog',{name:'Edit placeholder',exact:true});
  await expect(edit.getByLabel('Placeholder name')).toHaveValue('Employee');
  await edit.getByLabel('Placeholder name').fill('Intern');
  await edit.getByRole('button',{name:'Save placeholder'}).click();
  await expect(wizard.getByRole('button',{name:'Edit Intern'})).toBeVisible();
  await wizard.getByRole('button',{name:'Add placeholder'}).click();
  await add.getByLabel('Placeholder name').fill('intern');
  await expect(add.getByRole('button',{name:'Save placeholder'})).toBeDisabled();
  await add.getByLabel('Placeholder name').fill('Manager');
  await add.getByRole('combobox',{name:'Role'}).selectOption('APPROVER');
  await add.getByRole('button',{name:'Select contact'}).click();
  const managerContact = page.getByRole('dialog',{name:'Assign Manager'});
  await expect(managerContact.getByRole('button',{name:/Alex Morgan/})).toBeDisabled();
  await managerContact.getByRole('button',{name:/Casey Patel/}).click();
  await managerContact.getByRole('button',{name:'Use recipient'}).click();
  await add.getByRole('button',{name:'Save placeholder'}).click();
  await expect(wizard.getByRole('button',{name:'Edit Manager'})).toBeVisible();

  await wizard.getByRole('button',{name:'Prepare document'}).click();
  await expect(page).toHaveURL(/\/prepare\?setup=1$/);
  await expect(wizard).toBeHidden();
  await expect(page.getByRole('combobox',{name:'Assigned placeholder'})).toBeVisible();
  // A running editor must be able to finish review even if a new build removes old chunks.
  const oldChunks = /\/chunk-[^/]+\.js$/;
  await page.route(oldChunks, route => route.abort());
  await page.getByRole('button',{name:'Review template',exact:true}).click();
  await expect(page.getByRole('button',{name:'Save template'})).toBeDisabled();
  await expect(page.getByText('Add a signature field.',{exact:true})).toBeVisible();
  await page.getByRole('link',{name:'Back to preparation'}).click();
  await page.getByRole('button',{name:'Choose signature'}).click();
  await page.locator('zep-pdf-viewer .overlay').click({position:{x:80,y:80}});
  await page.getByRole('button',{name:'Review template',exact:true}).click();
  await expect(page.getByText('The template is ready to use.')).toBeVisible();
  await page.getByRole('button',{name:'Save template',exact:true}).click();
  await expect(page.getByRole('heading',{name:template.name,exact:true})).toBeVisible();
  expect(template.status).toBe('ACTIVE');
  await page.unroute(oldChunks);

  await page.getByRole('link',{name:'Overview',exact:true}).click();
  await page.getByRole('button',{name:'New document',exact:true}).click();
  const newDocument = page.getByRole('dialog',{name:'New document'});
  await newDocument.getByRole('button',{name:'Use a saved template'}).click();
  await newDocument.getByRole('combobox',{name:'Template'}).selectOption(templateId);
  await newDocument.getByRole('button',{name:'Continue to recipients'}).click();
  const intern = newDocument.getByRole('region',{name:'Intern',exact:true});
  const manager = newDocument.getByRole('region',{name:'Manager',exact:true});
  await expect(intern.getByText('alex@example.test')).toBeVisible();
  await expect(manager.getByText('casey@example.test')).toBeVisible();
  await manager.getByRole('button',{name:'Change contact for Manager'}).click();
  await expect(managerContact.getByRole('button',{name:/Alex Morgan/})).toBeDisabled();
  await expect(managerContact.getByRole('textbox',{name:'Full name',exact:true})).toBeFocused();
  await managerContact.getByRole('textbox',{name:'Email',exact:true}).fill('Alex@EXAMPLE.TEST');
  await expect(managerContact.getByText('This email is already assigned to another placeholder.')).toBeVisible();
  await expect(managerContact.getByRole('button',{name:'Use recipient'})).toBeDisabled();
  await managerContact.getByRole('button',{name:'Cancel'}).click();
  await expect(manager.getByText('casey@example.test')).toBeVisible();
  await newDocument.getByRole('button',{name:'Review details'}).click();
  await expect(newDocument.getByRole('heading',{name:'Review document details'})).toBeVisible();
});

test('recipient consent, adoption, review, submit and published PDF download use only scoped credentials',async({page,context})=>{
  let consent=false, finalizationReads=0;
  const calls=await mock(context,(call,headers)=>{
    expect(headers.authorization).toBeUndefined();
    switch(call.operationName){
      case 'ExchangeSigningInvitation': return {exchangeSigningInvitation:{signingCredential:'signing-credential',revisionId}};
      case 'SigningContext':return {signingContext:{revisionId,revisionNumber:1,title:'Sample agreement',recipient,document:{name:'fixture.pdf',pageCount:1},
        consentRequired:true,consentAccepted:consent,consentText:'Review the electronic consent policy.',
        permissions:{canView:true,canEditDraftFields:consent,canSubmit:consent,canDecline:true,canApprove:false},progress:{requiredFields:1,completedRequiredFields:0}}};
      case 'AcceptConsent':consent=true;return {acceptElectronicConsent:{accepted:true}};
      case 'SigningFields':return {signingFields:[{fieldId,recipientId,type:'SIGNATURE',assignedToViewer:true,label:'Signature',pageNumber:1,x:.1,y:.2,width:.3,height:.1,required:true,readOnly:false,valueSource:'MANUAL',status:'DRAFT'}]};
      case 'SigningDocumentDownloadUrl':return {signingDocumentDownloadUrl:{downloadUrl:storage+'/source.pdf'}};
      case 'RequestSigningAssetUpload':return {requestSigningAssetUpload:{assetId,method:'PUT',uploadUrl:storage+'/signature.png',requiredHeaders:[{name:'content-type',value:'image/png'}]}};
      case 'ConfirmSigningAssetUpload':return {confirmSigningAssetUpload:{assetId,mimeType:'image/png',checksum:'verified'}};
      case 'CreateSignature':return {createSignature:{artifactId:'adopted-signature',checksum:'verified',method:'TYPED'}};
      case 'SaveSigningFields':return {saveSigningFields:[{fieldId,status:'DRAFT',value:null}]};
      case 'ValidateSigningSubmission':return {validateSigningSubmission:{valid:true,requiredFieldCount:1,completedRequiredFieldCount:1,errors:[]}};
      case 'SubmitSignature':return {submitSignature:{revisionId,envelopeId,status:'FINALIZATION_READY',completedAt:createdAt,completionAccessToken:'completion-key'}};
      case 'CompletionLinkInfo':{
        const ready=++finalizationReads>1;
        return {completionLinkInfo:{title:'Sample agreement',revisionNumber:1,finalizationStatus:ready?'COMPLETED':'PROCESSING',
          signedDocumentAvailable:ready,auditCertificateAvailable:false,processingMessage:ready?'':'Generating signed PDF',
          progressPercent:ready?100:40,requiredRecipientCount:1,completedRecipientCount:1}};
      }
      case 'CompletionArtifactDownload':return {completionArtifactDownloadUrl:{url:storage+'/signed.pdf',filename:'signed.pdf',mimeType:'application/pdf'}};
    }
    throw new Error('Unexpected recipient operation '+call.operationName);
  });
  await page.goto('/sign/invitation-token-used-only-for-test');
  await expect(page).toHaveURL(/\/sign$/);
  await page.getByLabel(/I consent to use electronic records/).check();
  await page.getByRole('button',{name:'Start signing',exact:true}).click();
  await page.getByRole('button',{name:'Adopt Signature',exact:true}).click();
  await page.getByRole('dialog').getByLabel(/I adopt this mark/).check();
  await page.getByRole('dialog').getByRole('button',{name:'Use this signature',exact:true}).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page.getByText('All changes saved',{exact:true})).toBeVisible();
  await expect.poll(()=>calls.some(call=>call.operationName==='SaveSigningFields')).toBe(true);
  await page.getByRole('button',{name:'Review and finish'}).click();
  await page.getByLabel(/I intend to sign/).check();
  await page.getByRole('button',{name:'Submit signature'}).click();
  await expect(page.getByText('Generating signed PDF')).toBeVisible();
  await page.getByRole('button',{name:'View signed document'}).click();
  await expect(page.getByRole('region',{name:'Signed document preview'}).getByText('Page 1 of 1')).toBeVisible();
  await page.getByRole('button',{name:'Close preview'}).click();
  const [download]=await Promise.all([page.waitForEvent('download'),page.getByRole('button',{name:'Download signed PDF'}).click()]);
  expect(download.suggestedFilename()).toBe('signed.pdf');
  expect(calls.filter(call=>call.operationName==='CompletionLinkInfo')).toHaveLength(2);
});

test('a super administrator can open user audit activity and a safe event detail dialog',async({page,context})=>{
  await mock(context,call=>{
    switch(call.operationName){
      case 'RefreshToken':return { accessToken: 'admin-token', user: {...profile,role:'SUPER_ADMIN'} };
      case 'WorkspaceRole':return {workspaceRole:'SUPER_ADMIN'};
      case 'AdminAccess':return {adminAccess:{userId:'admin',role:'SUPER_ADMIN',canReadAudit:true}};
      case 'AdminUserActivitySummary':return {adminUserActivitySummary:{total:1234,successfulLogins:1,failedLogins:0}};
      case 'AdminUserActivity':return {adminUserActivity:{items:[{id:'event',title:'Signed in',category:'AUTHENTICATION',eventType:'AUTH_LOGIN_SUCCEEDED',outcome:'SUCCESS',
        createdAt,actorType:'USER',provider:'LOCAL',platform:'Web'}],pageInfo:{hasNextPage:false,endCursor:null}}};
    }
    throw new Error('Unexpected admin operation '+call.operationName);
  });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.addInitScript(() => {
    const frames: string[] = [];
    Object.assign(window, { adminCountFrames: frames });
    new MutationObserver(() => {
      const digit = document.querySelector('zep-admin-count [aria-hidden="true"]')?.textContent?.trim();
      if (digit && digit !== frames.at(-1)) frames.push(digit);
    }).observe(document, { childList: true, characterData: true, subtree: true });
  });
  await page.goto('/admin/users/user-1/activity');
  const recordedCount = page.locator('zep-admin-count [aria-hidden="true"]').first();
  await expect(recordedCount).toHaveText('1,234');
  const frames = await page.evaluate(() => (window as Window & { adminCountFrames: string[] }).adminCountFrames);
  expect(frames.some(value => value !== '0' && value !== '1,234')).toBe(true);
  await expect(page.getByText('Signed in',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Actions for Signed in'}).click();
  await page.getByRole('menuitem',{name:'Details',exact:true}).click();
  await expect(page.getByRole('dialog').getByText('AUTH_LOGIN_SUCCEEDED')).toBeVisible();
});

test('public homepage and accessibility preferences fit mobile and persist across reload',async({page,context})=>{
  await mock(context,()=>undefined);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/');
  await expect(page.getByRole('heading',{name:'Agreements made simple.'})).toBeVisible();
  await expect(page.getByRole('heading',{name:'Frequently asked questions'})).toBeVisible();
  await expect(page.getByRole('banner').getByRole('link',{name:'Log in',exact:true})).toHaveCount(0);
  await page.getByRole('button',{name:'Open navigation'}).click();
  const navigation = page.getByRole('dialog',{name:'Site navigation'});
  await expect(navigation.getByRole('link',{name:'Log in',exact:true})).toBeVisible();
  await expect(navigation.getByRole('link',{name:'Sign up',exact:true})).toBeVisible();
  await navigation.getByRole('button',{name:'Close navigation'}).click();
  await expect(page.getByRole('banner').getByRole('link',{name:'Developers',exact:true})).toHaveCount(0);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button',{name:'Accessibility preferences',exact:true}).click();
  const drawer = page.getByRole('dialog',{name:'Accessibility preferences'});
  await drawer.getByRole('button',{name:'Increase text size'}).click();
  await drawer.getByRole('button',{name:'Dark',exact:true}).click();
  await drawer.getByRole('switch',{name:/Higher contrast/}).click();
  await drawer.getByRole('switch',{name:/Reduce motion/}).click();
  await drawer.getByRole('switch',{name:/Highlight links/}).click();
  await drawer.getByRole('button',{name:'Done'}).click();
  await expect(drawer).toBeHidden();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(page.locator('html')).toHaveCSS('font-size','17.6px');
  await page.reload();
  await expect(page.locator('html')).toHaveClass(/a11y-contrast/);
  await expect(page.locator('html')).toHaveClass(/a11y-motion/);
  await expect(page.locator('html')).toHaveClass(/a11y-links/);
  await expect(page.locator('html')).toHaveCSS('font-size','17.6px');
  await page.getByRole('button',{name:'Accessibility preferences',exact:true}).click();
  await drawer.getByRole('button',{name:'Reset all preferences'}).click();
  await expect(page.locator('html')).not.toHaveClass(/a11y-contrast|a11y-motion|a11y-links/);
  await expect(page.locator('html')).toHaveCSS('font-size','16px');
});

test('an ADMIN cannot open the restricted global or per-user audit routes', async ({page,context})=>{
  const calls=await mock(context,call=>{
    switch(call.operationName){
      case 'RefreshToken':return { accessToken: 'admin-token', user: {...profile,role:'ADMIN'} };
      case 'WorkspaceRole':return {workspaceRole:'ADMIN'};
      case 'AdminAccess':return {adminAccess:{userId:'admin',role:'ADMIN',canReadAudit:false}};
      case 'AdminUsers':return {adminUsers:{items:[],total:0,page:1,pageSize:5,hasNextPage:false}};
    }
    throw new Error('Unexpected audit route operation '+call.operationName);
  });
  await page.goto('/admin/activity');
  await expect(page).toHaveURL(/\/admin$/);
  await page.goto('/admin/users/user-1/activity');
  await expect(page).toHaveURL(/\/admin$/);
  await expect(page.getByRole('heading',{name:'Administration',exact:true})).toBeVisible();
  expect(calls.some(call=>['AdminAuditLogs','AdminUserActivity'].includes(call.operationName))).toBe(false);
});

test('dashboard renders live-shaped metrics, chart, templates and responsive workspace navigation',async({page,context})=>{
  const requests=await mock(context,call=>{
    switch(call.operationName){
      case 'RefreshToken':return { accessToken: 'creator-token', user: profile };
      case 'WorkspaceRole':return {workspaceRole:'USER'};
      case 'MyEnvelopeDashboard':return {myEnvelopeDashboard:{total:12,issued:8,completed:5,templateCount:1,
        statuses:[{status:'DRAFT',count:4},{status:'SENT',count:3},{status:'COMPLETED',count:5}],
        days:[{day:'2026-12-13',created:5,sent:3,completed:2},{day:'2026-12-14',created:7,sent:5,completed:3}]}};
      case 'MyEnvelopes': {
        const items = ['Sample agreement','Second agreement','Third agreement','Fourth agreement'].map((title,index) => ({
          id:index === 0 ? envelopeId : `agreement-${index}`, title, status:'DRAFT', createdAt, recipients:[recipient],
        }));
        const first = Number(call.variables?.['first'] ?? items.length);
        return {myEnvelopes:{items:items.slice(0, first),pageInfo:{hasNextPage:items.length > first,endCursor:null},totalCount:items.length}};
      }
      case 'MyContacts':return {myContacts:{items:[{id:'contact-menu',firstName:'Alex',lastName:'Contact',email:'alex@example.test',company:'Example'}],pageInfo:{hasNextPage:false,endCursor:null}}};
      case 'MyTemplates':return {myTemplates:{items:[{id:'fixture-template',name:'Contract template'}],pageInfo:{hasNextPage:false,endCursor:null}}};
    }
    throw new Error('Unexpected dashboard operation '+call.operationName);
  });
  await page.goto('/dashboard');
  await expect(page.getByRole('heading',{name:'Welcome, Sam'})).toBeVisible();
  const activityChart = page.getByRole('img',{name:'Daily created, sent, and completed documents'});
  await expect(activityChart).toBeVisible();
  const seriesColors = await activityChart.locator('path[stroke]').evaluateAll(paths => paths.map(path => getComputedStyle(path).stroke));
  expect(new Set(seriesColors).size).toBe(3);
  const plotBounds = (await activityChart.boundingBox())!;
  const dateLabels = page.locator('.chart-x span');
  expect((await dateLabels.first().boundingBox())!.x).toBeCloseTo(plotBounds.x, 0);
  const lastDate = (await dateLabels.last().boundingBox())!;
  expect(lastDate.x + lastDate.width).toBeCloseTo(plotBounds.x + plotBounds.width, 0);
  await expect(page.getByRole('link',{name:'Contract template'})).toBeVisible();
  await expect(page.getByRole('link',{name:/Awaiting signatures.*3/})).toBeVisible();
  const recent = page.getByRole('region',{name:'Recent envelopes'});
  await expect(recent.locator('tbody tr')).toHaveCount(3);
  expect(requests.find(call=>call.operationName==='MyEnvelopes')?.variables?.['first']).toBe(3);
  await page.getByRole('button',{name:'Actions for Sample agreement'}).click();
  await expect(page.getByRole('menuitem',{name:'Open document'})).toHaveAttribute('href','/envelopes/'+envelopeId);
  await page.keyboard.press('Escape');
  await page.getByLabel('Activity date range').selectOption('7');
  await expect.poll(()=>requests.filter(call=>call.operationName==='MyEnvelopeDashboard').length).toBe(2);
  await page.setViewportSize({width:390,height:844});
  await page.getByRole('button',{name:'Open navigation'}).click();
  const drawer=page.getByRole('dialog',{name:'Workspace navigation'});
  await expect(drawer).toBeVisible();
  await expect(drawer.getByRole('link',{name:'Documents',exact:true})).toHaveCount(0);
  await drawer.getByRole('link',{name:'Envelopes',exact:true}).click();
  await expect(drawer).toHaveCount(0);
  await page.evaluate(() => {
    new MutationObserver(records => {
      if (records.some(record => [...record.addedNodes].some(node =>
        node instanceof HTMLElement && node.classList.contains('workspace-pill-indicator')))) {
        document.documentElement.dataset.pillAnimated = 'true';
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await page.getByRole('button',{name:'Drafts',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-pill-animated','true');
  await expect.poll(()=>requests.filter(call=>call.operationName==='MyEnvelopes').at(-1)?.variables?.['statuses']).toEqual(['DRAFT']);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button',{name:'Actions for Sample agreement'}).click();
  await page.getByRole('menuitem',{name:'Delete draft'}).click();
  const confirmation = page.getByRole('dialog',{name:'Delete draft'});
  await expect(confirmation).toBeVisible();
  await confirmation.getByRole('button',{name:'Cancel'}).click();
  await expect(confirmation).toBeHidden();

  await page.getByRole('button',{name:'Open navigation'}).click();
  await drawer.getByRole('link',{name:'Contacts',exact:true}).click();
  await page.getByRole('button',{name:'Actions for Alex Contact'}).click();
  await page.getByRole('menuitem',{name:'Edit contact'}).click();
  const contact = page.getByRole('dialog',{name:'Edit contact'});
  await expect(contact.getByRole('textbox',{name:/First name/})).toHaveValue('Alex');
  await contact.getByRole('button',{name:'Cancel'}).click();
  await expect(contact).toBeHidden();
  await page.setViewportSize({width:1280,height:900});
  const workspaceHeader = page.getByRole('banner');
  await expect(workspaceHeader.getByRole('button',{name:'New document',exact:true})).toHaveCount(0);
});

test('auth forms stay aligned on mobile and expose password visibility accessibly',async({page,context})=>{
  await mock(context,()=>undefined);
  await page.setViewportSize({width:390,height:844});
  await page.goto('/login');
  await expect(page.getByRole('heading',{name:'Log in'})).toBeVisible();
  await page.getByLabel('Email', { exact: true }).fill('sam@example.test');
  const password=page.getByLabel('Password',{exact:true});
  await password.fill('example-password');
  await page.getByRole('button',{name:'Show password'}).click();
  await expect(password).toHaveAttribute('type','text');
  await page.getByRole('button',{name:'Hide password'}).click();
  await expect(password).toHaveAttribute('type','password');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('link',{name:'Forgot password?'}).click();
  await expect(page.getByRole('heading',{name:'Recover your password'})).toBeVisible();
  await page.getByRole('link',{name:'Back to log in'}).click();
  await expect(page.getByRole('heading',{name:'Log in'})).toBeVisible();
});

test('signed-out visitors are sent to sign-in from protected account routes',async({page,context})=>{
  const calls = await mock(context,()=>undefined);
  for (const route of ['/settings/profile','/envelopes','/admin/users']) {
    await page.goto(route);
    await expect(page.getByRole('heading',{name:'Log in',exact:true})).toBeVisible();
    const url = new URL(page.url());
    expect(url.pathname).toBe('/login');
    expect(url.searchParams.get('next')).toBe(route);
    await expect(page.getByRole('navigation',{name:'Workspace',exact:true})).toHaveCount(0);
  }
  expect(calls.every(call=>call.operationName==='RefreshToken')).toBe(true);
});

test('signed-in visitors skip account entry routes and can edit their profile and preferences',async({page,context})=>{
  let account = {...profile,emailVerifiedAt:createdAt,createdAt};
  let signOut = false;
  await mock(context,call=>{
    switch(call.operationName) {
      case 'RefreshToken': return signOut ? undefined : { accessToken: 'creator-token', user: account };
      case 'WorkspaceRole': return {workspaceRole:'USER'};
      case 'MyEnvelopeDashboard': return {myEnvelopeDashboard:{total:0,issued:0,completed:0,templateCount:0,statuses:[],days:[]}};
      case 'MyEnvelopes': return {myEnvelopes:{items:[],pageInfo:{hasNextPage:false,endCursor:null},totalCount:0}};
      case 'MyTemplates': return {myTemplates:{items:[],pageInfo:{hasNextPage:false,endCursor:null}}};
      case 'Me': return {me:account};
      case 'UpdateMyProfile':
        account={...account,...call.variables?.['input'] as {firstName:string}};
        return {updateMyProfile:account};
      case 'Logout': signOut = true; return {logout:true};
    }
    throw new Error('Unexpected settings operation '+call.operationName);
  });
  for (const route of ['/login?sessionError=1','/signup','/forgot-password','/reset-password?token=fixture','/verify-email?token=fixture','/oauth/callback?status=success']) {
    await page.goto(route);
    await expect(page).toHaveURL(/\/dashboard$/);
  }
  await page.setViewportSize({width:390,height:844});
  await page.goto('/settings');
  await expect(page.getByRole('heading',{name:'Appearance',exact:true})).toBeVisible();
  const tabs = page.getByRole('navigation',{name:'Account settings',exact:true});
  await expect(tabs.getByRole('link',{name:'Settings',exact:true})).toHaveAttribute('aria-current','page');
  await page.getByRole('combobox',{name:'Color theme'}).selectOption('dark');
  await expect(page.locator('html')).toHaveClass(/dark/);
  await page.evaluate(() => {
    new MutationObserver(records => {
      if (records.some(record => [...record.addedNodes].some(node =>
        node instanceof HTMLElement && node.classList.contains('workspace-pill-indicator')))) {
        document.documentElement.dataset.pillAnimated = 'true';
      }
    }).observe(document.body, { childList: true, subtree: true });
  });
  await tabs.getByRole('link',{name:'Profile',exact:true}).click();
  await expect(page.locator('html')).toHaveAttribute('data-pill-animated','true');
  await expect(tabs.getByRole('link',{name:'Profile',exact:true})).toHaveAttribute('aria-current','page');
  await expect(tabs.getByRole('link',{name:'Settings',exact:true})).not.toHaveAttribute('aria-current','page');
  await expect(page.getByRole('region',{name:'Account summary'}).getByText('Verified',{exact:true})).toBeVisible();
  await page.getByRole('textbox',{name:'First name',exact:true}).fill('Samuel');
  await page.getByRole('button',{name:'Save profile'}).click();
  await expect(page.getByRole('status').getByText('Profile saved.')).toBeVisible();
  await expect(page.getByRole('heading',{name:'Samuel User'})).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
  await page.getByRole('button',{name:'Account menu'}).click();
  await expect(page.getByRole('menu').getByText('Samuel User')).toBeVisible();
  await page.getByRole('menuitem',{name:'Log out'}).click();
  await expect(page.getByRole('heading',{name:'Log in',exact:true})).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading',{name:'Log in',exact:true})).toBeVisible();
});

test('a role lookup failure does not expose account entry pages to a restored session',async({page,context})=>{
  let unavailable = true;
  await mock(context,call=>{
    switch(call.operationName) {
      case 'RefreshToken': return { accessToken: 'creator-token', user: profile };
      case 'WorkspaceRole':
        return unavailable ? {errors:[{message:'Service unavailable',extensions:{code:'INTERNAL_SERVER_ERROR',statusCode:503}}]} : {workspaceRole:'USER'};
      case 'Me': return {me:{...profile,createdAt}};
    }
    throw new Error('Unexpected role recovery operation '+call.operationName);
  });
  await page.goto('/settings/profile');
  await expect(page).toHaveURL(/\/session-unavailable/);
  await expect(page.getByRole('heading',{name:/check your session/})).toBeVisible();
  unavailable = false;
  await page.getByRole('link',{name:'Try again'}).click();
  await expect(page).toHaveURL(/\/settings\/profile$/);
  await expect(page.getByRole('heading',{name:'Personal information'})).toBeVisible();
});

test('signed-in homepage and workspace share the profile picture and show the envelope setup drawer', async ({page,context})=>{
  const avatarUrl = frontend + '/assets/brand.svg';
  const user = {...profile,avatarUrl};
  const envelope = {id:envelopeId,title:'Sample agreement',subject:'Please sign',message:null,expiresAt:null,signingMode:'PARALLEL',
    configurationVersion:1,structuralVersion:1,status:'DRAFT',currentRevisionId:null,document:null,recipients:[recipient]};
  await mock(context,call=>{
    switch(call.operationName) {
      case 'RefreshToken': return {accessToken:'creator-token',user};
      case 'WorkspaceRole': return {workspaceRole:'USER'};
      case 'EnvelopeDetail':return {envelope};
      case 'MyEnvelopeDashboard':return {myEnvelopeDashboard:{total:0,issued:0,completed:0,templateCount:0,statuses:[],days:[]}};
      case 'MyEnvelopes':return {myEnvelopes:{items:[],pageInfo:{hasNextPage:false,endCursor:null},totalCount:0}};
      case 'MyTemplates':return {myTemplates:{items:[],pageInfo:{hasNextPage:false,endCursor:null}}};
      case 'Me':return {me:{...user,emailVerifiedAt:createdAt,createdAt}};
      case 'EnvelopeActivity':return {envelopeActivity:{items:[],pageInfo:{hasNextPage:false,endCursor:null}}};
    }
    throw new Error('Unexpected workspace layout operation '+call.operationName);
  });

  await page.goto('/');
  const homeHeader = page.getByRole('banner');
  await expect(homeHeader.getByRole('button',{name:'Account menu'}).locator('img')).toHaveAttribute('src',avatarUrl);
  await expect(homeHeader.getByRole('link',{name:'Log in',exact:true})).toHaveCount(0);
  await expect(homeHeader.getByRole('link',{name:'Sign up',exact:true})).toHaveCount(0);
  await expect(page.getByRole('main').getByRole('link',{name:'Open workspace'}).first()).toBeVisible();

  await page.setViewportSize({width:1920,height:900});
  await page.goto('/dashboard');
  const dashboard = page.locator('.dashboard');
  await expect(dashboard).toBeVisible();
  const dashboardWidth = (await dashboard.boundingBox())!.width;
  expect(dashboardWidth).toBeGreaterThan(1510);
  await page.goto('/settings/profile');
  await expect(page.getByRole('heading',{name:'Personal information'})).toBeVisible();
  expect((await page.locator('.settings-shell').boundingBox())!.width).toBeCloseTo(dashboardWidth, 0);

  await page.goto('/envelopes/'+envelopeId+'/setup#recipients');
  await expect(page.getByRole('heading',{name:'Set up document'})).toBeVisible();
  expect((await page.locator('.envelope-workspace').boundingBox())!.width).toBeCloseTo(dashboardWidth, 0);
  const workspace = page.getByRole('complementary',{name:'Workspace navigation'});
  await expect(workspace.locator('zep-account-avatar img')).toHaveAttribute('src',avatarUrl);
  await expect(page.getByRole('button',{name:'Account menu'}).locator('img')).toHaveAttribute('src',avatarUrl);
  const recipients = page.getByRole('region',{name:'Recipients and signing order'});
  await expect(recipients.getByText(recipient.email)).toBeVisible();
  await expect.poll(()=>page.evaluate(()=>location.hash === '#recipients' && scrollY > 0)).toBe(true);
  await workspace.getByRole('button',{name:'Accessibility',exact:true}).click();
  const drawer = page.getByRole('dialog',{name:'Accessibility preferences'});
  await expect(drawer).toBeVisible();
  expect(Math.round((await drawer.boundingBox())!.x)).toBe(244);
  await drawer.getByRole('button',{name:'Done'}).click();
  await expect(drawer).toBeHidden();
  await expect(workspace.getByRole('button',{name:'Accessibility',exact:true})).toBeFocused();
  await workspace.getByRole('button',{name:'Accessibility',exact:true}).press('Enter');
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await page.getByRole('link',{name:'Envelope overview'}).click();
  await expect(page.getByRole('heading',{name:'Sample agreement',exact:true})).toBeVisible();
  expect((await page.locator('.envelope-workspace').boundingBox())!.width).toBeCloseTo(dashboardWidth, 0);
  await expect(page.getByRole('navigation',{name:'Envelope sections'}).getByRole('link',{name:'Document activity'})).toBeVisible();
});

test('workspace loading placeholders match the page and follow theme and motion preferences', async ({ page, context }) => {
  const documents = Promise.withResolvers<void>();
  const account = Promise.withResolvers<void>();
  await mock(context, async call => {
    switch (call.operationName) {
      case 'RefreshToken': return { accessToken: 'creator-token', user: profile };
      case 'WorkspaceRole': return { workspaceRole: 'USER' };
      case 'MyEnvelopes': {
        await documents.promise;
        return { myEnvelopes: { items: [], pageInfo: { hasNextPage: false, endCursor: null }, totalCount: 0 } };
      }
      case 'Me': {
        await account.promise;
        return { me: { ...profile, emailVerifiedAt: createdAt } };
      }
      default: return undefined;
    }
  });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'no-preference' });
  await page.goto('/documents');
  const tableLoader = page.locator('zep-skeleton[layout="table"]');
  await expect(tableLoader.getByText('Loading documents')).toBeVisible();
  await expect(tableLoader.locator('.placeholder-table-row').first().locator('.skeleton-line')).toHaveCount(4);
  const line = tableLoader.locator('.skeleton-line').first();
  await expect(line).toHaveCSS('animation-name', 'skeleton-sweep');
  const lightFill = await line.evaluate(node => getComputedStyle(node).backgroundColor);
  await page.getByRole('button', { name: 'Switch to dark theme' }).click();
  await expect(page.locator('html')).toHaveClass(/dark/);
  await expect(line).not.toHaveCSS('background-color', lightFill);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(line).toHaveCSS('animation-name', 'none');
  documents.resolve();
  await expect(tableLoader).toHaveCount(0);
  await expect(page.getByText('No documents match these filters.')).toBeVisible();

  await page.goto('/settings/profile');
  const formLoader = page.locator('zep-skeleton[layout="form"]');
  await expect(formLoader.getByText('Loading profile information')).toBeVisible();
  await expect(formLoader.locator('.placeholder-input')).toHaveCount(3);
  account.resolve();
  await expect(formLoader).toHaveCount(0);
  await expect(page.getByRole('heading', { name: 'Personal information' })).toBeVisible();
});
