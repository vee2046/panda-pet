use crate::config::AiConfig;
use std::time::Duration;

pub const MAX_CHARS: usize = 30;
const REQUEST_TIMEOUT: Duration = Duration::from_secs(25);

pub const FALLBACKS: [&str; 24] = [
    "杯子里的水凉了，你也要记得喝一口呀。",
    "慢一点也没关系，你已经很棒了。",
    "抬起头，我陪你一起熬过今天。",
    "别把眉头皱太久，我帮你按按。",
    "今天的活，明天再愁也不迟。",
    "累了就摸摸我的耳朵，软软的。",
    "你负责努力，我负责抱抱你。",
    "再撑一小会儿，就快下班啦。",
    "偷偷告诉你：你比绩效重要多了。",
    "世界很吵，我陪着你安静一会儿。",
    "深呼吸，把烦心事都吐出去。",
    "你认真工作的样子，真好看。",
    "没钱也没事，我养你（用竹子）。",
    "今天也辛苦啦，抱一个。",
    "别急，竹子是一节一节长的。",
    "你不需要一直都很厉害。",
    "喝口水，伸个懒腰，我等你。",
    "把肩膀放下来，别绷着。",
    "要是累了，就靠着我眯一会儿。",
    "下班路上记得买点好吃的。",
    "我把好心情塞进你口袋了。",
    "今天能坐在这里，就已经很了不起。",
    "别怕，天塌了还有竹子顶着。",
    "你慢慢来，我一直在这儿。",
];

const SYSTEM_PROMPT: &str = "你是一只圆滚滚的大熊猫幼崽，是主人办公桌上的陪伴宠物。\n请用一句中文安慰正在上班的主人。\n要求：\n1. 不超过 30 个字，只输出这一句话本身；\n2. 语气温暖、俏皮，像撒娇的小朋友，最多带 1 个 emoji；\n3. 不要引号、不要解释、不要说教、不要提“AI”，不要用“您”；\n4. 避免和最近说过的话重复。";

fn is_local_host(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "0.0.0.0" | "::1" | "[::1]")
}

/// 本地服务（localhost）允许不填 Key 直接使用。
pub fn is_local(base_url: &str) -> bool {
    let raw = base_url.trim();
    if raw.is_empty() {
        return false;
    }
    let with_scheme = if raw.starts_with("http://") || raw.starts_with("https://") {
        raw.to_string()
    } else {
        format!("https://{raw}")
    };
    match reqwest::Url::parse(&with_scheme) {
        Ok(url) => url.host_str().map(is_local_host).unwrap_or(false),
        Err(_) => false,
    }
}

/// 允许用户只填到 /v1，自动补上 /chat/completions。
fn normalize_endpoint(raw: &str) -> Result<String, String> {
    let mut url = raw.trim().to_string();
    if url.is_empty() {
        return Err("还没有填写 API URL".into());
    }
    if !url.starts_with("http://") && !url.starts_with("https://") {
        url = format!("https://{url}");
    }
    while url.ends_with('/') {
        url.pop();
    }
    if url.to_lowercase().ends_with("/chat/completions") {
        return Ok(url);
    }
    Ok(format!("{url}/chat/completions"))
}

fn truncate_chars(text: &str, max: usize) -> String {
    let chars: Vec<char> = text.chars().collect();
    if chars.len() <= max {
        text.to_string()
    } else {
        chars[..max].iter().collect()
    }
}

