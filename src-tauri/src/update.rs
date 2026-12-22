use serde::Serialize;
use std::time::Duration;

const RELEASE_API: &str = "https://api.github.com/repos/vee2046/panda-pet/releases/latest";
const RELEASE_PAGE: &str = "https://github.com/vee2046/panda-pet/releases/latest";
const USER_AGENT: &str = "PandaPet-Update-Checker";

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct UpdateInfo {
    pub current: String,
    pub latest: String,
    pub has_update: bool,
    pub page_url: String,
    pub notes: String,
    /// Windows 安装包的直链，用于「下载并安装」
    pub setup_url: Option<String>,
}

fn version_parts(version: &str) -> Vec<u64> {
    version
        .trim()
        .trim_start_matches(&['v', 'V'][..])
        .split('.')
        .map(|part| {
            part.chars()
                .take_while(|value| value.is_ascii_digit())
                .collect::<String>()
                .parse::<u64>()
                .unwrap_or(0)
        })
        .collect()
}

fn is_newer(latest: &str, current: &str) -> bool {
    let next = version_parts(latest);
    let now = version_parts(current);
    for index in 0..next.len().max(now.len()) {
        let left = next.get(index).copied().unwrap_or(0);
        let right = now.get(index).copied().unwrap_or(0);
        if left != right {
            return left > right;
        }
    }
    false
}

pub async fn check(current: &str) -> Result<UpdateInfo, String> {
    let client = reqwest::Client::builder()
        .timeout(Duration::from_secs(15))
        .build()
        .map_err(|error| format!("初始化请求失败：{error}"))?;

    let response = client
        .get(RELEASE_API)
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .header(reqwest::header::ACCEPT, "application/vnd.github+json")
        .send()
        .await
        .map_err(|error| format!("连接 GitHub 失败：{error}"))?;

    let status = response.status();
    if status == reqwest::StatusCode::NOT_FOUND {
        return Err("项目还没有发布过版本".into());
    }
    if !status.is_success() {
        return Err(format!("GitHub 返回 HTTP {}", status.as_u16()));
    }

    let data: serde_json::Value = response
        .json()
        .await
        .map_err(|error| format!("解析返回内容失败：{error}"))?;

    let latest = data["tag_name"]
        .as_str()
        .unwrap_or_default()
        .trim_start_matches(&['v', 'V'][..])
        .to_string();
    if latest.is_empty() {
        return Err("没有拿到最新版本号".into());
    }

    let setup_url = data["assets"].as_array().and_then(|assets| {
        assets.iter().find_map(|asset| {
            let name = asset["name"].as_str().unwrap_or_default();
            if name.starts_with("PandaPet-Setup-") && name.ends_with(".exe") {
                asset["browser_download_url"]
                    .as_str()
                    .map(|url| url.to_string())
            } else {
                None
            }
        })
    });

    let notes = data["body"]
        .as_str()
        .unwrap_or_default()
        .lines()
        .take(12)
        .collect::<Vec<_>>()
        .join("\n");

    Ok(UpdateInfo {
        current: current.to_string(),
        has_update: is_newer(&latest, current),
        latest,
        page_url: RELEASE_PAGE.to_string(),
        notes,
        setup_url,
    })
}

/// 下载 Windows 安装包到临时目录并启动它；非 Windows 平台交给发布页处理。
/// 下载过程中通过 on_progress 回调上报已下载字节数与总字节数。
pub async fn download_and_install<F>(url: &str, on_progress: F) -> Result<String, String>
where
    F: Fn(u64, u64) + Send + Sync + 'static,
{
    if !url.starts_with("https://") {
        return Err("下载地址不合法".into());
    }
    if !cfg!(target_os = "windows") {
        return Err("当前系统请到发布页手动下载".into());
    }

    let file = std::env::temp_dir().join("PandaPet-Setup-update.exe");
    let progress = std::sync::Arc::new(on_progress);

    // 先用自带的 HTTP 客户端流式下载（能显示进度），失败再退回系统下载：
    // 系统下载走 Windows 的网络栈，能吃到系统代理和系统证书，代理环境里更稳。
    if let Err(error) = download_stream(url, &file, progress.as_ref()).await {
        #[cfg(target_os = "windows")]
        {
            let target = file.clone();
            let source = url.to_string();
            let reporter = progress.clone();
            let result = tokio::task::spawn_blocking(move || {
                download_with_system(&source, &target, |downloaded, total| {
                    reporter(downloaded, total);
                })
            })
            .await
            .map_err(|join| format!("{error}；改用系统下载失败：{join}"))?;
            result.map_err(|fallback| format!("{error}；改用系统下载仍然失败：{fallback}"))?;
        }
        #[cfg(not(target_os = "windows"))]
        return Err(error);
    }

    let size = std::fs::metadata(&file)
        .map(|meta| meta.len())
        .map_err(|error| format!("读取安装包失败：{error}"))?;
    if size < 512 * 1024 {
        return Err(format!("下载到的安装包不完整（{size} 字节）"));
    }

    // 确认下到的是真正的 Windows 可执行文件（PE 头 MZ），避免把错误页当安装包启动
    let mut head = [0u8; 2];
    {
        use std::io::Read;
        let mut reader =
            std::fs::File::open(&file).map_err(|error| format!("读取安装包失败：{error}"))?;
        reader
            .read_exact(&mut head)
            .map_err(|error| format!("读取安装包失败：{error}"))?;
    }
    if &head != b"MZ" {
        return Err("下载到的不是有效的安装包".into());
    }

    launch_installer(&file).map_err(|error| format!("启动安装程序失败：{error}"))?;
    Ok(file.to_string_lossy().into_owned())
}

