import { IconClose, IconRoster, IconSales, IconLedger } from "../components/ui/Icons";

/** مصدر واحد للحقيقة: التنقّل، البطاقات، وعناوين الصفحات تقرأ من هنا. */
export const TOOLS = [
  {
    id: "close",
    code: "CLSE",
    name: "إقفال الشهر",
    tagline: "كل تقارير الشهر برفعة واحدة",
    description:
      "يكشف التقارير الناقصة والمجاميع غير المطابقة، ويجهّز تقرير المبيعات والملف السنوي معًا، ويقارن بالشهر السابق.",
    icon: IconClose,
    input: "PDF + Excel",
  },
  {
    id: "schedule",
    code: "RSTR",
    name: "جدول الدوام",
    tagline: "دورة صباح · مساء · راحة",
    description:
      "حدّد وضع اليوم الأول لكل موظف، ويكمل النظام الدورة الثلاثية حتى نهاية الشهر.",
    icon: IconRoster,
    input: "بدون ملفات",
  },
  {
    id: "sales",
    code: "DSLS",
    name: "المبيعات اليومية",
    tagline: "تجميع مبيعات المكتب يومًا بيوم",
    description:
      "ارفع تقارير Videcom لكل موظف، فيُجمَع كل يوم عبر الموظفين ويخرج بقالب مشرف المركز.",
    icon: IconSales,
    input: "PDF لكل موظف",
  },
  {
    id: "annual",
    code: "ANNL",
    name: "التتبّع السنوي",
    tagline: "مبيعات كل موظف طوال السنة",
    description:
      "يجمع التقارير اليومية والشهرية في جدول سنوي محفوظ، بإجمالي كل موظف ونسبته، وينبّهك عند اختلاف قيمة.",
    icon: IconLedger,
    input: "Excel + PDF",
  },
];

export const getTool = (id) => TOOLS.find((t) => t.id === id);
