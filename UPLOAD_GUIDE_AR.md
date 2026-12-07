# تعليمات تطبيق تحديث BAYNA على GitHub

## لماذا هذه الحزمة؟

تم تجهيز تحسينات الكود والاختبارات محلياً، لكن صلاحية تكامل GitHub المتاحة لم تسمح بكتابة الملفات إلى المستودع (HTTP 403). لذلك لم تُرفع التعديلات تلقائياً، وهذه الحزمة هي النسخة الجاهزة لتطبيقها على المستودع الحالي.

## 1. تنزيل الحزمة ونسخ الملفات

1. نزّل ملف `BAYNA_PRIVATE_CHAT_HARDENED.zip` وفك ضغطه.
2. افتح نسخة المستودع المحلية التي استنسختها من `Omar-i9/bayna-private-chat`، أو استنسخها إذا لم تكن موجودة:

   ```powershell
   git clone https://github.com/Omar-i9/bayna-private-chat.git
   ```

3. انسخ جميع محتويات مجلد `BAYNA_PRIVATE_CHAT` الموجود داخل الحزمة إلى جذر نسخة المستودع، مع استبدال الملفات القديمة عند الطلب. انسخ المجلدات المخفية أيضاً، وخصوصاً `.github`، ولا تنسخ مستودع Git آخر إلى الداخل.

مثال PowerShell بعد تعديل المسارين بما يناسب جهازك:

```powershell
$source = "C:\Path\To\BAYNA_PRIVATE_CHAT"
$target = "C:\Path\To\bayna-private-chat"
Get-ChildItem -LiteralPath $source -Force | Copy-Item -Destination $target -Recurse -Force
Set-Location $target
```

## 2. فحص التحديث محلياً

نفّذ من جذر المستودع:

```powershell
npm run verify
```

المتوقع: نجاح فحص Syntax ونجاح 14 اختباراً. لا تحتاج إلى `npm install`؛ المشروع لا يضيف أي حزم اعتماد للواجهة أو الاختبارات.

## 3. رفع التحديث إلى GitHub

```powershell
git status
git add .
git commit -m "Harden BAYNA security and incremental chat sync"
git push origin main
```

تأكد أن الفرع الحالي هو `main` قبل الدفع:

```powershell
git branch --show-current
```

## 4. ما يحدث بعد الدفع

Cloudflare Workers Builds مربوط بالفرع `main`، ومضبوط حالياً على:

- Build command: `npm run verify`
- Deploy command: `npx wrangler deploy`
- Previews: معطلة

بالتالي سيُشغّل Cloudflare الاختبارات أولاً، ولن يصل إلى أمر النشر إلا إذا نجحت. كذلك سيبدأ GitHub Actions بفحص الجودة عند وصول الـ commit.

## 5. الخصوصية

المستودع شوهد أثناء الفحص على أنه Public. لتحويله إلى Private:

GitHub → Repository → Settings → General → أسفل الصفحة Danger Zone → Change repository visibility → Make private.

لا ترفع أي قيمة سرية أو API Token. كود الدعوة محفوظ بالفعل كـ Worker Secret داخل Cloudflare، ولا يوجد في ملفات هذه الحزمة.

## تحذيرات لا تتجاوزها

- لا تعِد تطبيق `migrations/0001_initial.sql` على قاعدة D1 الحالية؛ هي مطبّقة بالفعل.
- لا تحذف Worker ولا قاعدة D1 ولا Bucket.
- لا تغيّر `database_id` أو `bucket_name` في `wrangler.jsonc`.
- لا تفعّل Preview builds قبل إنشاء موارد Preview معزولة عن بيانات الإنتاج.
- لا تعتبر نجاح Build بديلاً عن اختبار الموقع من متصفحين منفصلين.
