// All APIs are intercepted: fictional invoices only, no production writes.
const assert = require('node:assert/strict');
const { chromium, webkit, devices } = require('playwright');
const invoice = {_id:'000000000000000000000001', invoiceNo:'QA-PRINT-001', date:'2026-11-29', soldTo:{name:'打印测试',address:'199 Test Avenue'},shipTo:{name:'打印测试'},items:[{description:'白菜',qty:2,unitPrice:3.5,variantLabel:'LB'}],subtotal:7,total:7};
const base = process.env.PRINT_TEST_BASE || 'http://127.0.0.1:4173';
const results=[];
const fs=require('node:fs');
fs.mkdirSync('qa/print-output',{recursive:true});
async function run(browser,name,options={}) {
  const context=await browser.newContext({...options,serviceWorkers:'block'});
  const errors=[];const writes=[];
  await context.addInitScript(()=>{
    localStorage.setItem('admin_token','qa-token');
    window.open=()=>null; // browser popup blocker
    window.print=()=>{window.printCalls=(window.printCalls||0)+1;};
  });
  await context.route('**/api/**',async route=>{
    const req=route.request();if(req.method()!=='GET')writes.push({method:req.method(),path:new URL(req.url()).pathname});
    const path=new URL(req.url()).pathname;
    let data={success:true,users:[],list:[],items:[],nextNo:'QA-NEXT'};
    if(path==='/api/auth/me')data={success:true,user:{role:'admin',name:'QA'}};
    if(path==='/api/admin/invoices')data=req.method()==='POST'?{success:true,invoice}:{success:true,invoices:[invoice]};
    if(path==='/api/admin/invoices/statements')data={success:true,invoices:[invoice],total:7};
    if(path==='/api/admin/invoices/'+invoice._id)data={success:true,invoice};
    await route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  try {
    await page.goto(base+'/admin/invoices.html');
    await page.waitForFunction(()=>document.getElementById('hint').textContent.includes('已加载'));
    await page.locator('#userSelect').evaluate(el=>el.add(new Option('历史客户','000000000000000000000099')));
    await page.locator('#userSelect').selectOption('000000000000000000000099');
    await page.locator('#soldName').fill('未保存的客户');
    await page.locator('[data-k=description]').fill('未保存商品');
    await page.locator('[data-k=qty]').fill('3');
    await page.locator('[data-k=unitPrice]').fill('4.25');
    await page.locator('#btnSearch').click();
    await page.getByRole('button',{name:'打开/打印',exact:true}).click();
    await page.waitForURL(/print_invoice.html/, {timeout:3000});
    await page.waitForFunction(()=>document.getElementById('hint').textContent.includes('可打印'));
    assert.match(await page.locator('#root').textContent(),/QA-PRINT-001/);
    assert.equal(await page.locator('tbody tr').count(),1);
    await page.locator('#btnPrint').click();
    assert.equal(await page.evaluate(()=>window.printCalls),1);
    await page.emulateMedia({media:'print'});
    assert.equal(await page.locator('.bar').isVisible(),false);
    assert.equal(await page.locator('tbody tr').isVisible(),true);
    await page.screenshot({path:`qa/print-output/${name}.png`,fullPage:true});
    if(name==='chromium-desktop')await page.pdf({path:'qa/print-output/invoice.pdf',format:'Letter'});
    await page.emulateMedia({media:'screen'});
    await page.locator('#btnClose').click();await page.waitForURL(/invoices.html/);
    await page.waitForFunction(()=>!history.state?.invoicePrintEditor && document.getElementById('hint').textContent.includes('已加载'));
    assert.equal(await page.locator('#userSelect').inputValue(),'000000000000000000000099');
    assert.equal(await page.locator('#soldName').inputValue(),'未保存的客户');
    assert.equal(await page.locator('[data-k=description]').inputValue(),'未保存商品');
    assert.equal(await page.locator('[data-k=qty]').inputValue(),'3');
    assert.equal(await page.locator('[data-k=unitPrice]').inputValue(),'4.25');
    assert.deepEqual(writes,[]);
    // Exercise native window routing separately without modifying any invoice.
    await page.evaluate(()=>{window.Capacitor={isNativePlatform:()=>true};window.open=(...args)=>{window.nativeOpenArgs=args;return null;};});
    await page.locator('#btnSearch').click();
    await page.getByRole('button',{name:'打开/打印',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>window.nativeOpenArgs),['/admin/print_invoice.html?id='+invoice._id,'_blank','noopener']);
    assert.match(page.url(),/invoices.html$/);
    await page.evaluate(()=>{delete window.Capacitor;window.open=()=>null;});
    // Save is intercepted locally; verify the primary Print button and identity
    // survive a non-BFCache return, so a later Save remains an update (PUT).
    await page.locator('#btnSave').click();
    await page.waitForFunction(()=>!document.getElementById('btnPrint').disabled);
    await page.locator('#btnPrint').click();await page.waitForURL(/print_invoice.html/);
    await page.waitForFunction(()=>document.getElementById('hint').textContent.includes('可打印'));
    await page.locator('#btnPrint').click();assert.equal(await page.evaluate(()=>window.printCalls),1);
    await page.locator('#btnClose').click();await page.waitForURL(/invoices.html/);
    await page.waitForFunction(()=>!history.state?.invoicePrintEditor && !document.getElementById('btnPrint').disabled);
    assert.equal(await page.locator('[data-k=description]').inputValue(),'未保存商品');
    await page.locator('#btnSave').click();
    await page.waitForFunction(()=>!document.getElementById('btnSave').disabled);
    assert.deepEqual(writes,[{method:'POST',path:'/api/admin/invoices'},{method:'PUT',path:'/api/admin/invoices/'+invoice._id}]);
    writes.length=0;
    await page.locator('#btnStatementPdf').click();
    await page.waitForURL(/print_statement.html/);
    await page.waitForFunction(()=>document.getElementById('hint').textContent.includes('可打印'));
    await page.locator('#btnPrint').click();
    assert.equal(await page.evaluate(()=>window.printCalls),1);
    assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
    results.push({name,pass:true});
  }catch(e){results.push({name,pass:false,error:e.message});}
  finally{await context.close();}
}
(async()=>{
 for(const [engine,type] of Object.entries({chromium,webkit})){
  const browser=await type.launch(engine==='chromium'?{args:['--disable-features=BackForwardCache']}:{});
  for(const [name,options] of [['phone',{...devices['iPhone 13']}],['ipad',{...devices['iPad (gen 7)']}],['desktop',{viewport:{width:1440,height:1000}}]])await run(browser,engine+'-'+name,options);
  await browser.close();
 }
 fs.writeFileSync('qa/print-output/results.json',JSON.stringify(results,null,2));console.log(JSON.stringify(results,null,2));if(results.some(r=>!r.pass))process.exitCode=1;
})().catch(e=>{console.error(e);process.exitCode=1});
