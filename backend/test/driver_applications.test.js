import test from 'node:test';
import assert from 'node:assert/strict';
import express from 'express';
import jwt from 'jsonwebtoken';
import { createApplicationRouter, createAdminApplicationRouter, validateApplication } from '../src/routes/driver_applications.js';

const valid = {name:'Demo applicant',phone:'+1 (929) 555-0100',area:'Queens',availability:'Weekends',consent:true};
test('validates consent, input types, limits and normalizes US telephone', () => {
  assert.equal(validateApplication(valid).phone,'9295550100');
  for (const change of [{consent:false},{name:{$ne:null}},{phone:'invalid'},{area:''},{availability:'x'.repeat(301)}]) assert.equal(validateApplication({...valid,...change}),null);
});
test('public submission, duplicate privacy, admin authorization and review validation', async () => {
  process.env.JWT_SECRET='local-test-secret-not-for-deployment';
  let writes=0;
  const Model={updateOne:async(filter,update,options)=>{writes++;assert.equal(filter.phone,'9295550100');assert.equal(update.$setOnInsert.status,'pending');assert.equal(options.upsert,true);},findByIdAndUpdate:async()=>null};
  const app=express();app.use(express.json());app.use('/apply',createApplicationRouter(Model));app.use('/admin',createAdminApplicationRouter(Model));
  const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  const request=(path,method='GET',body,role)=>fetch(base+path,{method,headers:{'Content-Type':'application/json',...(role?{Authorization:'Bearer '+jwt.sign({id:'507f1f77bcf86cd799439011',role},process.env.JWT_SECRET)}:{})},...(body?{body:JSON.stringify(body)}:{})});
  try {
    assert.equal((await request('/apply','POST',{...valid,consent:false})).status,400);
    const first=await request('/apply','POST',valid);assert.equal(first.status,202);const expected=await first.json();
    Model.updateOne=async()=>{const error=new Error('duplicate');error.code=11000;throw error;};
    assert.deepEqual(await (await request('/apply','POST',valid)).json(),expected);
    assert.equal(writes,1);
    assert.equal((await request('/admin')).status,401);
    assert.equal((await request('/admin','GET',null,'driver')).status,403);
    assert.equal((await request('/admin?status=invalid','GET',null,'admin')).status,400);
    assert.equal((await request('/admin/not-an-id','PATCH',{status:'closed'},'admin')).status,400);
    assert.equal((await request('/admin/507f1f77bcf86cd799439011','PATCH',{status:'approved'},'admin')).status,400);
    assert.equal((await request('/admin/507f1f77bcf86cd799439011','PATCH',{status:'closed'},'admin')).status,404);
    Model.updateOne=async()=>{throw Error('database unavailable');};
    assert.equal((await request('/apply','POST',valid)).status,503);
    await request('/apply','POST',valid);
    assert.equal((await request('/apply','POST',valid)).status,429);
  } finally {await new Promise(resolve=>server.close(resolve));}
});
