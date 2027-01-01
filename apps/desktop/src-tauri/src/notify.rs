//! The Windows notification that says someone waits for an answer.
//! Windows drops a notification from an app it does not know, and the portable
//! Crew.exe has no Start menu entry, so we register the app's name and icon first.

use serde::Deserialize;
use std::path::Path;
use std::sync::OnceLock;
use tauri_winrt_notification::Toast;
use windows_sys::Win32::System::Registry::{RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ};

/// The identifier in tauri.conf.json. The installer puts the same one on the shortcut.
const APP_ID: &str = "app.crew.desktop";
const ICON: &[u8] = include_bytes!("../icons/128x128.png");
const MAX_CHARS: usize = 160;

#[derive(Deserialize, Debug, PartialEq)]
pub struct Notice {
    pub title: String,
    pub body: String,
}

/// The payload of the page's `crew-needs-you` event. A command can be very long.
pub fn parse_notice(payload: &str) -> Option<Notice> {
    let notice: Notice = serde_json::from_str(payload).ok()?;
    let short = |text: String| {
        let line = text.split_whitespace().collect::<Vec<_>>().join(" ");
        if line.chars().count() <= MAX_CHARS {
            return line;
        }
        line.chars().take(MAX_CHARS - 1).chain(['…']).collect()
    };
    Some(Notice { title: short(notice.title), body: short(notice.body) })
}

fn wide(text: &str) -> Vec<u16> {
    text.encode_utf16().chain([0]).collect()
}

fn set_value(name: &str, value: &str) -> Result<(), String> {
    let key = wide(&format!("Software\\Classes\\AppUserModelId\\{APP_ID}"));
    let (name, value) = (wide(name), wide(value));
    let status = unsafe {
        RegSetKeyValueW(
            HKEY_CURRENT_USER,
            key.as_ptr(),
            name.as_ptr(),
            REG_SZ,
            value.as_ptr().cast(),
            std::mem::size_of_val(value.as_slice()) as u32,
        )
    };
    if status == 0 { Ok(()) } else { Err(format!("registry error {status}")) }
}

fn register(data_dir: &Path) -> Result<(), String> {
    let icon = data_dir.join("icon.png");
    std::fs::create_dir_all(data_dir).map_err(|e| e.to_string())?;
    std::fs::write(&icon, ICON).map_err(|e| e.to_string())?;
    set_value("DisplayName", "Crew")?;
    set_value("IconUri", &icon.to_string_lossy())
}

pub fn show(notice: &Notice, data_dir: &Path, on_click: impl Fn() + Send + 'static) -> Result<(), String> {
    static REGISTERED: OnceLock<Result<(), String>> = OnceLock::new();
    REGISTERED.get_or_init(|| register(data_dir)).clone()?;
    Toast::new(APP_ID)
        .title(&notice.title)
        .text1(&notice.body)
        .on_activated(move |_| {
            on_click();
            Ok(())
        })
        .show()
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_the_event_and_shortens_a_long_command() {
        let body = format!("Wants to run echo\\n{}", "ş".repeat(400));
        let notice = parse_notice(&format!(r#"{{"title":"Coder is waiting for you","body":"{body}"}}"#)).unwrap();
        assert_eq!(notice.title, "Coder is waiting for you");
        assert_eq!(notice.body.chars().count(), MAX_CHARS);
        assert!(notice.body.starts_with("Wants to run echo ş") && notice.body.ends_with('…'));
    }

    #[test]
    fn ignores_an_event_without_text() {
        assert_eq!(parse_notice("null"), None);
        assert_eq!(parse_notice(r#"{"title":"x"}"#), None);
    }
}
