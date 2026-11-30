/**
 * Internal helper of the singularity plugin: turns a plain-text note into the Quill Delta string Singularity stores.
 *
 * Empty text or null gives "" (the API's way to clear a note); the text always ends with one newline, as the app writes it.
 *
 * @returns The Delta JSON string, or "" to clear.
 */
export default function (_ctx: Context, _session: Session | null, opts: {
    /** Plain-text note; null or empty clears it. */
    text: string | null;
}): string {
    if (opts?.text == null || opts.text === "") return "";
    return JSON.stringify([{ insert: String(opts.text).replace(/\n?$/, "\n") }]);
}