/// 自带的 HTTP 客户端下载：流式写入临时文件，边下边报进度。
async fn download_stream<F>(url: &str, file: &std::path::Path, on_progress: &F) -> Result<(), String>
where
    F: Fn(u64, u64) + ?Sized,
{
    let client = reqwest::Client::builder()
        .connect_timeout(Duration::from_secs(15))
        .timeout(Duration::from_secs(300))
        .build()
        .map_err(|error| format!("初始化下载失败：{error}"))?;
    let mut response = client
        .get(url)
        .header(reqwest::header::USER_AGENT, USER_AGENT)
        .send()
        .await
        .map_err(|error| format!("下载失败：{error}"))?;
    if !response.status().is_success() {
        return Err(format!("下载失败：HTTP {}", response.status().as_u16()));
    }

    let total = response.content_length().unwrap_or(0);
    let mut handle =
        std::fs::File::create(file).map_err(|error| format!("创建下载文件失败：{error}"))?;
    let mut downloaded: u64 = 0;
    on_progress(0, total);

    while let Some(chunk) = response
        .chunk()
        .await
        .map_err(|error| format!("下载中断：{error}"))?
    {
        std::io::Write::write_all(&mut handle, &chunk)
            .map_err(|error| format!("写入安装包失败：{error}"))?;
        downloaded += chunk.len() as u64;
        on_progress(downloaded, total);
    }
    drop(handle);

    if downloaded < 512 * 1024 {
        return Err(format!("下载到的安装包不完整（{downloaded} 字节）"));
    }
    Ok(())
}

/// 用系统自带的 PowerShell 下载：走 Windows 网络栈（系统代理、系统证书）。
/// 拿不到总字节数，所以只按已下载体积报进度。
#[cfg(target_os = "windows")]
fn download_with_system<F>(url: &str, file: &std::path::Path, mut on_progress: F) -> Result<u64, String>
where
    F: FnMut(u64, u64),
{
    use std::os::windows::process::CommandExt;
    const CREATE_NO_WINDOW: u32 = 0x0800_0000;

    let _ = std::fs::remove_file(file);
    let script = format!(
        "$ProgressPreference='SilentlyContinue';[Net.ServicePointManager]::SecurityProtocol=[Net.SecurityProtocolType]::Tls12;Invoke-WebRequest -UseBasicParsing -Uri '{}' -OutFile '{}'",
        url.replace('\'', "''"),
        file.to_string_lossy().replace('\'', "''"),
    );

    let mut child = std::process::Command::new("powershell.exe")
        .args(["-NoProfile", "-NonInteractive", "-Command", &script])
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()
        .map_err(|error| format!("启动系统下载失败：{error}"))?;

    loop {
        if let Some(status) = child
            .try_wait()
            .map_err(|error| format!("等待系统下载失败：{error}"))?
        {
            if !status.success() {
                return Err("系统下载返回失败".into());
            }
            break;
        }
        let size = std::fs::metadata(file).map(|meta| meta.len()).unwrap_or(0);
        on_progress(size, 0);
        std::thread::sleep(Duration::from_millis(200));
    }

    let size = std::fs::metadata(file)
        .map_err(|error| format!("读取安装包失败：{error}"))?
        .len();
    if size < 512 * 1024 {
        return Err(format!("下载到的安装包不完整（{size} 字节）"));
    }
    on_progress(size, size);
    Ok(size)
}

/// 直接创建进程启动安装包。
///
/// 不能用 ShellExecute / `open::that`：那是按「.exe 文件关联」去打开文件，
/// 一旦关联被浏览器之类的程序抢占，就会弹出「你要如何打开此文件」而不是运行安装包。
#[cfg(target_os = "windows")]
fn launch_installer(file: &std::path::Path) -> std::io::Result<()> {
    std::process::Command::new(file).spawn().map(|_| ())
}

#[cfg(not(target_os = "windows"))]
fn launch_installer(file: &std::path::Path) -> std::io::Result<()> {
    open::that(file)
}