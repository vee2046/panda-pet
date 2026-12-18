'use strict';

const {
  app,
  BrowserWindow,
  Menu,
  Tray,
  dialog,
  ipcMain,
  nativeImage,
  net,
  protocol,
  screen,
  shell
} = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');

const { Store, RATIO, MIN_WIDTH, MAX_WIDTH } = require('./store');
const { generateCompliment, pickFallback } = require('./ai');

const ROOT = path.join(__dirname, '..');
const PET_HTML = path.join(ROOT, 'src', 'pet.html');
const SETTINGS_HTML = path.join(ROOT, 'src', 'settings.html');
const PRELOAD = path.join(__dirname, 'preload.js');
const ICON_PATH = path.join(ROOT, 'src', 'assets', 'icon.png');
const REPO_URL = 'https://github.com/vee2046/panda-pet';
const MEDIA_SCHEME = 'petmedia';

app.setName('PandaPet');

const IMAGE_EXT = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.avif', '.bmp', '.svg']);
const VIDEO_EXT = new Set(['.mp4', '.webm', '.mov', '.m4v', '.ogv']);

const MEDIA_DIR = path.join(app.getPath('userData'), 'media');

protocol.registerSchemesAsPrivileged([
  {
    scheme: MEDIA_SCHEME,
    privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, bypassCSP: true }
  }
]);

const store = new Store();
const recentTexts = [];

let petWin = null;
let settingsWin = null;
let tray = null;
let petReady = false;
let speaking = false;
let greeted = false;
let schedulerTimer = null;
let initialTimer = null;
let dragSession = null;

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (petWin && !petWin.isDestroyed()) {
      if (!petWin.isVisible()) petWin.showInactive();
      petWin.focus();
    }
  });
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function mediaUrl(file) {
  return file ? `${MEDIA_SCHEME}://media/${encodeURIComponent(file)}` : null;
}

function buildState() {
  const config = store.get();
  return {
    config,
    version: app.getVersion(),
    platform: process.platform,
    repoUrl: REPO_URL,
    dataDir: app.getPath('userData'),
    mediaUrl: config.media.type === 'builtin' ? null : mediaUrl(config.media.file)
  };
}

function broadcastState() {
  const state = buildState();
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed()) win.webContents.send('state:update', state);
  }
}

/* -------------------------------------------------- 窗口 */

function ensureVisiblePosition(x, y, width, height) {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
  const visible = screen.getAllDisplays().some((display) => {
    const area = display.workArea;
    return (
      x + width > area.x + 30 &&
      x < area.x + area.width - 30 &&
      y + height > area.y + 30 &&
      y < area.y + area.height - 30
    );
  });
  return visible ? { x: Math.round(x), y: Math.round(y) } : null;
}

function defaultPosition(width, height) {
  const { workArea } = screen.getPrimaryDisplay();
  return {
    x: Math.round(workArea.x + workArea.width - width - 48),
    y: Math.round(workArea.y + workArea.height - height - 48)
  };
}

function createPetWindow() {
  const config = store.get();
  const { width, height } = config.window;
  const saved = ensureVisiblePosition(config.window.x, config.window.y, width, height);
  const position = saved || defaultPosition(width, height);

  petWin = new BrowserWindow({
    width,
    height,
    x: position.x,
    y: position.y,
    title: '熊猫崽崽',
    icon: ICON_PATH,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    resizable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    show: false,
    acceptFirstMouse: true,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      spellcheck: false
    }
  });

  petWin.setAlwaysOnTop(config.window.alwaysOnTop, 'screen-saver');
  if (process.platform === 'darwin') {
    petWin.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  }

  petWin.loadFile(PET_HTML);
  petWin.once('ready-to-show', () => petWin.showInactive());
  petWin.webContents.on('did-finish-load', () => {
    petReady = true;
  });

  petWin.on('close', (event) => {
    if (!app.isQuitting) {
      event.preventDefault();
      petWin.hide();
      refreshTrayMenu();
    }
  });

  petWin.on('closed', () => {
    petWin = null;
    petReady = false;
  });

  let moveTimer = null;
  petWin.on('moved', () => {
    clearTimeout(moveTimer);
    moveTimer = setTimeout(() => {
      if (!petWin || petWin.isDestroyed()) return;
      const [x, y] = petWin.getPosition();
      store.save({ window: { x, y } });
    }, 400);
  });
}

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    if (!settingsWin.isVisible()) settingsWin.show();
    settingsWin.focus();
    return;
  }

  settingsWin = new BrowserWindow({
    width: 920,
    height: 712,
    minWidth: 860,
    minHeight: 620,
    title: '熊猫崽崽 · 设置',
    icon: ICON_PATH,
    backgroundColor: '#0f1115',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: PRELOAD,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });

  settingsWin.loadFile(SETTINGS_HTML);
  settingsWin.once('ready-to-show', () => settingsWin.show());
  settingsWin.on('closed', () => {
    settingsWin = null;
  });
}

