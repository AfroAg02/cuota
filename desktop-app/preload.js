"use strict";

// desktop/preload.ts
var import_electron = require("electron");
var inv = (channel, ...args) => import_electron.ipcRenderer.invoke(channel, ...args);
var bridge = {
  getState: () => inv("state:get"),
  onState: (cb) => {
    const h = (_e, state, ack) => cb(state, ack);
    import_electron.ipcRenderer.on("state:changed", h);
    return () => {
      import_electron.ipcRenderer.removeListener("state:changed", h);
    };
  },
  apply: (a) => import_electron.ipcRenderer.send("state:apply", a),
  admin: {
    status: () => inv("admin:status"),
    onStatus: (cb) => {
      const h = (_e, s) => cb(s);
      import_electron.ipcRenderer.on("admin:status", h);
      return () => {
        import_electron.ipcRenderer.removeListener("admin:status", h);
      };
    },
    setSettings: (p) => inv("admin:settings", p),
    startPairing: () => inv("admin:pair-start"),
    cancelPairing: () => inv("admin:pair-cancel"),
    renameDevice: (id, name) => inv("admin:rename", id, name),
    revokeDevice: (id) => inv("admin:revoke", id),
    exportData: (kind) => inv("admin:export", kind),
    adbReverse: () => inv("admin:adb"),
    openDataDir: () => inv("admin:open-data"),
    resetAll: () => inv("admin:reset"),
    copy: (text) => import_electron.ipcRenderer.send("admin:copy", text),
    quit: () => import_electron.ipcRenderer.send("admin:quit")
  }
};
import_electron.contextBridge.exposeInMainWorld("cuotaDesktop", bridge);
