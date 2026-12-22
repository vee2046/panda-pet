#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod ai;
mod config;
mod update;

use config::{
    merge_values, AiConfig, AppState, Config, HistoryItem, HistoryView, Store, MAX_HISTORY,
    MAX_WIDTH, MIN_WIDTH, RATIO,
};
use serde_json::{json, Value};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, TrayIconBuilder, TrayIconEvent};
use tauri::{
    AppHandle, Emitter, LogicalSize, Manager, PhysicalPosition, WebviewUrl, WebviewWindowBuilder,
};
use tauri_plugin_autostart::ManagerExt;
use tauri_plugin_dialog::{DialogExt, MessageDialogButtons, MessageDialogKind};

const REPO_URL: &str = "https://github.com/vee2046/panda-pet";

const IMAGE_EXT: [&str; 8] = ["png", "jpg", "jpeg", "gif", "webp", "avif", "bmp", "svg"];
const VIDEO_EXT: [&str; 5] = ["mp4", "webm", "mov", "m4v", "ogv"];
const MAX_MEDIA_BYTES: u64 = 150 * 1024 * 1024;

#[derive(Clone, Copy)]
struct DragSession {
    cursor: PhysicalPosition<f64>,
    pos: PhysicalPosition<i32>,
}

struct AppShared {
    store: Store,
    recent: Mutex<Vec<String>>,
    speaking: AtomicBool,
    greeted: AtomicBool,
    dragging: Mutex<Option<DragSession>>,
    tasks: Mutex<Vec<tauri::async_runtime::JoinHandle<()>>>,
    bubble_visible: AtomicBool,
}

/* -------------------------------------------------- 状态 */

fn build_state(app: &AppHandle) -> AppState {
    let shared = app.state::<AppShared>();
    let config = shared.store.get();
    let platform = match std::env::consts::OS {
        "windows" => "win32",
        "macos" => "darwin",
        other => other,
    };
    // 历史记录里只保留文件仍然存在的条目
    let history = config
        .media
        .history
        .iter()
        .filter_map(|item| {
            let path = shared.store.media_dir.join(&item.file);
            path.is_file().then(|| HistoryView {
                file: item.file.clone(),
                kind: item.kind.clone(),
                path: path.to_string_lossy().into_owned(),
            })
        })
        .collect();
    AppState {
        version: app.package_info().version.to_string(),
        platform: platform.to_string(),
        repo_url: REPO_URL.to_string(),
        data_dir: shared.store.data_dir.to_string_lossy().into_owned(),
        media_path: config.media_path(&shared.store.media_dir),
        config,
        history,
        autostart: app.autolaunch().is_enabled().unwrap_or(false),
    }
}

fn broadcast(app: &AppHandle) {
    let _ = app.emit("state:update", build_state(app));
}

fn save_patch(app: &AppHandle, patch: Value) -> AppState {
    let (previous, next) = {
        let shared = app.state::<AppShared>();
        let previous = shared.store.get();
        let next = shared.store.patch(patch);
        (previous, next)
    };
    apply_side_effects(app, &previous, &next);
    broadcast(app);
    build_state(app)
}

/* -------------------------------------------------- 窗口 */

fn apply_pet_size(app: &AppHandle, width: u32, save: bool) -> u32 {
    let width = width.clamp(MIN_WIDTH, MAX_WIDTH);
    let height = (width as f64 * RATIO).round() as u32;
    if let Some(win) = app.get_webview_window("pet") {
        let _ = win.set_size(LogicalSize::new(width as f64, height as f64));
    }
    if save {
        save_patch(app, json!({ "window": { "width": width, "height": height } }));
    }
    width
}

fn place_pet_window(app: &AppHandle, config: &Config) {
    let Some(win) = app.get_webview_window("pet") else {
        return;
    };
    let width = config.window.width;
    let height = config.window.height;
    let scale = win.scale_factor().unwrap_or(1.0);
    let physical_width = (width as f64 * scale).round() as i32;
    let physical_height = (height as f64 * scale).round() as i32;

    if let (Some(x), Some(y)) = (config.window.x, config.window.y) {
        let visible = win
            .available_monitors()
            .unwrap_or_default()
            .iter()
            .any(|monitor| {
                let position = monitor.position();
                let size = monitor.size();
                x + physical_width > position.x + 30
                    && x < position.x + size.width as i32 - 30
                    && y + physical_height > position.y + 30
                    && y < position.y + size.height as i32 - 30
            });
        if visible {
            let _ = win.set_position(PhysicalPosition::new(x, y));
            return;
        }
    }

    if let Ok(Some(monitor)) = win.primary_monitor() {
        let position = monitor.position();
        let size = monitor.size();
        let x = position.x + size.width as i32 - physical_width - (48.0 * scale) as i32;
        let y = position.y + size.height as i32 - physical_height - (56.0 * scale) as i32;
        let _ = win.set_position(PhysicalPosition::new(x, y));
        save_patch(
            app,
            json!({ "window": { "x": x, "y": y } }),
        );
    }
}

