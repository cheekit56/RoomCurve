// node test/slot-keys.js. No Electron instance, desktop key grabs or audio.
const assert = require('node:assert/strict'), fs = require('node:fs'), vm = require('node:vm');
const { EventEmitter } = require('node:events');
const ipcMain = new EventEmitter(), owner = new EventEmitter(), keys = new Map(), sent = [];
const globalShortcut = {
  register(k, fn) { if (keys.has(k)) return false; keys.set(k, fn); return true; },
  unregister(k) { keys.delete(k); }
};
Object.assign(owner, { send: (...x) => sent.push(x), isDestroyed: () => false, isLoadingMainFrame: () => false });
const ctx = { module: {}, performance, require: () => ({ ipcMain, globalShortcut }) };
vm.runInNewContext(fs.readFileSync(require.resolve('../app/slot-keys.js'), 'utf8'), ctx);
ctx.module.exports({ webContents: owner }, () => {});
const enable = (on, sender = owner) => ipcMain.emit('slot-keys', { sender }, on);
enable(true, {}); assert.equal(keys.size, 0);
keys.set('Control+Alt+W', 'other');
enable(true); assert.deepEqual([...keys.values()], ['other']);
assert.deepEqual(sent.pop(), ['slot-key', null]);
keys.clear(); enable(true); enable(true); assert.equal(keys.size, 8);
for (const [k, fn] of keys) { fn(); fn(); }
assert.deepEqual(sent.map(a => a[1]), [1,2,3,4,'flat','music','harman','home']);
enable(false); assert.equal(keys.size, 0);
enable(true); owner.emit('render-process-gone'); assert.equal(keys.size, 0);
enable(true); owner.emit('destroyed'); assert.equal(keys.size, 0);
assert.equal(ipcMain.listenerCount('slot-keys'), 0);

const code = fs.readFileSync(require.resolve('../app/app.js'), 'utf8');
const D = { slotKeys: false }, E = { running: true };
let handle, active, slot, target;
const ui = {
 D, E, X: { on: (_, fn) => handle = fn, slotKeys: on => active = on },
 targetPending:null, savedSlots:()=>[{i:2,p:{id:'three'}}], curPreset:()=>({}),
 setPreset:(...a)=>slot=a, renderStatus(){}, selectSlotTarget:(_,k)=>target=k
};
vm.runInNewContext(code.slice(code.indexOf('let slotKeysActive='), code.indexOf('let volumeKeysActive=')), ui);
(async()=>{
 ui.syncSlotKeys(); await handle(3); assert.equal(slot, undefined);
 D.slotKeys=true; ui.syncSlotKeys(); assert.equal(active,true);
 await handle(1); assert.equal(slot,undefined);
 await handle(3); assert.deepEqual(slot,['three','keyboard',true]);
 for(const key of ['flat','music','harman','home']){await handle(key);assert.equal(target,key)}
 for(const [obj,k] of [[ui,'targetPending'],[E,'measuring'],[E,'testSig']]){
  obj[k]=true; await handle('flat'); assert.equal(target,'home'); obj[k]=false;
 }
 E.running=false; ui.syncSlotKeys(); assert.equal(active,false);
 console.log('Slot shortcuts PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
