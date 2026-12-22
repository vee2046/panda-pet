'use strict';

const $ = (id) => document.getElementById(id);

const els = {
  nav: $('nav'),
  version: $('version'),
  cropFrame: $('cropFrame'),
  cropContent: $('cropContent'),
  cropTip: $('cropTip'),
  zoom: $('zoom'),
  zoomValue: $('zoomValue'),
  resetCrop: $('resetCrop'),
  pickMedia: $('pickMedia'),
  resetMedia: $('resetMedia'),
  presetGrid: $('presetGrid'),
  historyGrid: $('historyGrid'),
  historyEmpty: $('historyEmpty'),
  clearHistory: $('clearHistory'),
  mediaMeta: $('mediaMeta'),
  widthInput: $('widthInput'),
  heightInput: $('heightInput'),
  widthRange: $('widthRange'),
  autostart: $('autostart'),
  autostartHint: $('autostartHint'),
  aiEnabled: $('aiEnabled'),
  interval: $('interval'),
  scheduleModes: $('scheduleModes'),
  intervalRow: $('intervalRow'),
  hoursRow: $('hoursRow'),
  hourGrid: $('hourGrid'),
  apiUrl: $('apiUrl'),
  apiKey: $('apiKey'),
  toggleKey: $('toggleKey'),
  model: $('model'),
  testAi: $('testAi'),
  sayNow: $('sayNow'),
  testResult: $('testResult'),
  checkUpdate: $('checkUpdate'),
  downloadUpdate: $('downloadUpdate'),
  updateLine: $('updateLine'),
  updateProgress: $('updateProgress'),
  updateBar: $('updateBar'),
  updatePercent: $('updatePercent'),
  openRepo: $('openRepo'),
  dataDir: $('dataDir'),
  aboutVersion: $('aboutVersion')
};

const MIN_WIDTH = 210;
const MAX_WIDTH = 1050;
const RATIO = 300 / 350;

let state = null;
let mediaDraft = { scale: 1, offsetX: 0, offsetY: 0 };
let cropDrag = null;
let mediaSaveTimer = null;
let sizeSaveTimer = null;
let aiSaveTimer = null;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

/* ------------------------------------------------ 状态同步 */

function applyState(next) {
  if (!next) return;
  const previous = state;
  const mediaChanged =
    !previous ||
    previous.mediaUrl !== next.mediaUrl ||
    previous.config.media.type !== next.config.media.type ||
    previous.config.media.preset !== next.config.media.preset;
  state = next;
  if (mediaChanged) clearTimeout(mediaSaveTimer);

  els.version.textContent = `v${next.version}`;
  els.aboutVersion.textContent = `v${next.version}`;
  els.dataDir.textContent = next.dataDir;

  syncSizeFields();
  syncAiFields();
  syncStartup();
  renderPresets();
  renderHistory();
  if (mediaChanged) renderPreview();
  else updateMediaMeta();
}

function syncSizeFields() {
  const { width, height } = state.config.window;
  if (document.activeElement !== els.widthInput) els.widthInput.value = String(width);
  els.heightInput.value = String(height);
  els.widthRange.value = String(width);
}

function syncAiFields() {
  const ai = state.config.ai;
  els.aiEnabled.checked = ai.enabled;
  if (document.activeElement !== els.interval) els.interval.value = String(ai.intervalMinutes);
  if (document.activeElement !== els.apiUrl) els.apiUrl.value = ai.baseUrl;
  if (document.activeElement !== els.apiKey) els.apiKey.value = ai.apiKey;
  if (document.activeElement !== els.model) els.model.value = ai.model;
  renderSchedule();
}

/* ------------------------------------------------ 开机自启 */

function syncStartup() {
  els.autostart.checked = Boolean(state.autostart);
}

els.autostart.addEventListener('change', async () => {
  const enabled = els.autostart.checked;
  els.autostart.disabled = true;
  els.autostartHint.textContent = '正在写入系统登录项…';
  try {
    applyState(await window.petApi.setAutostart(enabled));
    els.autostartHint.textContent = enabled
      ? '已开启：下次登录系统时自动启动。'
      : '已关闭：不再随系统自动启动。';
  } catch (error) {
    els.autostart.checked = !enabled;
    els.autostartHint.textContent = `设置失败：${(error && error.message) || error}`;
  } finally {
    els.autostart.disabled = false;
  }
});

