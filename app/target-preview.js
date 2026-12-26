'use strict';
const { BrowserWindow, globalShortcut, ipcMain, screen } = require('electron');
const path = require('node:path');

module.exports = function attachPreview(win, log) {
  const owner = win.webContents, key = 'Control+Alt+G';
  let model, popup, timer, registered = false, enabled = false, last = -Infinity;
  function close() {
    clearTimeout(timer);
    const w = popup;
    popup = null;
    if (w && !w.isDestroyed()) w.destroy();
  }
  function reset() {
    close();
    if (registered) globalShortcut.unregister(key);
    registered = enabled = false;
    model = null;
  }
  async function show() {
    close();
    if (!model) return;
    let w;
    try {
      const area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
      const width = Math.min(408, area.width), height = Math.min(224, area.height);
      w = popup = new BrowserWindow({
        width, height, show: false, frame: false, focusable: false, skipTaskbar: true,
        resizable: false, alwaysOnTop: true, backgroundColor: '#152337',
        webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false,
          partition: 'target-preview', backgroundThrottling: false }
      });
      timer = setTimeout(close, 3000);
      w.setIgnoreMouseEvents(true);
      await w.loadFile(path.join(__dirname, 'target-preview.html'));
      if (popup !== w || w.isDestroyed()) return;
      await w.webContents.executeJavaScript('paint(' + JSON.stringify(model) + ')');
      if (popup !== w || w.isDestroyed()) return;
      w.setPosition(area.x + Math.max(0, area.width-width-16), area.y + Math.max(0, area.height-height-16));
      w.setAlwaysOnTop(true, 'screen-saver');
      w.showInactive();
      clearTimeout(timer);
      timer = setTimeout(close, 2400);
    } catch (err) {
      if (popup === w) close();
      log('[target-preview] ' + err.message);
    }
  }
  function update(event, data, display) {
    if (event.sender !== owner) return;
    if (!data) return reset();
    if (typeof data.title !== 'string' || typeof data.label !== 'string' ||
        ![data.left, data.sub].every(a => Array.isArray(a) &&
          (a.length === 0 || a.length === 121) && a.every(Number.isFinite))) return;
    model = { title: data.title.slice(0, 100), label: data.label.slice(0, 60), left: data.left, sub: data.sub };
    if (!enabled) {
      enabled = true;
      try {
        registered = globalShortcut.register(key, () => {
          const now = performance.now();
          if (!enabled || now-last < 350) return;
          last = now;
          if (popup) close(); else show();
        });
      } catch (err) { log('[target-preview] ' + err.message); }
      if (!registered) log('[target-preview] Ctrl+Alt+G unavailable');
    }
    if (display === true) show();
  }
  ipcMain.on('target-preview', update);
  owner.on('did-start-navigation', (_e, _url, inPlace, mainFrame) => {
    if (mainFrame && !inPlace) reset();
  });
  owner.on('render-process-gone', reset);
  owner.once('destroyed', () => { reset(); ipcMain.off('target-preview', update); });
};
