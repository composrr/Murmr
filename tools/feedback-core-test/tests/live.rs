//! Sends one real report through the same code the app uses. Ignored by
//! default so normal test runs don't create GitHub issues.
use feedback_core_test::core::*;

#[test]
#[ignore]
fn send_one_real_report() {
    let dir = std::env::temp_dir().join("murmr-feedback-live-test");
    let input = Input {
        kind: Kind::Bug,
        message: "Test report from the feedback build's Rust code (please ignore). Checks the app → server → GitHub path.".into(),
        email: None,
    };
    validate(&input).unwrap();
    let id = load_or_create_install_id(&dir);
    let diag = serde_json::json!({
        "engine": "test", "backend": "CPU", "arch": std::env::consts::ARCH,
        "perf_log_tail": scrub("00:00:01  [startup] test line", None, None),
    });
    let payload = build_payload(&input, &id, "0.1.79-dev", "Windows (Rust test)", Some(diag));
    let client = client().expect("client");
    let out = post(&client, ENDPOINT, &payload);
    println!("outcome: {out:?}");
    assert!(matches!(out, Outcome::Sent { .. }), "{out:?}");
}
