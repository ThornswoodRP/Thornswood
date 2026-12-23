'use strict';

const fs = require('fs');
const path = require('path');
const { FOR_BOT, FROM_BOT } = require('./base');
const { putJson } = require('./store');
const { reportLine } = require('./limits');

const REQUESTS = path.join(FOR_BOT, 'staff-announcements.json');
const RECEIPTS = path.join(FROM_BOT, 'staff-announcement-receipts.json');
const KEEP = 100;
const STORE_MAX = 1000;
const DAY = 86400000;
const MAX_LEAD = 30 * DAY;
const SEND_WINDOW = 15 * 60000;
const ID = /^[a-zA-Z0-9_-]{8,100}$/;

function read(pathname, shape) {
  try { const o=JSON.parse(fs.readFileSync(pathname,'utf8')); return shape(o) ? o : null; }
  catch(e) { return e.code === 'ENOENT' ? (pathname===REQUESTS?[]:{}) : null; }
}
function safeRow(r) {
  return r && ID.test(r.id) && ['main','dev'].includes(r.realm) && typeof r.byId==='string' &&
    typeof r.text==='string' && Number.isSafeInteger(r.when) && Number.isSafeInteger(r.requestedWhen) &&
    ['queued','cancelled','failed'].includes(r.state);
}
function canCancel(row, w, now, receipt) {
  return row.state==='queued' && !receipt && row.when>now && (row.byId===w.id || w.admin || w.council);
}
function display(row, receipts, w, now) {
  const receipt=receipts[row.realm+':'+row.id];
  let state=row.state, why=row.why||'', sentAt=0;
  if (receipt?.state==='sent' && typeof receipt.message==='string') {state='sent';sentAt=Number(receipt.sentAt)||0;why='';}
  else if (receipt?.state==='pending') {state='pending';why='Discord delivery is awaiting a confirmed receipt.';}
  else if (receipt?.state==='failed') {state='failed';why='Discord delivery could not be confirmed.';}
  else if (state==='queued' && now>row.when+SEND_WINDOW) {state='expired';why='The announcement expired before delivery.';}
  return {id:row.id,byProfileId:row.byProfileId,name:row.name,text:row.text,when:row.when,state,why,sentAt,
    channel:row.realm==='main'?'#announcements':'#staff-updates',canCancel:canCancel(row,w,now,receipt)};
}
function sweep(rows,now) {return rows.filter(r=>r.when+MAX_LEAD>now).slice(-STORE_MAX);}
function staffAnnouncement(srv,w,ask,now) {
  const source=read(REQUESTS, o=>Array.isArray(o)&&o.every(safeRow));
  const receipts=read(RECEIPTS,o=>o&&typeof o==='object'&&!Array.isArray(o));
  if(!source || !receipts) return {code:503,error:'Announcement queue or receipt state is unavailable.'};
  const rows=sweep(source,now), act=String(ask.act||'');
  const shown=r=>display(r,receipts,w,now);
  if(act==='list') {
    const found=rows.filter(r=>r.realm===srv).map(shown).sort((a,b)=>{
      const waiting=x=>['queued','pending'].includes(x.state)?0:1;
      return waiting(a)-waiting(b) || b.when-a.when;
    }).slice(0,KEEP);
    return {code:200,body:{ok:true,rows:found,channel:srv==='main'?'#announcements':'#staff-updates'}};
  }
  if(!['queue','status','cancel'].includes(act)||typeof ask.id!=='string'||!ID.test(ask.id)) return {code:400,error:'Invalid announcement request.'};
  const prior=rows.find(r=>r.id===ask.id&&r.realm===srv);
  if(act==='status') return prior ? {code:200,body:{ok:true,...shown(prior)}} : {code:404,error:'Announcement unavailable.'};
  if(act==='cancel') {
    if(!prior)return {code:404,error:'Announcement unavailable.'};
    if(!canCancel(prior,w,now,receipts[srv+':'+prior.id]))return {code:409,error:'This announcement cannot be cancelled.'};
    prior.state='cancelled';
    return putJson(REQUESTS,rows)?{code:200,body:{ok:true,...shown(prior)}}:{code:503,error:'Could not save cancellation.'};
  }
  const text=typeof ask.text==='string'?reportLine(ask.text,300):'';
  const when=ask.when===0?now:Number(ask.when);
  if(!text || ask.text.length>300 || !Number.isSafeInteger(ask.when) || !Number.isSafeInteger(when))return {code:400,error:'Enter a valid announcement and time.'};
  if(prior) {
    if(prior.byId!==w.id||prior.text!==text||prior.requestedWhen!==ask.when)return {code:409,error:'Announcement identifier already used.'};
    return {code:200,body:{ok:true,...shown(prior)}};
  }
  if(ask.when!==0&&(when<now+10000||when>now+MAX_LEAD))return {code:400,error:'Schedule at least ten seconds ahead, within thirty days.'};
  if(rows.filter(r=>r.realm===srv&&r.byId===w.id&&r.createdAt>now-60000).length>=5)return {code:429,error:'Wait before creating more announcements.'};
  if(rows.length>=STORE_MAX)return {code:503,error:'The announcement queue is full.'};
  const row={id:ask.id,realm:srv,byId:w.id,byProfileId:ask.byProfileId,name:reportLine(w.name,60),text,
    when,requestedWhen:ask.when,createdAt:now,state:'queued'};
  rows.push(row);
  return putJson(REQUESTS,rows)?{code:200,body:{ok:true,...shown(row)}}:{code:503,error:'Could not save announcement.'};
}
/*
  What a game server says about its events (events-register.ts): the day
  before and ten minutes before, into the same Discord queue. The server hands
  one over on every turn while it is due, and its id lets it in once.
*/
function eventReminders(srv,due,now) {
  if(!Array.isArray(due)||!due.length)return true;
  const source=read(REQUESTS,o=>Array.isArray(o)&&o.every(safeRow));
  if(!source)return false;
  const rows=sweep(source,now), before=rows.length;
  for(const r of due.slice(0,20)) {
    const text=r&&typeof r.text==='string'?reportLine(r.text,300):'';
    if(!text||typeof r.id!=='string'||!/^[a-f0-9]{32}$/.test(r.id)||!Number.isSafeInteger(r.when)||r.when>now||now>r.when+SEND_WINDOW)continue;
    const id='event-'+r.id;
    if(rows.length>=STORE_MAX||rows.some(x=>x.realm===srv&&x.id===id))continue;
    rows.push({id,realm:srv,byId:'events',byProfileId:0,name:reportLine(String(r.name||''),60),text,when:r.when,requestedWhen:r.when,createdAt:now,state:'queued'});
  }
  return rows.length===before||putJson(REQUESTS,rows);
}
function sweepAnnouncements(now) {
  const rows=read(REQUESTS,o=>Array.isArray(o)&&o.every(safeRow));
  if(!rows)return 0;
  const kept=sweep(rows,now);
  return kept.length!==rows.length && putJson(REQUESTS,kept) ? rows.length-kept.length : 0;
}
module.exports={staffAnnouncement,eventReminders,sweepAnnouncements};
