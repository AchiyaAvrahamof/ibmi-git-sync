import * as vscode from 'vscode';

export interface AIReviewResult {
    passed: boolean;
    issues: string;
}

export class AIService {
    /**
     * מבצע Code Review בעזרת המנוע של GitHub Copilot המובנה ב-VS Code
     */
    static async reviewCodeWithCopilot(codeContent: string, rulesContent: string): Promise<AIReviewResult> {
        try {
            // בקשת גישה למודל של Copilot דרך ה-API החדש של VS Code
            const models = await vscode.lm.selectChatModels({ vendor: 'copilot' });

            if (models.length === 0) {
                throw new Error("GitHub Copilot is not available. Please ensure the extension is installed and authenticated.");
            }

            // נשתמש במודל הראשון שחוזר (לרוב המודל הראשי של קופילוט)
            const model = models[0];

            // בניית הפרומפט המדויק
            const promptText = `You are an expert IBM i (AS/400) Code Reviewer (COBOL/RPGLE). Please review the following code against the team's strict standards.
                                TEAM STANDARDS:
                                ${rulesContent}
                                 SOURCE CODE:
                                ${codeContent}

                                INSTRUCTIONS:
                                You are a helpful and pragmatic code reviewer. 
                                Review the code against the standards, but BE LENIENT. Consider that this is legacy IBM i code.
                                Only set "passed": false if there is a severe violation of the core standards (like zero documentation at all or extremely dangerous code). 
                                For minor styling or legacy syntax issues, set "passed": true but gently mention them in the "issues" field as suggestions.

                                CRITICAL: The value of the "issues" field MUST be written in HEBREW (עברית).
                                Use friendly, professional Hebrew. Format as a clean bulleted list using dashes (-).
                                If passed with no major issues, write "נראה מצוין! אין הערות מיוחדות.`;

            const messages = [
                vscode.LanguageModelChatMessage.User(promptText)
            ];

            // שליחת הבקשה למודל (עם טוקן לביטול במקרה שהמשתמש סוגר את החלון)
            const chatResponse = await model.sendRequest(messages, {}, new vscode.CancellationTokenSource().token);

            // איסוף התשובה (מגיעה בזרם / Stream)
            let fullResponse = '';
            for await (const fragment of chatResponse.text) {
                fullResponse += fragment;
            }

            // ניקוי עטיפות Markdown למקרה שה-AI בכל זאת הוסיף ```json
            const cleanJsonString = fullResponse.replace(/```json/gi, '').replace(/```/g, '').trim();

            const result = JSON.parse(cleanJsonString);

            return {
                passed: Boolean(result.passed),
                issues: result.issues || "Unknown issues"
            };

        } catch (error: any) {
            console.error("Copilot Review Error:", error);
            // במקרה של קריסה של ה-AI, נעביר את המפתח כדי לא לתקוע אותו לחלוטין
            return {
                passed: true,
                issues: `Warning: AI Review failed to execute (${error.message})`
            };
        }
    }
}