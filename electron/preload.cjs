const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  pickProgram: () => ipcRenderer.invoke("app:pick-program"),
  pickFile: () => ipcRenderer.invoke("app:pick-file"),
  openInApp: (input) => ipcRenderer.invoke("app:open", input),
  openDefault: (file) => ipcRenderer.invoke("app:open-default", file),
  exportPhotoshop: (program) => ipcRenderer.invoke("ps:export", program),
  exportFrame: (input) => ipcRenderer.invoke("app:export-frame", input),
  readImage: (file) => ipcRenderer.invoke("fs:read-image", file),
  coverSources: (input) => ipcRenderer.invoke("fs:cover-sources", input),
  coverGrab: (input) => ipcRenderer.invoke("fs:cover-grab", input),
  autoCover: (input) => ipcRenderer.invoke("fs:auto-cover", input),
  onMoveProgress: (callback) => {
    const listener = (_event, data) => callback(data);
    ipcRenderer.on("fs:move-progress", listener);
    return () => ipcRenderer.removeListener("fs:move-progress", listener);
  },
  getVersion: () => ipcRenderer.invoke("app:version"),
  log: (message) => ipcRenderer.invoke("app:log", String(message ?? "")),
  installUpdate: (input) => ipcRenderer.invoke("app:install-update", input),
  pickDirectory: () => ipcRenderer.invoke("fs:pick-directory"),
  checkDirectory: (path) => ipcRenderer.invoke("fs:check-directory", path),
  moveFolder: (input) => ipcRenderer.invoke("fs:move-folder", input),
  writeTree: (input) => ipcRenderer.invoke("fs:write-tree", input),
  uploadTemplate: (input) => ipcRenderer.invoke("fs:upload-template", input),
  listDir: (input) => ipcRenderer.invoke("fs:list-dir", input),
  scanProjects: (root) => ipcRenderer.invoke("fs:scan-projects", root),
  copyVersion: (input) => ipcRenderer.invoke("fs:copy-version", input),
});
