'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { app } = require('electron');

const RATIO = 300 / 350;
const MIN_WIDTH = 210;
const MAX_WIDTH = 1050;

const DEFAULT_CONFIG = {
  window: {
    width: 350,
    height: 300,
    x: null,
    y: null,
    clickThrough: true,
    alwaysOnTop: true
  },
  media: {
    type: 'builtin', // builtin | image | video
    file: null,
    scale: 1,
    offsetX: 0,
    offsetY: 0
  },
  ai: {
    enabled: true,
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o-mini',
    intervalMinutes: 30,
    initialDelaySeconds: 25
  },
  bubble: {
    durationSeconds: 14
  }
};

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function deepMerge(base, patch) {
  if (!isPlainObject(base) || !isPlainObject(patch)) return patch;
  const out = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    out[key] = key in base ? deepMerge(base[key], value) : value;
  }
  return out;
}

function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

function normalize(config) {
  const next = deepMerge(DEFAULT_CONFIG, config || {});
  const width = clamp(Math.round(Number(next.window.width) || 350), MIN_WIDTH, MAX_WIDTH);
  next.window.width = width;
  next.window.height = Math.round(width * RATIO);
  next.window.clickThrough = Boolean(next.window.clickThrough);
  next.window.alwaysOnTop = Boolean(next.window.alwaysOnTop);

  const media = next.media;
  if (!['builtin', 'image', 'video'].includes(media.type)) media.type = 'builtin';
  if (media.type !== 'builtin' && !media.file) media.type = 'builtin';
  media.scale = clamp(Number(media.scale) || 1, 1, 4);
  const limit = (media.scale - 1) / 2;
  media.offsetX = clamp(Number(media.offsetX) || 0, -limit, limit);
  media.offsetY = clamp(Number(media.offsetY) || 0, -limit, limit);

  const ai = next.ai;
  ai.enabled = Boolean(ai.enabled);
  ai.baseUrl = String(ai.baseUrl || '').trim();
  ai.apiKey = String(ai.apiKey || '').trim();
  ai.model = String(ai.model || 'gpt-4o-mini').trim();
  ai.intervalMinutes = clamp(Math.round(Number(ai.intervalMinutes) || 30), 1, 240);
  ai.initialDelaySeconds = clamp(Math.round(Number(ai.initialDelaySeconds) || 25), 0, 600);

  next.bubble.durationSeconds = clamp(Number(next.bubble.durationSeconds) || 14, 5, 60);
  return next;
}

class Store {
  constructor() {
    this.file = path.join(app.getPath('userData'), 'config.json');
    this.data = normalize(this.read());
  }

  read() {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return {};
    }
  }

  write() {
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2), 'utf8');
    } catch (error) {
      console.error('[store] 写入配置失败:', error.message);
    }
  }

  get() {
    return this.data;
  }

  save(patch) {
    this.data = normalize(deepMerge(this.data, patch || {}));
    this.write();
    return this.data;
  }
}

module.exports = { Store, DEFAULT_CONFIG, RATIO, MIN_WIDTH, MAX_WIDTH };