'use strict';

const stage = document.getElementById('stage');
const bubble = document.getElementById('bubble');
const bubbleText = document.getElementById('bubble-text');
const resizeHandle = document.getElementById('resize-handle');

const MIN_WIDTH = 210;
const MAX_WIDTH = 1050;

let state = null;
let bubbleTimer = null;
let goodbyeTimer = null;
let dragging = false;
let dragMoved = false;
let dragOrigin = { x: 0, y: 0 };
let dragFrame = 0;
let resizing = null;
let ignoreMouse = false;

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function canPassthrough() {
  return Boolean(state) && (state.platform === 'win32' || state.platform === 'darwin');
}

/* ---------------------------------------------- 渲染 */

function isPreset(media) {
  return media.type === 'builtin' || !state.mediaUrl;
}

function renderMedia() {
  const media = state.config.media;
  if (isPreset(media)) {
    if (media.preset === 'vector') {
      stage.innerHTML = `<div class="builtin">${window.PANDA_SVG}</div>`;
      stage.classList.add('is-builtin');
    } else {
      stage.innerHTML = '<img class="media" src="assets/panda-fluffy.png" alt="桌宠形象" draggable="false" />';
      stage.classList.remove('is-builtin');
    }
    return;
  }
  stage.classList.remove('is-builtin');
  if (media.type === 'video') {
    stage.innerHTML = `<video class="media" src="${state.mediaUrl}" autoplay loop muted playsinline disablepictureinpicture></video>`;
  } else {
    stage.innerHTML = `<img class="media" src="${state.mediaUrl}" alt="桌宠形象" draggable="false" />`;
  }
}

function applyCrop() {
  const media = state.config.media;
  stage.style.setProperty('--s', String(media.scale || 1));
  stage.style.setProperty('--ox', String(media.offsetX || 0));
  stage.style.setProperty('--oy', String(media.offsetY || 0));
}

function applyState(next) {
  const previous = state;
  state = next;
  const mediaChanged =
    !previous ||
    previous.mediaUrl !== next.mediaUrl ||
    previous.config.media.type !== next.config.media.type ||
    previous.config.media.preset !== next.config.media.preset;
  if (mediaChanged) renderMedia();
  applyCrop();
  if (!next.config.window.clickThrough) {
    setIgnoreMouse(false);
  }
}

/* ---------------------------------------------- 气泡 */

function showBubble() {
  bubble.classList.add('is-visible');
  document.body.classList.add('has-bubble');
  window.petApi.setBubbleVisible(true);
}

function hideBubble() {
  clearTimeout(bubbleTimer);
  bubbleTimer = null;
  bubble.classList.remove('is-visible', 'is-pending');
  document.body.classList.remove('has-bubble');
  window.petApi.setBubbleVisible(false);
}

function showPending() {
  clearTimeout(bubbleTimer);
  bubbleTimer = null;
  bubble.classList.add('is-pending');
  bubbleText.innerHTML = '<span class="dots"><i></i><i></i><i></i></span>';
  showBubble();
}

function showText(text, secondsOverride) {
  const value = String(text || '').trim();
  if (!value) return;
  clearTimeout(bubbleTimer);
  clearTimeout(goodbyeTimer);
  goodbyeTimer = null;
  bubble.classList.remove('is-pending');
  bubbleText.textContent = value;
  showBubble();
  const seconds = secondsOverride || clamp(5 + Array.from(value).length * 0.4, 8, 22);
  bubbleTimer = setTimeout(hideBubble, seconds * 1000);
}

/* ---------------------------------------------- 说再见 */

const GOODBYE_SECONDS = 4;

async function sayGoodbye() {
  hideBubble();
  try {
    const text = await window.petApi.goodbye();
    if (!text) return;
    showText(text, GOODBYE_SECONDS);
    // 说完连熊猫一起收起来，下一次冒泡时间到了再自己回来
    clearTimeout(goodbyeTimer);
    goodbyeTimer = setTimeout(() => {
      goodbyeTimer = null;
      hideBubble();
      window.petApi.hidePet();
    }, GOODBYE_SECONDS * 1000);
  } catch (error) {
    console.warn('[pet] 说再见失败', error);
  }
}

