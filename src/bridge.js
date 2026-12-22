'use strict';

/**
 * 把 Rust 侧的命令适配成原来 Electron preload 暴露的 window.petApi，
 * 这样 pet.js / settings.js 不需要改写。
 */
(function () {
  const tauri = window.__TAURI__;
  if (!tauri || !tauri.core) {
    console.error('[bridge] 没有检测到 Tauri 注入环境');
    return;
  }

  const { invoke, convertFileSrc } = tauri.core;
  const { listen } = tauri.event;

  // Rust 返回 mediaPath（绝对路径），前端统一使用 mediaUrl（asset 协议地址）
  function adaptState(state) {
    if (!state) return state;
    const next = Object.assign({}, state);
    next.mediaUrl = state.mediaPath ? convertFileSrc(state.mediaPath) : null;
    next.history = (state.history || []).map((item) => Object.assign({}, item, {
      url: convertFileSrc(item.path)
    }));
    return next;
  }

  // adapt = false 时原样透传 payload（例如下载进度这类非 AppState 的事件）
  function subscribe(name, callback, adapt = true) {
    let unlisten = null;
    let stopped = false;
    listen(name, (event) => callback(adapt ? adaptState(event.payload) : event.payload)).then((fn) => {
      if (stopped) fn();
      else unlisten = fn;
    });
    return () => {
      stopped = true;
      if (unlisten) unlisten();
    };
  }

  window.petApi = {
    getState: async () => adaptState(await invoke('get_state')),
    onState: (callback) => subscribe('state:update', callback),
    onUpdateProgress: (callback) => subscribe('update:progress', (payload) => callback(payload), false),
    onCompliment: (callback) => subscribe('pet:compliment', (payload) => callback(payload)),
    onComplimentPending: (callback) =>
      subscribe('pet:compliment-pending', () => callback()),

    saveSettings: async (patch) => adaptState(await invoke('save_settings', { patch })),
    openSettings: () => invoke('open_settings'),
    pickMedia: async () => adaptState(await invoke('pick_media')),
    resetMedia: async () => adaptState(await invoke('reset_media')),
    setPreset: async (preset) => adaptState(await invoke('set_preset', { preset })),
    applyHistory: async (file) => adaptState(await invoke('apply_history', { file })),
    clearHistory: async () => adaptState(await invoke('clear_history')),
    setAutostart: async (enabled) => adaptState(await invoke('set_autostart', { enabled })),
    testAi: (draft) => invoke('test_ai', { draft }),
    askCompliment: () => invoke('ask_compliment'),
    goodbye: () => invoke('goodbye'),
    hidePet: () => invoke('hide_pet'),
    openExternal: (url) => invoke('open_external', { url }),
    checkUpdate: () => invoke('check_update'),
    downloadUpdate: (url) => invoke('download_update', { url }),

    setPetWidth: (width) => invoke('set_pet_width', { width }),
    commitPetWidth: (width) => invoke('commit_pet_width', { width }),
    dragStart: () => invoke('drag_start'),
    dragMove: () => invoke('drag_move'),
    dragEnd: () => invoke('drag_end'),
    setBubbleVisible: (visible) => invoke('set_bubble_visible', { visible }),
    // 鼠标穿透由 Rust 侧轮询光标决定，这里保持空实现以复用原有前端逻辑
    setIgnoreMouse: () => {},
    showContextMenu: () => invoke('show_context_menu'),
    quit: () => invoke('quit_app')
  };
})();