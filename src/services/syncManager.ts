import * as vscode from 'vscode';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { getCurrentUserName, getLastCommitInfo, getGitLabFileContent, pushToGitLab } from '../utils/gitlabApi';
import { compileOnIBMi } from '../utils/ibmiApi';

export class SyncManager {
    private context: vscode.ExtensionContext;
    private filesPendingResolution: Set<string>;
    private resolveStatusBar: vscode.StatusBarItem;

    constructor(context: vscode.ExtensionContext) {
        this.context = context;
        this.filesPendingResolution = new Set<string>();
        
        // יצירת הכפתור האלגנטי שלנו ב-Status Bar
        this.resolveStatusBar = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
        this.resolveStatusBar.text = "$(cloud-upload) Push Resolved";
        this.resolveStatusBar.tooltip = "Push your resolved code to GitLab and compile";
        this.context.subscriptions.push(this.resolveStatusBar);
    }

    /**
     * בודקת התנגשויות ומנהלת את החוויה של מסך ההשוואה.
     * מחזירה true אם אפשר להמשיך לסנכרון, ו-false אם התהליך נעצר.
     */
    public async handleCollisions(
        gitlabUrl: string, projectId: string, token: string, branch: string, 
        gitFilePath: string, member: string, fileExtension: string
    ): Promise<boolean> {
        
        const localStateKey = `sync_state_${gitFilePath}`;

        // אם אנחנו אחרי אישור מפתח - מנקים ומאשרים המשך
        if (this.filesPendingResolution.has(gitFilePath)) {
            this.filesPendingResolution.delete(gitFilePath);
            this.resolveStatusBar.hide();
            return true;
        }

        try {
            console.log(`🔍 Collision check: ${gitFilePath}`);
            const currentUserName = await getCurrentUserName(gitlabUrl, token);
            console.log(`👤 Current user: ${currentUserName}`);
            
            const lastCommit = await getLastCommitInfo(gitlabUrl, projectId, token, branch, gitFilePath);
            console.log(`📝 Last commit info:`, lastCommit);
            
            const lastKnownCommitId = this.context.globalState.get<string>(localStateKey);
            console.log(`💾 Last known commit ID (local): ${lastKnownCommitId}`);

            if (lastCommit) {
                let collisionWarning = '';

                if (currentUserName && lastCommit.authorName !== currentUserName) {
                    collisionWarning = `was last updated by someone else (${lastCommit.authorName})`;
                } else if (lastKnownCommitId && lastKnownCommitId !== lastCommit.commitId) {
                    collisionWarning = `was modified from another computer or session`;
                } else if (!lastKnownCommitId) {
                    collisionWarning = `exists on GitLab, but this PC has no sync history for it`;
                }

                if (collisionWarning !== '') {
                    const lastEditDate = new Date(lastCommit.createdAt).toLocaleString('en-GB');
                    console.log(`⚠️ Collision detected: ${collisionWarning}`);
                    
                    const answer = await vscode.window.showWarningMessage(
                        `Git Conflict: ${member} ${collisionWarning} on ${lastEditDate}.`,
                        'Force Overwrite',
                        'Compare (Diff)',
                        'Cancel'
                    );

                    if (answer === 'Compare (Diff)') {
                        const remoteContent = await getGitLabFileContent(gitlabUrl, projectId, token, branch, gitFilePath);
                        
                        if (remoteContent !== null) {
                            const tempFilePath = path.join(os.tmpdir(), `GITLAB_${member}${fileExtension}`);
                            fs.writeFileSync(tempFilePath, remoteContent);

                            const remoteUri = vscode.Uri.file(tempFilePath);
                            const localUri = vscode.window.activeTextEditor!.document.uri; 
                            
                            await vscode.commands.executeCommand('vscode.diff', remoteUri, localUri, `GitLab ↔ Local (AS/400)`);

                            // מפעילים את הכפתור ב-UX להמשך התהליך
                            this.filesPendingResolution.add(gitFilePath);
                            this.resolveStatusBar.command = 'ibmi-git-sync.syncAndCompile';
                            this.resolveStatusBar.show();
                        } else {
                            vscode.window.showErrorMessage('Failed to fetch remote content for comparison.');
                        }
                        return false; // עוצרים את התהליך הראשי
                    }

                    if (answer !== 'Force Overwrite') {
                        vscode.window.showInformationMessage('Sync cancelled to prevent data loss.');
                        return false;
                    }
                }
            } else {
                console.log(`ℹ️ File not yet in GitLab - will create new commit`);
            }
            
            console.log(`✅ Collision check passed - proceeding with sync`);
            return true;
        } catch (error: any) {
            console.error(`❌ Collision check error:`, error);
            vscode.window.showErrorMessage(`Collision check failed: ${error.message}`);
            return false;
        }
    }

    /**
     * מבצעת את הדחיפה, מעדכנת את הזיכרון, ומפעילה את הקימפול
     */
    public async executeSyncAndCompile(
        gitlabUrl: string, projectId: string, token: string, branch: string,
        gitFilePath: string, codeContent: string, commitMessage: string,
        library: string, sourceFile: string, member: string, extension: string,
        progress: vscode.Progress<{ message?: string }>
    ): Promise<void> {
        
        const localStateKey = `sync_state_${gitFilePath}`;

        try {
            // 1. שמירה ל-GitLab
            progress.report({ message: 'Pushing to GitLab...' });
            console.log(`📤 Step 1: Pushing ${gitFilePath} to GitLab...`);
            console.log(`   Branch: ${branch}`);
            console.log(`   Commit message: ${commitMessage}`);
            
            await pushToGitLab(gitlabUrl, projectId, token, branch, gitFilePath, codeContent, commitMessage);
            console.log(`✅ GitLab push successful`);
            
            // 2. עדכון הזיכרון המקומי
            console.log(`💾 Step 2: Updating local memory...`);
            const newCommitInfo = await getLastCommitInfo(gitlabUrl, projectId, token, branch, gitFilePath);
            
            if (newCommitInfo) {
                console.log(`   New commit ID: ${newCommitInfo.commitId}`);
                console.log(`   Author: ${newCommitInfo.authorName}`);
                await this.context.globalState.update(localStateKey, newCommitInfo.commitId);
                console.log(`✅ Local memory updated`);
            } else {
                console.warn(`⚠️ Warning: Could not retrieve new commit info after push`);
            }

            // 3. קימפול ב-400
            progress.report({ message: 'Compiling on IBM i...' });
            console.log(`🔨 Step 3: Compiling on IBM i...`);
            console.log(`   Library: ${library}`);
            console.log(`   Source File: ${sourceFile}`);
            console.log(`   Member: ${member}`);
            console.log(`   Extension: ${extension}`);
            
            await compileOnIBMi(library, sourceFile, member, extension);
            console.log(`✅ Compilation successful`);
            
        } catch (error: any) {
            const errorMsg = error.message || 'Unknown error occurred';
            console.error(`❌ Sync and Compile failed:`, error);
            throw new Error(`Sync and Compile failed: ${errorMsg}`);
        }
    }

    /**
     * פונקציית ניקוי לשחרור נעילות במקרה של שגיאה
     */
    public cleanup(gitFilePath: string): void {
        this.resolveStatusBar.hide();
        this.filesPendingResolution.delete(gitFilePath);
    }
}