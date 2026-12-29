/**
 * The example of the section "Live parts" of the README, as code that a test runs. The lines between the two markers are
 * the lines of the README. `live.test.ts` holds that they agree.
 */
import type { Mount } from "../catalog.js";
import type { LiveElement, LiveListener, LiveMounted, LiveSources } from "../live.js";
// The README names this module as the entry of the package.
import { liveSources, mountLive, type LivePartConfig } from "../live.js";

/** The push channel of a host: it follows a request, and it gives the function that ends the follow. */
export interface Channel {
  follow(request: { readonly source: string; readonly operation: string; readonly input: unknown }, next: LiveListener["value"], failed: LiveListener["error"]): () => void;
}

/** This function runs the example with the fakes of a test. */
export function liveExample<El extends LiveElement>(el: El, mount: Mount<unknown, { readonly items: readonly { readonly title: string }[] }, El>, channel: Channel): { readonly sources: LiveSources; readonly part: LiveMounted<unknown> } {
  // <example>
  // A page document can store this config: it is data.
  const config: LivePartConfig = {
    source: "work",
    operation: "tasks.list",
    input: { team: { $state: "team" }, done: false },
    path: "/page",
    loading: { text: "Loading" },
    failed: { text: "The tasks are not available" },
    empty: { text: "No tasks" },
  };

  // The host writes this function one time. `channel` is its push channel.
  const sources = liveSources((source, operation, input, listener) => channel.follow({ source, operation, input }, listener.value, listener.error));

  const part = mountLive(el, mount, config, { sources, name: "task-list", values: { team: "core" } });
  part.update({ values: { team: "docs" } }); // the old tasks stay until the new ones come
  part.destroy(); // the last part with an input ends its subscription
  // </example>
  return { sources, part };
}
