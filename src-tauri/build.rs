fn main() {
    tauri_build::build();
    for path in ["../src", "../scripts/build-tablet.mjs", "../package-lock.json"] {
        println!("cargo:rerun-if-changed={path}");
    }
    let out = std::path::PathBuf::from(std::env::var_os("OUT_DIR").unwrap());
    let status = std::process::Command::new("node")
        .current_dir("..")
        .arg("scripts/build-tablet.mjs")
        .arg(out.join("tablet"))
        .status()
        .expect("Node is required to build the LAN tablet EFB");
    assert!(status.success(), "Tablet EFB build failed");
}