fn show_settings(app: &AppHandle) {
    if let Some(win) = app.get_webview_window("settings") {
        let _ = win.show();
        let _ = win.set_focus();
        return;
    }
    match WebviewWindowBuilder::new(app, "settings", WebviewUrl::App("settings.html".into()))
        .title("熊猫崽崽 · 设置")
        .inner_size(920.0, 712.0)
        .min_inner_size(860.0, 620.0)
        .center()
        .build()
    {
        Ok(win) => {
            // 托盘常驻应用的窗口默认不会抢焦点，这里主动激活一次
            #[cfg(target_os = "macos")]
            let _ = app.show();
            let _ = win.set_focus();
        }
        Err(error) => eprintln!("[settings] 打开设置窗口失败：{error}"),
    }
}

fn apply_side_effects(app: &AppHandle, previous: &Config, next: &Config) {
    if let Some(win) = app.get_webview_window("pet") {
        if previous.window.width != next.window.width {
            apply_pet_size(app, next.window.width, false);
        }
        let _ = win.set_always_on_top(next.window.always_on_top);
        if !next.window.click_through {
            let _ = win.set_ignore_cursor_events(false);
        }
    }
    if previous.ai.enabled != next.ai.enabled
        || previous.ai.interval_minutes != next.ai.interval_minutes
        || previous.ai.schedule != next.ai.schedule
        || previous.ai.hours != next.ai.hours
    {
        restart_scheduler(app);
    }
    refresh_tray(app);
}

/* -------------------------------------------------- 暖心话 */

fn remember(app: &AppHandle, text: &str) {
    if let Ok(mut recent) = app.state::<AppShared>().recent.lock() {
        recent.insert(0, text.to_string());
        recent.truncate(6);
    }
}

async fn speak(app: AppHandle) {
    if app.state::<AppShared>().speaking.swap(true, Ordering::SeqCst) {
        return;
    }
    let result = do_speak(&app).await;
    app.state::<AppShared>()
        .speaking
        .store(false, Ordering::SeqCst);
    if let Err(error) = result {
        eprintln!("[pet] 说一句失败：{error}");
    }
}

async fn do_speak(app: &AppHandle) -> Result<(), String> {
    let config = app.state::<AppShared>().store.get();

    if let Some(win) = app.get_webview_window("pet") {
        if !win.is_visible().unwrap_or(true) {
            let _ = win.show();
        }
        app.state::<AppShared>()
            .bubble_visible
            .store(true, Ordering::Relaxed);
        let _ = win.emit("pet:compliment-pending", ());
    }

    let recent = app
        .state::<AppShared>()
        .recent
        .lock()
        .map(|guard| guard.clone())
        .unwrap_or_default();
    let can_use_ai = config.ai.enabled
        && !config.ai.base_url.trim().is_empty()
        && (!config.ai.api_key.trim().is_empty() || ai::is_local(&config.ai.base_url));

    let text = if can_use_ai {
        match ai::generate(&config.ai, &recent).await {
            Ok(text) => text,
            Err(error) => {
                eprintln!("[ai] 生成失败，改用内置文案：{error}");
                ai::pick_fallback(&recent)
            }
        }
    } else {
        ai::pick_fallback(&recent)
    };

    remember(app, &text);
    if let Some(win) = app.get_webview_window("pet") {
        let _ = win.emit("pet:compliment", json!({ "text": text }));
    }

    // 气泡不再自动消失：留着直到用户点熊猫道别、隐藏桌宠，或下一句替换掉
    Ok(())
}

/// 距离下一个「选中的整点」还有多少秒；只在整点触发，跨天也能算对。
fn seconds_from_now_to_slot(hours: &[u32], now: chrono::DateTime<chrono::Local>) -> Option<u64> {
    use chrono::{Duration as ChronoDuration, Timelike};
    if hours.is_empty() {
        return None;
    }
    let mut cursor = now
        .with_minute(0)?
        .with_second(0)?
        .with_nanosecond(0)?
        + ChronoDuration::hours(1);
    for _ in 0..25 {
        if hours.contains(&cursor.hour()) {
            return Some((cursor - now).num_seconds().max(1) as u64);
        }
        cursor += ChronoDuration::hours(1);
    }
    None
}