/* ---------------------------------------------- 鼠标穿透 */

function setIgnoreMouse(value) {
  if (!canPassthrough() || ignoreMouse === value) return;
  ignoreMouse = value;
  window.petApi.setIgnoreMouse(value);
}

function isInteractive(x, y) {
  if (bubble.classList.contains('is-visible')) {
    const rect = bubble.getBoundingClientRect();
    if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return true;
  }

  const handleRect = resizeHandle.getBoundingClientRect();
  if (
    x >= handleRect.left - 8 &&
    x <= handleRect.right + 8 &&
    y >= handleRect.top - 8 &&
    y <= handleRect.bottom + 8
  ) {
    return true;
  }

  const rect = stage.getBoundingClientRect();
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height * 0.56;
  const rx = rect.width * 0.44;
  const ry = rect.height * 0.45;
  const nx = (x - cx) / rx;
  const ny = (y - cy) / ry;
  return nx * nx + ny * ny <= 1;
}

function updatePassthrough(x, y) {
  if (!state) return;
  if (!state.config.window.clickThrough) {
    setIgnoreMouse(false);
    return;
  }
  setIgnoreMouse(!isInteractive(x, y));
}

/* ---------------------------------------------- 拖动 / 点击 */

stage.addEventListener('mousedown', (event) => {
  if (event.button !== 0) return;
  event.preventDefault();
  dragging = true;
  dragMoved = false;
  dragOrigin = { x: event.screenX, y: event.screenY };
  document.body.classList.add('is-dragging');
  window.petApi.dragStart();
});

/* ---------------------------------------------- 缩放尺寸 */

resizeHandle.addEventListener('mousedown', (event) => {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  resizing = { startX: event.screenX, startWidth: window.innerWidth, width: window.innerWidth };
  document.body.classList.add('is-resizing');
});

function updateResize(event) {
  const width = clamp(Math.round(resizing.startWidth + (event.screenX - resizing.startX)), MIN_WIDTH, MAX_WIDTH);
  resizing.width = width;
  window.petApi.setPetWidth(width);
}

function finishResize() {
  if (!resizing) return;
  const width = resizing.width;
  resizing = null;
  document.body.classList.remove('is-resizing');
  window.petApi.commitPetWidth(width);
}

function endDrag() {
  if (!dragging) return;
  dragging = false;
  document.body.classList.remove('is-dragging');
  window.petApi.dragEnd();
}

window.addEventListener('mousemove', (event) => {
  if (resizing) {
    updateResize(event);
    return;
  }
  if (dragging) {
    if (!dragMoved) {
      const dx = Math.abs(event.screenX - dragOrigin.x);
      const dy = Math.abs(event.screenY - dragOrigin.y);
      if (dx > 3 || dy > 3) dragMoved = true;
    }
    if (dragMoved && !dragFrame) {
      dragFrame = requestAnimationFrame(() => {
        dragFrame = 0;
        window.petApi.dragMove();
      });
    }
    return;
  }
  updatePassthrough(event.clientX, event.clientY);
});

window.addEventListener('mouseup', () => {
  if (resizing) finishResize();
  if (!dragging) return;
  const moved = dragMoved;
  endDrag();
  // 单击熊猫：收起当前气泡，换成一句带「下次什么时候回来」的告别
  if (!moved) sayGoodbye();
});

window.addEventListener('blur', () => {
  endDrag();
  if (resizing) finishResize();
});

window.addEventListener('contextmenu', (event) => {
  event.preventDefault();
  window.petApi.showContextMenu();
});

document.addEventListener('dragstart', (event) => event.preventDefault());

/* ---------------------------------------------- 启动 */

(async function start() {
  const initial = await window.petApi.getState();
  applyState(initial);

  window.petApi.onState((next) => applyState(next));
  window.petApi.onComplimentPending(() => showPending());
  window.petApi.onCompliment((payload) => showText(payload && payload.text));

  setTimeout(() => {
    if (state && state.config.window.clickThrough) setIgnoreMouse(true);
  }, 500);
})();