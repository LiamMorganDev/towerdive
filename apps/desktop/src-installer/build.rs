use std::env;
use std::fs::{self, File};
use std::io::{self, BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};

fn main() {
    let manifest_dir = PathBuf::from(env::var("CARGO_MANIFEST_DIR").expect("CARGO_MANIFEST_DIR"));
    let out_dir = PathBuf::from(env::var("OUT_DIR").expect("OUT_DIR"));

    let pkg_json_path = manifest_dir.join("../package.json");
    let icon_path = manifest_dir.join("../src-tauri/icons/icon.ico");

    println!("cargo:rerun-if-changed={}", pkg_json_path.display());
    println!("cargo:rerun-if-changed={}", icon_path.display());
    println!("cargo:rerun-if-env-changed=TOWERDIVE_PAYLOAD_PATH");
    println!("cargo:rerun-if-env-changed=TOWERDIVE_PAYLOAD_RAW_SIZE");

    let version = read_package_version(&pkg_json_path);
    println!("cargo:rustc-env=TOWERDIVE_VERSION={version}");

    // windows-gnu links WebView2Loader.dll dynamically, so a single-file setup.exe built there
    // can't start on a user's machine; MSVC links the loader statically.
    if env::var("TOWERDIVE_PAYLOAD_PATH").is_ok_and(|p| !p.trim().is_empty())
        && env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("gnu")
    {
        panic!(
            "shipping setup.exe must be built for x86_64-pc-windows-msvc (gnu needs WebView2Loader.dll beside it)"
        );
    }

    let payload_out = out_dir.join("payload.zst");
    let raw_size = prepare_payload(&payload_out);
    println!("cargo:rustc-env=TOWERDIVE_PAYLOAD_RAW_SIZE={raw_size}");

    embed_windows_resources(&icon_path, &version);
}

fn read_package_version(pkg_json_path: &Path) -> String {
    let text = fs::read_to_string(pkg_json_path)
        .unwrap_or_else(|e| panic!("failed to read {}: {e}", pkg_json_path.display()));
    let json: serde_json::Value = serde_json::from_str(&text)
        .unwrap_or_else(|e| panic!("failed to parse {}: {e}", pkg_json_path.display()));
    json.get("version")
        .and_then(|v| v.as_str())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| panic!("missing version field in {}", pkg_json_path.display()))
        .to_owned()
}

fn prepare_payload(payload_out: &Path) -> u64 {
    let Ok(payload_path_str) = env::var("TOWERDIVE_PAYLOAD_PATH") else {
        fs::write(payload_out, []).expect("failed to write empty payload.zst");
        return 0;
    };
    let trimmed = payload_path_str.trim();
    if trimmed.is_empty() {
        fs::write(payload_out, []).expect("failed to write empty payload.zst");
        return 0;
    }

    let payload_src = PathBuf::from(trimmed);
    println!("cargo:rerun-if-changed={}", payload_src.display());

    if !payload_src.is_file() {
        panic!(
            "TOWERDIVE_PAYLOAD_PATH does not point to a file: {}",
            payload_src.display()
        );
    }

    let is_zst = payload_src
        .extension()
        .and_then(|e| e.to_str())
        .is_some_and(|e| e.eq_ignore_ascii_case("zst"));

    if is_zst {
        fs::copy(&payload_src, payload_out).unwrap_or_else(|e| {
            panic!(
                "failed to copy precompressed payload {}: {e}",
                payload_src.display()
            )
        });
        if let Ok(raw_env) = env::var("TOWERDIVE_PAYLOAD_RAW_SIZE")
            && let Ok(parsed) = raw_env.trim().parse::<u64>()
            && parsed > 0
        {
            return parsed;
        }
        return count_decompressed_size(&payload_src);
    }

    let raw_size = fs::metadata(&payload_src)
        .unwrap_or_else(|e| panic!("failed to stat {}: {e}", payload_src.display()))
        .len();

    let src_file = File::open(&payload_src)
        .unwrap_or_else(|e| panic!("failed to open {}: {e}", payload_src.display()));
    let dst_file = File::create(payload_out)
        .unwrap_or_else(|e| panic!("failed to create {}: {e}", payload_out.display()));

    let mut reader = BufReader::new(src_file);
    let mut encoder = zstd::stream::write::Encoder::new(BufWriter::new(dst_file), 19)
        .expect("failed to create zstd encoder");
    let _ = encoder.set_pledged_src_size(Some(raw_size));
    io::copy(&mut reader, &mut encoder).expect("failed to compress payload with zstd");
    let mut writer = encoder.finish().expect("failed to finalize zstd stream");
    writer.flush().expect("failed to flush payload.zst");

    raw_size
}

