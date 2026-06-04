import * as vscode from "vscode";
import * as path from "path";
import * as fs from "fs";
import { SyncManager } from "./services/syncManager";
import { ConfigService } from "./services/configService";
import { AIService } from "./services/aiService";
import { compileOnIBMi } from "./utils/ibmiApi";
import { pushToGitLab, getLastCommitInfo } from "./utils/gitlabApi";
import axios from "axios";

// פונקציית אבטחה למניעת הזרקת פקודות (Command Injection) לשרת ה-400
function sanitizeIBMiName(name: string): string {
  const cleanName = name.trim().toUpperCase();
  // מאפשר רק תווים חוקיים ב-IBM i (אותיות, מספרים, ו-@#$). מונע ; או | ורווחים.
  if (!/^[A-Z0-9@#$]{1,10}$/.test(cleanName)) {
    throw new Error(
      `Security Alert: Invalid object name "${name}". Prevents command injection.`,
    );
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
  let setTokenDisposable = vscode.commands.registerCommand(
    "ibmi-git-sync.setToken",
    async () => {
      const token = await vscode.window.showInputBox({
        prompt: "Enter your GitLab Personal Access Token",
        password: true, // מסתיר את ההקלדה במסך (כמו סיסמה)
        ignoreFocusOut: true,
      });

      if (token) {
        await context.secrets.store("gitlabToken", token);
        vscode.window.showInformationMessage(
          "GitLab Token securely stored in VS Code Vault.",
        );
      }
    },
  );
  context.subscriptions.push(setTokenDisposable);

  // ==========================================
  // הפקודה הראשית (Pipeline: Compile -> AI -> Git)
  // ==========================================
  let syncDisposable = vscode.commands.registerCommand(
    "ibmi-git-sync.syncAndCompile",
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showErrorMessage("No active file open.");
        return;
      }

      const document = editor.document;
      const fullPath = document.uri.fsPath;
      const codeContent = document.getText();

      const pathParts = fullPath.split(path.sep);
      const fileName = pathParts.pop() || "";
      const rawSourceFile = pathParts.pop() || "";
      const rawLibrary = pathParts.pop() || "";

      const fileExtension = path.extname(fileName);
      const rawMember = path.basename(fileName, fileExtension);
      const extension = fileExtension.replace(".", "");

      try {
        // אבטחת קלטים (Sanitization) לפני שממשיכים
        const library = sanitizeIBMiName(rawLibrary);
        const sourceFile = sanitizeIBMiName(rawSourceFile);
        const member = sanitizeIBMiName(rawMember);

        const gitFilePath = `${sourceFile.toLowerCase()}/${member.toLowerCase()}${fileExtension}`;

        // שליפת הגדרות מהכספת והקונפיגורציה
        const config = await ConfigService.getConfig(context);

        // בדיקת התנגשויות מול GitLab
        const canProceed = await syncManager.handleCollisions(
          config.gitlabUrl,
          config.projectId,
          config.token,
          config.defaultBranch,
          gitFilePath,
          member,
          fileExtension,
        );

        if (!canProceed) return;

        // ==========================================
        // שלב 1: קימפול מקדים בשרת ה-IBM i
        // ==========================================
        let isCompileSuccess = true;
        let compileErrorMsg = "";

        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `[1/3] Compiling ${member} on IBM i...`,
            cancellable: false,
          },
          async () => {
            try {
              await compileOnIBMi(library, sourceFile, member, extension);
            } catch (error: any) {
              isCompileSuccess = false;
              compileErrorMsg = error.message;
            }
          },
        );

        // ==========================================
        // שלב 2: AI Code Review עם Copilot
        // ==========================================
        let aiReview = { passed: true, issues: "None" };
        let aiStadartSours =
          "not found any standards.md file, use default rules";
        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `[2/3] Running AI Standards Review...`,
            cancellable: false,
          },
          async () => {
            let rulesContent =
              "Please ensure the code follows standard AS/400 best practices, is clean, and well documented.";
            let isRulesLoaded = false;

            // עדיפות ראשונה: משיכה מ-GitLab המרכזי (אם הוגדר)
            if (
              config.standardsProjectId &&
              config.standardsProjectId !== "0"
            ) {
              try {
                const response = await axios.get(
                  `${config.gitlabUrl}/api/v4/projects/${config.standardsProjectId}/repository/files/standards.md/raw?ref=main`,
                  { headers: { "PRIVATE-TOKEN": config.token } },
                );

                if (response.data) {
                  rulesContent = response.data;
                  isRulesLoaded = true;
                  aiStadartSours = "central standards.md from GitLab";
                  console.log(
                    "Central standards.md loaded successfully from GitLab.",
                  );
                }
              } catch (e) {
                console.warn(
                  "Failed to fetch central standards from GitLab. Trying local fallback...",
                );
              }
            }

            // עדיפות שנייה: קובץ מקומי ב-Workspace (אם לא הוגדר מרכזי, או שהמרכזי נכשל)
            if (!isRulesLoaded) {
              try {
                const workspaceFolders = vscode.workspace.workspaceFolders;
                if (workspaceFolders) {
                  const rulesPath = path.join(
                    workspaceFolders[0].uri.fsPath,
                    "standards.md",
                  );
                  if (fs.existsSync(rulesPath)) {
                    rulesContent = fs.readFileSync(rulesPath, "utf8");
                    console.log("Local standards.md loaded successfully.");
                    aiStadartSours = "local standards.md from workspace";
                  }
                }
              } catch (e) {
                // התעלמות בשקט - נשתמש בדיפולט שהוגדר בשורה הראשונה
                console.log(
                  "No custom standards.md found. Using default rules.",
                );
              }
            }

            // הפעלת ה-AI עם התקנון שנבחר
            aiReview = await AIService.reviewCodeWithCopilot(
              codeContent,
              rulesContent,
            );
          },
        );

        // ==========================================
        // שלב 3: צומת ההחלטה (Decision Gate)
        // ==========================================
        let forcePush = false;

        if (!isCompileSuccess || !aiReview.passed) {
          const compileStatus = isCompileSuccess ? "✅ עבר בהצלחה" : "❌ נכשל";
          const aiStatus = aiReview.passed ? "✅ עמד בתקן" : "❌ חריגות מהתקן";

          const warningMsg = `התראת איכות קוד עבור ${member} ⚠️

          קימפול: ${compileStatus}
          בדיקת AI: ${aiStatus}
          מקור התקנון: ${aiStadartSours}
          פירוט ההערות:
          ${!isCompileSuccess ? "שגיאת קימפול: " + compileErrorMsg + "\n" : ""}${!aiReview.passed ? aiReview.issues : ""}

          האם תרצה להמשיך ולדחוף את הקוד ל-GitLab בכל זאת?`;

          // הוספנו כאן את הכפתור החדש של התיקון האוטומטי
          const answer = await vscode.window.showWarningMessage(
            warningMsg,
            { modal: true },
            "כן, דחוף בכל זאת (Force Push)",
            "🤖 תקן עבורי (Copilot Chat)",
          );

          if (answer === "🤖 תקן עבורי (Copilot Chat)") {
            // בניית הפרומפט שיישלח לצ'אט - נשלב פקודה באנגלית עם רשימת ההערות כדי לקבל את הקוד הטוב ביותר
            const chatPrompt = `#editor Please refactor the current code to fix the following issues. DO NOT create a new file. Provide the complete updated code so I can apply it directly to this active editor. 

CRITICAL AS/400 RULES FOR REFACTORING:
1. Preserve exact indentation and strict column structures (e.g., COBOL Area A/B margins). Do not shift code left unnecessarily.
2. DO NOT over-comment. Add minimal, concise comments only where strictly necessary for business logic, or to add the requested Modification Log. Do not explain standard syntax.

Issues to fix:\n${aiReview.issues}`; // פתיחת חלונית הצ'אט והזרקת הפרומפט
            await vscode.commands.executeCommand("workbench.action.chat.open", {
              query: chatPrompt,
            });

            vscode.window.showInformationMessage(
              "הועבר לטיפול ב-Copilot. לאחר שתחיל את התיקון בקוד, שמור את הקובץ ולחץ שוב על הסנכרון.",
            );

            // אנחנו עוצרים כאן את הסנכרון לגיט (return) כדי לתת למפתח לתקן בניחותא
            return;
          }

          if (answer !== "כן, דחוף בכל זאת (Force Push)") {
            vscode.window.showInformationMessage(
              "הסנכרון בוטל. אנא תקן את ההערות ונסה שוב.",
            );
            return;
          }
          forcePush = true;
        }

        // ==========================================
        // שלב 4: הודעת Commit וצריבת חותמת אזהרה
        // ==========================================
        let commitMessage = await vscode.window.showInputBox({
          prompt: "Enter commit message for GitLab",
          placeHolder: `Update ${member}`,
          ignoreFocusOut: true,
        });

        if (!commitMessage) {
          vscode.window.showInformationMessage("Sync cancelled.");
          return;
        }

        if (forcePush) {
          commitMessage += `\n\n[⚠️ FORCE PUSH: This commit did not pass local quality gates]`;
          if (!isCompileSuccess)
            commitMessage += `\n- Compilation Error: ${compileErrorMsg}`;
          if (!aiReview.passed)
            commitMessage += `\n- AI Review Issues: ${aiReview.issues}`;
        }

        // ==========================================
        // שלב 5: דחיפה ל-GitLab ועדכון זיכרון
        // ==========================================
        await vscode.window.withProgress(
          {
            location: vscode.ProgressLocation.Notification,
            title: `[3/3] Pushing to GitLab...`,
            cancellable: false,
          },
          async () => {
            await pushToGitLab(
              config.gitlabUrl,
              config.projectId,
              config.token,
              config.defaultBranch,
              gitFilePath,
              codeContent,
              commitMessage,
            );

            // עדכון הזיכרון המקומי לאחר דחיפה מוצלחת למניעת התנגשויות עתידיות
            const localStateKey = `sync_state_${gitFilePath}`;
            const newCommitInfo = await getLastCommitInfo(
              config.gitlabUrl,
              config.projectId,
              config.token,
              config.defaultBranch,
              gitFilePath,
            );
            if (newCommitInfo) {
              await context.globalState.update(
                localStateKey,
                newCommitInfo.commitId,
              );
            }
          },
        );

        outputChannel.appendLine(`✓ SUCCESS: ${member} Pipeline completed.`);
        vscode.window.showInformationMessage(
          `Success! ${member} pipeline completed and synced to GitLab.`,
        );
      } catch (error: any) {
        outputChannel.clear();
        outputChannel.appendLine("=== IBM i Sync Pipeline Failed ===");
        outputChannel.appendLine(`Time: ${new Date().toLocaleTimeString()}`);
        outputChannel.appendLine("-------------------------------------------");
        outputChannel.appendLine(`Error: ${error.message}`);
        outputChannel.appendLine("-------------------------------------------");
        outputChannel.show();

        vscode.window.showErrorMessage(`Pipeline Error: ${error.message}`);
      }
    },
  );

  context.subscriptions.push(syncDisposable);
}

export function deactivate() {}
