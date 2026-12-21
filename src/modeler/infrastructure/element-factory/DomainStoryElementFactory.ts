import ElementFactory from "diagram-js/lib/core/ElementFactory";
import { DomainStoryIdFactory } from "../id-factory/DomainStoryIdFactory";
import { Connection, Label, Root, Shape } from "diagram-js/lib/model/Types";
import { defaultSizeOf } from "../../../story/domain/elementSize";
import { assign } from "min-dash";

type ElementFactoryType = "shape" | "label" | "connection" | "root";

type ElementFactoryAttribute = Shape | Label | Connection | Root;

export class DomainStoryElementFactory extends ElementFactory<
    Connection,
    Label,
    Root,
    Shape
> {
    static $inject: string[] = ["domainStoryIdFactory"];

    constructor(private readonly domainStoryIdFactory: DomainStoryIdFactory) {
        super();
    }

    override create(type: "label", attrs?: Partial<Label>): Label;
    override create(
        type: "connection",
        attrs?: Partial<Connection>,
    ): Connection;
    override create(type: "shape", attrs?: Partial<Shape>): Shape;
    override create(type: "root", attrs?: Partial<Root>): Root;
    override create(
        type: ElementFactoryType,
        attrs: Partial<ElementFactoryAttribute>,
    ): ElementFactoryAttribute {
        if (!attrs) {
            // Without an id, diagram-js would number it egon.io style (ADR DOC-6).
            // @ts-expect-error TypeScript does not understand that all four types are possible
            return super.create(type, {
                id: this.domainStoryIdFactory.getId(type),
            });
        }

        if (!attrs?.businessObject) {
            attrs.businessObject = {
                type: attrs["type"],
                name: attrs["name"] ? attrs["name"] : "",
            };
        }

        if (attrs.id) {
            this.domainStoryIdFactory.registerId(attrs.id);
        } else {
            attrs.id = this.domainStoryIdFactory.getId(type);
        }
        assign(attrs.businessObject, {
            id: attrs.id,
        });

        const id = attrs.id;
        attrs.businessObject.get = function (key: string) {
            if (key === "id") {
                return id;
            } else {
                return undefined;
            }
        };
        attrs.businessObject.set = function (key: string, value: any) {
            if (key === "id") {
                assign(attrs.businessObject, { id: value });
            }
        };

        if (type === "shape") {
            // Imported groups and annotations already have dimensions.
            const alreadyHasSize = attrs.height || attrs.width;

            if (!alreadyHasSize) {
                assign(attrs, defaultSizeOf(attrs["type"]));
            }
        }

        // @ts-expect-error TypeScript does not understand that all four types are possible
        return super.create(type, attrs);
    }
}
