'use strict';

// Run an isolated review copy of this checkout's website.
// Usage: node scripts/dev/Preview-Site.js public|admin|staff|hosted [port]
// The synthetic staff profiles have no connection to production accounts.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');
const { ORIGIN,COOKIE,SESSION_MS,gateway } = require('../../site/lib/preview-access');

const role = process.argv[2] || 'public';
const port = Number(process.argv[3] || {public:43932, admin:43933, staff:43934, hosted:43935}[role]);
if (!['public','admin','staff','hosted'].includes(role) || !Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error('Choose public, admin, staff or hosted and an unused port between 1024 and 65535.');
}

if (process.argv[4] !== '--isolated-child') {
  const repo = path.resolve(__dirname, '..', '..');
  const common = execFileSync('git', ['rev-parse','--path-format=absolute','--git-common-dir'], {cwd:repo}).toString('utf8').trim();
  const scratch = path.join(path.dirname(common),'temp');
  fs.mkdirSync(scratch,{recursive:true});
  const folder = fs.mkdtempSync(path.join(scratch,'thornswood-preview-'));
  const source = execFileSync('git', ['ls-files','-z','--','site/server.js','site/lib',
    'site/public','site/data/site','site/data/help.md','site/data/tests.md'], {cwd:repo}).toString('utf8').split('\0').filter(Boolean);
  // Only tracked application source and written docs. Never copy a site's
  // config, account data, logs, uploads, feed, credentials or symlinks.
  for (const relative of source) {
    const file = path.resolve(repo, relative);
    if (!file.startsWith(path.join(repo,'site') + path.sep) || !fs.lstatSync(file).isFile()) {
      throw new Error('Preview source is not an ordinary tracked site file: ' + relative);
    }
    const target = path.join(folder, relative);
    fs.mkdirSync(path.dirname(target), {recursive:true});
    fs.copyFileSync(file,target);
  }
  const child = spawn(process.execPath, [__filename,role,String(port),'--isolated-child',
    path.join(folder,'site')], {stdio:'inherit',env:{...process.env}});
  console.log('Isolated scratch copy: ' + folder);
  const stop = () => child.kill();
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
  child.once('exit', (code, signal) => {
    if (typeof code === 'number') process.exitCode = code;
    else if (signal !== 'SIGTERM' && signal !== 'SIGINT') process.exitCode = 1;
  });
} else {
  const root = path.resolve(process.argv[5]);
  const expectedRoot = path.dirname(root);
  const repo = path.resolve(__dirname,'..','..');
  const common = execFileSync('git', ['rev-parse','--path-format=absolute','--git-common-dir'], {cwd:repo}).toString('utf8').trim();
  if (path.dirname(expectedRoot) !== path.join(path.dirname(common),'temp') ||
      !path.basename(expectedRoot).startsWith('thornswood-preview-') ||
      path.basename(root) !== 'site' || fs.existsSync(path.join(root, 'config.json'))) {
    throw new Error('Preview child requires a newly created isolated scratch folder.');
  }
  const fixture = path.join(root,'fixtures');
  fs.mkdirSync(fixture,{recursive:true});
  const secret = crypto.randomBytes(32).toString('hex');
  const identities = {admin:{id:'100000000000000001',name:'Preview Administrator'},staff:{id:'100000000000000002',name:'Preview Staff'}};
  const hostedAccess = role === 'hosted' ? gateway(process.env.THORNSWOOD_PREVIEW_SIGNING_KEY) : null;
  delete process.env.THORNSWOOD_PREVIEW_SIGNING_KEY;
  const guild = '100000000000000009';
  Object.assign(process.env, {
    THORNSWOOD_DOCS_PORT:String(port), THORNSWOOD_DOCS_LOCAL:'1', THORNSWOOD_DOCS_EXPOSE:'0',
    THORNSWOOD_GITHUB_API:'http://127.0.0.1:1', THORNSWOOD_SERVER_LOG:path.join(fixture,'server.log'),
    THORNSWOOD_DEV_SERVER_LOG:path.join(fixture,'dev-server.log'), THORNSWOOD_CHAT_DIR:path.join(fixture,'chat'),
    THORNSWOOD_DEV_CHAT_DIR:path.join(fixture,'dev-chat'), THORNSWOOD_DEPLOYS_DIR:path.join(fixture,'deploys'),
    THORNSWOOD_SITE_GITHUB_TOKEN:path.join(fixture,'no-token.json'), THORNSWOOD_VOICE_PORT_MAIN:'1',
    THORNSWOOD_VOICE_PORT_DEV:'1', THORNSWOOD_TRUSTED_PROXIES:''
  });
  fs.writeFileSync(path.join(root,'config.json'), JSON.stringify({
    password:crypto.randomBytes(32).toString('hex'),secret,passKey:crypto.randomBytes(32).toString('hex'),
    gameCheckPort:1,onlineFile:path.join(fixture,'online.json'),open:false,botKey:'',admins:[],
    discord:role === 'public' ? {} : {clientId:'fixture',clientSecret:'fixture',botToken:'fixture',guildId:guild,invite:''}
  }));

  // Keep external service calls inside the fixture. The site still performs
  // its own normal standing and role checks against these invented records.
  const { EventEmitter } = require('events');
  const http = require('http'), https = require('https');
  const base = '/api/v10/guilds/' + guild;
  const members = Object.entries(identities).map(([grant,{id,name}]) => ({nick:name,roles:[grant],user:{id,username:name,global_name:name}}));
  function offlineRequest(options, callback) {
    const request = new EventEmitter();
    request.setTimeout = () => request;
    request.destroy = () => {};
    request.write = () => true;
    request.end = () => setImmediate(() => {
      const p = options.path;
      const data = role === 'public' || options.hostname !== 'discord.com' ? null
        : p === base ? {id:guild,name:'Fixture guild'}
        : p === base + '/roles' ? [{id:'admin',name:'Owner'},{id:'staff',name:'Gamemaster'}]
        : p === base + '/members?limit=1000' ? members
        : members.find(m=>p===base+'/members/'+m.user.id) || null;
      if (data === null) return request.emit('error',new Error('External service disabled for preview'));
      const res = new EventEmitter();
      Object.assign(res,{statusCode:200,headers:{},complete:true,setEncoding:()=>{},resume:()=>{}});
      callback(res);
      res.emit('data',Buffer.from(JSON.stringify(data)));
      res.emit('end');
    });
    return request;
  }
  https.request = offlineRequest;
  https.get = (options, callback) => {const req=offlineRequest(options,callback);req.end();return req;};
  http.request = offlineRequest;
  http.get = https.get;
  globalThis.fetch = async function () { throw new Error('External fetch disabled for preview'); };

  const createServer = http.createServer;
  http.createServer = listener => createServer.call(http, (req,res) => {
    const host = String(req.headers.host || '');
    const local = /^(?:127\.0\.0\.1|localhost)(?::[0-9]+)?$/.test(host) &&
      req.socket.remoteAddress === '127.0.0.1' && !req.headers['x-forwarded-for'] && !req.headers.forwarded;
    const url = new URL(req.url,'http://127.0.0.1:' + port);
    const route = url.pathname;
    let grant=role;
    if (hostedAccess) {
      // Dedicated loopback reverse proxy must preserve this exact public host.
      // A fresh preview credential is mandatory even for the public pages.
      const hostOk = host === new URL(ORIGIN).host && req.socket.remoteAddress === '127.0.0.1';
      if (!hostOk) { res.writeHead(403,{'cache-control':'no-store'}); return res.end('Preview host required.'); }
      if (route === '/enter' && req.method === 'POST') {
        if (!['https://thornswood.net','https://www.thornswood.net'].includes(req.headers.origin) || !/^application\/x-www-form-urlencoded(?:;|$)/.test(String(req.headers['content-type']||''))) {
          res.writeHead(403,{'cache-control':'no-store'}); return res.end('Preview entrance refused.');
        }
        let data='';
        req.on('data',chunk=>{ data += chunk; if (data.length>2048) req.destroy(); });
        req.on('end',()=>{
          const ticket=new URLSearchParams(data).get('ticket');
          const credential=hostedAccess.redeem(ticket);
          if (!credential) {res.writeHead(403,{'cache-control':'no-store'});return res.end('Preview ticket invalid, used or expired.');}
          res.writeHead(303,{'location':'/','cache-control':'no-store','referrer-policy':'no-referrer','set-cookie':COOKIE+'='+credential+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+Math.floor(SESSION_MS/1000)});
          return res.end();
        });
        return;
      }
      grant=hostedAccess.session(req.headers.cookie);
      if (!grant) {res.writeHead(403,{'cache-control':'no-store','content-type':'text/plain'});return res.end('Open the preview through the signed-in production staff entry.');}
      // The site would ordinarily cache public pages. An authenticated preview
      // cannot place even fixture HTML in a shared proxy cache.
      const writeHead = res.writeHead.bind(res);
      res.writeHead = (status, headers={}) => {for (const key of Object.keys(headers)) if (/^cache-control$|^cloudflare-cdn-cache-control$|^cdn-cache-control$/i.test(key)) delete headers[key];return writeHead(status,{...headers,'Cache-Control':'private, no-store'});};
    }
    const page = /^\/(?:$|world$|rules$|classes$|roadmap$|gallery$|news$|downloads$|join$|known$|help$|privacy$|terms$|cookies$|credits$|report$|[\w.-]+\.(?:js|css|webp|mp4|jpg|png|woff2|ico|webm|svg|txt)$)/.test(route);
    const publicApi = /^\/api\/(?:hello|public(?:\/status)?|downloads|gallery(?:\/who)?|roadmap|page\/[a-z-]+)$/.test(route);
    const fixturePage = grant !== 'public' && /^\/(?:hub|uploads|linked|sessions|inbox|economy|ledger|live)$/.test(route);
    const fixtureApi = grant !== 'public' && /^\/api\/(?:all|gallery\/(?:pending|reports|mine)|economy|ledger|staff\/(?:live|records|takeback))$/.test(route);
    if ((!local && !hostedAccess) || !['GET','HEAD'].includes(req.method) || !(page || publicApi || fixturePage || fixtureApi)) {
      res.writeHead(403,{'content-type':'text/plain','cache-control':'no-store'});
      res.end('Read-only isolated website preview. No live account or write is available.');
      return;
    }
    delete req.headers.authorization;
    delete req.headers.cookie;
    if (grant !== 'public') {
      const {id,name}=identities[grant];
      const value = id + '|' + name + '|' + Date.now();
      const sig = crypto.createHmac('sha256',secret).update(value).digest('hex').slice(0,32);
      req.headers.cookie = 'twa=' + encodeURIComponent(value + '|' + sig);
    }
    res.setHeader('X-Robots-Tag','noindex, nofollow');
    return listener(req,res);
  });
  require(path.join(root,'server.js'));
}
