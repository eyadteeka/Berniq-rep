/** ريش ذيل طائر الشعار. يظهر مرة واحدة، أسفل عمود التنقّل، ولا يُكرَّر زينةً في مكان آخر. */
export default function Feathers({ className }) {
  return (
    <svg className={className} viewBox="0 0 200 250" aria-hidden="true" focusable="false">
      <path fill="var(--pink)" d="M136 0C78 66 80 172 158 262h22C116 172 110 78 136 0Z" />
      <path fill="var(--brand)" d="M136 0c12 28 8 52 4 78-6 58 14 122 60 184h-20C116 172 110 78 136 0Z" />
      <path fill="var(--pink)" d="M84 92C46 132 54 206 110 264h18C84 210 68 148 84 92Z" />
      <path fill="var(--brand)" d="M84 92c-8 60 12 120 62 172h-18C84 210 68 148 84 92Z" />
      <path fill="var(--pink)" d="M38 138C8 172 14 224 52 264h15C36 222 26 180 38 138Z" />
      <path fill="var(--brand)" d="M38 138c-4 44 10 88 44 126H67C36 222 26 180 38 138Z" />
    </svg>
  );
}
