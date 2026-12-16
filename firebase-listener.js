// firebase-listener.js
const admin = require('firebase-admin');
const { sendWhatsAppMessage } = require('./whatsapp-sender');

// ===== اتصال به Firebase =====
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

// ===== نگهداری snapshot قبلی =====
let previousCustomers = null;

// ===== Listen به تغییرات مشتریان =====
function startListening() {
    initFirebase();
    const db = admin.database();
    const customersRef = db.ref('visa_customers');

    customersRef.on('value', async (snapshot) => {
        const data = snapshot.val() || {};
        const currentCustomers = {};

        // ساخت آبجکت از داده‌ها
        Object.keys(data).forEach(key => {
            currentCustomers[key] = data[key];
        });

        // اولین بار → فقط ذخیره کن، پیام نفرست
        if (previousCustomers === null) {
            previousCustomers = currentCustomers;
            console.log('📦 اولین snapshot ذخیره شد. تعداد مشتریان:', Object.keys(currentCustomers).length);
            return;
        }

        // مقایسه با snapshot قبلی → پیدا کردن تغییر وضعیت
        for (const key of Object.keys(currentCustomers)) {
            const newCust = currentCustomers[key];
            const oldCust = previousCustomers[key];

            // مشتری جدید → پیام نفرست (فقط اگر وضعیت از قبل داشت)
            if (!oldCust) {
                console.log('🆕 مشتری جدید اضافه شد:', newCust.firstName, newCust.lastName);
                continue;
            }

            // تغییر وضعیت؟
            if (newCust.status !== oldCust.status) {
                console.log(`🔄 تغییر وضعیت: ${newCust.firstName} ${newCust.lastName} → ${newCust.status}`);
                await handleStatusChange(key, newCust, oldCust);
            }
        }

        // به‌روزرسانی snapshot قبلی
        previousCustomers = currentCustomers;
    });

    console.log('👂 Listening to visa_customers...');
}

// ===== منطق ارسال پیام =====
async function handleStatusChange(customerKey, newCust, oldCust) {
    try {
        // 1. پیدا کردن کمیشن کار مربوطه
        if (!newCust.relatedId) {
            console.log('⚠️ مشتری relatedId ندارد → پیام نفرستاد');
            return;
        }

        const db = admin.database();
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

        // 2. ساخت متن پیام
        const messageText = buildMessage(newCust, commission);

        // 3. ارسال پیام
        const result = await sendWhatsAppMessage(commission.whatsappNumber, messageText);

        // 4. ذخیره لاگ در visa_notifications
        await db.ref('visa_notifications').push({
            customerId: customerKey,
            customerName: `${newCust.firstName || ''} ${newCust.lastName || ''}`.trim(),
            trackingCode: newCust.trackingCode2 || '',
            oldStatus: oldCust.status || '',
            newStatus: newCust.status || '',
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

// ===== ساخت متن پیام =====
function buildMessage(cust, commission) {
    const name = `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || 'نامشخص';
    const code = cust.trackingCode2 || '-';
    const status = cust.status || '-';
    const date = cust.date || '-';

    return `سلام ${commission.name || 'عزیز'}،

مشتری «${name}» با کد رهگیری ${code} به وضعیت «${status}» تغییر کرد.

تاریخ: ${date}`;
}

module.exports = { startListening };