function applyPetSize(width, { save } = {}) {
  const w = clamp(Math.round(Number(width) || 350), MIN_WIDTH, MAX_WIDTH);
  const h = Math.round(w * RATIO);
  if (petWin && !petWin.isDestroyed()) petWin.setSize(w, h, false);
  if (save) {
    store.save({ window: { width: w, height: h } });
    broadcastState();
  }
  return { width: w, height: h };
}

function applySideEffects(prev, next) {
  const pet = petWin && !petWin.isDestroyed() ? petWin : null;
  if (pet) {
    const bounds = pet.getBounds();
    if (bounds.width !== next.window.width) {
      pet.setSize(next.window.width, next.window.height, false);
    }
    pet.setAlwaysOnTop(next.window.alwaysOnTop, 'screen-saver');
    if (!next.window.clickThrough) pet.setIgnoreMouseEvents(false);
  }
  if (
    prev.ai.enabled !== next.ai.enabled ||
    prev.ai.intervalMinutes !== next.ai.intervalMinutes
  ) {
    resetScheduler();
  }
}

function updateConfig(patch) {
  const prev = store.get();
  const next = store.save(patch);
  applySideEffects(prev, next);
  broadcastState();
  refreshTrayMenu();
  return next;
}

/* -------------------------------------------------- 暖心话 */

function remember(text) {
  recentTexts.unshift(text);
  if (recentTexts.length > 6) recentTexts.pop();
}

