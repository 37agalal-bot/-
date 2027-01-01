# دفتر المبيعات والحسابات اليومية (Daily Sales & Ledger)

منظومة محاسبية متكاملة باللغة العربية لإدارة أعمال المبيع اليومية وحسابات العملاء والتحصيلات والمصاريف وتقفيل اليومية وكشوف الحسابات A5.

---

## بنية المشروع (Architecture)

```
src/
├── types/             # تعريف النماذج وحالات البيانات والصلاحيات
├── utils/
│   ├── calculations.ts # الحسابات المحاسبية النقية (الناتج، الرصيد، كشف الحساب، اليومية)
│   ├── calculations.test.ts # اختبارات الوحدة للحسابات والأمان
│   └── crypto.ts      # التشفير وحماية كلمات المرور والتصدي للهجمات
├── services/
│   └── storage.ts     # واجهة تجريد التخزين (IStorageService)
├── i18n/
│   └── ar.ts          # النصوص والترجمات العربية الكاملة
├── components/
│   ├── Navbar.tsx             # الشريط العلوي والإشعارات وحالة المستخدم
│   ├── DailyOperationsSheet.tsx # جدول "أعمال المبيع" بنمط جدول البيانات
│   ├── CollectionsView.tsx    # شاشة التحصيلات اليومية وسندات القبض
│   ├── ExpensesView.tsx       # المصاريف اليومية وفواتير الموردين
│   ├── DailyClosingView.tsx   # تقفيل اليومية والرسوم البيانية
│   ├── CustomersView.tsx      # دليل العملاء وكشوف الحساب A5 وتوليد الصلاحيات
│   ├── CustomerPortalView.tsx # بوابة العميل للقراءة فقط
│   ├── AuditLogModal.tsx      # سجل الرقابة والتتبع غير القابل للتعديل
│   ├── BackupSettingsView.tsx # تصدير Excel (.xlsx) واستعادة النسخ الاحتياطية
│   └── LoginModal.tsx         # تسجيل الدخول وتغيير كلمة المرور الإلزامية
└── App.tsx            # التطبيق الرئيسي وإدارة الحالة العامة
```

---

## الترقية إلى Firebase (Switching to Firebase)

تم بناء طبقة البيانات بالكامل خلف واجهة تجريد مستقلة: `IStorageService` في `src/services/storage.ts`. للترقية إلى Firebase دون لمس واجهة المستخدم:

### 1. إعداد Firebase Auth:
- في `storage.ts`، استبدل `getUsers` و `saveUser` بالربط مع `firebase/auth`:
  - `createUserWithEmailAndPassword(auth, username + '@app.local', password)`
  - حفظ دور المستخدم (`role: 'admin' | 'customer'`) إما كـ Custom Claims أو كوثيقة في كولكشن `/users/{uid}`.

### 2. إعداد Firestore:
- تعيين كولكشنز Firestore لتطابق بالضبط بنية `IStorageService`:
  - `/operations/{opId}`
  - `/customers/{customerId}`
  - `/collections/{collectionId}`
  - `/expenses/{expenseId}`
  - `/invoices/{invoiceId}`
  - `/closings/{date}`
  - `/audit/{logId}`
  - `/settings/config`
- كتابة القواعد الأمنية `firestore.rules`:
  ```javascript
  rules_version = '2';
  service cloud.firestore {
    match /databases/{database}/documents {
      function isAdmin() {
        return request.auth != null && request.auth.token.role == 'admin';
      }
      function isOwnerCustomer(customerId) {
        return request.auth != null && request.auth.token.customerId == customerId;
      }

      // العملاء: المشرف يكتب ويعدل، العميل يقرأ حسابه فقط
      match /customers/{customerId} {
        allow read: if isAdmin() || isOwnerCustomer(customerId);
        allow write: if isAdmin();
      }

      // العمليات: المشرف يكتب، والعميل يقرأ عملياته فقط
      match /operations/{opId} {
        allow read: if isAdmin() || (request.auth != null && resource.data.customerId == request.auth.token.customerId);
        allow write: if isAdmin();
      }

      // باقي البيانات (مصاريف، إقفال، إعدادات، سجلات الرقابة) متاحة للمشرف فقط
      match /{document=**} {
        allow read, write: if isAdmin();
      }
    }
  }
  ```

### 3. إشعارات Firebase Cloud Messaging (FCM):
- عند تسجيل دخول العميل عبر `signInWithEmailAndPassword`، يمكن إرسال حدث Cloud Function يرسل رسالة FCM للمشرف المشترك في موضوع `admin_alerts`.
