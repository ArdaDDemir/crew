//! An update has to be for the version that it says it is. An old installer has a good signature too, and
//! without this check an old Crew with known holes could come as the newest one (ADR-0084).

use base64::{engine::general_purpose::STANDARD, Engine};
use tauri_plugin_updater::{RemoteRelease, RemoteReleaseInner};

pub fn is_signed_for_its_version(release: &RemoteRelease) -> bool {
    let installers = match &release.data {
        RemoteReleaseInner::Dynamic(one) => vec![one],
        RemoteReleaseInner::Static { platforms } => platforms.values().collect(),
    };
    let version = format!("_{}_", release.version);
    installers.iter().all(|installer| signed_name(&installer.signature).is_some_and(|name| name.contains(&version)))
}

/// From the comment, which is signed too. The updater checks that before it installs.
fn signed_name(signature: &str) -> Option<String> {
    let text = String::from_utf8(STANDARD.decode(signature).ok()?).ok()?;
    Some(text.lines().nth(2)?.split_once("\tfile:")?.1.to_string())
}

#[cfg(test)]
mod tests {
    use super::is_signed_for_its_version;
    use base64::{engine::general_purpose::STANDARD, Engine};

    /// `latest.json` of version 9.0.0, with an installer that was signed under this name.
    fn offered(signed_name: &str) -> bool {
        let signature = format!("untrusted comment: sample\nAAAA\ntrusted comment: timestamp:1\tfile:{signed_name}\nAAAA\n");
        let feed = serde_json::json!({
            "version": "9.0.0",
            "platforms": { "windows-x86_64": {
                "url": "https://example.com/Crew_9.0.0_x64-setup.exe",
                "signature": STANDARD.encode(signature),
            } },
        });
        is_signed_for_its_version(&serde_json::from_value(feed).unwrap())
    }

    #[test]
    fn an_old_installer_is_not_a_new_version() {
        assert!(offered("Crew_9.0.0_x64-setup.exe"));
        for name in ["Crew_0.18.0_x64-setup.exe", "Crew_19.0.0_x64-setup.exe", "Crew_9.0.0-beta_x64-setup.exe", ""] {
            assert!(!offered(name), "{name}");
        }
    }
}