/* ------------------------------------------------ 提醒方式：间隔 / 整点 */

function buildHourChips() {
  els.hourGrid.innerHTML = Array.from(
    { length: 24 },
    (_, hour) =>
      `<button class="chip" type="button" data-hour="${hour}">${String(hour).padStart(2, '0')}</button>`
  ).join('');
}

function currentSchedule() {
  const active = els.scheduleModes.querySelector('[data-schedule].is-active');
  return active ? active.dataset.schedule : 'interval';
}

function currentHours() {
  return Array.from(els.hourGrid.querySelectorAll('[data-hour].is-on'))
    .map((chip) => Number(chip.dataset.hour))
    .sort((a, b) => a - b);
}

function renderSchedule() {
  const ai = state.config.ai;
  const mode = ai.schedule === 'hourly' ? 'hourly' : 'interval';
  els.scheduleModes
    .querySelectorAll('[data-schedule]')
    .forEach((chip) => chip.classList.toggle('is-active', chip.dataset.schedule === mode));

  const hours = new Set(ai.hours && ai.hours.length ? ai.hours : []);
  els.hourGrid
    .querySelectorAll('[data-hour]')
    .forEach((chip) => chip.classList.toggle('is-on', hours.has(Number(chip.dataset.hour))));

  els.intervalRow.hidden = mode === 'hourly';
  els.hoursRow.hidden = mode !== 'hourly';
}

/* ------------------------------------------------ 内置形象与历史 */

function activePreset() {
  const media = state.config.media;
  if (media.type !== 'builtin') return null;
  return media.preset === 'vector' ? 'vector' : 'fluffy';
}

function renderPresets() {
  const preset = activePreset();
  els.presetGrid.querySelectorAll('[data-preset]').forEach((card) => {
    card.classList.toggle('is-active', card.dataset.preset === preset);
  });
}

function renderHistory() {
  const items = state.history || [];
  const media = state.config.media;
  els.historyEmpty.hidden = items.length > 0;
  els.historyGrid.innerHTML = items
    .map((item) => {
      const active = media.type !== 'builtin' && media.file === item.file;
      const thumb =
        item.type === 'video'
          ? `<video src="${item.url}" autoplay loop muted playsinline></video>`
          : `<img src="${item.url}" alt="" />`;
      const label = item.type === 'video' ? 'Live 图' : '图片';
      return `<button class="history-item${active ? ' is-active' : ''}" data-file="${item.file}" type="button" title="${item.file}">${thumb}<span>${label}</span></button>`;
    })
    .join('');
}

/* ------------------------------------------------ 形象预览 */

function renderPreview() {
  const media = state.config.media;
  const builtin = media.type === 'builtin' || !state.mediaUrl;

  els.cropFrame.classList.toggle('is-builtin', builtin);
  els.zoom.disabled = builtin;
  els.resetCrop.disabled = builtin;
  els.cropTip.textContent = builtin ? '这是默认的熊猫崽崽，换一张图片试试' : '拖动画面调整位置 · 滚轮缩放';

  if (builtin) {
    if (media.preset === 'vector') {
      els.cropContent.innerHTML = `<div class="builtin">${window.PANDA_SVG}</div>`;
    } else {
      els.cropContent.innerHTML = '<img class="media" src="assets/panda-fluffy.png" alt="桌宠形象预览" />';
    }
  } else if (media.type === 'video') {
    els.cropContent.innerHTML = `<video class="media" src="${state.mediaUrl}" autoplay loop muted playsinline></video>`;
  } else {
    els.cropContent.innerHTML = `<img class="media" src="${state.mediaUrl}" alt="桌宠形象预览" />`;
  }

  mediaDraft = { scale: media.scale, offsetX: media.offsetX, offsetY: media.offsetY };
  els.zoom.value = String(mediaDraft.scale);
  applyCropTransform();
  updateMediaMeta();
}

function applyCropTransform() {
  els.cropContent.style.setProperty('--s', String(mediaDraft.scale));
  els.cropContent.style.setProperty('--ox', String(mediaDraft.offsetX));
  els.cropContent.style.setProperty('--oy', String(mediaDraft.offsetY));
  els.zoom.value = String(mediaDraft.scale);
  els.zoomValue.textContent = `${mediaDraft.scale.toFixed(2)}×`;
}

