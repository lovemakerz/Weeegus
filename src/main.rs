#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    weeegus_lib::prepare_environment();
    weeegus_lib::run()
}
