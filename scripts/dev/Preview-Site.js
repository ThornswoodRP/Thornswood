'use strict';

// Run an isolated review copy of this checkout's website.
// Usage: node scripts/dev/Preview-Site.js public|member|admin|staff [port]
// public is signed out; the other three are signed in as somebody invented.
// Every page has invented data on it (preview-fixtures.js). What is pressed
// changes only the scratch copy, which goes when the preview stops.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFileSync, spawn } = require('child_process');

const role = process.argv[2] || 'public';
const port = Number(process.argv[3] || {public:43932, admin:43933, staff:43934, member:43935}[role]);
if (!['public','member','admin','staff'].includes(role) || !Number.isInteger(port) || port < 1024 || port > 65535) {
  throw new Error('Choose public, member, admin or staff and an unused port between 1024 and 65535.');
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
    fs.rmSync(folder, {recursive:true, force:true});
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
  // Something for the site to find where the game server would be.
  const gamePort = port + 100;
  require('net').createServer((s) => s.destroy()).listen(gamePort,'127.0.0.1').unref();
  const fixtures = require('./preview-fixtures.js');
  fixtures.fill(root, fixture, Date.now());
  const id = {admin:'100000000000000001', staff:'100000000000000002'}[role] || '200000000000000001';
  const name = {admin:'Halvard', staff:'Edda'}[role] || 'Corvus';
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
    gameCheckPort:gamePort,onlineFile:path.join(fixture,'online.json'),open:false,botKey:'',admins:[],
    discord:role === 'public' ? {invite:'https://discord.gg/preview'} : {clientId:'fixture',clientSecret:'fixture',botToken:'fixture',guildId:guild,invite:'https://discord.gg/preview'}
  }));

  // Keep external service calls inside the fixture. The site still performs
  // its own normal standing and role checks against these invented records.
  const { EventEmitter } = require('events');
  const http = require('http'), https = require('https');
  const base = '/api/v10/guilds/' + guild;
  const member = { nick:name,roles:[role],user:{id,username:name,global_name:name} };
  // Asked as (options, answer), or as (address, options, answer).
  function offlineRequest(options, ...rest) {
    const callback = rest.pop();
    if (typeof options === 'string') options = { hostname:new URL(options).hostname, path:new URL(options).pathname };
    const request = new EventEmitter();
    request.setTimeout = () => request;
    request.destroy = () => {};
    request.write = () => true;
    request.end = () => setImmediate(() => {
      const p = options.path;
      const data = options.hostname !== 'discord.com' ? fixtures.github(p)
        : role === 'public' ? null
        : p === base ? {id:guild,name:'Fixture guild'}
        : p === base + '/roles' ? [{id:'admin',name:'Owner'},{id:'staff',name:'Gamemaster'},{id:'member',name:'Playtester'}]
        : p === base + '/members?limit=1000' ? [member]
        : p === base + '/members/' + id ? member : null;
      if (data === null || data === undefined) return request.emit('error',new Error('External service disabled for preview'));
      const res = new EventEmitter();
      Object.assign(res,{statusCode:data.moved ? 302 : 200,headers:data.moved ? {location:data.moved} : {},complete:true,setEncoding:()=>{},resume:()=>{}});
      callback(res);
      res.emit('data',Buffer.from(JSON.stringify(data)));
      res.emit('end');
    });
    return request;
  }
  https.request = offlineRequest;
  https.get = (...asked) => {const req=offlineRequest(...asked);req.end();return req;};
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
    const page = /^\/(?:$|world$|rules$|classes$|roadmap$|gallery$|news$|downloads$|join$|known$|help$|privacy$|terms$|cookies$|credits$|report$|[\w.-]+\.(?:js|css|webp|mp4|jpg|png|woff2|ico|webm|svg|txt)$)/.test(route);
    const publicApi = /^\/api\/(?:hello|public(?:\/status)?|downloads|gallery(?:\/who)?|releases|report\/form|page\/[a-z-]+)$/.test(route) || /^\/shot\/[a-z0-9._-]+$/.test(route);
    const fixturePage = route === '/hub' || role !== 'public' && /^\/(?:hub(?:\/roadmap)?|uploads|linked|sessions|inbox|economy|ledger|live|up\/[a-z0-9._-]+)$/.test(route);
    const fixtureApi = role !== 'public' && /^\/api\/(?:all|economy|ledger|roadmap|staff\/[a-z-]+|inbox(?:\/reply)?|session-(?:logs|keep|looked)|gallery\/[a-z\/]+|report|logout)$/.test(route);
    if (!local || !(['GET','HEAD'].includes(req.method) || fixtureApi) || !(page || publicApi || fixturePage || fixtureApi)) {
      res.writeHead(403,{'content-type':'text/plain','cache-control':'no-store'});
      res.end('This preview has no such address.');
      return;
    }
    delete req.headers.authorization;
    delete req.headers.cookie;
    if (role !== 'public') {
      const value = id + '|' + name + '|' + Date.now();
      const sig = crypto.createHmac('sha256',secret).update(value).digest('hex').slice(0,32);
      req.headers.cookie = 'twa=' + encodeURIComponent(value + '|' + sig);
    }
    res.setHeader('X-Robots-Tag','noindex, nofollow');
    return listener(req,res);
  });
  require(path.join(root,'server.js'));
  fixtures.world(require(path.join(root,'lib','live.js')));
}
