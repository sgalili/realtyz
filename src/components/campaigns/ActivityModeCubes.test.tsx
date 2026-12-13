import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ActivityModeCubes } from "./ActivityModeCubes";
import { CampaignFollowupControls } from "./CampaignFollowupControls";

afterEach(cleanup);

describe("activity mode cubes", () => {
  it("renders exactly four cubes and no dropdown", () => {
    render(<ActivityModeCubes value="alert" onChange={() => {}} />);
    const cubes = screen.getAllByRole("radio");
    expect(cubes).toHaveLength(4);
    expect(cubes.map((cube) => cube.textContent)).toEqual([
      expect.stringContaining("התראה בלבד"),
      expect.stringContaining("מענה בשמי"),
      expect.stringContaining("חצי אוטומט"),
      expect.stringContaining("טייס אוטומטי"),
    ]);
    expect(screen.queryByRole("combobox")).toBeNull();
    expect(screen.getByRole("radio", { checked: true }).textContent).toContain(
      "התראה בלבד",
    );
  });

  it("saves the follow-up as the fixed stored pair", () => {
    const onChange = vi.fn();
    render(
      <CampaignFollowupControls
        value={{ mode: "off", identity: "self" }}
        onChange={onChange}
      />,
    );
    fireEvent.click(screen.getByRole("radio", { name: /טייס אוטומטי/ }));
    expect(onChange).toHaveBeenCalledWith({
      mode: "autopilot",
      identity: "rita",
    });
    fireEvent.click(screen.getByRole("radio", { name: /חצי אוטומט/ }));
    expect(onChange).toHaveBeenLastCalledWith({ mode: "semi", identity: "self" });
  });
});
