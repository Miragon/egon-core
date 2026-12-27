import { NEVER_READ_ONLY } from "./EditorReadOnly";

/** The value a session without a lock reads; its owner's own one replaces it. */
export default {
    editorReadOnly: ["value", NEVER_READ_ONLY],
};
