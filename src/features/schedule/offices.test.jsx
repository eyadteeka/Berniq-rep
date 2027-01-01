import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRoot } from "react-dom/client";
import SchedulePage from "./SchedulePage";
import { officeValue, parseOffices, removeOffice } from "./useScheduleData";

globalThis.React = React;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

const names = (list) => list.filter((o) => !o.removed).map((o) => o.name);
const SALES = "مكتب مبيعات مطار مصراتة";
const AIRPORT = "مكتب مطار مصراتة";
const MAIN = "مكتب مبيعات مصراتة الرئيسي";

describe("قائمة المكاتب المحفوظة", () => {
  it("تكمّل القائمة القديمة بالمكاتب الأساسية وتُبقي المضافة", () => {
    expect(names(parseOffices(null))).toEqual([SALES, AIRPORT, MAIN]);
    expect(names(parseOffices('[{"id":7,"name":"مكتب المدينة"}]'))).toEqual([SALES, AIRPORT, MAIN, "مكتب المدينة"]);
  });

  it("لكل مكتب أسماؤه وحده، بلا تكرار اسم أضافه المستخدم", () => {
    expect(names(parseOffices(null, "main:schedule_offices"))).toEqual([MAIN]);
    expect(names(parseOffices(null, "airport:schedule_offices"))).toEqual([SALES, AIRPORT]);
    expect(names(parseOffices(JSON.stringify([{ id: 7, name: MAIN }])))).toEqual([SALES, AIRPORT, MAIN]);
  });

  it("لا تعيد مكتبًا أساسيًا حُذف أو عُدّل اسمه", () => {
    const removed = removeOffice(parseOffices(null), "sales");
    expect(names(parseOffices(JSON.stringify(removed)))).toEqual([AIRPORT, MAIN]);
    const renamed = JSON.stringify([{ id: "sales", name: "اسم جديد" }]);
    expect(names(parseOffices(renamed))).toEqual([AIRPORT, MAIN, "اسم جديد"]);
  });

  it("تحافظ على قيم الاختيار المحفوظة في sheet_info", () => {
    expect(officeValue({ id: "airport" })).toBe("airport");
    expect(officeValue({ id: 7 })).toBe("office_7");
  });
});

describe("إدارة المكاتب في الصفحة", () => {
  let container;
  let root;
  const button = (text, scope = container) =>
    [...scope.querySelectorAll("button")].find((b) => b.textContent.trim() === text);
  const click = (el) => act(() => el.click());
  const type = (input, value) =>
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, value);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
  const row = (name) =>
    [...container.querySelectorAll(".b-off__item")].find(
      (el) => el.querySelector(".b-off__name")?.textContent === name,
    );
  const options = () => {
    click(button("إنشاء جدول"));
    const select = [...container.querySelectorAll("select")].find((s) =>
      [...s.options].some((o) => o.value === "custom"),
    );
    const result = { list: [...select.options].map((o) => o.text), chosen: select.selectedOptions[0].text };
    click(button("إدارة المكاتب"));
    return result;
  };

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<SchedulePage />));
    // يفرغ الذاكرة المؤقتة للتخزين، كأن الصفحة فُتحت من جديد.
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: null })));
    click(button("إدارة المكاتب"));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    vi.restoreAllMocks();
  });

  it("تعديل اسم مكتب أساسي يظهر في القائمة ويبقى مختارًا", () => {
    click(button("تعديل", row(SALES)));
    type(container.querySelector(".b-off__input"), "  مكتب   المبيعات ");
    click(button("حفظ"));
    expect(options()).toEqual({ list: ["مكتب المبيعات", AIRPORT, MAIN, "اسم آخر…"], chosen: "مكتب المبيعات" });
  });

  it("الاسم المكرر يُرفض عند الإضافة والتعديل", () => {
    type(container.querySelector("input"), AIRPORT);
    click(button("إضافة مكتب"));
    expect(container.textContent).toContain("هذا المكتب مسجل بالفعل");
    click(button("تعديل", row(SALES)));
    type(container.querySelector(".b-off__input"), AIRPORT);
    click(button("حفظ"));
    expect(container.querySelector(".b-off__error").textContent).toBe("هذا المكتب مسجل بالفعل");
    expect(options().list).toEqual([SALES, AIRPORT, MAIN, "اسم آخر…"]);
  });

  it("حذف المكتب المختار يطلب تأكيدًا يذكر البديل", () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    click(button("حذف", row(SALES)));
    expect(confirm.mock.calls[0][0]).toContain(`سيحلّ محله «${AIRPORT}»`);
    expect(row(SALES)).toBeTruthy();
    confirm.mockReturnValue(true);
    click(button("حذف", row(SALES)));
    expect(options()).toEqual({ list: [AIRPORT, MAIN, "اسم آخر…"], chosen: AIRPORT });
  });

  it("حذف كل المكاتب يترك «اسم آخر» فقط", () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    click(button("حذف", row(SALES)));
    click(button("حذف", row(AIRPORT)));
    click(button("حذف", row(MAIN)));
    expect(options()).toEqual({ list: ["اسم آخر…"], chosen: "اسم آخر…" });
  });
});
