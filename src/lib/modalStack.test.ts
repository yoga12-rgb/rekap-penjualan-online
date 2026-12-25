import { beforeEach, describe, expect, it } from "vitest";
import {
  clearModalStack,
  getModalStackSize,
  isTopModal,
  popModal,
  pushModal,
} from "./modalStack";

describe("modalStack", () => {
  beforeEach(() => {
    clearModalStack();
  });

  it("handles a single modal push and pop", () => {
    const a = Symbol("modal-a");
    expect(getModalStackSize()).toBe(0);
    expect(isTopModal(a)).toBe(false);

    pushModal(a);
    expect(getModalStackSize()).toBe(1);
    expect(isTopModal(a)).toBe(true);

    popModal(a);
    expect(getModalStackSize()).toBe(0);
    expect(isTopModal(a)).toBe(false);
  });

  it("tracks nested modals so only the topmost responds", () => {
    const parent = Symbol("parent");
    const child = Symbol("child");

    pushModal(parent);
    pushModal(child);

    expect(getModalStackSize()).toBe(2);
    expect(isTopModal(parent)).toBe(false);
    expect(isTopModal(child)).toBe(true);

    popModal(child);
    expect(getModalStackSize()).toBe(1);
    expect(isTopModal(parent)).toBe(true);
    expect(isTopModal(child)).toBe(false);
  });

  it("does not corrupt child when parent is popped while child is active", () => {
    const parent = Symbol("parent");
    const child = Symbol("child");

    pushModal(parent);
    pushModal(child);

    popModal(parent);
    expect(getModalStackSize()).toBe(1);
    expect(isTopModal(child)).toBe(true);
    expect(isTopModal(parent)).toBe(false);
  });

  it("moves duplicate push to top idempotently", () => {
    const a = Symbol("modal-a");
    const b = Symbol("modal-b");

    pushModal(a);
    pushModal(b);
    expect(isTopModal(b)).toBe(true);

    pushModal(a);
    expect(getModalStackSize()).toBe(2);
    expect(isTopModal(a)).toBe(true);
    expect(isTopModal(b)).toBe(false);
  });
});
