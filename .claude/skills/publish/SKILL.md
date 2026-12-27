---
name: publish
description: نشر النسخة الحالية على الموقع العام (دمج الفرع في main ثم متابعة النشر والتحقق منه).
disable-model-invocation: true
---

كتابة `/publish` هي موافقة صاحب المشروع على دمج الفرع الحالي في `main` ونشره.

1. تأكد أن الفرع ليس `main` وأن `git status` نظيف. إن وُجدت تعديلات غير محفوظة فاعرضها واسأل.
2. شغّل `npm test` و`npm run lint` و`npm run build`. توقّف عند أي فشل.
3. `git fetch origin main`، ثم راجع `git diff --stat origin/main...HEAD`. المستودع عام: توقّف إن وجدت أسماء حقيقية أو تقارير أو إيميلات أو كلمات سر.
4. ارفع الفرع، ثم ادمجه في `main` بـ fast-forward وارفع `main`. إن تعذّر fast-forward فاعرض السبب واسأل، ولا تستعمل force.
5. إن طلب Git تسجيل الدخول فشغّل الأمر في لوحة Terminal ليسجّل المستخدم بنفسه.
6. تابع تشغيل GitHub Actions حتى ينتهي: `https://api.github.com/repos/eyadteeka/Berniq-rep/actions/runs?per_page=1`
7. افتح https://eyadteeka.github.io/Berniq-rep/ وجرّب ما تغيّر ببيانات وهمية. لا تمسح localStorage إن كانت فيه بيانات.
8. أخبر المستخدم بما نُشر وبما لم يُتحقق منه.
