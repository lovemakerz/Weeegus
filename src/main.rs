#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    // Processus enfant de préchauffage du registre GStreamer (voir prepare_environment).
    if std::env::args().any(|arg| arg == "--weeegus-gst-prewarm") {
        weeegus_lib::gstreamer_prewarm_process();
        return;
    }
    weeegus_lib::prepare_environment();
    weeegus_lib::run()
}
