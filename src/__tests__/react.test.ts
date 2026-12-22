/** The tests of the entry `/react`: a component of the mount contract as a React component, on a fake React. */
import { describe, expect, it } from "vitest";
import { mountComponent, type MountFailure, type MountViewProps } from "../react.js";
import { component, FakeElement, fakeReact, records, type Props, type Rows } from "./mount-fixtures.js";

function setup() {
  const made = component();
  const log = records();
  const host = fakeReact();
  const View = mountComponent(host.react, made.mount, { name: "Flow", logger: log.logger, telemetry: log.telemetry });
  const el = new FakeElement();
  const render = (props: MountViewProps<Props, Rows>) => host.render(() => View(props), el);
  return { ...made, ...host, log, View, el, render };
}

describe("mountComponent", () => {
  it("makes one div with the class, and draws before the paint", () => {
    const { View, el, render } = setup();
    const node = render({ theme: "dark", rows: [1], props: { label: "a" }, className: "wide" });
    expect([node.type, node.props["className"], View.displayName]).toEqual(["div", "wide", "Flow"]);
    expect(el.text).toBe("a:1:dark");
  });

  it("updates for new facts only, and starts again for a new theme", () => {
    const { calls, el, render } = setup();
    const rows = [1];
    render({ theme: "light", rows });
    render({ theme: "light", rows });
    expect(calls).toEqual(["mount"]);
    render({ theme: "light", rows: [2] });
    expect(calls).toEqual(["mount", "update"]);
    render({ theme: "dark", rows: [2] });
    expect(calls).toEqual(["mount", "update", "destroy", "mount"]);
    expect(el.text).toBe("-:2:dark");
  });

  it("gives an event to the function of the last render, and none after the end", () => {
    const { emits, render, unmount, el, live } = setup();
    const events: unknown[] = [];
    render({ theme: "light", onEvent: () => events.push("old") });
    render({ theme: "light", onEvent: (event, payload) => events.push([event, payload]) });
    emits[0]?.("pick", 1);
    unmount();
    emits[0]?.("pick", 2);
    expect(events).toEqual([["pick", 1]]);
    expect([el.text, live()]).toEqual([null, 0]);
  });

  it("lives through the strict mode of React, with one live component", () => {
    const { calls, el, live, render, restart } = setup();
    render({ theme: "light", rows: [4] });
    restart();
    expect(calls).toEqual(["mount", "destroy", "mount"]);
    expect([el.text, live()]).toEqual(["-:4:light", 1]);
  });

  it("throws a failed mount and a failed update for the error boundary", () => {
    const first = setup();
    expect(() => first.render({ theme: "light", props: { fails: "mount" } })).toThrow("no mount");
    const second = setup();
    second.render({ theme: "light" });
    expect(() => second.render({ theme: "light", props: { fails: "update" } })).toThrow("no update");
    expect([second.el.text, second.live()]).toEqual([null, 0]);
  });

  it("gives each failure to onFailure, and only a warning for a failed destroy with no function", () => {
    const { log, render, unmount } = setup();
    const failures: MountFailure[] = [];
    const onFailure = (failure: MountFailure): void => void failures.push(failure);
    render({ theme: "light", props: { fails: "contract" }, onFailure });
    render({ theme: "light", props: { fails: "destroy" }, onFailure });
    render({ theme: "light", props: { fails: "destroy" } });
    unmount();
    expect(failures.map(({ phase }) => phase)).toEqual(["mount"]);
    expect(log.warnings.map(({ message }) => message)).toEqual([
      "The mount of the component Flow failed: the mount gave no function update or no function destroy",
      "The destroy of the component Flow failed: no destroy",
    ]);
  });
});
