
const { onRequest } = require("firebase-functions/https");
const { defineSecret } = require("firebase-functions/params");
const axios = require("axios");

const WHATSAPP_TOKEN = defineSecret("WHATSAPP_TOKEN");
const WHATSAPP_PHONE_NUMBER_ID = defineSecret("WHATSAPP_PHONE_NUMBER_ID");
const WHATSAPP_VERIFY_TOKEN = defineSecret("WHATSAPP_VERIFY_TOKEN");

exports.whatsappWebhook = onRequest(
  {
    secrets: [
      WHATSAPP_TOKEN,
      WHATSAPP_PHONE_NUMBER_ID,
      WHATSAPP_VERIFY_TOKEN
    ]
  },
  async (req, res) => {
    // تأیید اتصال Webhook توسط Meta
    if (req.method === "GET") {
      const mode = req.query["hub.mode"];
      const token = req.query["hub.verify_token"];
      const challenge = req.query["hub.challenge"];

      if (
        mode === "subscribe" &&
        token === WHATSAPP_VERIFY_TOKEN.value()
      ) {
        return res.status(200).send(challenge);
      }

      return res.sendStatus(403);
    }

    // دریافت پیام‌های واتساپ
    if (req.method === "POST") {
      try {
        const entry = req.body.entry || [];

        for (const item of entry) {
          for (const change of item.changes || []) {
            const value = change.value;
            const messages = value.messages || [];

            for (const message of messages) {
              if (
                message.type === "text" &&
                message.text.body.trim() === "سلام"
              ) {
                const sender = message.from;

                await axios.post(
                  `https://graph.facebook.com/v26.0/${WHATSAPP_PHONE_NUMBER_ID.value()}/messages`,
                  {
                    messaging_product: "whatsapp",
                    to: sender,
                    type: "text",
                    text: {
                      body: "وعلیکم سلام 🌹"
                    }
                  },
                  {
                    headers: {
                      Authorization: `Bearer ${WHATSAPP_TOKEN.value()}`,
                      "Content-Type": "application/json"
                    }
                  }
                );
              }
            }
          }
        }

        return res.sendStatus(200);
      } catch (error) {
        console.error("WhatsApp error:", error.response?.data || error.message);
        return res.sendStatus(500);
      }
    }

    return res.sendStatus(405);
  }
);
