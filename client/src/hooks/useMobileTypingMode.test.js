import { installMobileTypingMode } from "./useMobileTypingMode";

const root = document.documentElement;
const typing = () => root.classList.contains("f10-mobile-typing");
const keyboard = () => root.classList.contains("f10-mobile-keyboard-open");
let controller;
let viewport;
let media;
const saved = new Map(
  ["matchMedia", "visualViewport", "innerWidth", "innerHeight"].map((key) => (
    [key, Object.getOwnPropertyDescriptor(window, key)]
  ))
);
const originalScrollingElement = Object.getOwnPropertyDescriptor(document, "scrollingElement");

function resize(height, scale = 1) {
  viewport.height = height;
  viewport.scale = scale;
  viewport.dispatchEvent(new Event("resize"));
  jest.advanceTimersByTime(20);
}

function make(tag, attributes = {}) {
  const element = document.createElement(tag);
  Object.entries(attributes).forEach(([name, value]) => element.setAttribute(name, value));
  document.body.appendChild(element);
  return element;
}

function focus(element) {
  element.focus();
  jest.advanceTimersByTime(20);
}

beforeEach(() => {
  jest.useFakeTimers();
  viewport = Object.assign(new EventTarget(), { height: 800, scale: 1, offsetTop: 0 });
  media = Object.assign(new EventTarget(), { matches: true });
  Object.defineProperties(window, {
    visualViewport: { configurable: true, value: viewport },
    matchMedia: { configurable: true, value: () => media },
    innerWidth: { configurable: true, value: 390 },
    innerHeight: { configurable: true, value: 800 },
  });
  Object.defineProperty(document, "scrollingElement", { configurable: true, value: root });
  root.scrollTop = 0;
  controller = installMobileTypingMode();
});

afterEach(() => {
  controller.dispose();
  document.body.replaceChildren();
  for (const [key, descriptor] of saved) {
    if (descriptor) Object.defineProperty(window, key, descriptor);
    else delete window[key];
  }
  if (originalScrollingElement) Object.defineProperty(document, "scrollingElement", originalScrollingElement);
  else delete document.scrollingElement;
  jest.useRealTimers();
});

test("keeps typing mode across fields and dismisses it without changing their values", () => {
  const input = make("input", { type: "search", value: "Wristwatch" });
  const textarea = make("textarea");
  textarea.value = "Swiss made";
  focus(input);
  expect(typing()).toBe(true);
  focus(textarea);
  expect(typing()).toBe(true);
  textarea.blur();
  jest.advanceTimersByTime(20);
  expect(typing()).toBe(false);
  expect(root.classList.contains("f10-mobile-typing-restoring")).toBe(true);
  expect(input.value).toBe("Wristwatch");
  expect(textarea.value).toBe("Swiss made");
  jest.advanceTimersByTime(180);
  expect(root.classList.contains("f10-mobile-typing-restoring")).toBe(false);
});

test("restores widgets when the keyboard closes without blur and rehides them on retap", () => {
  const input = make("input", { type: "email" });
  focus(input);
  resize(756);
  expect(keyboard()).toBe(false); // toolbar, not keyboard
  resize(500);
  expect(keyboard()).toBe(true);
  expect(root.style.getPropertyValue("--f10-typing-inset")).toBe("300px");
  viewport.offsetTop = 50;
  viewport.dispatchEvent(new Event("scroll"));
  expect(root.style.getPropertyValue("--f10-typing-top")).toBe("50px");

  resize(770);
  expect(typing()).toBe(false);
  expect(document.activeElement).toBe(input);
  expect(root.style.getPropertyValue("--f10-typing-inset")).toBe("");
  input.dispatchEvent(new Event("pointerdown", { bubbles: true }));
  jest.advanceTimersByTime(20);
  expect(typing()).toBe(true);
  resize(520);
  expect(keyboard()).toBe(true);
});

test("ignores pinch zoom and does not activate on desktop or non-text controls", () => {
  const readonly = make("input", { readonly: "" });
  const select = make("select");
  const checkbox = make("input", { type: "checkbox" });
  [readonly, select, checkbox].forEach((target) => {
    focus(target);
    expect(typing()).toBe(false);
  });

  const input = make("input");
  focus(input);
  resize(400, 2);
  expect(keyboard()).toBe(false);
  expect(root.style.getPropertyValue("--f10-typing-inset")).toBe("");

  media.matches = false;
  media.dispatchEvent(new Event("change"));
  jest.advanceTimersByTime(20);
  expect(typing()).toBe(false);
});

test("uses viewport evidence when an embedded payment field owns focus", () => {
  const frame = make("iframe", { tabindex: "0" });
  focus(frame);
  expect(typing()).toBe(false);
  resize(755);
  expect(typing()).toBe(false);
  resize(475);
  expect(typing()).toBe(true);
  resize(800);
  expect(typing()).toBe(false);
});

test("keeps the dock hidden until the keyboard disappears after a route removes the field", () => {
  const input = make("input", { type: "password" });
  focus(input);
  resize(450);
  input.remove();
  controller.sync(); // route change
  jest.advanceTimersByTime(20);
  expect(typing()).toBe(true);
  resize(800);
  expect(typing()).toBe(false);
  expect(keyboard()).toBe(false);
});

test("only moves the document vertically when the active field is clipped", () => {
  const input = make("input");
  input.getBoundingClientRect = () => ({ top: 630, bottom: 670, height: 40 });
  focus(input);
  jest.advanceTimersByTime(180);
  expect(root.scrollTop).toBe(0);
  resize(500);
  jest.advanceTimersByTime(180);
  expect(root.scrollTop).toBe(182);
});

test("does not scroll the underlying page for a field in a fixed dialog", () => {
  const dialog = make("div");
  dialog.style.position = "fixed";
  const input = make("input");
  dialog.appendChild(input);
  input.getBoundingClientRect = () => ({ top: 630, bottom: 670, height: 40 });
  focus(input);
  resize(500);
  jest.advanceTimersByTime(180);
  expect(root.scrollTop).toBe(0);
});
