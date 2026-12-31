// Hindrer at Windows legger et konsollvindu på appen.
#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

fn main() {
    liturgi_lib::run()
}
