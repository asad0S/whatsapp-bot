// whatsapp-sender.js
const https = require('https');

const ACCESS_TOKEN = 'EAAa2BawcX1QBTaayDrdR2WEuVd3FkqvKCh2OK2dEFB8XqRP7OyCaeBswE6sKKFdQScvPJZCiA4TILP9deKRBuekeCkTR5zEpXTBrySbeiICULlILEdiI0RcRHZCaFAJZASof0OrwdpQD5zVeTN64ex7s1dpwtoZCOVgPWBHzfpJKnMQrQgqh8BxMcyJwRdPUsbhpDnKewHNNvLyE9wxw6qnNSiVRdfYnMZAuoWNU4N5YT8gdyJ4ZAHSpq7cZB8R0v99LAijsoomaspPQiBhdcUWZBsk2';
const PHONE_NUMBER_ID = '1554317997758109';

/**
 * ارسال پیام واتساپ با Meta Cloud API
 */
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
