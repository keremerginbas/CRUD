// @vitest-environment jsdom
import React from "react";
import { beforeEach, describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { SidebarGroup, useSidebarGroups } from "../client/src/workspace/components/SidebarGroup";

function Menu({ active }: { active?: string }) {
  const groups = useSidebarGroups(["work"], active);
  return (
    <>
      {["work", "admin"].map((id) => (
        <SidebarGroup key={id} id={id} label={id} open={groups.open.has(id)} active={id === active} count={3} onToggle={() => groups.toggle(id)}>
          <span />
        </SidebarGroup>
      ))}
    </>
  );
}
const expanded = (name: RegExp) => screen.getByRole("button", { name }).getAttribute("aria-expanded");

describe("Sol menü grupları", () => {
  beforeEach(() => {
    cleanup();
    localStorage.clear();
  });

  it("başlık açıp kapatır, kapalıyken sayıyı gösterir ve tercih saklanır", () => {
    const first = render(<Menu />);
    expect([expanded(/work/), expanded(/admin/)]).toEqual(["true", "false"]);
    fireEvent.click(screen.getByRole("button", { name: /work/ }));
    expect(expanded(/work/)).toBe("false");
    expect(screen.getAllByLabelText("3 bekleyen")).toHaveLength(2);
    first.unmount();
    render(<Menu />);
    expect(expanded(/work/)).toBe("false");
  });

  it("gidilen sayfanın grubu kendiliğinden açılır, sonra yine kapatılabilir", () => {
    const view = render(<Menu />);
    view.rerender(<Menu active="admin" />);
    expect(expanded(/admin/)).toBe("true");
    fireEvent.click(screen.getByRole("button", { name: /admin/ }));
    expect(expanded(/admin/)).toBe("false");
  });

  it("bozuk kayıt varsayılana döner", () => {
    localStorage.setItem("xre-sidebar-groups-v1", "{bozuk");
    render(<Menu />);
    expect(expanded(/work/)).toBe("true");
  });
});