function clampCrop() {
  const limit = (mediaDraft.scale - 1) / 2;
  mediaDraft.offsetX = clamp(mediaDraft.offsetX, -limit, limit);
  mediaDraft.offsetY = clamp(mediaDraft.offsetY, -limit, limit);
}

function updateMediaMeta() {
  const media = state.config.media;
  if (media.type === 'builtin') {
    const name = media.preset === 'vector' ? '手绘幼崽' : '毛绒崽崽';
    els.mediaMeta.textContent = `当前使用：内置${name} · 画面比例 7 : 6`;
    return;
  }
  const kind = media.type === 'video' ? '动态视频' : '图片 / 动图';
  els.mediaMeta.textContent = `当前使用：${media.file} · ${kind} · 画面比例 7 : 6`;
}

function saveMediaSoon() {
  clearTimeout(mediaSaveTimer);
  mediaSaveTimer = setTimeout(async () => {
    state = await window.petApi.saveSettings({
      media: {
        scale: mediaDraft.scale,
        offsetX: mediaDraft.offsetX,
        offsetY: mediaDraft.offsetY
      }
    });
    updateMediaMeta();
  }, 160);
}

/* ------------------------------------------------ 拖动裁切 */

els.cropFrame.addEventListener('pointerdown', (event) => {
  if (els.cropFrame.classList.contains('is-builtin') || event.button !== 0) return;
  els.cropFrame.setPointerCapture(event.pointerId);
  cropDrag = {
    id: event.pointerId,
    x: event.clientX,
    y: event.clientY,
    offsetX: mediaDraft.offsetX,
    offsetY: mediaDraft.offsetY
  };
  els.cropFrame.classList.add('is-dragging');
});

els.cropFrame.addEventListener('pointermove', (event) => {
  if (!cropDrag || event.pointerId !== cropDrag.id) return;
  const rect = els.cropFrame.getBoundingClientRect();
  const limit = (mediaDraft.scale - 1) / 2;
  mediaDraft.offsetX = clamp(cropDrag.offsetX + (event.clientX - cropDrag.x) / rect.width, -limit, limit);
  mediaDraft.offsetY = clamp(cropDrag.offsetY + (event.clientY - cropDrag.y) / rect.height, -limit, limit);
  applyCropTransform();
});

function endCropDrag() {
  if (!cropDrag) return;
  cropDrag = null;
  els.cropFrame.classList.remove('is-dragging');
  saveMediaSoon();
}

els.cropFrame.addEventListener('pointerup', endCropDrag);
els.cropFrame.addEventListener('pointercancel', endCropDrag);
els.cropFrame.addEventListener('wheel', (event) => {
  if (els.cropFrame.classList.contains('is-builtin')) return;
  event.preventDefault();
  const step = event.deltaY > 0 ? -0.06 : 0.06;
  mediaDraft.scale = clamp(mediaDraft.scale + step, 1, 4);
  clampCrop();
  applyCropTransform();
  saveMediaSoon();
}, { passive: false });

els.zoom.addEventListener('input', () => {
  mediaDraft.scale = clamp(Number(els.zoom.value) || 1, 1, 4);
  clampCrop();
  applyCropTransform();
  saveMediaSoon();
});

els.resetCrop.addEventListener('click', () => {
  mediaDraft = { scale: 1, offsetX: 0, offsetY: 0 };
  applyCropTransform();
  saveMediaSoon();
});

els.pickMedia.addEventListener('click', async () => {
  const next = await window.petApi.pickMedia();
  applyState(next);
});

els.resetMedia.addEventListener('click', async () => {
  const next = await window.petApi.resetMedia();
  applyState(next);
});

els.presetGrid.addEventListener('click', async (event) => {
  const card = event.target.closest('[data-preset]');
  if (!card) return;
  applyState(await window.petApi.setPreset(card.dataset.preset));
});

els.historyGrid.addEventListener('click', async (event) => {
  const item = event.target.closest('[data-file]');
  if (!item) return;
  applyState(await window.petApi.applyHistory(item.dataset.file));
});

els.clearHistory.addEventListener('click', async () => {
  applyState(await window.petApi.clearHistory());
});

/* ------------------------------------------------ 尺寸 */