fn seconds_until_next_slot(hours: &[u32]) -> u64 {
    seconds_from_now_to_slot(hours, chrono::Local::now()).unwrap_or(3600)
}

/// 下一次冒泡的可读时间：整点模式给「16点」，间隔模式给「16:30」。
fn next_appearance_label(
    config: &Config,
    now: chrono::DateTime<chrono::Local>,
) -> Option<String> {
    use chrono::{Duration as ChronoDuration, Timelike};
    if !config.ai.enabled {
        return None;
    }
    if config.ai.schedule == "hourly" {
        let seconds = seconds_from_now_to_slot(&config.ai.hours, now)?;
        let at = now + ChronoDuration::seconds(seconds as i64);
        Some(format!("{}点", at.hour()))
    } else {
        let at = now + ChronoDuration::minutes(config.ai.interval_minutes.max(1) as i64);
        Some(format!("{:02}:{:02}", at.hour(), at.minute()))
    }
}

/// 距离下一次冒泡还有多少分钟（向上取整，至少 1 分钟）。
fn minutes_until_next(config: &Config, now: chrono::DateTime<chrono::Local>) -> Option<u64> {
    if !config.ai.enabled {
        return None;
    }
    let seconds = if config.ai.schedule == "hourly" {
        seconds_from_now_to_slot(&config.ai.hours, now)?
    } else {
        config.ai.interval_minutes.max(1) as u64 * 60
    };
    Some(((seconds + 59) / 60).max(1))
}

/// 单击熊猫时的告别语：按距离下次出现的时长挑不同话术。
fn goodbye_text(config: &Config, now: chrono::DateTime<chrono::Local>) -> String {
    let Some(minutes) = minutes_until_next(config, now) else {
        return "那我去睡觉啦，想我了就在托盘里叫我。".to_string();
    };

    // 5 分钟以内不提时间；1 小时以内报分钟；更久才报整点 / 具体时刻
    let templates: &[&str] = if minutes <= 5 {
        &[
            "我很快就回来，就一小会儿。",
            "你先忙，我溜达一圈马上回来。",
            "马上就好，等我一下下。",
        ]
    } else if minutes <= 60 {
        &[
            "我{t}分钟后就回来。",
            "你先忙，{t}分钟后我再来。",
            "{t}分钟后见，别太累。",
        ]
    } else {
        &[
            "你先忙着吧，{t}我再回来。",
            "好，那我去啃会儿竹子，{t}回来找你。",
            "不打扰你啦，{t}我准时冒头。",
            "那我先躲一会儿，{t}见。",
        ]
    };

    let value = if minutes > 60 {
        next_appearance_label(config, now).unwrap_or_else(|| format!("{minutes}分钟后"))
    } else {
        minutes.to_string()
    };

    let seed = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.subsec_nanos() as usize)
        .unwrap_or(0);
    templates[seed % templates.len()].replace("{t}", &value)
}

fn restart_scheduler(app: &AppHandle) {
    let shared = app.state::<AppShared>();
    let Ok(mut tasks) = shared.tasks.lock() else {
        return;
    };
    for task in tasks.drain(..) {
        task.abort();
    }

    let config = shared.store.get();
    if !config.ai.enabled {
        return;
    }

    let interval_seconds = config.ai.interval_minutes.max(1) as u64 * 60;
    let hourly = config.ai.schedule == "hourly";
    let hours = config.ai.hours.clone();
    let interval_app = app.clone();
    tasks.push(tauri::async_runtime::spawn(async move {
        loop {
            let seconds = if hourly {
                seconds_until_next_slot(&hours)
            } else {
                interval_seconds
            };
            tokio::time::sleep(Duration::from_secs(seconds)).await;
            speak(interval_app.clone()).await;
        }
    }));

    if !shared.greeted.load(Ordering::Relaxed) {
        let delay_seconds = config.ai.initial_delay_seconds as u64;
        let initial_app = app.clone();
        tasks.push(tauri::async_runtime::spawn(async move {
            if delay_seconds > 0 {
                tokio::time::sleep(Duration::from_secs(delay_seconds)).await;
            }
            initial_app
                .state::<AppShared>()
                .greeted
                .store(true, Ordering::Relaxed);
            speak(initial_app.clone()).await;
        }));
    }
}

/* -------------------------------------------------- 穿透：轮询光标 */

