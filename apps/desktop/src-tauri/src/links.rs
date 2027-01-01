//! Crew's window shows the office and nothing else. It has no address bar, so you could not tell
//! another page from it (ADR-0081).

use tauri::Url;

/// Also true for what the page makes itself, such as an export: a `blob:` address has the origin of its page.
pub fn is_office(url: &Url, office: Option<&Url>) -> bool {
    office.is_some_and(|office| url.origin() == office.origin())
}

/// Opens a link from a message in your own browser. False for any address that is not of the web: it
/// could start a program.
pub fn open_in_browser(url: &Url) -> bool {
    let of_the_web = matches!(url.scheme(), "http" | "https");
    #[cfg(windows)]
    if of_the_web {
        use std::ptr::{null, null_mut};
        use windows_sys::Win32::UI::{Shell::ShellExecuteW, WindowsAndMessaging::SW_SHOWNORMAL};
        let wide = |text: &str| text.encode_utf16().chain([0]).collect::<Vec<u16>>();
        let (verb, address) = (wide("open"), wide(url.as_str()));
        unsafe { ShellExecuteW(null_mut(), verb.as_ptr(), address.as_ptr(), null(), null(), SW_SHOWNORMAL) };
    }
    of_the_web
}

#[cfg(test)]
mod tests {
    use super::{is_office, open_in_browser};
    use tauri::Url;

    fn url(text: &str) -> Url {
        text.parse().unwrap()
    }

    #[test]
    fn only_the_office_is_the_office() {
        let office = url("http://127.0.0.1:7734/#key=sample");
        for own in ["http://127.0.0.1:7734/", "http://127.0.0.1:7734/#key=new", "blob:http://127.0.0.1:7734/0f8f"] {
            assert!(is_office(&url(own), Some(&office)), "{own}");
        }
        for other in [
            "http://127.0.0.1:3000/",
            "http://localhost:7734/",
            "https://127.0.0.1:7734/",
            "http://127.0.0.1:7734@evil.example/",
            "blob:http://127.0.0.1:3000/0f8f",
            "file:///C:/Users",
            "data:text/html,hi",
            "about:blank",
        ] {
            assert!(!is_office(&url(other), Some(&office)), "{other}");
        }
        assert!(!is_office(&office, None));
    }

    #[test]
    fn a_link_that_is_not_of_the_web_opens_nothing() {
        for link in ["file:///C:/Windows/System32/calc.exe", "ms-calc:", "javascript:alert(1)", "mailto:a@example.com"] {
            assert!(!open_in_browser(&url(link)), "{link}");
        }
    }
}
