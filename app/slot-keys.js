'use strict';
const { globalShortcut, ipcMain } = require('electron');

// Only claim these accelerators while opted in and playback is available.
module.exports = function attachSlotKeys(win, log) {
  const owner = win.webContents;
  const owned = new Set();
  const actions = { 1: 1, 2: 2, 3: 3, 4: 4, F: 'flat', M: 'music', W: 'harman', C: 'home' };
  function reset() {
    for (const combo of owned) globalShortcut.unregister(combo);
    owned.clear();
  }
  function enable(event, on) {
    if (event.sender !== owner) return;
    if (on !== true) return reset();
    if (owned.size) return;
    for (const [key, action] of Object.entries(actions)) {
      const combo = 'Control+Alt+' + key;
      let last = -Infinity;
      try {
        if (globalShortcut.register(combo, () => {
          if (!owned.has(combo) || owner.isDestroyed() || owner.isLoadingMainFrame()) return;
          const now = performance.now();
          if (now - last < 350) return;
          last = now;
          owner.send('slot-key', action);
        })) {
          owned.add(combo);
          continue;
        }
      } catch (err) { log('[slot-keys] ' + err.message); }
      reset();
      owner.send('slot-key', null);
      return;
    }
  }
  ipcMain.on('slot-keys', enable);
  owner.on('did-start-navigation', (_e, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) reset();
  });
  owner.on('render-process-gone', reset);
  owner.once('destroyed', () => {
    reset();
    ipcMain.off('slot-keys', enable);
  });
};
