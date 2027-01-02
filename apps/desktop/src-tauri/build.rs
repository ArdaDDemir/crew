fn main() {
    // The build scripts of foreign packages run with the same environment as this one. None of them may
    // see the key that signs updates, so `desktop:build` gives it only to the step after this (ADR-0084).
    const KEY: &str = "TAURI_SIGNING_PRIVATE_KEY";
    println!("cargo:rerun-if-env-changed={KEY}");
    assert!(std::env::var_os(KEY).is_none(), "{KEY} is set while foreign code runs");
    tauri_build::build()
}
