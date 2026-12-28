'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const CALLS = ['state', 'set', 'news', 'prepare', 'play', 'repair', 'stop', 'rollback', 'mods', 'toggle', 'remove', 'add', 'folder', 'link', 'log', 'update', 'account', 'login', 'reset', 'logout', 'friends', 'suggest', 'ask', 'accept', 'unfriend', 'block'];
contextBridge.exposeInMainWorld('leo', {
  ...Object.fromEntries(CALLS.map(n => [n, (...a) => ipcRenderer.invoke(n, ...a)])),
  on: (n, f) => { if (['step', 'fresh'].includes(n)) ipcRenderer.on(n, (e, d) => f(d)); },
});
