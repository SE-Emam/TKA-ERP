# ربط إصدار الشهادات بلوحة الأدمن — بيانات الربط

تاريخ التحقق: 2026-11-02
الغرض: ربط إصدار شهادات الطلاب بلوحة أدمن Tech-Makers فقط.
ملحوظة أمان: النشر العام لسكربت الإصدار مؤقت فقط حتى انتهاء الربط، وبعدها يُرجع مقيدًا. تم ضبط تذكير بذلك ليوم الثلاثاء 2026-11-03 حوالي 09:08 بتوقيت القاهرة.

## 1. Google Sheet IDs — الإصدار (issue + issued)

- اسم الشيت: certificate 2026
- Spreadsheet ID:
  `1amM94M4AV_omgHzXXgLTyWqSFW8whakF-Hv4oXYLQW0`
- رابط الشيت:
  https://docs.google.com/spreadsheets/d/1amM94M4AV_omgHzXXgLTyWqSFW8whakF-Hv4oXYLQW0/edit

### Issue — التسجيل (اللي هيتصدر منه)
- اسم التاب: Sheet1
- Sheet ID: `0`

### Issued — المصدرة
- اسم التاب: Certificate
- Sheet ID: `555213261`
- التاب ده مصدر AutoCrat، وفيه الـ SN ولينك الـ PDF المدمج.

ملحوظة: issue و issued مش شيتين منفصلين، ده شيت واحد فيه تابين.

## 2. Apps Script — الإصدار

### سكربت الإصدار (الرئيسي للربط)
- Exec URL:
  https://script.google.com/macros/s/AKfycbxsKfbBePP1tFQkTjiZdYwStlq-46qS4jLuwoYc4oW5D59b-PgqBmE8WwVXrSfN7Nvu/exec
- Deployment ID (الجزء بعد ‎/s/‎ في اللينك):
  `AKfycbxsKfbBePP1tFQkTjiZdYwStlq-46qS4jLuwoYc4oW5D59b-PgqBmE8WwVXrSfN7Nvu`
- Script Project ID: غير متاح من لينك الـ exec وحده — يُؤخذ من محرر Apps Script نفسه عند الحاجة.
- حالة الوصول عند الفحص يوم 2026-11-02: رفض دخول من غير تسجيل دخول، وتم طلب جعله عامًا مؤقتًا فقط حتى انتهاء الربط.

### سكربت البحث (Lookup) — مختلف عن الإصدار
- Exec URL:
  https://script.google.com/macros/s/AKfycbwil60umtWD1EXqdw7S6MycmHKSgzBGHWwrGw-sKdVFXGF1yfqpWM5KBqnyOUp6rDk/exec
- عند فتحه من غير براميتر بيرجع JSON إنه لم يتم إدخال رقم بحث — يعني بيستنى رقم بحث في الطلب.

### تنبيه: لا تخلط
- سكربت نموذج التقييم مختلف تمامًا عن الإصدار، ولا يُستخدم في ربط الشهادات:
  https://script.google.com/macros/s/AKfycbzoGgsCyt9GhwUt6iqah6y5Uy7-dMcfNrW7dYeOw7BRgx5kNrKUGPvxuUYO1PaDkA7L/exec

## 3. Drive Folder ID — شهادات الطلاب

- فولدر الشهادات (Student cert):
  `1_IitzlW5Zq83LZ-GRmdIN-dvIf-1aw6S`
- رابط الفولدر:
  https://drive.google.com/drive/folders/1_IitzlW5Zq83LZ-GRmdIN-dvIf-1aw6S
- الفولدر الأب (TKA Certificates):
  `14gfTuE47Bz1o3IbHhsbaKxKaeS1PabAd`
- تمبلت الشهادة (Slides):
  `1m7zvDDZA0OtiMPfV6tFYs4mh6NQHeBIJ_1UtQ9eYhEg`

## 4. Service Account JSON (أو OAuth Refresh Token) — غير متوفر

- Service Account JSON: **غير متوفر عند Muse، ولم يتم إدخاله هنا عمدًا.**
- OAuth Refresh Token: **غير متوفر أيضًا.**
- لا تكتب أي Private Key أو Refresh Token في هذا الملف، ولا في كود الموقع، ولا في git، ولا في الشات.

الطريقة الآمنة:
1. أنشئ Service Account من Google Cloud بنفسك.
2. شارك الشيت والفولدر أعلاه فقط مع إيميل الـ Service Account بصلاحية Editor.
3. ضع الـ JSON بنفسك كـ Environment Variable سيرفر سايد في Vercel، وليس في كود الفرونت.
4. اسم متغير مقترح (بدون قيمة):
   `GOOGLE_SERVICE_ACCOUNT_JSON=`

## 5. بلوك جاهز للنسخ (بدون أسرار)

```
GOOGLE_CERT_SHEET_ID=1amM94M4AV_omgHzXXgLTyWqSFW8whakF-Hv4oXYLQW0
GOOGLE_CERT_ISSUE_TAB=Sheet1
GOOGLE_CERT_ISSUE_SHEET_ID=0
GOOGLE_CERT_ISSUED_TAB=Certificate
GOOGLE_CERT_ISSUED_SHEET_ID=555213261
GOOGLE_CERT_DRIVE_FOLDER_ID=1_IitzlW5Zq83LZ-GRmdIN-dvIf-1aw6S
GOOGLE_CERT_PARENT_FOLDER_ID=14gfTuE47Bz1o3IbHhsbaKxKaeS1PabAd
GOOGLE_CERT_TEMPLATE_SLIDES_ID=1m7zvDDZA0OtiMPfV6tFYs4mh6NQHeBIJ_1UtQ9eYhEg
CERT_ISSUE_SCRIPT_URL=https://script.google.com/macros/s/AKfycbxsKfbBePP1tFQkTjiZdYwStlq-46qS4jLuwoYc4oW5D59b-PgqBmE8WwVXrSfN7Nvu/exec
CERT_LOOKUP_API_URL=https://script.google.com/macros/s/AKfycbwil60umtWD1EXqdw7S6MycmHKSgzBGHWwrGw-sKdVFXGF1yfqpWM5KBqnyOUp6rDk/exec
GOOGLE_SERVICE_ACCOUNT_JSON=
```

## ملاحظات قبل الربط النهائي

- لوحة الأدمن الحالية في Tech-Makers تستخدم جدول Supabase بسيريال مختلف (TKA-YYYY-xxxxx)، بينما نظام جوجل يستخدم سيريال 400xxx — حدّد أيهما الـ canonical قبل الدمج، حتى لا يصدر نفس الطالب مرتين بسيريالين مختلفين.
- نظام الإصدار القديم يعمل بـ AutoCrat بتايمر، وليس API فوري من لوحة الأدمن، ما لم يُبنَ خطوة إصدار جديدة.
