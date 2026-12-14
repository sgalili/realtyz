import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActivityModeCubes } from "./ActivityModeCubes";
import { CampaignFollowupControls } from "./CampaignFollowupControls";

afterEach(cleanup);

describe("activity mode cubes", () => {
  it("renders three cubes and hides the name choice for alert", () => {
    render(<ActivityModeCubes value={{ mode: "alert", identity: "self" }} onChange={() => {}} />);
    const cubes = screen.getAllByRole("radio");
    expect(cubes.map((cube) => cube.textContent)).toEqual([
      expect.stringContaining("התראה בלבד"),
      expect.stringContaining("חצי אוטומט"),
      expect.stringContaining("אוטומטי"),
    ]);
    expect(screen.queryByRole("radiogroup", { name: "בשם מי נשלחות התשובות" })).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
  });

  it("shows the name choice for semi and auto", () => {
    const onChange = vi.fn();
    render(<ActivityModeCubes value={{ mode: "semi", identity: "self" }} onChange={onChange} />);
    const names = screen.getByRole("radiogroup", { name: "בשם מי נשלחות התשובות" });
    expect(within(names).getByRole("radio", { checked: true }).textContent).toBe("בשמי");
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
