# نشر BAYNA وإدارة بيئة الإنتاج

## موارد Cloudflare

| المورد | القيمة | الحالة |
|---|---|---|
| Worker | `bayna-private-chat` | موجود ومربوط بالمستودع |
| D1 | `bayna_private_chat` | موجود، migration `0001_initial.sql` مطبّقة |
| D1 ID | `5f4f6a26-cdee-4fb0-a11f-cead394d473d` | ثابت في `wrangler.jsonc` |
| R2 | `bayna-chat-media` | موجود ومربوط عبر `MEDIA` |
| Worker subdomain | `my-profiles` | `workers.dev` |
| Git repository | `Omar-i9/bayna-private-chat` | مربوط عبر Workers Builds |
| Production branch | `main` | Builds تلقائية مفعّلة |

هذه الموارد مستقلة عن TAAMEN. لا تغيّر أي binding أو معرّف إلى مورد تابع لـ TAAMEN.

## إعداد GitHub للنشر التلقائي

إعداد Workers Builds الحالي:

- Repository: `Omar-i9/bayna-private-chat`
- Branch: `main`
- Root directory: `/`
- Build command: `npm run verify`
- Deploy command: `npx wrangler deploy`
- Preview deployments: معطّلة لتجنب مشاركة موارد الإنتاج مع بيئات الفروع.

كل commit يصل إلى `main` يبدأ Build إنتاجياً. Cloudflare يشغّل `npm run verify` قبل النشر، ثم `npx wrangler deploy`. كما تعمل اختبارات GitHub Actions على `main` وPull Requests. ملف `package.json` لا يحتوي مكتبات خارجية، والاختبارات تستخدم Node.js built-ins فقط.

## قاعدة البيانات والهجرات

**الحالة الحالية:** تم تطبيق `migrations/0001_initial.sql` على D1 الإنتاج بتاريخ 2026-12-07، وتم التحقق من الجداول الأساسية.

- لا تنفّذ `npx wrangler d1 migrations apply bayna_private_chat --remote` مرة أخرى لمجرد إعادة النشر.
- عند إضافة تغيير جديد إلى schema، أنشئ ملف migration جديداً برقم متسلسل، ثم طبّقه مرة واحدة على قاعدة BAYNA بعد أخذ نسخة احتياطية مناسبة.
- لا تعدّل migration مطبّقة ولا تعِد تسميتها.

في إعداد جديد بالكامل فقط، وبعد التأكد من أن D1 المقصودة فارغة وأنها قاعدة BAYNA الصحيحة، تطبّق الهجرات مرة واحدة بواسطة:

```powershell
npx wrangler d1 migrations apply bayna_private_chat --remote
```

## الأسرار

- `INVITE_CODE` موجود كـ Cloudflare Worker Secret باسم `INVITE_CODE`.
- لا تخزّن قيمة السر في GitHub أو `wrangler.jsonc` أو ملفات الواجهة أو سجلات CI.
- لا تطبع قيمة السر أثناء التحقق؛ يكفي التأكد من وجود الاسم في قائمة Worker Secrets.
- عند تدوير كود الدعوة، حدّث Secret مباشرة في Worker، وشارك القيمة الجديدة مع الشخصين فقط.

## ربط الموارد في Wrangler

- `DB` يشير إلى D1 `bayna_private_chat`.
- `MEDIA` يشير إلى R2 `bayna-chat-media`.
- `ASSETS` يقدّم الملفات من مجلد `public/`.

لا تغيّر `database_id` أو اسم bucket قبل إعداد خطة نقل منفصلة والتحقق من النسخ الاحتياطية والبيانات.

## التحقق بعد النشر

الرابط المتوقع على workers.dev:

`https://bayna-private-chat.my-profiles.workers.dev`

اختبر المسارات التالية بعد كل إصدار إنتاجي:

1. `/` يعرض صفحة الدخول والتسجيل.
2. `/api/health` يعرض `ok: true` و`database: "connected"` و`media: true`.
3. `/api/me` بدون جلسة يعيد `401`.
4. `/api/messages` بدون جلسة يعيد `401`.
5. رفع صورة بصيغة لا تطابق توقيع محتواها يرفض بـ `415` ولا يكتب أي object إلى R2.

يجب بعد ذلك إجراء اختبار حقيقي من متصفحين منفصلين: إنشاء الحساب الأول والثاني، طلب الارتباط والموافقة، إرسال نص وصورة، تحديث إيصال القراءة، وتسجيل الخروج. لا تنشئ حسابات اختبار على D1 الإنتاج دون خطة حذف صريحة؛ قاعدة الإنتاج الحالية يجب أن تبقى فارغة حتى يبدأ الاستخدام الفعلي.

## حالة تحديث الكود

تحديث الحماية والمزامنة موثّق في هذه الحزمة المحلية، لكنه لم يُرفع إلى GitHub بعد لأن تكامل GitHub الحالي أعاد `403 Resource not accessible by integration` عند محاولة الكتابة. لا تعتبر نسخة Worker الحالية قد استلمت هذه التحسينات حتى يظهر commit الجديد في `main` وينجح Build Cloudflare.

## ملاحظات أمان وتشغيل

- لا يوجد E2EE؛ الخادم يستطيع قراءة محتوى الرسائل.
- الصور محفوظة في R2 خاص ولا تُعرض إلا عبر Worker بعد التحقق من الجلسة والارتباط.
- الجلسة 30 يوماً حالياً؛ لا يوجد استرداد كلمة مرور بالبريد.
- التحديث عبر polling كل نحو 2.8 ثانية، مع طلب الرسائل الجديدة فقط بعد آخر sequence.
- اسم Build Token الحالي هو `taamen build token`، لذلك إعداد Workers Builds ما زال يشير إلى Token مشترك الاسم مع مشروع TAAMEN. لا تحذف هذا الـ Token أو تدوّره قبل إنشاء بديل مستقل لـ BAYNA وربط إعدادات Production به.
- المستودع ظاهر حالياً للعامة. لتحويله إلى Private: GitHub → Repository Settings → General → Danger Zone → Change repository visibility → Make private. هذا تغيير على إعدادات GitHub ولا ينفّذه تكامل GitHub المتاح هنا.
