// firebase-listener.js
const admin = require('firebase-admin');
const { sendWhatsAppMessage } = require('./whatsapp-sender');
const { sendFCMPush, initFCM } = require('./fcm-sender');

function initFirebase() {
    try {
        const serviceAccount = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT);
        admin.initializeApp({
            credential: admin.credential.cert(serviceAccount),
            databaseURL: "https://manage-wifi-default-rtdb.firebaseio.com"
        });
        console.log('✅ Firebase Admin initialized');
        const testRef = admin.database().ref('.info/connected');
        testRef.on('value', (snap) => {
            console.log('🔌 Firebase connected:', snap.val());
        });
    } catch (error) {
        console.error('❌ خطا در اتصال به Firebase:', error.message);
        throw error;
    }
}

let previousCustomers = null;

function startListening() {
    initFirebase();
    initFCM();
    const db = admin.database();

    const customersRef = db.ref('visa_customers');
    customersRef.on('value', async (snapshot) => {
        const data = snapshot.val() || {};
        const currentCustomers = {};
        Object.keys(data).forEach(key => { currentCustomers[key] = data[key]; });

        if (previousCustomers === null) {
            previousCustomers = currentCustomers;
            console.log('📦 اولین snapshot ذخیره شد. تعداد مشتریان:', Object.keys(currentCustomers).length);
            return;
        }

        console.log('📊 تغییر در visa_customers | کل:', Object.keys(currentCustomers).length, '| قبلی:', Object.keys(previousCustomers).length);

        // ===== لاگ دیباگ دقیق =====
        for (const key of Object.keys(currentCustomers)) {
            const newCust = currentCustomers[key];
            const oldCust = previousCustomers[key];
            if (!oldCust) continue;
            const changes = [];
            if (newCust.status !== oldCust.status) changes.push('status: ' + oldCust.status + ' → ' + newCust.status);
            if (newCust.relatedId !== oldCust.relatedId) changes.push('relatedId: ' + oldCust.relatedId + ' → ' + newCust.relatedId);
            if (newCust.hasCard !== oldCust.hasCard) changes.push('hasCard: ' + oldCust.hasCard + ' → ' + newCust.hasCard);
            if (newCust.hasProblem !== oldCust.hasProblem) changes.push('hasProblem: ' + oldCust.hasProblem + ' → ' + newCust.hasProblem);
            if (newCust.cardCanceled !== oldCust.cardCanceled) changes.push('cardCanceled: ' + oldCust.cardCanceled + ' → ' + newCust.cardCanceled);
            if (changes.length > 0) {
                console.log('🔍 تغییرات مشتری', key, ':', changes.join(' | '));
            }
        }
        // ========================

        for (const key of Object.keys(currentCustomers)) {
            const newCust = currentCustomers[key];
            const oldCust = previousCustomers[key];
            if (!oldCust) {
                console.log('🆕 مشتری جدید:', newCust.firstName, newCust.lastName);
                continue;
            }

            if (newCust.status !== oldCust.status) {
                console.log(`🔄 تغییر وضعیت: ${newCust.firstName} ${newCust.lastName} → ${newCust.status}`);
                await handleStatusChange(key, newCust, oldCust);
            }

            for (const flagKey of ['hasCard', 'hasProblem', 'cardCanceled']) {
                if (newCust[flagKey] === true && oldCust[flagKey] !== true) {
                    console.log(`🚩 تیک فعال شد: ${flagKey} برای ${newCust.firstName} ${newCust.lastName}`);
                    await handleFlagChange(key, newCust, flagKey);
                }
            }
        }
        previousCustomers = currentCustomers;
    });

    const broadcastRef = db.ref('visa_broadcast_queue');
    broadcastRef.on('child_added', async (snapshot) => {
        const item = snapshot.val();
        if (!item || item.status !== 'pending') return;
        console.log('📢 پیام گروهی جدید:', item.commissionName);
        const result = await sendWhatsAppMessage(item.whatsappNumber, item.message);
        await snapshot.ref.update({
            status: result.success ? 'sent' : 'failed',
            sentAt: Date.now(),
            error: result.error || null
        });
        await db.ref('visa_notifications').push({
            type: 'broadcast',
            commissionId: item.commissionId,
            commissionName: item.commissionName,
            whatsappNumber: item.whatsappNumber,
            message: item.message,
            sent: result.success,
            error: result.error || null,
            sentAt: Date.now()
        });
        console.log('📨 نتیجه ارسال گروهی:', result.success ? '✅' : '❌', result.error || '');

        try {
            const commSnap = await db.ref(`visa_commissions/${item.commissionId}`).once('value');
            const comm = commSnap.val();
            if (comm && comm.fcmToken) {
                const fcmResult = await sendFCMPush(comm.fcmToken, '📢 خبر جدید', item.message, { type: 'broadcast' });
                console.log('📱 FCM push for broadcast:', fcmResult.success ? '✅' : '❌', fcmResult.error || '');
            } else {
                console.log('⚠️ FCM token برای کمیشن کار موجود نیست');
            }
        } catch(e) { console.error('FCM error:', e); }
    });

    console.log('👂 Listening to visa_customers & visa_broadcast_queue...');
}