fn count_decompressed_size(zst_path: &Path) -> u64 {
    let file = File::open(zst_path)
        .unwrap_or_else(|e| panic!("failed to open {}: {e}", zst_path.display()));
    let mut decoder = zstd::stream::read::Decoder::new(BufReader::new(file))
        .expect("failed to decode .zst payload to determine raw size");
    let mut buf = [0u8; 64 * 1024];
    let mut total = 0u64;
    loop {
        let n = decoder.read(&mut buf).expect("failed reading .zst payload");
        if n == 0 {
            break;
        }
        total += n as u64;
    }
    total
}

#[cfg(windows)]
fn parse_version_u64(version: &str) -> u64 {
    let mut parts = [0u16; 4];
    for (idx, seg) in version.split(['.', '-', '+']).take(4).enumerate() {
        parts[idx] = seg.parse::<u16>().unwrap_or(0);
    }
    (u64::from(parts[0]) << 48)
        | (u64::from(parts[1]) << 32)
        | (u64::from(parts[2]) << 16)
        | u64::from(parts[3])
}

#[cfg(windows)]
fn embed_windows_resources(icon_path: &Path, version: &str) {
    if env::var("CARGO_CFG_TARGET_OS").as_deref() != Ok("windows") {
        return;
    }
    let mut res = winresource::WindowsResource::new();
    if icon_path.is_file() {
        res.set_icon(&icon_path.to_string_lossy());
    }
    let ver_u64 = parse_version_u64(version);
    res.set_version_info(winresource::VersionInfo::FILEVERSION, ver_u64);
    res.set_version_info(winresource::VersionInfo::PRODUCTVERSION, ver_u64);
    res.set("ProductName", "towerdive Setup");
    res.set("FileDescription", "towerdive Setup");
    res.set("CompanyName", "towerdive");
    res.set("ProductVersion", version);
    res.set("FileVersion", version);
    // On MSVC, embed an explicit asInvoker + PerMonitorV2 manifest so Windows never triggers
    // Installer Detection UAC. On MinGW-gnu, default-manifest.o already embeds asInvoker and
    // GNU ld emits `.rsrc merge failure` if a second manifest is supplied.
    if env::var("CARGO_CFG_TARGET_ENV").as_deref() != Ok("gnu") {
        res.set_manifest(
            r#"<assembly xmlns="urn:schemas-microsoft-com:asm.v1" manifestVersion="1.0">
  <trustInfo xmlns="urn:schemas-microsoft-com:asm.v3">
    <security>
      <requestedPrivileges>
        <requestedExecutionLevel level="asInvoker" uiAccess="false" />
      </requestedPrivileges>
    </security>
  </trustInfo>
  <compatibility xmlns="urn:schemas-microsoft-com:compatibility.v1">
    <application>
      <supportedOS Id="{8e0f7a12-bfb3-4fe8-b9a5-48fd50a15a9a}"/>
    </application>
  </compatibility>
  <application xmlns="urn:schemas-microsoft-com:asm.v3">
    <windowsSettings>
      <dpiAware xmlns="http://schemas.microsoft.com/SMI/2005/WindowsSettings">true/PM</dpiAware>
      <dpiAwareness xmlns="http://schemas.microsoft.com/SMI/2016/WindowsSettings">PerMonitorV2</dpiAwareness>
    </windowsSettings>
  </application>
</assembly>"#,
        );
    }
    res.compile().expect("failed to compile Windows resources");
}

#[cfg(not(windows))]
fn embed_windows_resources(_icon_path: &Path, _version: &str) {}
