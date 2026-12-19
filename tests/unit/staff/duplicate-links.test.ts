import { describe, expect, it } from "vitest";
import { otherDeposits } from "@/components/staff/check-deposits/duplicates";

// The staff review page (D66): one link per other deposit with the same
// photo. When the front and the back both match one deposit, the 5B
// walkthrough saw two links with the same words to the same place.
describe("the duplicate warning's links (STAFF-005)", () => {
  it("one per other deposit, in the order found", () => {
    expect(
      otherDeposits([
        { id: "a", side: "front", sameMember: true },
        { id: "a", side: "back", sameMember: true },
        { id: "b", side: "back", sameMember: false },
      ]),
    ).toEqual([
      { id: "a", sameMember: true },
      { id: "b", sameMember: false },
    ]);
  });

  it("none for none", () => {
    expect(otherDeposits([])).toEqual([]);
  });
});
