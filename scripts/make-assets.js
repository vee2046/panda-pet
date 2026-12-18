'use strict';

/**
 * 生成应用图标（PNG）：npm run assets
 * 用 Electron 渲染一遍熊猫 SVG 并截图，保证图标和桌宠形象一致。
 */

const fs = require('node:fs');
const path = require('node:path');
const { app, BrowserWindow } = require('electron');
const { PANDA_SVG } = require('../src/panda.js');

const ROOT = path.join(__dirname, '..');
const SIZE = 512;

const html = `<!doctype html>
<html>
<head>
<meta charset="utf-8" />
<style>
  html, body { margin: 0; width: ${SIZE}px; height: ${SIZE}px; background: transparent; overflow: hidden; }
  .tile {
    position: relative;
    width: ${SIZE}px;
    height: ${SIZE}px;
    border-radius: 116px;
    overflow: hidden;
    background: radial-gradient(130% 95% at 30% 0%, #3d5349 0%, #1e2a26 46%, #0f1513 100%);
    box-shadow: inset 0 0 0 2px rgba(255, 255, 255, 0.09);
  }
  .glow {
    position: absolute;
    left: 50%;
    top: 60%;
    width: 470px;
    height: 470px;
    transform: translate(-50%, -50%);
    background: radial-gradient(circle, rgba(120, 225, 175, 0.3), rgba(120, 225, 175, 0) 62%);
  }
  .panda {
    position: absolute;
    left: 50%;
    bottom: 10px;
    width: 420px;
    height: 360px;
    transform: translateX(-50%);
  }
</style>
</head>
<body>
  <div class="tile">
    <div class="glow"></div>
    <div class="panda">${PANDA_SVG}</div>
  </div>
</body>
</html>`;

app.whenReady().then(async () => {
  const win = new BrowserWindow({
    width: SIZE,
    height: SIZE,
    show: false,
    frame: false,
    transparent: true,
    paintWhenInitiallyHidden: true,
    webPreferences: { offscreen: false }
  });

  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
  await new Promise((resolve) => setTimeout(resolve, 900));

  const image = await win.webContents.capturePage();
  const png = image.toPNG();

  const assetsDir = path.join(ROOT, 'src', 'assets');
  fs.mkdirSync(assetsDir, { recursive: true });
  fs.mkdirSync(path.join(ROOT, 'build'), { recursive: true });
  fs.writeFileSync(path.join(assetsDir, 'icon.png'), png);
  fs.writeFileSync(path.join(ROOT, 'build', 'icon.png'), png);

  console.log(`[assets] icon.png 已生成 ${image.getSize().width}x${image.getSize().height}`);
  app.exit(0);
});