// node test/target-preview.js. BrowserWindow, shortcuts and time are simulated.
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const ipcMain = new EventEmitter(), owner = new EventEmitter(), timers = new Map();
let key, mode, last, serial=0, time=0;
class BrowserWindow {
  constructor(opts) { last=this; assert.equal(opts.focusable,false);
    this.webContents={executeJavaScript: async s=>this.js=s}; }
  loadFile(){return mode==='fail'?Promise.reject(Error('load')):mode==='stall'?new Promise(()=>{}):Promise.resolve()}
  setIgnoreMouseEvents(){} setAlwaysOnTop(){} setPosition(x,y){this.x=x;this.y=y}
  isDestroyed(){return !!this.dead} destroy(){this.dead=true} showInactive(){this.visible=true}
}
const api={BrowserWindow,ipcMain,globalShortcut:{register:(_,f)=>{key=f;return true},unregister:()=>key=null},
 screen:{getCursorScreenPoint(){},getDisplayNearestPoint:()=>({workArea:{x:-1920,y:0,width:1920,height:1080}})}};
const ctx={module:{},require:k=>k==='electron'?api:require(k),__dirname:'.',performance:{now:()=>time+=500},
 setTimeout:(fn,ms)=>{timers.set(++serial,{fn,ms});return serial},clearTimeout:k=>timers.delete(k)};
vm.runInNewContext(fs.readFileSync(require.resolve('../app/target-preview.js'),'utf8'),ctx);
ctx.module.exports({webContents:owner},()=>{});
const model={title:'Slot 1',label:'Flat',left:Array(121).fill(0),sub:[]};
const update=(m,display=true,sender=owner)=>ipcMain.emit('target-preview',{sender},m,display);
const settle=()=>new Promise(r=>setImmediate(r));
function tick(ms){assert.equal(timers.size,1);const t=timers.get(serial);assert.equal(t.ms,ms);timers.clear();t.fn();assert(last.dead)}
(async()=>{
 update(model,true,{});update({...model,left:[NaN]});assert(!key);
 update(model,false);assert(key&&!last);key();await settle();assert(last.visible&&last.x<0);
 key();assert(last.dead);
 update(model);const old=last;update({...model,label:'Music'});await settle();
 assert(old.dead&&last.visible&&last.js.includes('Music'));tick(2400);
 mode='stall';update(model);tick(3000);
 mode='fail';update(model);await settle();assert(last.dead);
 mode='ok';update(model);await settle();assert(last.visible);
 update(null);assert(last.dead&&!key);owner.emit('destroyed');
 assert.equal(ipcMain.listenerCount('target-preview'),0);
 console.log('Desktop target preview PASS');
})().catch(e=>{console.error(e);process.exitCode=1});
