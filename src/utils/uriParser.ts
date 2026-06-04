import * as vscode from 'vscode';

// הגדרת המבנה של הנתונים שאנחנו מחזירים
export interface IBMiMemberDetails {
    library: string;
    sourceFile: string;
    member: string;
    extension: string;
}

// הפונקציה האבסטרקטית שלנו
export function parseMemberUri(uri: vscode.Uri): IBMiMemberDetails | null {
    // מוודאים שזה באמת קובץ שנפתח מה-400
    if (uri.scheme !== 'member') {
        return null;
    }

    // פירוק הנתיב לחלקים נקיים
    const pathParts = uri.path.split('/').filter(p => p.length > 0);

    // המבנה התקין ב-Code for IBM i הוא: [LIBRARY]/[SOURCE_FILE]/[MEMBER.EXT]
    if (pathParts.length >= 3) {
        const library = pathParts[0].toUpperCase();
        const sourceFile = pathParts[1].toUpperCase(); // כאן אנחנו שולפים את ה-QCBLSRC
        
        // טיפול בחלק האחרון (שם הממבר והסיומת)
        const lastPart = pathParts[pathParts.length - 1];
        const nameParts = lastPart.split('.');
        
        const member = nameParts[0].toUpperCase();
        const extension = nameParts.length > 1 ? nameParts[1].toLowerCase() : '';

        return { library, sourceFile, member, extension };
    }

    return null; // אם הנתיב לא תואם למבנה המצופה
}