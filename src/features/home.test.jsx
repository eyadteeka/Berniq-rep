import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRoot } from "react-dom/client";
import App from "../App";
import { StoreScope, useStored } from "../lib/storage";
import { parseNameList } from "./schedule/useScheduleData";

globalThis.React = React;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;
window.scrollTo = () => {};

describe("المكتبان", () => {
  let container;
  let root;
  const office = (id) => container.querySelector(`.b-office--${id}`);
  const choose = (id) => act(() => office(id).querySelector("button").click());
  const click = (text, scope = container) =>
    act(() => [...scope.querySelectorAll("button")].find((b) => b.textContent.trim() === text).click());
  const go = async (hash) => {
    await act(async () => {
      window.location.hash = hash;
      window.dispatchEvent(new HashChangeEvent("hashchange"));
    });
  };
  const page = () => container.querySelector("main:not([hidden])");
  const start = async (saved = {}) => {
    localStorage.clear();
    sessionStorage.clear();
    Object.entries(saved).forEach(([key, value]) => localStorage.setItem(key, JSON.stringify(value)));
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    await go("home");
    act(() => root.render(<App />));
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: null })));
  };
  const addEmployee = (name) => {
    click("إدارة الموظفين", page());
    const input = page().querySelector("input");
    act(() => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(input, name);
      input.dispatchEvent(new Event("input", { bubbles: true }));
    });
    act(() => input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true })));
  };

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("لا تُفتح أداة قبل اختيار المكتب، ولو من رابط مباشر", async () => {
    await start();
    await go("schedule");
    expect(page().querySelector(".b-split")).toBeTruthy();
    expect(container.querySelector(".is-chosen, .is-faded, .b-pass")).toBeNull();
    expect(container.querySelector(".b-rail__tab").disabled).toBe(true);
  });

  it("يبرز المختار ويبهت الآخر، ويعكسهما عند التبديل", async () => {
    await start();
    choose("airport");
    expect(office("airport").className).toContain("is-chosen");
    expect(office("main").className).toContain("is-faded");
    choose("main");
    expect(office("airport").className).toContain("is-faded");
    expect(office("main").className).toContain("is-chosen");
    expect(container.querySelector(".b-oldData")).toBeNull();
  });

  it("الموظف المضاف في مكتب لا يظهر في الآخر", async () => {
    await start();
    choose("main");
    await go("schedule");
    addEmployee("موظف تجريبي");
    expect(localStorage.getItem("main:schedule_employees")).toContain("موظف تجريبي");
    expect(page().textContent).toContain("موظف تجريبي");
    await go("home");
    choose("airport");
    await go("schedule");
    click("إدارة الموظفين", page());
    expect(page().textContent).not.toContain("موظف تجريبي");
    expect(localStorage.getItem("airport:schedule_employees")).toBeNull();
    expect(localStorage.getItem("schedule_employees")).toBeNull();
  });

  it("البيانات القديمة تبقى مكانها عند المكتب الذي يحدده المستخدم", async () => {
    const old = [{ id: 1, name: "اسم قديم" }];
    await start({ schedule_employees: old });
    choose("airport");
    expect(container.querySelector(".b-pass")).toBeNull();
    click("المكتب الرئيسي", container.querySelector(".b-oldData"));
    await go("schedule");
    click("إدارة الموظفين", page());
    expect(page().textContent).not.toContain("اسم قديم");

    // تصحيح الجواب قبل حفظ شيء جديد، والصفحة المفتوحة تتبعه.
    await go("home");
    click("انقلها إلى مكتب المطار");
    await go("schedule");
    click("إدارة الموظفين", page());
    expect(page().textContent).toContain("اسم قديم");
    expect(JSON.parse(localStorage.getItem("schedule_employees"))).toEqual(old);

    localStorage.setItem("main:sheet_info", "{}");
    await go("home");
    expect(page().textContent).not.toContain("انقلها");
  });

  it("ما بدأ في مكتب يُحفظ فيه بعد التبديل", async () => {
    await start();
    let update;
    const Probe = () => {
      update = useStored("schedule_employees", parseNameList)[2];
    };
    act(() => root.render(<StoreScope value="main:"><Probe /></StoreScope>));
    const pending = update;
    act(() => root.render(<StoreScope value="airport:"><Probe /></StoreScope>));
    act(() => pending((list) => [...list, { id: 1, name: "أ" }]));
    expect(localStorage.getItem("main:schedule_employees")).toContain("أ");
    expect(localStorage.getItem("airport:schedule_employees")).toBeNull();
  });
});
