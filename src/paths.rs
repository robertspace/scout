//! Paths and program names as every OS writes them, so the rest of the code never asks which OS it runs on.

use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;

/// The real path of a file or directory. Windows answers with a `\\?\C:\…` form that PHP, Python and Node
/// refuse as a script path or a working directory: it is given back the way a user writes it.
pub fn canonical(path: &Path) -> io::Result<PathBuf> {
    let real = path.canonicalize()?;
    if cfg!(windows) {
        let text = real.to_string_lossy();
        if let Some(share) = text.strip_prefix(r"\\?\UNC\") {
            return Ok(PathBuf::from(format!(r"\\{share}")));
        }
        if let Some(local) = text.strip_prefix(r"\\?\") {
            return Ok(PathBuf::from(local));
        }
    }
    Ok(real)
}

/// A path inside a repository as symbols and answers write it: with `/`, on every OS.
pub fn slashed(path: &Path) -> String {
    let text = path.to_string_lossy();
    if cfg!(windows) { text.replace('\\', "/") } else { text.into_owned() }
}

/// The file a program name stands for. Windows starts a bare name only when it is an `.exe`, while tools installed
/// by npm (`claude`, `npm`) are `.cmd` files: the name is looked up in PATH with each extension Windows runs.
fn executable(program: &str) -> PathBuf {
    if !cfg!(windows) || Path::new(program).components().count() > 1 || Path::new(program).extension().is_some() {
        return PathBuf::from(program);
    }
    let extensions = std::env::var("PATHEXT").unwrap_or_else(|_| ".COM;.EXE;.BAT;.CMD".to_owned());
    let directories: Vec<PathBuf> = std::env::var_os("PATH").map(|path| std::env::split_paths(&path).collect()).unwrap_or_default();
    directories
        .iter()
        .flat_map(|directory| extensions.split(';').filter(|extension| !extension.is_empty()).map(move |extension| directory.join(format!("{program}{extension}"))))
        .find(|candidate| candidate.is_file())
        .unwrap_or_else(|| PathBuf::from(program))
}

/// A command for a program named as a user types it in a terminal.
pub fn command(program: &str) -> Command {
    Command::new(executable(program))
}

/// Whether the machine has this program (it answers `--version`).
pub fn present(program: &str) -> bool {
    command(program).arg("--version").output().is_ok_and(|output| output.status.success())
}
