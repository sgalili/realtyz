import { cleanup, fireEvent, render as rtlRender, screen, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
vi.mock("@/hooks/useWorkspace", () => ({ useActiveWorkspaceOwnerId: () => null }));
const render = (ui: ReactElement) => rtlRender(<QueryClientProvider client={new QueryClient()}>{ui}</QueryClientProvider>);
import { ActivityModeCubes } from "./ActivityModeCubes";
import { CampaignFollowupControls } from "./CampaignFollowupControls";

afterEach(cleanup);

describe("activity mode cubes", () => {
  it("always shows the WhatsApp account tabs, then three cubes", () => {
    render(<ActivityModeCubes value={{ mode: "alert", identity: "self" }} onChange={() => {}} account="self" onAccountChange={() => {}} />);
    const cubes = within(screen.getByRole("radiogroup", { name: "אופן הפעילות" })).getAllByRole("radio");
    expect(cubes.map((cube) => cube.textContent)).toEqual([
      expect.stringContaining("התראה בלבד"),
      expect.stringContaining("חצי אוטומט"),
      expect.stringContaining("אוטומטי"),
    ]);
    expect(screen.getByRole("radiogroup", { name: "מאיזה וואטסאפ פועלים מול הלקוח" })).toBeTruthy();
    expect(screen.queryByRole("radiogroup", { name: "בשם מי נשלחות התשובות" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("keeps the account and the name as two separate choices", () => {
    const onChange = vi.fn();
    const onAccount = vi.fn();
    render(<ActivityModeCubes value={{ mode: "semi", identity: "self" }} onChange={onChange} account="self" onAccountChange={onAccount} />);
    const accounts = screen.getByRole("radiogroup", { name: "מאיזה וואטסאפ פועלים מול הלקוח" });
    fireEvent.click(within(accounts).getAllByRole("radio")[1]!);
    expect(onAccount).toHaveBeenCalledWith("rita");
    expect(onChange).not.toHaveBeenCalled();
    const names = screen.getByRole("radiogroup", { name: "בשם מי נשלחות התשובות" });
    fireEvent.click(within(names).getByRole("radio", { name: "בשם ריטה" }));
    expect(onChange).toHaveBeenCalledWith({ mode: "semi", identity: "rita" });
  });

  it("saves the follow-up as the stored pair", () => {
    const onChange = vi.fn();
    render(<CampaignFollowupControls value={{ mode: "semi", identity: "rita" }} onChange={onChange} />);
    fireEvent.click(screen.getByRole("radio", { name: /^אוטומטי/ }));
    expect(onChange).toHaveBeenCalledWith({ mode: "autopilot", identity: "rita" });
    fireEvent.click(screen.getByRole("radio", { name: /התראה בלבד/ }));
    expect(onChange).toHaveBeenLastCalledWith({ mode: "off", identity: "rita" });
  });
});
