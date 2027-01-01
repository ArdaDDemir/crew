const OFFICE: &str = "http://127.0.0.1:";

/// The engine prints `crew ui  http://127.0.0.1:<port>/#key=<key>` (ADR-0077).
/// Returns the link. Anything else on the line is not from our engine.
pub fn parse_office_link(line: &str) -> Option<String> {
    let link = line.trim().strip_prefix("crew ui")?.trim();
    let (port, key) = link.strip_prefix(OFFICE)?.split_once("/#key=")?;
    let is_key = key.len() >= 32 && key.chars().all(|c| c.is_ascii_alphanumeric() || "-_".contains(c));
    let is_port = port.chars().all(|c| c.is_ascii_digit()) && port.parse::<u16>().is_ok_and(|n| n > 0);
    (is_port && is_key).then(|| link.to_string())
}

/// The part that may go to a log: everything before the key.
pub fn without_key(link: &str) -> &str {
    link.split("/#").next().unwrap_or_default()
}

#[cfg(test)]
mod tests {
    use super::{parse_office_link, without_key};

    const KEY: &str = "abcdefghijklmnopqrstuvwxyz-_0123456789ABCDE";

    #[test]
    fn reads_the_link_of_the_engine() {
        let link = format!("http://127.0.0.1:7734/#key={KEY}");
        assert_eq!(parse_office_link(&format!("crew ui  {link}\n")), Some(link.clone()));
        assert_eq!(without_key(&link), "http://127.0.0.1:7734");
    }

    #[test]
    fn refuses_another_address_and_a_link_without_a_key() {
        for link in [
            "http://0.0.0.0:7734/#key={}",
            "http://127.0.0.1:7734@evil.example/#key={}",
            "http://127.0.0.1:/#key={}",
            "http://127.0.0.1:99999/#key={}",
            "http://127.0.0.1:7734/admin#key={}",
            "http://127.0.0.1:7734/#key={}&to=evil",
            "http://127.0.0.1:7734/#key=",
            "http://127.0.0.1:7734",
        ] {
            assert_eq!(parse_office_link(&format!("crew ui  {}", link.replace("{}", KEY))), None, "{link}");
        }
        assert_eq!(parse_office_link("listening 7734"), None);
    }
}
