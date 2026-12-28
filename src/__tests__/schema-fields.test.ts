// Tests of the flat list of the fields of a JSON Schema.
import { describe, expect, it } from "vitest";
import { schemaFields } from "../catalog.js";
import { KIT_COMPONENTS } from "../kit.js";

describe("the fields of a schema", () => {
  it("has the fields of the root first, and then the fields of each list and object with their path", () => {
    const schema = {
      type: "object",
      required: ["rows"],
      properties: {
        title: { type: "string", description: "The title." },
        rows: { type: "array", items: { type: "object", required: ["name"], properties: { name: { type: "string" }, parts: { type: "array", items: { type: "object", properties: { size: { type: "number" } } } } } } },
        axis: { type: "object", properties: { unit: { type: "string", description: "The unit." } } },
      },
    };
    expect(schemaFields(schema)).toEqual([
      { at: "", name: "title", required: false, says: "The title." },
      { at: "", name: "rows", required: true, says: "" },
      { at: "", name: "axis", required: false, says: "" },
      { at: "rows", name: "name", required: true, says: "" },
      { at: "rows", name: "parts", required: false, says: "" },
      { at: "rows.parts", name: "size", required: false, says: "" },
      { at: "axis", name: "unit", required: false, says: "The unit." },
    ]);
  });

  it("is empty for a schema with no fields", () => {
    for (const schema of [true, false, {}, { type: "array", items: { type: "string" } }]) expect(schemaFields(schema)).toEqual([]);
  });

  it("gives a table row with words for each prop of a control of the kit", () => {
    for (const { props } of KIT_COMPONENTS) {
      const own = schemaFields(props).filter(({ at }) => at === "");
      expect(own.length).toBeGreaterThan(0);
      expect(own.find(({ name }) => name === "label")).toMatchObject({ required: true, says: expect.stringMatching(/\S/) });
    }
  });
});
