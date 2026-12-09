/** The Load / Check / Keep rail at the top of the page. Each step is todo, current or done. */
import { byId } from "./dom";

const STEPS = ["step-load", "step-check", "step-keep"] as const;

/** `reached` is the step the user is on (0, 1 or 2); every step before it is done. `allDone` ticks the last one too. */
export function setStep(reached: number, allDone = false): void {
  STEPS.forEach((id, i) => {
    const el = byId(id);
    const done = i < reached || (allDone && i === reached);
    el.dataset.state = done ? "done" : i === reached ? "current" : "todo";
    if (i === reached && !allDone) el.setAttribute("aria-current", "step");
    else el.removeAttribute("aria-current");
  });
}