async function handleStatusChange(customerKey, newCust, oldCust) {
    try {
        const db = admin.database();
        if (!newCust.relatedId) { console.log('⚠️ مشتری relatedId ندارد'); return; }
        const commSnap = await db.ref(`visa_commissions/${newCust.relatedId}`).once('value');
        const commission = commSnap.val();
        if (!commission) { console.log('⚠️ کمیشن کار پیدا نشد:', newCust.relatedId); return; }

        const settingsSnap = await db.ref('visa_status_settings').once('value');
        const allSettings = settingsSnap.val() || {};
        const statusName = newCust.status || 'ثبت اولیه';
        const cfg = allSettings[statusName];

        if (cfg && cfg.enabled === false) { console.log('⏸️ غیرفعال برای وضعیت', statusName); return; }

        let messageText;
        if (cfg && cfg.message && cfg.message.trim() !== '') messageText = buildMessageFromTemplate(cfg.message, newCust, commission);
        else messageText = buildDefaultStatusMessage(newCust, commission);

        const result = await sendWhatsAppMessage(commission.whatsappNumber, messageText);

        await db.ref('visa_notifications').push({
            type: 'status',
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
        console.log('📨 پیام وضعیت:', result.success ? '✅' : '❌', result.error || '');

        try {
            if (commission.fcmToken) {
                const title = '🔄 تغییر وضعیت';
                const fcmResult = await sendFCMPush(commission.fcmToken, title, messageText, { type: 'status' });
                console.log('📱 FCM push for status:', fcmResult.success ? '✅' : '❌', fcmResult.error || '');
            } else {
                console.log('⚠️ FCM token برای کمیشن کار موجود نیست');
            }
        } catch(e) { console.error('FCM error:', e); }
    } catch (e) { console.error('❌ خطا در handleStatusChange:', e); }
}

async function handleFlagChange(customerKey, cust, flagKey) {
    try {
        const db = admin.database();
        if (!cust.relatedId) { console.log('⚠️ مشتری relatedId ندارد'); return; }
        const commSnap = await db.ref(`visa_commissions/${cust.relatedId}`).once('value');
        const commission = commSnap.val();
        if (!commission) { console.log('⚠️ کمیشن کار پیدا نشد:', cust.relatedId); return; }

        const flagSnap = await db.ref('visa_flag_settings').once('value');
        const flagSettings = flagSnap.val() || {};
        const cfg = flagSettings[flagKey];

        if (cfg && cfg.enabled === false) { console.log('⏸️ غیرفعال برای flag', flagKey); return; }

        let messageText;
        if (cfg && cfg.message && cfg.message.trim() !== '') messageText = buildMessageFromTemplate(cfg.message, cust, commission);
        else messageText = buildDefaultFlagMessage(cust, commission, flagKey);

        const result = await sendWhatsAppMessage(commission.whatsappNumber, messageText);

        await db.ref('visa_notifications').push({
            type: 'flag',
            flagKey: flagKey,
            customerId: customerKey,
            customerName: `${cust.firstName || ''} ${cust.lastName || ''}`.trim(),
            trackingCode: cust.trackingCode2 || '',
            commissionId: cust.relatedId,
            commissionName: commission.name || '',
            whatsappNumber: commission.whatsappNumber,
            message: messageText,
            sent: result.success,
            error: result.error || null,
            sentAt: Date.now()
        });
        console.log('📨 پیام flag:', result.success ? '✅' : '❌', result.error || '');

        try {
            if (commission.fcmToken) {
                const title = '🚩 اعلان کارت کارگری';
                const fcmResult = await sendFCMPush(commission.fcmToken, title, messageText, { type: 'flag' });
                console.log('📱 FCM push for flag:', fcmResult.success ? '✅' : '❌', fcmResult.error || '');
            } else {
                console.log('⚠️ FCM token برای کمیشن کار موجود نیست');
            }
        } catch(e) { console.error('FCM error:', e); }
    } catch (e) { console.error('❌ خطا در handleFlagChange:', e); }
}

function buildMessageFromTemplate(template, cust, commission) {
    const customerName = `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || 'نامشخص';
    const trackingCode = cust.trackingCode2 || '-';
    const specialCode = cust.specialCode || '-';
    const newStatus = cust.status || '-';
    const date = cust.date || '-';
    const commissionName = commission.name || 'عزیز';
    return template
        .replace(/\{نام_کمیشن_کار\}/g, commissionName)
        .replace(/\{نام_مشتری\}/g, customerName)
        .replace(/\{کد_رهگیری\}/g, trackingCode)
        .replace(/\{کد_اختصاصی\}/g, specialCode)
        .replace(/\{وضعیت_جدید\}/g, newStatus)
        .replace(/\{تاریخ\}/g, date);
}

function buildDefaultStatusMessage(cust, commission) {
    const customerName = `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || 'نامشخص';
    return `سلام ${commission.name || 'عزیز'}،\n${customerName} مربوط نفر شما جدیدا ${cust.status || '-'} شده است\n\nبا احترام\nربات شرکت سیاحتی همگام`;
}

function buildDefaultFlagMessage(cust, commission, flagKey) {
    const customerName = `${cust.firstName || ''} ${cust.lastName || ''}`.trim() || 'نامشخص';
    const flagLabels = {
        hasCard: 'کارت کارگری دارد',
        hasProblem: 'مشکل دیگه دارد',
        cardCanceled: 'کارت کاری کنسل شد'
    };
    const label = flagLabels[flagKey] || flagKey;
    return `سلام ${commission.name || 'عزیز'}،\nمشتری ${customerName} وضعیت «${label}» برایش ثبت شد.\n\nبا احترام\nربات شرکت سیاحتی همگام`;
}

module.exports = { startListening };
