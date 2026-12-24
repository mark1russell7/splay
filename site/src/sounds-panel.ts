// The sounds panel: the visitor turns the sounds on, plays each event, and moves a row of boxes that snap as they shift.
// Each button has the wave of its sound. An offline audio context renders the wave, so a visitor sees the sounds before a press.
import { byId, h } from "@mark1russell7/site-pages/chrome";
import { createSounds, motionSounds, SOUND_EVENTS, startOnPress, type SoundContext, type SoundEvent } from "@mark1russell7/splay/sounds";

/** The length and the rate of a wave. */
const SECONDS = 0.6;
const RATE = 22_050;

/** This function renders the sound of an event with the player of the page. A player that is off gives a silent wave. */
async function waveOf(event: SoundEvent, on: boolean): Promise<Float32Array> {
  const offline = new OfflineAudioContext(1, SECONDS * RATE, RATE);
  // An offline context runs when it renders. The player starts it as it starts the audio of the page, so these two parts answer for it.
  Object.defineProperty(offline, "state", { value: "running" });
  offline.resume = () => Promise.resolve();
  const sounds = createSounds({ on: true, context: () => offline as unknown as SoundContext });
  await sounds.start();
  sounds.play(event);
  if (!on) sounds.turn(false);
  return (await offline.startRendering()).getChannelData(0);
}

const peakOf = (wave: Float32Array): number => wave.reduce((most, value) => Math.max(most, Math.abs(value)), 0);

/** The wave as a path in a box of 120 by 28. */
function pathOf(wave: Float32Array): string {
  const size = Math.floor(wave.length / 60);
  const bars = Array.from({ length: 60 }, (_, i) => Math.sqrt(peakOf(wave.subarray(i * size, (i + 1) * size))));
  return bars.map((bar, i) => `M${i * 2 + 1} ${(14 - bar * 13).toFixed(1)}V${(14 + bar * 13 + 0.5).toFixed(1)}`).join("");
}

export class SoundsPanel {
  private readonly sounds = createSounds();
  private readonly on = byId<HTMLButtonElement>("sounds-on");
  private readonly note = byId("sounds-note");

  constructor() {
    startOnPress(document, this.sounds);
    this.on.addEventListener("click", () => {
      this.sounds.turn(!this.sounds.on);
      void this.sounds.start().then((runs) => {
        if (runs) this.sounds.play("open");
      });
      this.on.setAttribute("aria-pressed", String(this.sounds.on));
      this.on.textContent = this.sounds.on ? "Sounds: on" : "Sounds: off";
    });
    const volume = byId<HTMLInputElement>("sounds-volume");
    volume.addEventListener("input", () => {
      this.sounds.setVolume(Number(volume.value) / 100);
      volume.nextElementSibling!.textContent = volume.value;
    });
    byId("sounds-events").replaceChildren(...SOUND_EVENTS.map((event) => this.button(event)));
    this.boxes();
  }

  private button(event: SoundEvent): HTMLElement {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 120 28");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    svg.append(path);
    const button = h("button", { type: "button", "data-sound": event }, h("span", {}, event));
    button.append(svg);
    button.addEventListener("click", () => {
      const outcome = this.sounds.play(event);
      this.note.textContent = outcome === "off" ? "The sounds are off." : `${event}: ${outcome}`;
      this.note.dataset["outcome"] = outcome;
    });
    void Promise.all([waveOf(event, true), waveOf(event, false)]).then(([wave, off]) => {
      path.setAttribute("d", pathOf(wave));
      button.dataset["peak"] = peakOf(wave).toFixed(4);
      button.dataset["offPeak"] = peakOf(off).toFixed(4);
    });
    return button;
  }

  /** The row of boxes. The slider moves them, and the tracker gives the snaps. */
  private boxes(): void {
    const stage = byId("sounds-stage");
    const move = byId<HTMLInputElement>("sounds-move");
    const tracker = motionSounds();
    const boxes = Array.from({ length: 9 }, () => h("span", { class: "sound-box" }));
    stage.replaceChildren(...boxes);
    let last = 0;
    const draw = (): void => {
      const at = Number(move.value);
      for (const box of boxes) box.style.transform = `translateX(${at}px)`;
      const pieces = boxes.map((_, i) => ({ id: String(i), x: 10 + i * 24 + at, y: 10, w: 20, h: 20 }));
      const hits = tracker.next({ pieces, width: 400, height: 40, out: at < last });
      last = at;
      stage.dataset["snaps"] = String(Number(stage.dataset["snaps"] ?? 0) + hits.length);
      this.sounds.playAll(hits);
    };
    move.addEventListener("input", draw);
    draw();
  }
}
