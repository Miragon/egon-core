import { html, useEffect, useRef, useState } from "diagram-js/lib/ui";
import Button from "./Button";

interface PopupProps {
    x: number;
    y: number;
    label?: string;
    index?: number;
    allowsParallelActivities?: boolean;
    displayNumber?: boolean;
    /** `false` when the caller puts the focus into a field itself. */
    focusLabelOnMount?: boolean;
    onUpdate: (
        label: string,
        index: number | undefined,
        allowsParallelActivities: boolean,
    ) => void;
    onCancel: () => void;
}

export default function PopupMenu(props: PopupProps) {
    const x = props.x;
    const y = props.y;
    const onUpdate: (
        label: string,
        index: number | undefined,
        allowsParallelActivities: boolean,
    ) => void = props.onUpdate;
    const onCancel: () => void = props.onCancel;

    const [allowsParallelActivities, setAllowsParallelActivities] =
        useState<boolean>(props.allowsParallelActivities || false);
    const [label, setLabel] = useState<string>(props.label || "");
    // Undefined only when the popup shows no sequence number field.
    const [index, setIndex] = useState<number | undefined>(props.index);

    const handleUpdate = () => {
        onUpdate(label, index, allowsParallelActivities);
    };

    // A focused button acts on Enter itself, so Cancel never confirms.
    const handleKeyDown = (event: KeyboardEvent) => {
        if (
            event.key === "Enter" &&
            !(event.target instanceof HTMLButtonElement)
        ) {
            event.preventDefault();
            handleUpdate();
        } else if (event.key === "Escape") {
            event.preventDefault();
            onCancel();
        }
    };

    const handleParallelActivitiesChange = (event: any) => {
        setAllowsParallelActivities(event.target.checked);
    };

    const handleNumberChange = (event: any) => {
        const value = event.target.value;
        // The field's own value for empty; the popup service maps it to no
        // sequence number.
        setIndex(value === "" ? 0 : Number(value));
    };

    const handleLabelChange = (event: any) => {
        setLabel(event.target.value);
    };

    const labelInput = useRef<HTMLInputElement>(null);
    // Once, on mount: a ref callback runs again on every render, and each
    // key typed into another field would send the focus back to the label.
    useEffect(() => {
        if (props.focusLabelOnMount === false) {
            return;
        }
        const timer = setTimeout(() => labelInput.current?.focus(), 0);
        return () => clearTimeout(timer);
    }, []);

    // Every element has an interpolation, a fixed text included: the template
    // tag keeps one without for as long as the page lives, and through it the
    // first popup drawn (ADR ARC-6, rule AJ).
    return html`
        <div
            onKeyDown=${handleKeyDown}
            style="z-index: 9999; 
            position: absolute; 
            top: ${y}px; 
            left: ${x}px; 
            background-color: white; 
            border: 1px solid #ccc; 
            border-radius: 4px; 
            box-shadow: 0 2px 8px rgba(0, 0, 0, 0.15); 
            padding: 12px; 
            width: fit-content;
            display: flex;
            flex-direction: column;
            gap: 8px;
            font-family: 'Segoe UI', 'Roboto', 'Helvetica Neue', Arial, sans-serif;"
        >
            <h3 style="margin: 0 0 8px 0;">${"Edit Activity"}</h3>
            <div style="display: flex; flex-direction: column; gap: 8px;">
                ${
                    props.displayNumber
                        ? html`
                              <div
                                  style="display: flex; align-items: center; gap: 8px;"
                              >
                                  <label
                                      for="parallelActivities"
                                      style="min-width: 130px;"
                                      >${"Parallel activities:"}</label
                                  >
                                  <input
                                      name="parallelActivities"
                                      type="checkbox"
                                      checked=${allowsParallelActivities}
                                      onInput=${handleParallelActivitiesChange}
                                  />
                              </div>
                              <div
                                  style="display: flex; align-items: center; gap: 8px;"
                              >
                                  <label for="index" style="min-width: 130px;"
                                      >${"Number:"}</label
                                  >
                                  <input
                                      name="index"
                                      type="number"
                                      min="1"
                                      value=${index}
                                      onInput=${handleNumberChange}
                                      style="flex: 1; 
                        border: 1px solid #ccc; 
                        border-radius: 4px; 
                        padding: 6px;
                        transition: border-color 0.2s ease;"
                                      onFocus=${(e: FocusEvent) => {
                                          const target =
                                              e.target as HTMLInputElement;
                                          target.style.borderColor = "#00e379";
                                          target.style.outline = "none";
                                      }}
                                      onBlur=${(e: FocusEvent) => {
                                          const target =
                                              e.target as HTMLInputElement;
                                          target.style.borderColor = "#ccc";
                                      }}
                                  />
                              </div>
                          `
                        : ""
                }
                <div style="display: flex; align-items: center; gap: 8px;">
                    <label for="label" style="min-width: 130px;"
                        >${"Label:"}</label
                    >
                    <input
                        ref=${labelInput}
                        name="label"
                        type="text"
                        value=${label}
                        onInput=${handleLabelChange}
                        style="flex: 1; 
                        border: 1px solid #ccc; 
                        border-radius: 4px; 
                        padding: 6px;
                        transition: border-color 0.2s ease;"
                        onFocus=${(e: FocusEvent) => {
                            const target = e.target as HTMLInputElement;
                            target.style.borderColor = "#00e379";
                            target.style.outline = "none";
                        }}
                        onBlur=${(e: FocusEvent) => {
                            const target = e.target as HTMLInputElement;
                            target.style.borderColor = "#ccc";
                        }}
                    />
                </div>
            </div>
            <div style="display: flex; gap: 8px; margin-top: 8px;">
                <${Button} text="Update" onClick=${handleUpdate} />
                <${Button} text="Cancel" onClick=${onCancel} />
            </div>
        </div>
    `;
}
