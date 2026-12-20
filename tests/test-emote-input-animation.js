'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const pluginPass=require('./fixtures/plugin-pass'); // front's whose-game check and the first tick, as the game does (#485)
const hookScripts=require('./hook-scripts'); // the fork's hook scripts and hooksStorage (#9057)
const source=fs.readFileSync(path.join(__dirname,'../game/plugins/thornswood-emotes.js'),'utf8');
const serverAddress=JSON.parse(fs.readFileSync(path.join(__dirname,'../scripts/vps/vps.json'),'utf8')).address;
function fixture() {
  const handlers={},sent=[],labels=[],pins=[],nativeTasks=[];
  let drawn=true,accepted=true,focused=false,busy=false,delay=0,waiting=false,inUpdate=false,resetInterrupts=false,ack=true,time=Date.now();
  class Clock extends Date { static now(){return time;} }
  const hook=hookScripts.newHook({Date:Clock});
  function native(fn){if(!inUpdate)throw new Error('native outside update');return fn();}
  const actor={getFormID:()=>0x14,isWeaponDrawn:()=>drawn,sheatheWeapon:()=>{waiting=true;if(!delay)drawn=false;},getParentCell:()=>null};
  actor.getItemCount=()=>native(()=>1);
  const io={readFileSync(file){
    if(file.endsWith('skymp5-client-settings.txt'))return JSON.stringify({'server-ip':serverAddress});
    if(file.endsWith('thornswood-session.txt'))return String(Date.now());
    throw new Error('absent');
  },appendFileSync(){},writeFileSync(){}};
  const T={ready:true,isTyping:()=>false,hasFocus:()=>false,claimFocus(){},js(text){labels.push(text);return true;}};
  const sp={on(name,fn){(handlers[name]||(handlers[name]=[])).push(fn);},printConsole(){},storage:{},
    Game:{getPlayer:()=>native(()=>actor),getFormFromFile:(id)=>native(()=>id===0x19bad4?null:{id})},Utility:{isInMenuMode:()=>native(()=>busy)},browser:{isFocused:()=>focused},
    TESModPlatform:{setWeaponDrawnMode:(pc,mode)=>pins.push(mode)},
    hooks:{sendAnimationEvent:hook.target},hooksStorage:hook.storage,
    Debug:{notification(){},sendAnimationEvent(pc,event){nativeTasks.push(()=>{
      // Unacknowledged: the event never reached the hook, so no answer comes.
      sent.push(ack?hook.send(pc.getFormID(),event,accepted):event);
      if(resetInterrupts && event==='IdleForceDefaultState' && waiting){waiting=false; drawn=true;}
    });}}};
  const ctx={skyrimPlatform:sp,Thornswood:T,require:()=>io,Date:Clock,JSON,Math,Number};
  vm.createContext(ctx);pluginPass.load(ctx,source,{filename:'thornswood-emotes.js'});
  function emit(name,event){inUpdate=name==='update'||name==='buttonEvent';if(name==='update'&&waiting&&delay>0&&!--delay){drawn=false;waiting=false;}for(const fn of handlers[name]||[])fn(event);if(name==='update')while(nativeTasks.length)nativeTasks.shift()();inUpdate=false;}
  return {sent,pins,labels,emit,hook,reject(){accepted=false;},
    menu(open){busy=open;},
    consume(anim){sp.storage.thornswoodConsumeAnimation={anim,expires:time+8000};},
    focus(){focused=true;},delaySheathe(){delay=5;},interruptSheatheOnReset(){resetInterrupts=true;delay=5;},noAcknowledgement(){ack=false;},elapse(ms){time+=ms;},
    labelsOnly:()=>labels.filter(s=>s.includes('t:"emote"')),
    // The eighth slot (Drink) chosen on the wheel: G opens it, the page sends __slot 8.
    pick8(){emit('buttonEvent',{device:0,code:34,isDown:true,isUp:false,isRepeating:false,heldDuration:0});
      emit('browserMessage',{arguments:['thornswood-emote','__slot 8']});}};
}
const mouse=fixture();
mouse.emit('buttonEvent',{device:1,code:9,isDown:true,isUp:false});
mouse.emit('update');mouse.emit('update');
assert.equal(mouse.labelsOnly().length,0,'a mouse wheel event cannot select Drink');
assert.equal(mouse.sent.length,0,'mouse input cannot queue an emote');
const held=fixture();
held.emit('buttonEvent',{device:0,code:9,isDown:true,isUp:false,isRepeating:true,heldDuration:1});
assert.equal(held.labelsOnly().length,0,'held repeats cannot select a new emote');
held.emit('update');assert.equal(held.sent.length,0);
// With the wheel shut, 8 is Skyrim's favourites hotkey and plays no slot (Djinn, 6 Oct).
const shutKey=fixture();
shutKey.emit('buttonEvent',{device:0,code:9,isDown:true,isUp:false,isRepeating:false,heldDuration:0});
for(let i=0;i<4;i++)shutKey.emit('update');
assert.equal(shutKey.sent.length,0,'with the wheel shut, the number keys are the game\'s favourites hotkeys and play no emote');
assert.equal(shutKey.labelsOnly().length,0);
const explicit=fixture();
explicit.pick8();
assert.equal(explicit.labelsOnly().length,0,'the label waits for an accepted animation');
for(let i=0;i<4;i++)explicit.emit('update');
assert.ok(explicit.pins.includes(-1),'clear the persistent weapon stance override');
assert.ok(explicit.sent.includes('idleDrinkingStandingStart'),'a drawn stance must not loop forever on Stop');
assert.equal(explicit.labelsOnly().length,1,'one accepted explicit selection produces one label');
const rejected=fixture();rejected.reject();
rejected.pick8();
for(let i=0;i<4;i++)rejected.emit('update');
assert(rejected.sent.includes('idleDrinkingStandingStart'),'exercise rejection of the requested idle itself');
assert.equal(rejected.labelsOnly().length,0,'a rejected animation cannot claim the emote happened');
const panel=fixture();panel.focus();
panel.emit('buttonEvent',{device:0,code:9,isDown:true,isUp:false});panel.emit('update');
assert.equal(panel.sent.length,0,'numbers typed into another panel cannot select emotes');
const slow=fixture();slow.delaySheathe();
slow.pick8();
slow.emit('update');slow.emit('update');
assert.equal(slow.labelsOnly().length,0,'wait until the sheathing animation has finished');
for(let i=0;i<6;i++)slow.emit('update');
assert.equal(slow.labelsOnly().length,1,'a delayed sheathe still plays the chosen gesture once');
const stopMouse=fixture();stopMouse.emit('buttonEvent',{device:1,code:49,isDown:true,isUp:false});stopMouse.emit('update');
assert.equal(stopMouse.sent.length,0,'Stop also belongs only to the keyboard');
const wheel=fixture();wheel.emit('buttonEvent',{device:0,code:34,isDown:true,isUp:false});
wheel.emit('browserMessage',{arguments:['thornswood-emote','__play Lute']});
for(let i=0;i<4;i++)wheel.emit('update');
assert.ok(wheel.sent.includes('IdleLuteStart'),'owned instruments selected on the wheel are checked inside update');
assert.equal(wheel.labelsOnly().length,1);
wheel.emit('buttonEvent',{device:0,code:34,isDown:true,isUp:false});
wheel.emit('browserMessage',{arguments:['thornswood-emote','__stand']});
const previous=wheel.sent.length;wheel.emit('update');wheel.emit('update');
assert.equal(wheel.sent[previous],'IdleForceDefaultState','wheel Stop also reaches the update queue');
const interrupted=fixture();interrupted.interruptSheatheOnReset();
interrupted.pick8();
for(let i=0;i<10;i++)interrupted.emit('update');
assert.equal(interrupted.labelsOnly().length,1,'resetting the graph must not interrupt the requested sheathe');
const unacknowledged=fixture();unacknowledged.noAcknowledgement();
unacknowledged.pick8();
for(let i=0;i<4;i++)unacknowledged.emit('update');
unacknowledged.elapse(2100);unacknowledged.emit('update');
assert.equal(unacknowledged.labelsOnly().length,0,'an unacknowledged gesture cannot produce a label');
for (const anim of ['idleEatingStandingStart', 'IdleDrinkPotion', 'idleDrinkingStandingStart']) {
  const consumption=fixture();
  consumption.menu(true);
  consumption.consume(anim);
  consumption.emit('update');
  assert.equal(consumption.sent.length,0,'consumption waits for the menu to close');
  consumption.menu(false);
  for(let i=0;i<10;i++)consumption.emit('update');
  assert.equal(consumption.sent.filter(event=>event===anim).length,1,'a confirmed consumption plays exactly once');
  assert.equal(consumption.labelsOnly().length,0,'consumption never sends an emote label');
  consumption.elapse(3501);
  consumption.emit('update');
  const resets = consumption.sent.filter(event=>event==='IdleForceDefaultState').length;
  assert.equal(resets,anim==='IdleDrinkPotion'?1:2,'only looping idles need a timed exit');
}
// The game's own idles: a wheel idle the game starts by itself is blanked,
// a potion is the game's, and another character's idles are not touched.
const own=fixture();
assert.equal(own.hook.send(0x14,'IdleLuteStart',true),'','a lute the game starts on its own is blanked');
assert.equal(own.hook.send(0x14,'IdleDrinkPotion',true),'IdleDrinkPotion','a potion is the game\'s own and plays');
assert.equal(own.hook.send(0x15,'IdleLuteStart',true),'IdleLuteStart','another character\'s idle is not this file\'s');
assert.equal(own.hook.adds.length,1,'one hook');
assert.equal(typeof own.hook.adds[0].what,'string','a hook script, run on the game thread');
// A jump during a meal ends it, so no timed exit is sent over the jump.
const jumped=fixture();
jumped.consume('idleEatingStandingStart');
for(let i=0;i<10;i++)jumped.emit('update');
const before=jumped.sent.length;
jumped.hook.send(0x14,'JumpStandingStart',true);
jumped.elapse(3501);jumped.emit('update');
assert.equal(jumped.sent.slice(before).filter(event=>event==='IdleForceDefaultState').length,0,'a meal another event ended gets no timed exit');
assert.equal(jumped.hook.errors.length,0,'the hook script never threw');
// The bard: playing an instrument shows the bard until something else takes
// or moves the body. The hook script counts those on the game thread, after
// the instrument's own event, and update clears the bard on the next frame.
const bard=fixture();
const bardShown=()=>bard.labels.filter(s=>s.includes('.bard(')).map(s=>s.includes('.bard(true)'));
bard.emit('buttonEvent',{device:0,code:34,isDown:true,isUp:false});
bard.emit('browserMessage',{arguments:['thornswood-emote','__play Lute']});
for(let i=0;i<4;i++)bard.emit('update');
assert.deepEqual(bardShown(),[true],'a lute played shows the bard');
bard.hook.send(0x14,'SoundPlay',true);bard.hook.send(0x14,'JumpStandingStart',false);
bard.emit('update');
assert.deepEqual(bardShown(),[true],'an event that is no body move, or one the graph refused, leaves the bard');
bard.hook.send(0x14,'JumpStandingStart',true);
bard.emit('update');
assert.deepEqual(bardShown(),[true,false],'a jump ends the bard');
assert.equal(bard.hook.errors.length,0,'the bard count never threw');
console.log('PASS keyboard-only emotes, repeat refusal, staged sheathing and accepted-animation labels');
