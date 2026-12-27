# Domain story modeling

egon-core is the part of a Domain Storytelling tool that draws and edits domain
stories. It exists so that different host applications can embed the same
editor and supply only storage, dialogs and downloads themselves.

## Language

### The story

**Domain story**:
One concrete example of a business process, drawn as **elements** and carrying a title, a description and a **scope**.
_Avoid_: diagram, model

**Story document**:
A **domain story** together with the **icon set** it is drawn with and every **used icon** that is not in that set: the whole that a **host** saves and opens again.
_Avoid_: export file

**EGN**:
The file format in which a **story document** is saved, in all its versions.
_Avoid_: DST

**Unknown field**:
A field of a **story document** that the **core** does not read, kept as it stands from **import** to **export**.
_Avoid_: foreign field, extra field

**Scope**:
The framing chosen for a **domain story**: its **granularity**, its **point in time** and its **domain purity**.

**Granularity**:
The level of detail of a **domain story**, from coarse-grained to fine-grained.

**Point in time**:
Whether a **domain story** describes the present (as-is) or the future (to-be).

**Domain purity**:
Whether a **domain story** leaves software systems out (pure) or includes them (digitalized).

### Elements

**Element**:
One thing in a **domain story**: an **actor**, a **work object**, an **activity**, an **annotation**, an **annotation link** or a **group**.
_Avoid_: business object, canvas object, shape, semantic object

**Element type**:
Which of the six sorts an **element** is: **actor**, **work object**, **activity**, **annotation**, **annotation link** or **group**.
_Avoid_: family, kind

**Element record**:
The saved form of an **element** in a **story document**.
_Avoid_: business object

**Actor**:
A person, several people or a software system that plays an active role in a **domain story**.

**Work object**:
Something that **actors** create, work with and exchange, such as a document, a physical thing or a digital object.
_Avoid_: workobject, work-object

**Activity**:
What an **actor** does, drawn as a labeled arrow between **actors** and **work objects**.

**Annotation**:
A free-text note that records anything noteworthy about a **domain story**, such as a variation, an assumption or the explanation of a term.
_Avoid_: text annotation

**Annotation link**:
The dashed line from an **annotation** to the **element** it annotates.
_Avoid_: annotation connection, connector

**Connection**:
Any line between two **elements**: an **activity** or an **annotation link**.
_Avoid_: edge

**Group**:
A labeled outline that clusters **elements** that belong together.
_Avoid_: parent

**Member**:
An **element** that lies inside a **group**. A **connection** is never a member.
_Avoid_: child

### Telling the story

**Sequence number**:
The number at the start of an **activity** that puts the **sentences** of a **domain story** in order.
_Avoid_: activity number, number

**Numbered activity**:
An **activity** that starts at an **actor** and therefore carries a **sequence number**.
_Avoid_: story step, actor-sourced activity

**Unnumbered activity**:
An **activity** that does not start at an **actor** and carries no **sequence number**.
_Avoid_: response

**Parallel activities**:
**Numbered activities** that share one **sequence number**.
_Avoid_: multiple

**Sentence**:
An **actor**, the **numbered activity** it starts and the **elements** that activity reaches, directly or through the **unnumbered activities** that continue it, up to and including the next **actor** on each path.

**Replay step**:
The part of a **domain story** told at one stop of a **replay**: all **sentences** that share one **sequence number**. They are highlighted while the sentences already told stay visible.
_Avoid_: step

**Replay**:
Retelling a **domain story** one **replay step** at a time.

### Labels

**Label**:
The words written on an **actor**, a **work object**, an **activity** or a **group**.
_Avoid_: name

**Label dictionary**:
The distinct **labels** currently used on the **activities** and **work objects** of a **domain story**.
_Avoid_: dictionary, label set

**Rename**:
To change one **label** on every **activity** that carries it, or on every **work object** that carries it, through the **label dictionary**.

**Label editor**:
The box on the canvas in which the user types the **label** of an **actor**, a **work object** or a **group**, or the text of an **annotation**.
_Avoid_: direct editing