fn hit_test(app: &AppHandle, x: f64, y: f64, width: f64, height: f64) -> bool {
    // 右下角缩放把手
    if x >= width - 26.0 && y >= height - 26.0 {
        return true;
    }
    // 熊猫身体近似椭圆
    let cx = width / 2.0;
    let cy = height * 0.56;
    let rx = width * 0.44;
    let ry = height * 0.45;
    let nx = (x - cx) / rx;
    let ny = (y - cy) / ry;
    if nx * nx + ny * ny <= 1.0 {
        return true;
    }
    // 气泡可见时，头顶区域也允许点击（气泡浮在熊猫头顶）
    if app
        .state::<AppShared>()
        .bubble_visible
        .load(Ordering::Relaxed)
    {
        if x >= width * 0.05 && x <= width * 0.95 && y <= height * 0.38 {
            return true;
        }
    }
    false
}

fn start_cursor_poller(app: AppHandle) {
    std::thread::spawn(move || {
        let mut last: Option<bool> = None;
        loop {
            std::thread::sleep(Duration::from_millis(60));
            let Some(win) = app.get_webview_window("pet") else {
                continue;
            };

            let dragging = app
                .state::<AppShared>()
                .dragging
                .lock()
                .map(|session| session.is_some())
                .unwrap_or(false);
            if dragging {
                continue;
            }

            let click_through = app.state::<AppShared>().store.get().window.click_through;
            let ignore = if !click_through {
                false
            } else {
                match (app.cursor_position(), win.outer_position(), win.outer_size()) {
                    (Ok(cursor), Ok(position), Ok(size)) => {
                        let x = cursor.x - position.x as f64;
                        let y = cursor.y - position.y as f64;
                        let width = size.width as f64;
                        let height = size.height as f64;
                        if x < 0.0 || y < 0.0 || x > width || y > height {
                            true
                        } else {
                            !hit_test(&app, x, y, width, height)
                        }
                    }
                    _ => true,
                }
            };

            if last != Some(ignore) {
                let _ = win.set_ignore_cursor_events(ignore);
                last = Some(ignore);
            }
        }
    });
}

/* -------------------------------------------------- 托盘 / 菜单 */

fn build_menu(app: &AppHandle) -> tauri::Result<Menu<tauri::Wry>> {
    let config = app.state::<AppShared>().store.get();
    let visible = app
        .get_webview_window("pet")
        .and_then(|win| win.is_visible().ok())
        .unwrap_or(false);

    let say = MenuItem::with_id(app, "say", "🐼 说句暖心话", true, None::<&str>)?;
    let separator_one = PredefinedMenuItem::separator(app)?;
    let settings = MenuItem::with_id(app, "settings", "设置…", true, None::<&str>)?;
    let toggle = MenuItem::with_id(
        app,
        "toggle",
        if visible { "隐藏桌宠" } else { "显示桌宠" },
        true,
        None::<&str>,
    )?;
    let passthrough = CheckMenuItem::with_id(
        app,
        "passthrough",
        "鼠标穿透空白区域",
        true,
        config.window.click_through,
        None::<&str>,
    )?;
    let ontop = CheckMenuItem::with_id(
        app,
        "ontop",
        "总在最前",
        true,
        config.window.always_on_top,
        None::<&str>,
    )?;
    let separator_two = PredefinedMenuItem::separator(app)?;
    let check_update = MenuItem::with_id(app, "check-update", "检查更新…", true, None::<&str>)?;
    let about = MenuItem::with_id(app, "about", "关于熊猫崽崽", true, None::<&str>)?;
    let quit = MenuItem::with_id(app, "quit", "退出", true, None::<&str>)?;

    Menu::with_items(
        app,
        &[
            &say,
            &separator_one,
            &settings,
            &toggle,
            &passthrough,
            &ontop,
            &separator_two,
            &check_update,
            &about,
            &quit,
        ],
    )
}

fn refresh_tray(app: &AppHandle) {
    if let Some(tray) = app.tray_by_id("main") {
        if let Ok(menu) = build_menu(app) {
            let _ = tray.set_menu(Some(menu));
        }
    }
}

fn create_tray(app: &AppHandle) -> tauri::Result<()> {
    let menu = build_menu(app)?;
    let mut builder = TrayIconBuilder::with_id("main")
        .tooltip("熊猫崽崽 · PandaPet")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, event| handle_menu(app, event.id().as_ref()))
        .on_tray_icon_event(|tray, event| {
            if let TrayIconEvent::DoubleClick {
                button: MouseButton::Left,
                ..
            } = event
            {
                let app = tray.app_handle();
                if let Some(win) = app.get_webview_window("pet") {
                    if win.is_visible().unwrap_or(false) {
                        let _ = win.hide();
                    } else {
                        let _ = win.show();
                    }
                }
                refresh_tray(app);
            }
        });

    if let Some(icon) = app.default_window_icon() {
        builder = builder.icon(icon.clone());
    }
    builder.build(app)?;
    Ok(())
}

