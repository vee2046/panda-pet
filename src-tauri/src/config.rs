use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

/// 桌宠窗口固定比例：宽 : 高 = 350 : 300
pub const RATIO: f64 = 300.0 / 350.0;
pub const MIN_WIDTH: u32 = 210;
pub const MAX_WIDTH: u32 = 1050;

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct WindowConfig {
    pub width: u32,
    pub height: u32,
    pub x: Option<i32>,
    pub y: Option<i32>,
    pub click_through: bool,
    pub always_on_top: bool,
}

impl Default for WindowConfig {
    fn default() -> Self {
        Self {
            width: 350,
            height: 300,
            x: None,
            y: None,
            click_through: true,
            always_on_top: true,
        }
    }
}

/// 形象历史里保留的条数上限
pub const MAX_HISTORY: usize = 8;

/// 内置形象预设：fluffy（毛绒写真动画）/ vector（手绘熊猫）
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct HistoryItem {
    pub file: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub scale: f64,
    pub offset_x: f64,
    pub offset_y: f64,
    pub added_at: u64,
}

impl Default for HistoryItem {
    fn default() -> Self {
        Self {
            file: String::new(),
            kind: "image".into(),
            scale: 1.0,
            offset_x: 0.0,
            offset_y: 0.0,
            added_at: 0,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct MediaConfig {
    /// builtin / image / video
    #[serde(rename = "type")]
    pub kind: String,
    /// 内置形象的样式：fluffy / vector
    pub preset: String,
    pub file: Option<String>,
    pub scale: f64,
    pub offset_x: f64,
    pub offset_y: f64,
    /// 用过的自定义形象，最近使用排在最前
    pub history: Vec<HistoryItem>,
}

impl Default for MediaConfig {
    fn default() -> Self {
        Self {
            kind: "builtin".into(),
            preset: "fluffy".into(),
            file: None,
            scale: 1.0,
            offset_x: 0.0,
            offset_y: 0.0,
            history: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct AiConfig {
    pub enabled: bool,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
    pub interval_minutes: u32,
    pub initial_delay_seconds: u32,
    /// 提醒方式：interval（按间隔分钟）/ hourly（按整点）
    pub schedule: String,
    /// 整点提醒选中的小时（0-23），schedule = hourly 时生效
    pub hours: Vec<u32>,
}

pub fn default_hours() -> Vec<u32> {
    (9..=18).collect()
}

impl Default for AiConfig {
    fn default() -> Self {
        Self {
            enabled: true,
            base_url: "https://api.openai.com/v1".into(),
            api_key: String::new(),
            model: "gpt-4o-mini".into(),
            interval_minutes: 30,
            initial_delay_seconds: 25,
            schedule: "interval".into(),
            hours: default_hours(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct BubbleConfig {
    pub duration_seconds: f64,
}

impl Default for BubbleConfig {
    fn default() -> Self {
        Self {
            duration_seconds: 14.0,
        }
    }
}

/// 启动相关设置
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(default, rename_all = "camelCase")]
pub struct StartupConfig {
    pub autostart: bool,
}

impl Default for StartupConfig {
    fn default() -> Self {
        Self { autostart: false }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(default, rename_all = "camelCase")]
pub struct Config {
    pub window: WindowConfig,
    pub media: MediaConfig,
    pub ai: AiConfig,
    pub bubble: BubbleConfig,
    pub startup: StartupConfig,
}

impl Config {
    /// 把外部写入的配置收敛到合法范围，避免出现 0 尺寸或越界取景。
    pub fn normalize(&mut self) {
        self.window.width = self.window.width.clamp(MIN_WIDTH, MAX_WIDTH);
        self.window.height = (self.window.width as f64 * RATIO).round() as u32;
        self.window.x = self.window.x.filter(|v| v.abs() < 100_000);
        self.window.y = self.window.y.filter(|v| v.abs() < 100_000);

        if !matches!(self.media.kind.as_str(), "builtin" | "image" | "video") {
            self.media.kind = "builtin".into();
        }
        if self.media.kind != "builtin" && self.media.file.is_none() {
            self.media.kind = "builtin".into();
        }
        if !matches!(self.media.preset.as_str(), "fluffy" | "vector") {
            self.media.preset = "fluffy".into();
        }
        self.media.scale = self.media.scale.clamp(1.0, 4.0);
        let limit = (self.media.scale - 1.0) / 2.0;
        self.media.offset_x = self.media.offset_x.clamp(-limit, limit);
        self.media.offset_y = self.media.offset_y.clamp(-limit, limit);

        // 历史记录：去掉无效项与重复项，并把每项的取景收敛到合法范围
        let mut seen = std::collections::HashSet::new();
        self.media.history.retain_mut(|item| {
            if item.file.is_empty() || !matches!(item.kind.as_str(), "image" | "video") {
                return false;
            }
            if !seen.insert(item.file.clone()) {
                return false;
            }
            item.scale = item.scale.clamp(1.0, 4.0);
            let limit = (item.scale - 1.0) / 2.0;
            item.offset_x = item.offset_x.clamp(-limit, limit);
            item.offset_y = item.offset_y.clamp(-limit, limit);
            true
        });
        self.media.history.truncate(MAX_HISTORY);

        self.ai.base_url = self.ai.base_url.trim().to_string();
        self.ai.api_key = self.ai.api_key.trim().to_string();
        if self.ai.model.trim().is_empty() {
            self.ai.model = "gpt-4o-mini".into();
        }
        self.ai.interval_minutes = self.ai.interval_minutes.clamp(1, 240);
        self.ai.initial_delay_seconds = self.ai.initial_delay_seconds.clamp(0, 600);
        if !matches!(self.ai.schedule.as_str(), "interval" | "hourly") {
            self.ai.schedule = "interval".into();
        }
        self.ai.hours.retain(|hour| *hour < 24);
        self.ai.hours.sort_unstable();
        self.ai.hours.dedup();
        if self.ai.hours.is_empty() {
            self.ai.hours = default_hours();
        }

        self.bubble.duration_seconds = self.bubble.duration_seconds.clamp(5.0, 60.0);
    }

    /// 自定义形象文件的绝对路径（内置熊猫为 None）。
    pub fn media_path(&self, media_dir: &Path) -> Option<String> {
        let file = self.media.file.as_ref()?;
        if self.media.kind == "builtin" {
            return None;
        }
        let path = media_dir.join(file);
        if path.is_file() {
            Some(path.to_string_lossy().into_owned())
        } else {
            None
        }
    }
}

/// 历史记录里给前端的视图：带上可直接展示的绝对路径
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryView {
    pub file: String,
    #[serde(rename = "type")]
    pub kind: String,
    pub path: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AppState {
    pub config: Config,
    pub version: String,
    pub platform: String,
    pub repo_url: String,
    pub data_dir: String,
    pub media_path: Option<String>,
    pub history: Vec<HistoryView>,
    /// 开机自启的实际状态（以系统为准）
    pub autostart: bool,
}

/// 把 patch 深度合并进 base（对象递归合并，其余直接覆盖）。
pub fn merge_values(base: &mut Value, patch: Value) {
    match (base, patch) {
        (Value::Object(base_map), Value::Object(patch_map)) => {
            for (key, value) in patch_map {
                match base_map.get_mut(&key) {
                    Some(existing) => merge_values(existing, value),
                    None => {
                        base_map.insert(key, value);
                    }
                }
            }
        }
        (base_value, patch_value) => *base_value = patch_value,
    }
}

pub struct Store {
    path: PathBuf,
    pub data_dir: PathBuf,
    pub media_dir: PathBuf,
    config: Mutex<Config>,
}

impl Store {
    pub fn load(data_dir: PathBuf) -> Self {
        let path = data_dir.join("config.json");
        let media_dir = data_dir.join("media");
        let _ = fs::create_dir_all(&media_dir);

        let mut config = Config::default();
        if let Ok(text) = fs::read_to_string(&path) {
            if let Ok(value) = serde_json::from_str::<Value>(&text) {
                if let Ok(mut base) = serde_json::to_value(&config) {
                    merge_values(&mut base, value);
                    if let Ok(parsed) = serde_json::from_value::<Config>(base) {
                        config = parsed;
                    }
                }
            }
        }
        config.normalize();

        let store = Self {
            path,
            data_dir,
            media_dir,
            config: Mutex::new(config),
        };
        store.persist(&store.get());
        store
    }

    pub fn get(&self) -> Config {
        self.config
            .lock()
            .map(|guard| guard.clone())
            .unwrap_or_default()
    }

    pub fn patch(&self, patch: Value) -> Config {
        let mut guard = match self.config.lock() {
            Ok(guard) => guard,
            Err(poisoned) => poisoned.into_inner(),
        };
        let mut base = serde_json::to_value(&*guard).unwrap_or(Value::Null);
        merge_values(&mut base, patch);
        let mut next: Config = serde_json::from_value(base).unwrap_or_else(|_| guard.clone());
        next.normalize();
        *guard = next.clone();
        drop(guard);
        self.persist(&next);
        next
    }

    fn persist(&self, config: &Config) {
        if let Ok(text) = serde_json::to_string_pretty(config) {
            let _ = fs::write(&self.path, text);
        }
    }
}