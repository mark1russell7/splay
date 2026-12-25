/**
 * The guards of the telemetry of the kit and of the frames. This module is internal: no entry exports it.
 * A fault of a tracer or of a meter of the host does not stop a part of a page.
 */

/** The status code of an error in OpenTelemetry. */
export const STATUS_ERROR = 2;

/** This function does a step of the telemetry. A step that throws gives `undefined`. */
export function quietly<T>(step: () => T): T | undefined {
  try {
    return step();
  } catch {
    return undefined;
  }
}

/** This function gives the value of the attribute `error.type` of a thrown value. */
export const errorTypeOf = (error: unknown): string => (error instanceof Error ? error.name : typeof error);

/** This function gives the words of a thrown value. It does not throw. */
export const errorWordsOf = (error: unknown): string => (error instanceof Error ? error.message : typeof error === "string" ? error : `a value of the type ${typeof error}`);
