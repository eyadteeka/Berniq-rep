import React, { act } from "react";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createRoot } from "react-dom/client";
import HomePage from "./HomePage";
import TopRail from "../components/layout/TopRail";
import { parseBranch } from "../data/branches";

globalThis.React = React;
globalThis.IS_REACT_ACT_ENVIRONMENT = true;

describe("اختيار المكتب في الشاشة الرئيسية", () => {
  let container;
  let root;
  const office = (id) => container.querySelector(`.b-office--${id}`);
  const choose = (id) => act(() => office(id).querySelector("button").click());

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() =>
      root.render(
        <>
          <TopRail view="close" onNavigate={() => {}} />
          <HomePage onOpen={() => {}} />
        </>,
      ),
    );
    act(() => window.dispatchEvent(new StorageEvent("storage", { key: null })));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
  });

  it("لا يفترض مكتبًا قبل الاختيار", () => {
    expect(container.querySelector(".is-chosen, .is-faded, .b-rail__branch")).toBeNull();
  });

  it("يبرز المختار ويبهت الآخر، ويعكسهما عند التبديل", () => {
    choose("airport");
    expect(office("airport").className).toContain("is-chosen");
    expect(office("main").className).toContain("is-faded");
    expect(container.querySelector(".b-rail__branch").textContent).toBe("مكتب المطار");

    choose("main");
    expect(office("airport").className).toContain("is-faded");
    expect(office("main").querySelector("button").getAttribute("aria-pressed")).toBe("true");
    expect(container.querySelector(".b-rail__branch").textContent).toBe("المكتب الرئيسي");
  });

  it("يقرأ الاختيار المحفوظ ويهمل القيم التالفة", () => {
    choose("main");
    expect(parseBranch(localStorage.getItem("current_branch"))).toBe("main");
    expect(parseBranch(null)).toBeNull();
    expect(parseBranch("{}")).toBeNull();
  });
});
