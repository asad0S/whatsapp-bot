// server.js
const express = require('express');
const app = express();
app.use(express.json());

// ===== CORS =====
app.use((req, res, next) => {
    res.header('Access-Control-Allow-Origin', '*');
    res.header('Access-Control-Allow-Headers', 'Content-Type');
    next();
});

const { startListening } = require('./firebase-listener');
const { sendWhatsAppMessage } = require('./whatsapp-sender');

const PORT = process.env.PORT || 3000;
const VERIFY_TOKEN = process.env.WHATSAPP_VERIFY_TOKEN || 'my_verify_token';

const AUTO_REPLY_TEXT = `کاربر گرامی،

خواهشمند است هیچ پیامی به این گفتگو ارسال نفرمایید؛ زیرا این یک ربات می‌باشد و قادر به پاسخگویی به پرسش‌های شما نیست. در صورت نیاز به برقراری ارتباط، لطفاً با همکاران شرکت تماس حاصل فرمایید.

با احترام`;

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

app.post('/webhook', async (req, res) => {
    const body = req.body;

    if (body.object === 'whatsapp_business_account') {
        try {
            const entry = body.entry && body.entry[0];
            const change = entry && entry.changes && entry.changes[0];
            const value = change && change.value;
            const messages = value && value.messages;

            if (messages && messages.length > 0) {
                for (const message of messages) {
                    const from = message.from;
                    const text = message.text ? message.text.body : '(غیرمتنی)';
                    console.log('📩 پیام دریافتی از', from, ':', text);

                    const result = await sendWhatsAppMessage(from, AUTO_REPLY_TEXT);
                    console.log('🤖 پاسخ خودکار به', from, ':', result.success ? '✅' : '❌', result.error || '');
                }
            }
        } catch (error) {
            console.error('❌ خطا در پردازش webhook:', error);
        }
        res.sendStatus(200);
    } else {
        res.sendStatus(404);
    }
});

app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        service: 'whatsapp-bot',
        timestamp: Date.now()
    });
});

app.post('/test-send', async (req, res) => {
    try {
        const { to, text } = req.body;
        if (!to || !text) {
            return res.status(400).json({ error: 'to و text الزامی هستند' });
        }
        const result = await sendWhatsAppMessage(to, text);
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

app.listen(PORT, () => {
    console.log(`🚀 Server running on port ${PORT}`);
});

try {
    startListening();
} catch (error) {
    console.error('❌ خطا در شروع Firebase listener:', error);
}