function isLocalEndpoint(baseUrl) {
  try {
    const host = new URL(/^https?:\/\//i.test(baseUrl) ? baseUrl : `https://${baseUrl}`).hostname;
    return ['localhost', '127.0.0.1', '0.0.0.0', '::1'].includes(host);
  } catch {
    return false;
  }
}

async function nextCompliment(ai) {
  const canUseAI = ai.enabled && ai.baseUrl && (ai.apiKey || isLocalEndpoint(ai.baseUrl));
  if (canUseAI) {
    try {
      const text = await generateCompliment(ai, recentTexts);
      if (text) return text;
    } catch (error) {
      console.warn('[ai] 生成失败，改用内置文案：', error.message);
    }
  }
  return pickFallback(recentTexts);
}

async function speak() {
  if (!petWin || petWin.isDestroyed() || !petReady || speaking) return;
  speaking = true;
  const target = petWin;
  try {
    if (!target.isVisible()) target.showInactive();
    target.webContents.send('pet:compliment-pending');
    const text = await nextCompliment(store.get().ai);
    if (target.isDestroyed()) return;
    remember(text);
    target.webContents.send('pet:compliment', { text });
  } finally {
    speaking = false;
  }
}

function resetScheduler() {
  clearInterval(schedulerTimer);
  clearTimeout(initialTimer);
  schedulerTimer = null;
  initialTimer = null;

  const { ai } = store.get();
  if (!ai.enabled) return;

  schedulerTimer = setInterval(() => {
    void speak();
  }, ai.intervalMinutes * 60 * 1000);

  if (!greeted) {
    initialTimer = setTimeout(() => {
      greeted = true;
      void speak();
    }, ai.initialDelaySeconds * 1000);
  }
}

/* -------------------------------------------------- 托盘与菜单 */

function menuTemplate() {
  const config = store.get();
  const visible = Boolean(petWin && !petWin.isDestroyed() && petWin.isVisible());
  return [
    { label: '🐼 说句暖心话', click: () => void speak() },
    { type: 'separator' },
    { label: '设置…', click: () => openSettings() },
    {
      label: visible ? '隐藏桌宠' : '显示桌宠',
      click: () => {
        if (!petWin || petWin.isDestroyed()) return;
        if (petWin.isVisible()) petWin.hide();
        else petWin.showInactive();
        refreshTrayMenu();
      }
    },
    {
      label: '鼠标穿透空白区域',
      type: 'checkbox',
      checked: config.window.clickThrough,
      click: (item) => updateConfig({ window: { clickThrough: item.checked } })
    },
    {
      label: '总在最前',
      type: 'checkbox',
      checked: config.window.alwaysOnTop,
      click: (item) => updateConfig({ window: { alwaysOnTop: item.checked } })
    },
    { type: 'separator' },
    { label: `关于 PandaPet v${app.getVersion()}`, click: () => showAbout() },
    {
      label: '退出',
      click: () => {
        app.isQuitting = true;
        app.quit();
      }
    }
  ];
}

function refreshTrayMenu() {
  if (tray) tray.setContextMenu(Menu.buildFromTemplate(menuTemplate()));
}

function createTray() {
  const size = process.platform === 'darwin' ? 18 : 32;
  let icon = nativeImage.createFromPath(ICON_PATH);
  if (!icon.isEmpty()) icon = icon.resize({ width: size, height: size, quality: 'best' });
  tray = new Tray(icon);
  tray.setToolTip('熊猫崽崽 · PandaPet');
  refreshTrayMenu();
  tray.on('double-click', () => {
    if (!petWin || petWin.isDestroyed()) return;
    if (petWin.isVisible()) petWin.hide();
    else petWin.showInactive();
    refreshTrayMenu();
  });
}

function showAbout() {
  const options = {
    type: 'info',
    title: '关于 熊猫崽崽',
    message: `熊猫崽崽 PandaPet v${app.getVersion()}`,
    detail: [
      '一只会用 AI 说暖心话的大熊猫幼崽桌宠。',
      '',
      '左键拖动：移动位置',
      '单击熊猫：让它说一句',
      '右键 / 托盘：打开菜单与设置',
      '',
      REPO_URL
    ].join('\n'),
    buttons: ['打开项目主页', '好'],
    defaultId: 1,
    cancelId: 1
  };
  const win = settingsWin && !settingsWin.isDestroyed() ? settingsWin : null;
  const promise = win ? dialog.showMessageBox(win, options) : dialog.showMessageBox(options);
  promise.then((result) => {
    if (result.response === 0) shell.openExternal(REPO_URL);
  });
}

/* -------------------------------------------------- IPC */

ipcMain.handle('state:get', () => buildState());

ipcMain.handle('settings:save', (_event, patch) => {
  updateConfig(patch);
  return buildState();
});

ipcMain.handle('settings:open', () => {
  openSettings();
});

ipcMain.handle('media:pick', async () => {
  const owner = settingsWin && !settingsWin.isDestroyed() ? settingsWin : null;
  const openOptions = {
    title: '选择桌宠形象',
    properties: ['openFile'],
    filters: [
      { name: '图片 / 动图', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'avif', 'bmp', 'svg'] },
      { name: '视频（Live 图）', extensions: ['mp4', 'webm', 'mov', 'm4v'] },
      { name: '所有文件', extensions: ['*'] }
    ]
  };
  const result = owner
    ? await dialog.showOpenDialog(owner, openOptions)
    : await dialog.showOpenDialog(openOptions);
  if (result.canceled || !result.filePaths.length) return buildState();

  const source = result.filePaths[0];
  const ext = path.extname(source).toLowerCase();
  const type = VIDEO_EXT.has(ext) ? 'video' : IMAGE_EXT.has(ext) ? 'image' : null;
  if (!type) {
    dialog.showErrorBox('不支持的格式', '请选择 png / jpg / gif / webp / mp4 / webm 等常见格式。');
    return buildState();
  }

  let size = 0;
  try {
    size = fs.statSync(source).size;
  } catch {
    dialog.showErrorBox('读取失败', '无法读取这个文件，请换一个试试。');
    return buildState();
  }
  if (size > 150 * 1024 * 1024) {
    dialog.showErrorBox('文件过大', '请选择 150MB 以内的图片或视频。');
    return buildState();
  }

  fs.mkdirSync(MEDIA_DIR, { recursive: true });
  const fileName = `pet-${Date.now()}${ext}`;
  try {
    fs.copyFileSync(source, path.join(MEDIA_DIR, fileName));
  } catch (error) {
    dialog.showErrorBox('导入失败', error.message);
    return buildState();
  }

  const previous = store.get().media.file;
  updateConfig({ media: { type, file: fileName, scale: 1, offsetX: 0, offsetY: 0 } });
  if (previous && previous !== fileName) {
    try {
      fs.unlinkSync(path.join(MEDIA_DIR, previous));
    } catch {
      /* 旧文件可能已被删除，忽略 */
    }
  }
  return buildState();
});

