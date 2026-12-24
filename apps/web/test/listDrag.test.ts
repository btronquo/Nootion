import { describe, expect, it } from "vitest";
import { clampOffsetY, dropIndexY, dropPlace, pitchOf, shiftOfY, slotOffsetY } from "../src/database/listDrag";

// Five options 28 px high, 4 px apart.
const boxes = [0, 32, 64, 96, 128].map((top) => ({ top, height: 28 }));

describe("dropIndexY", () => {
  it("stays in place until its leading edge passes the middle of a neighbour", () => {
    // Going down: its bottom (28 + dy) has to pass the middle of option 1 (46).
    expect(dropIndexY(boxes, 0, 17)).toBe(0);
    expect(dropIndexY(boxes, 0, 19)).toBe(1);
    // Going up: its top (96 + dy) has to pass the middle of option 2 (78).
    expect(dropIndexY(boxes, 3, -17)).toBe(3);
    expect(dropIndexY(boxes, 3, -19)).toBe(2);
  });

  it("goes as far as the pointer, within its bounds", () => {
    expect(dropIndexY(boxes, 0, 500)).toBe(4);
    expect(dropIndexY(boxes, 4, -500)).toBe(0);
    expect(dropIndexY(boxes, 4, -500, 1)).toBe(1);
    expect(dropIndexY(boxes, 0, 500, 0, 2)).toBe(2);
  });
});

describe("clampOffsetY", () => {
  it("keeps the option inside the list", () => {
    expect(clampOffsetY(boxes, 1, -100)).toBe(-32);
    expect(clampOffsetY(boxes, 1, 500)).toBe(96);
    expect(clampOffsetY(boxes, 1, 10)).toBe(10);
  });
});

describe("shifts and slots", () => {
  it("opens a place the size of the option and its gap", () => {
    expect(pitchOf(boxes, 1)).toBe(32);
    expect(pitchOf(boxes, 4)).toBe(32);
    expect(pitchOf([{ top: 0, height: 28 }], 0)).toBe(28);
  });

  it("slides the options between its old and new place", () => {
    expect([0, 1, 2, 3, 4].map((i) => shiftOfY(i, 1, 3, 32))).toEqual([0, 0, -32, -32, 0]);
    expect([0, 1, 2, 3, 4].map((i) => shiftOfY(i, 3, 1, 32))).toEqual([0, 32, 32, 0, 0]);
  });

  it("lands where the others left room", () => {
    expect(slotOffsetY(boxes, 1, 3)).toBe(64);
    expect(slotOffsetY(boxes, 3, 1)).toBe(-64);
    expect(slotOffsetY(boxes, 2, 2)).toBe(0);
  });
});

describe("dropPlace", () => {
  const plain = [{ id: "a" }, { id: "b" }, { id: "c" }];
  // A status: two categories, the second one empty, then a third.
  const status = [{ group: "todo" }, { id: "t1" }, { id: "t2" }, { group: "in_progress" }, { group: "done" }, { id: "d1" }];

  it("puts an option after the one before it, or else before the one after it", () => {
    expect(dropPlace(plain, 0, 2)).toEqual({ afterId: "c" });
    expect(dropPlace(plain, 2, 0)).toEqual({ beforeId: "a" });
    expect(dropPlace(plain, 0, 1)).toEqual({ afterId: "b" });
  });

  it("takes the category of the nearest header above", () => {
    // t1 dragged just under the "done" header: first of done.
    expect(dropPlace(status, 1, 4)).toEqual({ group: "done", beforeId: "d1" });
    // Into the empty category.
    expect(dropPlace(status, 1, 3)).toEqual({ group: "in_progress" });
    // d1 dragged up just above the "in progress" header: last of todo.
    expect(dropPlace(status, 5, 3)).toEqual({ group: "todo", afterId: "t2" });
  });
});
