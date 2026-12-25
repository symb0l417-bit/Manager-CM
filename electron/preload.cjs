const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  getVersion: () => ipcRenderer.invoke("app:get-version"),
  pickProgram: () => ipcRenderer.invoke("app:pick-program"),
  pickFile: () => ipcRenderer.invoke("app:pick-file"),
  openInApp: (input) => ipcRenderer.invoke("app:open", input),
  openDefault: (file) => ipcRenderer.invoke("app:open-default", file),
  exportPhotoshop: (program) => ipcRenderer.invoke("ps:export", program),
  pickDirectory: () => ipcRenderer.invoke("fs:pick-directory"),
  checkDirectory: (path) => ipcRenderer.invoke("fs:check-directory", path),
  moveFolder: (input) => ipcRenderer.invoke("fs:move-folder", input),
  writeTree: (input) => ipcRenderer.invoke("fs:write-tree", input),
  listDir: (input) => ipcRenderer.invoke("fs:list-dir", input),
  scanProjects: (root) => ipcRenderer.invoke("fs:scan-projects", root),
  copyVersion: (input) => ipcRenderer.invoke("fs:copy-version", input),
});
