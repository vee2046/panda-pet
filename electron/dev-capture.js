'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

/**
 * 开发辅助：把桌宠窗口与设置窗口截图到 PET_CAPTURE_DIR，便于用肉眼检查界面。
 * 仅当设置了 PET_CAPTURE_DIR 环境变量时启用；PET_CAPTURE_BUBBLE=1 会先让桌宠说一句话。
 */
module.exports = function setupCapture(getWindows) {
  const dir = process.env.PET_CAPTURE_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });

  setTimeout(async () => {
    for (const [name, win] of Object.entries(getWindows())) {
      if (!win || win.isDestroyed()) continue;
      try {
        if (name === 'pet' && process.env.PET_CAPTURE_BUBBLE === '1') {
          win.webContents.send('pet:compliment', { text: '今天也辛苦啦，抱一个。' });
          await new Promise((resolve) => setTimeout(resolve, 700));
        }
        const image = await win.webContents.capturePage();
        fs.writeFileSync(path.join(dir, `${name}.png`), image.toPNG());
      } catch (error) {
        console.error(`[capture] ${name} 截图失败:`, error.message);
      }
    }
    if (process.env.PET_CAPTURE_KEEP !== '1') app.exit(0);
  }, 2500);
};