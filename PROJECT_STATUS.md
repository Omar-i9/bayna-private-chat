# BAYNA — حالة التنفيذ

آخر مراجعة: 2026-12-07

> التعديلات الجديدة جاهزة محلياً ضمن حزمة التحديث، لكن لم يتم رفعها إلى GitHub: تكامل GitHub رفض عمليات الكتابة بخطأ 403. نسخة Worker المنشورة حالياً لم تستلم هذه التعديلات البرمجية بعد.

## GitHub وCI

- [x] مستودع مستقل: `Omar-i9/bayna-private-chat`.
- [x] Workers Builds متصل بالفرع `main` والنشر التلقائي مفعّل.
- [x] Build command: `npm run verify`، ثم Deploy command: `npx wrangler deploy`.
- [x] إضافة Workflow لفحص GitHub Actions عبر Node.js و`npm run verify` (ينتظر رفع الحزمة لتشغيله).
- [ ] رفع ملفات التحسين إلى `main` بعد توفير صلاحية الكتابة أو تطبيق الحزمة من حساب GitHub يدوياً.
- [ ] تحويل مستودع GitHub من Public إلى Private يدوياً من إعدادات المستودع.
- [ ] إنشاء Build Token مخصص لـ BAYNA؛ الإعداد الحالي يحمل اسم `taamen build token` ولا ينبغي حذفه قبل الاستبدال.

## Cloudflare Production

- [x] Worker: `bayna-private-chat` موجود.
- [x] Binding `DB` مربوط بـ `bayna_private_chat`.
- [x] Binding `MEDIA` مربوط بـ `bayna-chat-media`.
- [x] Binding `ASSETS` يخدم مجلد `public/`.
- [x] D1 migration `0001_initial.sql` مطبّقة؛ لا تعِد تطبيقها.
- [x] Secret `INVITE_CODE` موجود على Worker.
- [x] Preview builds معطّلة لتجنب مشاركة بيانات الإنتاج.
- [ ] فحص حيّ نهائي لـ `/api/health` من المتصفح.
- [ ] اختبار حسابين حقيقيين والارتباط والرسائل والصور وإيصالات القراءة.

## تحسينات الكود الحالية

- [x] رؤوس أمان على الملفات الثابتة وHTML (جاهزة محلياً، غير منشورة حتى الآن).
- [x] سياسة CSP لا تسمح بـ inline scripts.
- [x] التحقق من توقيع JPEG/PNG/WebP/GIF قبل تخزين الصورة.
- [x] تقليل كتابة `last_seen_at` إلى heartbeat كل 15 ثانية بدلاً من كل طلب.
- [x] API تعيد `readThroughSeq` لإيصالات القراءة.
- [x] الواجهة تجلب الرسائل الجديدة فقط بعد آخر sequence وتمنع تداخل polling.
- [x] اختبارات جديدة للأمان ورفع الصور والمزامنة والحضور.

## قيود الإصدار الأول

- لا يوجد تشفير E2EE.
- لا يوجد استرداد كلمة مرور بالبريد الإلكتروني.
- تحديث المحادثة عبر polling كل نحو 2.8 ثانية، وليس WebSocket.
- اختبارات Node لا تثبت وحدها نجاح التشغيل الحي على Cloudflare؛ يلزم اختبار متصفحين فعليين.
- لا توجد حسابات مستخدمين في D1 حتى آخر تحقق؛ لا تضف بيانات اختبار للإنتاج.
