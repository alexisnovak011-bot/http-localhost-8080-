# Obstacle Rush 3D

Мобильный 3D endless runner на Three.js + Vite.

## Возможности
- Автоматический бег по трём полосам.
- Свайп влево/вправо — смена полосы.
- Тап или свайп вверх — прыжок.
- Три вида препятствий, сбор монет, рост скорости.
- Процедурное 3D-окружение, тени, эффекты частиц.
- Локальный рекорд и накопленные монеты в localStorage.
- Адаптация под мобильный экран.

## Запуск в Termux
```bash
pkg install nodejs git -y
git clone https://github.com/alexisnovak011-bot/http-localhost-8080-.git
cd http-localhost-8080-
npm install
npm run dev
```
Открой адрес, который покажет Vite (обычно http://127.0.0.1:5173).

## Сборка
```bash
npm run build
npm run preview
```

## GitHub Pages
Workflow в `.github/workflows/pages.yml` автоматически собирает сайт после push в main. В настройках репозитория открой **Settings → Pages** и выбери **GitHub Actions** в качестве источника публикации.

Текущая версия хранит рекорды только на устройстве. Серверный рейтинг и синхронизация между игроками пока не реализованы.
