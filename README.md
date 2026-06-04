# IBM i Git Sync 🚀

A Visual Studio Code extension designed for IBM i (AS/400) developers.
This tool bridges the gap between traditional IBM i development and modern Git-based workflows, providing a seamless, single-click solution for syncing code to GitLab and compiling it on the server.

## Features ✨

* **One-Click Sync & Compile:** Push your local AS/400 source code directly to GitLab and trigger a compilation on the server with a single shortcut (`Ctrl+Shift+S`).
* **Smart Collision Detection:** Automatically detects if another developer has modified the file in GitLab since your last sync. Prevents accidental overwrites of your team's work.
* **Built-in Diff Tool:** If a conflict is detected, easily compare the remote GitLab version with your local AS/400 version side-by-side before deciding how to proceed.
* **Intelligent Compilation:** Automatically identifies the object type (e.g., `CBLLE`, `RPGLE`, `PF`, `DSPF`) and runs the correct compile command (`CRTBNDCBL`, `CRTBNDRPG`, `CRTPF`, etc.) on the IBM i.
* **Clean Error Reporting:** Filters out noisy system messages (CPC, CPD) and displays only relevant compiler errors (e.g., LNC, RNF) in a dedicated Output Channel.
* **Status Bar Integration:** A sleek, non-intrusive UI experience for resolving conflicts and pushing resolved code.

## Security First 🛡️

We take enterprise data protection seriously. This extension implements strict security measures:
* **Secret Management:** Your GitLab Personal Access Token is never stored in plain text or in your `settings.json`. It is securely encrypted and stored inside your operating system's native credential vault using VS Code's `SecretStorage` API.
* **Encrypted Transit:** The extension rigorously enforces **HTTPS** for all GitLab API communications to prevent man-in-the-middle (MITM) attacks.
* **Command Injection Prevention:** All IBM i object names (Library, Source File, Member) are strictly sanitized. The extension blocks any special characters (like `;` or `|`) before passing commands to the server, neutralizing command injection vulnerabilities.

## Prerequisites 📋

Before using this extension, ensure you have the following:

1. **Visual Studio Code** (v1.60.0 or higher) installed.
2. **Code for IBM i** extension installed and connected to your IBM i system.
3. A **GitLab Personal Access Token** with `api` and `read_repository` scopes.
4. The **GitLab Project ID** of the repository where you want to sync your code.

## Installation 📦

### From VSIX (Recommended for Team Distribution)
1. Download the `ibmi-git-sync-x.x.x.vsix` file.
2. Open VS Code.
3. Go to the Extensions view (`Ctrl+Shift+X`).
4. Click the `...` menu in the top right corner of the Extensions view.
5. Select **Install from VSIX...**
6. Locate and select the downloaded `.vsix` file.

### Local Development Setup
1. Clone this repository.
2. Run `npm install` in the terminal to install dependencies.
3. Press `F5` to open a new VS Code window with the extension loaded for debugging.

## Configuration ⚙️

You need to configure the extension in two steps:

**Step 1: Workspace Settings**
1. Open VS Code Settings (`Ctrl+,`).
2. Search for `IBM i Git Sync`.
3. Fill in the following mandatory fields:
   * **GitLab URL:** The base URL of your GitLab instance (Must start with `https://`).
   * **Project ID:** The numeric ID of your GitLab project (found on the project's homepage).
   * **Default Branch:** The branch you want to push to (e.g., `main` or `develop`).

**Step 2: Secure Token Storage**
1. Open the VS Code Command Palette (`Ctrl+Shift+P`).
2. Search for and run the command: **`IBM i Git Sync: Set GitLab Token`**.
3. Paste your GitLab token when prompted and hit Enter. It is now saved in the secure vault.

## Usage 🛠️

1. Connect to your IBM i system using the **Code for IBM i** extension.
2. Open a source file (e.g., `HH.CBLLE`) from your library.
3. Make your changes in the editor.
4. Press `Ctrl+Shift+S` (or run `IBM i: Sync & Compile` from the Command Palette).
5. Enter a brief commit message when prompted.
6. The extension will:
   * Check for conflicts.
   * Push the code to GitLab.
   * Compile the code on the IBM i.
   * Notify you of success or show the error log in the Output Channel.

### Conflict Resolution Flow 🔀
If the extension detects that the file in GitLab was modified by someone else (or if you modified it from a different machine without syncing), it will alert you to prevent data loss:

1. Click **Compare (Diff)** in the warning dialog.
2. VS Code will open a split-screen Diff Editor:
   * **Left Side:** The remote code currently in GitLab.
   * **Right Side:** Your local AS/400 code.
3. Review the changes and make any necessary adjustments to your local code on the right.
4. Once resolved, click the **`☁️ Push Resolved`** button that appears in the bottom Status Bar.
5. The extension will automatically bypass the warning, force the push, and compile.

## Architecture Highlights 🏗️

This extension is built with a clean, modular architecture:
* **`ConfigService`:** Manages configurations and OS-level secret storage securely.
* **`SyncManager`:** Handles the complex business logic of state management, collision detection, and UX flow.
* **`GitLab API Utility`:** Interacts with the GitLab v4 API for fetching history and pushing code.
* **`IBM i API Utility`:** Wraps the `Code for IBM i` execution commands and provides smart compilation rules.

## Contributing 🤝

Contributions, issues, and feature requests are welcome!

1. Fork the repository.
2. Create your feature branch (`git checkout -b feature/AmazingFeature`).
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`).
4. Push to the branch (`git push origin feature/AmazingFeature`).
5. Open a Pull Request.

## License 📄

This project is proprietary and confidential. Unauthorized copying or distribution is strictly prohibited.