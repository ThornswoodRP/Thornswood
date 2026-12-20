'use strict';
// Hosted copy starts from a deploy-time, read-only allowlisted snapshot.
const fs=require('fs');
const path=require('path');
const root=path.join(__dirname,'site');
const crypto=require('crypto');
const port=43935;
const {ORIGIN,COOKIE,SESSION_MS,gateway}=require('./site/lib/preview-access');
const access=gateway(fs.readFileSync('C:\\Thornswood-Preview-Secrets\\key.txt','utf8').trim());
const fixture=path.join(root,'fixtures');
fs.mkdirSync(fixture,{recursive:true});
const secret=crypto.randomBytes(32).toString('hex');
const ids={admin:{id:'100000000000000001',name:'Preview Administrator'},staff:{id:'100000000000000002',name:'Preview Staff'}};
const guild='100000000000000009';
Object.assign(process.env,{
  THORNSWOOD_DOCS_PORT:String(port),THORNSWOOD_DOCS_LOCAL:'1',THORNSWOOD_DOCS_EXPOSE:'0',
  THORNSWOOD_GITHUB_API:'http://127.0.0.1:1',THORNSWOOD_SERVER_LOG:path.join(fixture,'server.log'),
  THORNSWOOD_DEV_SERVER_LOG:path.join(fixture,'dev-server.log'),THORNSWOOD_CHAT_DIR:path.join(fixture,'chat'),
  THORNSWOOD_DEV_CHAT_DIR:path.join(fixture,'dev-chat'),THORNSWOOD_DEPLOYS_DIR:path.join(fixture,'deploys'),
  THORNSWOOD_SITE_GITHUB_TOKEN:path.join(fixture,'no-token.json'),THORNSWOOD_VOICE_PORT_MAIN:'1',
  THORNSWOOD_VOICE_PORT_DEV:'1',THORNSWOOD_TRUSTED_PROXIES:''
});
fs.writeFileSync(path.join(root,'config.json'),JSON.stringify({password:crypto.randomBytes(32).toString('hex'),secret,
  passKey:crypto.randomBytes(32).toString('hex'),gameCheckPort:1,onlineFile:path.join(fixture,'online.json'),
  open:false,botKey:'',admins:[],discord:{clientId:'fixture',clientSecret:'fixture',botToken:'fixture',guildId:guild,invite:''}}));
const {EventEmitter}=require('events');
const http=require('http'),https=require('https');
const base='/api/v10/guilds/'+guild;
const members=Object.entries(ids).map(([role,person])=>({nick:person.name,roles:[role],user:{id:person.id,username:person.name,global_name:person.name}}));
function offlineRequest(options,callback){
  const request=new EventEmitter();request.setTimeout=()=>request;request.destroy=()=>{};request.write=()=>true;
  request.end=()=>setImmediate(()=>{
    const p=options.path;
    const data=options.hostname!=='discord.com'?null:p===base?{id:guild,name:'Fixture guild'}:
      p===base+'/roles'?[{id:'admin',name:'Owner'},{id:'staff',name:'Gamemaster'}]:
      p===base+'/members?limit=1000'?members:members.find(m=>p===base+'/members/'+m.user.id)||null;
    if(data===null)return request.emit('error',new Error('External service disabled for preview'));
    const res=new EventEmitter();Object.assign(res,{statusCode:200,headers:{},complete:true,setEncoding:()=>{},resume:()=>{}});
    callback(res);res.emit('data',Buffer.from(JSON.stringify(data)));res.emit('end');
  });return request;
}
https.request=offlineRequest;https.get=(options,callback)=>{const req=offlineRequest(options,callback);req.end();return req;};
http.request=offlineRequest;http.get=https.get;
globalThis.fetch=async()=>{throw Error('External fetch disabled for preview');};
const createServer=http.createServer;
http.createServer=listener=>createServer.call(http,(req,res)=>{
  const deny=()=>{res.writeHead(403,{'content-type':'text/plain','cache-control':'no-store'});res.end('Read-only isolated website preview.');};
  if(req.headers.host!==new URL(ORIGIN).host||req.socket.remoteAddress!=='127.0.0.1')return deny();
  const parsed=new URL(req.url,ORIGIN);
  if(parsed.origin!==ORIGIN)return deny();
  const route=parsed.pathname;
  if(route==='/enter'&&req.method==='POST'){
    if(!['https://thornswood.net','https://www.thornswood.net'].includes(req.headers.origin)||!/^application\/x-www-form-urlencoded(?:;|$)/.test(String(req.headers['content-type']||'')))return deny();
    let data='';req.on('data',chunk=>{data+=chunk;if(data.length>2048)req.destroy();});
    req.on('end',()=>{const session=access.redeem(new URLSearchParams(data).get('ticket'));if(!session)return deny();
      res.writeHead(303,{'location':'/','cache-control':'no-store','referrer-policy':'no-referrer','set-cookie':COOKIE+'='+session+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+Math.floor(SESSION_MS/1000)});res.end();});return;
  }
  const role=access.session(req.headers.cookie);if(!role||!['GET','HEAD'].includes(req.method))return deny();
  const page=/^\/(?:$|world$|rules$|classes$|roadmap$|gallery$|news$|downloads$|join$|known$|help$|privacy$|terms$|cookies$|credits$|report$|[\w.-]+\.(?:js|css|webp|mp4|jpg|png|woff2|ico|webm|svg|txt)$)/.test(route);
  const publicApi=/^\/api\/(?:hello|public(?:\/status)?|downloads|gallery(?:\/who)?|roadmap|page\/[a-z-]+)$/.test(route);
  const fixturePage=/^\/(?:hub|uploads|linked|sessions|inbox|economy|ledger|live)$/.test(route);
  const fixtureApi=/^\/api\/(?:all|gallery\/(?:pending|reports|mine)|economy|ledger|staff\/(?:live|records|takeback))$/.test(route);
  if(!(page||publicApi||fixturePage||fixtureApi))return deny();
  delete req.headers.authorization;delete req.headers.cookie;
  const {id,name}=ids[role];const value=id+'|'+name+'|'+Date.now();
  const sig=crypto.createHmac('sha256',secret).update(value).digest('hex').slice(0,32);
  req.headers.cookie='twa='+encodeURIComponent(value+'|'+sig);
  const writeHead=res.writeHead.bind(res);
  res.writeHead=function(status,reason,headers){
    const values=typeof reason==='object'?reason:headers||{};
    for(const key of Object.keys(values)){
      const lower=key.toLowerCase();
      if(lower==='cache-control'||lower==='set-cookie'||lower==='content-security-policy')delete values[key];
      if(lower==='location'){
        const redirect=new URL(String(values[key]),ORIGIN);
        if(redirect.origin!==ORIGIN)values[key]='/';
      }
    }
    res.removeHeader('set-cookie');res.setHeader('cache-control','private, no-store');res.setHeader('Content-Security-Policy',res.cspNonce&&/^[a-z0-9+/=_-]+$/i.test(res.cspNonce)?policy.replace("script-src 'self'","script-src 'self' 'nonce-"+res.cspNonce+"'"):policy);
    return typeof reason==='string'?writeHead(status,reason,values):writeHead(status,values);
  };
  res.setHeader('X-Robots-Tag','noindex, nofollow');res.setHeader('Referrer-Policy','no-referrer');
  const policy="default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; connect-src 'self'; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";
  res.setHeader('Content-Security-Policy',policy);
  return listener(req,res);
});
require(path.join(root,'server.js'));
