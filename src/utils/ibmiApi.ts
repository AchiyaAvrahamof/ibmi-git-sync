import * as vscode from 'vscode';

// פונקציית עזר לניקוי הודעות השגיאה של ה-400
function cleanErrorMessage(rawError: string): string {
    if (!rawError) {
        return 'Check spool files for compilation errors.';
    }

    // פיצול המחרוזת לפי התבנית של קוד הודעה ב-IBM i (למשל: LNC1903: או CPC2198:)
    // השימוש ב- (?=...) הוא Lookahead כדי לא לחתוך את קוד השגיאה עצמו מהטקסט
    const messages = rawError.split(/(?=[A-Z]{3}[0-9]{4}:)/)
                             .map(msg => msg.trim())
                             .filter(msg => msg.length > 0);
    
    // סינון הודעות מידע (CPC) ושגיאות צדדיות של המערכת שאינן קשורות לקוד
   // סינון הודעות מערכת של ה-400 שאינן קשורות לשגיאות קימפול בקוד
    const errorMessages = messages.filter(msg => 
        !msg.startsWith('CPC') && // הודעות סיום פעולה (Completion)
        !msg.startsWith('CPD') && // הודעות דיאגנוסטיקה ואזהרות מערכת
        !msg.startsWith('CPF') && // הודעות שגיאה כלליות של מערכת ההפעלה
        !msg.startsWith('SQL')    // אזהרות של טריגרים או Pre-compiler
    );

    // אם נשארו הודעות שגיאה אמיתיות (כמו LNC של קובול או RNF של RPG), נחבר אותן יפה
    if (errorMessages.length > 0) {
        return errorMessages.join('\n');
    }

    // אם הכל סונן, נחזיר את המחרוזת המקורית כדי לא לאבד מידע בטעות
    return rawError;
}

export async function compileOnIBMi(library: string, sourceFile: string, member: string, extension: string): Promise<void> {
    
    const ibmiExt = vscode.extensions.getExtension('halcyontechltd.code-for-ibmi');
    if (!ibmiExt) {
        throw new Error("Code for IBM i extension is not installed.");
    }
    
    const api = ibmiExt.isActive ? ibmiExt.exports : await ibmiExt.activate();
    
    const connection = api?.instance?.getConnection();
    if (!connection) {
        throw new Error("Not connected to IBM i. Please connect first.");
    }

    const ext = extension.toLowerCase();
    let compileCmd = '';
    
    switch (ext) {
        // ILE COBOL
        case 'cblle':
        case 'sqlcblle':
            compileCmd = `CRTBNDCBL PGM(${library}/${member}) SRCFILE(${library}/${sourceFile}) SRCMBR(${member}) REPLACE(*YES)`;
            break;
            
        // OPM COBOL
        case 'cbl':
        case 'sqlcbl':
            compileCmd = `CRTCBLPGM PGM(${library}/${member}) SRCFILE(${library}/${sourceFile}) SRCMBR(${member}) REPLACE(*YES)`;
            break;
            
        // ILE RPG
        case 'rpgle':
        case 'sqlrpgle':
            compileCmd = `CRTBNDRPG PGM(${library}/${member}) SRCFILE(${library}/${sourceFile}) SRCMBR(${member}) REPLACE(*YES)`;
            break;
            
        // OPM RPG
        case 'rpg':
        case 'sqlrpg':
            compileCmd = `CRTRPGPGM PGM(${library}/${member}) SRCFILE(${library}/${sourceFile}) SRCMBR(${member}) REPLACE(*YES)`;
            break;
            
        // CL Programs
        case 'clp':
            compileCmd = `CRTCLPGM PGM(${library}/${member}) SRCFILE(${library}/${sourceFile}) SRCMBR(${member}) REPLACE(*YES)`;
            break;
            
        case 'clle':
            compileCmd = `CRTBNDCL PGM(${library}/${member}) SRCFILE(${library}/${sourceFile}) SRCMBR(${member}) REPLACE(*YES)`;
            break;

        
        // מסכים ודוחות (תומכים בדריסה)
        case 'dspf':
            compileCmd = `CRTDSPF FILE(${library}/${member}) SRCFILE(${library}/${sourceFile}) SRCMBR(${member}) REPLACE(*YES)`;
            break;
            
        case 'prtf':
            compileCmd = `CRTPRTF FILE(${library}/${member}) SRCFILE(${library}/${sourceFile}) SRCMBR(${member}) REPLACE(*YES)`;
            break;

        // קבצי נתונים (DDS - לא תומכים בדריסה אוטומטית)
        case 'pf':
            compileCmd = `CRTPF FILE(${library}/${member}) SRCFILE(${library}/${sourceFile}) SRCMBR(${member})`;
            break;
            
        case 'lf':
            compileCmd = `CRTLF FILE(${library}/${member}) SRCFILE(${library}/${sourceFile}) SRCMBR(${member})`;
            break;
            
        // טבלאות SQL (הרצת סקריפט)
        case 'sql':
            compileCmd = `RUNSQLSTM SRCFILE(${library}/${sourceFile}) SRCMBR(${member}) COMMIT(*NONE)`;
            break;
        // Default fallback
        default:
            compileCmd = `CRTBNDPGM PGM(${library}/${member}) SRCFILE(${library}/${sourceFile}) SRCMBR(${member}) REPLACE(*YES)`; 
            break;
    }

    const result = await connection.runCommand({
        command: compileCmd,
        environment: 'ile'
    });

    // שימוש בפונקציית הניקוי החדשה שלנו כאן:
    if (result.code !== 0) {
        const cleanError = cleanErrorMessage(result.stderr || '');
        throw new Error(cleanError); // הורדנו את הקידומת המיותרת כדי שיהיה יותר קריא
    }
}