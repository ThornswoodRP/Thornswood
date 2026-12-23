'use strict';
/*
  The books block (game/gamemode/groups.ts) driven by one line a step, for the
  harnesses that tell a group's story: '/book price <id> | Iron dagger | 12 | -'
  goes in as the line the Office pages send for it, through the same provider
  the office block calls. view(pid, off) is the groups a person's pages would
  draw, staff's included.
*/
module.exports = function drive(api) {
  const P = api.provider;
  const real = api.command;
  const row = (key, pid, plain, off) => P.row(key, pid, 50 + Number(pid), plain, off || {});
  function view(pid, off) {
    const own = P.keys(pid), all = own.concat(P.staffKeys(pid).filter((k) => own.indexOf(k) < 0));
    const may = P.may(pid);
    return {
      show: all.length > 0 || !!may.business || !!may.faction,
      canBusiness: !!may.business, canFaction: !!may.faction,
      books: all.map((k) => row(k, pid, own.indexOf(k) >= 0 && !P.staffKeys(pid).length, off))
    };
  }
  function command(ctx) {
    const parts = ctx.parts.filter((p) => p !== ''), sub = parts[1];
    if (sub === 'submit' || sub === 'reward') { return real(ctx); }
    const who = { actorId: ctx.actorId, pid: ctx.profileId };
    if (sub === 'new') { return P.found(who, parts[2], parts.slice(3).join(' ')); }
    const key = 'book:' + parts[2], rest = parts.slice(3).join(' ');
    const bits = rest.split('|').map((b) => b.trim());
    if (!P.exists(key) || !(P.belongs(key, ctx.profileId) || P.can(key, ctx.profileId, 'Read'))) { return 'You are not in that group.'; }
    const book = api.books().filter((b) => b.id === parts[2])[0];
    const pidOf = (name) => {
      if (/^#\d+$/.test(name)) { return Number(name.slice(1)); }
      const m = book.members.filter((x) => x.name === name)[0];
      return m ? m.pid : 0;
    };
    const send = (verb, ...args) => P.command(verb, key, args, who);
    if (sub === 'invite') { return send('invite', rest); }
    if (sub === 'say') { return send('say', rest); }
    if (sub === 'leave' || sub === 'disband') { return send(sub); }
    if (sub === 'give') { return send('hand', pidOf(bits.filter(Boolean)[0])); }
    if (sub === 'price') { return send('price', bits[1], bits[2], bits[3]); }
    if (sub === 'rename') {
      const v = row(key, ctx.profileId, false);
      return send('look', Object.assign({}, v.look, { name: rest, hall: '', taking: v.taking }));
    }
    if (sub === 'member') { return bits[0] === 'remove' ? send('remove', pidOf(bits[1])) : send('role', pidOf(bits[1]), bits[2]); }
    if (sub === 'role') {
      if (bits[0] === 'new') { return send('newrole', bits[1]); }
      if (bits[0] === 'rename') { return send('renamerole', bits[1], bits[2]); }
      return send('perms', bits[1], bits[2].split(/\s+/));
    }
    throw new Error('books-driver has no line for ' + ctx.parts.join(' '));
  }
  return Object.assign({}, api, { view, command });
};
