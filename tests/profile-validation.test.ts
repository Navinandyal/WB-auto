import test from 'node:test';
import assert from 'node:assert/strict';
import {isValidPersonName,isValidEmailSyntax} from '../src/server/profile-validation.ts';
test('profile names permit real name separators and Indian scripts, reject numbers/special symbols',()=>{
  for(const name of ['Sohan Katageri','Hermione Granger',"Anne-Marie O'Neil",'डॉ. सीमा पाटील'])assert.equal(isValidPersonName(name),true,name);
  for(const name of ['Hermione@Granger#123','Owner123','','A','12345','@Admin'])assert.equal(isValidPersonName(name),false,name);
});
test('profile email checks domain labels and local syntax without rejecting legitimate subdomains',()=>{
  for(const email of ['admin@greetsync.com','owner+test@aikyam.co.in','admin@greetsync.comlocal.com'])assert.equal(isValidEmailSyntax(email),true,email);
  for(const email of ['admin@-example.com','admin@example-.com','admin@example..com','admin@@example.com','admin@example.c','admin@example.123','admin..name@example.com','admin@example.com/extra','admin@exa_mple.com'])assert.equal(isValidEmailSyntax(email),false,email);
});
