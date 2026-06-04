import * as vscode from 'vscode';
import * as path from 'path';
import { SyncManager } from './services/syncManager';
import { ConfigService } from './services/configService';

// פונקציית אבטחה למניעת הזרקת פקודות (Command Injection) לשרת ה-400
function sanitizeIBMiName(name: string): string {
    const cleanName = name.trim().toUpperCase();
    // מאפשר רק תווים חוקיים ב-IBM i (אותיות, מספרים, ו-@#$). מונע ; או | ורווחים.
    if (!/^[A-Z0-9@#$]{1,10}$/.test(cleanName)) {
        throw new Error(`Security Alert: Invalid object name "${name}". Prevents command injection.`);
    }
    return cleanName;
}

export function activate(context: vscode.ExtensionContext) {
    const outputChannel = vscode.window.createOutputChannel("IBM i Git Sync");
    context.subscriptions.push(outputChannel);
    const syncManager = new SyncManager(context);

    // ==========================================
    // פקודה חדשה: שמירת הטוקן בצורה מאובטחת בכספת
    // ==========================================
    let setTokenDisposable = vscode.commands.registerCommand('ibmi-git-sync.setToken', async () => {
        const token = await vscode.window.showInputBox({
            prompt: 'Enter your GitLab Personal Access Token',
            password: true, // מסתיר את ההקלדה במסך (כמו סיסמה)
            ignoreFocusOut: true
        });

        if (token) {
            await context.secrets.store('gitlabToken', token);
            vscode.window.showInformationMessage('GitLab Token securely stored in VS Code Vault.');
        }
    });
    context.subscriptions.push(setTokenDisposable);

    // ==========================================
    // הפקודה הראשית (Sync & Compile)
    // ==========================================
    let syncDisposable = vscode.commands.registerCommand('ibmi-git-sync.syncAndCompile', async () => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) {
            vscode.window.showErrorMessage('No active file open.');
            return;
        }

        const document = editor.document;
        const fullPath = document.uri.fsPath;

        const pathParts = fullPath.split(path.sep);
        const fileName = pathParts.pop() || '';
        const rawSourceFile = pathParts.pop() || '';
        const rawLibrary = pathParts.pop() || '';
        
        const fileExtension = path.extname(fileName);
        const rawMember = path.basename(fileName, fileExtension);
        const extension = fileExtension.replace('.', '');

        try {
            // אבטחת קלטים (Sanitization) לפני שממשיכים
            const library = sanitizeIBMiName(rawLibrary);
            const sourceFile = sanitizeIBMiName(rawSourceFile);
            const member = sanitizeIBMiName(rawMember);

            const gitFilePath = `${sourceFile.toLowerCase()}/${member.toLowerCase()}${fileExtension}`;

            // שליפת הגדרות (עכשיו מחכה לכספת)
            const config = await ConfigService.getConfig(context);

            const canProceed = await syncManager.handleCollisions(
                config.gitlabUrl, config.projectId, config.token, config.defaultBranch, 
                gitFilePath, member, fileExtension
            );
            
            if (!canProceed) return;

            const commitMessage = await vscode.window.showInputBox({
                prompt: 'Enter commit message for GitLab',
                placeHolder: `Update ${member}`,
                ignoreFocusOut: true
            });

            if (!commitMessage) {
                vscode.window.showInformationMessage('Sync cancelled.');
                return;
            }

            await vscode.window.withProgress({
                location: vscode.ProgressLocation.Notification,
                title: `Syncing and Compiling ${member}...`,
                cancellable: false
            }, async (progress) => {
                const codeContent = document.getText();
                
                await syncManager.executeSyncAndCompile(
                    config.gitlabUrl, config.projectId, config.token, config.defaultBranch,
                    gitFilePath, codeContent, commitMessage,
                    library, sourceFile, member, extension, progress
                );

                outputChannel.appendLine(`✓ SUCCESS: ${member} synced to GitLab and compiled on IBM i.`);
                vscode.window.showInformationMessage(`Success! ${member} synced to GitLab and compiled on IBM i.`);
            });

        } catch (error: any) {
            outputChannel.clear();
            outputChannel.appendLine("=== IBM i Sync & Compile Process Failed ===");
            outputChannel.appendLine(`Time: ${new Date().toLocaleTimeString()}`);
            outputChannel.appendLine("-------------------------------------------");
            outputChannel.appendLine(`Error: ${error.message}`);
            outputChannel.appendLine("-------------------------------------------");
            outputChannel.appendLine("Check your:");
            outputChannel.appendLine("1. GitLab URL and Project ID (settings)");
            outputChannel.appendLine("2. GitLab Personal Access Token validity");
            outputChannel.appendLine("3. IBM i connection status");
            outputChannel.appendLine("4. File path and object names");
            outputChannel.show();

            vscode.window.showErrorMessage(error.message);
        }
    });

    context.subscriptions.push(syncDisposable);
}

export function deactivate() {}