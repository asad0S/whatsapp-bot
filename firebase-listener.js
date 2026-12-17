// firebase-listener.js
const admin = require('firebase-admin');
const { sendWhatsAppMessage } = require('./whatsapp-sender');

function initFirebase() {
    try {
        const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
            databaseURL: "https://manage-wifi-default-rtdb.firebaseio.com"
        });
        console.log('✅ Firebase Admin initialized');
    } catch (error) {
        console.error('❌ خطا در اتصال به Firebase:', error.message);
        throw error;
    }
}

let previousCustomers = null;

function startListening() {
    initFirebase();
    const db = admin.database();
    const customersRef = db.ref('visa_customers');

    customersRef.on('value', async (snapshot) => {
        const data = snapshot.val() || {};
        const currentCustomers = {};

        Object.keys(data).forEach(key => {
            currentCustomers[key] = data[key];
        });

        if (previousCustomers === null) {
            previousCustomers = currentCustomers;
            console.log('📦 اولین snapshot ذخیره شد. تعداد مشتریان:', Object.keys(currentCustomers).length);
            return;
        }

        for (const key of Object.keys(currentCustomers)) {
            const newCust = currentCustomers[key];
            const oldCust = previousCustomers[key];

            if (!oldCust) {
                console.log('🆕 مشتری جدید اضافه شد:', newCust.firstName, newCust.lastName);
                continue;
            }

            if (newCust.status !== oldCust.status) {
                console.log(`🔄 تغییر وضعیت: ${newCust.firstName} ${newCust.lastName} → ${newCust.status}`);
                await handleStatusChange(key, newCust, oldCust);
            }
        }

        previousCustomers = currentCustomers;
    });

    console.log('👂 Listening to visa_customers...');
}

async function handleStatusChange(customerKey, newCust, oldCust) {
    try {
        const db = admin.database();

        if (!newCust.relatedId) {
            console.log('⚠️ مشتری relatedId ندارد → پیام نفرستاد');
            return;
        }

        const commSnapshot = await db.ref(`visa_commissions/${newCust.relatedId}`).once('value');
        const commission = commSnapshot.val();

        if (!commission) {
            console.log('⚠️ کمیشن کار پیدا نشد:', newCust.relatedId);
            return;
        }

        if (!commission.whatsappNumber || commission.whatsappNumber.trim() === '') {
            console.log('⚠️ کمیشن کار شماره واتساپ ندارد:', commission.name);
            return;
        }

        // خواندن تنظیمات وضعیت
        const settingsSnapshot = await db.ref('visa_status_settings').once('value');
        const allSettings = settingsSnapshot.val() || {};
        const statusName = newCust.status || 'ثبت اولیه';
        const statusCfg = allSettings[statusName];

        // بررسی فعال بودن
        if (statusCfg && statusCfg.enabled === false) {
            console.log(`⏸️ ارسال پیام برای وضعیت «${statusName}» غیرفعال است → پیام نفرستاد`);
            return;
        }

        // ساخت پیام
        let messageText;
        if (statusCfg && statusCfg.message && statusCfg.message.trim() !== '') {
            messageText = buildMessageFromTemplate(statusCfg.message, newCust, commission);
        } else {
            messageText = buildDefaultMessage(newCust, commission);
        }

        // ارسال
        const result = await sendWhatsAppMessage(commission.whatsappNumber, messageText);

        // ذخیره لاگ
        await db.ref('visa_notifications').push({
            customerId: customerKey,
            customerName: `${newCust.firstName || ''} ${newCust.lastName || ''}`.trim(),
            trackingCode: newCust.trackingCode2 || '',
            oldStatus: oldCust.status || '',
            newStatus: statusName,
            commissionId: newCust.relatedId,
            commissionName: commission.name || '',
            whatsappNumber: commission.whatsappNumber,
            message: messageText,
            sent: result.success,
            error: result.error || null,
            sentAt: Date.now()
        });

        console.log('📨 پیام ارسال شد:', result.success ? '✅' : '❌', result.error || '');

    } catch (error) {
        console.error('❌ خطا در handleStatusChange:', error);
    }
}

function buildMessageFromTemplate(template, cust, commission) {
    const customerName = `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || 'نامشخص';
    const trackingCode = cust.trackingCode2 || '-';
    const newStatus = cust.status || '-';
    const date = cust.date || '-';
    const commissionName = commission.name || 'عزیز';

    return template
        .replace(/\{نام_کمیشن_کار\}/g, commissionName)
        .replace(/\{نام_مشتری\}/g, customerName)
        .replace(/\{کد_رهگیری\}/g, trackingCode)
        .replace(/\{وضعیت_جدید\}/g, newStatus)
        .replace(/\{تاریخ\}/g, date);
}

function buildDefaultMessage(cust, commission) {
    const customerName = `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || 'نامشخص';
    return `سلام ${commission.name || 'عزیز'}،\n${customerName} مربوط نفر شما جدیدا ${cust.status || '-'} شده است\n\nبا احترام\nربات شرکت سیاحتی همگام`;
}

module.exports = { startListening };