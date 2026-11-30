// The one table of Singularity id prefixes, so every function checks ids the same way.

const PREFIX = {
    task: "T-", project: "P-", taskGroup: "Q-", habit: "HB-", tag: "A-", timeStat: "TS-", habitProgress: "", checklistItem: "",
} as const;

/**
 * Internal helper of the singularity plugin: checks that a value is an id of the given Singularity entity and returns it.
 *
 * Throws a readable error naming the caller when the prefix is wrong or the id has characters other than letters,
 * digits, `-` and `_`; this also keeps ids from reshaping an API path.
 *
 * @returns The id, unchanged.
 */
export default function (_ctx: Context, _session: Session | null, opts: {
    /** Entity the id must belong to. */
    entity: "task" | "project" | "taskGroup" | "habit" | "tag" | "timeStat" | "habitProgress" | "checklistItem";
    /** The value to check. */
    id: unknown;
    /** Function name for the error message, e.g. `singularity.moveTask: projectId`. */
    field: string;
}): string {
    const prefix = Object.hasOwn(PREFIX, opts.entity) ? PREFIX[opts.entity] : undefined;
    if (prefix === undefined) throw new Error(`singularity.checkId: unknown entity ${opts.entity}`);
    const id = String(opts.id ?? "");
    if (!id.startsWith(prefix) || !/^[\w-]+$/.test(id) || id.length <= prefix.length)
        throw new Error(`${opts.field} must be a ${opts.entity} id${prefix ? ` (${prefix}…)` : ""}, got ${JSON.stringify(id.slice(0, 60))}`);
    return id;
}
