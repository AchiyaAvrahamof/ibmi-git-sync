import axios from 'axios';

// פונקציית עזר ליצירת השהייה (Sleep)
const delay = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

export async function pushToGitLab(
    gitlabUrl: string,
    projectId: string,
    token: string,
    branch: string,
    filePath: string,
    content: string,
    commitMessage: string,
    maxRetries: number = 3 // ברירת מחדל: 3 ניסיונות
): Promise<void> {
    
    const encodedFilePath = encodeURIComponent(filePath);
    const endpoint = `${gitlabUrl}/api/v4/projects/${projectId}/repository/files/${encodedFilePath}`;

    const headers = {
        'PRIVATE-TOKEN': token,
        'Content-Type': 'application/json'
    };

    const payload = {
        branch: branch,
        content: content,
        commit_message: commitMessage
    };

    // לולאת ה-Retry
    for (let attempt = 1; attempt <= maxRetries; attempt++) {
        try {
            // ניסיון לעדכן קובץ קיים (PUT)
            await axios.put(endpoint, payload, { headers });
            console.log(`✓ GitLab: File ${filePath} updated successfully`);
            return; // סיימנו בהצלחה, יוצאים מהפונקציה
            
        } catch (error: any) {
            // אם קיבלנו שגיאת 400 (Bad Request), משמעותה שהקובץ לא קיים ואנחנו צריכים ליצור אותו
            if (error.response && error.response.status === 400) {
                try {
                    await axios.post(endpoint, payload, { headers });
                    console.log(`✓ GitLab: File ${filePath} created successfully`);
                    return; // סיימנו בהצלחה את היצירה
                } catch (postError: any) {
                    const errorMsg = postError.response?.data?.message || postError.message;
                    throw new Error(`Failed to create file in GitLab: ${errorMsg}`);
                }
            } 
            
            // אם זו שגיאת רשת (אין חיבור) או שרת GitLab נפל זמנית (שגיאות 500+)
            else if (!error.response || error.response.status >= 500) {
                if (attempt < maxRetries) {
                    console.log(`⚠ GitLab: Network error, retrying... (Attempt ${attempt + 1} of ${maxRetries})`);
                    await delay(2000); // המתנה של 2 שניות לפני הניסיון הבא
                    continue; // חזרה לתחילת הלולאה
                }
            }

            // אם הגענו לפה, מדובר בשגיאה קבועה (למשל טוקן שגוי - 401) או שנגמרו הניסיונות
            const errorMsg = error.response?.data?.message || error.message;
            const statusCode = error.response?.status || 'unknown';
            throw new Error(`GitLab API Error (${statusCode}): ${errorMsg}`);
        }
    }
}
// משיכת השם של המשתמש הנוכחי (לפי הטוקן שהוזן בהגדרות)
export async function getCurrentUserName(gitlabUrl: string, token: string): Promise<string | null> {
    try {
        const response = await axios.get(`${gitlabUrl}/api/v4/user`, {
            headers: { 'PRIVATE-TOKEN': token }
        });
        return response.data.name;
    } catch (e) {
        return null;
    }
}

export async function getLastCommitInfo(
    gitlabUrl: string,
    projectId: string,
    token: string,
    branch: string,
    filePath: string
): Promise<{ authorName: string; createdAt: string; commitId: string } | null> {
    
    const encodedFilePath = encodeURIComponent(filePath);
    const headers = { 'PRIVATE-TOKEN': token };

    try {
        console.log(`🔎 Fetching commit info for: ${filePath}`);
        
        const fileEndpoint = `${gitlabUrl}/api/v4/projects/${projectId}/repository/files/${encodedFilePath}?ref=${branch}`;
        console.log(`   File endpoint: ${fileEndpoint}`);
        
        const fileResponse = await axios.get(fileEndpoint, { headers });
        const commitId = fileResponse.data.last_commit_id;
        console.log(`   ✓ Got commit ID: ${commitId}`);

        const commitEndpoint = `${gitlabUrl}/api/v4/projects/${projectId}/repository/commits/${commitId}`;
        console.log(`   Commit endpoint: ${commitEndpoint}`);
        
        const commitResponse = await axios.get(commitEndpoint, { headers });
        const result = {
            authorName: commitResponse.data.author_name,
            createdAt: commitResponse.data.created_at,
            commitId: commitId
        };
        
        console.log(`   ✓ Commit info:`, result);
        return result;
        
    } catch (error: any) {
        if (error.response && error.response.status === 404) {
            console.log(`   ℹ️ File not found (404) - not yet in GitLab`);
            return null; 
        }
        console.error(`   ❌ Error fetching commit info:`, error.message);
        throw new Error(`Failed to check file history: ${error.message}`);
    }
}
// משיכת התוכן המלא של הקובץ מ-GitLab (לצורך השוואה)
export async function getGitLabFileContent(
    gitlabUrl: string,
    projectId: string,
    token: string,
    branch: string,
    filePath: string
): Promise<string | null> {
    const encodedFilePath = encodeURIComponent(filePath);
    try {
        const response = await axios.get(`${gitlabUrl}/api/v4/projects/${projectId}/repository/files/${encodedFilePath}?ref=${branch}`, {
            headers: { 'PRIVATE-TOKEN': token }
        });
        
        // ה-API מחזיר את הקובץ מקודד ב-Base64, אנחנו מפענחים אותו חזרה לטקסט רגיל
        return Buffer.from(response.data.content, 'base64').toString('utf8');
    } catch (error) {
        return null;
    }
}