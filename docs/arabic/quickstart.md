# البدء السريع

ثبّت Git وNode.js بالإصدار 22 أو أحدث. نفّذ `npm --prefix cli ci` و`npm --prefix cli run build` من جذر المشروع. استخدم `node /absolute/path/cli/dist/index.js` كأمر `pvs`. نفّذ الخطوات التالية في مستودع Git يحتوي على التزام واحد على الأقل.

```sh
pvs init --repo-id example
pvs keygen --role human --name maintainer
pvs sign --commit "$(git rev-parse HEAD)" --author-type human
pvs bundle && pvs verify --commit "$(git rev-parse HEAD)"
```

[العرض الكامل](../english/quickstart.md#run-the-full-prototype) يوقّع خمسة التزامات وينشر تثبيتاً واحداً ويفحص المعاملة والناتج وتغيير السجل.

[البنية](architecture.md) · [مرجع سطر الأوامر](cli-reference.md) · [نموذج الأمان](security-model.md) · [خارطة الطريق](roadmap.md) · [مواصفات حارس الترقية](upgrade-guard.md)

<a name="windows-demo"></a>

## تشغيل العرض المحلي على Windows x64

فكّ ضغط حزمة Windows x64 وشغّل `run-demo.cmd`. تحتوي الحزمة على الأدوات وملفات SBF وتشغّل مُدقّقًا محليًا. راجع [تعليمات التشغيل وبناء الحزمة](../english/quickstart.md#windows-demo).

[بناء العرض المحلي وتشغيله على Linux x86_64](../english/quickstart.md#linux-demo).

<a name="local-demo"></a>

## العرض المحلي

يوقّع العرض خمسة إيداعات، ويثبّت سجل إصدار واحدًا، ويتحقق من معاملة الإصدار بعد تأكيدها نهائيًا ومن ملف البناء. ويختبر رفض السجل والملف عند تعديلهما. راجع [أوامر تشغيل العرض](../english/quickstart.md#run-the-full-prototype) بالإنجليزية.
