// fcm-sender.js
const https = require('https');
const { GoogleAuth } = require('google-auth-library');

let auth = null;
let projectId = null;

function initFCM() {
    try {
        const serviceAccount = JSON.parse(process.env.FCM_SERVICE_ACCOUNT);
        projectId = serviceAccount.project_id;
        auth = new GoogleAuth({
            credentials: serviceAccount,
            scopes: ['https://www.googleapis.com/auth/firebase.messaging']
        });
        console.log('✅ FCM initialized, projectId:', projectId);
    } catch (error) {
        console.error('❌ خطا در اتصال به FCM:', error.message);
    }
}

async function getAccessToken() {
    if (!auth) initFCM();
    if (!auth) throw new Error('FCM not initialized');
    const client = await auth.getClient();
    const token = await client.getAccessToken();
    return token.token;
}

async function sendFCMPush(fcmToken, title, body, data = {}) {
    return new Promise(async (resolve) => {
        try {
            const accessToken = await getAccessToken();
            if (!accessToken) {
                return resolve({ success: false, error: 'No access token' });
            }

            const payload = JSON.stringify({
                message: {
                    token: fcmToken,
                    notification: {
                        title: title,
                        body: body
                    },
                    data: data,
                    android: {
                        priority: 'high',
                        notification: {
                            sound: 'default',
                            channel_id: 'hamgam_visa_channel'
                        }
                    },
                    webpush: {
                        notification: {
                            title: title,
                            body: body,
                            icon: 'https://cdn-icons-png.flaticon.com/512/732/732200.png'
                        }
                    }
                }
            });

            const options = {
                hostname: 'fcm.googleapis.com',
                path: `/v1/projects/${projectId}/messages:send`,
                method: 'POST',
                headers: {
                    'Authorization': 'Bearer ' + accessToken,
                    'Content-Type': 'application/json',
                    'Content-Length': Buffer.byteLength(payload)
                }
            };

            const req = https.request(options, (res) => {
                let data = '';
                res.on('data', (chunk) => { data += chunk; });
                res.on('end', () => {
                    try {
                        const parsed = JSON.parse(data);
                        if (res.statusCode >= 200 && res.statusCode < 300) {
                            console.log('✅ FCM push sent:', parsed.name);
                            resolve({ success: true, error: null, data: parsed });
                        } else {
                            const errMsg = parsed.error ? parsed.error.message : `HTTP ${res.statusCode}`;
                            console.error('❌ FCM API error:', errMsg, '| data:', data);
                            resolve({ success: false, error: errMsg, data: parsed });
                        }
                    } catch (e) {
                        console.error('❌ FCM parse error:', e.message, '| data:', data);
                        resolve({ success: false, error: 'Invalid response from FCM' });
                    }
                });
            });

            req.on('error', (error) => {
                console.error('❌ FCM network error:', error.message);
                resolve({ success: false, error: error.message });
            });

            req.write(payload);
            req.end();
        } catch (error) {
            console.error('❌ FCM send error:', error.message);
            resolve({ success: false, error: error.message });
        }
    });
}

module.exports = { sendFCMPush, initFCM };