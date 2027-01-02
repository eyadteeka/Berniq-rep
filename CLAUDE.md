# تقارير مركز مبيعات مصراتة

تطبيق React عربي (RTL) يعمل كله داخل المتصفح، بلا خادم. خريطة الملفات في `README.md`، والقرارات المعلّقة في `REVIEW.md`: اقرأه قبل تغيير أي حساب، وحدّثه بعد كل قرار أو إصلاح مهم.

## أسلوب العمل

- ردّ على صاحب المشروع بالعربية المبسّطة.
- اعمل في فرع منفصل. أي push إلى `main` ينشر الموقع للعموم فورًا، فلا تدمج ولا ترفع إلى `main` إلا بموافقة صريحة. خطوات النشر: `/publish`.
- المستودع عام: لا أسماء موظفين حقيقية ولا تقارير مبيعات حقيقية في الكود أو الاختبارات أو الوثائق.

## الفحص

- قبل القول إن العمل انتهى: `npm test` و`npm run lint` و`npm run build`.
- ملف اختبار واحد: `npx vitest run src/lib/parsers.test.js`
- ما يخص الشكل أو التنزيل يُجرَّب في المتصفح أيضًا؛ الاختبارات لا تغطي PDF.

## قرارات العمل (ليست أخطاء)

- «وابس» و«ادفعلي» بصفر دائمًا لأن العمل بهما موقوف. العمودان يبقيان. الاستثناء «التقرير الأسبوعي»: الصك يُكتب فيه تحت «وابس».
- التقرير الأسبوعي: الإيرادات وعدد الرحلات من أسطر `ETKT` في الشامل، والترجيع من `VOID` و`REFUND`. التذكرة التي فيها مطار واحد خارج ليبيا دولية.
- المسترجع (MMR) يُخصم من طريقة الدفع الأصلية للحجز (حسب RLOC) في يوم الترجيع، والجدول يعرض الصافي. ما لا يُعرف أصله يظهر في تنبيه ولا يُخمَّن.
- كل قيمة QXQ أو MXM يقابلها سالب بالرمز نفسه للحجز نفسه. وسالب QXQ الذي يقابله بيع QQQ للحجز نفسه وبالمبلغ نفسه بالضبط ترجيع يُخصم من الصك. غير ذلك يبقى في المجموع مع تنبيه.
- ترتيب صحة القيم عند الاختلاف: التقرير الشامل لجميع المكاتب، ثم المجموع المطبوع أسفل تقرير الموظف، ثم جمع الأسطر.
- العملات الأخرى تدخل في المجموع الليبي بالقيمة التي أدرجها النظام، بلا تحويل.
- ساين مدير المحطة بلا تقرير عمدًا: يظهر فرقه في رسالة عند المطابقة بالشامل، ولا يُضاف إلى المبيعات.
- المكتب مغلق صباح الجمعة: الاسم يظهر بالأحمر ولا تُحسب نوبة. المساء عمل عادي.
- يجوز أن تجتمع وحدتان في النوبة نفسها.
- لا تُضف تعديل الإجازات أو الغياب إلى الدوام: مكانها البصمة وتقرير HR.
- مبيعات الشهر كلها في «إقفال الشهر» من رفعة نهاية الشهر. لا يوجد تبويب مستقل للمبيعات اليومية، بقرار صاحب المشروع.
- الدوام وتقرير المبيعات يُسلَّمان للإدارة: صفحة A4 واحدة مطابقة لنموذج المكتب.
- أي رقم لا يُقرأ أو لا يطابق المجموع المطبوع يجب أن يظهر في تنبيه، ولا يُتجاهل بصمت.

## مزالق

- مكتبات PDF وExcel تأتي من cdnjs في `index.html` وتُستعمل عبر `src/lib/vendors.js`، لا بـ import. ‏`exceljs` في devDependencies للاختبارات فقط.
- أسطر PDF تُجمع في `src/lib/pdfText.js` بالموضع الفعلي: لا تقرّب الارتفاع، ولا تضع مسافة بين كل قصاصتين. الطباعة من iPhone تقطع الكلمة الواحدة وتضغط الصفوف عند حافة الصفحة.
- SheetJS للقراءة، وExcelJS لكتابة الملفات الجديدة. الملف السنوي يُعدَّل بـ `src/lib/xlsxPatch.js` لأن إعادة كتابته بأي مكتبة تفقده تنسيقه.
- البناء ملف HTML واحد بصيغة IIFE، و`scripts-postbuild.mjs` ضروري ليعمل من القرص ومن GitHub Pages.
- بيانات المستخدم في localStorage عبر `src/lib/storage.js`. كل مفتاح جديد يُضاف إلى `STORES` في `src/features/backup/backup.js` ليدخل النسخة الاحتياطية. تغيير شكلها أو أسماء مفاتيحها يُفقد المكتب بياناته المحفوظة، فحافظ على قراءة الشكل القديم.

## Code: stack, structure, conventions

- React 19 + Vite 8, plain JavaScript (`.jsx`), plain CSS, Vitest, oxlint. No TypeScript, router, state library, CSS framework or UI kit. Ask Eyad before adding a dependency.
- `npm install`, then `npm run dev` / `npm test` / `npm run lint` / `npm run build`. Node 22.12+.
- `src/components/ui/`: shared components. `src/components/layout/`: `TopRail`, `PageHeader`. `src/features/<tool>/`: pages with their engine and tests. `src/lib/`: parsing, storage, export. `src/data/tools.js`: the only source for tool names, codes, icons and order. `src/data/branches.js`: the two offices.
- A component file has its own `.css` beside it; small related parts may share one file (`Field.jsx`, `Charts.jsx`). Classes are `b-block__element`; variants `b-btn--primary`; states `is-active`, `is-error`.
- Keep calculations in pure engine files (`closeEngine.js`, `weeklyEngine.js`, …) with a `.test.js`, not in components.
- Comments are in Arabic and explain why, not what.
- Saved data goes through `useStored` inside `StoreScope`, so each office keeps its own data. Never call `localStorage` from a component.

## Visual design

Visual design follows the `berniq-design` skill when it is available. The current look (components, fonts, colours) is not a reference to preserve.

## RTL and numbers

- The page is `dir="rtl"`. In new CSS use logical properties (`margin-inline-start`, `inset-inline-end`, `text-align: start`), not left and right.
- Money uses `money()` from `src/lib/format.js` inside `.num`: Latin digits, two decimals, minus sign before the number. Dates, times and codes inside Arabic text go in `LtrText` or `<bdi>`.
- Month names are `MONTHS_AR` (يناير، فبراير…).

## Staff workflows

- **Month close and weekly report:** upload, check, review notes, then the sheet. A blocker is an `error` alert and hides the download. A warning needs a tick: «راجعت الملاحظات أعلاه وأريد المتابعة بهذه الأرقام.» Never weaken this order to save a click.
- **Roster:** sheet details, employees, «توليد الجدول», then the preview. Friday morning stays red.
- **Official sheets** (`OfficialSheet`, `WeeklySheet`) copy the office's paper form: Arial, black borders, fixed colours, one A4 page. App design changes do not apply inside them. Any change must match in the preview, PDF and Excel (`officialWorkbook.js`, `weeklySheet.js`).
- Say which office is active. Confirm every delete and name what will be lost.
- Copy is short, plain Arabic that names the next action: «فحص الملفات», «أكمل اسم المشرف قبل التنزيل». Errors say what happened and what to do.
- Check new screens at phone width (about 390px) as well as desktop.