fn show_about(app: &AppHandle) {
    let version = app.package_info().version.to_string();
    let text = format!(
        "熊猫崽崽 PandaPet v{version}\n\n一只会用 AI 说暖心话的大熊猫幼崽桌宠。\n\n左键拖动：移动位置\n单击熊猫：让它说一句\n右键 / 托盘：打开菜单与设置\n\n{REPO_URL}"
    );
    app.dialog()
        .message(text)
        .title("关于 熊猫崽崽")
        .buttons(MessageDialogButtons::OkCancelCustom(
            "打开项目主页".into(),
            "好".into(),
        ))
        .show(move |open_repo| {
            if open_repo {
                let _ = open::that(REPO_URL);
            }
        });
}

fn show_update_dialog(app: &AppHandle) {
    let app = app.clone();
    tauri::async_runtime::spawn(async move {
        let current = app.package_info().version.to_string();
        match update::check(&current).await {
            Ok(info) if info.has_update => {
                let message = format!(
                    "发现新版本 v{}\n\n当前版本 v{}\n\n{}",
                    info.latest, info.current, info.notes
                );
                let setup_url = info.setup_url.clone();
                let page_url = info.page_url.clone();
                let handle = app.clone();
                app.dialog()
                    .message(message)
                    .title("发现新版本")
                    .buttons(MessageDialogButtons::OkCancelCustom(
                        "下载并安装".into(),
                        "稍后".into(),
                    ))
                    .show(move |confirmed| {
                        if !confirmed {
                            return;
                        }
                        match setup_url.clone() {
                            Some(url) => {
                                let progress = handle.clone();
                                tauri::async_runtime::spawn(async move {
                                    let emit = move |downloaded: u64, total: u64| {
                                        let _ = progress.emit(
                                            "update:progress",
                                            json!({ "downloaded": downloaded, "total": total }),
                                        );
                                    };
                                    match update::download_and_install(&url, emit).await {
                                        Ok(_) => handle.exit(0),
                                        Err(error) => {
                                            let _ = open::that(page_url.clone());
                                            handle
                                                .dialog()
                                                .message(format!(
                                                    "自动安装失败：{error}\n\n已为你打开下载页面，可手动下载安装。"
                                                ))
                                                .title("检查更新")
                                                .show(|_| {});
                                        }
                                    }
                                });
                            }
                            None => {
                                let _ = open::that(page_url.clone());
                            }
                        }
                    });
            }
            Ok(info) => {
                app.dialog()
                    .message(format!("已经是最新版本 v{}", info.current))
                    .title("检查更新")
                    .show(|_| {});
            }
            Err(error) => {
                app.dialog()
                    .message(format!("检查更新失败：{error}"))
                    .title("检查更新")
                    .show(|_| {});
            }
        }
    });
}

fn handle_menu(app: &AppHandle, id: &str) {
    match id {
        "say" => {
            let app = app.clone();
            tauri::async_runtime::spawn(async move { speak(app).await });
        }
        "settings" => show_settings(app),
        "toggle" => {
            if let Some(win) = app.get_webview_window("pet") {
                if win.is_visible().unwrap_or(false) {
                    let _ = win.hide();
                } else {
                    let _ = win.show();
                }
            }
            refresh_tray(app);
        }
        "passthrough" => {
            let current = app.state::<AppShared>().store.get().window.click_through;
            save_patch(app, json!({ "window": { "clickThrough": !current } }));
        }
        "ontop" => {
            let current = app.state::<AppShared>().store.get().window.always_on_top;
            save_patch(app, json!({ "window": { "alwaysOnTop": !current } }));
        }
        "about" => show_about(app),
        "check-update" => show_update_dialog(app),
        "quit" => app.exit(0),
        _ => {}
    }
}

/* -------------------------------------------------- 命令 */

#[tauri::command]
fn get_state(app: AppHandle) -> AppState {
    build_state(&app)
}

#[tauri::command]
fn save_settings(app: AppHandle, patch: Value) -> AppState {
    save_patch(&app, patch)
}

#[tauri::command]
fn open_settings(app: AppHandle) {
    show_settings(&app);
}

fn error_box(app: &AppHandle, title: &str, message: &str) {
    app.dialog()
        .message(message)
        .title(title)
        .kind(MessageDialogKind::Error)
        .blocking_show();
}