ipcMain.handle('media:reset', () => {
  updateConfig({ media: { type: 'builtin', file: null, scale: 1, offsetX: 0, offsetY: 0 } });
  return buildState();
});

ipcMain.handle('ai:test', async (_event, draft) => {
  const ai = { ...store.get().ai, ...(draft || {}) };
  if (!ai.baseUrl) return { ok: false, error: '请先填写 API URL' };
  try {
    const text = await generateCompliment(ai, recentTexts);
    return { ok: true, text };
  } catch (error) {
    return { ok: false, error: error.message };
  }
});

ipcMain.handle('ai:compliment', async () => {
  await speak();
  return true;
});

ipcMain.handle('app:quit', () => {
  app.isQuitting = true;
  app.quit();
});

ipcMain.handle('app:open-external', (_event, url) => {
  if (typeof url === 'string' && /^https?:\/\//i.test(url)) shell.openExternal(url);
});

ipcMain.handle('ui:context-menu', () => {
  if (!petWin || petWin.isDestroyed()) return;
  Menu.buildFromTemplate(menuTemplate()).popup({ window: petWin });
});

ipcMain.on('window:drag-start', (event) => {
  const win = BrowserWindow.fromWebContents(event.sender);
  if (!win) return;
  dragSession = {
    win,
    cursor: screen.getCursorScreenPoint(),
    bounds: win.getBounds()
  };
});

ipcMain.on('window:drag-move', () => {
  if (!dragSession) return;
  const { win, cursor, bounds } = dragSession;
  if (win.isDestroyed()) {
    dragSession = null;
    return;
  }
  const point = screen.getCursorScreenPoint();
  win.setPosition(bounds.x + point.x - cursor.x, bounds.y + point.y - cursor.y);
});

ipcMain.on('window:drag-end', () => {
  if (!dragSession) return;
  const { win } = dragSession;
  dragSession = null;
  if (!win || win.isDestroyed()) return;
  const [x, y] = win.getPosition();
  store.save({ window: { x, y } });
  broadcastState();
});

ipcMain.on('window:resize-live', (event, width) => {
  if (petWin && event.sender === petWin.webContents) applyPetSize(width);
});

ipcMain.on('window:resize-commit', (event, width) => {
  if (petWin && event.sender === petWin.webContents) applyPetSize(width, { save: true });
});

ipcMain.on('window:ignore-mouse', (event, ignore) => {
  if (!petWin || event.sender !== petWin.webContents) return;
  const allowed = store.get().window.clickThrough && !dragSession;
  petWin.setIgnoreMouseEvents(Boolean(ignore) && allowed, { forward: true });
});

/* -------------------------------------------------- 启动 */

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);

  protocol.handle(MEDIA_SCHEME, (request) => {
    try {
      const url = new URL(request.url);
      const name = path.basename(decodeURIComponent(url.pathname));
      const file = path.join(MEDIA_DIR, name);
      if (!file.startsWith(MEDIA_DIR) || !fs.existsSync(file)) {
        return new Response('Not found', { status: 404 });
      }
      return net.fetch(pathToFileURL(file).toString());
    } catch {
      return new Response('Bad request', { status: 400 });
    }
  });

  if (process.platform === 'darwin' && app.dock) app.dock.hide();

  createPetWindow();
  createTray();
  resetScheduler();

  if (process.env.PET_CAPTURE_DIR) {
    openSettings();
    require('./dev-capture')(() => ({ pet: petWin, settings: settingsWin }));
  }

  screen.on('display-metrics-changed', () => {
    if (!petWin || petWin.isDestroyed()) return;
    const bounds = petWin.getBounds();
    const safe = ensureVisiblePosition(bounds.x, bounds.y, bounds.width, bounds.height);
    if (!safe) {
      const fallback = defaultPosition(bounds.width, bounds.height);
      petWin.setPosition(fallback.x, fallback.y);
    }
  });
});

app.on('window-all-closed', () => {
  // 托盘常驻应用：关闭设置窗口时保持运行
});

app.on('before-quit', () => {
  app.isQuitting = true;
});

app.on('activate', () => {
  if (!petWin || petWin.isDestroyed()) createPetWindow();
  else if (!petWin.isVisible()) petWin.showInactive();
});