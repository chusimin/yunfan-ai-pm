const { ipcRenderer: i, contextBridge } = require('electron');
contextBridge.exposeInMainWorld('yunfan', {
  load: () => i.sendSync('load'),
  store: (data) => i.sendSync('store', data),
  configure: (data) => i.invoke('configure', data),
  extract: (data) => i.invoke('extract', data),
  analyse: (data) => i.invoke('analyse', data),
  agent: (data) => i.invoke('agent', data),
  exportMarkdown: (data) => i.invoke('exportMarkdown', data),
  copy: (data) => i.invoke('copy', data),
  openLink: (url) => i.invoke('openLink', url),
  prd: (data) => i.invoke('prd', data),
  prdProgress: (cb) => {
    i.on('prd-progress', (_, s) => cb(s));
  },
  cancel: () => i.send('cancel'),
  researchProgress: (cb) => {
    i.on('research-progress', (_, s) => cb(s));
  },
  progress: (cb) => {
    i.on('progress', (_, s) => cb(s));
  },
});