**Activity popup**:
The form in which the user edits an **activity**: its **label** and, for a **numbered activity**, its **sequence number** and whether **parallel activities** may share it.
_Avoid_: numbering popup

**Interaction**:
A **label editor** or **activity popup** that the user has open, with input not yet committed.
_Avoid_: gesture

### Working on the canvas

**Gesture**:
A drag or placement the user runs with the pointer, such as moving, resizing or connecting **elements**, a lasso selection, or placing an **element** from the palette. It runs from the moment a press has moved far enough to count as a drag, or a placement starts to follow the pointer, until its drop or its cancel.
_Avoid_: interaction

**Armed tool**:
A tool, such as the lasso, the space tool or the hand tool, that the user has picked from the palette or by a key and that waits for the press that starts its drag. It is no **gesture**; the drag it starts is one, or a **pan** for the hand tool.

**Pan**:
A drag that only moves the view of the canvas, on its empty background or with the hand tool, and anywhere on a **read-only** **domain story**. A pan is never a **gesture**.

**User action**:
What the editor does in response to one input of the user, such as a **gesture**'s drop, the start of a drag, a delete, the commit of a **label**, an undo or a redo. It ends when the editor has handled that input; a step the editor leaves for later, such as moving the focus into a **label editor** it opened, comes after it.
_Avoid_: command

**Read-only**:
Said of a **domain story** that the user can look at, select in and copy from, but not change. The **host** decides it; an **import** still replaces a read-only **domain story**.
_Avoid_: locked, frozen, disabled

### Icons

**Icon**:
The named picture that gives an **actor** or a **work object** its appearance.
_Avoid_: custom icon

**Icon name**:
The name that identifies an **icon**.
_Avoid_: icon id, type

**Artwork**:
The picture an **icon** shows, stored under its **icon name**; an **icon** that gets new artwork remains the same **icon**.
_Avoid_: source, markup, content, asset

**Icon set**:
The named, ordered choice of **icons** offered for **actors** and for **work objects**.
_Avoid_: icon selection, configuration

**Icon category**:
Whether an **icon** is offered for **actors** or for **work objects**. One icon may be offered for both.

**Icon catalog**:
The **artwork** a **client** draws with: what the **host** registered and what the current **story document** brought, kept by **icon name** whether or not the **icon** is still in the **icon set**. It never holds what an earlier **story document** brought.
_Avoid_: pool, custom icons, dictionary

**Starter icons**:
The two-icon **icon set** that ships with the **core**, so that a new **client** need not start empty.
_Avoid_: default icons

**Used icon**:
An **icon** that at least one **element** of the **domain story** refers to.

### The core and its host

**Core**:
This package: the part of a Domain Storytelling tool that draws and edits **domain stories**, without an application around it.
_Avoid_: plugin

**Host**:
The application that embeds the **core** and supplies what it leaves out, such as storage, dialogs and downloads.
_Avoid_: consumer

**Client**:
The object a **host** creates to put one editable **domain story** on a page.
_Avoid_: instance, modeler

**Viewer**:
A **client** whose **domain story** is **read-only** for good, for a **host** that only shows it.

**Editor session**:
One complete editor state behind a **client**: the **domain story** being edited, its undo history and its **icon set**. A successful **import** begins it anew as a whole; a failed one keeps the **domain story** and its **icon set** as they were.

**Import**:
To replace the **domain story** in a **client** with the one in a given **story document**. The **icon set** of that **story document** becomes the **icon set** of the **client**; a **story document** without one gets the **icon set** the **host** chose last.
_Avoid_: open, load

**Export**:
To hand the current **domain story** of a **client** to the **host** as a **story document**.
_Avoid_: save

**Import repair**:
A change an **import** makes to a damaged or older **story document** so that it can be shown. Only a repair that loses data is reported to the **host**.

**Refusal**:
Why an **import** does not take a **story document**, with the place in it that is the cause. An **import repair** is no refusal.

**Visual export**:
An image of the **domain story**.
_Avoid_: static image export
