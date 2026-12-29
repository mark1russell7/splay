// The frame panel: a piece of HTML that the page does not trust, in a sandboxed frame. The visitor changes the data, and the frame grows with it.
// The HTML tries to read the page and tells the result. The page answers its request.
import { byId } from "@mark1russell7/site-pages/chrome";
import { CLOSED_FRAME_RULES, sandboxFrame } from "@mark1russell7/splay/frame";

/** The HTML in the frame. Its script uses only the API of the frame. */
const HTML = `
<ul id="rows"></ul>
<button id="ask">Ask the page for the sum</button>
<p id="answer" role="status"></p>
<script>
  const tries = {
    "the page": () => parent.document.title,
    "the address of the page": () => parent.location.href,
    "the top window": () => top.document.title,
    "its element in the page": () => frameElement.ownerDocument.title,
    "the storage": () => localStorage.length,
    "the cookies": () => document.cookie,
  };
  const open = Object.keys(tries).filter((name) => { try { tries[name](); return true; } catch { return false; } });
  page.ask("reach", open.length === 0 ? "refused" : open.join(", "));
  page.onData((rows) => {
    document.getElementById("rows").replaceChildren(...rows.map((n) => Object.assign(document.createElement("li"), { textContent: "Row " + n })));
    page.ask("drawn", rows.length);
  });
  const sum = async () => { document.getElementById("answer").textContent = "The page says " + await page.ask("sum"); page.ask("told", document.getElementById("answer").textContent); };
  document.getElementById("ask").onclick = sum;
  sum();
</script>`;

const rowsOf = (count: number): number[] => Array.from({ length: count }, (_, i) => i + 1);

export class FramePanel {
  private readonly stage = byId("frame-stage");
  private readonly note = byId("frame-note");

  constructor() {
    const count = byId<HTMLInputElement>("frame-rows");
    const rows = (): number[] => rowsOf(Number(count.value));
    const { frame, setData } = sandboxFrame(HTML, {
      title: "A sandboxed piece of HTML",
      style: "body{font:15px/1.5 system-ui,sans-serif;padding:12px}ul{margin:0 0 8px;padding-left:20px}p{margin:8px 0 0}",
      rules: CLOSED_FRAME_RULES,
      data: rows(),
      answer: (name, payload) => this.answer(name, payload, rows()),
    });
    count.addEventListener("input", () => {
      count.nextElementSibling!.textContent = count.value;
      setData(rows());
    });
    this.stage.replaceChildren(frame);
  }

  /** The answers of the page. The page keeps each report of the frame, and the check of the site reads it. */
  private answer(name: string, payload: unknown, rows: readonly number[]): number | undefined {
    if (name === "sum") return rows.reduce((sum, n) => sum + n, 0);
    if (name !== "reach" && name !== "drawn" && name !== "told") throw new Error("The page does not know this request.");
    this.stage.dataset[name] = String(payload);
    if (name === "reach") this.note.textContent = payload === "refused" ? "The script in the frame tried to read this page, its address, its storage and its cookies. The browser refused each one." : `The script in the frame can read ${String(payload)}.`;
    return undefined;
  }
}