#[tauri::command]
async fn pick_media(app: AppHandle) -> AppState {
    let picked = app
        .dialog()
        .file()
        .set_title("选择桌宠形象")
        .add_filter("图片 / 动图", &IMAGE_EXT)
        .add_filter("视频（Live 图）", &VIDEO_EXT)
        .add_filter("所有文件", &["*"])
        .blocking_pick_file();

    let Some(picked) = picked else {
        return build_state(&app);
    };
    let Ok(source) = picked.into_path() else {
        return build_state(&app);
    };

    let extension = source
        .extension()
        .and_then(|value| value.to_str())
        .unwrap_or_default()
        .to_lowercase();
    let kind = if VIDEO_EXT.contains(&extension.as_str()) {
        "video"
    } else if IMAGE_EXT.contains(&extension.as_str()) {
        "image"
    } else {
        error_box(
            &app,
            "不支持的格式",
            "请选择 png / jpg / gif / webp / mp4 / webm 等常见格式。",
        );
        return build_state(&app);
    };

    match std::fs::metadata(&source) {
        Ok(metadata) if metadata.len() > MAX_MEDIA_BYTES => {
            error_box(&app, "文件过大", "请选择 150MB 以内的图片或视频。");
            return build_state(&app);
        }
        Ok(_) => {}
        Err(_) => {
            error_box(&app, "读取失败", "无法读取这个文件，请换一个试试。");
            return build_state(&app);
        }
    }

    let media_dir = app.state::<AppShared>().store.media_dir.clone();
    let _ = std::fs::create_dir_all(&media_dir);
    let stamp = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.as_millis())
        .unwrap_or(0);
    let file_name = format!("pet-{stamp}.{extension}");

    if let Err(error) = std::fs::copy(&source, media_dir.join(&file_name)) {
        error_box(&app, "导入失败", &error.to_string());
        return build_state(&app);
    }

    // 记进历史：最近用的排最前，超出上限的旧文件顺手清掉
    let current = app.state::<AppShared>().store.get().media;
    let mut history = current.history.clone();
    if current.kind != "builtin" {
        if let Some(file) = current.file.clone() {
            if let Some(slot) = history.iter_mut().find(|item| item.file == file) {
                slot.scale = current.scale;
                slot.offset_x = current.offset_x;
                slot.offset_y = current.offset_y;
            }
        }
    }
    history.insert(
        0,
        HistoryItem {
            file: file_name.clone(),
            kind: kind.into(),
            scale: 1.0,
            offset_x: 0.0,
            offset_y: 0.0,
            added_at: stamp as u64,
        },
    );
    let mut seen = std::collections::HashSet::new();
    history.retain(|item| seen.insert(item.file.clone()));
    let dropped: Vec<HistoryItem> = history.iter().skip(MAX_HISTORY).cloned().collect();
    history.truncate(MAX_HISTORY);

    let state = save_patch(
        &app,
        json!({ "media": { "type": kind, "file": file_name, "scale": 1, "offsetX": 0, "offsetY": 0, "history": history } }),
    );
    for item in dropped {
        if item.file != file_name {
            let _ = std::fs::remove_file(media_dir.join(&item.file));
        }
    }
    state
}

/// 切走之前，把当前自定义形象的取景写回历史，方便切回来时保持原样
fn carry_crop(app: &AppHandle, patch: Value) -> AppState {
    let media = app.state::<AppShared>().store.get().media;
    let Some(file) = media.file.clone().filter(|_| media.kind != "builtin") else {
        return save_patch(app, patch);
    };
    let mut history = media.history.clone();
    if let Some(slot) = history.iter_mut().find(|item| item.file == file) {
        slot.scale = media.scale;
        slot.offset_x = media.offset_x;
        slot.offset_y = media.offset_y;
    }
    let mut next = patch;
    next["media"]["history"] = serde_json::to_value(history).unwrap_or(Value::Null);
    save_patch(app, next)
}

#[tauri::command]
fn set_preset(app: AppHandle, preset: String) -> AppState {
    let preset = if matches!(preset.as_str(), "fluffy" | "vector") {
        preset
    } else {
        "fluffy".to_string()
    };
    carry_crop(
        &app,
        json!({ "media": { "type": "builtin", "file": null, "preset": preset, "scale": 1, "offsetX": 0, "offsetY": 0 } }),
    )
}

