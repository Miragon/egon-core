import "diagram-js/assets/diagram-js.css";
import "../../../styles.scss";

import { afterEach, describe, expect, it, vi } from "vitest";
import type CommandStack from "diagram-js/lib/command/CommandStack";
import type ElementRegistry from "diagram-js/lib/core/ElementRegistry";
import type ContextPad from "diagram-js/lib/features/context-pad/ContextPad";
import type Selection from "diagram-js/lib/features/selection/Selection";
import type { Element } from "diagram-js/lib/model/Types";

import {
    createTestDiagram,
    type TestDiagram,
} from "../../../__tests__/helpers/createTestDiagram";
import { ElementType } from "../../../story/domain/elementTypes";
import type { DomainStoryDocument } from "../../../story/domain/DomainStoryDocument";
import type {
    ColorPickerHandle,
    ColorPickerProvider,
    ColorPickerRequest,
} from "../ColorPickerProvider";

function groupStory(title = "picker story"): DomainStoryDocument {
    return {
        iconSet: { name: "", actors: {}, workObjects: {} },
        domainStory: {
            businessObjects: [
                {
                    id: "Group_same_id",
                    type: ElementType.GROUP,
                    name: "Scope",
                    x: 100,
                    y: 100,
                    width: 300,
                    height: 200,
                },
            ],
            title,
            description: "",
            version: "4.0.0",
        },
    };
}

interface PendingPicker {
    readonly request: ColorPickerRequest;
    readonly dispose: ReturnType<typeof vi.fn>;
    resolve(result: string | null): void;
}

function providerHarness(): {
    provider: ColorPickerProvider;
    pending: PendingPicker[];
} {
    const pending: PendingPicker[] = [];
    const provider: ColorPickerProvider = (request) => {
        let resolve!: (result: string | null) => void;
        const result = new Promise<string | null>((done) => {
            resolve = done;
        });
        const dispose = vi.fn();
        const handle: ColorPickerHandle = { result, dispose };
        pending.push({ request, resolve, dispose });
        return handle;
    };
    return { provider, pending };
}

function openPicker(diagram: TestDiagram) {
    const group = diagram.services
        .get<ElementRegistry>("elementRegistry")
        .get("Group_same_id") as Element;
    diagram.services.get<Selection>("selection").select(group);
    const entry = diagram.services
        .get<ContextPad>("contextPad")
        .getEntries(group)["colorChange"];
    (entry.action as any).click({ clientX: 420, clientY: 180 }, group);
}

function commandStackOf(diagram: TestDiagram): CommandStack {
    return diagram.services.get<CommandStack>("commandStack");
}

function exportedColor(diagram: TestDiagram): string | undefined {
    return (diagram.client.export().domainStory.businessObjects[0] as any)
        .pickedColor;
}

async function settled(): Promise<void> {
    await Promise.resolve();
    await Promise.resolve();
}