function commitWidth(raw) {
  const width = clamp(Math.round(Number(raw) || 350), MIN_WIDTH, MAX_WIDTH);
  els.widthInput.value = String(width);
  els.widthRange.value = String(width);
  els.heightInput.value = String(Math.round(width * RATIO));
  clearTimeout(sizeSaveTimer);
  sizeSaveTimer = setTimeout(async () => {
    state = await window.petApi.saveSettings({ window: { width } });
    syncSizeFields();
  }, 140);
}

els.widthInput.addEventListener('change', () => commitWidth(els.widthInput.value));
els.widthInput.addEventListener('keydown', (event) => {
  if (event.key === 'Enter') commitWidth(els.widthInput.value);
});
els.widthRange.addEventListener('input', () => commitWidth(els.widthRange.value));

document.querySelectorAll('.chip[data-width]').forEach((chip) => {
  chip.addEventListener('click', () => commitWidth(chip.dataset.width));
});

/* ------------------------------------------------ 暖心话 */

function saveAiSoon() {
  clearTimeout(aiSaveTimer);
  aiSaveTimer = setTimeout(async () => {
    state = await window.petApi.saveSettings({
      ai: {
        enabled: els.aiEnabled.checked,
        intervalMinutes: clamp(Math.round(Number(els.interval.value) || 30), 1, 240),
        baseUrl: els.apiUrl.value.trim(),
        apiKey: els.apiKey.value.trim(),
        model: els.model.value.trim() || 'gpt-4o-mini',
        schedule: currentSchedule(),
        hours: currentHours()
      }
    });
    syncAiFields();
  }, 420);
}

els.aiEnabled.addEventListener('change', saveAiSoon);
els.interval.addEventListener('change', saveAiSoon);
els.apiUrl.addEventListener('input', saveAiSoon);
els.apiKey.addEventListener('input', saveAiSoon);
els.model.addEventListener('input', saveAiSoon);

els.scheduleModes.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-schedule]');
  if (!chip) return;
  els.scheduleModes
    .querySelectorAll('[data-schedule]')
    .forEach((item) => item.classList.toggle('is-active', item === chip));
  els.intervalRow.hidden = chip.dataset.schedule === 'hourly';
  els.hoursRow.hidden = chip.dataset.schedule !== 'hourly';
  saveAiSoon();
});

els.hourGrid.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-hour]');
  if (!chip) return;
  chip.classList.toggle('is-on');
  // 至少要留一个整点，否则就变成关闭提醒了
  if (!els.hourGrid.querySelector('[data-hour].is-on')) {
    chip.classList.add('is-on');
    return;
  }
  saveAiSoon();
});

document.querySelectorAll('[data-hours]').forEach((button) => {
  button.addEventListener('click', () => {
    const preset = button.dataset.hours;
    els.hourGrid.querySelectorAll('[data-hour]').forEach((chip) => {
      const hour = Number(chip.dataset.hour);
      let on = false;
      if (preset === 'all') on = true;
      else if (preset === '9-18') on = hour >= 9 && hour <= 18;
      chip.classList.toggle('is-on', on);
    });
    if (!els.hourGrid.querySelector('[data-hour].is-on')) {
      const fallback = els.hourGrid.querySelector('[data-hour="9"]');
      if (fallback) fallback.classList.add('is-on');
    }
    saveAiSoon();
  });
});

els.toggleKey.addEventListener('click', () => {
  const visible = els.apiKey.type === 'text';
  els.apiKey.type = visible ? 'password' : 'text';
  els.toggleKey.textContent = visible ? '显示' : '隐藏';
});

els.testAi.addEventListener('click', async () => {
  els.testAi.disabled = true;
  els.testResult.className = 'test-result';
  els.testResult.textContent = '正在请求接口…';
  try {
    const result = await window.petApi.testAi({
      enabled: true,
      baseUrl: els.apiUrl.value.trim(),
      apiKey: els.apiKey.value.trim(),
      model: els.model.value.trim() || 'gpt-4o-mini'
    });
    if (result && result.ok) {
      els.testResult.className = 'test-result ok';
      els.testResult.textContent = `成功：「${result.text}」`;
    } else {
      els.testResult.className = 'test-result err';
      els.testResult.textContent = `失败：${(result && result.error) || '未知错误'}`;
    }
  } finally {
    els.testAi.disabled = false;
  }
});

els.sayNow.addEventListener('click', async () => {
  els.testResult.className = 'test-result';
  els.testResult.textContent = '已经让它说了一句，看看桌面上的熊猫～';
  await window.petApi.askCompliment();
});

