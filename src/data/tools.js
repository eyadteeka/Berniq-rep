import { IconClose, IconRoster, IconWeek, IconLedger } from "../components/ui/Icons";

/** مصدر واحد للحقيقة: التنقّل، والشاشة الرئيسية، وعناوين الصفحات تقرأ من هنا. short لشريط الهاتف. */
export const TOOLS = [
  {
    id: "close",
    name: "إقفال الشهر",
    short: "الإقفال",
    tagline: "مبيعات الشهر والمقارنة والإقفال",
    icon: IconClose,
    input: "PDF + Excel",
  },
  {
    id: "schedule",
    name: "جدول الدوام",
    short: "الدوام",
    tagline: "دورة صباح · مساء · راحة",
    icon: IconRoster,
    input: "بدون ملفات",
  },
  {
    id: "weekly",
    name: "التقرير الأسبوعي",
    short: "الأسبوعي",
    tagline: "من الخميس إلى الأربعاء",
    icon: IconWeek,
    input: "PDF + الشامل",
  },
  {
    id: "annual",
    name: "التقرير السنوي",
    short: "السنوي",
    tagline: "مبيعات كل موظف طوال السنة",
    icon: IconLedger,
    input: "Excel + PDF",
  },
];

export const getTool = (id) => TOOLS.find((t) => t.id === id);
