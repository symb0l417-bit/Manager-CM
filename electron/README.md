# Vellum Desktop (Electron)

Запуск больше не зависит от `scripts/with-app-env.mjs` и от веб-сервера на порту 8080.

## Разработка

Из корня проекта:

```bash
npm install
npm run electron
```

Скрипт поднимает отдельный Vite на `http://127.0.0.1:8090` и открывает окно Electron.

## Установщик

```bash
npm run electron:build
```

Файлы появятся в `artifacts/electron-build/`.
