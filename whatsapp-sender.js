// whatsapp-sender.js
const https = require('https');

const ACCESS_TOKEN = 'EAAa2BawcX1QBTW7jjsEoG69yH1MY6ZCOir8BZCvDP1x9eJla7jY3ciEMRFQtEQFPLgw9OyDVGKzSYbH52gLF5QKmo7nWHEdTIXahZATnKOzVu7nQU7WyGluRS2jZA6TctIrml9JwYnpdrO4jXiDaCzbGXso8aP9aOyBAxqbl82P5wrhpZCbnFmefqkc6k7kjF7f8YEWDDZCOVDsDZCSR6dbkKmZCh4kT64i7Tb2fysyHvUkNu0o55QvujljlwHgKYa6PcZB9ejzDnLzTZAGUFBQDrtZA5mAvQZDZD';
const PHONE_NUMBER_ID = '1556274854225678';

async function sendWhatsAppMessage(to, text) {
    return new Promise((resolve) => {
        const cleanTo = String(to).replace(/[^\d]/g, '');
        if (!cleanTo || cleanTo.length < 8) {
            console.error('❌ شماره نامعتبر:', to);
            return resolve({ success: false, error: 'شماره نامعتبر', messageId: null });
        }

        const payload = JSON.stringify({
            messaging_product: 'whatsapp',
            to: cleanTo,
            type: 'text',
            text: { body: text }
        });

        const options = {
            hostname: 'graph.facebook.com',
            path: `/v18.0/${PHONE_NUMBER_ID}/messages`,
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${ACCESS_TOKEN}`,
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
                        const messageId = parsed.messages && parsed.messages[0] ? parsed.messages[0].id : null;
                        console.log('✅ پیام ارسال شد به', cleanTo, '| messageId:', messageId);
                        resolve({ success: true, error: null, messageId });
                    } else {
                        const errMsg = parsed.error ? parsed.error.message : `HTTP ${res.statusCode}`;
                        console.error('❌ خطای Meta API:', errMsg, '| پاسخ:', data);
                        resolve({ success: false, error: errMsg, messageId: null });
                    }
                } catch (e) {
                    console.error('❌ خطا در parse پاسخ:', e.message, '| داده:', data);
                    resolve({ success: false, error: 'پاسخ نامعتبر از Meta API', messageId: null });
                }
            });
        });

        req.on('error', (error) => {
            console.error('❌ خطای شبکه:', error.message);
            resolve({ success: false, error: error.message, messageId: null });
        });

        req.write(payload);
        req.end();
    });
}

module.exports = { sendWhatsAppMessage };
