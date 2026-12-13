const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('resiflowDesktop', {
    isDesktopApp: true,
    platform: process.platform,
});