/* ------------------------------------------------ 版本更新 */

let updateInfo = null;

/** 下载进度：服务端没给总大小时只显示已下载的体积 */
function showProgress(downloaded, total) {
  els.updateProgress.hidden = false;
  if (total > 0) {
    const percent = clamp(Math.floor((downloaded / total) * 100), 0, 100);
    els.updateProgress.classList.remove('is-unknown');
    els.updateBar.style.width = `${percent}%`;
    els.updatePercent.textContent = `${percent}%`;
  } else {
    els.updateProgress.classList.add('is-unknown');
    els.updateBar.style.width = '100%';
    els.updatePercent.textContent = `${(downloaded / 1024 / 1024).toFixed(1)} MB`;
  }
}

function resetProgress() {
  els.updateProgress.hidden = true;
  els.updateProgress.classList.remove('is-unknown');
  els.updateBar.style.width = '0%';
  els.updatePercent.textContent = '0%';
}

function aboutNavItem() {
  return document.querySelector('.nav-item[data-tab="about"]');
}

function setUpdateStatus(status, info) {
  els.checkUpdate.disabled = status === 'checking';

  if (status === 'checking') {
    els.updateLine.textContent = '正在检查最新版本…';
    els.downloadUpdate.hidden = true;
    resetProgress();
    return;
  }
  if (status === 'error') {
    els.updateLine.textContent = `检查失败：${info}`;
    els.downloadUpdate.hidden = true;
    return;
  }

  updateInfo = info;
  els.checkUpdate.textContent = '重新检查';
  if (info && info.hasUpdate) {
    els.updateLine.textContent = `发现新版本 v${info.latest}（当前 v${info.current}）`;
    els.downloadUpdate.textContent = `下载并安装 v${info.latest}`;
    els.downloadUpdate.hidden = false;
  } else {
    els.updateLine.textContent = `已经是最新版本 v${(state && state.version) || ''}`;
    els.downloadUpdate.hidden = true;
  }

  const nav = aboutNavItem();
  if (nav) nav.classList.toggle('has-update', Boolean(info && info.hasUpdate));
}

async function runUpdateCheck() {
  setUpdateStatus('checking');
  try {
    setUpdateStatus('ok', await window.petApi.checkUpdate());
  } catch (error) {
    setUpdateStatus('error', (error && error.message) || String(error));
  }
}

els.checkUpdate.addEventListener('click', runUpdateCheck);

els.downloadUpdate.addEventListener('click', async () => {
  if (!updateInfo || !updateInfo.hasUpdate) return;
  els.downloadUpdate.disabled = true;
  els.updateLine.textContent = '正在下载新版本，完成后会自动启动安装…';
  showProgress(0, 0);
  try {
    await window.petApi.downloadUpdate(updateInfo.setupUrl || updateInfo.pageUrl);
    els.updateProgress.classList.remove('is-unknown');
    els.updateBar.style.width = '100%';
    els.updatePercent.textContent = '100%';
    els.updateLine.textContent = '安装程序已启动，按提示完成更新即可。';
  } catch (error) {
    resetProgress();
    const reason = (error && (error.message || error)) || '未知错误';
    els.updateLine.textContent = `自动安装失败：${reason}（已为你打开下载页）`;
    window.petApi.openExternal(updateInfo.setupUrl || updateInfo.pageUrl);
  } finally {
    els.downloadUpdate.disabled = false;
  }
});

window.petApi.onUpdateProgress((payload) => {
  if (!payload) return;
  showProgress(Number(payload.downloaded) || 0, Number(payload.total) || 0);
});

/* ------------------------------------------------ 其它 */

els.nav.addEventListener('click', (event) => {
  const button = event.target.closest('.nav-item');
  if (!button) return;
  document.querySelectorAll('.nav-item').forEach((item) => {
    item.classList.toggle('active', item === button);
  });
  document.querySelectorAll('.panel').forEach((panel) => {
    panel.classList.toggle('active', panel.dataset.panel === button.dataset.tab);
  });
});

els.openRepo.addEventListener('click', () => {
  if (state) window.petApi.openExternal(state.repoUrl);
});

window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape') window.close();
});

window.petApi.onState((next) => applyState(next));

(async function start() {
  buildHourChips();
  applyState(await window.petApi.getState());
  runUpdateCheck();
})();