#[tauri::command]
fn apply_history(app: AppHandle, file: String) -> AppState {
    let (item, media_dir) = {
        let shared = app.state::<AppShared>();
        let media = shared.store.get().media;
        (
            media.history.iter().find(|entry| entry.file == file).cloned(),
            shared.store.media_dir.clone(),
        )
    };
    let Some(item) = item else {
        return build_state(&app);
    };
    if !media_dir.join(&item.file).is_file() {
        error_box(&app, "文件已失效", "这张图已经不在本地了，请重新选择。");
        return build_state(&app);
    }
    carry_crop(
        &app,
        json!({ "media": {
            "type": item.kind,
            "file": item.file,
            "scale": item.scale,
            "offsetX": item.offset_x,
            "offsetY": item.offset_y
        } }),
    )
}

#[tauri::command]
fn clear_history(app: AppHandle) -> AppState {
    let (files, current, media_dir) = {
        let shared = app.state::<AppShared>();
        let media = shared.store.get().media;
        (
            media
                .history
                .iter()
                .map(|item| item.file.clone())
                .collect::<Vec<_>>(),
            media.file.clone(),
            shared.store.media_dir.clone(),
        )
    };
    for file in files {
        if Some(&file) != current.as_ref() {
            let _ = std::fs::remove_file(media_dir.join(&file));
        }
    }
    let state = save_patch(&app, json!({ "media": { "history": [] } }));
    // 历史清空后，正在使用的文件也不再挂在历史里，但仍保留在磁盘上
    state
}

#[tauri::command]
fn reset_media(app: AppHandle) -> AppState {
    carry_crop(
        &app,
        json!({ "media": { "type": "builtin", "file": null, "scale": 1, "offsetX": 0, "offsetY": 0 } }),
    )
}

#[tauri::command]
async fn test_ai(app: AppHandle, draft: Value) -> Value {
    let (current, recent) = {
        let shared = app.state::<AppShared>();
        (
            shared.store.get().ai,
            shared
                .recent
                .lock()
                .map(|guard| guard.clone())
                .unwrap_or_default(),
        )
    };
    let merged: AiConfig = if draft.is_object() {
        let mut base = serde_json::to_value(&current).unwrap_or(Value::Null);
        merge_values(&mut base, draft);
        serde_json::from_value(base).unwrap_or(current)
    } else {
        current
    };

    if merged.base_url.trim().is_empty() {
        return json!({ "ok": false, "error": "请先填写 API URL" });
    }

    match ai::generate(&merged, &recent).await {
        Ok(text) => json!({ "ok": true, "text": text }),
        Err(error) => json!({ "ok": false, "error": error }),
    }
}

#[tauri::command]
async fn ask_compliment(app: AppHandle) -> bool {
    speak(app).await;
    true
}

#[tauri::command]
fn open_external(url: String) {
    if url.starts_with("http://") || url.starts_with("https://") {
        let _ = open::that(url);
    }
}

#[tauri::command]
fn set_pet_width(app: AppHandle, width: u32) {
    apply_pet_size(&app, width, false);
}

#[tauri::command]
fn commit_pet_width(app: AppHandle, width: u32) {
    let width = apply_pet_size(&app, width, false);
    save_patch(&app, json!({ "window": { "width": width } }));
}

#[tauri::command]
fn drag_start(app: AppHandle) {
    let Some(win) = app.get_webview_window("pet") else {
        return;
    };
    let (Ok(cursor), Ok(position)) = (app.cursor_position(), win.outer_position()) else {
        return;
    };
    if let Ok(mut session) = app.state::<AppShared>().dragging.lock() {
        *session = Some(DragSession {
            cursor,
            pos: position,
        });
    }
    let _ = win.set_ignore_cursor_events(false);
}

#[tauri::command]
fn drag_move(app: AppHandle) {
    let Some(win) = app.get_webview_window("pet") else {
        return;
    };
    let session = app
        .state::<AppShared>()
        .dragging
        .lock()
        .map(|guard| *guard)
        .unwrap_or(None);
    let Some(session) = session else {
        return;
    };
    let Ok(cursor) = app.cursor_position() else {
        return;
    };
    let dx = (cursor.x - session.cursor.x).round() as i32;
    let dy = (cursor.y - session.cursor.y).round() as i32;
    let _ = win.set_position(PhysicalPosition::new(session.pos.x + dx, session.pos.y + dy));
}

#[tauri::command]
fn drag_end(app: AppHandle) {
    if let Ok(mut session) = app.state::<AppShared>().dragging.lock() {
        *session = None;
    }
    if let Some(win) = app.get_webview_window("pet") {
        if let Ok(position) = win.outer_position() {
            save_patch(&app, json!({ "window": { "x": position.x, "y": position.y } }));
        }
    }
}

