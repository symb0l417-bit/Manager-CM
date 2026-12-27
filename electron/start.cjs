const { spawn } = require("node:child_process");
const http = require("node:http");
const path = require("node:path");

const root = path.join(__dirname, "..");
const viteBin = path.join(root, "node_modules", "vite", "bin", "vite.js");
const electronBin = path.join(root, "node_modules", "electron", "cli.js");
const port = 8090;
const url = `http://127.0.0.1:${port}`;

const vite = spawn(
  process.execPath,
  [
    viteBin,
    "--config",
    path.join(__dirname, "vite.config.mjs"),
    "--host",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  { cwd: root, stdio: "inherit", env: process.env },
);

function waitForServer() {
  const started = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on("error", () => {
        if (Date.now() - started > 60000) {
          reject(new Error(`Vite did not start at ${url}`));
          return;
        }
        setTimeout(tick, 300);
      });
    };
    tick();
  });
}

function stop(code) {
  if (!vite.killed) vite.kill();
  process.exit(code ?? 0);
}

vite.on("exit", (code) => {
  if (code && code !== 0) process.exit(code);
});

waitForServer()
  .then(() => {
    const electron = spawn(process.execPath, [electronBin, "."], {
      cwd: root,
      stdio: "inherit",
      env: { ...process.env, ELECTRON_DEV: "1", VELLUM_DEV_URL: url },
    });
    electron.on("exit", (code) => stop(code));
  })
  .catch((error) => {
    console.error(error);
    stop(1);
  });

process.on("SIGINT", () => stop(0));
process.on("SIGTERM", () => stop(0));
