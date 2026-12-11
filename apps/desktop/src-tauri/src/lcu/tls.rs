//! TLS for the LCU: trust only Riot's public LCU root (`certs/riotgames.pem`), never the system store, and only
//! ever used for `127.0.0.1`. The client's leaf cert (CN `rclient`, SAN `127.0.0.1`) chains to it, so normal
//! chain + hostname verification passes; nothing is bypassed.

use std::sync::{Arc, OnceLock};

use rustls::pki_types::{CertificateDer, pem::PemObject};
use rustls::{ClientConfig, RootCertStore};

const RIOT_ROOT_PEM: &[u8] = include_bytes!("../../certs/riotgames.pem");

pub fn client_config() -> Arc<ClientConfig> {
    static CONFIG: OnceLock<Arc<ClientConfig>> = OnceLock::new();
    CONFIG
        .get_or_init(|| {
            let mut roots = RootCertStore::empty();
            for cert in CertificateDer::pem_slice_iter(RIOT_ROOT_PEM) {
                roots
                    .add(cert.expect("bundled riotgames.pem parses"))
                    .expect("bundled riotgames.pem is a valid root");
            }
            // ring (already in the tree via the updater) has no post-quantum key exchange, hence deprecated; this
            // is loopback-only traffic to the League client, so PQ adds nothing and aws-lc-rs isn't worth its build.
            #[allow(deprecated)]
            let provider = rustls::crypto::ring::default_provider();
            let config = ClientConfig::builder_with_provider(Arc::new(provider))
                .with_safe_default_protocol_versions()
                .expect("ring supports the default TLS versions")
                .with_root_certificates(roots)
                .with_no_client_auth();
            Arc::new(config)
        })
        .clone()
}

#[cfg(test)]
mod tests {
    #[test]
    fn bundled_root_loads() {
        // Panics if the pem is missing or invalid.
        let _ = super::client_config();
    }
}