describe("client-scoped color picker providers", () => {
    const diagrams: TestDiagram[] = [];
    const hosts: HTMLElement[] = [];

    afterEach(() => {
        diagrams.splice(0).forEach((diagram) => diagram.cleanup());
        hosts.splice(0).forEach((host) => host.remove());
    });

    it("passes copied request data and cancellation leaves persistence/history unchanged", async () => {
        const picker = providerHarness();
        const diagram = await createTestDiagram({
            colorPicker: picker.provider,
        });
        diagrams.push(diagram);
        diagram.client.import(groupStory());
        const storyChanged = vi.fn();
        diagram.client.on("story.changed", storyChanged);
        openPicker(diagram);

        const pending = picker.pending[0];
        expect(pending.request).toMatchObject({
            color: "#000000",
            elementIds: ["Group_same_id"],
            anchor: { x: 420, y: 180 },
        });
        expect(pending.request.signal.aborted).toBe(false);
        pending.resolve(null);
        await settled();

        expect(pending.request.signal.aborted).toBe(true);
        expect(pending.dispose).toHaveBeenCalledTimes(1);
        expect(exportedColor(diagram)).toBeUndefined();
        expect(commandStackOf(diagram).canUndo()).toBe(false);
        await diagram.events.flush();
        expect(storyChanged).not.toHaveBeenCalled();
    });

    it("isolates concurrent providers with matching ids and preserves undo", async () => {
        const firstPicker = providerHarness();
        const secondPicker = providerHarness();
        const first = await createTestDiagram({
            colorPicker: firstPicker.provider,
        });
        const second = await createTestDiagram({
            colorPicker: secondPicker.provider,
        });
        diagrams.push(first, second);
        first.client.import(groupStory("first"));
        second.client.import(groupStory("second"));
        openPicker(first);
        openPicker(second);

        firstPicker.pending[0].resolve("#ff0000");
        secondPicker.pending[0].resolve(null);
        await settled();

        expect(exportedColor(first)).toBe("#ff0000");
        expect(exportedColor(second)).toBeUndefined();
        expect(commandStackOf(first).canUndo()).toBe(true);
        expect(commandStackOf(second).canUndo()).toBe(false);

        commandStackOf(first).undo();
        expect(exportedColor(first)).toBeUndefined();
        expect(exportedColor(second)).toBeUndefined();
    });

    it("isolates concurrent providers when clients share a host", async () => {
        const host = document.createElement("div");
        host.style.width = "800px";
        host.style.height = "600px";
        document.body.appendChild(host);
        hosts.push(host);
        const firstPicker = providerHarness();
        const secondPicker = providerHarness();
        const first = await createTestDiagram(
            { colorPicker: firstPicker.provider },
            [],
            host,
        );
        const second = await createTestDiagram(
            { colorPicker: secondPicker.provider },
            [],
            host,
        );
        diagrams.push(first, second);
        first.client.import(groupStory("first shared"));
        second.client.import(groupStory("second shared"));
        openPicker(first);
        openPicker(second);

        firstPicker.pending[0].resolve("#11223344");
        secondPicker.pending[0].resolve("rgba(5, 6, 7, .5)");
        await settled();

        expect(exportedColor(first)).toBe("#11223344");
        expect(exportedColor(second)).toBe("rgba(5, 6, 7, .5)");
        expect(firstPicker.pending[0].dispose).toHaveBeenCalledTimes(1);
        expect(secondPicker.pending[0].dispose).toHaveBeenCalledTimes(1);
    });

    it("retains a request across a failed import and disposes it on an accepted import and on destroy", async () => {
        const picker = providerHarness();
        const diagram = await createTestDiagram({
            colorPicker: picker.provider,
        });
        diagrams.push(diagram);
        diagram.client.import(groupStory());
        openPicker(diagram);
        const first = picker.pending[0];

        expect(() =>
            diagram.client.import({} as DomainStoryDocument),
        ).toThrow();
        expect(first.request.signal.aborted).toBe(false);
        expect(first.dispose).not.toHaveBeenCalled();

        diagram.client.import(groupStory("replacement"));
        expect(first.request.signal.aborted).toBe(true);
        expect(first.dispose).toHaveBeenCalledTimes(1);

        openPicker(diagram);
        const second = picker.pending[1];
        diagram.client.destroy();
        expect(second.request.signal.aborted).toBe(true);
        expect(second.dispose).toHaveBeenCalledTimes(1);

        second.resolve("#00ff00");
        await settled();
        expect(second.dispose).toHaveBeenCalledTimes(1);
    });

    it("offers no color on a client created without a picker", async () => {
        const diagram = await createTestDiagram({ colorPicker: false });
        diagrams.push(diagram);
        diagram.client.import(groupStory());
        const group = diagram.services
            .get<ElementRegistry>("elementRegistry")
            .get("Group_same_id") as Element;

        const entries = diagram.services
            .get<ContextPad>("contextPad")
            .getEntries(group);

        expect(entries).toHaveProperty("deleteGroup");
        expect(entries).not.toHaveProperty("colorChange");
    });
});
