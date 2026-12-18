'use strict';

const { contextBridge, ipcRenderer } = require('electron');

function subscribe(channel, callback) {
  const handler = (_event, payload) => callback(payload);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
}

contextBridge.exposeInMainWorld('petApi', {
  getState: () => ipcRenderer.invoke('state:get'),
  onState: (callback) => subscribe('state:update', callback),
  onCompliment: (callback) => subscribe('pet:compliment', callback),
  onComplimentPending: (callback) => subscribe('pet:compliment-pending', callback),

  saveSettings: (patch) => ipcRenderer.invoke('settings:save', patch),
  openSettings: () => ipcRenderer.invoke('settings:open'),
  pickMedia: () => ipcRenderer.invoke('media:pick'),
  resetMedia: () => ipcRenderer.invoke('media:reset'),
  testAi: (draft) => ipcRenderer.invoke('ai:test', draft),
  askCompliment: () => ipcRenderer.invoke('ai:compliment'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external'),

  setPetWidth: (width) => ipcRenderer.send('window:resize-live', width),
  commitPetWidth: (width) => ipcRenderer.send('window:resize-commit', width),
  dragStart: () => ipcRenderer.send('window:drag-start'),
  dragMove: () => ipcRenderer.send('window:drag-move'),
  dragEnd: () => ipcRenderer.send('window:drag-end'),
  setIgnoreMouse: (ignore) => ipcRenderer.send('window:ignore-mouse', ignore),
  showContextMenu: () => ipcRenderer.invoke('ui:context-menu'),
  quit: () => ipcRenderer.invoke('app:quit')
});