/// 清理模型输出：去掉代码块、前缀、引号，只保留第一句话并截到 30 字。
pub fn clean_text(raw: &str) -> String {
    let mut line = String::new();
    let mut in_fence = false;
    for raw_line in raw.lines() {
        let trimmed = raw_line.trim();
        if trimmed.starts_with("```") {
            in_fence = !in_fence;
            continue;
        }
        if in_fence || trimmed.is_empty() {
            continue;
        }
        line = trimmed.to_string();
        break;
    }

    for prefix in ["熊猫崽崽", "小熊猫", "熊猫", "回答", "答"] {
        for sep in [":", "："] {
            let full = format!("{prefix}{sep}");
            if let Some(rest) = line.strip_prefix(&full) {
                line = rest.trim().to_string();
            }
        }
    }

    let quotes = ['"', '“', '\'', '「', '『', '”', '」', '』', '"'];
    let trimmed = line.trim_matches(|c: char| quotes.contains(&c) || c.is_whitespace());
    let collapsed = trimmed.split_whitespace().collect::<Vec<_>>().join(" ");
    truncate_chars(&collapsed, MAX_CHARS)
}

fn build_user_prompt(recent: &[String]) -> String {
    use chrono::{Datelike, Local, Timelike};
    let now = Local::now();
    let weekdays = ["周一", "周二", "周三", "周四", "周五", "周六", "周日"];
    let weekday = weekdays[now.weekday().num_days_from_monday() as usize];
    let mut parts = vec![format!(
        "现在是{} {:02}:{:02}。",
        weekday,
        now.hour(),
        now.minute()
    )];
    if !recent.is_empty() {
        let quoted = recent
            .iter()
            .map(|item| format!("「{item}」"))
            .collect::<Vec<_>>()
            .join("");
        parts.push(format!("最近你说过：{quoted}，换一句新的。"));
    }
    parts.push("说一句安慰主人的话吧。".into());
    parts.join("")
}

pub async fn generate(ai: &AiConfig, recent: &[String]) -> Result<String, String> {
    let endpoint = normalize_endpoint(&ai.base_url)?;
    let client = reqwest::Client::builder()
        .timeout(REQUEST_TIMEOUT)
        .build()
        .map_err(|error| format!("初始化请求失败：{error}"))?;

    let body = serde_json::json!({
        "model": if ai.model.trim().is_empty() { "gpt-4o-mini" } else { ai.model.trim() },
        "temperature": 1.1,
        "messages": [
            { "role": "system", "content": SYSTEM_PROMPT },
            { "role": "user", "content": build_user_prompt(recent) }
        ]
    });

    let mut request = client.post(&endpoint).json(&body);
    if !ai.api_key.trim().is_empty() {
        request = request.bearer_auth(ai.api_key.trim());
    }

    let response = request
        .send()
        .await
        .map_err(|error| format!("请求失败：{error}"))?;
    let status = response.status();
    let text = response
        .text()
        .await
        .map_err(|error| format!("读取返回内容失败：{error}"))?;

    if !status.is_success() {
        let detail = truncate_chars(text.trim(), 200);
        return Err(if detail.is_empty() {
            format!("接口返回 HTTP {}", status.as_u16())
        } else {
            format!("接口返回 HTTP {}：{detail}", status.as_u16())
        });
    }

    let data: serde_json::Value =
        serde_json::from_str(&text).map_err(|error| format!("返回内容不是合法 JSON：{error}"))?;
    let content = &data["choices"][0]["message"]["content"];
    let raw = if let Some(text) = content.as_str() {
        text.to_string()
    } else if let Some(parts) = content.as_array() {
        parts
            .iter()
            .filter_map(|part| part["text"].as_str())
            .collect::<Vec<_>>()
            .join("")
    } else {
        String::new()
    };

    let cleaned = clean_text(&raw);
    if cleaned.is_empty() {
        return Err("接口没有返回可用的内容".into());
    }
    Ok(cleaned)
}

/// 没有可用的 AI 时随机挑一句内置文案，尽量避开最近说过的。
pub fn pick_fallback(recent: &[String]) -> String {
    let pool: Vec<&str> = FALLBACKS
        .iter()
        .copied()
        .filter(|item| !recent.iter().any(|used| used == item))
        .collect();
    let list = if pool.is_empty() {
        FALLBACKS.iter().copied().collect::<Vec<_>>()
    } else {
        pool
    };
    let seed = std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|value| value.subsec_nanos() as usize)
        .unwrap_or(0);
    list[seed % list.len()].to_string()
}