# مرجع سطر الأوامر

يهيئ `init` التخزين المحلي، وينشئ `keygen` مفتاحاً من النوع `human` أو `agent`. يوقّع `sign` الالتزام والإقرار، ويجمع `bundle` إثباتات ميركل. ينشر `anchor` على `localnet` أو `devnet`. يفحص `verify` الالتزام والتوقيع والإثبات.

للمساهمات المختلطة، مرّر `--ai-lines` و`--human-lines` معاً. يتطلب التحقق الشبكي `--network` والمفتاح الموثوق `--authority`. يتطلب Devnet أيضاً `--program-id`. يربط `--artifact` بصمة الناتج أو يقارنها. يعرض `pvs --help` جميع الخيارات.

يشير `artifactHashMatches` إلى تطابق بصمة الملف مع ما ورد في الإيصال. تتطلب نتيجة `artifactVerified` أيضاً التحقق من الإصدار النهائي باستخدام `--network`.

[البدء السريع](quickstart.md) · [البنية](architecture.md) · [مرجع سطر الأوامر](cli-reference.md) · [نموذج الأمان](security-model.md)