#[tauri::command]
fn set_bubble_visible(app: AppHandle, visible: bool) {
    app.state::<AppShared>()
        .bubble_visible
        .store(visible, Ordering::Relaxed);
}

#[tauri::command]
fn show_context_menu(app: AppHandle) {
    if let Some(win) = app.get_webview_window("pet") {
        if let Ok(menu) = build_menu(&app) {
            let _ = win.popup_menu(&menu);
        }
    }
}

#[tauri::command]
fn goodbye(app: AppHandle) -> String {
    let config = app.state::<AppShared>().store.get();
    goodbye_text(&config, chrono::Local::now())
}

#[tauri::command]
async fn check_update(app: AppHandle) -> Result<update::UpdateInfo, String> {
    let current = app.package_info().version.to_string();
    update::check(&current).await
}

#[tauri::command]
async fn download_update(app: AppHandle, url: String) -> Result<String, String> {
    let handle = app.clone();
    let path = update::download_and_install(&url, move |downloaded, total| {
        let _ = handle.emit(
            "update:progress",
            json!({ "downloaded": downloaded, "total": total }),
        );
    })
    .await?;

    // 安装器要覆盖正在运行的程序，等它起来后自动退出，省得用户再手动关
    let quit = app.clone();
    tauri::async_runtime::spawn(async move {
        tokio::time::sleep(Duration::from_millis(1500)).await;
        quit.exit(0);
    });
    Ok(path)
}

#[tauri::command]
fn set_autostart(app: AppHandle, enabled: bool) -> Result<AppState, String> {
    let manager = app.autolaunch();
    let result = if enabled {
        manager.enable()
    } else {
        manager.disable()
    };
    result.map_err(|error| format!("设置开机启动失败：{error}"))?;
    Ok(save_patch(
        &app,
        json!({ "startup": { "autostart": enabled } }),
    ))
}

#[tauri::command]
fn hide_pet(app: AppHandle) {
    if let Some(win) = app.get_webview_window("pet") {
        let _ = win.hide();
    }
    // 点了道别就是真的下班：作废还没触发过的首句问候，并让下一次冒泡从此刻重新计时
    app.state::<AppShared>()
        .greeted
        .store(true, Ordering::Relaxed);
    restart_scheduler(&app);
    refresh_tray(&app);
}

#[tauri::command]
fn quit_app(app: AppHandle) {
    app.exit(0);
}

/* -------------------------------------------------- 入口 */

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _argv, _cwd| {
            if let Some(win) = app.get_webview_window("pet") {
                let _ = win.show();
                let _ = win.set_focus();
            }
        }))
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_autostart::init(
            tauri_plugin_autostart::MacosLauncher::LaunchAgent,
            None,
        ))
        .setup(|app| {
            let handle = app.handle().clone();
            let data_dir = handle
                .path()
                .app_data_dir()
                .unwrap_or_else(|_| PathBuf::from("."));
            let _ = std::fs::create_dir_all(&data_dir);
            let store = Store::load(data_dir);
            let config = store.get();

            app.manage(AppShared {
                store,
                recent: Mutex::new(Vec::new()),
                speaking: AtomicBool::new(false),
                greeted: AtomicBool::new(false),
                dragging: Mutex::new(None),
                tasks: Mutex::new(Vec::new()),
                bubble_visible: AtomicBool::new(false),
            });

            #[cfg(target_os = "macos")]
            {
                let _ = handle.set_activation_policy(tauri::ActivationPolicy::Accessory);
            }

            if let Some(win) = handle.get_webview_window("pet") {
                let _ = win.set_always_on_top(config.window.always_on_top);
                apply_pet_size(&handle, config.window.width, false);
                place_pet_window(&handle, &config);
                let _ = win.set_ignore_cursor_events(true);
            }

            create_tray(&handle)?;
            restart_scheduler(&handle);
            start_cursor_poller(handle.clone());
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            get_state,
            save_settings,
            open_settings,
            pick_media,
            reset_media,
            set_preset,
            apply_history,
            clear_history,
            test_ai,
            ask_compliment,
            open_external,
            set_pet_width,
            commit_pet_width,
            drag_start,
            drag_move,
            drag_end,
            set_bubble_visible,
            show_context_menu,
            quit_app,
            check_update,
            download_update,
            set_autostart,
            goodbye,
            hide_pet
        ])
        .build(tauri::generate_context!())
        .expect("启动熊猫崽崽失败")
        .run(|_app_handle, event| {
            if let tauri::RunEvent::ExitRequested { code, api, .. } = event {
                if code.is_none() {
                    api.prevent_exit();
                }
            }
        });
}