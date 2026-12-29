---
"@mark1russell7/splay": patch
---

The new entry `/live` binds a component to an operation of a source with a small config as data. `checkLivePart` and `LIVE_PART_SCHEMA` check the config. `liveSources` shares one subscription between the parts with the same input, over a subscribe function of the host. `mountLive` puts a component into an element, shows a stand-in while there is no value, and gives the component each change. The entry starts no request and no timer.
