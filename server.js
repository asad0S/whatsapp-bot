
const express = require("express");
const axios = require("axios");

const app = express();
app.use(express.json());

app.get("/", (req, res) => {
  res.send("Hamgam WhatsApp Bot is running!");
});

app.get("/webhook", (req, res) => {
  const mode = req.query["hub.mode"];
  const token = req.query["hub.verify_token"];
  const challenge = req.query["hub.challenge"];

  if (
    mode === "subscribe" &&
    token === process.env.WHATSAPP_VERIFY_TOKEN
  ) {
    return res.status(200).send(challenge);
  }

  res.sendStatus(403);
});

app.post("/webhook", async (req, res) => {
  console.log("WhatsApp webhook POST received!");
  res.sendStatus(200);
  try {
    const messages =
      req.body.entry?.[0]?.changes?.[0]?.value?.messages || [];

    for (const message of messages) {
      if (
        message.type === "text" &&
        message.text.body.trim() === "سلام"
      ) {
        await axios.post(
          `https://graph.facebook.com/v26.0/${process.env.WHATSAPP_PHONE_NUMBER_ID}/messages`,
          {
            messaging_product: "whatsapp",
            to: message.from,
            type: "text",
            text: { body: "وعلیکم سلام 🌹" }
          },
          {
            headers: {
              Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`
            }
          }
        );
      }
    }
  } catch (error) {
    console.error(error.response?.data || error.message);
  }
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});
