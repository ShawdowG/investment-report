import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { ResearchView } from "./research-view";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(),
}));
vi.mock("@/lib/storage/research-dispatches-store", () => ({ getDispatches: () => [] }));
vi.mock("./theses-overview", () => ({ ThesesOverview: () => <div>Cases</div> }));
vi.mock("./new-thesis-dialog", () => ({ NewThesisDialog: () => null }));

let container: HTMLDivElement;
let root: Root;

beforeEach(() => {
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});

afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
});

it("moves focus to the note title after the New note button opens the form", async () => {
  await act(async () => root.render(<ResearchView />));

  const newNote = [...container.querySelectorAll("button")].find(
    (button) => button.textContent?.includes("New note"),
  );
  expect(newNote).toBeDefined();
  newNote!.focus();
  expect(document.activeElement).toBe(newNote);

  await act(async () => newNote!.click());

  const title = container.querySelector<HTMLInputElement>("#dispatch-title");
  expect(title).not.toBeNull();
  expect(document.activeElement).toBe(title);
});
