/**
 * Internal helper of the singularity plugin: turns a plain-text note into the Quill Delta string Singularity stores.
 *
 * Empty text or null gives null (clears the note); the text always ends with one newline, as the app writes it.
 *
 * @returns The Delta JSON string, or null.
 */
export default function (_ctx: Context, _session: Session | null, opts: {
    /** Plain-text note; null or empty clears it. */
    text: string | null;
}): string | null {
    if (opts?.text == null || opts.text === "") return null;
    return JSON.stringify([{ insert: String(opts.text).replace(/\n?$/, "\n") }]);
}
