// server.js
const express = require('express');
const app = express();
app.use(express.json());

const { startListening } = require('./firebase-listener');

// ===== تنظیمات =====
const PORT = process.env.PORT || 3000;
const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || 'my_verify_token';

// ===== Webhook Verification (GET) =====
app.get('/webhook', (req, res) => {
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode === 'subscribe' && token === VERIFY_TOKEN) {
        console.log('✅ Webhook verified');
        res.status(200).send(challenge);
    } else {
        console.log('❌ Webhook verification failed');
        res.sendStatus(403);
    }
});

// ===== Webhook Receiver (POST) =====
app.post('/webhook', (req, res) => {
    const body = req.body;

    if (body.object === 'whatsapp_business_account') {
        if (body.entry && body.entry[0].changes && body.entry[0].changes[0].value.messages) {
            const message = body.entry[0].changes[0].value.messages[0];
            const from = message.from;
            const text = message.text ? message.text.body : '';

            console.log('📩 پیام دریافتی از', from, ':', text);

            // پاسخ ساده به سلام
            if (text.toLowerCase().includes('سلام')) {
                console.log('👋 جواب سلام فرستاده می‌شود به', from);
                // اینجا می‌توانی پاسخ خودکار بدهی (اختیاری)
            }
        }
        res.sendStatus(200);
    } else {
        res.sendStatus(404);
    }
});

// ===== Health Check =====
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        service: 'whatsapp-bot',
        timestamp: Date.now()
    });
});

// ===== Test Send (برای تست دستی) =====
app.post('/test-send', async (req, res) => {
    try {
        const { to, text } = req.body;
        if (!to || !text) {
            return res.status(400).json({ error: 'to و text الزامی هستند' });
        }
        const { sendWhatsAppMessage } = require('./whatsapp-sender');
        const result = await sendWhatsAppMessage(to, text);
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// ===== شروع سرور =====
app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
});

// ===== شروع Firebase Listener =====
try {
    startListening();
} catch (error) {
    console.error('❌ خطا در شروع Firebase listener:', error);
}
