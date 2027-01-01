import React, { act } from "react";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createRoot } from "react-dom/client";
import { parseAgentFopLines } from "../../lib/parsers";
import { yearTable } from "./ledger";
import { useAgencyStore, useLedgerSync, useReportStore } from "./useLedger";

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// أرقام ورموز وهمية.
const report = (agent, amount) => ({
  ...parseAgentFopLines([
    `AgentID: ${agent}`,
    "Range from: 01/12/2026 to 31/12/2026",
    `01/12/2026 10:15:00 AB12CD NB0121 MRA-TUN OK LYD 0 ${amount} MMM`,
  ]),
  file: `${agent}.pdf`,
});
const agency = {
  from: 20261201,
  to: 20261231,
  warnings: [],
  txns: [
    { key: 20261201, agentId: "1111AA", amount: 100 },
    { key: 20261201, agentId: "2222BB", amount: 50 },
  ],
};

let root;
let hooks;
const total = () => yearTable(hooks.sync.ledger, 2026).total;

beforeEach(() => {
  root = createRoot(document.createElement("div"));
  const Probe = () => {
    hooks = { sync: useLedgerSync(), agency: useAgencyStore(), store: useReportStore() };
    return null;
  };
  act(() => root.render(React.createElement(Probe)));
});
afterEach(() => act(() => root.unmount()));

it("holds a report that misses the comprehensive one uploaded with it, until the user agrees", () => {
  // الشامل والتقارير في الرفعة نفسها، قبل أي عرض جديد للصفحة.
  act(() => {
    hooks.agency.add(agency);
    hooks.sync.addReports([report("1111aa", 100), report("2222bb", 30)]);
  });
  expect(total()).toBe(100);
  expect(hooks.store.reports.map((r) => r.agentId)).toEqual(["1111aa"]);
  expect(hooks.sync.result.held.map((h) => [h.report.agentId, h.gap.diff])).toEqual([["2222bb", 20]]);

  act(() => hooks.sync.saveHeld());
  expect(total()).toBe(130);
  expect(hooks.sync.result.held).toEqual([]);
  expect(hooks.sync.result.added).toHaveLength(2);

  act(() => hooks.sync.undo());
  expect(total()).toBe(0);
  expect(hooks.store.reports).toEqual([]);
});
