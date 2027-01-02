// The block begins in npc-fight-moves.ts, with npc-boss-moves.ts between.
// Shared navigation keeps a spatial index and verifies each reciprocal edge.
// External links are resolved through the winning record's master mapping.
// Each NAVM is kept as its NVNM vertex and triangle bytes. A triangle becomes
// an object only when locating, linking or routing reaches it, and the tile
// index holds packed numbers, so the cast's navigation costs bytes per
// triangle instead of an object each (#2005).
function npcTriangleFlags(geometry, index) {
  return geometry.bytes.readUInt16LE(geometry.triangles+index*16+12);
}
function npcTrianglePoints(geometry, index) {
  const b=geometry.bytes,off=geometry.triangles+index*16;
  return [0,2,4].map(j=>{const v=b.readUInt16LE(off+j);return [0,4,8].map(k=>b.readFloatLE(20+v*12+k));});
}
const npcTriangle = {
  get links() {return this.geometry.linksFor(this);},
  get flags() {return npcTriangleFlags(this.geometry,this.index);},
  get edges() {return [6,8,10].map(j=>this.geometry.bytes.readInt16LE(this.geometry.triangles+this.index*16+j));},
  get points() {return npcTrianglePoints(this.geometry,this.index);},
  get center() {const p=this.points;return [0,1,2].map(j=>(p[0][j]+p[1][j]+p[2][j])/3);}
};
const npcPortal = {
  get middle() {const p=this.source.points,e=this.edge;return p[e].map((v,j)=>(v+p[(e+1)%3][j])/2);}
};
// A route leaves its triangles and links in the mesh until the next load.
// Give each object all its fields when it is made so visiting a triangle
// does not allocate a second store for the cached links (#9718).
function NpcTriangle(mesh,index) {
  this.mesh=mesh.id;
  this.index=index;
  this.geometry=mesh.geometry;
  this.cachedLinks=null;
  this.linksVersion=0;
  this.linksComplete=false;
}
NpcTriangle.prototype=npcTriangle;
function NpcPortal(node,source,edge) {
  this.node=node;
  this.source=source;
  this.edge=edge;
}
NpcPortal.prototype=npcPortal;
function* npcReadMeshWork(id, lookup, linksFor) {
  const field = lookup.record.fields.find(f=>f.type === 'NVNM');
  if (!field) throw new Error('Missing NVNM geometry');
  const b = Buffer.from(field.data);
  if (b.length < 24 || b.readUInt32LE(0) !== 12) throw new Error('Unsupported NVNM geometry');
  const nv = b.readUInt32LE(16), at = 20 + nv*12;
  if (nv > 65536 || at+4 > b.length) throw new Error('Invalid nav vertices');
  const nt = b.readUInt32LE(at);
  if (nt > 32768 || at+4+nt*16 > b.length) throw new Error('Invalid nav triangles');
  for(let i=0;i<nv;i++) {
    const p=[0,4,8].map(j=>b.readFloatLE(20+i*12+j));
    if(!p.every(Number.isFinite)) throw new Error('Nonfinite nav geometry');
    if(i%128===127) yield {cost:128};
  }
  yield {cost:nv%128};
  for(let index=0;index<nt;index++) {
    const off = at+4+index*16;
    if ([0,2,4].some(j=>b.readUInt16LE(off+j) >= nv)) throw new Error('Invalid triangle vertex');
    yield {cost:1};
  }
  let off = at+4+nt*16;
  // Three numbers per external edge: type, global mesh and triangle.
  const externals = [];
  if (off+4 <= b.length) {
    const count = b.readUInt32LE(off); off += 4;
    if (count > 100000 || off+count*10 > b.length) throw new Error('Invalid edge links');
    for (let i=0;i<count;i++,off+=10) {
      externals.push(b.readUInt32LE(off),
        lookup.toGlobalRecordId ? lookup.toGlobalRecordId(b.readUInt32LE(off+4)) : b.readUInt32LE(off+4),
        b.readInt16LE(off+8));
      if(i%128===127) yield {cost:128};
    }
  }
  // The triangles a door stands on, each with its door (#10552): what cuts
  // sight and sound while that door is shut. Ten bytes each: the triangle, a
  // word the game keeps for itself, and the door's own form.
  const doors = [];
  if (off+4 <= b.length) {
    const count = b.readUInt32LE(off); off += 4;
    if (count > 100000 || off+count*10 > b.length) throw new Error('Invalid door triangles');
    for (let i=0;i<count;i++,off+=10) {
      const door=b.readUInt32LE(off+6);
      doors.push(b.readUInt16LE(off),lookup.toGlobalRecordId ? lookup.toGlobalRecordId(door) : door);
    }
    yield {cost:Math.min(128,count)};
  }
  // Keep only the vertices and triangles; the rest of the record is not read
  // again. Its own allocation, so a small mesh cannot hold a shared Buffer
  // pool block that also holds the discarded record copies.
  const kept = Buffer.allocUnsafeSlow(at+4+nt*16);
  b.copy(kept,0,0,at+4+nt*16);
  const geometry = {bytes:kept,triangles:at+4,linksFor};
  return {id,count:nt,geometry,externals,doors,nodes:new Map()};
}
function npcExternal(mesh, edge) {
  if (!(edge>=0 && edge*3<mesh.externals.length)) return undefined;
  const e=mesh.externals;
  return {type:e[edge*3],mesh:e[edge*3+1],index:e[edge*3+2]};
}
// The triangle object for one index, made once and then reused, so the same
// triangle is always the same object for routes, links and actors.
function npcTriangleAt(mesh, index) {
  if (!(index>=0 && index<mesh.count)) return undefined;
  let node = mesh.nodes.get(index);
  if (!node) {
    node = new NpcTriangle(mesh,index);
    mesh.nodes.set(index,node);
  }
  return node;
}
function npcSurfaceOf(points, pos) {
  const [a,b,c] = points;
  const area = (b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  if (Math.abs(area)<0.01) return null;
  const u = ((pos[0]-a[0])*(c[1]-a[1])-(pos[1]-a[1])*(c[0]-a[0]))/area;
  const v = ((b[0]-a[0])*(pos[1]-a[1])-(b[1]-a[1])*(pos[0]-a[0]))/area;
  if (u < -0.00001 || v < -0.00001 || u+v > 1.00001) return null;
  return a[2]+u*(b[2]-a[2])+v*(c[2]-a[2]);
}
function npcSurface(node, pos) { return npcSurfaceOf(node.points,pos); }
// A triangle seen edge on from above (a wall face in the navmesh) has no
// ground to stand on: npcSurfaceOf gives it no height, so nothing may route
// onto it (#2072).
function npcHasGround(points) {
  const [a,b,c] = points;
  return Math.abs((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]))>=0.01;
}
// A race that swims and cannot walk (s.swims, from the catalogue, #2067) moves
// on water triangles only: the beds of rivers, lakes and the sea.
function npcWalkable(flags, s) {
  if (flags&(8|32)) return false;
  if (s.swims) return !!(flags&512);
  return !(flags&512) || s.canSwim;
}
// A swimmer stays below the depth it was placed at (s.swimTop), so it only
// swims over a bed at least eight units under that.
function npcSwimRoom(points, s) {
  return !s.swims || Math.max(points[0][2],points[1][2],points[2][2]) <= s.swimTop-8;
}
// The point of a triangle nearest pos across the ground, one unit inside its
// edge so the triangle still contains it, on the triangle's surface.
function npcNearestOn(points, pos) {
  const center=[0,1,2].map(j=>(points[0][j]+points[1][j]+points[2][j])/3);
  let near=[pos[0],pos[1]];
  if (npcSurfaceOf(points,pos)===null) {
    let best=Infinity;
    for (let e=0;e<3;e++) {
      const a=points[e],b=points[(e+1)%3],dx=b[0]-a[0],dy=b[1]-a[1],size=dx*dx+dy*dy;
      const u=size ? Math.max(0,Math.min(1,((pos[0]-a[0])*dx+(pos[1]-a[1])*dy)/size)) : 0;
      const x=a[0]+u*dx,y=a[1]+u*dy,d=Math.hypot(pos[0]-x,pos[1]-y);
      if (d<best) {best=d;near=[x,y];}
    }
    const toward=Math.hypot(center[0]-near[0],center[1]-near[1]);
    if (toward>0) near=near.map((v,j)=>v+(center[j]-v)*Math.min(1,1/toward));
  }
  const z=npcSurfaceOf(points,[near[0],near[1],0]);
  return z===null ? null : [near[0],near[1],z];
}
// The 512-unit tile index. Each tile lists triangle references (mesh slot
// times 32768 plus triangle) in insertion order, in chunks of seven
// references and a link to the next chunk, inside shared blocks of words.
// kept is what carry() gave the previous load of the gamemode (#3296): its
// words, which are only numbers, so the index goes on where it was.
function createNpcNavTiles(kept) {
  const blockWords = 1<<18, blocks = kept ? kept.blocks : [];
  let chunks = kept ? kept.chunks : 0, tiles = kept ? kept.tiles : 0;
  let head = kept ? kept.head : new Uint32Array(1024), tail = kept ? kept.tail : new Uint32Array(1024),
    count = kept ? kept.count : new Uint32Array(1024);
  const key = (x,y) => x>-16384 && x<16384 && y>-16384 && y<16384 ? (x+16384)*32768+(y+16384) : x+':'+y;
  const read = word => blocks[Math.floor(word/blockWords)][word%blockWords];
  const write = (word,value) => { blocks[Math.floor(word/blockWords)][word%blockWords] = value; };
  function chunk() {
    const c = chunks++;
    if (Math.floor(c*8/blockWords) >= blocks.length) blocks.push(new Uint32Array(blockWords));
    return c;
  }
  function grow() {
    if (tiles < head.length) return;
    const larger = old => { const next = new Uint32Array(old.length*2); next.set(old); return next; };
    head = larger(head); tail = larger(tail); count = larger(count);
  }
  function add(cell, x, y, ref) {
    const k = key(x,y);
    let t = cell.get(k);
    if (t === undefined) { grow(); t = tiles++; cell.set(k,t); count[t] = 0; }
    const n = count[t];
    let c;
    if (n === 0) { c = chunk(); head[t] = c; tail[t] = c; }
    else if (n%7 === 0) { c = chunk(); write(tail[t]*8+7,c+1); tail[t] = c; }
    else c = tail[t];
    write(c*8+n%7,ref); count[t] = n+1;
  }
  function refs(cell, x, y) {
    const t = cell.get(key(x,y)), out = [];
    if (t === undefined) return out;
    for (let c = head[t], i = 0, n = count[t]; i < n; i++) {
      if (i && i%7 === 0) c = read(c*8+7)-1;
      out.push(read(c*8+i%7));
    }
    return out;
  }
  function keys(cell) {
    return Array.from(cell.keys(), k => typeof k === 'number' ?
      [Math.floor(k/32768)-16384, k%32768-16384] : k.split(':').map(Number));
  }
  return {cell:() => new Map(), add, refs, keys, stats:() => ({tiles, chunks, blocks:blocks.length}),
    carry:() => ({blocks, chunks, tiles, head, tail, count})};
}
// Navigation for one runtime: banks of nearby meshes, the sliced mesh work,
// the tile index, reciprocal links and floor lookup. ready(bank) runs when a
// bank's last mesh is finished. kept is what carry() gave the previous load
// of the gamemode (#3296): the meshes it read, their tile index, the banks
// and the mesh work still waiting, all of it data.
function createNpcNavigation(api, now, report, ready, kept) {
  const {banks, meshWork, sharedMeshes, meshEntries, cellTiles, slots} = kept ||
    {banks:new Map(), meshWork:[], sharedMeshes:new Map(), meshEntries:new Map(), cellTiles:new Map(), slots:[]};
  const tiles = createNpcNavTiles(kept && kept.tiles);
  let geometryVersion = kept ? kept.geometryVersion : 0;
  // A mesh's triangle objects, and the links cached on them, were made by the
  // previous load's code. They are dropped and made again here when something
  // reaches them, so nothing kept holds a function of that load, and none of
  // that load stays in memory. A mesh whose reading had not finished reads
  // again from its start; reading changes nothing until it finishes.
  if(kept) {
    for(const mesh of slots) {mesh.geometry.linksFor=nodeLinks;mesh.nodes=new Map();}
    for(const job of meshWork) job.work=null;
  }
  const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  function locate(bank,pos,s,lift) {
    let selected=null,best=Infinity;
    for(const ref of tiles.refs(bank.tiles,Math.floor(pos[0]/512),Math.floor(pos[1]/512))) {
      const mesh=slots[Math.floor(ref/32768)],index=ref%32768;
      if(!bank.meshes.has(mesh.id) || !npcWalkable(npcTriangleFlags(mesh.geometry,index),s)) continue;
      const points=npcTrianglePoints(mesh.geometry,index);
      if(!npcSwimRoom(points,s)) continue;
      const z=npcSurfaceOf(points,pos);
      if(z===null) continue;
      const gap=Math.abs(pos[2]-z-(lift || 0));
      // A swimmer is anywhere between the bed and its depth, not on the bed.
      const fits=s.swims && lift===undefined ? pos[2]>=z-1 && pos[2]<=s.swimTop+1 :
        gap < (lift===undefined ? 96 : 2);
      if(fits && gap<best) { selected=ref;best=gap; }
    }
    return selected===null ? null : npcTriangleAt(slots[Math.floor(selected/32768)],selected%32768);
  }
  // The walkable point nearest pos in the bank's meshes, searched outward one
  // ring of 512-unit tiles at a time out to 8192 units (#2067). The game moves
  // an actor placed off its navmesh onto the nearest navmesh the same way.
  // A swimmer's point keeps its height, between the bed and its depth.
  // Sliced like the mesh work: step(begin) reads tiles until four ms have
  // gone, and says whether the search is finished.
  function search(bank,pos,s) {
    const tx=Math.floor(pos[0]/512),ty=Math.floor(pos[1]/512);
    let best=null,r=0,ring=[[0,0]],at=0,done=false;
    function next() {
      r++;ring=[];
      for(let d=-r;d<=r;d++) ring.push([d,-r],[d,r]);
      for(let d=-r+1;d<r;d++) ring.push([-r,d],[r,d]);
      at=0;
    }
    function step(begin) {
      while(!done && now()-begin<4) {
        if(at===ring.length) {
          if(r===16 || best && r*512>best.d) {done=true;break;}
          next();continue;
        }
        const [dx,dy]=ring[at++];
        for(const ref of tiles.refs(bank.tiles,tx+dx,ty+dy)) {
          const mesh=slots[Math.floor(ref/32768)],index=ref%32768;
          if(!bank.meshes.has(mesh.id) || !npcWalkable(npcTriangleFlags(mesh.geometry,index),s)) continue;
          const points=npcTrianglePoints(mesh.geometry,index);
          if(!npcSwimRoom(points,s)) continue;
          const on=npcNearestOn(points,pos);
          if(!on) continue;
          if(s.swims) on[2]=Math.max(on[2]+8,Math.min(pos[2],s.swimTop));
          const d=distance(pos,on);
          if(!best || d<best.d) best={d,pos:on,ref};
        }
      }
      return done;
    }
    function result() {
      return best && {d:best.d,pos:best.pos,node:npcTriangleAt(slots[Math.floor(best.ref/32768)],best.ref%32768)};
    }
    return {step,result};
  }
  function ensureBank(cell,pos) {
    const key=cell+':'+Math.floor(pos[0]/4096)+':'+Math.floor(pos[1]/4096);
    if(banks.has(key)) return banks.get(key);
    const ids=api.getNavmeshRecords(cell,pos);
    if(!cellTiles.has(cell)) cellTiles.set(cell,tiles.cell());
    const bank={cell,ids,meshes:new Map(),tiles:cellTiles.get(cell),remaining:ids.length,ready:!ids.length,waiting:[]};
    banks.set(key,bank);
    for(const id of ids) {
      // Only an unfinished mesh needs a job. sharedMeshes already records
      // success. A null entry remembers a rejected record without its job.
      let entry=meshEntries.get(id);
      if(sharedMeshes.has(id) || entry===null) {finishMesh(bank,id);continue;}
      if(!entry) {entry={id,cell,banks:[]};meshEntries.set(id,entry);meshWork.push(entry);}
      entry.banks.push(bank);
    }
    return bank;
  }
  function finishMesh(bank,id) {
    const mesh=sharedMeshes.get(id);
    if(mesh) bank.meshes.set(id,mesh);
    if(--bank.remaining!==0) return;
    bank.ready=true;ready(bank);
  }
  // A triangle's links depend only on its own mesh and the meshes its
  // external edges lead to, so they are kept once every one of those was
  // loaded when they were read. Until then a link into a mesh still loading
  // is missing, and they are read again after the next mesh finishes. Reading
  // them all again at every finished mesh (#2032) made one background step's
  // route search reread up to 128 triangles, 20 to 47 ms on One while the
  // cast was being prepared. Each triangle's corners are read once here.
  function nodeLinks(n) {
    if(n.cachedLinks && (n.linksComplete || n.linksVersion===geometryVersion)) return n.cachedLinks;
    const mesh=sharedMeshes.get(n.mesh);
    if(!mesh) return [];
    const points=n.points,edges=n.edges,flags=n.flags;
    // A triangle has only three edges. Pushing onto an empty array leaves
    // spare slots in every cached list. Build it at its final length (#9718).
    let first,second,third,complete=true;
    for(let e=0;e<3;e++) {
      const external=!!(flags&(1<<e));
      const edge=edges[e];
      const ext=external && npcExternal(mesh,edge);
      if(external && (!ext || ext.type!==0)) continue;
      const targetMesh=external ? sharedMeshes.get(ext.mesh) : mesh;
      if(!targetMesh) {complete=false;continue;}
      const other=npcTriangleAt(targetMesh,external ? ext.index : edge);
      if(!other || other===n) continue;
      const otherFlags=other.flags,corners=other.points;
      if(otherFlags&(8|32) || !npcHasGround(corners)) continue;
      const p=points[e],q=points[(e+1)%3];
      const oe=corners.findIndex((v,j)=>
        (distance(v,p)<0.1 && distance(corners[(j+1)%3],q)<0.1) ||
        (distance(v,q)<0.1 && distance(corners[(j+1)%3],p)<0.1));
      if(oe<0) continue;
      const oext=!!(otherFlags&(1<<oe)),otherEdge=other.edges[oe];
      const olink=oext && npcExternal(targetMesh,otherEdge);
      const reciprocal=oext ? olink && olink.type===0 && olink.mesh===n.mesh && olink.index===n.index :
        other.mesh===n.mesh && otherEdge===n.index;
      if(!reciprocal) continue;
      if((first && first.node===other) || (second && second.node===other)) continue;
      const link=new NpcPortal(other,n,e);
      if(!first) first=link;
      else if(!second) second=link;
      else third=link;
    }
    const links=third ? [first,second,third] : second ? [first,second] : first ? [first] : [];
    n.linksVersion=geometryVersion;n.linksComplete=complete;n.cachedLinks=links;return links;
  }
  // One slice of mesh work, inside the same cost, insertion and time budget.
  function work() {
    const job=meshWork.shift(),begin=now();
    if(!job) return;
    const {id}=job;
    try {
      if(!job.work && !job.mesh) job.work=npcReadMeshWork(id,api.lookupEspmRecordById(id),nodeLinks);
      let cost=0,insertions=0,done=false;
      while(cost<512 && insertions<512 && now()-begin<4) {
        if(!job.mesh) {
          const step=job.work.next();
          if(step.done) {
            // A reference packs the slot with a 15-bit triangle into 32 bits.
            if(slots.length>=131072) throw new Error('More than 131072 navigation meshes');
            job.mesh=step.value;job.mesh.slot=slots.length;slots.push(job.mesh);job.at=0;continue;
          }
          cost+=step.value.cost;continue;
        }
        if(job.at===job.mesh.count) {sharedMeshes.set(id,job.mesh);geometryVersion++;done=true;break;}
        const index=job.at++,geometry=job.mesh.geometry;cost++;
        if(npcTriangleFlags(geometry,index)&(8|32)) continue;
        const points=npcTrianglePoints(geometry,index);
        const xs=points.map(p=>Math.floor(p[0]/512)),ys=points.map(p=>Math.floor(p[1]/512));
        if((Math.max(...xs)-Math.min(...xs)+1)*(Math.max(...ys)-Math.min(...ys)+1)>256) continue;
        const ref=job.mesh.slot*32768+index;
        for(let x=Math.min(...xs);x<=Math.max(...xs);x++) for(let y=Math.min(...ys);y<=Math.max(...ys);y++) {
          tiles.add(cellTiles.get(job.cell),x,y,ref);insertions++;
        }
      }
      if(!done) {meshWork.unshift(job);return;}
      meshEntries.delete(id);
    } catch(e) {
      meshEntries.set(id,null);
      report('NPC mesh '+id.toString(16)+' rejected: '+e);
    }
    for(const bank of job.banks) finishMesh(bank,id);
  }
  // The triangle this load uses for one the previous load handed over.
  function nodeAt(node) {
    const mesh=node && sharedMeshes.get(node.mesh);
    return mesh ? npcTriangleAt(mesh,node.index) : undefined;
  }
  return {banks,ensureBank,locate,search,nodeLinks,work,nodeAt,pending:()=>meshWork.length,
    meshes:sharedMeshes,cellTiles,tiles,slots,version:()=>geometryVersion,
    carry:()=>({banks,meshWork,sharedMeshes,meshEntries,cellTiles,slots,tiles:tiles.carry(),geometryVersion})};
}
function startSharedNpcServerRuntime(api, timers, now, report, population, options) {
  const invoke=Reflect.apply;
  const property = 'thornswoodNpcActivity';
  api.makeProperty(property, {isVisibleByOwner:false,isVisibleByNeighbors:false,updateOwner:'',updateNeighbor:''});
  /*
    WHAT THE PREVIOUS LOAD OF THE GAMEMODE KNEW (#3296). A gamemode reload
    keeps the engine, its actors and where they stand, and until 22 Oct 2026
    the new runtime still took every NPC back from nothing: a batch every 10
    ms, then each prepared again and its navigation read again, 3 min 50 s on
    dev in which the NPCs stood still. options.carry is what the old runtime's
    handover() gave instead, and this one goes on from it. The NPC SERVER
    STARTUP block passes it only when both loads have the same NPC code and
    the same catalogue, so its shape is this code's. It is data only:
    triangles are looked up again in this load's navigation, and the searches
    under way are started again, so no function of the old load is kept.
  */
  const carry = options && options.carry || null;
  const fightBegan = options && options.fightBegan || null;
  const kept = carry || {actors:new Map(), preparing:[], owned:new Set(), unavailable:new Set(),
    reactions:new Map(), knownFactions:new Set(), npcTiles:new Map(), enrolled:new Set(), excluded:new Set(),
    policies:new Map(), held:new Map(), due:[], searching:[], cursor:0, total:0, loaded:0, seated:new Set()};
  const handles = new Set(), {actors, preparing, owned, unavailable, reactions, knownFactions} = kept;
  const navigation = createNpcNavigation({
    getNavmeshRecords:(...args)=>nativeCall('getNavmeshRecords',...args),
    lookupEspmRecordById:(...args)=>nativeCall('lookupEspmRecordById',...args)
  }, now, report, bank => {preparing.push(...bank.waiting);bank.waiting=[];}, carry && carry.navigation);
  const {banks, ensureBank, locate, search} = navigation;
  // seated: held on a seat and never walked (#6620).
  const {npcTiles, enrolled, excluded, policies, seated} = kept;
  // Placed off walkable ground, waiting to be set down on it (#2067): out of
  // everybody's sight, or for an ambush once somebody comes near.
  const {held} = kept, AMBUSH_RANGE = 1024, AMBUSH_STEP = 256;
  // An NPC nobody can see that only wanders is stepped once in this long
  // (the first time at once) (#3181, Patrick's C on 22 Oct 2026: NPCs
  // nobody can see are updated less often, never paused). Before, every pass
  // over the cast stepped each of them as fast as its 4 ms a turn allowed,
  // about every 5 s: with nobody on, dev's 4,820 took about 59,000 moving
  // steps a minute on 22 Oct, and those steps (a native state read, a look
  // for a fight, a native move) were most of the 0.18 of a core dev's
  // JavaScript thread was busy. A 4 s turn, the first try, was no fewer.
  // Such a step covers up to UNSEEN_EVERY of walking, still no further than
  // the next point of its path; one somebody can see covers up to SEEN_STEP.
  // A fight or a flight nobody can see is stepped every BUSY_EVERY, as often
  // as nearTick steps one somebody can see. An NPC somebody can see is
  // stepped by nearTick, and looked at here again NEAR_RECHECK later.
  //
  // Each actor waits its turn in `due`, a heap ordered by when it is due, and
  // backgroundTick takes only the entries that are due. Until the second
  // dev profile on 22 Oct, a pass walked the whole cast in order and skipped
  // whoever was not due, so with 4,820 NPCs most of backgroundTick's 1,984
  // ms in 120 s went on looking at NPCs it then passed over.
  const UNSEEN_EVERY = 15000, SEEN_STEP = 4000, BUSY_EVERY = 100, NEAR_RECHECK = 1000;
  const {due} = kept;
  function queue(a,at) {
    let i=due.length;due.push(null);
    while(i>0) { const p=(i-1)>>1; if(due[p].at<=at) break; due[i]=due[p];i=p; }
    due[i]={a,at};
    armBackground(at);
  }
  function unqueue() {
    const top=due[0],last=due.pop();
    if(due.length) {
      let i=0;
      for(;;) {
        const l=2*i+1,r=l+1;
        let c=l<due.length && due[l].at<last.at ? l : -1;
        if(r<due.length && due[r].at<(c<0 ? last.at : due[l].at)) c=r;
        if(c<0) break;
        due[i]=due[c];i=c;
      }
      due[i]=last;
    }
    return top;
  }
  let stopped=false,running=!options || options.suspended!==true,cursor=kept.cursor,total=kept.total,loaded=kept.loaded,nearCursor=0;
  const ready=[];
  let humans=new Map(),humansRead=0,near=new Set(),nearOrder=[],moved=0,attacks=0,shots=0,background=0,failed=0,lastReport=now();
  function schedule(fn, delay) {
    if (stopped) return;
    const callback=()=>{
      handles.delete(handle);
      if(stopped) return;
      if(!running) {ready.push(fn);return;}
      fn();
    };
    callback.npcRuntimeTask=fn.name;
    let handle;
    try {handle = timers.setTimeout(callback,delay);} catch(error) {stop();throw error;}
    handles.add(handle);
    return handle;
  }
  // meshTick, searchTick, prepareTick and nearTick run only while they have
  // work, and wake() starts whichever of them has some again (#3181). Each
  // used to set its next turn whatever it found, so on dev with nobody on and
  // 0 mesh jobs waiting, meshTick still woke every 2 ms and the other three
  // every 10 or 100 ms; in the 6:35 AM profile on 22 Oct 2026 that waking,
  // its timers and the minute line's count of each run were about 2.5 s of
  // the JavaScript thread's 15.5 s busy in 120 s. Everything that hands one
  // of them work calls wake(), and a task about to finish calls it too, so
  // work it found for another starts that one.
  const armed=new Set();
  function arm(fn,delay) {
    if(armed.has(fn)) return;
    armed.add(fn);schedule(fn,delay);
  }
  /*
    backgroundTick keeps its beat of 20 ms after each pass ends, and now runs
    on a beat only when the first NPC in due is due by it, or the minute
    report is (#7738). Until then it ran on every beat whatever due held, so
    with every NPC stationary and nothing due it still ran 3,000 times a
    minute: 85 ms a minute of a server with nobody near, and 8.6 million
    runs in the two days the spoilage and gold scenarios play, about 240 s
    of their time. An NPC is still stepped on the first beat at or after its
    turn, as it always was. queue() moves the turn to an earlier beat when
    it adds an NPC due before it, except during a pass, which sets its next
    turn as it ends. The turn armed last is the only one that runs, and one
    replaced is cleared.
  */
  let backgroundHandle=null,backgroundAt=Infinity,backgroundLast=now(),backgroundTurn=0,inBackground=false;
  function armBackground(at) {
    if(stopped || inBackground) return;
    at=backgroundLast+20*Math.max(1,Math.ceil((at-backgroundLast)/20));
    if(backgroundHandle!==null) {
      if(backgroundAt<=at) return;
      handles.delete(backgroundHandle);
      try {timers.clearTimeout(backgroundHandle);} catch(error) {stop();throw error;}
      backgroundHandle=null;
    }
    const turn=++backgroundTurn;
    backgroundAt=at;
    backgroundHandle=schedule(function backgroundTick() {
      if(turn!==backgroundTurn) return;
      backgroundHandle=null;backgroundAt=Infinity;
      backgroundPass();
    },Math.max(0,at-now()))||null;
  }
  function wake() {
    if(navigation.pending()) arm(meshTick,2);
    if(searching.length) arm(searchTick,10);
    if(preparing.length) arm(prepareTick,10);
    if(nearOrder.length) arm(nearTick,100);
  }
  function stop() {
    stopped=true;ready.length=0;
    const ownedHandles=Array.from(handles);
    handles.clear();
    const errors=[];
    for(const h of ownedHandles) {try {timers.clearTimeout(h);} catch(error) {errors.push(error);}}
    if(errors.length) throw errors[0];
  }
  function start() {
    if(stopped) throw new Error('NPC runtime activation is revoked');
    if(running) return true;
    running=true;
    while(ready.length && !stopped) ready.shift()();
    return !stopped;
  }
  function nativeCall(method,...args) {
    if(stopped) throw new Error('NPC runtime activation is revoked');
    const fn=api[method];
    if(stopped) throw new Error('NPC runtime activation is revoked');
    const result=invoke(fn,api,args);
    // A native callback may replace this runtime before returning.
    if(stopped) throw new Error('NPC runtime activation is revoked');
    return result;
  }
  const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));
  const tile=(cell,p)=>cell+':'+Math.floor(p[0]/512)+':'+Math.floor(p[1]/512);
  function leaveTile(a) {
    const occupants=a && a.tile && npcTiles.get(a.tile);
    if(!occupants) return;
    occupants.delete(a.id);
    if(!occupants.size) npcTiles.delete(a.tile);
  }
  function indexActor(a) {
    const key=tile(a.cell,a.pos);
    if (a.tile===key) return;
    leaveTile(a);
    if(!npcTiles.has(key)) npcTiles.set(key,new Set());
    npcTiles.get(key).add(a.id); a.tile=key;
  }
  function factionData(s) {
    s.factions=(s.factions || []).filter(f=>Number.isInteger(f.id) && f.rank>=0);
    const missing=s.factions.map(f=>f.id).filter(id=>!knownFactions.has(id));
    for (let i=0;i<missing.length;i+=128) {
      for(const r of nativeCall('getFactionReactions',missing.slice(i,i+128))) {
        if (r.reaction>=0 && r.reaction<=3) reactions.set(r.source+':'+r.target,r.reaction);
      }
    }
    missing.forEach(id=>knownFactions.add(id));
    return s;
  }
  // Whether a starts a fight with b, d away. Aggression and faction
  // reactions count within SIGHT. A person inside the larger of a's warn or
  // attack and attack radius counts too unless a is their friend, whatever
  // a's aggression: the game's own rule for the aggro radius, read from its
  // code (#6493). An Aggressive skeever has no Enemy faction toward people,
  // so without the radius it never attacked them. held: a already fights
  // or flees b, which hostility started (#8641). The radius and SIGHT are
  // for starting one, so only friendship ends it here.
  const SIGHT=1200;
  function hostile(a,b,d,held) {
    let enemy=false,friend=false;
    for(const f of a.factions) for(const g of b.factions) {
      // Friendship and common membership suppress conflicting enemy entries.
      const r=reactions.get(f.id+':'+g.id);
      friend ||= f.id===g.id || r===2 || r===3;
      enemy ||= r===1;
    }
    if(friend) return false;
    if(held) return true;
    const radius=b.isHuman ? Math.max(a.aggroRadius[1],a.aggroRadius[2]) : 0;
    if(radius>0 && d<=radius) return true;
    if(a.aggression===0 || d>SIGHT) return false;
    return a.aggression===3 || a.aggression===2 || (a.aggression===1 && enemy);
  }
  /*
    WHETHER AN NPC IS HOSTILE TO A PERSON, AS THIS RUNTIME JUDGES IT (#9618):
    a blow it remembers from them, the fight or flight it holds with them,
    or hostile() starting one now. Staff's /killall asks this, so it ends
    what would fight the staff member, the way the fight itself was chosen.
    Until 21 Dec 2026 /killall read only aggression 2 and 3, so a wolf
    (Unaggressive, hostile through its aggro radius) that downed a
    character at Chillwind Depths' door was left standing.
  */
  // Somebody who has risen as one of a world event's dead is on its side
  // (risen.ts, #10494): its members start no fight with them. Nor with the
  // Lich who rules it, and whoever is in the Lich's party (lich.ts).
  function spares(a,person) {
    const risen=globalThis.__thornswoodRisen, side=a.policy && a.policy.side;
    if(!side || !risen || !humans.has(person)) return false;
    const profile=Number(api.get(person,'profileId')) || 0, ev=risen.eventOf(profile), lich=globalThis.__thornswoodLich;
    return !!ev && side==='event:'+ev.id || !!lich && side==='event:'+lich.sideOf(profile);
  }
  function hostileTo(id,person) {
    const a=actors.get(id);
    if(!a) return false;
    const s=factionData(nativeCall('getNpcAIState',id)),p=factionData(nativeCall('getNpcAIState',person));
    if(!validState(s) || !validState(p) || s.cellOrWorld!==p.cellOrWorld || oneSide(a,person)) return false;
    if(s.combatTarget===person) return true;
    return !spares(a,person) && hostile(s,p,distance(s.pos,p.pos),a.target===person);
  }
  /*
    SIGHT AND HEARING. Patrick, 6 Dec 2026: "A few dungeons are specifically
    designed for stealth and escape. Some enemies patrol rather than
    immediately attack." And on 27 Dec, for every enemy (#10552): walls,
    light, which way it faces, crouching and points in Sneak. Until then
    hostile() alone started a fight outside those few dungeons: anybody within
    SIGHT, behind the enemy's back, crouched or past a wall.
    An NPC has to notice a person before it fights or flees them, by sight or
    by ear, and either needs open floor between the two: a straight line that
    stays on the navmesh, which walls, shut gates and shut doors cut.
      sight    inside CONE degrees of where it faces: SIGHT to somebody
               upright, CROUCHED to somebody crouched, both shorter in the
               dark
      ear      any side: a run, a walk, or somebody still or crouched
    options.stealth says who is crouched, what their points in Sneak leave of
    those distances then (ease), whether their steps make no sound at all
    (quiet) and what the light where they stand leaves of sight (light).
    options.unseen names somebody nobody can notice, an invisible person, and
    options.sight says what a spell leaves of an enemy's own sight. To
    somebody who stands off the navmesh, on a rock or a table, the line may
    leave the floor where what they stand on begins.
    It loses somebody it can neither see nor hear, all round now that it hunts
    them, for LOSE ms, looks for them where it last saw them for LOOK ms and
    goes back (Patrick, 27 Dec: "You can lose them"). A blow is answered
    whoever it saw.
  */
  const CONE=70,CROUCHED=450,RUN_HEARD=700,WALK_HEARD=300,STILL_HEARD=100,RUNS=200,WALKS=20,LOSE=10000,LOOK=20000,LOOK_AROUND=400;
  const stealth=options && options.stealth || (()=>({crouched:false,ease:1,light:1}));
  const unseen=options && options.unseen || (()=>false),sight=options && options.sight || (()=>1);
  // Asked once a step, and only by one that would see somebody.
  function sightOf(a) {
    if(a.sightRead!==a.last) {a.sightRead=a.last;a.sight=sight(a.id);}
    return a.sight;
  }
  // The doors that stand on a triangle, less those that lead to another room:
  // somebody in front of one of these is in plain sight, and it ends the floor.
  const nodeDoors=new Map(),doorStates=new Map(),DOOR_READ_EVERY=1000;
  function doorsOn(n) {
    if(!nodeDoors.has(n)) {
      const mesh=navigation.meshes.get(n.mesh),doors=[],all=mesh && mesh.doors || [];
      for(let i=0;i<all.length;i+=2) if(all[i]===n.index) {
        const record=nativeCall('lookupEspmRecordById',all[i+1]);
        if(record && record.record && !record.record.fields.some(f=>f.type==='XTEL')) doors.push(all[i+1]);
      }
      nodeDoors.set(n,doors);
    }
    return nodeDoors.get(n);
  }
  function doorShut(n) {
    return doorsOn(n).some(id=>{
      const at=now(),known=doorStates.get(id);
      if(known && at-known.at<DOOR_READ_EVERY) return known.shut;
      const shut=!nativeCall('get',id,'isDisabled') && nativeCall('get',id,'isOpen')!==true;
      doorStates.set(id,{at,shut});
      return shut;
    });
  }
  // Whether the straight line between two points of the floor stays on it.
  // node is the triangle from is in. The last off of it need not be floor.
  function clearLine(a,node,from,to,off=0) {
    const steps=Math.max(1,Math.ceil(Math.hypot(to[0]-from[0],to[1]-from[1])/32));
    let point=from;
    const at=n=>npcSurface(n,point)!==null;
    const beside=(points,p)=>{const on=npcNearestOn(points,p);return !!on && Math.hypot(on[0]-p[0],on[1]-p[1])<=32;};
    const open=n=>n.links.map(l=>l.node).filter(m=>a.bank.meshes.has(m.mesh) && passable(a,m) &&
      (npcSurface(m,to)!==null || !doorShut(m)));
    for(let i=1;i<=steps;i++) {
      point=from.map((v,j)=>v+(to[j]-v)*i/steps);
      if(at(node)) continue;
      // Next to a corner many triangles share, the line crosses several of
      // them in one stride: whatever joins on within a stride is looked at.
      let next=null,ring=[node];
      const known=new Set(ring);
      while(ring.length && !next) {
        ring=ring.flatMap(open).filter(m=>!known.has(m) && known.add(m) && beside(m.points,point));
        next=ring.find(at) || null;
      }
      if(!next) return off>0 && Math.hypot(to[0]-point[0],to[1]-point[1])<=off;
      node=next;
    }
    return Math.abs(npcSurface(node,to)-to[2])<96;
  }
  // The floor somebody stands on or nearest to, in one reading of where they
  // stand (humanTick): its triangle, the point on it, them at its height (to)
  // and how much of a line to them need not be floor. null far from any.
  const ROCK_EDGE=100;
  function floorOf(a,h) {
    if(h.floor===undefined) {
      const node=locate(a.bank,h.pos,a.state);
      if(node) {const pos=[h.pos[0],h.pos[1],npcSurface(node,h.pos)];h.floor={node,pos,to:pos,off:0};}
      else {
        const job=search(a.bank,h.pos,a.state);
        while(!job.step(now()));
        const found=job.result();
        h.floor=found ? {node:found.node,pos:found.pos,to:[h.pos[0],h.pos[1],found.pos[2]],
          off:Math.hypot(h.pos[0]-found.pos[0],h.pos[1]-found.pos[1])+ROCK_EDGE} : null;
      }
    }
    return h.floor;
  }
  function notices(a,id,h,hunting) {
    const d=distance(a.pos,h.pos);
    if(h.cellOrWorld!==a.cell || d>SIGHT || unseen(id)) return false;
    // Asked once for each reading of where people stand (humanTick).
    const how=h.stealth || (h.stealth=stealth(id)),light=how.light===undefined ? 1 : how.light;
    const seen=(how.crouched ? CROUCHED*how.ease : SIGHT)*light;
    const heard=how.quiet ? 0 : how.crouched ? STILL_HEARD*how.ease : h.pace>RUNS ? RUN_HEARD : h.pace>WALKS ? WALK_HEARD : STILL_HEARD;
    const x=h.pos[0]-a.pos[0],y=h.pos[1]-a.pos[1],flat=Math.hypot(x,y),turned=a.state.rot[2]*Math.PI/180;
    const ahead=hunting || flat<1 || (x*Math.sin(turned)+y*Math.cos(turned))/flat>=Math.cos(CONE*Math.PI/180);
    if(d>heard && !(ahead && d<=seen && d<=seen*sightOf(a))) return false;
    const floor=floorOf(a,h);
    return !!floor && inView(a,floor);
  }
  const inView=(a,floor,node=a.node,from=a.pos)=>clearLine(a,node,from,floor.to,floor.off);
  function validState(s) {
    return s && Number.isInteger(s.cellOrWorld) && Array.isArray(s.pos) &&
      s.pos.length===3 && s.pos.every(Number.isFinite) && Array.isArray(s.rot) &&
      s.rot.length===3 && s.rot.every(Number.isFinite) && Number.isInteger(s.aggression) &&
      s.aggression>=0 && s.aggression<=3 && Number.isInteger(s.confidence) && s.confidence>=0 && s.confidence<=4 &&
      Array.isArray(s.aggroRadius) && s.aggroRadius.length===3 && s.aggroRadius.every(r=>Number.isFinite(r) && r>=0) &&
      Number.isFinite(s.meleeReach) && s.meleeReach>=0 && Number.isFinite(s.meleeAllowance) &&
      s.meleeAllowance>=16 && s.meleeAllowance<=96;
  }
  function walkable(n,s) { return npcWalkable(n.flags,s) && (!s.swims || npcSwimRoom(n.points,s)); }
  // The engine's state knows a race can swim, not that it cannot walk; the
  // catalogue does (policy.swims), and where it was placed bounds its depth.
  function swimming(s,policy) {
    if(policy && policy.swims) {s.swims=true;s.swimTop=policy.top;}
    return s;
  }
  // Searches for the walkable point nearest a placement or a home, a few
  // tiles at a time on their own tick (#2067). The actor waits for its search.
  // A job is data, its kind saying what its result is for, so a reload can
  // hand it over (#3296).
  const {searching} = kept;
  function seek(job) {
    job.search=search(job.bank,job.from,job.state);
    searching.push(job);
  }
  function searchTick() {
    armed.delete(searchTick);
    const begin=now();
    while(searching.length && now()-begin<4) {
      const job=searching[0];
      if(!job.search.step(begin)) break;
      searching.shift();
      try { found(job,job.search.result()); } catch(e) { reject(job.id,e); }
    }
    wake();
  }
  function found(job,near) {
    const {id,state,saved,bank}=job,policy=policies.get(id);
    if(job.kind==='home') {
      if(near) policy.home=near.pos.slice();
      preparing.push(id);
      return;
    }
    if(!near) throw new Error('No walkable navigation within reach of the placed position');
    const ambush=!!(policy && policy.ambush);
    if(ambush && near.d>AMBUSH_STEP) throw new Error('Ambush placement with no floor within a step');
    if(outsideHome(policy,state.cellOrWorld,near.pos)) {policy.settled=true;policy.home=near.pos.slice();}
    held.set(id,{id,state,saved,bank,near,ambush});
  }
  // An actor set down further from its placement than its leash would never
  // move again, so its home becomes the walkable point nearest the placement:
  // the point it was set down on, found the same way at every start (#2067).
  // A home that only floats over or under walkable ground stays as authored.
  function outsideHome(policy,cell,pos) {
    return policy && !policy.settled && !(cell===policy.cell && distance(policy.home,pos)<=policy.leash);
  }
  function settleHome(id,bank,policy,s) {
    policy.settled=true;
    if(locate(bank,policy.home,s)) return false;
    seek({id,kind:'home',bank,from:policy.home,state:s});
    return true;
  }
  // Off walkable ground at its placement. An ambush waits there until somebody
  // comes near, then steps out; anything else is set down on the nearest
  // walkable point while nobody can see it. Nothing walkable in reach, or an
  // ambush further than a step from the floor (a pipe or a ceiling the game
  // empties by script), stays where the game put it.
  function strand(id,state,saved,bank) {
    seek({id,kind:'floor',bank,from:state.pos,state,saved});
  }
  function emerge(h) {
    const {id,state,saved,bank,near}=h;
    const a={id,cell:state.cellOrWorld,pos:state.pos.slice(),state,node:near.node,
      lift:liftOf(state,near.node,near.pos),bank,approach:near.pos.slice(),
      path:[],dwell:0,shotUntil:0,last:now(),sequence:saved && Number.isInteger(saved.sequence) ? saved.sequence : id%997,
      mode:'ambient',savedMode:'ambient',target:0,policy:policies.get(id)};
    actors.set(id,a);queue(a,now());indexActor(a);
    nativeCall('set',id,property,{version:2,sequence:a.sequence,mode:'ambient'});
  }
  // Runs right after humanTick has read where everybody is.
  function settleHeld() {
    const begin=now();
    for(const [id,h] of held) {
      if(now()-begin>=4) break;
      let seen=Infinity;
      for(const s of humans.values()) if(s.cellOrWorld===h.state.cellOrWorld) seen=Math.min(seen,distance(s.pos,h.state.pos));
      // A pet is set down at once, beside the owner it arrived with (#8109).
      const pet=!!(policies.get(id) && policies.get(id).follow);
      if(!pet && (h.ambush ? seen>AMBUSH_RANGE : seen<=4096)) continue;
      held.delete(id);
      try {
        if(h.ambush) emerge(h);
        else {
          nativeCall('set',id,'locationalData',{cellOrWorldDesc:nativeCall('getDescFromId',h.state.cellOrWorld),
            pos:h.near.pos.slice(),rot:h.state.rot.slice()});
          preparing.push(id);
        }
      } catch(e) {reject(id,e);}
    }
    followWaiting();
    wake();
  }
  /*
    A PET WITH NO WALKABLE GROUND UNDER IT (#8109): set down beside its owner
    where no navmesh is read, or that has none in reach (a ledge, a roof, a
    room with no navmesh). It is not searched for a floor and set down away
    from its owner, and it is not given up on: it stands where it is, and
    once its owner is in another room or world, or more than FOLLOW_RUN
    away, it is set down beside them and prepared there. A pet told to stay
    stands.
  */
  const waitingPets=new Map();
  function followWaiting() {
    for(const [id,wp] of waitingPets) {
      const policy=policies.get(id);
      if(!policy || !policy.follow) continue;
      const o=humans.get(policy.follow);
      if(!o || o.cellOrWorld===wp.cell && distance(o.pos,wp.pos)<=FOLLOW_RUN) continue;
      waitingPets.delete(id);
      try {
        nativeCall('set',id,'locationalData',{cellOrWorldDesc:nativeCall('getDescFromId',o.cellOrWorld),
          pos:o.pos.slice(),rot:o.rot.slice()});
        preparing.push(id);
      } catch(e) {reject(id,e);}
    }
  }
  function meshTick() {
    armed.delete(meshTick);
    navigation.work();
    wake();
  }
  function reject(id,error) {
    if(stopped) return;
    unavailable.add(id);failed=unavailable.size;
    // Navigation failure pauses activity, never hands a placed NPC to a client.
    // Native authority validation still rejects human identities and profiles.
    try {nativeCall('setNpcServerControlled',id,true);owned.add(id);nativeCall('stopNpcMovement',id);} catch(e) {}
    if(stopped) return;
    report('NPC '+id.toString(16)+' remains loaded; activity unavailable: '+error);
  }
  function prepareTick() {
    armed.delete(prepareTick);
    const begin=now();
    for(let i=0;i<4 && preparing.length && now()-begin<4;i++) {
      const entry=preparing.shift(),id=typeof entry==='number' ? entry : entry.id;
      try {
        const state=factionData(nativeCall('getNpcAIState',id));
        if(!validState(state) || state.isHuman) throw new Error('Invalid NPC state');
        if(population && !policies.has(id)) {
          const policy=population.configure(id,state,()=>!stopped);
          if(!policy) {excluded.add(id);continue;}
          if(!Array.isArray(policy.home) || policy.home.length!==3 || !policy.home.every(Number.isFinite) ||
              !Number.isInteger(policy.cell) || !Number.isFinite(policy.leash) || policy.leash<=0)
            throw new Error('Invalid NPC habitat policy');
          policies.set(id,policy);
        }
        if(!owned.has(id)) {
          nativeCall('setNpcServerControlled',id,true);
          if(population && population.afterOwnership) population.afterOwnership(id,()=>!stopped);
          owned.add(id);
        }
        // A seated NPC (#6620, a coach driver on his carriage) is held
        // where his seat puts him and never walks: each game's AI package
        // sits him there, and a walker's place would carry him off it in
        // his seat's pose.
        const seat=policies.get(id) && policies.get(id).seat;
        if(seat) {
          nativeCall('updateNpcMovement',id,seat.pos.slice(),seat.rot.slice(),0);
          seated.add(id);
          continue;
        }
        if(policies.get(id)?.stand) {
          // Village coach drivers stay by their authored road stop, and somebody who gives work (#9578)
          // where they were set; they do not roam or join combat.
          nativeCall('updateNpcMovement',id,policies.get(id).home.slice(),state.rot.slice(),0);
          continue;
        }
        const saved=nativeCall('get',id,property);
        swimming(state,policies.get(id));
        const bank=ensureBank(state.cellOrWorld,state.pos);
        if(!bank.ready) { bank.waiting.push({id,state,saved}); continue; }
        const node=locate(bank,state.pos,state);
        if(!node && policies.get(id) && policies.get(id).follow) {
          waitingPets.set(id,{id,cell:state.cellOrWorld,pos:state.pos.slice()});
          nativeCall('stopNpcMovement',id);
          continue;
        }
        if(!node) { strand(id,state,saved,bank); continue; }
        // Set down beyond its leash at an earlier start (#2067).
        const policy=policies.get(id);
        if(outsideHome(policy,state.cellOrWorld,state.pos) && settleHome(id,bank,policy,state)) continue;
        const a={id,cell:state.cellOrWorld,pos:state.pos.slice(),state,node,lift:liftOf(state,node,state.pos),bank,
          path:[],dwell:0,shotUntil:0,last:now(),sequence:saved && Number.isInteger(saved.sequence) ? saved.sequence : id%997,
          mode:'ambient',savedMode:'ambient',target:0,policy:policies.get(id)};
        actors.set(id,a);queue(a,now());indexActor(a);
        nativeCall('set',id,property,{version:2,sequence:a.sequence,mode:'ambient'});
      } catch(e) { reject(id,e); }
    }
    wake();
  }
  function preload() {
    try {
      const batch=nativeCall('loadNpcBatch',cursor,1);
      if(!Number.isInteger(batch.nextCursor) || batch.nextCursor<cursor || batch.nextCursor>batch.total ||
          (batch.nextCursor===cursor && cursor!==batch.total)) throw new Error('Invalid NPC loading cursor');
      cursor=batch.nextCursor;total=batch.total;loaded+=batch.actorIds.length;
      for(const id of batch.actorIds) enroll(id);
      if(cursor<total) schedule(preload,10);
      else report('Shared NPC loading complete: '+loaded+' existing identities; cast preserved');
    } catch(e) { report('Shared NPC loading paused: '+e); }
  }
  function enroll(id) {
    if(enrolled.has(id) || excluded.has(id)) return;
    enrolled.add(id);preparing.push(id);wake();
  }
  // TEMPORARY #9718: loaded counts the identities preloaded. Discovery also sees later arrivals.
  let lastScanCount;
  // END TEMPORARY #9718
  function discover() {
    // TEMPORARY #9718: a failed scan must not repeat the previous number.
    lastScanCount=undefined;
    // END TEMPORARY #9718
    try {
      if(api.getLoadedNpcIds) {
        const ids=nativeCall('getLoadedNpcIds');
        // TEMPORARY #9718: keep only the count from the existing scan.
        lastScanCount=ids.length;
        // END TEMPORARY #9718
        if(population.reconcile) population.reconcile(ids);
        for(const id of ids) enroll(id);
      }
    } catch(e) {report('NPC identity refresh failed: '+e);}
    schedule(discover,5000);
  }
  // A walker stands on its navmesh (#6474). The game puts an actor down on
  // the floor under it, but each game moves a server's NPC with translateTo,
  // which neither falls nor collides, so the height the server sends is the
  // height it is seen at. Until 27 Nov 2026 a walker kept the height its
  // placement had over its triangle wherever it walked, and the first Dev
  // reading had 573 of 4,729 walkers more than 16 units above the navmesh
  // and 51 more than 64 above, floating wherever they went. A swimmer keeps
  // its height over the bed, which is where it swims.
  function liftOf(s,node,pos) {
    return s.swims ? pos[2]-npcSurface(node,pos) : 0;
  }
  // A walker found off its navmesh (placed above or below it, or moved there)
  // is put down onto it where it stands, as the game drops a placed actor
  // onto the floor.
  function setDown(a,points,rot) {
    const floor=npcSurfaceOf(points,a.pos);
    if(floor===null || Math.abs(a.pos[2]-floor)<=1) return;
    const pos=[a.pos[0],a.pos[1],floor];
    nativeCall('updateNpcMovement',a.id,pos,rot,0);
    a.pos=pos;a.path=[];
  }
  // Where an actor stands over a navmesh point: its lift above the floor, and
  // a swimmer no higher than its depth. Home checks use this point, the one a
  // step sends, not the floor under it (#2072).
  function standAt(a,p) {
    const z=p[2]+a.lift;
    return [p[0],p[1],a.state && a.state.swims ? Math.min(z,a.state.swimTop) : z];
  }
  function withinHome(a,pos,cell=a.cell) {
    // A pet that follows its owner (#8109) has no home: wherever its owner
    // goes is where it may be.
    if(a.policy && a.policy.follow) return true;
    return !a.policy || cell===a.policy.cell && distance(a.policy.home,pos)<=a.policy.leash;
  }
  /*
    A PET FOLLOWS ITS OWNER (#8109). Its policy names the owner (follow, a
    person's form id, set by the population from the pet's marker or by
    follow() below), and docile, which every pet and every stray waiting to be
    tamed has: it picks no fight and no NPC picks one with it.

    Each step reads where the owner is. Further than FOLLOW_CLOSE in the same
    room, it walks the navmesh to them by the same route search a chase uses,
    at a run once they are FOLLOW_RUN away. When there is no route, or they
    are in another room or world (a load door, a ride, /tp), or FOLLOW_LOST
    away, it is set down where they stand, the way Skyrim's own followers
    arrive with you through a door; the next step takes it on there. A place
    with no prepared navmesh yet, or none under the owner's feet, keeps it
    standing where it was set until there is (its mesh is read) or the owner
    has moved on, when it is set down beside them again. An owner who is not
    connected leaves it standing; the pets block takes it out of the world.
  */
  const FOLLOW_CLOSE=192,FOLLOW_RUN=640,FOLLOW_LOST=2048;
  const follows=a=>a.command ? a.command.caster : a.policy && a.policy.follow || 0;
  function ownerOf(a) {
    try {
      const id=follows(a),o=nativeCall('getNpcAIState',id);
      // A person who is here, or the living NPC that summoned it (#10536).
      const here=actors.has(id) ? !o.isDead : o.isConnected;
      return validState(o) && here && !o.isDisabled ? o : null;
    } catch(e) {return null;}
  }
  function halt(a) {
    if(!a.paused) nativeCall('stopNpcMovement',a.id);
    a.paused=true;a.path=[];a.target=0;
  }
  function besideOwner(a,o) {
    nativeCall('set',a.id,'locationalData',{cellOrWorldDesc:nativeCall('getDescFromId',o.cellOrWorld),
      pos:o.pos.slice(),rot:o.rot.slice()});
    a.path=[];a.goal=null;a.arrivals=(a.arrivals||0)+1;
  }
  // The route to the owner, or false when the pet was set down beside them.
  function followPlan(a,s,o) {
    const apart=o.cellOrWorld===a.cell ? distance(o.pos,a.pos) : Infinity;
    a.mode='follow';a.target=0;a.dwell=0;a.hurry=apart>FOLLOW_RUN;
    // One under command goes on foot, in its own cell, and has its way home
    // from there; it is never set down anywhere (#10588).
    const onFoot=!(a.policy && a.policy.follow);
    if(onFoot && apart===Infinity) {a.path=[];a.goal=null;return true;}
    if(apart>FOLLOW_LOST && !onFoot) {besideOwner(a,o);return false;}
    if(apart<=FOLLOW_CLOSE) {a.path=[];a.goal=null;return true;}
    if(a.path.length && a.goal && distance(a.goal,o.pos)<=FOLLOW_CLOSE) return true;
    const tn=locate(a.bank,o.pos,s);
    const beside=tn && [o.pos[0],o.pos[1],npcSurface(tn,o.pos)+a.lift];
    const route=tn && (onFoot ? wayTo(a,tn,beside,withinCell,now()) : pathTo(a,tn,beside));
    if(route) {a.path=route;a.goal=o.pos.slice();return true;}
    if(apart>FOLLOW_RUN && !onFoot) {besideOwner(a,o);return false;}
    a.path=[];a.goal=null;
    return true;
  }
  function humanTick() {
    const next=new Map(),read=now();
    let everybody=true;
    try {
      for(const id of nativeCall('get',0,'onlinePlayers') || []) {
        try {
          const s=factionData(nativeCall('getNpcAIState',id));
          if(validState(s) && !s.isDead && !s.isDisabled) {
            s.isDown=downOf(id);
            // How fast they go, for an enemy to hear.
            const was=humans.get(id),since=read-humansRead;
            s.pace=was && since>0 && was.cellOrWorld===s.cellOrWorld ? distance(was.pos,s.pos)*1000/since : 0;
            next.set(id,s);
          }
        }
        catch(e) { everybody=false;report('NPC observer state unavailable for '+id.toString(16)); }
      }
    } catch(e) { everybody=false;report('NPC observer list unavailable: '+e); }
    humans=next;humansRead=read;near=new Set();
    // Nobody is set down unseen unless this tick knows where everybody is.
    if(everybody) settleHeld();
    for(const s of humans.values()) {
      const x=Math.floor(s.pos[0]/512),y=Math.floor(s.pos[1]/512);
      for(let dx=-8;dx<=8;dx++) for(let dy=-8;dy<=8;dy++) {
        for(const id of npcTiles.get(s.cellOrWorld+':'+(x+dx)+':'+(y+dy)) || []) {
          if(distance(actors.get(id).pos,s.pos)<=4096) near.add(id);
        }
      }
    }
    nearOrder=Array.from(near);nearCursor%=Math.max(1,nearOrder.length);wake();
    schedule(humanTick,1000);
  }
  /*
    SHUT GATES ARE WALLS (#9536). In the game a gate, a pole or a portcullis
    whose base is marked Obstacle cuts the navmesh under it while it stands
    shut, and the navmesh itself runs straight under it, one piece. The
    server walked its NPCs over that navmesh as if nothing stood there: the
    warlock behind Harmugstahl's shut poles (navmesh d507e, linked across
    the pole line under six of them) walked through them to a tester on
    20 Dec 2026, before the lever that lowers them was pulled.
    The engine hands over each such placement (getNavmeshObstacles, by
    place like the navmeshes). A gate here is one whose script is the
    game's two-state gate (default2StateActivator, or the portcullis's own);
    a retractable bridge is not, as raised is its shut and it stands
    lowered (#8778). A gate is open when it is disabled, when the last
    animation the server played on it opens it, or, while the server has
    played none, when Skyrim places it open (its start pose, from the start
    poses block). Otherwise it is shut, and no route enters a triangle its
    footprint covers: its object bounds at its scale, GATE_REACH wider each
    side, turned by its z rotation (gates stand upright), over the floor
    from GATE_BELOW under it to its top. Its state is read again at most
    once in GATE_READ_EVERY.
  */
  const GATE_REACH=24,GATE_BELOW=128,GATE_READ_EVERY=1000;
  const bankGates=new WeakMap(),gateKinds=new Map(),gateStates=new Map(),nodeGates=new WeakMap();
  const startPose=options && options.startPose || (()=>'');
  function scriptText(id) {
    const found=nativeCall('lookupEspmRecordById',id);
    const field=found && found.record && (found.record.fields || []).find(f=>f.type==='VMAD');
    return field ? Buffer.from(field.data).toString('latin1').toLowerCase() : '';
  }
  function isGate(o) {
    if(!gateKinds.has(o.base)) {
      const text=scriptText(o.base);
      gateKinds.set(o.base,text.includes('raise') ? 'bridge' :
        text.includes('default2stateactivator') || text.includes('norportcullisscript') ? 'gate' : '');
    }
    if(gateKinds.get(o.base)) return gateKinds.get(o.base)==='gate';
    // Placed with its own script, a base without one can still be a gate.
    const own=scriptText(o.id);
    return !own.includes('raise') && (own.includes('default2stateactivator') || own.includes('norportcullisscript'));
  }
  function gatesOf(bank,pos) {
    if(bankGates.has(bank)) return bankGates.get(bank);
    const gates=[];
    if(api.getNavmeshObstacles) {
      for(const o of nativeCall('getNavmeshObstacles',bank.cell,pos)) {
        if(!isGate(o)) continue;
        const b=o.bounds,k=o.scale>0 ? o.scale : 1,z=o.rot[2];
        gates.push({id:o.id,x:o.pos[0],y:o.pos[1],cos:Math.cos(z),sin:Math.sin(z),
          x0:b[0]*k-GATE_REACH,x1:b[3]*k+GATE_REACH,y0:b[1]*k-GATE_REACH,y1:b[4]*k+GATE_REACH,
          bottom:o.pos[2]+b[2]*k-GATE_BELOW,top:o.pos[2]+b[5]*k});
      }
    }
    bankGates.set(bank,gates);
    return gates;
  }
  // Whether a gate's footprint covers any of a triangle. The triangle is
  // turned into the gate's own frame, where the footprint is a box; they
  // meet unless the box's two sides or the triangle's three edges part them.
  function covers(g,points) {
    if(Math.max(...points.map(p=>p[2]))<g.bottom || Math.min(...points.map(p=>p[2]))>g.top) return false;
    const local=points.map(p=>{
      const dx=p[0]-g.x,dy=p[1]-g.y;
      return [dx*g.cos-dy*g.sin,dx*g.sin+dy*g.cos];
    });
    if(Math.max(...local.map(p=>p[0]))<g.x0 || Math.min(...local.map(p=>p[0]))>g.x1 ||
        Math.max(...local.map(p=>p[1]))<g.y0 || Math.min(...local.map(p=>p[1]))>g.y1) return false;
    const box=[[g.x0,g.y0],[g.x1,g.y0],[g.x1,g.y1],[g.x0,g.y1]];
    for(let e=0;e<3;e++) {
      const p=local[e],q=local[(e+1)%3],nx=q[1]-p[1],ny=p[0]-q[0];
      const side=v=>(v[0]-p[0])*nx+(v[1]-p[1])*ny,third=side(local[(e+2)%3]);
      if(third>0 ? box.every(v=>side(v)<0) : third<0 && box.every(v=>side(v)>0)) return false;
    }
    return true;
  }
  function gateShut(g) {
    const at=now(),known=gateStates.get(g.id);
    if(known && at-known.at<GATE_READ_EVERY) return known.shut;
    let shut;
    if(nativeCall('get',g.id,'isDisabled')) shut=false;
    else {
      const last=nativeCall('get',g.id,'lastAnimEvent');
      shut=typeof last==='string' && last ? !/^open/i.test(last) : !startPose(g.id);
    }
    gateStates.set(g.id,{at,shut});
    return shut;
  }
  // Whether a route may enter n: no shut gate stands over it.
  function passable(a,n) {
    let known=nodeGates.get(n);
    if(!known || known.bank!==a.bank) {
      const gates=gatesOf(a.bank,a.pos);
      // The mesh keeps each visited triangle alive. One empty list for the bank is enough.
      if(!gates.length) return true;
      known={bank:a.bank,gates:gates.filter(g=>covers(g,n.points))};
      nodeGates.set(n,known);
    }
    return !known.gates.some(gateShut);
  }
  /*
    WHY A FIGHT ENDS (#8546). On Main on 17 Dec 2026 a tester said the
    draugr stop chasing as soon as you step a little away. A fight ends here
    when its target dies or goes, leaves the cell, goes past 4096 or out of
    the room the fight keeps to (#8985: the cell for a fight, the home
    circle for one starting), stops being hostile, or has no way to it, and
    nothing said which, so the cause could not be told from the server's
    log. One line when a fight with a person ends, naming the reason, the
    distance and the leash, so the next report says which rule it was.
  */
  const PATH_LIMIT=128,LONG_LIMIT=1024,LONG_EVERY=1000;
  // A fight keeps to the actor's cell, not its home circle (#8985): see
  // update(). Anything else keeps to the home circle.
  function withinCell(a,pos,cell=a.cell) {
    // A pet that follows its owner (#8109) has no home cell either: it goes
    // through every door its owner does.
    if(a.policy && a.policy.follow) return true;
    return !a.policy || cell===a.policy.cell;
  }
  /*
    DOWN IS OUT OF THE FIGHT (#10522). A person whose health would reach
    nothing goes down instead of dying (injury-and-disease.ts, goDown), and
    the engine keeps them alive at the share that module gives it, so the
    engine's isDead never names them. The down is the thornswoodDown property
    that module keeps; warrior maneuvers read it for the same reason (#7705).
    Until 28 Dec 2026 nothing here did: on Main on 24 Dec two NPCs that put a
    person down went on swinging at them, 36 blows in 20 seconds, each at the
    1% a down holds. Nobody has the property until their first down.
  */
  function downOf(id) {
    const d=nativeCall('get',id,'thornswoodDown');
    return !!(d && d.down);
  }
  // live: the state just read from the engine, where a person must be connected.
  function lostTarget(a,t,room,live) {
    return t.isDead || t.isHuman && t.isDown || t.isDisabled || live && t.isHuman && !t.isConnected ||
      t.cellOrWorld!==a.cell || distance(a.pos,t.pos)>4096 || !room(a,t.pos);
  }
  /*
    THE WAY OVER A LONGER DISTANCE (#10552). pathTo spreads evenly to every
    side, so its triangles run out long before it is across a big hall, and an
    enemy there counted as out of reach. This one takes next, each time, the
    triangle on the shortest way so far, counting what is left as the crow
    flies, and looks at no more than LONG_LIMIT.
  */
  function longWay(a,targetNode,targetPos,inside=withinCell,enter=passable) {
    if(!inside(a,targetPos)) return null;
    const open=[],known=new Map(),done=new Set();
    const add=(n,from,middle,gone)=>{
      const old=known.get(n);
      if(old && old.gone<=gone) return;
      const at=n===a.node ? a.pos : middle,entry={n,from,middle,gone,at,all:gone+distance(at,targetPos)};
      known.set(n,entry);
      let lo=0,hi=open.length;
      while(lo<hi) {const mid=(lo+hi)>>1;if(open[mid].all>entry.all) lo=mid+1;else hi=mid;}
      open.splice(lo,0,entry);
    };
    add(a.node,null,null,0);
    while(open.length && done.size<LONG_LIMIT) {
      const entry=open.pop(),n=entry.n;
      if(done.has(n)) continue;
      done.add(n);
      if(n===targetNode) {
        const way=[targetPos];
        for(let e=entry;e.from;e=e.from) way.push(standAt(a,e.middle));
        return way.reverse();
      }
      for(const link of n.links) {
        const m=link.node;
        if(done.has(m) || !a.bank.meshes.has(m.mesh) || !walkable(m,a.state)) continue;
        const middle=link.middle;
        if(inside(a,standAt(a,middle)) && inside(a,standAt(a,m.center)) && enter(a,m))
          add(m,entry,middle,entry.gone+distance(entry.at,middle));
      }
    }
    return null;
  }
  // The way in a fight: the near one every step, the long one once in
  // LONG_EVERY, walked until the next.
  function wayTo(a,node,pos,room,at) {
    const short=pathTo(a,node,pos,room);
    if(short) {a.long=false;return short;}
    if(at>=(a.longAt || 0)) {
      a.longAt=at+LONG_EVERY;
      const way=longWay(a,node,pos,room);
      a.long=!!way;
      return way;
    }
    return a.long && a.path.length ? a.path : null;
  }
  function pathTo(a,targetNode,targetPos,inside=withinHome,limit=PATH_LIMIT) {
    if(!inside(a,targetPos)) return null;
    if(a.node===targetNode) return [targetPos];
    const queue=[a.node],previous=new Map([[a.node,null]]);
    for(let i=0;i<queue.length && i<limit;i++) {
      const n=queue[i];
      if(n===targetNode) {
        const edges=[];let at=n;
        while(previous.get(at)) {const edge=previous.get(at);edges.push(edge.middle);at=edge.from;}
        return edges.reverse().map(p=>p.map((v,j)=>v+(j===2 ? a.lift : 0))).concat([targetPos]);
      }
      for(const link of n.links) {
        if(!previous.has(link.node) && a.bank.meshes.has(link.node.mesh) && walkable(link.node,a.state) &&
            inside(a,standAt(a,link.middle)) && inside(a,standAt(a,link.node.center)) && passable(a,link.node)) {
          previous.set(link.node,{from:n,middle:link.middle});queue.push(link.node);
        }
      }
    }
    return null;
  }
  /*
    WHETHER AN ARCHER HAS A CLEAR SHOT (#10192). The server has no walls, only
    the navmesh, and the navmesh ends at them. So a shot is clear when the
    straight line to the target runs over triangles joined edge to edge all
    the way, past no shut gate, and no floor on the way stands higher than the
    line from the archer's chest to the target's. Without that the archer
    walks towards its target as any other fighter does, until it has one. It
    is stricter than the eye: over a gap in the floor, or off a ledge, there
    is a shot this does not see, and the archer walks round for it. What the
    arrow then meets on its way is for the game of whoever it is shot at.
  */
  const CHEST=64;
  // How long a bow just taken up is on its way into the hands, in ms: the
  // engine lets no archer draw it sooner (ServerNpcShoot, kInHands).
  const BOW_OUT=1500;
  function clearShot(a,targetNode,to) {
    const from=a.pos,dx=to[0]-from[0],dy=to[1]-from[1],eye=from[2]+CHEST,rise=to[2]+CHEST-eye;
    const passed=new Set();
    let n=a.node,reached=0;
    while(n!==targetNode) {
      passed.add(n);
      const points=n.points;
      let next=null,at=-1;
      for(const link of n.links) {
        if(passed.has(link.node)) continue;
        const p=points[link.edge],q=points[(link.edge+1)%3],ex=q[0]-p[0],ey=q[1]-p[1],across=dx*ey-dy*ex;
        if(Math.abs(across)<0.000001) continue;
        const px=p[0]-from[0],py=p[1]-from[1];
        // How far along the line, and along the edge, the two cross.
        const t=(px*ey-py*ex)/across,u=(px*dy-py*dx)/across;
        if(u<-0.00001 || u>1.00001 || t<reached-0.00001 || t>1.00001 || t<=at) continue;
        if(p[2]+u*(q[2]-p[2])>eye+t*rise) continue;
        next=link.node;at=t;
      }
      if(!next || !passable(a,next)) return false;
      n=next;reached=at;
    }
    return true;
  }
  // The way back into the home circle after a fight carried the actor out
  // of it (#8985): the fewest triangles from where it stands to one whose
  // point it would stand on is inside the circle, through the middle of each
  // edge it crosses, as a chase's route goes. That point is the home itself
  // on the triangle the home is on, else the triangle's centre. Each leg
  // stays inside one triangle, so every step of it is on the navmesh. The
  // search reads only what the actor's bank holds, once per walk home.
  function routeHome(a) {
    const home=a.policy.home,homeNode=locate(a.bank,home,a.state);
    const goal=n=>{
      if(n===homeNode) {const z=npcSurface(n,home);if(z!==null) {const p=standAt(a,[home[0],home[1],z]);if(withinHome(a,p)) return p;}}
      const c=standAt(a,n.center);
      return withinHome(a,c) ? c : null;
    };
    const queue=[a.node],previous=new Map([[a.node,null]]);
    for(let i=0;i<queue.length;i++) {
      const n=queue[i],end=goal(n);
      if(end) {
        const edges=[];let at=n;
        while(previous.get(at)) {const edge=previous.get(at);edges.push(edge.middle);at=edge.from;}
        return edges.reverse().map(p=>standAt(a,p)).concat([end]);
      }
      for(const link of n.links) {
        if(!previous.has(link.node) && a.bank.meshes.has(link.node.mesh) && walkable(link.node,a.state) && passable(a,link.node)) {
          previous.set(link.node,{from:n,middle:link.middle});queue.push(link.node);
        }
      }
    }
    return null;
  }
  /*
    WORK HOURS (#4641). An NPC whose policy has work (a guild trader: the
    population policy sets it) keeps its post in those hours: it stays within
    work.radius of its home, and when the hours start somewhere else in its
    home range it walks back on verified navigation. Outside them it walks its
    whole home range, as every other NPC does at any hour.

    The hour is the server's game clock: GameClock.h in the fork (#8449) makes
    the game hour the UTC hour, and each person's sky is painted from that
    same hour (TimeService, the GameHour global). The runtime's clock is
    Date.now, so the hour is read from the time a step already took, with no
    clock read of its own.
  */
  const DAY_MS=86400000,POST_SEARCH=1024;
  // Reported once each: in its hours, with no verified route back to its post.
  const postUnreachable=new Set();
  function atWork(a,at) {
    const w=a.policy && a.policy.work;
    if(!w) return false;
    const hour=(((at%DAY_MS)+DAY_MS)%DAY_MS)/3600000;
    return w.from<=w.to ? hour>=w.from && hour<w.to : hour>=w.from || hour<w.to;
  }
  function atPost(a,pos) {
    return distance(a.policy.home,pos)<=a.policy.work.radius;
  }
  // The way back to the post: the nearest triangle (by edges crossed) whose
  // centre is at the post, over the same edges a walk may cross, inside the
  // home range. Null when the post cannot be reached from here.
  function routeToPost(a) {
    const lifted=p=>p.map((v,j)=>v+(j===2 ? a.lift : 0));
    const queue=[a.node],previous=new Map([[a.node,null]]);
    for(let i=0;i<queue.length && i<POST_SEARCH;i++) {
      const n=queue[i];
      if(atPost(a,standAt(a,n.center))) {
        const points=[lifted(n.center)];let at=n;
        while(previous.get(at)) {const edge=previous.get(at);points.push(lifted(edge.middle));at=edge.from;}
        return points.reverse();
      }
      for(const link of n.links) {
        if(!previous.has(link.node) && a.bank.meshes.has(link.node.mesh) && walkable(link.node,a.state) &&
            withinHome(a,standAt(a,link.middle)) && withinHome(a,standAt(a,link.node.center)) && passable(a,link.node)) {
          previous.set(link.node,{from:n,middle:link.middle});queue.push(link.node);
        }
      }
    }
    return null;
  }
  /*
    ROUNDS. An enemy of a place made for stealth with a round (the population policy
    picks its points) walks from one point to the next and stands a few
    seconds at each, over the same edges a walk may cross. The search is made
    once a leg and only while somebody is near enough to meet it: with nobody
    there it stands where it is. False when no point can be reached, and it
    wanders as any other does.
  */
  function walkRound(a) {
    const round=a.policy.round;
    if(!near.has(a.id)) return true;
    for(let i=0;i<round.length;i++) {
      a.leg=((a.leg || 0)+1)%round.length;
      const to=round[a.leg],node=locate(a.bank,to,a.state);
      if(!node) continue;
      const there=standAt(a,[to[0],to[1],npcSurface(node,to)]);
      if(distance(a.pos,there)<32) continue;
      const route=pathTo(a,node,there,withinHome,Infinity);
      if(route) {a.sequence++;a.path=route;return true;}
    }
    return false;
  }
  function ambient(a,at) {
    if(a.policy && a.policy.round && walkRound(a)) return;
    let inside=p=>withinHome(a,p);
    if(atWork(a,at)) {
      if(atPost(a,a.pos)) inside=p=>withinHome(a,p) && atPost(a,p);
      else {
        const route=routeToPost(a);
        if(route) {a.sequence++;a.path=route;postUnreachable.delete(a.id);return;}
        if(!postUnreachable.has(a.id)) {
          postUnreachable.add(a.id);
          report('NPC '+a.id.toString(16)+' is in its work hours and has no verified route back to its post; it walks its home range');
        }
      }
    }
    const links=a.node.links.filter(l=>a.bank.meshes.has(l.node.mesh) && walkable(l.node,a.state) &&
      inside(standAt(a,l.middle)) && inside(standAt(a,l.node.center)) && passable(a,l.node));
    a.sequence++;
    if(links.length) {
      const link=links[(a.sequence+a.id)%links.length];
      const lifted=p=>p.map((v,j)=>v+(j===2 ? a.lift : 0));
      a.path=[lifted(link.middle),lifted(link.node.center)];
    } else {
      // A triangle interior is a safe route even without an outgoing edge.
      const corner=a.node.points[a.sequence%3];
      const p=a.node.center.map((v,j)=>v*0.75+corner[j]*0.25+(j===2 ? a.lift : 0));
      if(inside(p)) a.path=[p];
      else if(a.policy) {
        // A small home circle may fit wholly inside one large triangle.
        // Follow a short segment inside the current face and the home sphere.
        let origin=a.policy.home.slice();
        const homeSurface=npcSurface(a.node,origin);
        if(homeSurface!==null) origin[2]=homeSurface+a.lift;
        else {
          // Project the home onto this face. A saved position can be on the
          // adjacent face while still inside its home range.
          const candidates=a.node.points.map((v,i)=>{
            const first=v.map((n,j)=>n+(j===2 ? a.lift : 0));
            const next=a.node.points[(i+1)%3].map((n,j)=>n+(j===2 ? a.lift : 0));
            const edge=next.map((n,j)=>n-first[j]),size=edge.reduce((n,v)=>n+v*v,0);
            const fraction=Math.max(0,Math.min(1,edge.reduce((n,v,j)=>n+v*(origin[j]-first[j]),0)/Math.max(size,0.001)));
            return first.map((n,j)=>n+edge[j]*fraction);
          });
          origin=candidates.sort((x,y)=>distance(x,a.policy.home)-distance(y,a.policy.home))[0];
        }
        // Vertical projection on a slope can leave the home sphere. The
        // current position is already on this face and inside the leash.
        if(!inside(origin)) origin=a.pos.slice();
        const delta=p.map((v,j)=>v-origin[j]);
        let low=0,high=1;
        for(let i=0;i<20;i++) {
          const mid=(low+high)/2,point=origin.map((v,j)=>v+delta[j]*mid);
          if(inside(point)) low=mid;else high=mid;
        }
        const local=origin.map((v,j)=>v+delta[j]*low*0.5);
        local[2]=npcSurface(a.node,local)+a.lift;
        a.path=inside(local) ? [local] : [];
      }
    }
  }
  /*
    SUMMONS (#9538). A summoned creature fights what fights its caster:
    the nearest NPC within SIGHT of the caster whose fight is with the
    caster or with the creature, or who would start one with the caster
    (hostile(), the game's own rule, the aggro radius included). It never
    starts a fight with a person; one who strikes it is fought back like
    any blow (combatTarget, in update). With nobody to fight it follows its
    caster the way a pet follows its owner: its policy's follow names the
    caster (npc-population-policy.ts), and followPlan takes it there.

    AN ENEMY'S CREATURE (#10536): the caster is one of the NPCs here. It is on
    that NPC's side and fights whoever that NPC fights now, a person too. What
    either of the two knows of where that person is, the creature goes by. It
    and its caster, and its caster's own kind, never turn on one another.

    UNDER COMMAND (#10588): while options.heldBy says 'command', an NPC is the
    creature of the person options.heldFrom names, and fights by the rules
    above. It turns on nobody in that person's party, nor on their creatures,
    nor they on it. When it begins and when it ends, the NPC forgets the fight
    it was in, and nobody answers a blow it struck while it was commanded.
  */
  const party=options && options.party || (()=>false);
  const summonOf=a=>a.command || a.policy && a.policy.summon || null;
  function command(a,by,at) {
    if((a.command ? a.command.caster : 0)===by) return;
    a.command=by ? {caster:by} : null;
    calmDown(a);
    a.running=false;a.search=null;a.boss=null;a.path=[];a.goal=null;a.dwell=0;a.target=0;a.engaged=0;
    a.lostAt=at;a.freedAt=at;
  }
  // Who is behind an actor in the end: a commanded mage's creature is the
  // commander's too. Itself, when nobody is.
  function topOf(id) {
    for(let a=actors.get(id),by;a && (by=summonOf(a));a=actors.get(id)) id=by.caster;
    return id;
  }
  function casterOf(summon) {
    const person=humans.get(summon.caster),npc=person ? null : actors.get(summon.caster);
    return person || (npc && !npc.state.isDead && !npc.state.isDisabled ? npc.state : null);
  }
  function sideOf(other) {
    return summonOf(other) ? casterOf({caster:topOf(other.id)}) : other.state;
  }
  // Whether an actor and somebody, a person too, never fight each other.
  function oneSide(a,id) {
    const b=actors.get(id),by=summonOf(a),of=b && summonOf(b);
    if(!by && !of) return false;
    const p=topOf(a.id),q=topOf(id);
    if(p===q) return true;
    const one=actors.get(p),other=actors.get(q);
    if(one || other) return !!one && !!other && kin(one,other);
    return !!(a.command || b && b.command) && party(p,q);
  }
  // Whose side a target is on, read now: a summon's is its caster's.
  function liveSide(id,live) {
    const other=actors.get(id);
    return other && summonOf(other) ? sideOf(other) || {factions:[],isHuman:false} : factionData(live);
  }
  function casterFoe(a,casterId,caster) {
    const npc=actors.get(casterId);
    if(npc && (npc.mode==='combat' || npc.mode==='cover') && npc.target!==a.id) {
      const foe=humans.get(npc.target) || (actors.has(npc.target) ? actors.get(npc.target).state : null);
      if(foe && !oneSide(a,npc.target)) return {target:npc.target,targetState:foe};
    }
    let target=0,targetState=null,best=Infinity;
    const x=Math.floor(caster.pos[0]/512),y=Math.floor(caster.pos[1]/512);
    let inspected=0;
    search: for(let dx=-3;dx<=3;dx++) for(let dy=-3;dy<=3;dy++) {
      for(const id of npcTiles.get(caster.cellOrWorld+':'+(x+dx)+':'+(y+dy)) || []) {
        if(id===a.id) continue;
        const other=actors.get(id);
        if(!other || other.state.isDead || other.state.isDisabled || oneSide(a,id)) continue;
        const near=distance(other.pos,caster.pos);
        if(near>SIGHT) continue;
        const fights=(other.mode==='combat' && (other.target===casterId || other.target===a.id)) ||
          hostile(other.state,sideOf(a) || caster,near);
        const d=distance(other.pos,a.pos);
        if(fights && d<best) {target=id;targetState=other.state;best=d;}
        if(++inspected>=48) break search;
      }
    }
    return {target,targetState};
  }
  // A trader looks over its wares on every third pause at work (#9034).
  // No furniture here: the actor stands on its own triangle. The fork
  // remembers the event for later arrivals, so send the exit once, before
  // the next walk or attack, rather than replaying it on each standing step.
  function shopGesture(a,event) {
    // A weapon drawn between state reads makes the engine refuse an idle.
    // Missing one gesture must not take the trader out of service.
    try {nativeCall('playNpcIdle',a.id,event);return true;}
    catch(e) {if(stopped) throw e;return false;}
  }
  function endShopIdle(a) {
    if(!a.shopIdle) return;
    a.shopIdle=false;
    shopGesture(a,'IdleForceDefaultState');
  }
  /*
    FRIENDS (#10552). Patrick, 27 Dec 2026: "An attacked enemy brings friends
    of its own kind within about 15 metres, and only in the same room. A quiet
    kill brings nobody", at most three to a call and never through a shut
    door. Until then two bandits at one fire watched the third one die. One
    that takes a blow from a person and lives calls once a fight. Who comes
    does not call in turn, or one arrow would bring the whole camp; one that
    is hit itself does.
  */
  const CALL=1050,CALLED_MOST=3;
  // Those of a's own kind, by the catalogue's species; without one (staff's
  // spawns), by a faction they share. Nobody's pet, nobody's summon.
  function kin(a,b) {
    const p=a.policy || {},q=b.policy || {};
    if(q.docile || p.docile || summonOf(a) || summonOf(b)) return false;
    if(p.species && q.species) return npcKin(p.species)===npcKin(q.species);
    return a.state.factions.some(f=>b.state.factions.some(g=>g.id===f.id));
  }
  function kinNear(a,range,fits=b=>!b.state.isDead && !b.state.isDisabled) {
    const found=[],x=Math.floor(a.pos[0]/512),y=Math.floor(a.pos[1]/512),wide=Math.ceil(range/512);
    for(let dx=-wide;dx<=wide;dx++) for(let dy=-wide;dy<=wide;dy++) {
      for(const id of npcTiles.get(a.cell+':'+(x+dx)+':'+(y+dy)) || []) {
        const b=actors.get(id);
        if(!b || b===a || !kin(a,b) || !fits(b)) continue;
        const d=distance(a.pos,b.pos);
        if(d<=range) found.push({b,d});
      }
    }
    return found.sort((p,q)=>p.d-q.d).map(({b})=>b);
  }
  const lengthOf=(from,path)=>path.reduce((sum,p,i)=>sum+distance(p,i ? path[i-1] : from),0);
  function callFriends(a,target,seenAt,at,most,range=CALL) {
    let came=0;
    for(const b of kinNear(a,range)) {
      if(came===most) break;
      if(b.paused || b.running || b.mode==='combat' || b.mode==='flee' || b.mode==='cover' || spares(b,target)) continue;
      const way=longWay(b,a.node,a.pos,withinCell,(c,n)=>passable(c,n) && !doorShut(n));
      if(!way || lengthOf(b.pos,way)>range*1.5) continue;
      b.mode='combat';b.target=target;b.engaged=target;b.awareOf=target;b.awareAt=at;b.lastSeen=seenAt.slice();
      b.called=true;b.search=null;b.path=[];b.dwell=0;came++;
    }
    return came;
  }
  /*
    SOMEWHERE OUT OF SIGHT (#10552), for one that runs and one that can't
    reach whoever it fights: the way to the nearest floor, in triangles from
    where it stands, that has no clear line to them and is at least least
    away from them, and without any, to the furthest there is, when that is
    further than now. It never goes past them. Each look at a line costs
    something, so a search goes on from step to step, HIDE_WORK ms at a time.
  */
  const HIDE_LIMIT=1000,HIDE_WORK=2,HIDE_PAST=250;
  const hiding=new Map();
  function* hideouts(a,floor,least) {
    const queue=[a.node],previous=new Map([[a.node,null]]),threat=floor.to,d0=distance(a.pos,threat);
    const way=n=>{
      const points=[standAt(a,n.center)];let at=n;
      while(previous.get(at)) {const edge=previous.get(at);points.push(standAt(a,edge.middle));at=edge.from;}
      return points.reverse();
    };
    let far=null;
    for(let i=0;i<queue.length && i<HIDE_LIMIT;i++) {
      const n=queue[i],c=n.center,d=distance(c,threat);
      if(i && d>=least) {
        if(!inView(a,floor,n,c)) return way(n);
        yield;
      }
      if(i && (!far || d>far.d)) far={n,d};
      for(const link of n.links) {
        const m=link.node;
        if(previous.has(m) || !a.bank.meshes.has(m.mesh) || !walkable(m,a.state) || !passable(a,m) ||
            !withinCell(a,m.center) || distance(m.center,threat)<Math.min(HIDE_PAST,d0)) continue;
        previous.set(m,{from:n,middle:link.middle});queue.push(m);
      }
    }
    return far && far.d>d0+200 ? way(far.n) : null;
  }
  // The way there, null when there is none, undefined while it is looked for.
  function hideout(a,floor,least) {
    const job=hiding.get(a.id) || hideouts(a,floor,least),begin=now();
    hiding.set(a.id,job);
    do {
      const step=job.next();
      if(step.done) {hiding.delete(a.id);return step.value;}
    } while(now()-begin<HIDE_WORK);
    return undefined;
  }
  // The people in its cell that see where it stands, nearest first.
  function watchers(a) {
    return [...humans.values()].filter(h=>h.cellOrWorld===a.cell && distance(h.pos,a.pos)<=4096)
      .sort((p,q)=>distance(p.pos,a.pos)-distance(q.pos,a.pos))
      .filter(h=>{const floor=floorOf(a,h);return floor && inView(a,floor);});
  }
  /*
    THEY ONLY RUN (#10552; npcRuns says who and when), and nobody runs while
    a Courage or a Rally holds them there. It runs out of the sight of
    everybody in its room, and is gone: options.gone takes it out of
    the world as beaten, until its own time to come back. With nowhere to run
    it turns and fights to the end. false once it is not running any more.
  */
  const RUN_LEAST=1200;
  function runAway(a) {
    if(a.path.length) return true;
    const seers=watchers(a);
    if(!seers.length) {
      hiding.delete(a.id);a.running=false;options.gone(a.id);
      return true;
    }
    const way=hideout(a,floorOf(a,seers[0]),RUN_LEAST);
    if(way===null) {a.running=false;a.cornered=true;return false;}
    a.path=way || [];
    return true;
  }
  function wantsAway(a,s,at) {
    const p=a.policy;
    if(!p || !options || !options.gone || a.cornered || p.kind!=='enemy' || p.boss || bossToo(a.id) ||
        npcKin(p.species)!=='people' || s.isRallied || at<(a.hold ? a.hold.until : 0)) return false;
    const health=healthOf(a.id);
    return npcRuns(s.confidence,health,false) || npcRuns(s.confidence,health,true) && !kinNear(a,CALL).length;
  }
  function healthOf(id) {
    const p=nativeCall('get',id,'percentages');
    return p && Number.isFinite(p.health) ? p.health : 1;
  }
  /*
    OUT OF REACH (#10552). Patrick, 27 Dec 2026, on somebody who shoots from a
    rock: "After 3 seconds it walks behind the nearest cover or out of your
    range, and comes back when you are down." Until then it gave up and stood
    there. It stands and faces them for OFF_WAIT, then goes where they can't
    see it, and further once they can again. It holds on to the fight
    meanwhile, and is back in it the moment there is a way to them. One that
    can shoot or cast from where it stands does that instead.
  */
  const OFF_WAIT=3000,OFF_LOOK=1000;
  function takeCover(a,at,floor) {
    if(!a.offSince) {a.offSince=at;a.path=[];}
    if(at-a.offSince<OFF_WAIT) return;
    if(a.mode!=='cover') {a.mode='cover';a.path=[];a.coverLook=0;}
    if(a.path.length || !floor || at<a.coverLook) return;
    if(!inView(a,floor)) {a.coverLook=at+OFF_LOOK;return;}
    const way=hideout(a,floor,0);
    if(way===undefined) return;
    a.coverLook=at+OFF_LOOK;a.path=way || [];
  }
  /*
    LOOKING FOR SOMEBODY IT LOST (#10552; SIGHT AND HEARING above): to where
    it last saw them at a run, then about there at a walk for LOOK ms. false
    when it is done, and goes back to what it did.
  */
  function lookFor(a,at) {
    const s=a.search;
    if(!s.until) {
      if(a.path.length) return true;
      const node=locate(a.bank,s.pos,a.state);
      const way=!s.went && node && longWay(a,node,standAt(a,[s.pos[0],s.pos[1],npcSurface(node,s.pos)]));
      s.went=true;
      if(way) {a.path=way;return true;}
      s.until=at+LOOK;a.dwell=at+1000;
      return true;
    }
    if(at>=s.until) {a.search=null;a.path=[];a.dwell=0;return false;}
    if(!a.path.length && at>=a.dwell) {
      const links=a.node.links.filter(l=>a.bank.meshes.has(l.node.mesh) && walkable(l.node,a.state) && passable(a,l.node) &&
        withinCell(a,l.node.center) && distance(l.node.center,s.pos)<=LOOK_AROUND);
      const link=links[Math.floor(roll()*links.length)];
      a.dwell=at+1500;
      if(link) a.path=[standAt(a,link.middle),standAt(a,link.node.center)];
    }
    return true;
  }
  /*
    ONE BLOW AT A TIME (#10552; npcNextBlow has the odds by tier). What comes
    next is chosen as a blow begins, so it is what follows that one. From tier
    4 on, somebody who hides behind a shield is bashed.
  */
  const roll=options && options.random || Math.random;
  const movesOf=a=>a.moves || (a.moves=nativeCall('getServerNpcMoves',a.id));
  function lowerGuard(a) {
    if(!a.guardUntil) return;
    a.guardUntil=0;nativeCall('setNpcBlocking',a.id,false);
  }
  function raiseGuard(a,at,ms) {
    if(!nativeCall('setNpcBlocking',a.id,true)) return false;
    a.guardUntil=at+ms;
    return true;
  }
  function strike(a,target,blow) {
    if(!nativeCall('serverNpcAttack',a.id,target,blow)) return false;
    attacks++;a.guardUntil=0;
    return true;
  }
  function fightOn(a,s,target,t,at) {
    const moves=movesOf(a),tier=s.difficultyTier || 0;
    if(a.guardUntil) {
      if(at<a.guardUntil) return;
      if(a.next==='bash') {if(strike(a,target,'bash')) a.next='swing';else lowerGuard(a);return;}
      lowerGuard(a);
    }
    if(a.next==='guard') {
      if(s.swingEndsIn>0) return;
      a.next='swing';
      if(raiseGuard(a,at,npcGuardFor(roll()))) return;
    }
    const bash=moves.bash && (a.next==='bash' || tier>=NPC_BASHES_FROM && t.isBlocking);
    if(strike(a,target,bash ? 'bash' : a.next==='power' ? 'power' : 'swing')) a.next=npcNextBlow(tier,moves,roll());
  }
  // The five moves of the bosses of tiers 4 and 5 (npc-boss-moves.ts).
  const bossToo=options && options.bossToo || (()=>false),throwDown=options && options.throwDown || (()=>false);
  const bossMoves=createNpcBossMoves({
    strike,throwDown,
    guard:(a,ms)=>raiseGuard(a,now(),ms),
    near:(a,range)=>[...humans].filter(([,h])=>h.cellOrWorld===a.cell && !h.isDown).map(([id,h])=>({id,d:distance(h.pos,a.pos)}))
      .filter(({d})=>d<=Math.min(range,4096)).sort((p,q)=>p.d-q.d),
    call:(a,most)=>callFriends(a,a.target,a.lastSeen,now(),most,CALL*2),
    // Its dead stand up where they fell, as the engine stands anybody up.
    raise:(a,most)=>options && options.raise ? kinNear(a,CALL*2,b=>b.state.isDead && !b.state.isDisabled)
      .filter(b=>!(b.policy && b.policy.boss)).slice(0,most).filter(b=>options.raise(b.id)).length : 0,
    after(a,id,ms) {
      const h=humans.get(id),floor=h && notices(a,id,h,true) && floorOf(a,h);
      if(!floor || !longWay(a,floor.node,standAt(a,floor.pos))) return false;
      hold(a.id,id,ms);
      return true;
    }
  });
  /*
    HELD ON SOMEBODY (#10552). Patrick, 27 Dec 2026: "An enemy a Bulwark hit
    or bashed stays on them for 6 seconds, whoever else hits it." The combat
    blocks tell which blow was a Bulwark's (__thornswoodNpcHold.hit).
  */
  const HOLD=6000;
  function hold(id,person,ms=HOLD) {
    const a=actors.get(id),h=humans.get(person);
    if(!a || !h || a.policy && a.policy.docile || summonOf(a) && !actors.has(topOf(id))) return false;
    a.hold={id:person,until:now()+ms};a.awareOf=person;a.awareAt=now();a.lastSeen=h.pos.slice();
    return true;
  }
  /*
    SPELLS (#10552, with the magic blocks). options.casting is what an enemy's
    spells do: rangeOf(npc) is how far they carry, 0 without any, and
    act(npc,target,info) casts what fits now and says for how many ms that
    keeps it standing, 0 for nothing. options.heldBy says what holds an NPC
    now: 'frozen' does nothing at all, 'calm' fights nobody, 'fear' runs from
    options.heldFrom, 'frenzy' goes for whoever is nearest, its friends too, and
    'command' has it fight for options.heldFrom (UNDER COMMAND, above).
  */
  const casting=options && options.casting || null,KEEPS_OFF=350,CAST_WAIT=6000;
  const heldBy=options && options.heldBy || (()=>''),heldFrom=options && options.heldFrom || (()=>0);
  // One step away from whoever is close, still facing them: a triangle
  // beside its own that is further off and that it can see them from.
  function stepBack(a,from) {
    const d=distance(a.pos,from);
    const links=a.node.links.filter(l=>a.bank.meshes.has(l.node.mesh) && walkable(l.node,a.state) && passable(a,l.node) &&
      withinCell(a,l.node.center) && distance(standAt(a,l.node.center),from)>d+20)
      .sort((p,q)=>distance(q.node.center,from)-distance(p.node.center,from));
    if(!links.length) return false;
    a.path=[standAt(a,links[0].middle),standAt(a,links[0].node.center)];
    return true;
  }
  function nearestTo(a) {
    let target=0,targetState=null,best=SIGHT;
    for(const [id,h] of humans) {
      const d=h.cellOrWorld===a.cell && !h.isDown ? distance(h.pos,a.pos) : Infinity;
      if(d<best) {target=id;targetState=h;best=d;}
    }
    const x=Math.floor(a.pos[0]/512),y=Math.floor(a.pos[1]/512);
    for(let dx=-2;dx<=2;dx++) for(let dy=-2;dy<=2;dy++) for(const id of npcTiles.get(a.cell+':'+(x+dx)+':'+(y+dy)) || []) {
      const b=actors.get(id);
      if(!b || b===a || b.state.isDead || b.state.isDisabled || b.policy && b.policy.docile) continue;
      const d=distance(b.pos,a.pos);
      if(d<best) {target=id;targetState=b.state;best=d;}
    }
    return {target,targetState};
  }
  // A blow it took since the last step, from the engine's memory of it.
  function tookBlow(a,s,at) {
    if(!s.combatTarget) return false;
    const when=at-(s.combatTargetAge || 0);
    if(a.blowBy===s.combatTarget && when<=a.blowAt+200) return false;
    a.blowBy=s.combatTarget;a.blowAt=when;
    return true;
  }
  // What a fight kept, let go when it ends.
  function calmDown(a) {
    lowerGuard(a);hiding.delete(a.id);
    a.called=false;a.cornered=false;a.moves=null;a.next='swing';a.offSince=0;a.hold=null;a.castUntil=0;a.castAt=0;a.castFrom=0;a.awareOf=0;
  }
  function update(a,longest) {
    const at=now(),elapsed=Math.min(longest,Math.max(0,at-a.last));a.last=at;
    const s=swimming(factionData(nativeCall('getNpcAIState',a.id)),a.policy);
    if(population&&population.worldNpcState)population.worldNpcState(a.id,s,()=>!stopped);
    if(s.isStaggered) {endShopIdle(a);a.guardUntil=0;return;}
    if(!validState(s)) throw new Error('Invalid live state');
    a.state=s;
    // How fast it wanders, and how fast it chases or flees: its race's walk
    // and run, from the engine (#7312). Until 30 Nov 2026 every NPC moved at
    // 60 in every mode and every game played a walk, so a chase was a walk.
    if(!Number.isFinite(s.walkSpeed) || s.walkSpeed<0 || !Number.isFinite(s.runSpeed) || s.runSpeed<0)
      throw new Error('Invalid NPC movement speeds');
    // A summoned creature (#9538): whose side it is on, and its caster now.
    // One under command is that person's creature (#10588); a pet never is.
    const kept=s.isDead ? '' : heldBy(a.id),by=kept==='command' && !(a.policy && a.policy.docile) ? heldFrom(a.id) : 0;
    const spell=kept==='command' ? '' : kept;
    command(a,by && !actors.has(by) ? by : 0,at);
    const summon=summonOf(a);
    const caster=summon ? casterOf(summon) : null;
    if(s.isDead || s.isDisabled || s.immobile) {
      if(s.isDead || s.isDisabled) a.shopIdle=false;
      else endShopIdle(a);
      if(!a.paused) nativeCall('stopNpcMovement',a.id);
      a.paused=true;a.path=[];a.target=0;
      if(s.isDead) {calmDown(a);a.running=false;a.search=null;a.boss=null;}
      return;
    }
    // Frozen, it stands as it is until that is over (#10552).
    if(spell==='frozen') {
      if(!a.frozen) {a.frozen=true;endShopIdle(a);lowerGuard(a);nativeCall('updateNpcMovement',a.id,a.pos.slice(),s.rot,0);}
      return;
    }
    a.frozen=false;
    const owner=follows(a) ? ownerOf(a) : null;
    if(follows(a) && !owner) {halt(a);return;}
    a.paused=false;
    // Another cell than its home's is never walked out of. Outside the home
    // circle in its own cell is a fight that carried it there, or the walk
    // back after one (#8985).
    if(a.shopIdle && (at>=a.dwell || !near.has(a.id) || !atWork(a,at) ||
        s.cellOrWorld!==a.cell || !atPost(a,s.pos))) endShopIdle(a);
    if(!withinCell(a,s.pos,s.cellOrWorld)) {
      nativeCall('stopNpcMovement',a.id);a.paused=true;a.path=[];a.target=0;return;
    }
    if(a.approach) {
      // An ambush stepping out of its alcove onto the floor beside it, in a
      // straight line at walking pace (#2067). It joins the cast on arrival.
      if(s.cellOrWorld!==a.cell) throw new Error('Ambush moved to another cell before reaching the floor');
      const from=s.pos.slice(),d=distance(from,a.approach),step=Math.min(d,s.walkSpeed*elapsed/1000);
      const pos=d>0.001 ? from.map((v,j)=>v+(a.approach[j]-v)*step/d) : a.approach.slice();
      const delta=pos.map((v,j)=>v-from[j]);
      nativeCall('updateNpcMovement',a.id,pos,step>0 ? [0,0,Math.atan2(delta[0],delta[1])*180/Math.PI] : s.rot,step>0 ? s.walkSpeed : 0);
      if(step>0) moved++;
      a.pos=pos;
      if(step>=d) a.approach=null;
      indexActor(a);
      return;
    }
    if(s.cellOrWorld!==a.cell || distance(s.pos,a.pos)>2) {
      const bank=ensureBank(s.cellOrWorld,s.pos);wake();
      const node=bank.ready && locate(bank,s.pos,s);
      if(!node && owner && !a.command) {
        // A pet set down beside its owner where no navmesh is read yet, or
        // none is under their feet: it stands, and goes to them again once
        // they have moved on (#8109).
        halt(a);
        if(owner.cellOrWorld!==s.cellOrWorld || distance(owner.pos,s.pos)>FOLLOW_RUN) besideOwner(a,owner);
        return;
      }
      if(!node) throw new Error('Displaced outside prepared local navigation');
      a.cell=s.cellOrWorld;a.bank=bank;a.node=node;a.pos=s.pos.slice();
      a.lift=liftOf(s,node,s.pos);a.path=[];a.target=0;indexActor(a);
    }
    // Reuse this step's three corners for the destination if the actor stays
    // on this triangle. Keeping them on the node would retain them between steps.
    const startNode=a.node,startPoints=s.swims ? null : startNode.points;
    if(startPoints) setDown(a,startPoints,s.rot);
    // A swimmer aims at each point no higher than its depth (#2067).
    const aim=p=>s.swims ? [p[0],p[1],Math.min(p[2],s.swimTop)] : p;
    const shotAt=a.mode==='combat' ? a.target : 0;
    if(owner && !followPlan(a,s,owner)) return;
    /*
      HOSTILITY STARTS A FIGHT OR A FLIGHT; IT DOES NOT HOLD ONE (#8641,
      #8783). hostile() is the game's rule for starting combat: a person
      inside the aggro radius, or an enemy within sight. Until 13 Dec 2026
      every step asked it again, so a flight the radius started ended the
      step the actor crossed the radius, its wander turned it back inside,
      and the radius sent it off again. A cowardly fox with an attack
      radius of 500 and a person standing 400 away flipped between flight
      and wandering 115 times in two minutes, pacing a strip 80 units deep
      on the edge of the radius, the "rather interesting motion" testers
      saw. The game keeps a combat target until it is lost, so an actor
      keeps the one hostility gave it (a.engaged, engaged here) until it
      falls, leaves, goes further than 4096, leaves the actor's cell
      (#8985: a fight may cross the home circle), becomes its friend, or (in a fight) has no route, all checked
      below.
      Anything that clears a.target (a pause, a displacement) ends it. A
      retaliation keeps its own end: the engine forgets the blow after 30
      seconds (MpActor::RecordServerCombatTarget), and that is not held here.
    */
    let target=0,targetState=null,retaliation=false,engaged=false,facing=null,backing=false;
    const docile=!!(a.policy && a.policy.docile),blow=!docile && tookBlow(a,s,at);
    // Somebody down is out of the fight (#10522), so a blow they landed
    // before is answered no more, and whoever else is there is fought.
    const there=id=>humans.has(id) ? !humans.get(id).isDown : actors.has(id);
    const held=a.hold && at<a.hold.until && there(a.hold.id) ? a.hold.id : 0;
    // A blow from before it lost whoever struck it is over with (#10552), and
    // so is one struck under a command that has begun or ended (#10588).
    const striker=actors.get(s.combatTarget);
    const answers=s.combatTarget && s.combatTarget!==(summon && summon.caster) && there(s.combatTarget) &&
      !oneSide(a,s.combatTarget) && !(a.lostAt>=a.blowAt) && !(striker && striker.freedAt>=a.blowAt) ? s.combatTarget : 0;
    if(docile || spell==='calm') {
      // A pet or a stray (#8109): no fight of its own, and none to answer.
      // Nor has anybody a spell calmed.
    } else if(a.running) {
      // It runs, whoever is there (#10552).
    } else if(spell==='fear' && there(heldFrom(a.id))) {
      target=heldFrom(a.id);
      retaliation=true;
      targetState=humans.get(target) || actors.get(target).state;
    } else if(spell==='frenzy') {
      retaliation=true;
      ({target,targetState}=nearestTo(a));
    // A summon never turns on its caster, whatever blow it took (#9538).
    } else if(held || answers) {
      target=held || answers;
      retaliation=true;
      targetState=humans.get(target) || actors.get(target).state;
    } else if(a.engaged && a.engaged===a.target && (humans.has(a.target) || actors.has(a.target))) {
      target=a.target;
      engaged=true;
      targetState=humans.get(target) || actors.get(target).state;
    } else if(summon) {
      if(caster) ({target,targetState}=casterFoe(a,summon.caster,caster));
    } else {
      let best=Infinity;
      for(const [id,h] of humans) {
        const d=h.cellOrWorld===a.cell ? distance(h.pos,a.pos) : Infinity;
        if(d<best && !h.isDown && hostile(s,h,d) && !spares(a,id) && notices(a,id,h)) {target=id;targetState=h;best=d;}
      }
      // NPC combat uses the same spatial index when nobody is connected.
      // Inspect a bounded local sample rather than comparing the full cast.
      const x=Math.floor(a.pos[0]/512),y=Math.floor(a.pos[1]/512);
      let inspected=0;
      search: for(let dx=-2;dx<=2;dx++) for(let dy=-2;dy<=2;dy++) {
        for(const id of npcTiles.get(a.cell+':'+(x+dx)+':'+(y+dy)) || []) {
          if(id===a.id) continue;
          const other=actors.get(id);
          if(!other || other.state.isDead || other.state.isDisabled) continue;
          // Nobody's prey: a pet, or a stray waiting to be tamed (#8109).
          if(other.policy && other.policy.docile || oneSide(a,id)) continue;
          // One world event's members are one side (#10494): necromancers
          // stand among draugr, and cultists of Peryite among both.
          if(other.policy && a.policy && a.policy.side && a.policy.side===other.policy.side) continue;
          const d=distance(other.pos,a.pos);
          // A summon is fought as its caster is (#9538): it has no side of
          // its own, so whoever would fight its caster fights it.
          const side=sideOf(other);
          if(side && d<best && hostile(s,side,d)) {target=id;targetState=other.state;best=d;}
          if(++inspected>=32) break search;
        }
      }
    }
    // Somebody who hurt it, or whom it is already fighting, is followed
    // anywhere in its cell (#8985). Until 13 Dec 2026 they had to stand inside
    // its home circle too, so a troll shot from 1,800 units away, outside its
    // 1,536, stood still until it died. A fight still only starts inside the
    // circle: what it guards is its home.
    const fighting=retaliation || a.mode==='combat' && a.target===target;
    const room=fighting || a.command ? withinCell : withinHome;
    // stays: it would start this fight itself, so it goes on with it when the
    // engine has forgotten the blow it answers.
    let seen=true,lost=null,stays=false;
    if(targetState) {
      let over=lostTarget(a,targetState,room);
      if(!over && targetState.isHuman && !summon && !spell) {
        // Just noticed, just struck, or hidden from somebody it can't reach:
        // it knows where they are. Else it has to see or hear them.
        if(!engaged && !retaliation || blow && answers===target || a.awareOf!==target || a.mode==='cover' ||
            notices(a,target,targetState,true)) a.awareAt=at;
        a.awareOf=target;seen=a.awareAt===at;
        if(!seen && (unseen(target) || at-a.awareAt>LOSE)) {
          over=true;a.lostAt=at;
          if(s.confidence!==0 && a.lastSeen) lost={pos:a.lastSeen,until:0,went:false};
        }
      }
      // An enemy's creature that sees nobody goes where its caster last did.
      const master=summon && !retaliation ? actors.get(summon.caster) : null;
      if(!over && targetState.isHuman && master && master.target===target) {
        seen=notices(a,target,targetState,true) || master.awareAt===master.last;
        if(!seen && master.lastSeen) a.lastSeen=master.lastSeen.slice();
      }
      if(over) {target=0;targetState=null;}
    }
    if(targetState) {
      try {
        const live=nativeCall('getNpcAIState',target);
        if(validState(live) && live.isHuman) live.isDown=downOf(target);
        if(!validState(live) || lostTarget(a,live,room,true) ||
          !retaliation && !summon && (spares(a,target) || !hostile(s,liveSide(target,live),distance(a.pos,live.pos),engaged))) {
          target=0;targetState=null;
        }
        else {
          stays=retaliation && !spell && !summon && !spares(a,target) && hostile(s,liveSide(target,live),0);
          targetState=live;
          if(seen) a.lastSeen=live.pos.slice();
          // Out of its sight, it goes to where it last saw them (#10552).
          else targetState.pos=a.lastSeen.slice();
        }
      } catch(e) {target=0;targetState=null;}
    }
    if(targetState && targetState.isHuman && !summon && !spell) {
      if(blow && answers===target && !a.called) {a.called=true;callFriends(a,target,a.lastSeen,at,CALLED_MOST);}
      if(wantsAway(a,s,at)) {
        a.running=true;a.path=[];a.search=null;lowerGuard(a);hiding.delete(a.id);
      }
    }
    if(a.running && !docile && !spell) {
      if(runAway(a)) {
        target=0;targetState=null;a.mode='flee';a.target=0;
        // Taken out of the world by options.gone.
        if(!a.running) {a.path=[];return;}
      }
    }
    if(targetState) {
      // A shared edge may fit both reciprocal triangles. Prefer the current
      // safe face so tiny height/float differences cannot leave a zero-length
      // route waiting forever for a triangle transition that never happens.
      const currentSurface=npcSurface(a.node,targetState.pos);
      const tn=currentSurface!==null && Math.abs(targetState.pos[2]-currentSurface)<96 && walkable(a.node,s) ?
        a.node : locate(a.bank,targetState.pos,s);
      const destination=tn && [targetState.pos[0],targetState.pos[1],npcSurface(tn,targetState.pos)+a.lift];
      const attackDistance=Math.max(0,Math.min(300,s.meleeReach+targetState.meleeAllowance)-2);
      // A flight runs from the threat over the actor's own neighbours and
      // needs no way to it (#8641). Until 13 Dec 2026 it needed one, and
      // pathTo looks at no more than 128 triangles: on navmesh 50 units
      // across, a fox with an attack radius of 500 never fled a person 400
      // away, and wandered around them instead.
      const flee=s.confidence===0 && !a.command || spell==='fear';
      const reachable=s.meleeReach>0 && destination &&
        Math.abs(destination[2]-targetState.pos[2])<=attackDistance;
      /*
        AN ARCHER SHOOTS FROM WHERE IT STANDS (#10192). s.shotRange is how
        far the bow in its hands carries, 0 when it holds none, has no arrows
        for it, or its race has no draw in the attack timings. Until 23 Dec
        2026 the server had no shot at all, so an archer ran up to whoever it
        fought and hit them with its bow. Now it stands, faces them and
        shoots while it has a clear shot, and the engine says how long each
        shot keeps it busy. Within reach of a blow it takes the blade it
        carries (s.spareBlade). With none it shoots on: a bow strikes for next
        to nothing, and Falmer, draugr and skeletons have no blow with one, so
        they stood there and did nothing (#10192).
      */
      const shooting=!flee && shotAt===target && at<a.shotUntil;
      const far=distance(a.pos,targetState.pos);
      const toward=Math.atan2(targetState.pos[0]-a.pos[0],targetState.pos[1]-a.pos[1])*180/Math.PI;
      // Somebody on a rock stands off the navmesh: a shot or a spell goes to
      // them wherever they are in view (#10552).
      let clear;
      const inTheOpen=()=>{
        if(clear===undefined) {
          const floor=!tn && targetState.isHuman && floorOf(a,humans.get(target) || targetState);
          clear=seen && !flee && (tn ? clearShot(a,tn,targetState.pos) : !!floor && inView(a,floor));
        }
        return clear;
      };
      const shoots=shooting || seen && !flee && s.shotRange>0 && (far>attackDistance || !s.spareBlade) && far<=s.shotRange && inTheOpen();
      // What spells it has, before a blow or a shot of its own (#10552).
      const carries=!flee && casting && !shooting ? casting.rangeOf(a.id) : 0;
      let casts=carries>0 && at<a.castUntil;
      if(carries>0 && !casts && !(s.swingEndsIn>0)) {
        const busy=casting.act(a.id,target,{distance:far,clear:seen && far<=carries && inTheOpen(),seen,health:healthOf(a.id),
          tier:s.difficultyTier || 0,get friends() {return kinNear(a,CALL).length;},sinceCast:a.castAt ? at-a.castAt : Infinity,sinceHurt:a.blowAt ? at-a.blowAt : Infinity});
        if(busy>0) {a.castAt=at;a.castUntil=at+busy;casts=true;}
      }
      const begins=!flee && humans.has(target) && !((a.mode==='combat' || a.mode==='cover') && a.target===target);
      const route=!shoots && !casts && (flee || tn && reachable && wayTo(a,tn,destination,room,at));
      // Its bow again (s.spareShotRange is what the one in its pack carries)
      // once they are further off than it could run in the time the bow takes
      // to come out, or stand where it can't get to. Nearer than that the
      // blade is on them sooner than an arrow would be.
      const takesBow=!shoots && !casts && seen && !flee && s.spareShotRange>0 && far>attackDistance && far<=s.spareShotRange &&
        (!route || far>attackDistance+s.runSpeed*BOW_OUT/1000) && inTheOpen();
      if(shoots || casts) {
        if(a.shopIdle) {endShopIdle(a);a.dwell=0;}
        a.mode='combat';a.target=target;a.path=[];a.offSince=0;lowerGuard(a);
        facing=toward;
        if(!shooting && !casts) {
          const busy=nativeCall('serverNpcShoot',a.id,target);
          if(busy>0) {a.shotUntil=at+busy;shots++;}
        }
      } else if(carries>0 && far<=carries && at-Math.max(a.castAt || 0,a.castFrom || (a.castFrom=at))<CAST_WAIT && inTheOpen()) {
        // Between two spells a mage keeps off, and stands its ground where it
        // has a clear cast; it strikes only at who is within its reach. With
        // nothing to cast for CAST_WAIT it fights as anybody else.
        if(a.shopIdle) {endShopIdle(a);a.dwell=0;}
        if(a.mode!=='combat' || a.target!==target || !a.backs) a.path=[];
        a.mode='combat';a.target=target;a.offSince=0;facing=toward;
        a.backs=!!a.path.length || far<KEEPS_OFF && stepBack(a,targetState.pos);
        backing=a.backs;
        if(!backing && far<=attackDistance) fightOn(a,s,target,targetState,at);
      } else if(takesBow) {
        if(a.shopIdle) {endShopIdle(a);a.dwell=0;}
        a.mode='combat';a.target=target;a.path=[];a.offSince=0;lowerGuard(a);
        facing=toward;
        nativeCall('serverNpcSwapWeapon',a.id);
      } else if(route) {
        a.offSince=0;
        if(a.shopIdle) {endShopIdle(a);a.dwell=0;}
        a.mode=flee ? 'flee' : 'combat';a.target=target;
        if(flee) {
          const threatDistance = distance(a.pos, targetState.pos);
          const farther = p => distance(p, targetState.pos) > threatDistance + 0.01;
          const farthestFirst = (p, q) => distance(q, targetState.pos) - distance(p, targetState.pos);
          const links=a.node.links.filter(l=>a.bank.meshes.has(l.node.mesh) && walkable(l.node,s) &&
            withinHome(a,standAt(a,l.middle)) && withinHome(a,standAt(a,l.node.center)) &&
            passable(a,l.node) && farther(standAt(a,l.node.center))).sort((x,y)=>
            farthestFirst(standAt(a,x.node.center),standAt(a,y.node.center)));
          if(links.length) a.path=[standAt(a,links[0].middle),standAt(a,links[0].node.center)];
          else {
            // At the safest point on this face, stand instead of taking a
            // return portal or an ambient step toward the threat.
            const safe=a.node.points.map(p=>p.map((v,j)=>v*0.6+a.node.center[j]*0.4+(j===2?a.lift:0)))
              .filter(p=>withinHome(a,p) && farther(p)).sort(farthestFirst);
            a.path=safe.length ? [safe[0]] : [];
          }
        } else {
          // Route points the actor already stands on are behind it. With none
          // left it has arrived beside the target, which reachable above has
          // put within attack distance. Its triangle need not be the target's:
          // a destination on the edge the two share is reached without ever
          // entering the target's triangle, and the engine's 32-bit copy of a
          // point on that edge can fall just outside the actor's own (#2032:
          // 526e9 and 526ea stood on an edge middle beside their targets and
          // neither moved nor attacked for the whole two minutes).
          const ahead=route.slice();
          while(ahead.length && distance(a.pos,aim(ahead[0]))<0.01) ahead.shift();
          const arrived=!ahead.length || a.node===tn && far<=attackDistance;
          a.path=arrived ? [] : ahead;
          // There, with nobody to see: it looks about it until it has lost
          // them or sees them again.
          if(arrived) facing=toward;
          const boss=!a.command && a.policy && (a.policy.boss || bossToo(a.id)) && (s.difficultyTier || 0)>=NPC_BOSS_FROM && targetState.isHuman && seen;
          if(arrived && seen && s.spareBlade) nativeCall('serverNpcSwapWeapon',a.id);
          else if(boss && bossMoves.act(a,s,target,{at,health:healthOf(a.id),arrived,moves:movesOf(a)})) {a.path=[];facing=toward;}
          else if(!arrived) lowerGuard(a);
          else if(seen) fightOn(a,s,target,targetState,at);
        }
      } else if(targetState.isHuman && !summon && !spell && s.meleeReach>0) {
        if(a.shopIdle) {endShopIdle(a);a.dwell=0;}
        lowerGuard(a);
        if(a.mode!=='cover') {a.mode='combat';a.path=[];}
        a.target=target;
        takeCover(a,at,floorOf(a,humans.get(target) || targetState));
        if(!a.path.length) facing=toward;
      } else {
        target=0;targetState=null;
      }
      // Somebody was seen (#10494), whether it starts with a blow, a shot or a
      // spell: the world events block says what that means.
      if(targetState && begins && a.policy && a.policy.side && fightBegan) fightBegan(a.id,target);
    }
    if(targetState) a.search=null;
    // Behind cover it holds on to whoever it hides from, though their blow is
    // long ago and it sees them no more.
    a.engaged=targetState && (!retaliation || stays || a.mode==='cover' && !spell) ? target : 0;
    if(!targetState && owner) lowerGuard(a);
    // An archer goes about with its bow, and begins the next fight with it.
    if(!targetState && s.spareShotRange>0) nativeCall('serverNpcSwapWeapon',a.id);
    if(!targetState && !owner && !a.running) {
      if(a.target) {a.path=[];a.dwell=0;calmDown(a);}
      if(lost) a.search=lost;
      // The fight or the flight is over: the weapon goes away in every game
      // (#7312). Nothing else puts it away, and every move carries it, so
      // until 30 Nov 2026 an NPC wandered with it out after its first fight.
      a.target=0;
      if(a.search && !docile && spell!=='calm' && lookFor(a,at)) a.mode='search';
      else if(a.mode!=='ambient' && a.mode!=='return') nativeCall('sheatheNpcWeapon',a.id);
      // A summon has no home of its own: withinHome holds wherever it is,
      // and the next step's followPlan takes it back to its caster (#9538).
      if(a.search) {
        // It looks for them, wherever that takes it in its cell.
      } else if(!withinHome(a,a.pos)) {
        // A fight that carried it out of its home circle ends with the walk
        // back (#8985), the way the game's own actors go back to where they
        // were after one.
        if(a.mode!=='return' || !a.path.length) {
          const route=routeHome(a);
          if(!route) throw new Error('No walkable way back into the home leash');
          a.path=route;a.dwell=0;
        }
        a.mode='return';
      } else {
        if(a.mode==='return') a.path=[];
        a.mode='ambient';
        if(!a.path.length && at>=a.dwell) ambient(a,at);
      }
    }
    let pos=a.pos.slice(),speed=0;
    const pace=a.mode==='ambient' || a.mode==='return' || a.mode==='follow' && !a.hurry || a.mode==='search' && a.search.until || backing ?
      s.walkSpeed : s.runSpeed;
    while(a.path.length && distance(a.pos,aim(a.path[0]))<0.01) a.path.shift();
    if(a.path.length && at>=a.dwell) {
      const point=aim(a.path[0]),d=distance(pos,point),step=Math.min(d,pace*elapsed/1000);
      if(d>0.001 && step>0) {pos=pos.map((v,j)=>v+(point[j]-v)*step/d);speed=pace;}
      if(d<=0.001 || step>=d) {a.path.shift();if(!a.path.length && a.mode==='ambient') a.dwell=at+2000+(a.id%5)*1000;}
    }
    // A pet stops once it is beside its owner, not on top of them (#8109).
    if(owner && owner.cellOrWorld===a.cell && distance(pos,owner.pos)<=FOLLOW_CLOSE) a.path=[];
    // Overlapping floors can contain the same point. Retain the current
    // triangle or a verified neighbor instead of selecting an unrelated one.
    const links=a.node.links;
    let node;
    for(let i=-1;i<links.length;i++) {
      const n=i<0 ? a.node : links[i].node;
      if(i>=0 && !a.bank.meshes.has(n.mesh)) continue;
      if(!npcWalkable(n.flags,s)) continue;
      const points=n===startNode && startPoints ? startPoints : n.points;
      if(!npcSwimRoom(points,s)) continue;
      const height=npcSurfaceOf(points,pos);
      if(height===null) continue;
      // A swimmer keeps its height over the bed, never above its depth.
      if(s.swims) pos[2]=Math.min(height+a.lift,s.swimTop);
      else if(!(Math.abs(pos[2]-height-a.lift)<2)) continue;
      node=n;
      break;
    }
    // Only a fight, what comes of one or the walk back after it leaves the
    // home circle (#8985, #10552).
    if(!(a.command || a.mode!=='ambient' && a.mode!=='follow' ? withinCell(a,pos) : withinHome(a,pos)))
      throw new Error('Movement would leave the home leash');
    if(!node || (node!==a.node && !links.some(l=>l.node===node))) {
      throw new Error('Movement crossed an unverified navigation edge');
    }
    const delta=pos.map((v,j)=>v-a.pos[j]);
    let rot=speed ? [0,0,Math.atan2(delta[0],delta[1])*180/Math.PI] : facing!==null ? [0,0,facing] : s.rot;
    if(!speed && a.mode==='ambient' && a.policy && Number.isFinite(a.policy.work?.facing) && atPost(a,pos))
      rot=[0,0,a.policy.work.facing];
    if(speed && backing && facing!==null) {
      // Backwards, facing whoever it keeps off.
      const turn=((rot[2]-facing)%360+360)%360;
      nativeCall('updateNpcMovement',a.id,pos,[0,0,facing],speed,turn);
    } else nativeCall('updateNpcMovement',a.id,pos,rot,speed);
    if(!speed && a.mode==='ambient' && a.dwell>at && a.sequence%3===0 &&
        a.shopPause!==a.dwell && !s.isWeapDrawn && near.has(a.id) && atWork(a,at) && atPost(a,pos) &&
        typeof api.playNpcIdle==='function') {
      a.shopPause=a.dwell;
      a.shopIdle=shopGesture(a,'IdleExamine');
    }
    if(speed) moved++;
    a.pos=pos;a.node=node;indexActor(a);
    // Written when it means something, a fight or a flight starting or
    // ending, not as it wanders (#3180). Each write saves the actor's whole
    // record durably, and until 22 Oct 2026 every NPC was written every 30
    // seconds: about 5,000 files every 32 seconds on each server, 640 KB/s,
    // with nobody on. An NPC that only wanders starts after a restart where
    // it was last written, inside its home.
    if(a.mode!==a.savedMode) {
      nativeCall('set',a.id,property,{version:2,sequence:a.sequence,mode:a.mode});a.savedMode=a.mode;
    }
  }
  function step(id,longest=SEEN_STEP) {
    const a=actors.get(id);
    if(!a) return;
    try {update(a,longest);} catch(e) {
      reject(id,e);actors.delete(id);
      leaveTile(a);
    }
  }
  function backgroundPass() {
    inBackground=true;
    try {backgroundSteps();} finally {inBackground=false;backgroundLast=now();}
    armBackground(Math.min(due.length ? due[0].at : Infinity,lastReport+60000));
  }
  function backgroundSteps() {
    const begin=now();let taken=0,moves=0;
    while(due.length && taken<256 && moves<64) {
      const at=now();
      if(at-begin>=4 || due[0].at>at) break;
      const {a}=unqueue(),id=a.id;taken++;
      // Let go by its last step (step's catch): its turn goes with it.
      if(actors.get(id)!==a) continue;
      // A newly connected observer might precede the next spatial refresh.
      if(near.has(id) || Array.from(humans.values()).some(s=>s.cellOrWorld===a.cell && distance(s.pos,a.pos)<=4096)) {
        queue(a,at+NEAR_RECHECK);continue;
      }
      step(id,a.mode==='ambient' ? UNSEEN_EVERY : SEEN_STEP);moves++;background++;
      if(actors.get(id)===a) queue(a,now()+(a.mode==='ambient' ? UNSEEN_EVERY : BUSY_EVERY));
    }
    if(now()-lastReport>=60000) {checkPurses();lastReport=now();}
  }
  // Looked at once a minute, and said only when it stops being well, differs
  // from what was last said, or is well again (#10742).
  let pursesSaid='';
  function checkPurses() {
    const p=population && population.merchantStats && population.merchantStats();
    if(!p) return;
    const native=!!(globalThis.__thornswoodMerchantTrade&&globalThis.__thornswoodMerchantTrade.nativeReady());
    const well=native && p.verified===p.catalogue;
    const line='NPC merchant purses: '+p.verified+'/'+p.catalogue+' verified; '+p.initialized+' first-time purses; '+(native ? 'native transfer present' : 'native transfer absent');
    if(well ? pursesSaid : line!==pursesSaid) report(line);
    pursesSaid=well ? '' : line;
  }
  // The NPCs' part of the server's own line (small-helpers.ts): how they
  // stand now, and what they did since it was last asked for.
  function activity() {
    let line=owned.size+' owned, '+actors.size+' active, '+loaded+' loaded, '+failed+' stationary, '+seated.size+' seated, '+(held.size+searching.length)+' waiting off walkable ground, '+
      moved+' movement steps, '+background+' background steps, '+attacks+' accepted attacks, '+shots+' shots, '+navigation.pending()+' mesh jobs pending';
    // TEMPORARY #9718: track native NPCs and the index. Each block of tile references holds 1 MiB.
    line+=', native scan '+(lastScanCount===undefined ? '?' : lastScanCount)+', meshes '+navigation.meshes.size+
      ', banks '+banks.size+', nav blocks '+navigation.tiles.stats().blocks;
    // END TEMPORARY #9718
    moved=0;background=0;attacks=0;shots=0;
    return line;
  }
  function nearTick() {
    armed.delete(nearTick);
    const begin=now();
    for(let i=0;i<Math.min(32,nearOrder.length) && now()-begin<4;i++) step(nearOrder[nearCursor++%nearOrder.length]);
    wake();
  }
  // Carried on from the previous load (#3296): each triangle an actor or a
  // held placement stands on is this load's object for it, and each search
  // starts again. One whose mesh is gone is prepared again from the start.
  // Every NPC already owned has its merchant purse read by this load's purse
  // service, as afterOwnership did when it was first owned; nothing else of
  // ownership is done again, because the engine kept it.
  const resuming=[];
  if(carry) {
    // Older handovers could keep the empty sets of NPCs that left (#11201).
    for(const [key,occupants] of npcTiles) if(!occupants.size) npcTiles.delete(key);
    const again=id=>{if(!preparing.includes(id)) preparing.push(id);};
    for(const [id,a] of actors) {
      const node=navigation.nodeAt(a.node);
      // A walker carried from a load that kept its placement's height walks
      // on the navmesh from its next step, as one taken on now does (#6474).
      if(node) {a.node=node;if(a.state) a.lift=liftOf(a.state,node,a.pos);continue;}
      actors.delete(id);
      leaveTile(a);
      again(id);
    }
    for(const [id,h] of held) {
      const node=navigation.nodeAt(h.near.node);
      if(node) {h.near.node=node;continue;}
      held.delete(id);again(id);
    }
    for(const job of searching) job.search=search(job.bank,job.from,job.state);
    if(population && population.resume) resuming.push(...owned);
    report('Shared NPC runtime carried on from the previous gamemode load: '+actors.size+' active, '+loaded+
      ' loaded, '+(held.size+searching.length)+' waiting off walkable ground, '+preparing.length+' preparing, '+
      navigation.pending()+' mesh jobs pending'+(cursor===total && total>0 ? '; loading complete' : '; loading continues'));
  }
  function resumeTick() {
    const begin=now();
    while(resuming.length && now()-begin<4) {
      const id=resuming.shift();
      // A purse that fails stops its NPC, as it would have at first ownership.
      try {population.resume(id,()=>!stopped);} catch(e) {idle(id);reject(id,e);}
    }
    if(resuming.length) schedule(resumeTick,10);
  }
  if(!carry || cursor<total || total===0) schedule(preload,0);
  arm(prepareTick,10);arm(meshTick,10);
  schedule(humanTick,0);armBackground(now()+20);arm(nearTick,100);arm(searchTick,10);
  if(resuming.length) schedule(resumeTick,0);
  if(population) schedule(discover,5000);
  /*
    LETS GO OF AN ACTOR THAT IS ABOUT TO BE DESTROYED (#2623). Nothing about
    it may stay here: not its activity, its turn in `due` or its place on the
    map tiles, its policy, or the excluded and enrolled marks, so the runtime
    never steps or reports on an actor that is gone.
  */
  function forget(id) {
    idle(id);
    policies.delete(id);owned.delete(id);unavailable.delete(id);enrolled.delete(id);excluded.delete(id);seated.delete(id);
    failed=unavailable.size;
  }
  // Takes an actor out of everything that would step it, set it down or
  // prepare it, and keeps what is known about it.
  function idle(id) {
    leaveTile(actors.get(id));
    actors.delete(id);held.delete(id);near.delete(id);waitingPets.delete(id);hiding.delete(id);
    const without=list=>{for(let i=list.length-1;i>=0;i--) {
      const entry=list[i],entryId=typeof entry==='number' ? entry : entry && entry.id;
      if(entryId===id) list.splice(i,1);
    }};
    // The rest of the heap, sorted by when each is due, is a heap again.
    if(due.some(e=>e.a.id===id)) {
      const rest=due.filter(e=>e.a.id!==id).sort((x,y)=>x.at-y.at);
      due.length=0;for(const e of rest) due.push(e);
    }
    without(nearOrder);without(preparing);without(searching);
    for(const bank of banks.values()) if(bank && Array.isArray(bank.waiting)) without(bank.waiting);
  }
  /*
    STOPS, AND GIVES THE NEXT LOAD OF THE GAMEMODE WHAT THIS ONE KNOWS (#3296),
    for options.carry. Everything in it is data; the searches under way are
    given as what they look for, not as the search itself. Null once stopped.
  */
  function handover() {
    if(stopped) return null;
    stop();
    return {key:options && options.key,actors,preparing,owned,unavailable,reactions,knownFactions,npcTiles,
      enrolled,excluded,policies,held,due,cursor,total,loaded,seated,
      searching:searching.map(({id,kind,bank,from,state,saved})=>({id,kind,bank,from,state,saved})),
      navigation:navigation.carry()};
  }
  /*
    WHOM A PET FOLLOWS (#8109): a person's form id, or 0 to stay. A pet told
    to stay keeps to STAY_LEASH round where it stands now, as any NPC keeps
    to its home. Answers false for an actor this runtime has no policy for.
  */
  const STAY_LEASH=256;
  function follow(id,ownerId) {
    const policy=policies.get(id);
    if(!policy || !policy.docile) return false;
    const a=actors.get(id);
    policy.follow=ownerId>>>0;
    if(!policy.follow && a) {policy.home=a.pos.slice();policy.cell=a.cell;policy.leash=STAY_LEASH;policy.settled=true;}
    if(a) {a.path=[];a.goal=null;a.dwell=0;}
    // Tamed where it found no floor (held, searched or given up on): it is a
    // pet with no walkable ground under it, and waits for its owner as one.
    if(policy.follow && !a) {
      let s=null;
      try {s=nativeCall('getNpcAIState',id);} catch(e) {return true;}
      if(!validState(s)) return true;
      idle(id);unavailable.delete(id);failed=unavailable.size;
      waitingPets.set(id,{id,cell:s.cellOrWorld,pos:s.pos.slice()});
    }
    return true;
  }
  return {stop,start,enroll,forget,handover,hostileTo,follow,activity,hold,getHeldIds:()=>[...held.keys(),...searching.map(job=>job.id)],getActorStatus:id=>{const a=actors.get(id);return a && {
    mode:a.mode,target:a.target,pos:a.pos.slice(),path:a.path.map(p=>p.slice()),cell:a.cell,arrivals:a.arrivals||0,
    triangle:a.node.index,mesh:a.node.mesh,lastUpdate:a.last,paused:!!a.paused};},
    getStatus:()=>({loaded,controlled:owned.size,active:actors.size,unavailable:failed,held:held.size+searching.length,
    preparing:preparing.length+Array.from(banks.values()).reduce((n,b)=>n+b.waiting.length,0),
    pendingMeshes:navigation.pending(),loadingComplete:cursor===total && total>0})};
}
// NPC SERVER RUNTIME END

