const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  pickProgram: () => ipcRenderer.invoke("app:pick-program"),
  installedPrograms: () => ipcRenderer.invoke("app:installed-programs"),
  openFolder: (folder) => ipcRenderer.invoke("app:open-folder", folder),
  notify: (input) => ipcRenderer.invoke("app:notify", input),
  duplicateFolder: (input) => ipcRenderer.invoke("fs:duplicate-folder", input),
  pickFile: () => ipcRenderer.invoke("app:pick-file"),
  filePath: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return "";
    }
  },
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
  onUpdateProgress: (callback) => {
    const listener = (_event, percent) => callback(percent);
    ipcRenderer.on("app:update-progress", listener);
    return () => ipcRenderer.removeListener("app:update-progress", listener);
  },
  uploadUpdate: (input) => ipcRenderer.invoke("app:upload-update", input),
  pickFiles: () => ipcRenderer.invoke("app:pick-files"),
  assetOrigin: () => ipcRenderer.invoke("app:asset-origin"),
  pickDirectory: () => ipcRenderer.invoke("fs:pick-directory"),
  checkDirectory: (path) => ipcRenderer.invoke("fs:check-directory", path),
  moveFolder: (input) => ipcRenderer.invoke("fs:move-folder", input),
  removeDir: (input) => ipcRenderer.invoke("fs:remove-dir", input),
  writeTree: (input) => ipcRenderer.invoke("fs:write-tree", input),
  uploadTemplate: (input) => ipcRenderer.invoke("fs:upload-template", input),
  listDir: (input) => ipcRenderer.invoke("fs:list-dir", input),
  scanProjects: (input) => ipcRenderer.invoke("fs:scan-projects", input),
  onScanProgress: (callback) => {
    const listener = (_event, seen) => callback(seen);
    ipcRenderer.on("fs:scan-progress", listener);
    return () => ipcRenderer.removeListener("fs:scan-progress", listener);
  },
  takeFolders: (input) => ipcRenderer.invoke("fs:take-folders", input),
  copyVersion: (input) => ipcRenderer.invoke("fs:copy-version", input),
  loadChat: (root) => ipcRenderer.invoke("chat:load", root),
  saveChat: (input) => ipcRenderer.invoke("chat:save", input),
  deleteChat: (input) => ipcRenderer.invoke("chat:delete", input),
  markChatRead: (input) => ipcRenderer.invoke("chat:read", input),
  openChatFile: (input) => ipcRenderer.invoke("chat:open", input),
  openChatDir: (input) => ipcRenderer.invoke("chat:open-dir", input),
  saveChatFile: (input) => ipcRenderer.invoke("chat:save-as", input),
});