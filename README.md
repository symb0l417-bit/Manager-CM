# Менеджер ЦМ

Десктопное приложение для проектов (Electron) и сервер метаданных (Node.js 18).

## Компьютер

```bash
npm install
npm run desktop
```

Сборка Windows:

```bash
npx vite build --config electron/vite.config.mjs
npx electron-builder --win portable --x64 --config electron-builder.yml
```

## Сервер

```bash
node server/index.mjs
```

Порт по умолчанию `8787`. Каталог данных: `DATA_DIR` или папка `server`.

Вход по умолчанию: `alina` / `atelier`. Пароль лучше сменить после первого запуска.
