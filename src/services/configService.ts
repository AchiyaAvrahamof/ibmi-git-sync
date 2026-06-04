import * as vscode from "vscode";

export interface SyncConfig {
  gitlabUrl: string;
  projectId: string;
  defaultBranch: string;
  token: string;
  standardsProjectId: string;
}

export class ConfigService {
  /**
   * שולף ומאמת את הגדרות התוסף.
   * כעת משתמש ב-SecretStorage לאבטחת הטוקן ואוכף HTTPS.
   */
  static async getConfig(
    context: vscode.ExtensionContext,
  ): Promise<SyncConfig> {
    const config = vscode.workspace.getConfiguration("ibmiGitSync");
    const gitlabUrl = config.get<string>("gitlabUrl");
    const projectId = config.get<string>("projectId");
    const defaultBranch = config.get<string>("defaultBranch");
    const standardsProjectId = config.get<string>("standardsProjectId") || ""; // <-- שליפת ההגדרה
    // 1. אכיפת תקשורת מוצפנת (Data in Transit Security)
    if (gitlabUrl && !gitlabUrl.toLowerCase().startsWith("https://")) {
      throw new Error(
        "Security Alert: GitLab URL must use HTTPS to prevent man-in-the-middle attacks.",
      );
    }

    if (!gitlabUrl || !projectId || !defaultBranch || !standardsProjectId) {
      throw new Error(
        "Missing GitLab configurations (URL, Project ID, Branch, Standards Projects ID). Please update settings.",
      );
    }

    // 2. שליפת הטוקן מהכספת (Secrets Management)
    const token = await context.secrets.get("gitlabToken");
    if (!token) {
      throw new Error(
        'Missing GitLab Token. Please press Ctrl+Shift+P and run "IBM i Git Sync: Set GitLab Token".',
      );
    }

    return { gitlabUrl, projectId, defaultBranch, token, standardsProjectId };
  }
}
