import { IconClose, IconRoster, IconWeek, IconLedger } from "../components/ui/Icons";

/** مصدر واحد للحقيقة: التنقّل، البطاقات، وعناوين الصفحات تقرأ من هنا. short لشريط الهاتف. */
export const TOOLS = [
  {
    id: "close",
    code: "CLSE",
    name: "إقفال الشهر",
    short: "الإقفال",
    tagline: "مبيعات الشهر والمقارنة والإقفال",
    description:
      "ارفع تقارير الشهر مرة واحدة: يفحصها ويطابقها بالشامل، ويعرض مبيعات كل يوم وكل موظف مقارنة بالشهر السابق، ويجهّز ورقة التسليم.",
    icon: IconClose,
    input: "PDF + Excel",
  },
  {
    id: "schedule",
    code: "RSTR",
    name: "جدول الدوام",
    short: "الدوام",
    tagline: "دورة صباح · مساء · راحة",
    description:
      "حدّد وضع اليوم الأول لكل موظف، ويكمل النظام الدورة الثلاثية حتى نهاية الشهر.",
    icon: IconRoster,
    input: "بدون ملفات",
  },
  {
    id: "weekly",
    code: "WKLY",
    name: "التقرير الأسبوعي",
    short: "الأسبوعي",
    tagline: "من الخميس إلى الأربعاء",
    description:
      "مبيعات كل موظف، وعدد الرحلات الداخلية والدولية وقيمتها، والترجيع، ومقارنة بالأسبوع الماضي في ورقة واحدة.",
    icon: IconWeek,
    input: "PDF + الشامل",
  },
  {
    id: "annual",
    code: "ANNL",
    name: "التقرير السنوي",
    short: "السنوي",
    tagline: "مبيعات كل موظف طوال السنة",
    description:
      "يجمع التقارير اليومية والشهرية في جدول سنوي محفوظ، بإجمالي كل موظف ونسبته، وينبّهك عند اختلاف قيمة.",
    icon: IconLedger,
    input: "Excel + PDF",
  },
];

export const getTool = (id) => TOOLS.find((t) => t.id === id);
